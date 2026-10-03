import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { type Address } from "@solana/kit";
import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import {
  classifyClassicVault, classifyToken2022ClmmPair, classifyToken2022Mint, classifyToken2022Vault, parseToken2022ClmmMint,
  parseToken2022ClmmVault, token2022EconomicPriceTyped, type Token2022ClmmAccount,
} from "../src/token2022Clmm.js";
import { MIMIR_COND, MIMIR_POWER, predictMimirDegradedSnapshot } from "../src/liveness.js";
import { getMimirWarmingRecovery } from "../src/liveRefresh.js";
import { buildMimirConditionedRefreshBundle, classifyMimirSourceTokenConditions } from "../src/conditionedRefresh.js";
import { decodeRefreshClassicMixedBoundedSnapshotV1Data } from "../src/instructions.js";
import { decodeMimirBetaCaptureCandidate, MIMIR_BETA_TOKEN_2022_PROGRAM_ID, type MimirBetaCapturedAccount } from "../src/beta/capture.js";
import { addressBytes } from "../src/beta/bytes.js";
import { fixtureAddress, makeBetaCaptureFixture } from "./fixtures/betaCaptureFixtures.js";

const T22 = MIMIR_BETA_TOKEN_2022_PROGRAM_ID;
const SPL = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as Address;
const mintAddress = fixtureAddress(901), vaultAddress = fixtureAddress(902), authority = fixtureAddress(903);
const other = fixtureAddress(904);

type Ext = readonly [number, Uint8Array];
const tlv = (exts: readonly Ext[]) => exts.flatMap(([type, payload]) => [type & 0xff, type >> 8, payload.length & 0xff, payload.length >> 8, ...payload]);
const t22Mint = (exts: readonly Ext[], pad = 0): Token2022ClmmAccount => {
  const body = tlv(exts);
  const data = new Uint8Array(166 + body.length + pad);
  data[44] = 6; data[45] = 1; data[165] = 1; data.set(body, 166);
  return { address: mintAddress, owner: T22, data };
};
const t22Vault = (exts: readonly Ext[], state = 1, amount = 5n): Token2022ClmmAccount => {
  const body = tlv(exts);
  const data = new Uint8Array(exts.length ? 166 + body.length : 165);
  data.set(addressBytes(mintAddress), 0); data.set(addressBytes(authority), 32);
  new DataView(data.buffer).setBigUint64(64, amount, true); data[108] = state;
  if (exts.length) { data[165] = 2; data.set(body, 166); }
  return { address: vaultAddress, owner: T22, data };
};
const bytes = (n: number, fill = 0) => new Uint8Array(n).fill(fill);
const u64le = (v: bigint) => { const out = new Uint8Array(8); new DataView(out.buffer).setBigUint64(0, v, true); return out; };
const f64bits = (v: number) => { const view = new DataView(new ArrayBuffer(8)); view.setFloat64(0, v, true); return view.getBigUint64(0, true); };
const scaled = (current: number, ts: bigint, next: number) => Uint8Array.from([...bytes(32), ...u64le(f64bits(current)), ...u64le(ts), ...u64le(f64bits(next))]);
const pointer = (target: Uint8Array) => Uint8Array.from([...bytes(32), ...target]);
const metadata = (pad = 0) => Uint8Array.from([...bytes(32), ...addressBytes(mintAddress), ...bytes(12), ...bytes(4), ...bytes(pad)]);
const pausable = (paused: number) => Uint8Array.from([...bytes(32), paused]);
const hook = (program: number) => Uint8Array.from([...bytes(32, 7), ...bytes(32, program)]);
const classify = (mint: Token2022ClmmAccount, nowUnix = 100n) =>
  classifyToken2022Mint({ account: mint, expectedMint: mintAddress, expectedDecimals: 6, nowUnix });
const fresh = (mint: Token2022ClmmAccount) => {
  try { parseToken2022ClmmMint({ account: mint, expectedMint: mintAddress, expectedDecimals: 6 }); return true; } catch { return false; }
};

