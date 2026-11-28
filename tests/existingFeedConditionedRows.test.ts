import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PublicKey } from "@solana/web3.js";
import type { Address } from "@solana/kit";
import { prepareMimirV1ClassicRefresh, decodeV1ClassicFeed } from "../src/v1/index.js";
import { decodeSourceConfigHeader } from "../src/internal/nativeMonoRefreshCore.js";
import { SourceAdapterType } from "../src/constants.js";
import { deriveMimirBetaCaptureReadPlan, decodeMimirBetaCaptureCandidate, mimirBetaCaptureScanDescriptors } from "../src/beta/capture.js";
import { decodeMimirBetaCaptureRpcAccount } from "../src/beta/rpc.js";
import { MIMIR_COND } from "../src/liveness.js";
import { staticConnection } from "./helpers/staticConnection.js";
import { makeBetaCaptureFixture, type BetaCaptureFixture } from "./fixtures/betaCaptureFixtures.js";
import type { MimirBetaCaptureCandidateInput } from "../src/beta/capture.js";

// TRUMP/USDC Meteora DLMM row of usdc_dlmm.json with its active bin moved inside the same bin array.
const f = JSON.parse(readFileSync(new URL("./fixtures/v1Refresh/usdc_dlmm.json", import.meta.url), "utf8"));
const header = decodeV1ClassicFeed(Buffer.from(f.accounts[f.request.feed].data, "base64")).rows.map((r) => decodeSourceConfigHeader(r.source))
  .find((h) => h.adapterType === SourceAdapterType.MeteoraDlmm)!;
const POOL = new PublicKey(header.poolOrMarket).toBase58();
const pairData = Buffer.from(f.accounts[POOL].data, "base64");
const index = Math.floor(pairData.readInt32LE(76) / 70);
const arrayKey = PublicKey.findProgramAddressSync([Buffer.from("bin_array"), new PublicKey(POOL).toBuffer(),
  (() => { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(index)); return b; })()], new PublicKey("LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo"))[0].toBase58();
const arrayData = Buffer.from(f.accounts[arrayKey].data, "base64");
const bin = (id: number) => 56 + (id - index * 70) * 144;
const state = (local: number, x: bigint, y: bigint) => {
  const active = index * 70 + local, pair = Buffer.from(pairData), array = Buffer.from(arrayData);
  pair.writeInt32LE(active, 76);
  for (let id = index * 70; id < index * 70 + 70; id++) {
    array.writeBigUInt64LE(id > active ? 1_000_000_000n : 0n, bin(id)); array.writeBigUInt64LE(id < active ? 1_000_000_000n : 0n, bin(id) + 8);
  }
  array.writeBigUInt64LE(x, bin(active)); array.writeBigUInt64LE(y, bin(active) + 8); array.fill(0, bin(active) + 16, bin(active) + 32);
  return { ...f.accounts, [POOL]: { ...f.accounts[POOL], data: pair.toString("base64") }, [arrayKey]: { ...f.accounts[arrayKey], data: array.toString("base64") } };
};
const prepare = (accounts: typeof f.accounts) =>
  prepareMimirV1ClassicRefresh(staticConnection(f.slot, accounts), f.request.feed, { programId: f.programId as Address, cluster: f.cluster });
const metas = (p: Awaited<ReturnType<typeof prepare>>) => p.instruction.accounts.map((a) => `${a.address}:${a.isWritable ? 1 : 0}`);

// The program stamps an edge-of-array active bin holding one token DEPTH_BELOW_FLOOR; the refresh of the existing feed plans it.
for (const [local, x, y] of [[0, 1_000_000_000n, 0n], [69, 0n, 1_000_000_000n]] as const) {
  const reference = await prepare(state(local, 1_000_000_000n, 1_000_000_000n));
  const p = await prepare(state(local, x, y));
  assert.equal(p.mode, "publish", `local ${local}`);
  assert.deepEqual(metas(p), metas(reference), `local ${local}: same row vector as the two-token bin`);
  assert.equal(Buffer.from(p.instruction.data).toString("hex"), Buffer.from(reference.instruction.data).toString("hex"), `local ${local}`);
  assert.deepEqual(p.unavailableRows, [], `local ${local}`);
}

