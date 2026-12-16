import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Address } from "@solana/kit";
import { bytesAddress } from "../src/beta/bytes.js";
import { decodeMimirBetaRegistryContext, MIMIR_REFRESH_FEE_MAX_LAMPORTS } from "../src/beta/context.js";
import {
  assertMimirV1ReclaimNotBatched, buildMimirV1ReclaimExcessRentInstruction, buildMimirV1SetPauseInstruction, buildMimirV1SetRefreshFeeInstruction,
  findMimirV1RegistryPda, MIMIR_V1_MAINNET_PROGRAM_ID, mimirV1CompositeRefreshFeeCap,
} from "../src/v1/build.js";
import { prepareMimirV1ClassicRefresh, prepareMimirV1CompositeRefresh } from "../src/v1/index.js";
import { MIMIR_ERROR_NAMES, mimirProgramErrorUserMessage, parseMimirProgramError } from "../src/errors.js";
import { retryOfProgramCode } from "../src/easy/error.js";
import { freshPriceFeeDrift } from "../src/create/facade.js";
import { staticConnection, v1RegistryAccount } from "./helpers/staticConnection.js";
import { clockAtSlot } from "./helpers/clockAtSlot.js";
import { decodeMimirFusedClassicData } from "../src/beta/classicExecution.js";
import * as C from "../src/v1/layout/common.js";
import * as K from "../src/v1/layout/classic.js";

const program = MIMIR_V1_MAINNET_PROGRAM_ID;
const key = (i: number) => bytesAddress(Uint8Array.from({ length: 32 }, (_, j) => j < 2 ? (i >> (8 * j)) & 0xff : (j * 7 + 1) & 0xff));
const flags = (i: { accounts: readonly { isSigner: boolean; isWritable: boolean }[] }) => i.accounts.map((m) => `${m.isSigner ? "s" : ""}${m.isWritable ? "w" : "r"}`).join(",");
const SYSTEM = "11111111111111111111111111111111";

// Registry @90 fee u32 and @94 share u16 decode; out of program bounds is malformed.
{
  const [registry] = await findMimirV1RegistryPda(program);
  const data = (fee: number, share: number) => Uint8Array.from(Buffer.from(v1RegistryAccount(fee, share).data, "base64"));
  const ctx = await decodeMimirBetaRegistryContext(registry, data(5_000, 8_000));
  assert.deepEqual([ctx.classicRefreshFeeLamports, ctx.refreshOwnerShareBps, ctx.registryEpoch], [5_000, 8_000, 3n]);
  await assert.rejects(decodeMimirBetaRegistryContext(registry, data(MIMIR_REFRESH_FEE_MAX_LAMPORTS + 1, 0)), /out of bounds/);
  await assert.rejects(decodeMimirBetaRegistryContext(registry, data(0, 10_001)), /out of bounds/);
}

// Tag 104 / 105: data and metas `[admin (s), admin_config, registry (w)]`.
{
  const base = { programId: program, admin: key(1), adminConfig: key(2), registry: key(3) };
  const fee = buildMimirV1SetRefreshFeeInstruction({ ...base, classicRefreshFeeLamports: 5_000, refreshOwnerShareBps: 0 });
  assert.deepEqual([...fee.data], [104, 1, 0x88, 0x13, 0, 0, 0, 0]);
  assert.equal(flags(fee), "sr,r,w");
  assert.deepEqual([...buildMimirV1SetRefreshFeeInstruction({ ...base, classicRefreshFeeLamports: 8_000, refreshOwnerShareBps: 8_000 }).data], [104, 1, 0x40, 0x1f, 0, 0, 0x40, 0x1f]);
  assert.throws(() => buildMimirV1SetRefreshFeeInstruction({ ...base, classicRefreshFeeLamports: 1_000_001, refreshOwnerShareBps: 0 }), /INVALID_ARGUMENT/);
  assert.throws(() => buildMimirV1SetRefreshFeeInstruction({ ...base, classicRefreshFeeLamports: 0, refreshOwnerShareBps: 10_001 }), /INVALID_ARGUMENT/);
  const pause = buildMimirV1SetPauseInstruction({ ...base, paused: true });
  assert.deepEqual([...pause.data], [105, 1, 1]);
  assert.equal(flags(pause), "sr,r,w");
  assert.deepEqual([...buildMimirV1SetPauseInstruction({ ...base, paused: false }).data], [105, 1, 0]);
}

