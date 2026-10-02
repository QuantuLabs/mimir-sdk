import assert from "node:assert/strict";
import { getAddressDecoder, type Address } from "@solana/kit";
import { deriveMimirBetaPda } from "../src/beta/abi.js";
import { sampledModuleSpecs } from "../src/beta/sampledModuleReview.js";
import type { MimirBetaAccount } from "../src/beta/types.js";
import { createMimirBetaReconciliationSemanticHash } from "../src/beta/reconciliation.js";
import { applyMimirSampledObservation, encodeMimirSampledTemporalModule } from "../src/internal/sampledTemporalCore.js";

const key = (byte: number) => getAddressDecoder().decode(new Uint8Array(32).fill(byte));
const programId = key(171), other = key(0), payer = key(90), ringAddress = key(91);
const feedId = new Uint8Array(32).fill(1);
const rent = 9_799_680n;
const rpc = { getMinimumBalanceForRentExemption: (size: bigint) => ({ send: async () => (assert.equal(size, 1280n), rent) }) } as never;
const [moduleAddress] = await deriveMimirBetaPda({ programId, seed: "source_temporal", values: [feedId, Uint8Array.of(2), Uint8Array.of(4, 0)] });

const record = (slot: bigint, unixTs: bigint) => ({ slot, unixTs, priceX64: 1n << 64n, observationHash: new Uint8Array(32).fill(7) });
const options = { sourceConfig: new Uint8Array(32).fill(3), planHash: new Uint8Array(32).fill(4) };
const first = applyMimirSampledObservation(null, { record: record(100n, 1_000n), observedDepthNative: 10n }, new Uint8Array(32).fill(5), options).state;
const second = applyMimirSampledObservation(first, { record: record(200n, 1_012n), observedDepthNative: 10n }, new Uint8Array(32).fill(5), options).state;
const ring = (slot: bigint) => {
  const data = new Uint8Array(544); data.set(new TextEncoder().encode("MIMIRRNG")); data.set(feedId, 16); data[48] = 2;
  new DataView(data.buffer).setBigUint64(64, slot, true); data.set(new Uint8Array(16).fill(0), 88);
  new DataView(data.buffer).setBigUint64(88, 0n, true); new DataView(data.buffer).setBigUint64(96, 1n, true);
  data.set(new Uint8Array(32).fill(7), 184);
  return { address: ringAddress, owner: programId, executable: false, lamports: 1n, data } satisfies MimirBetaAccount;
};
const module = (data: Uint8Array, lamports = rent, owner = programId, at = moduleAddress) =>
  ({ address: at, owner, executable: false, lamports, data }) satisfies MimirBetaAccount;
const payerAccount = (lamports: bigint) => ({ address: payer, owner: other, executable: false, lamports, data: new Uint8Array() });

const run = (pre: MimirBetaAccount | null, post: MimirBetaAccount | null, slot: bigint, at: Address = moduleAddress,
  payerPost = 1_000_000_000n - rent - 5_000n) => sampledModuleSpecs({ specified: [ringAddress], addresses: [payer, ringAddress, at],
  writableAddresses: [payer, ringAddress, at], before: [payerAccount(1_000_000_000n), ring(slot), pre],
  after: [payerAccount(payerPost), ring(slot), post], payer, programId, rpc });

const created = encodeMimirSampledTemporalModule(first);
assert.deepEqual((await run(null, module(created), 100n)).map((spec) => [spec.transition, spec.dataLengthAfter]), [["create", 1280]]);
await assert.rejects(run(null, module(new Uint8Array(1279)), 100n), /ABI/);
await assert.rejects(run(null, module(created, rent, other), 100n), /ABI/);
await assert.rejects(run(null, module(created, rent - 1n), 100n), /rent/);
await assert.rejects(run(null, module(created), 100n, moduleAddress, 1_000_000_000n - 5_000n), /payer/);
assert.deepEqual(await run(null, module(created, rent, programId, key(92)), 100n, key(92)), []);
const advanced = encodeMimirSampledTemporalModule(second);
assert.deepEqual((await run(module(created), module(advanced), 200n)).map((spec) => spec.transition), ["write"]);
await assert.rejects(run(module(created), module(advanced, rent + 1n), 200n), /data-only/);
const corrupt = Uint8Array.from(advanced); corrupt[0] = 0;
await assert.rejects(run(module(created), module(corrupt), 200n), /codec/);
assert.deepEqual(await sampledModuleSpecs({ specified: [], addresses: [payer], writableAddresses: [payer],
  before: [payerAccount(1n)], after: [payerAccount(1n)], payer, programId, rpc }), []);
const landed = applyMimirSampledObservation(first, { record: record(230n, 1_013n), observedDepthNative: 10n }, new Uint8Array(32).fill(5), options).state;
const hash = (data: Uint8Array, transactionSlot: bigint, blockTime: bigint | null, accountContextSlot = transactionSlot) =>
  createMimirBetaReconciliationSemanticHash({ codec: "sampled-temporal-v4", address: moduleAddress, account: module(data), transactionSlot, accountContextSlot, blockTime });
const simulatedHash = await hash(advanced, 200n, null);
assert.equal(await hash(encodeMimirSampledTemporalModule(landed), 230n, 1_013n, 240n), simulatedHash);
assert.equal(await hash(created, 100n, null), await hash(encodeMimirSampledTemporalModule(applyMimirSampledObservation(null,
  { record: record(130n, 1_007n), observedDepthNative: 10n }, new Uint8Array(32).fill(5), options).state), 130n, 1_007n));
await assert.rejects(hash(encodeMimirSampledTemporalModule(landed), 230n, 1_014n), /finalized transaction/);
await assert.rejects(hash(encodeMimirSampledTemporalModule(landed), 231n, 1_013n), /finalized transaction/);
const rewritten = applyMimirSampledObservation(applyMimirSampledObservation(null, { record: record(101n, 1_001n), observedDepthNative: 10n },
  new Uint8Array(32).fill(5), options).state, { record: record(230n, 1_013n), observedDepthNative: 10n }, new Uint8Array(32).fill(5), options).state;
assert.notEqual(await hash(encodeMimirSampledTemporalModule(rewritten), 230n, 1_013n), simulatedHash);
console.log("sampled module review: ok");