// Creation keeps refusing the same states; the existing-row decode carries the condition.
const clockData = Buffer.from(f.accounts["SysvarC1ock11111111111111111111111111111111"].data, "base64");
const context = { observedSlot: clockData.readBigUInt64LE(0), observedUnixTimestamp: clockData.readBigInt64LE(32) };
const descriptor = mimirBetaCaptureScanDescriptors("mainnet-beta").find((d) => d.family === "meteora-dlmm")!;
const pair = { baseMint: new PublicKey(header.baseMint).toBase58(), quoteMint: new PublicKey(header.quoteMint).toBase58() } as never;
const decode = (accounts: typeof f.accounts, flags: { existingFeed?: boolean; existingRow?: boolean }) => {
  const row = (key: string) => decodeMimirBetaCaptureRpcAccount(key as never, accounts[key] ? { ...accounts[key], data: [accounts[key].data, "base64"] } : null);
  const plan = deriveMimirBetaCaptureReadPlan({ descriptor, primary: row(POOL), pair, context, existingFeed: flags.existingFeed });
  return decodeMimirBetaCaptureCandidate({ descriptor, pair, context, expectedPlan: plan, accounts: plan.allAddresses.map(row), ...flags });
};
for (const [local, x, y] of [[0, 1_000_000_000n, 0n], [69, 0n, 1_000_000_000n]] as const) {
  const accounts = state(local, x, y);
  for (const flags of [{}, { existingFeed: true }]) {
    await assert.rejects(decode(accounts, flags), (e: { code?: string; message: string }) => e.code === "POOL_INELIGIBLE" && /zero DLMM depth/.test(e.message), `local ${local}`);
  }
  const candidate = await decode(accounts, { existingFeed: true, existingRow: true });
  assert.equal(candidate.conditions, MIMIR_COND.DEPTH_BELOW_FLOOR, `local ${local}`);
  const healthy = await decode(state(local, 1_000_000_000n, 1_000_000_000n), { existingFeed: true, existingRow: true });
  assert.equal(healthy.conditions, undefined, `local ${local}: two-token bin`);
}

// One state per relaxed refusal: creation refuses it as before; the existing row decodes it with the program's condition.
const edit = (fixture: BetaCaptureFixture, role: string, write: (data: Uint8Array, view: DataView) => void): MimirBetaCaptureCandidateInput => {
  const target = role === "pool" ? fixture.input.expectedPlan.pool : fixture.fixtureAccounts.find((row) => row.fixtureRole === role)!.address;
  return { ...fixture.input, accounts: fixture.input.accounts.map((row) => {
    if (row.address !== target) return row;
    const data = row.data.slice(); write(data, new DataView(data.buffer)); return { ...row, data };
  }) };
};
const both = (...edits: ((input: MimirBetaCaptureCandidateInput) => MimirBetaCaptureCandidateInput)[]) =>
  (input: MimirBetaCaptureCandidateInput) => edits.reduce((acc, f) => f(acc), input);
const onInput = (fixture: BetaCaptureFixture, role: string, write: (data: Uint8Array, view: DataView) => void) =>
  (input: MimirBetaCaptureCandidateInput) => edit({ ...fixture, input }, role, write);
