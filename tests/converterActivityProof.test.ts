import assert from "node:assert/strict";
import { evaluateMimirBetaConverterLegs, mimirClassicNativeTail, rankMimirBetaConverterEligibility } from "../src/beta/live.js";
import { addressBytes, bytesAddress } from "../src/beta/bytes.js";

const key = (n: number) => bytesAddress(new Uint8Array(32).fill(n));
const DEX = "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo", MIMIR = key(8), P = key(13), OTHER = key(14), NOW = 1800000000n, SLOT = 900n;
const pool = { pool: P, programId: DEX, family: "meteora-dlmm", creation: { adapterType: 3, adapterVersion: 0 } } as never;
const [oracle] = await mimirClassicNativeTail(pool); const lb = new Uint8Array(904); lb.set(addressBytes(oracle!), 552);
function oracleAt(entries: bigint[][]) {
  const obs = new Uint8Array(128), ov = new DataView(obs.buffer); obs.set([139, 194, 131, 179, 140, 179, 229, 244]);
  [8, 16, 24].forEach((o, i) => ov.setBigUint64(o, i ? 3n : 2n, true));
  entries.forEach(([c, u], i) => { ov.setBigUint64(48 + 32 * i, NOW - c!, true); ov.setBigUint64(56 + 32 * i, NOW - u!, true); });
  return obs;
}
const at = (newest: bigint) => oracleAt([[400n, 300n], [250n, 150n], [100n, newest]]);
const clock = new Uint8Array(40), cv = new DataView(clock.buffer); cv.setBigUint64(0, SLOT, true); cv.setBigInt64(32, NOW, true);
const account = (owner: string, data: Uint8Array) => ({ owner, data, executable: false, lamports: 1n });
// keys: 0 payer, 1 P, 2 OTHER, 3 MIMIR, 4 DEX
type Tx = { outer: [number, number[]][]; inner?: [number, number[]][]; logs: string[]; slot?: bigint; err?: unknown };
const tx = (t: Tx) => ({ slot: t.slot ?? 895n, version: 1, meta: { err: t.err ?? null, logMessages: t.logs, loadedAddresses: { writable: [], readonly: [] },
  innerInstructions: t.inner ? [{ index: 0, instructions: t.inner.map(([p, accounts]) => ({ programIdIndex: p, accounts, data: "" })) }] : [] },
  transaction: { message: { accountKeys: [key(1), P, OTHER, MIMIR, DEX], header: { numRequiredSignatures: 1, numReadonlySignedAccounts: 0, numReadonlyUnsignedAccounts: 2 },
    instructions: t.outer.map(([p, accounts]) => ({ programIdIndex: p, accounts, data: "" })) } } });
const swap: Tx = { outer: [[4, [1, 0]]], logs: [`Program ${DEX} invoke [1]`, `Program log: success`, `Program ${DEX} success`] };
const refresh: Tx = { outer: [[3, [1, 0]]], logs: [`Program ${MIMIR} invoke [1]`, `Program ${MIMIR} success`] };
// The default native observation is 10 s old (25 slots), outside the default 20-slot bound, so the transaction proof decides.
async function run(seq: Tx[], limit = 20, obs = at(10n), feedId = key(9)) {
  let reads = 0; const calls: string[] = [];
  const rpc = { getSignaturesForAddress: () => ({ send: async () => { calls.push("gsfa"); return seq.map((_, i) => ({ signature: `s${i}`, err: null })); } }),
    getTransaction: (sig: string, c: { maxSupportedTransactionVersion: number }) => ({ send: async () => {
      reads++; assert.equal(c.maxSupportedTransactionVersion, 1); return tx(seq[Number(sig.slice(1))]!); } }),
    getMultipleAccounts: (keys: string[]) => ({ send: async () => { calls.push("cohort"); return { context: { slot: SLOT }, value: keys.map((k) =>
      k === "SysvarC1ock11111111111111111111111111111111" ? account("Sysvar1111111111111111111111111111111111111", clock) : k === P ? account(DEX, lb) : account(DEX, obs)) }; } }) };
  const r = await evaluateMimirBetaConverterLegs({ rpc: rpc as never, cluster: "mainnet", feedId, sourceConfig: key(10), pools: [pool], maxActivityAgeSlots: limit, minContextSlot: SLOT });
  return { r, leg: r.legs[0]!, reads, calls };
}
assert.equal((await run([swap])).leg.lastActivitySlot, 895n);
const caught: Tx = { outer: [[3, [1]]], inner: [[4, [1]]],
  logs: [`Program ${MIMIR} invoke [1]`, `Program ${DEX} invoke [2]`, `Program ${DEX} failed: custom program error: 0x1`, `Program ${MIMIR} success`] };
