import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { address } from "@solana/kit";
import { Connection, PublicKey } from "@solana/web3.js";
import { resolveMimirProgramProfile } from "../src/constants.js";
import { createMimirRefreshGroupBuilder } from "../src/refreshGroup.js";
import { planMimirRefresh } from "../src/beta/refreshPlanner.js";
import { buildMimirExistingFeedLiveRefreshEnvelope, captureAuthenticatedMimirLiveRefreshPlan, MimirDammOnlyBIntervalUnavailableError } from "../src/liveRefresh.js";
import { SOURCE_TEMPORAL_ABI_VERSION, SOURCE_TEMPORAL_MAGIC, SOURCE_TEMPORAL_MODULE_V1_LEN } from "../src/constants.js";
import { SOURCE_RING_DAMM_ONLYB_V1 } from "../src/codec.js";
import { findFeedConfigPda, findSourceRingPda, findSourceTemporalPda } from "../src/pda.js";
import { decodeMimirBrowserSourceRingV1 } from "../src/internal/nativeMonoRefreshCore.js";
import { initOnlyBWitness, predictStrongOnlyBPostImage } from "../src/frontier.js";
import { OFFSETS, RING_OFFSETS } from "../src/constants.js";
import { findFeedSnapshotPda, findOnlyBWitnessPda, findSourceConfigPda, findSourcingPlanPda } from "../src/pda.js";

// Strong OnlyB warm-up through planMimirRefresh, replaying the recorded rdv DAMRA (DAMM v2) state with its authenticated Clock.
type Call = { method: string; args: unknown[]; response: { result: { context: { slot: number }; value: unknown } } };
const fixture = JSON.parse(readFileSync(new URL("./fixtures/rdv-devnet-damm-onlyb-cold-damra.json", import.meta.url), "utf8")) as
  { programId: string; feedId: string; payer: string; calls: Call[] };
const programId = new PublicKey(fixture.programId), feedId = Buffer.from(fixture.feedId, "hex");
const CLOCK = "SysvarC1ock11111111111111111111111111111111";
const moduleKey = findSourceTemporalPda(feedId, 0, 1, programId)[0].toBase58();
type Row = { data: [string, "base64"]; owner: string; executable: boolean; lamports: number; rentEpoch?: number; space?: number } | null;
const state = new Map<string, Row>();
for (const call of fixture.calls) {
  const keys = call.method === "getMultipleAccounts" ? call.args[0] as string[] : call.method === "getAccountInfo" ? [call.args[0] as string] : [];
  const values = call.method === "getMultipleAccounts" ? call.response.result.value as Row[] : [call.response.result.value as Row];
  keys.forEach((key, index) => { if (!state.has(key) || values[index]) state.set(key, values[index]!); });
}
const contextSlot = fixture.calls[0]!.response.result.context.slot;
const clockData = Buffer.from(state.get(CLOCK)!.data[0], "base64");
const clockUnix = clockData.readBigInt64LE(32), clockSlot = clockData.readBigUInt64LE(0);
assert.equal(clockSlot, BigInt(contextSlot));
const ringNewest = decodeMimirBrowserSourceRingV1(Buffer.from(state.get(findSourceRingPda(feedId, 0, 1, programId)[0].toBase58())!.data[0], "base64")).newestSlot;
const blockhash = fixture.calls.find((call) => call.method === "getLatestBlockhash")!.response;

/** A committed OnlyB anchor (no publication yet) taken `ageSeconds` before the authenticated Clock. */
function anchoredModule(ageSeconds: bigint): Row {
  const t = SOURCE_RING_DAMM_ONLYB_V1, data = Buffer.alloc(SOURCE_TEMPORAL_MODULE_V1_LEN);
  data.set(SOURCE_TEMPORAL_MAGIC); data.writeUInt16LE(SOURCE_TEMPORAL_ABI_VERSION, 4); data.writeUInt16LE(SOURCE_TEMPORAL_MODULE_V1_LEN, 6);
  data.writeBigUInt64LE(ringNewest, 8);
  data.fill(0x11, t.contextHashOffset, t.contextHashOffset + 32); data.writeUInt16LE(t.proofKind, t.proofKindOffset); data.writeUInt16LE(t.presenceA, t.flagsOffset);
  data.writeBigInt64LE(clockUnix - ageSeconds, t.lastObservationUnixTsOffset);
  data.writeBigUInt64LE(ringNewest, t.anchorOffset); data.writeBigInt64LE(clockUnix - ageSeconds, t.anchorOffset + 8);
  data.writeBigUInt64LE(1n, t.anchorOffset + 24); data.writeBigUInt64LE(1n, t.anchorOffset + 56);
  return { data: [data.toString("base64"), "base64"], owner: programId.toBase58(), executable: false, lamports: 1, rentEpoch: 0, space: data.length };
}