const cases: readonly [string, Token2022ClmmAccount, number, number?][] = [
  ["healthy", t22Mint([[18, pointer(addressBytes(mintAddress))], [19, metadata()], [26, pausable(0)]]), 0],
  ["M-PAUSE", t22Mint([[26, pausable(1)]]), MIMIR_COND.PAUSED],
  ["M-HOOK", t22Mint([[14, hook(9)]]), MIMIR_COND.HOOK_ACTIVE],
  ["M-DAS2", t22Mint([[6, Uint8Array.of(2)]]), MIMIR_COND.TOKEN_PROFILE, MIMIR_POWER.DEFAULT_FROZEN],
  ["M-PTR", t22Mint([[18, pointer(addressBytes(other))]]), MIMIR_COND.TOKEN_PROFILE],
  ["M-PTR0", t22Mint([[18, pointer(bytes(32))], [19, metadata()]]), MIMIR_COND.TOKEN_PROFILE],
  ["M-GROW", t22Mint([[18, pointer(addressBytes(mintAddress))], [19, metadata(1100 - 166 - 4 - 68 - 4 - 84)]]), MIMIR_COND.TOKEN_PROFILE],
  ["M-SCALE-ACT", t22Mint([[25, scaled(1e20, 0n, 1e20)]]), MIMIR_COND.SCALE_UNREPRESENTABLE, MIMIR_POWER.SCALED_UI],
  ["M-SCALE-PEND", t22Mint([[25, scaled(1, 1_000n, 1e20)]]), MIMIR_COND.TOKEN_PROFILE, MIMIR_POWER.SCALED_UI],
];
for (const [name, mint, cond, power] of cases) {
  const result = classify(mint);
  assert.equal(result.conditions, cond, name);
  if (power !== undefined) assert.ok((result.mask & power) !== 0, name);
  assert.equal(fresh(mint), cond === 0, `${name}: production accepts iff unconditioned`);
}
assert.ok(t22Mint([[18, pointer(addressBytes(mintAddress))], [19, metadata(1100 - 166 - 4 - 68 - 4 - 84)]]).data.length > 1024);
assert.equal(classify(t22Mint([[25, scaled(1, 1_000n, 1e20)]]), 2_000n).conditions, MIMIR_COND.SCALE_UNREPRESENTABLE);
assert.equal(classify(t22Mint([[26, pausable(0)]])).mask, MIMIR_POWER.PAUSABLE);
for (const structural of [t22Mint([[99, bytes(1)]]), t22Mint([[6, Uint8Array.of(3)]]), t22Mint([[26, pausable(2)]]),
  t22Mint([[25, scaled(-1, 0n, 1)]]), t22Mint([[19, metadata()]]), t22Mint([[18, bytes(63)]])]) {
  assert.throws(() => classify(structural));
  assert.equal(fresh(structural), false);
}

const pausedMint = classify(t22Mint([[26, pausable(1)]]));
const vaultArgs = (account: Token2022ClmmAccount) => ({ account, expectedVault: vaultAddress, expectedMint: mintAddress, expectedAuthority: authority });
assert.deepEqual(classifyToken2022Vault({ ...vaultArgs(t22Vault([[27, bytes(0)]], 2, 0n)), mintPolicy: pausedMint.policy }),
  { amount: 0n, conditions: MIMIR_COND.VAULT_FROZEN });
assert.throws(() => classifyToken2022Vault({ ...vaultArgs(t22Vault([], 1)), mintPolicy: pausedMint.policy }));
assert.throws(() => classifyToken2022Vault({ ...vaultArgs(t22Vault([], 3)), mintPolicy: { pausable: false, transferHook: false } }));
const healthyVault = t22Vault([]);
assert.equal(parseToken2022ClmmVault({ ...vaultArgs(healthyVault), mintPolicy: { pausable: false, transferHookDisabled: false } }).amount,
  classifyToken2022Vault({ ...vaultArgs(healthyVault), mintPolicy: { pausable: false, transferHook: false } }).amount);

const classicVault = (state: number, amount: bigint): Token2022ClmmAccount => ({ ...t22Vault([], state, amount), owner: SPL });
assert.deepEqual(classifyClassicVault(vaultArgs(classicVault(2, 0n))), { amount: 0n, conditions: MIMIR_COND.VAULT_FROZEN });
assert.deepEqual(classifyClassicVault(vaultArgs(classicVault(1, 9n))), { amount: 9n, conditions: 0 });
assert.throws(() => classifyClassicVault(vaultArgs(classicVault(0, 9n))));

assert.equal(token2022EconomicPriceTyped(1n << 127n, 1n << 96n, 1n), null);
assert.equal(token2022EconomicPriceTyped(1n, 1n << 32n, 1n << 96n), null);
assert.equal(token2022EconomicPriceTyped(10n, 1n << 64n, 1n << 64n), 10n);