const virtualQuote = (value: bigint) => (_: Uint8Array, v: DataView) => {
  const encoded = BigInt.asUintN(128, value); v.setBigUint64(245, encoded & ((1n << 64n) - 1n), true); v.setBigUint64(253, encoded >> 64n, true);
};
const pumpFees = (protocol: bigint, creator = 0n) => (_: Uint8Array, v: DataView) => { v.setBigUint64(271, protocol, true); v.setBigUint64(279, creator, true); };
const frozen = (data: Uint8Array) => { data[108] = 2; };
const cases: [label: string, input: () => Promise<MimirBetaCaptureCandidateInput>, refusal: RegExp, cond: number][] = [
  ["Orca zero vault", async () => (await makeBetaCaptureFixture("orca-whirlpool", { baseAmount: 0n })).input, /zero vault reserve/, MIMIR_COND.DEPTH_BELOW_FLOOR],
  ["CLMM zero vault", async () => (await makeBetaCaptureFixture("raydium-clmm", { quoteAmount: 0n })).input, /zero vault reserve/, MIMIR_COND.DEPTH_BELOW_FLOOR],
  ["DAMM v2 zero vault", async () => (await makeBetaCaptureFixture("meteora-damm-v2", { baseAmount: 0n })).input, /zero vault reserve/, MIMIR_COND.DEPTH_BELOW_FLOOR],
  ["CPMM zero vault", async () => (await makeBetaCaptureFixture("raydium-cpmm", { quoteAmount: 0n })).input, /zero vault reserve/, MIMIR_COND.CP_RATIO_UNDEFINED],
  ["CPMM fees equal the vault", async () => { const f = await makeBetaCaptureFixture("raydium-cpmm"); return edit(f, "pool", (_, v) => v.setBigUint64(341, 2_000_000n, true)); },
    /fees exhaust CPMM reserves/, MIMIR_COND.CP_RATIO_UNDEFINED],
  ["AMM v4 zero vault", async () => (await makeBetaCaptureFixture("raydium-amm-v4", { baseAmount: 0n })).input, /zero vault reserve/, MIMIR_COND.CP_RATIO_UNDEFINED],
  ["AMM v4 pnl equals the vault", async () => { const f = await makeBetaCaptureFixture("raydium-amm-v4"); return edit(f, "pool", (_, v) => v.setBigUint64(192, 2_000_000n, true)); },
    /AMM-v4 corrected reserve underflow/, MIMIR_COND.CP_RATIO_UNDEFINED],
  ["AMM v4 depth rounds to zero", async () => (await makeBetaCaptureFixture("raydium-amm-v4", { baseAmount: 1n, quoteAmount: 1n })).input,
    /zero capacity metric/, MIMIR_COND.DEPTH_BELOW_FLOOR],
  ["DLMM zero vault", async () => (await makeBetaCaptureFixture("meteora-dlmm", { baseAmount: 0n })).input, /zero capacity metric/, MIMIR_COND.DEPTH_BELOW_FLOOR],
  ["PumpSwap zero pool base", async () => (await makeBetaCaptureFixture("pumpswap", { seed: 94, baseAmount: 0n })).input,
    /Pump effective\/real reserve is invalid/, MIMIR_COND.CP_RATIO_UNDEFINED],
  ["PumpSwap zero pool base and supply", async () => { const f = await makeBetaCaptureFixture("pumpswap", { seed: 94, baseAmount: 0n });
    return edit(f, "base-mint", (_, v) => v.setBigUint64(36, 0n, true)); }, /pool-native base mint supply is zero/, MIMIR_COND.CP_RATIO_UNDEFINED],
  ["PumpSwap zero effective quote", async () => { const f = await makeBetaCaptureFixture("pumpswap", { seed: 94 }); return edit(f, "pool", virtualQuote(-3_000_000n)); },
    /Pump effective\/real reserve is invalid/, MIMIR_COND.CP_RATIO_UNDEFINED],
  ["PumpSwap zero real quote with pending fees", async () => { const f = await makeBetaCaptureFixture("pumpswap", { seed: 94, quoteAmount: 0n });
    return both(onInput(f, "pool", virtualQuote(1_000_000n)), onInput(f, "pool", pumpFees(5n)))(f.input); },
    /Pump retained fees exhaust the real quote reserve/, MIMIR_COND.DEPTH_BELOW_FLOOR],
  ["PumpSwap fees equal the real quote", async () => { const f = await makeBetaCaptureFixture("pumpswap", { seed: 94 }); return edit(f, "pool", pumpFees(1_000_000n, 2_000_000n)); },
    /Pump retained fees exhaust the real quote reserve/, MIMIR_COND.DEPTH_BELOW_FLOOR],
  ["PumpSwap frozen vault with fees above the real quote", async () => { const f = await makeBetaCaptureFixture("pumpswap", { seed: 94 });
    return both(onInput(f, "pool", pumpFees(3_000_001n)), onInput(f, "quote-vault", frozen))(f.input); },
    /Pump retained fees exhaust the real quote reserve/, MIMIR_COND.VAULT_FROZEN],
];
for (const [label, make, refusal, cond] of cases) {
  const input = await make();
  for (const flags of [{}, { existingFeed: true }]) {
    await assert.rejects(decodeMimirBetaCaptureCandidate({ ...input, ...flags }),
      (e: { code?: string; message: string }) => e.code === "POOL_INELIGIBLE" && refusal.test(e.message), `${label}: creation refuses`);
  }
  const candidate = await decodeMimirBetaCaptureCandidate({ ...input, existingRow: true });
  assert.ok(((candidate.conditions ?? 0) & cond) === cond, `${label}: existing row carries the condition (got ${candidate.conditions})`);
}

