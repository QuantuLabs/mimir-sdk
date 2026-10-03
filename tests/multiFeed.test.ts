import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { address, type Address } from "@solana/kit";
import { PublicKey } from "@solana/web3.js";
import {
  MIMIR_BETA_PROPOSAL_OFFSETS, assertMimirBetaStateTuple, deriveMimirBetaClassicFeedId, deriveMimirBetaFeedPdas,
  encodeMimirBetaIdentityProposalData, readMimirBetaProposalVariant, recoverMimirBetaFeedVariant,
} from "../src/beta/abi.js";
import { findFreeMimirBetaFeedVariant, isMimirBetaVariantOccupied, deriveMimirBetaVariantFinalPdas } from "../src/beta/pairFeeds.js";
import { TEST_FEED_ID, buildTestFeedId } from "../src/fixtures.js";
import { canonicalMintPairFeedId, deriveMintPairFeedId, recoverMintPairFeedVariant } from "../src/mintOracle.js";

type V = { variant: number; preimage_hex: string; feed_id_hex: string; r8_program: string; feed_config: string; feed_snapshot: string;
  sourcing_plan_0_0: string; feed_twap_0: string; feed_collateral_lock: string };
const file = JSON.parse(readFileSync(new URL("./fixtures/multiFeed/VECTORS.json", import.meta.url), "utf8")) as { vectors: V[] };
const b58 = (bytes: Uint8Array) => new PublicKey(bytes).toBase58() as Address;
for (const v of file.vectors) {
  const pre = Buffer.from(v.preimage_hex, "hex");
  const base = pre.subarray(pre.length - 64, pre.length - 32), quote = pre.subarray(pre.length - 32);
  assert.equal(canonicalMintPairFeedId(new PublicKey(base), new PublicKey(quote), v.variant).toString("hex"), v.feed_id_hex);
  const feedId = await deriveMimirBetaClassicFeedId(b58(base), b58(quote), v.variant);
  assert.equal(Buffer.from(new PublicKey(feedId).toBytes()).toString("hex"), v.feed_id_hex);
  const pdas = await deriveMimirBetaFeedPdas({ programId: address(v.r8_program), feedId });
  assert.deepEqual([pdas.feed[0], pdas.snapshot[0], pdas.sourcingPlan[0], pdas.twap[0], pdas.collateralLock[0]],
    [v.feed_config, v.feed_snapshot, v.sourcing_plan_0_0, v.feed_twap_0, v.feed_collateral_lock]);
  assert.deepEqual(await deriveMimirBetaVariantFinalPdas(address(v.r8_program), b58(base), b58(quote), v.variant),
    [v.feed_config, v.sourcing_plan_0_0, v.feed_twap_0, v.feed_snapshot, v.feed_collateral_lock]);
  assert.equal(recoverMimirBetaFeedVariant(b58(base), b58(quote), feedId), v.variant);
  assert.equal(recoverMintPairFeedVariant(new PublicKey(base), new PublicKey(quote), Buffer.from(v.feed_id_hex, "hex")), v.variant);
}
const sol = new PublicKey("So11111111111111111111111111111111111111112"), usdc = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
assert.equal(deriveMintPairFeedId({ mintAddress: sol, quoteMintAddress: usdc, cluster: "mainnet" as never, variant: 4242 }).toString("hex"),
  file.vectors.find(v => v.variant === 4242)!.feed_id_hex);
assert.throws(() => deriveMintPairFeedId({ mintAddress: sol, quoteMintAddress: usdc, cluster: "mainnet" as never, variant: 1, namespace: "x" }),
  /MintOracleVariantWithNamespace/);
assert.equal(recoverMimirBetaFeedVariant(b58(sol.toBytes()), b58(usdc.toBytes()), b58(new Uint8Array(32).fill(1))), null);

const init = { baseMint: b58(sol.toBytes()), quoteMint: b58(usdc.toBytes()), sourceSetRoot: new Uint8Array(32).fill(1), staticAccountsRoot: new Uint8Array(32).fill(2),
  anchorPolicyHash: new Uint8Array(32).fill(3), nativeExceptionHash: new Uint8Array(32).fill(4), adapterMask: 1n, namespaceVersion: 1, planId: 0, planVersion: 0,
  hashSchemeVersion: 1, ringVersion: 1, profile: 0, riskTier: 0, sourceCount: 1, minSources: 1, minVenues: 1, minCorrelationGroups: 1, baseDecimals: 9,
  quoteDecimals: 6, bindingVariants: [0, 0, 0, 0, 0], priceExponent: -8, maxDispersionBps: 100, maxSourceActivityAgeSlots: 150, minCoverageRatioBps: 10_000,
  maxConfidenceBps: 100, maxSnapshotAgeSlots: 150 } as never;
const asset = b58(new Uint8Array(32).fill(9));
const mode2 = encodeMimirBetaIdentityProposalData(init, asset), mode3 = encodeMimirBetaIdentityProposalData(init, asset, 4242);
assert.deepEqual([mode2.length, mode2[1], mode3.length, mode3[1], mode3[270], mode3[271]], [270, 2, 272, 3, 0x92, 0x10]);
assert.deepEqual(mode3.subarray(2, 270), mode2.subarray(2, 270));
assert.deepEqual(encodeMimirBetaIdentityProposalData(init, asset, 0), mode2);