const classicMint = (address: Address): Token2022ClmmAccount => { const data = new Uint8Array(82); data[44] = 6; data[45] = 1; return { address, owner: SPL, data }; };
const quoteMint = fixtureAddress(905), quoteVault = fixtureAddress(906);
const quoteVaultAccount = (state: number): Token2022ClmmAccount => {
  const data = new Uint8Array(165); data.set(addressBytes(quoteMint), 0); data.set(addressBytes(authority), 32);
  new DataView(data.buffer).setBigUint64(64, 7n, true); data[108] = state; return { address: quoteVault, owner: SPL, data };
};
const pausedPair = classifyToken2022ClmmPair({ baseMint: mintAddress, quoteMint, baseMintAccount: t22Mint([[26, pausable(1)]]),
  quoteMintAccount: classicMint(quoteMint), baseVaultAccount: t22Vault([[27, bytes(0)]]), quoteVaultAccount: quoteVaultAccount(2),
  authority, baseDecimals: 6, quoteDecimals: 6, nowUnix: 100n });
assert.equal(pausedPair.conditions, MIMIR_COND.PAUSED | MIMIR_COND.VAULT_FROZEN);
assert.equal(pausedPair.adapterVersion, 1);
const predicted = classifyMimirSourceTokenConditions({ baseMint: t22Mint([[14, hook(1)]]), quoteMint: classicMint(quoteMint),
  baseVault: t22Vault([[15, bytes(1)]]), quoteVault: quoteVaultAccount(1), baseDecimals: 6, quoteDecimals: 6,
  vaultAuthority: authority, nowUnix: 100n });
assert.equal(predicted.conditions, MIMIR_COND.HOOK_ACTIVE);

// T-SDK-2: capture lists conditioned issuers with their conditions.
const clmm = await makeBetaCaptureFixture("raydium-clmm", { seed: 431 });
const healthyCandidate = await decodeMimirBetaCaptureCandidate(clmm.input);
assert.equal(healthyCandidate.conditions, undefined);
const frozenQuote = { ...clmm.input, accounts: clmm.input.accounts.map((row): MimirBetaCapturedAccount => {
  if (row.address !== clmm.input.expectedPlan.quoteVault) return row;
  const data = Uint8Array.from(row.data); data[108] = 2; return { ...row, data };
}) };
const frozenCandidate = await decodeMimirBetaCaptureCandidate(frozenQuote);
assert.equal(frozenCandidate.conditions, MIMIR_COND.VAULT_FROZEN);
assert.equal(frozenCandidate.pool, healthyCandidate.pool);
const baseMintKey = clmm.input.pair.baseMint, baseVaultKey = clmm.input.expectedPlan.baseVault;
const pausedBase = { ...clmm.input, accounts: clmm.input.accounts.map((row): MimirBetaCapturedAccount => {
  if (row.address === baseMintKey) {
    const data = new Uint8Array(170 + 33); data.set(row.data.subarray(0, 82)); data[165] = 1; data.set(tlv([[26, pausable(1)]]), 166);
    return { ...row, owner: T22, data };
  }
  if (row.address === baseVaultKey) {
    const data = new Uint8Array(170); data.set(row.data.subarray(0, 165)); data[165] = 2; data.set(tlv([[27, bytes(0)]]), 166);
    return { ...row, owner: T22, data };
  }
  return row;
}) };
const pausedCandidate = await decodeMimirBetaCaptureCandidate(pausedBase);
assert.equal(pausedCandidate.conditions, MIMIR_COND.PAUSED);
assert.equal(pausedCandidate.adapterVersion, 1);
assert.ok((pausedCandidate.powersMask! & MIMIR_POWER.PAUSABLE) !== 0);

// S5: conditioned [77…, 83] bundles from cold, FRESH and DEGRADED predecessors.
const vectors = JSON.parse(readFileSync(new URL("./fixtures/liveness/VECTORS.json", import.meta.url), "utf8")) as { vectors: Record<string, { hex: string }> };
const vector = (name: string) => Uint8Array.from(Buffer.from(vectors.vectors[name]!.hex, "hex"));
const programId = new PublicKey(fixtureAddress(910));
const key = (seed: number) => new PublicKey(fixtureAddress(seed));
const tag77 = (seed: number) => new TransactionInstruction({ programId, keys: [{ pubkey: key(seed), isSigner: false, isWritable: true }], data: Buffer.from([77, seed]) });
const bundle = (snapshotData: Uint8Array, sources: Parameters<typeof buildMimirConditionedRefreshBundle>[0]["sources"]) => buildMimirConditionedRefreshBundle({
  programId, feedId: bytes(32, 1), snapshot: key(911), snapshotData, feedConfig: key(912), registry: key(913), sourcingPlan: key(914),
  maxObservationAgeSlots: 30, expectedSourceSetRevision: 1n, expectedPlanHash: bytes(32, 2),
  tag77Prefixes: sources.map((_, index) => tag77(920 + index)), sources });