// Tag 91 signs the share only for a Classic split. Creator, composite and ticker keep the one-byte form.
{
  const base = { programId: program, target: key(1), creator: key(2) };
  const accounts = { treasury: key(4), registry: key(5) };
  const classic = { ...accounts, expectedOwnerShareBps: 0 };
  const c = buildMimirV1ReclaimExcessRentInstruction({ ...base, classic });
  assert.deepEqual([...c.data], [91, 0, 0]);
  assert.equal(flags(c), "w,sw,w,r");
  assert.deepEqual(c.accounts.map((a) => a.address), [key(1), key(2), key(4), key(5)]);
  const attached = buildMimirV1ReclaimExcessRentInstruction({ ...base, classic: { ...accounts, expectedOwnerShareBps: 10_000 }, asset: key(6) });
  assert.deepEqual([...attached.data], [91, 0x10, 0x27]);
  assert.equal(flags(attached), "w,sw,w,r,r");
  // @ts-expect-error JavaScript callers must also supply the expected share.
  assert.throws(() => buildMimirV1ReclaimExcessRentInstruction({ ...base, classic: accounts }), /INVALID_ARGUMENT/);
  for (const expectedOwnerShareBps of [-1, 0.5, 10_001]) {
    assert.throws(() => buildMimirV1ReclaimExcessRentInstruction({ ...base, classic: { ...accounts, expectedOwnerShareBps } }), /INVALID_ARGUMENT/);
  }
  const creator = buildMimirV1ReclaimExcessRentInstruction(base);
  assert.deepEqual([...creator.data], [91]);
  assert.equal(flags(creator), "w,w");
  assert.deepEqual(creator.accounts.map((a) => a.address), [base.target, base.creator]);
  for (const extra of [{ asset: key(6) }, { tickerClaimOwner: key(3) }]) {
    const simple = buildMimirV1ReclaimExcessRentInstruction({ ...base, ...extra });
    assert.deepEqual([...simple.data], [91]);
    assert.equal(flags(simple), "w,w,r");
  }
  assert.throws(() => buildMimirV1ReclaimExcessRentInstruction({ ...base, tickerClaimOwner: key(3), classic }), /INVALID_ARGUMENT/);
  const fee = buildMimirV1SetRefreshFeeInstruction({ programId: program, admin: key(1), adminConfig: key(2), registry: key(5), classicRefreshFeeLamports: 0, refreshOwnerShareBps: 0 });
  assert.throws(() => assertMimirV1ReclaimNotBatched([c, fee]), /tag104, tag105, tag19/);
  assert.throws(() => assertMimirV1ReclaimNotBatched([{ programAddress: program, accounts: [], data: Uint8Array.of(19, 1) }, c]), /tag104, tag105, tag19/);
  assertMimirV1ReclaimNotBatched([c]);
  assertMimirV1ReclaimNotBatched([fee]);
  assert.throws(() => assertMimirV1ReclaimNotBatched([c, buildMimirV1SetPauseInstruction({ programId: program, admin: key(1), adminConfig: key(2), registry: key(5), paused: true })]), /tag105/);
  assert.throws(() => assertMimirV1ReclaimNotBatched([c, { ...fee, programAddress: key(9) }]), /registry writer/, "any instruction marking the registry writable");
  assertMimirV1ReclaimNotBatched([c, { ...fee, programAddress: key(9), accounts: fee.accounts.map((m) => ({ ...m, isWritable: false })) }]);
}

