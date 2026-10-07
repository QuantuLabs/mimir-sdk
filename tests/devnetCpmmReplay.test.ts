import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Connection, PublicKey } from "@solana/web3.js";
import { resolveMimirProgramProfile } from "../src/constants.js";
import { selectMimirClassicProofRequirement } from "../src/refreshGroup.js";
import { buildMimirExistingFeedLiveRefreshEnvelope, captureAuthenticatedMimirLiveRefreshPlan, MimirDammOnlyBIntervalUnavailableError,
  MimirMixedBoundedWarmingError } from "../src/liveRefresh.js";
import { mimirExecutableGenerationPins } from "../src/internal/nativeMonoRefreshCore.js";

// Raw JSON-RPC recorded on rdv (localnet mirror of devnet, devnet-profile program) for JUPRA, a single Raydium CPMM feed.
type Call = { method: string; args: unknown[]; response: unknown };
type Fixture = { programId: string; feedId: string; payer: string; calls: Call[] };
const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8")) as Fixture;
const fixture = load("rdv-devnet-cpmm-quiet-jupra.json");
const [devnetProgram, devnetProgramData] = mimirExecutableGenerationPins("devnet").cpmm;
const [mainnetProgram, mainnetProgramData] = mimirExecutableGenerationPins("mainnet").cpmm;

function replayConnection(fixture: Fixture) {
  const queue = fixture.calls.map((call) => ({ ...call, key: `${call.method}:${JSON.stringify(call.args)}` }));
  const requests: Call[] = [];
  const connection = new Connection("http://127.0.0.1:9", "confirmed");
  (connection as unknown as { _rpcRequest: (method: string, args: unknown[]) => Promise<unknown> })._rpcRequest =
    async (method, args) => {
      const key = `${method}:${JSON.stringify(args)}`;
      const index = queue.findIndex((call) => call.key === key);
      if (index < 0) throw new Error(`unrecorded ${method}`);
      requests.push({ method, args, response: null });
      return queue.splice(index, 1)[0]!.response;
    };
  return { connection, requests };
}

const build = (cluster: "devnet" | "mainnet", fixture = load("rdv-devnet-cpmm-quiet-jupra.json"),
  feed: { proofRequirement: "cpmm-quiet-interval-v2" | "damm-onlyb-interval-v1" | "mixed-bounded-v1"; strongOnlyB?: true } = { proofRequirement: "cpmm-quiet-interval-v2" }) => {
  const replay = replayConnection(fixture);
  const envelope = buildMimirExistingFeedLiveRefreshEnvelope({ connection: replay.connection,
    profile: resolveMimirProgramProfile({ cluster, programId: new PublicKey(fixture.programId) }),
    payer: new PublicKey(fixture.payer), commitment: "confirmed",
    feeds: [{ feedId: Uint8Array.from(Buffer.from(fixture.feedId, "hex")), ...feed }] });
  return { envelope, requests: replay.requests };
};

// A single CPMM feed selects the mixed envelope, whether or not its quiet module exists yet.
for (const cpmmQuiet of [false, true]) {
  assert.equal(selectMimirClassicProofRequirement({ snapshotRevision: 1n, snapshotSource: 1, adapters: [2], ringFlags: [1], cpmmQuiet }),
    "mixed-bounded-v1");
}

// Mixed JUPRA on rdv: busy pool -> native tag 77 (observation form) + tag 83 kind 2; quiet pool -> temporal tag 77 + tag 83 kind 5.
const mixed = { proofRequirement: "mixed-bounded-v1" } as const;
// The native recording predates the V3 kind-2 window: its tag-83 wire no longer matches until re-recorded on the upgraded program.
await assert.rejects(build("devnet", load("rdv-devnet-cpmm-mixed-native-jupra.json"), mixed).envelope, /unrecorded simulateTransaction/);
for (const [name, kind, accounts] of [["rdv-devnet-cpmm-mixed-quiet-jupra.json", 5, 15]] as const) {
  const plan = (await build("devnet", load(name), mixed).envelope).plans[0]! as unknown as {
    instructions: readonly { data: Uint8Array; keys: readonly unknown[] }[]; proof: { mode: string } };
  assert.equal(plan.proof.mode, "mixedBounded", name);
  assert.deepEqual(plan.instructions.map((instruction) => instruction.data[0]), [77, 83], name);
  assert.equal(plan.instructions[0]!.keys.length, accounts, name);
  assert.equal(plan.instructions[1]!.data[92], kind, name);
}

