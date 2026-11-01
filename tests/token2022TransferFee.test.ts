import assert from "node:assert/strict";
import bs58 from "bs58";
import type { Address } from "@solana/kit";
import { bytesAddress } from "../src/beta/bytes.js";
import {
  classifyToken2022Mint, classifyToken2022Vault, computeToken2022ClmmPolicyHash, mimirToken2022MintTransferFeeBps, mimirToken2022TransferFeeBps,
  parseToken2022ClmmMint, parseToken2022ClmmVault,
} from "../src/token2022Clmm.js";
import { assertMimirPriceable, mimirAutoClassicPolicy, mimirAutoCompositePolicy } from "../src/beta/params.js";
import { MIMIR_MAINNET_CLASSIC_POLICY } from "../src/create/policy.js";

const T22 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb" as Address;
const key = (i: number) => bytesAddress(Uint8Array.from({ length: 32 }, (_, j) => j < 2 ? (i >> (8 * j)) & 0xff : (j * 5 + 3) & 0xff));
const mintAddress = key(1), vaultAddress = key(2), authority = key(3);

/** TransferFeeConfig (108 B): authorities, withheld u64 @64, older {epoch, max, bps} @72, newer {epoch, max, bps} @90. */
function feeConfig(older: number, newer: number, newerEpoch: bigint, withheld = 0n): Uint8Array {
  const d = new Uint8Array(108), v = new DataView(d.buffer);
  v.setBigUint64(64, withheld, true); v.setUint16(88, older, true); v.setBigUint64(90, newerEpoch, true); v.setUint16(106, newer, true);
  return d;
}
const tlv = (rows: readonly [number, Uint8Array][]) => rows.flatMap(([type, value]) => [type & 0xff, type >> 8, value.length & 0xff, value.length >> 8, ...value]);
function mint(rows: readonly [number, Uint8Array][]): Uint8Array {
  const d = new Uint8Array(166 + tlv(rows).length);
  d[44] = 6; d[45] = 1; d[165] = 1; d.set(tlv(rows), 166);
  return d;
}
function vault(rows: readonly [number, Uint8Array][], amount = 1_000n): Uint8Array {
  const body = tlv(rows), d = new Uint8Array(rows.length ? 166 + body.length : 165), v = new DataView(d.buffer);
  d.set(bs58.decode(mintAddress), 0); d.set(bs58.decode(authority), 32);
  v.setBigUint64(64, amount, true); d[108] = 1;
  if (rows.length) { d[165] = 2; d.set(body, 166); }
  return d;
}
const account = (address: Address, data: Uint8Array) => ({ address, owner: T22, executable: false, data });

// Effective-epoch rule: effective = newer once epoch ≥ newer.epoch, else older; both ≤ 100 bps; fee = max(effective, newer).
assert.equal(mimirToken2022TransferFeeBps(feeConfig(500, 100, 900n), 950n), 100, "older 500 superseded (ANTHROPIC/OPENAI)");
assert.throws(() => mimirToken2022TransferFeeBps(feeConfig(500, 100, 900n), 899n), /above 100 bps/, "older 500 still effective");
assert.equal(mimirToken2022TransferFeeBps(feeConfig(500, 100, 900n)), 100, "no epoch: an older above the cap is taken as superseded");
assert.equal(mimirToken2022TransferFeeBps(feeConfig(30, 50, 900n), 899n), 50, "max(effective, newer)");
assert.equal(mimirToken2022TransferFeeBps(feeConfig(30, 50, 900n), 900n), 50);
assert.throws(() => mimirToken2022TransferFeeBps(feeConfig(30, 101, 2_000n), 900n), /above 100 bps/, "a scheduled raise above the cap is refused at once");
assert.throws(() => mimirToken2022TransferFeeBps(new Uint8Array(107)), /transfer fee config is invalid/);

// Both mint parsers: ext 1 (108 B), ext 16 (129 B, only with ext 1).
{
  const fee = mint([[1, feeConfig(500, 100, 900n)], [16, new Uint8Array(129)]]);
  const lenient = classifyToken2022Mint({ account: account(mintAddress, fee), expectedMint: mintAddress, expectedDecimals: 6, nowUnix: 0n, epoch: 950n });
  assert.deepEqual([lenient.transferFeeBps, lenient.policy.transferFee], [100, true]);
  assert.equal(parseToken2022ClmmMint({ account: account(mintAddress, fee), expectedMint: mintAddress, expectedDecimals: 6 }).policy.transferFee, true);
  assert.equal(mimirToken2022MintTransferFeeBps({ owner: T22, data: fee }), 100);
  assert.equal(mimirToken2022MintTransferFeeBps({ owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as Address, data: new Uint8Array(82) }), 0);
  for (const bad of [mint([[16, new Uint8Array(129)]]), mint([[1, feeConfig(0, 0, 0n)], [16, new Uint8Array(128)]]), mint([[1, new Uint8Array(100)]])]) {
    assert.throws(() => classifyToken2022Mint({ account: account(mintAddress, bad), expectedMint: mintAddress, expectedDecimals: 6, nowUnix: 0n }), /transfer fee/);
    assert.throws(() => parseToken2022ClmmMint({ account: account(mintAddress, bad), expectedMint: mintAddress, expectedDecimals: 6 }), /transfer fee/);
  }
}