// Tag 87 cap: zero without an embedded row, else AdminConfig fee at registry fee 0, else base × embedded rows.
assert.equal(mimirV1CompositeRefreshFeeCap({ compositeRefreshFeeLamports: 20_000n, classicRefreshFeeLamports: 0, embeddedRows: 5 }), 20_000n);
assert.equal(mimirV1CompositeRefreshFeeCap({ compositeRefreshFeeLamports: 20_000n, classicRefreshFeeLamports: 5_000, embeddedRows: 5 }), 25_000n);
assert.equal(mimirV1CompositeRefreshFeeCap({ compositeRefreshFeeLamports: 20_000n, classicRefreshFeeLamports: 5_000, embeddedRows: 0 }), 0n);
assert.equal(mimirV1CompositeRefreshFeeCap({ compositeRefreshFeeLamports: 20_000n, classicRefreshFeeLamports: 0, embeddedRows: 0 }), 0n);

// Preparers re-read the registry on every build: the tail and the cap follow the fee, and vanish at fee 0 (rollback precondition).
{
  const dir = new URL("./fixtures/v1Refresh/", import.meta.url);
  const load = (name: string) => JSON.parse(readFileSync(new URL(name, dir), "utf8"));
  const withFee = (f: ReturnType<typeof load>, fee: number) => {
    const accounts = { ...f.accounts };
    for (const [address, account] of Object.entries(accounts)) if (account === null) delete accounts[address];
    return { ...accounts, [registryOf(f.programId)]: { ...v1RegistryAccount(fee, 8_000), owner: f.programId } };
  };
  const registries = new Map<string, string>();
  const registryOf = (p: string) => registries.get(p)!;
  const c = load("sol_usdc_clmm.json");
  registries.set(c.programId, (await findMimirV1RegistryPda(c.programId))[0]);
  const payer = key(77) as Address;
  const zero = await prepareMimirV1ClassicRefresh(staticConnection(c.slot, withFee(c, 0)), c.request.feed, { programId: c.programId, cluster: c.cluster, payer });
  const paid = await prepareMimirV1ClassicRefresh(staticConnection(c.slot, withFee(c, 5_000)), c.request.feed, { programId: c.programId, cluster: c.cluster, payer });
  assert.deepEqual([zero.classicRefreshFeeLamports, zero.refreshFeeLamports], [0, 0n]);
  assert.deepEqual([paid.classicRefreshFeeLamports, paid.refreshFeeLamports], [5_000, 5_000n]);
  assert.deepEqual(paid.instruction.accounts.slice(0, -2), zero.instruction.accounts, "tail only appends");
  assert.deepEqual(paid.instruction.accounts.slice(-2), [{ address: payer, isSigner: true, isWritable: true }, { address: SYSTEM, isSigner: false, isWritable: false }]);
  assert.deepEqual(paid.instruction.data.subarray(0, -8), zero.instruction.data, "fee zero keeps the exact pre-upgrade wire");
  assert.deepEqual([zero, paid].map(p => {
    const r = decodeMimirFusedClassicData(p.instruction.data);
    return [r.wireFormat, r.maxRefreshFeeLamports];
  }), [["legacy", 0n], ["capped", 5_000n]]);
  await assert.rejects(prepareMimirV1ClassicRefresh(staticConnection(c.slot, withFee(c, 5_000)), c.request.feed, { programId: c.programId, cluster: c.cluster }), /pass a payer/);

  // AMM V4 point → interval. Both have the same module size and external vector.
  const f = load("usdc_ammv4_sampled.json"), feed = f.accounts[f.request.feed];
  const data = Buffer.from(feed.data, "base64");
  data[K.CLASSIC_ROWS + C.D_MODE] = C.MODE_SAMPLED_INTERVAL;
  data[K.CLASSIC_ROWS + C.D_TEMPORAL_KIND] = C.TEMPORAL_MTP4_SAMPLED;
  data.writeUInt16LE(1, K.CLASSIC_ROWS + C.D_MIN_SLOT_GAP);
  data.writeUInt32LE(0, K.CLASSIC_ROWS + C.ROW_SOURCE + K.SRC_OFFSET_FLAGS);
  feed.data = data.toString("base64");
  // A full 16-observation MTP4 history consumed 289,802 CU on publish, 114,299 on sample.
  for (const fee of [0, 7]) {
    const publish = await prepareMimirV1ClassicRefresh(staticConnection(f.slot, withFee(f, fee)), f.request.feed,
      { programId: f.programId, cluster: f.cluster, payer });
    assert.equal(publish.computeUnitLimit, 340_000);
    assert.equal(publish.refreshFeeLamports, BigInt(fee));
  }
  const freeSample = await prepareMimirV1ClassicRefresh(staticConnection(f.slot, withFee(f, 0)), f.request.feed,
    { programId: f.programId, cluster: f.cluster, mode: "sample" });
  assert.equal(freeSample.computeUnitLimit, 190_000);
  assert.equal(decodeMimirFusedClassicData(freeSample.instruction.data).wireFormat, "legacy");
  for (const exactSample of [false, true]) for (const samplePayer of [undefined, payer]) {
    const sample = await prepareMimirV1ClassicRefresh(staticConnection(f.slot, withFee(f, 7)), f.request.feed,
      { programId: f.programId, cluster: f.cluster, mode: "sample", exactSample, payer: samplePayer });
    const wire = decodeMimirFusedClassicData(sample.instruction.data);
    assert.equal(sample.computeUnitLimit, 190_000);
    assert.deepEqual([sample.mode, sample.classicRefreshFeeLamports, sample.refreshFeeLamports, wire.wireFormat, wire.maxRefreshFeeLamports],
      ["sample", 7, 0n, "capped", 0n]);
    assert.equal(wire.nextSnapshotRevision, wire.previousSnapshotRevision);
    assert.equal(wire.ensureSample, exactSample ? undefined : true);
    assert.deepEqual(sample.instruction.accounts, f.expected.accounts, "sample never appends payer/System");
  }

  // The final row-planning cohort, not the seed feed read, binds revision, fee cap, tail and returned context slot.
  const registry = registryOf(c.programId), finalSlot = c.slot + 9;
  const finalFeedData = Buffer.from(c.accounts[c.request.feed].data, "base64");
  const finalRevision = finalFeedData.readBigUInt64LE(96) + 7n;
  finalFeedData.writeBigUInt64LE(finalRevision, 96);
  const finalFeed = { ...c.accounts[c.request.feed], data: finalFeedData.toString("base64"), owner: c.programId };
  const finalRegistry = { ...v1RegistryAccount(7_000, 8_000), owner: c.programId };
  const coherent = staticConnection(c.slot, withFee(c, 0));
  const transport = coherent as unknown as { _rpcRequest: (method: string, params: unknown[]) => Promise<any> };
  const request = transport._rpcRequest.bind(coherent);
  transport._rpcRequest = async (method, params) => {
    if (method === "getAccountInfo" && params[0] === registry) throw new Error("classic Registry must be read only in the final cohort");
    const response = await request(method, params);
    const keys = method === "getMultipleAccounts" ? params[0] as string[] : [];
    if (keys.includes(c.request.feed) && keys.includes(registry)) {
      const wire = (a: typeof finalFeed) => ({ data: [a.data, "base64"], owner: a.owner, executable: a.executable, lamports: a.lamports,
        rentEpoch: 0, space: Buffer.from(a.data, "base64").length });
      response.result.context.slot = finalSlot; response.result.value = clockAtSlot(keys, response.result.value, finalSlot);
      response.result.value[keys.indexOf(c.request.feed)] = wire(finalFeed);
      response.result.value[keys.indexOf(registry)] = wire(finalRegistry as typeof finalFeed);
    }
    return response;
  };
  const final = await prepareMimirV1ClassicRefresh(coherent, c.request.feed, { programId: c.programId, cluster: c.cluster, payer });
  const finalRequest = decodeMimirFusedClassicData(final.instruction.data);
  assert.deepEqual([final.contextSlot, final.classicRefreshFeeLamports, final.refreshFeeLamports, finalRequest.previousSnapshotRevision,
    finalRequest.maxRefreshFeeLamports], [BigInt(finalSlot), 7_000, 7_000n, finalRevision, 7_000n]);
  assert.deepEqual(final.instruction.accounts.slice(-2).map((m) => m.address), [payer, SYSTEM], "final nonzero fee emits one payer/System tail");
  await assert.rejects(prepareMimirV1ClassicRefresh(coherent, c.request.feed, { programId: c.programId, cluster: c.cluster }), /pass a payer/,
    "a seed fee of zero cannot bypass the final cohort fee");

  const k = load("composite_n2.json");
  registries.set(k.programId, (await findMimirV1RegistryPda(k.programId))[0]);
  const cap = async (fee: number) => {
    const p = await prepareMimirV1CompositeRefresh(staticConnection(k.slot, withFee(k, fee)), k.request.composite, k.request.payer, { programId: k.programId, cluster: k.cluster });
    return [new DataView(p.instruction.data.buffer, p.instruction.data.byteOffset).getBigUint64(98, true), p.refreshFeeLamports];
  };
  const admin = (await cap(0))[0]!;
  assert.deepEqual(await cap(0), [admin, admin], "fee 0: the AdminConfig fee");
  assert.deepEqual(await cap(5_000), [10_000n, 10_000n], "fee > 0: base × 2 embedded rows");
}

