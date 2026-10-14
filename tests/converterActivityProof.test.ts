import assert from "node:assert/strict";
import { evaluateMimirBetaConverterLegs, mimirClassicNativeTail } from "../src/beta/live.js";
import { addressBytes, bytesAddress } from "../src/beta/bytes.js";

const key = (n: number) => bytesAddress(new Uint8Array(32).fill(n));
const DEX = "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo", MIMIR = key(8), P = key(13), OTHER = key(14), NOW = 1800000000n, SLOT = 900n;
const pool = { pool: P, programId: DEX, family: "meteora-dlmm", creation: { adapterType: 3, adapterVersion: 0 } } as never;
const [oracle] = await mimirClassicNativeTail(pool); const lb = new Uint8Array(904); lb.set(addressBytes(oracle!), 552);
const obs = new Uint8Array(128), ov = new DataView(obs.buffer); obs.set([139, 194, 131, 179, 140, 179, 229, 244]);
[8, 16, 24].forEach((o, i) => ov.setBigUint64(o, i ? 3n : 2n, true));
[[400n, 300n], [250n, 150n], [100n, 10n]].forEach(([c, u], i) => { ov.setBigUint64(48 + 32 * i, NOW - c!, true); ov.setBigUint64(56 + 32 * i, NOW - u!, true); });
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
async function run(seq: Tx[]) {
  let reads = 0;
  const rpc = { getSignaturesForAddress: () => ({ send: async () => seq.map((_, i) => ({ signature: `s${i}`, err: null })) }),
    getTransaction: (sig: string, c: { maxSupportedTransactionVersion: number }) => ({ send: async () => {
      reads++; assert.equal(c.maxSupportedTransactionVersion, 1); return tx(seq[Number(sig.slice(1))]!); } }),
    getMultipleAccounts: (keys: string[]) => ({ send: async () => ({ context: { slot: SLOT }, value: keys.map((k) =>
      k === "SysvarC1ock11111111111111111111111111111111" ? account("Sysvar1111111111111111111111111111111111111", clock) : k === P ? account(DEX, lb) : account(DEX, obs)) }) }) };
  const r = await evaluateMimirBetaConverterLegs({ rpc: rpc as never, cluster: "mainnet", feedId: key(9), sourceConfig: key(10), pools: [pool], maxActivityAgeSlots: 50, minContextSlot: SLOT });
  return { leg: r.legs[0]!, reads };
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
console.log("converterActivityProof ok");