const proposal = (version: 0 | 1, variant: number) => {
  const d = new Uint8Array(608 + 392); const view = new DataView(d.buffer);
  view.setUint16(8, version, true); view.setUint16(10, 608, true);
  if (version === 1) d.fill(7, 464, 496);
  view.setUint16(496, variant, true);
  for (const o of [512, 520, 528, 536]) view.setBigUint64(o, 1n, true);
  d.fill(5, 544, 608);
  return d;
};
const ok = (d: Uint8Array) => { try { assertMimirBetaStateTuple({ kind: "proposal", data: d, sourceCount: 1 }); return true; } catch { return false; } };
assert.deepEqual(MIMIR_BETA_PROPOSAL_OFFSETS, { identityAsset: [464, 496], variant: 496, reservedTail: [498, 512] });
assert.ok(ok(proposal(0, 0)) && ok(proposal(1, 0)) && ok(proposal(1, 4242)) && ok(proposal(1, 65535)));
assert.equal(readMimirBetaProposalVariant(proposal(1, 4242)), 4242);
assert.ok(!ok(proposal(0, 1)) && !ok(proposal(0, 4242)));
for (let i = 498; i < 512; i++) { const d = proposal(1, 4242); d[i] = 1; assert.ok(!ok(d), `tail ${i}`); }
{ const d = proposal(1, 0); d.fill(0, 464, 496); assert.ok(!ok(d)); }

const programId = address(file.vectors[0]!.r8_program);
const system = "11111111111111111111111111111111";
const rpcWith = (occupied: (a: Address) => object | null, calls: { reads: number; addresses: number } = { reads: 0, addresses: 0 }) => ({
  getMultipleAccounts: (addresses: readonly Address[]) => {
    calls.reads += 1; calls.addresses += addresses.length;
    return { send: async () => ({ context: { slot: 10n }, value: addresses.map(occupied) }) };
  },
}) as never;
const acct = (owner: string, len: number, lamports = 1n) => ({ owner, executable: false, lamports, data: [Buffer.alloc(len).toString("base64"), "base64"] });
const pair = { programId, baseMint: b58(sol.toBytes()), quoteMint: b58(usdc.toBytes()) };
const v1Pdas = new Set(await deriveMimirBetaVariantFinalPdas(programId, pair.baseMint, pair.quoteMint, 1));
assert.equal(await isMimirBetaVariantOccupied({ rpc: rpcWith(() => null), ...pair, variant: 1 }), false);
assert.equal(await isMimirBetaVariantOccupied({ rpc: rpcWith(a => (v1Pdas.has(a) ? acct(system, 0, 5_000_000n) : null)), ...pair, variant: 1 }), false);
for (const pda of v1Pdas) {
  assert.equal(await isMimirBetaVariantOccupied({ rpc: rpcWith(a => (a === pda ? acct(system, 1) : null)), ...pair, variant: 1 }), true);
  assert.equal(await isMimirBetaVariantOccupied({ rpc: rpcWith(a => (a === pda ? acct(programId, 352) : null)), ...pair, variant: 1 }), true);
}
const seq = (values: number[]) => { let i = 0; return () => values[i++ % values.length]!; };
const calls = { reads: 0, addresses: 0 };
assert.equal(await findFreeMimirBetaFeedVariant({ rpc: rpcWith(a => (v1Pdas.has(a) ? acct(programId, 1) : null), calls), ...pair, allowV0: false,
  randomU16: seq([0, 1, 7, 9, 11, 13, 15, 17, 19]) }), 7);
assert.deepEqual(calls, { reads: 1, addresses: 40 });
assert.equal(await findFreeMimirBetaFeedVariant({ rpc: rpcWith(() => null), ...pair, allowV0: true, randomU16: seq([3, 4, 5, 6, 7, 8, 9, 10]) }), 0);
assert.equal(await findFreeMimirBetaFeedVariant({ rpc: rpcWith(() => null), ...pair, allowV0: false, randomU16: seq([3, 4, 5, 6, 7, 8, 9, 10]),
  preferProposalFree: v => v === 6 }), 6);
await assert.rejects(findFreeMimirBetaFeedVariant({ rpc: rpcWith(() => acct(programId, 1)), ...pair, allowV0: false, randomU16: seq([3, 4, 5, 6, 7, 8, 9, 10]) }),
  (e: any) => e?.code === "VARIANT_UNAVAILABLE");
assert.equal(await findFreeMimirBetaFeedVariant({ rpc: rpcWith(() => null), ...pair, allowV0: false, indexerOccupied: [1, 2], randomU16: seq([1, 2, 3]) }), 3);
assert.deepEqual(buildTestFeedId(), TEST_FEED_ID);
assert.equal(recoverMintPairFeedVariant(new PublicKey(Buffer.alloc(32, 10)), usdc, buildTestFeedId(4242)), 4242);
console.log("multi-feed variant tests passed");