// Signing: the registry fee and the simulated payer debit must match the build.
{
  const t = { requiredSigners: [key(1)], config: { priorityFeeLamports: 0n }, mimirFee: { refreshFeeLamports: 5_000n, classicRefreshFeeLamports: 5_000, writesPayer: false } } as never;
  const reg = (fee: number) => ({ address: key(5), data: Uint8Array.from(Buffer.from(v1RegistryAccount(fee).data, "base64")) });
  assert.equal(await freshPriceFeeDrift(t, reg(5_000), 1_000_000n, 990_000n), null);
  assert.match((await freshPriceFeeDrift(t, reg(8_000), 1_000_000n, 990_000n))!, /changed from 5000 to 8000/);
  assert.match((await freshPriceFeeDrift(t, reg(5_000), 1_000_000n, 989_999n))!, /above the 10000 planned/);
  assert.match((await freshPriceFeeDrift(t, null, null, null))!, /could not be read/);
  const own = { ...(t as object), mimirFee: { refreshFeeLamports: 5_000n, classicRefreshFeeLamports: 5_000, writesPayer: true } } as never;
  assert.equal(await freshPriceFeeDrift(own, reg(5_000), 1_000_000n, 1n), null, "your instructions write the payer: no debit bound");
}

// Errors: fee-tail/cap failures are named, 40 shows the pause, rebuildable fee errors retry now, and 23 names the owner signature.
{
  assert.equal(MIMIR_ERROR_NAMES[131], "ClassicRefreshFeeAccountsMissing");
  assert.equal(MIMIR_ERROR_NAMES[132], "RefreshFeeOutOfBounds");
  assert.equal(MIMIR_ERROR_NAMES[133], "ClassicRefreshFeeCapExceeded");
  const parse = (code: number) => parseMimirProgramError({ message: `Program ${program} failed: custom program error: 0x${code.toString(16)}` }, { programId: program })!;
  assert.match(mimirProgramErrorUserMessage(parse(40))!, /Mimir is paused/);
  assert.match(mimirProgramErrorUserMessage(parse(131))!, /refresh fee/);
  assert.match(mimirProgramErrorUserMessage(parse(133))!, /signed cap/);
  assert.match(mimirProgramErrorUserMessage(parse(133))!, /current registry fee/);
  assert.match(mimirProgramErrorUserMessage(parse(23))!, /live owner must sign/);
  assert.deepEqual([retryOfProgramCode(131), retryOfProgramCode(40), retryOfProgramCode(132), retryOfProgramCode(133)], ["now", "later", "never", "now"]);
}
console.log("v1RefreshFee ok");