const bytesOf = (row: Row) => Buffer.from(row!.data[0], "base64");
const rowOf = (data: Uint8Array, owner = programId.toBase58()): Row =>
  ({ data: [Buffer.from(data).toString("base64"), "base64"], owner, executable: false, lamports: 1, rentEpoch: 0, space: data.length });
const ringKey = findSourceRingPda(feedId, 0, 1, programId)[0].toBase58();
const snapshotKey = findFeedSnapshotPda(feedId, programId)[0].toBase58();
const planKey = findSourcingPlanPda(feedId, 0, 0, programId)[0].toBase58(), sourceKey = findSourceConfigPda(feedId, 0, programId)[0].toBase58();
const [witnessKey, witnessBump] = findOnlyBWitnessPda(feedId, programId);

/** The program's tag 85+77+82 post-image at the authenticated Clock: one fresh ring sample, a qualified OnlyB interval, revision 2. */
function postState(rows: Map<string, Row>, prior: Buffer, wireAge: number) {
  const t = SOURCE_RING_DAMM_ONLYB_V1, post = new Map(rows);
  const ring = bytesOf(rows.get(ringKey)!);
  for (const at of [RING_OFFSETS.newestSlot, RING_OFFSETS.oldestSlot, RING_OFFSETS.completedEndSlot]) ring.writeBigUInt64LE(clockSlot, at);
  const legacy = bytesOf(rows.get(snapshotKey)!);
  legacy.writeBigUInt64LE(legacy.readBigUInt64LE(OFFSETS.snapshotRevision) + 1n, OFFSETS.snapshotRevision);
  for (const at of [OFFSETS.snapshotSlot, OFFSETS.spotSlot, OFFSETS.oldestSourceObservedSlot]) legacy.writeBigUInt64LE(clockSlot, at);
  legacy.writeBigUInt64LE(clockSlot + 150n, OFFSETS.validUntilSlot); legacy.writeBigInt64LE(clockUnix, OFFSETS.snapshotUnixTs);
  const spot = legacy.readBigUInt64LE(OFFSETS.priceX64) | (legacy.readBigUInt64LE(OFFSETS.priceX64 + 8) << 64n);
  const module = Buffer.from(prior);
  module.writeBigUInt64LE(clockSlot, t.lastModuleRefreshSlotOffset); module.writeUInt16LE(t.presenceA | t.presenceQ, t.flagsOffset);
  module.writeBigInt64LE(clockUnix, t.lastObservationUnixTsOffset);
  const u128 = (at: number, value: bigint) => { module.writeBigUInt64LE(value & ((1n << 64n) - 1n), at); module.writeBigUInt64LE(value >> 64n, at + 8); };
  u128(t.lowerX64Offset, spot - spot / 10_000n); u128(t.upperX64Offset, spot + spot / 10_000n);
  module.writeBigUInt64LE(clockSlot, t.endSlotOffset); module.writeBigInt64LE(clockUnix, t.endUnixTsOffset);
  const strong = predictStrongOnlyBPostImage({ legacySnapshot: legacy, feedConfig: bytesOf(rows.get(findFeedConfigPda(feedId, programId)[0].toBase58())!),
    sourcingPlan: bytesOf(rows.get(planKey)!), sourceConfig: bytesOf(rows.get(sourceKey)!), module, wireAge, witness: initOnlyBWitness(witnessBump) });
  post.set(ringKey, rowOf(ring)); post.set(moduleKey, rowOf(module)); post.set(snapshotKey, rowOf(strong.snapshot));
  post.set(witnessKey.toBase58(), rowOf(strong.witness));
  return post;
}