// Vault ext 2 (8 B) only next to a fee mint; ext 5 stays refused.
{
  const withAmount = vault([[2, new Uint8Array(8)]]);
  const v = (data: Uint8Array) => ({ account: account(vaultAddress, data), expectedVault: vaultAddress, expectedMint: mintAddress, expectedAuthority: authority });
  assert.equal(classifyToken2022Vault({ ...v(withAmount), mintPolicy: { pausable: false, transferHook: false, transferFee: true } }).amount, 1_000n);
  assert.throws(() => classifyToken2022Vault({ ...v(withAmount), mintPolicy: { pausable: false, transferHook: false } }), /vault extension 2/);
  assert.equal(parseToken2022ClmmVault({ ...v(withAmount), mintPolicy: { pausable: false, transferHookDisabled: false, transferFee: true } }).amount, 1_000n);
  assert.throws(() => parseToken2022ClmmVault({ ...v(withAmount), mintPolicy: { pausable: false, transferHookDisabled: false } }), /transfer fee amount/);
  assert.throws(() => parseToken2022ClmmVault({ ...v(vault([[2, new Uint8Array(9)]])), mintPolicy: { pausable: false, transferHookDisabled: false, transferFee: true } }), /transfer fee amount/);
  assert.throws(() => parseToken2022ClmmVault({ ...v(vault([[5, new Uint8Array(8)]])), mintPolicy: { pausable: false, transferHookDisabled: false, transferFee: true } }), /vault extension 5/);
}

// The policy hash ignores the withheld amounts (they move on every transfer), not the fee schedule.
{
  const hash = (withheld: bigint, encrypted: number, amount: number, older = 500) => computeToken2022ClmmPolicyHash({
    mint: account(mintAddress, mint([[1, feeConfig(older, 100, 900n, withheld)], [16, new Uint8Array(129).fill(encrypted, 65)]])),
    vault: account(vaultAddress, vault([[2, Uint8Array.of(amount, 0, 0, 0, 0, 0, 0, 0)]])) });
  assert.equal(await hash(0n, 0, 0), await hash(77n, 9, 5));
  assert.notEqual(await hash(0n, 0, 0), await hash(0n, 0, 0, 400));
}

// Auto caps: the Classic confidence cap is raised by the fee; floors (Classic and index) are floor + fee.
{
  const dlmm = (step: number) => { const d = new Uint8Array(82); new DataView(d.buffer).setUint16(80, step, true); return d; };
  const clmm = new Uint8Array(240);
  const base = MIMIR_MAINNET_CLASSIC_POLICY;
  const cap = (fee: number) => mimirAutoClassicPolicy({ rows: [{ family: "raydium-clmm", pool: key(9), poolData: clmm, transferFeeBps: fee }], slotMs: 400, base }).policy.maxConfidenceBps;
  assert.equal(cap(100), cap(0) + 100);
  assert.throws(() => assertMimirPriceable({ kind: "classic", policy: { maxConfidenceBps: 104 }, rows: [{ family: "raydium-clmm", pool: key(9), poolData: clmm, transferFeeBps: 100 }] }), /confidence/);
  assertMimirPriceable({ kind: "classic", policy: { maxConfidenceBps: 105 }, rows: [{ family: "raydium-clmm", pool: key(9), poolData: clmm, transferFeeBps: 100 }] });
  const row = { family: "meteora-dlmm" as const, pool: key(9), poolData: dlmm(80), position: 1, sourceConfig: key(10), transferFeeBps: 100 };
  const index = mimirAutoCompositePolicy({ rows: [row, { ...row, position: 2, transferFeeBps: 0 }], slotMs: 400, priceExponent: -8 }).policy;
  assert.equal(index.maxComponentConfidenceBps, Math.ceil(180 * 1.25));
  assert.throws(() => assertMimirPriceable({ kind: "composite", policy: { maxComponentConfidenceBps: 179, maxComponentDispersionBps: 10_000 }, rows: [row] }), /confidence/);
}
console.log("token2022TransferFee ok");