const spot = (conditions: number) => ({ sourceConfig: key(930), sourceRing: key(931), kind: 0 as const, adapterVersion: 0, conditions });
const cold = bundle(vector("snap_sentinel_src1_feed"), [spot(MIMIR_COND.PAUSED)]);
assert.deepEqual(cold.instructions.map(ix => ix.data[0]), [77, 83]);
assert.equal(cold.expectedPrevSnapshotRevision, 0n);
assert.equal(decodeRefreshClassicMixedBoundedSnapshotV1Data(cold.instructions[1]!.data).proofs[0]!.kind, 0);
const degradedBase = vector("snap_src5_carried_no_price");
const carried = bundle(degradedBase, [spot(0), {
  sourceConfig: key(932), sourceRing: key(933), kind: 1, adapterVersion: 1, conditions: MIMIR_COND.HOOK_ACTIVE }, {
  sourceConfig: key(934), sourceRing: key(935), kind: 2, adapterVersion: 0, conditions: 0 }, {
  sourceConfig: key(936), sourceRing: key(937), kind: 3, adapterVersion: 0, conditions: 0 }]);
assert.equal(carried.expectedPrevSnapshotRevision, new DataView(degradedBase.buffer).getBigUint64(96, true));
assert.equal(carried.conditionedSources, 0b10);
const wire = carried.instructions[4]!.data;
assert.equal(wire[0], 83);
let at = 92;
for (const [kind, length] of [[0, 0], [1, 119], [2, 112], [3, 80]] as const) {
  assert.equal(wire[at], kind); assert.equal(wire.readUInt16LE(at + 1), length);
  assert.ok(wire.subarray(at + 3, at + 3 + length).every(x => x === 0));
  at += 3 + length;
}
assert.equal(at, wire.length);
assert.throws(() => decodeRefreshClassicMixedBoundedSnapshotV1Data(wire), /InvalidMixedBounded/);
const freshBase = bundle(vector("snap_src1_fresh"), [spot(MIMIR_COND.VAULT_FROZEN)]);
assert.equal(freshBase.expectedNewSnapshotRevision, freshBase.expectedPrevSnapshotRevision + 1n);
assert.throws(() => bundle(vector("snap_src1_fresh"), [spot(0)]), /MimirConditionedBundleRequiresCondition/);
assert.throws(() => bundle(vector("cond_zero"), [spot(1)]));
{
  const target = vector("snap_src5_carried_over_src1"), t = new DataView(target.buffer);
  const facts = (base: Uint8Array) => predictMimirDegradedSnapshot(base, { newRevision: t.getBigUint64(96, true), minSources: 1,
    sourceCount: target[252]!, snapshotSource: 5, clock: { slot: t.getBigUint64(156, true), unixTs: t.getBigInt64(164, true) },
    conditionFlags: t.getUint16(180, true), powersMask: t.getUint16(182, true), conditionedSources: target[186]! });
  assert.deepEqual(facts(vector("snap_src1_fresh")), target);
  assert.throws(() => predictMimirDegradedSnapshot(vector("snap_src1_fresh"), { newRevision: t.getBigUint64(96, true), minSources: 1,
    sourceCount: target[252]! + 1, snapshotSource: 5, clock: { slot: 1n, unixTs: 1n }, conditionFlags: 1, powersMask: 0, conditionedSources: 1 }), /UnexpectedSnapshotRevision/);
  const warming = [{ sourceIndex: 0, committedAnchorUnixTs: 100n, readyAtUnixTs: 220n }];
  const recovery = getMimirWarmingRecovery({ semantics: "mixedDegraded", feedId: new Uint8Array(32), warming,
    instructions: [{ data: Buffer.of(77) }, { data: Buffer.of(83) }], instructionRoles: ["source-ring-refresh", "mixed-degraded-snapshot"],
    liveBeforeBuild: { clockUnixTs: 150n }, degraded: { liveness: { publicationUnix: 150n } } });
  assert.equal(recovery?.remainingWarmupSeconds, 70n); assert.equal(recovery?.refreshOnlyInstructions.length, 1);
}
console.log("conditioned preparation tests passed");
