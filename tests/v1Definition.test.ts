import assert from "node:assert/strict";
import { getAddressDecoder, type Address } from "@solana/kit";
import { decodeMimirBetaLivePlan, decodeMimirBetaLiveSource } from "../src/beta/liveAbi.js";
import { decodeMimirBetaCaptureCandidate, deriveMimirBetaFeedPdas,
  type MimirBetaEligiblePool } from "../src/beta/index.js";
import { deriveMimirClassicRecipe } from "../src/beta/classicExecution.js";
import { makeBetaCaptureFixture } from "./fixtures/betaCaptureFixtures.js";
import { buildMimirV1ClassicDefinition, decodeV1Descriptor, deriveMimirV1ClassicFeedId, MIMIR_V1_MAINNET_PROGRAM_ID,
  planMimirV1ClassicCreationFromPools } from "../src/v1/index.js";
import * as K from "../src/v1/layout/classic.js";

const addr = (byte: number): Address => getAddressDecoder().decode(Uint8Array.from({ length: 32 }, () => byte));
const programId = MIMIR_V1_MAINNET_PROGRAM_ID;
const fixture = await makeBetaCaptureFixture("raydium-clmm", { seed: 11 });
const c = await decodeMimirBetaCaptureCandidate(fixture.input);
const pool: MimirBetaEligiblePool = {
  eligibility: "eligible", family: "raydium-clmm", programId: c.programId, pool: c.pool, descriptorId: c.descriptorId, descriptorHash: c.descriptorHash,
  readPlan: fixture.input.expectedPlan, canonicalMint0: c.canonicalMint0, canonicalMint1: c.canonicalMint1, canonicalPairKey: c.canonicalPairKey,
  direction: "quote-per-base", baseMint: c.baseMint, quoteMint: c.quoteMint, baseVault: c.baseVault, quoteVault: c.quoteVault,
  adapterVersion: c.adapterVersion, token2022Mint: c.token2022Mint, token2022PolicyHash: c.token2022PolicyHash,
  minLiquidityNative: 1n, minDepthTo50BpsNative: 1_000n, observedSlot: 1n, validThroughSlot: 2n, evidenceHash: "a".repeat(64), creation: fixture.creation,
};
const physicalAccounts = fixture.creation.staticAccounts.map(({ address }) => {
  const account = fixture.fixtureAccounts.find((row) => row.address === address)!;
  return { address, owner: account.owner, executable: account.executable };
});
const recipe = deriveMimirClassicRecipe({ role: "primary", adapterType: 1, adapterVersion: c.adapterVersion, externalWidth: 7, minSlotGap: 1 });
const policy = { profile: 0, riskTier: 3, priceExponent: -8, maxDispersionBps: 100, maxSourceActivityAgeSlots: 150, minCoverageRatioBps: 10_000,
  maxConfidenceBps: 500, maxSnapshotAgeSlots: 150, anchorPolicyHash: new Uint8Array(32).fill(7), nativeExceptionHash: new Uint8Array(32).fill(8) };
const args = { programId, baseMint: c.baseMint, quoteMint: c.quoteMint, baseDecimals: 9, quoteDecimals: 6, ticker: "SOLX", variant: 1,
  registryEpoch: 3n, policy, pools: [pool], physicalAccounts, rows: [{ recipe }] };