// Neither proof ready (stale native history, no quiet anchor): typed warming with the refresh-only tag 77, no tag 60.
{
  const quiet = load("rdv-devnet-cpmm-mixed-quiet-jupra.json");
  const module = PublicKey.findProgramAddressSync([Buffer.from("source_temporal"), Buffer.from(quiet.feedId, "hex"), Buffer.of(0), Buffer.of(2, 0)],
    new PublicKey(quiet.programId))[0].toBase58();
  for (const call of quiet.calls) {
    const keys = call.args[0];
    if (call.method !== "getMultipleAccounts" || !Array.isArray(keys)) continue;
    keys.forEach((key, index) => { if (key === module) (call.response as { result: { value: unknown[] } }).result.value[index] = null; });
  }
  const error = await build("devnet", quiet, mixed).envelope.then(() => null, (value: unknown) => value);
  assert(error instanceof MimirMixedBoundedWarmingError, String(error));
  assert.deepEqual(error.sources.map((source) => source.committedAnchorUnixTs), [null]);
  assert.deepEqual(error.refreshOnlyInstructions.map((instruction) => instruction.data[0]), [77]);
}

{
  const { envelope, requests } = build("devnet");
  const plan = (await envelope).plans[0]! as unknown as Parameters<typeof captureAuthenticatedMimirLiveRefreshPlan>[0] & {
    instructions: readonly { data: Uint8Array; keys: readonly { pubkey: PublicKey }[] }[]; proof: { mode: string };
  };
  assert.equal(plan.proof.mode, "cpmm-quiet-interval-v2");
  assert.deepEqual(plan.instructions.map((instruction) => instruction.data[0]), [77, 82]);
  const tag77 = plan.instructions[0]!.keys.map((key) => key.pubkey.toBase58());
  assert(tag77.includes(devnetProgram) && tag77.includes(devnetProgramData));
  assert(!tag77.includes(mainnetProgram) && !tag77.includes(mainnetProgramData));
  assert.equal(captureAuthenticatedMimirLiveRefreshPlan(plan).proof.mode, "cpmm-quiet-interval-v2");
  const text = JSON.stringify(requests.map((request) => request.args));
  assert(!text.includes(mainnetProgram) && !text.includes(mainnetProgramData), "no mainnet CPMM pair request");
  const programDataReads = requests.filter((request) => JSON.stringify(request.args).includes(devnetProgramData));
  assert(programDataReads.length > 0);
  for (const request of programDataReads) {
    if (request.method === "simulateTransaction") continue;
    assert.deepEqual((request.args[1] as { dataSlice?: unknown }).dataSlice, { offset: 0, length: 45 });
  }
  assert(requests.some((request) => request.method === "simulateTransaction"));
}

// The same devnet-owned feed fails closed under the mainnet profile.
await assert.rejects(build("mainnet").envelope, /UNKNOWN_CAPTURE_ALLOCATION/);

// Cold strong OnlyB (DAMRA, DAMM v2, no anchor yet) on rdv: typed warming carrying exactly tag 77, before any simulation.
{
  const { envelope, requests } = build("devnet", load("rdv-devnet-damm-onlyb-cold-damra.json"),
    { proofRequirement: "damm-onlyb-interval-v1", strongOnlyB: true });
  const error = await envelope.then(() => null, (value: unknown) => value);
  assert(error instanceof MimirDammOnlyBIntervalUnavailableError);
  assert.equal(error.reason, "warming");
  assert.equal(error.remainingWarmupSeconds, null);
  assert.deepEqual(error.refreshOnlyInstructions.map((instruction) => instruction.data[0]), [77]);
  assert.equal(requests.filter((request) => request.method === "simulateTransaction").length, 0);
}

console.log("devnetCpmmReplay tests passed");