// Program hard errors stay refusals for the existing row too.
const kept: [label: string, input: () => Promise<MimirBetaCaptureCandidateInput>, refusal: RegExp][] = [
  ["CPMM fees above the vault", async () => { const f = await makeBetaCaptureFixture("raydium-cpmm"); return edit(f, "pool", (_, v) => v.setBigUint64(341, 2_000_001n, true)); },
    /fees exhaust CPMM reserves/],
  ["AMM v4 pnl above the vault", async () => { const f = await makeBetaCaptureFixture("raydium-amm-v4"); return edit(f, "pool", (_, v) => v.setBigUint64(192, 2_000_001n, true)); },
    /AMM-v4 corrected reserve underflow/],
  ["AMM v4 zero vault under pnl", async () => { const f = await makeBetaCaptureFixture("raydium-amm-v4", { baseAmount: 0n }); return edit(f, "pool", (_, v) => v.setBigUint64(192, 1n, true)); },
    /zero vault reserve|AMM-v4 corrected reserve underflow/],
  ["PumpSwap negative effective quote", async () => { const f = await makeBetaCaptureFixture("pumpswap", { seed: 94 }); return edit(f, "pool", virtualQuote(-3_000_001n)); },
    /Pump effective\/real reserve is invalid/],
  ["PumpSwap fees above the real quote", async () => { const f = await makeBetaCaptureFixture("pumpswap", { seed: 94 }); return edit(f, "pool", pumpFees(3_000_001n)); },
    /Pump retained fees exhaust the real quote reserve/],
];
for (const [label, make, refusal] of kept) {
  const input = await make();
  for (const flags of [{}, { existingFeed: true, existingRow: true }]) {
    await assert.rejects(decodeMimirBetaCaptureCandidate({ ...input, ...flags }),
      (e: { code?: string; message: string }) => e.code === "POOL_INELIGIBLE" && refusal.test(e.message), `${label}: refused`);
  }
}
// The healthy fixtures decode the same with and without the existing-row input.
for (const family of ["orca-whirlpool", "raydium-clmm", "meteora-damm-v2", "raydium-cpmm", "raydium-amm-v4", "meteora-dlmm", "pumpswap"] as const) {
  const { input } = await makeBetaCaptureFixture(family, family === "pumpswap" ? { seed: 94 } : {});
  assert.deepEqual(await decodeMimirBetaCaptureCandidate({ ...input, existingRow: true }), await decodeMimirBetaCaptureCandidate(input), family);
}
console.log("existing-feed conditioned rows: ok");