const def = await buildMimirV1ClassicDefinition(args);
const feedId = await deriveMimirV1ClassicFeedId(c.baseMint, c.quoteMint, 1);
const pdas = await deriveMimirBetaFeedPdas({ programId, feedId });
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const { feedImage, planImage, rows } = def.definition;
assert.equal(def.feedId, feedId);
assert.equal([feedImage.length, planImage.length, rows[0]!.descriptor.length, rows[0]!.sourceImage.length].join(), "325,320,16,384");
// V0 feed image with the primary ticker, would-be v0 pointers and canonical bumps under the V1 id.
assert.equal(new TextDecoder().decode(feedImage.subarray(0, 8)), "MIMIRCFG");
assert.equal(view(feedImage).getUint16(K.CFG_OFFSET_VERSION, true), 0);
assert.equal(view(feedImage).getUint16(K.CFG_OFFSET_HEADER_LEN, true), 325);
assert.equal(view(feedImage).getUint32(K.CFG_OFFSET_FLAGS, true), 1);
assert.deepEqual([...feedImage.subarray(313, 325)], [4, ..."SOLX"].map((x) => typeof x === "string" ? x.charCodeAt(0) : x).concat(Array(7).fill(0)));
assert.equal(feedImage[K.CFG_OFFSET_BUMP], pdas.feed[1]);
assert.equal(feedImage[K.CFG_OFFSET_LIFECYCLE_STATE], 3);
assert.equal(view(feedImage).getBigUint64(K.CFG_OFFSET_REGISTRY_EPOCH, true), 3n);
assert.equal(getAddressDecoder().decode(feedImage.subarray(K.CFG_OFFSET_DEFAULT_SOURCING_PLAN, K.CFG_OFFSET_DEFAULT_SOURCING_PLAN + 32)), pdas.sourcingPlan[0]);
// Plan image decodes with the v1 codec (plan hash re-derived there).
const plan = await decodeMimirBetaLivePlan(planImage);
assert.equal(plan.status, 0); assert.equal(plan.minSources, 1); assert.equal(planImage[K.PLAN_OFFSET_BUMP], pdas.sourcingPlan[1]);
assert.equal(getAddressDecoder().decode(planImage.subarray(K.PLAN_OFFSET_TWAP_STATE, K.PLAN_OFFSET_TWAP_STATE + 32)), pdas.twap[0]);
assert.deepEqual(planImage.subarray(K.PLAN_OFFSET_PLAN_HASH, K.PLAN_OFFSET_PLAN_HASH + 32), def.planHash);
// Source image decodes with the v1 codec and carries the canonical R-08 bump.
const source = decodeMimirBetaLiveSource(rows[0]!.sourceImage);
assert.equal(source.sourceIndex, 0); assert.equal(source.adapterType, 1);
assert.equal(source.poolOrMarket.length, 32);
// Descriptor: static binding v1, no module; exact length n=1 s=0 = rows end + full membership.
const d = decodeV1Descriptor(rows[0]!.descriptor);
assert.equal(d.externalWidth, 7); assert.equal(d.bindingVersion, 1); assert.equal(d.moduleLen, 0);
assert.equal(def.exactLen, 1558 + 944 + 4 + 65 * d.bindingWidth);

// Planner: one SINGLE CREATE_CLASSIC tx, `663 + 400n` B of data, 10 fixed metas + the vector, 4-char tariff = base / 2.
const externals = Array.from({ length: 7 }, (_, i) => addr(60 + i));
const planned = await planMimirV1ClassicCreationFromPools({ ...args, rows: [{ recipe, externals }], payer: addr(50), colaMint: addr(51), colaBaseAmountRaw: 1_000n });
const ix = planned.plan.instructions.at(-1)!;
assert.equal(planned.plan.instructions.length, 1);
assert.equal(ix.data.length, 663 + 400);
assert.deepEqual([...ix.data.subarray(0, 8)], [93, 1, 0, 1, 0, def.feedBump, ix.data[6], ix.data[7]]);
assert.equal(view(ix.data).getBigUint64(8, true), 500n);
assert.equal(view(ix.data).getUint16(ix.data.length - 2, true), 1);
assert.equal(ix.accounts.length, 10 + 7);
assert.equal(ix.accounts[1]!.address, def.feed);

// Refusals: variant/feed mismatch is impossible by construction; quote wSOL needs the SOL feed; tier floors.
await assert.rejects(buildMimirV1ClassicDefinition({ ...args, policy: { ...policy, riskTier: 1 } }), /risk-tier floors/);
await assert.rejects(buildMimirV1ClassicDefinition({ ...args, rows: [] }), /1-5 pools/);
console.log("v1Definition ok");