function replay(module: Row) {
  const rows = new Map(state); rows.set(moduleKey, module);
  const simulations: unknown[][] = [];
  const connection = new Connection("http://127.0.0.1:9", "confirmed");
  const handle = async (method: string, args: unknown[]): Promise<any> => {
    const context = { slot: contextSlot };
    const row = (key: string) => {
      const value = rows.get(key) ?? null; const slice = (args[1] as { dataSlice?: { offset: number; length: number } })?.dataSlice;
      return value && slice ? { ...value, data: [Buffer.from(value.data[0], "base64").subarray(slice.offset, slice.offset + slice.length).toString("base64"), "base64"] } : value;
    };
    if (method === "getMultipleAccounts") return { jsonrpc: "2.0", id: "1", result: { context, value: (args[0] as string[]).map(row) } };
    if (method === "getAccountInfo") return { jsonrpc: "2.0", id: "1", result: { context, value: row(args[0] as string) } };
    if (method === "getLatestBlockhash") return blockhash;
    if (method === "simulateTransaction") {
      simulations.push(args);
      const wire = Buffer.from(args[0] as string, "base64"), at = wire.indexOf(Buffer.concat([Buffer.of(82), feedId]));
      const post = postState(rows, bytesOf(module), wire.readUInt16LE(at + 33));
      const accounts = (args[1] as { accounts?: { addresses: string[] } }).accounts?.addresses.map((key) => post.get(key) ?? null) ?? null;
      return { jsonrpc: "2.0", id: "1", result: { context, value: { err: null, logs: [], accounts, unitsConsumed: 200_000, returnData: null } } };
    }
    throw new Error(`unrecorded ${method}`);
  };
  (connection as unknown as { _rpcRequest: typeof handle })._rpcRequest = handle;
  const send = (method: string, args: unknown[]) => ({ send: async () => (await handle(method, args)).result });
  const rpc = { getLatestBlockhash: (config: unknown) => send("getLatestBlockhash", [config]),
    simulateTransaction: (wire: string, config: unknown) => send("simulateTransaction", [wire, config]) };
  const profile = resolveMimirProgramProfile({ cluster: "devnet", programId });
  const payer = address(fixture.payer);
  const plan = planMimirRefresh({ programId: address(programId.toBase58()), payer,
    target: { kind: "classic", feedConfig: address(findFeedConfigPda(feedId, programId)[0].toBase58()) },
    consumer: { instructions: [{ programAddress: address(PublicKey.unique().toBase58()), data: Uint8Array.of(1), accounts: [] }], computeUnits: 10_000 },
    rpc: rpc as never, buildRefreshGroup: createMimirRefreshGroupBuilder({ connection, profile, payer, commitment: "confirmed" }) });
  const envelope = () => buildMimirExistingFeedLiveRefreshEnvelope({ connection, profile, payer: new PublicKey(fixture.payer), commitment: "confirmed",
    feeds: [{ feedId, proofRequirement: "damm-onlyb-interval-v1", strongOnlyB: true }] });
  return { plan, simulations, envelope };
}

const warming = async (module: Row) => {
  const { plan, simulations } = replay(module);
  const error = await plan.then(() => null, (value: unknown) => value);
  assert(error instanceof MimirDammOnlyBIntervalUnavailableError, String(error));
  assert.equal(error.reason, "warming");
  assert.equal(simulations.length, 0);
  return error;
};

// (a) No anchor: typed warming, recovery is exactly tag 77, zero simulations.
{
  const error = await warming(null);
  assert.equal(error.remainingWarmupSeconds, null);
  assert.deepEqual(error.refreshOnlyInstructions.map((ix) => ix.data[0]), [77]);
  console.log("N1091 planner 0 s: no anchor -> warming, tag 77 only, 0 simulations PASS");
}
// (b) Authenticated anchor 119 s old: one second left, no tag 82, zero simulations.
{
  const error = await warming(anchoredModule(119n));
  assert.equal(error.remainingWarmupSeconds, 1n);
  assert.ok(error.refreshOnlyInstructions.every((ix) => ix.data[0] !== 82));
  console.log("N1091 planner 119 s: remainingWarmupSeconds=1, no tag 82, 0 simulations PASS");
}
// (c) Authenticated Clock exactly 120 s after the anchor: tag 85+77+82 is simulated and verifies to an authenticated strong plan.
{
  const { plan, simulations, envelope } = replay(anchoredModule(120n));
  const result = await plan;
  assert.equal(result.mode, "inline");
  if (result.mode !== "inline") throw new Error("unreachable");
  assert.deepEqual(result.instructions.filter((ix) => ix.programAddress === address(programId.toBase58())).map((ix) => ix.data[0]), [85, 77, 82]);
  assert.ok(simulations.length > 0);
  const built = (await envelope()).plans[0]! as unknown as Parameters<typeof captureAuthenticatedMimirLiveRefreshPlan>[0] &
    { instructions: readonly { data: Uint8Array }[]; proof: { mode: string } };
  const authenticated = captureAuthenticatedMimirLiveRefreshPlan(built);
  for (const view of [built, authenticated]) {
    assert.equal(view.proof.mode, "damm-onlyb-interval-v1");
    assert.deepEqual((view.instructions as readonly { data: Uint8Array }[]).map((ix) => ix.data[0]), [85, 77, 82]);
  }
  console.log("N1091 planner 120 s: tag 85+77+82 simulated, authenticated strong OnlyB plan PASS");
}

console.log("dammOnlyBWarmupPlanner tests passed");