const unbound: Tx = { outer: [[4, [2, 0]], [3, [1]]], logs: [`Program ${DEX} invoke [1]`, `Program ${DEX} success`, `Program ${MIMIR} invoke [1]`, `Program ${MIMIR} success`] };
const readonlyPool: Tx = { outer: [[4, [3]]], logs: [`Program ${DEX} invoke [1]`, `Program ${DEX} success`] };
const truncated: Tx = { ...swap, logs: ["Log truncated"] };
for (const bad of [caught, unbound, readonlyPool, truncated, { ...swap, err: { InstructionError: [0, "Custom"] } }]) assert.equal((await run([bad])).leg.reason, "activity-unproven");
const late = await run([refresh, refresh, refresh, refresh, refresh, swap]);
assert.deepEqual([late.leg.eligible, late.leg.lastActivitySlot, late.reads], [true, 895n, 6]);
const budget = await run([caught, caught, caught, swap]);
assert.deepEqual([budget.leg.reason, budget.reads], ["activity-unproven", 3]);
const window = await run([...Array(25).fill(refresh), swap]);
assert.deepEqual([window.leg.reason, window.reads], ["activity-unproven", 25]);
const fresh = await run([], 50);
assert.deepEqual([fresh.leg.eligible, fresh.leg.nativeAgeSecs, fresh.leg.lastActivitySlot, fresh.leg.activityAgeSlots, fresh.r.headroomSlots, fresh.reads, fresh.calls],
  [true, 10n, 875n, 25n, 25n, 0, ["cohort"]], "a fresh native observation proves the trade without transaction history");
const edge = await run([], 25);
assert.deepEqual([edge.leg.eligible, edge.leg.activityAgeSlots, edge.calls], [true, 25n, ["cohort"]], "10 s = 25 slots of 400 ms is inside a 25-slot bound");
const fallback = await run([swap]);
assert.deepEqual([fallback.leg.eligible, fallback.leg.lastActivitySlot, fallback.leg.activityAgeSlots, fallback.reads, fallback.calls],
  [true, 895n, 5n, 1, ["cohort", "gsfa"]], "a ready but too old native observation falls back to the transaction proof after the cohort");
const notReady = await run([swap], 50, oracleAt([[400n, 300n], [250n, 150n], [130n, 90n]]));
assert.deepEqual([notReady.leg.reason, notReady.reads, notReady.calls], ["native-not-ready", 0, ["cohort"]], "native-not-ready needs no transaction history");
const unproven = await run([]);
assert.deepEqual([unproven.leg.reason, unproven.calls], ["activity-unproven", ["cohort", "gsfa"]], "too old native and no proof stays unproven");
const nativeTie = await run([], 20, at(2n), key(21)), proofTie = await run([swap], 20, at(10n), key(20)), nativeLow = await run([], 20, at(4n), key(19));
assert.deepEqual([nativeTie.r.headroomSlots, proofTie.r.headroomSlots, nativeLow.r.headroomSlots], [15n, 15n, 10n]);
assert.deepEqual(rankMimirBetaConverterEligibility([nativeLow.r, nativeTie.r, proofTie.r, unproven.r]).map(({ feedId }) => feedId), [key(20), key(21), key(19), key(9)],
  "native and transaction evidence rank by the same headroom, then feed identity");
console.log("converterActivityProof ok");
