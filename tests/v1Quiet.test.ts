import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Address } from "@solana/kit";
import { decodeMimirBetaCaptureCandidate, type MimirBetaEligiblePool } from "../src/beta/index.js";
import { deriveMimirClassicRecipe, decodeEvidence, encodeEvidence } from "../src/beta/classicExecution.js";
import { validateDegradedSnapshot } from "../src/liveness.js";
import { mimirTemporalModeFromSourceFlags } from "../src/internal/currentPointCore.js";
import { autoChoice, recommend, scoreInput } from "../src/create/recommend.js";
import { autoRowChoice } from "../src/create/recipes.js";
import { makeBetaCaptureFixture } from "./fixtures/betaCaptureFixtures.js";
import { buildMimirV1ClassicDefinition, MIMIR_V1_MAINNET_PROGRAM_ID, mimirV1ClassicQuietStatus } from "../src/v1/index.js";
import * as K from "../src/v1/layout/classic.js";

// New definitions never emit retired source flag 2; legacy flags fail closed in the refresh-mode decoder.
{
  const fixture = await makeBetaCaptureFixture("meteora-dlmm", { seed: 13 });
  const c = await decodeMimirBetaCaptureCandidate(fixture.input);
  const pool = { eligibility: "eligible", family: "meteora-dlmm", programId: c.programId, pool: c.pool, descriptorId: c.descriptorId, descriptorHash: c.descriptorHash,
    readPlan: fixture.input.expectedPlan, canonicalMint0: c.canonicalMint0, canonicalMint1: c.canonicalMint1, canonicalPairKey: c.canonicalPairKey,
    direction: "quote-per-base", baseMint: c.baseMint, quoteMint: c.quoteMint, baseVault: c.baseVault, quoteVault: c.quoteVault,
    adapterVersion: c.adapterVersion, token2022Mint: c.token2022Mint, token2022PolicyHash: c.token2022PolicyHash,
    minLiquidityNative: 1n, minDepthTo50BpsNative: 1_000n, observedSlot: 1n, validThroughSlot: 2n, evidenceHash: "a".repeat(64), creation: fixture.creation,
  } as MimirBetaEligiblePool;
  const physicalAccounts = fixture.creation.staticAccounts.map(({ address }) => {
    const account = fixture.fixtureAccounts.find((row) => row.address === address)!;
    return { address, owner: account.owner, executable: account.executable };
  });
  const recipe = (externalWidth: number) => deriveMimirClassicRecipe({ role: "primary", adapterType: 3, adapterVersion: c.adapterVersion, externalWidth, minSlotGap: 1 });
  const policy = { profile: 0, riskTier: 1, priceExponent: -8, maxDispersionBps: 100, maxSourceActivityAgeSlots: 150, minCoverageRatioBps: 10_000,
    maxConfidenceBps: 300, maxSnapshotAgeSlots: 150, anchorPolicyHash: new Uint8Array(32).fill(7), nativeExceptionHash: new Uint8Array(32).fill(8) };
  const args = { programId: MIMIR_V1_MAINNET_PROGRAM_ID, baseMint: c.baseMint, quoteMint: c.quoteMint, baseDecimals: 9, quoteDecimals: 6, ticker: "QDLMM", variant: 1,
    registryEpoch: 3n, policy, pools: [pool], physicalAccounts };
  for (const row of [recipe(4), recipe(7)]) {
    const { definition } = await buildMimirV1ClassicDefinition({ ...args, rows: [{ recipe: row }] });
    const { sourceImage } = definition.rows[0]!;
    assert.equal(new DataView(sourceImage.buffer, sourceImage.byteOffset).getUint32(K.SRC_OFFSET_FLAGS, true), 0);
  }
  assert.deepEqual([recipe(4).mode, recipe(7).mode], [1, 2], "direct DLMM spot and native");
  assert.equal(autoChoice(pool), null);
  assert.deepEqual(autoRowChoice(pool, true), { recipe: "native-bounded", routeable: false }, "SOL converter stays native");
  const opts = { usdcMint: pool.quoteMint };
  const pick = recommend([pool], opts)!;
  assert.deepEqual([pick.choices, pick.score.pausesWhenQuiet, pick.score.marketFit.eligible], [{}, false, false]);
  assert.equal(scoreInput(pool, autoRowChoice(pool, true), pool.quoteMint).confBps, undefined);
  assert.equal(recommend([pool], { ...opts, require: "market-grade" }), null, "DLMM bin step unavailable");
  const dlmm = { ...pool, minDepthTo50BpsNative: 20_000_000_000n };
  const cpmm = { ...dlmm, pool: c.baseMint, family: "raydium-cpmm" as const, creation: { ...pool.creation, adapterType: 2 as const } };
  const mixed = [dlmm, cpmm];
  assert.deepEqual(recommend(mixed, { ...opts, require: "market-grade" })?.pools, [cpmm], "keep the qualifying native pool");
  assert.deepEqual(Object.values(recommend(mixed, { ...opts, recipe: "native-bounded" })!.choices).map((r) => r.recipe),
    ["native-bounded", "native-bounded"], "a scalar native override applies to the whole set");
  assert.throws(() => mimirTemporalModeFromSourceFlags(2, 3, 0), /InvalidSourceConfig/);
  assert.throws(() => mimirTemporalModeFromSourceFlags(2, 1, 0), /InvalidSourceConfig/);
}

// Defaults per family: native-bounded on CLMM and CPMM, Default elsewhere.
{
  const admitted = (adapterType: number) => ({ creation: { adapterType, adapterVersion: 0, bindingVariant: "direct" } } as never);
  const pick = (adapterType: number) => { try { return autoChoice(admitted(adapterType))?.recipe ?? null; } catch { return "error"; } };
  assert.deepEqual([0, 1, 2, 3, 4, 6, 7].map(pick), [null, "native-bounded", "native-bounded", null, null, null, null]);
}

// The never-deployed receipt bit 0x10 and every higher bit stay reserved.
{
  const base = { declaredWireAge: 150, configuredSourceCount: 1, publishedK: 1, effectiveK: 1, venueCount: 1, correlationDomainCount: 1, quiet: false, sampled: false,
    point: false, commonSupport: true, minRingNewestSlot: 9n, quietLastRefresh: 0n, quietIntervalEnd: 0n, quietIntervalEndSlot: 0n, quietWidthBps: 0, sampledBandBps: 0,
    sampledCloseDeviationBps: 0, supportStart: 100n, supportEnd: 400n, nativeFloor: 0n };
  const bytes = encodeEvidence(base); bytes[7] = 0x18;
  assert.throws(() => decodeEvidence(bytes), /evidence reserved bits/);
  const point = encodeEvidence({ ...base, commonSupport: false, point: true, supportStart: 0n, supportEnd: 0n });
  point[7] = 0x14;
  assert.throws(() => decodeEvidence(point), /evidence reserved bits/);
  const high = encodeEvidence(base); high[7] = 0x28;
  assert.throws(() => decodeEvidence(high), /evidence reserved bits/);

  // Quiet status: unsupported sealed marker is reported, but only a supported duration receipt determines quiet age.
  const prefix = new Uint8Array(512); new DataView(prefix.buffer).setBigInt64(K.OFFSET_SNAPSHOT_UNIX_TS, 470n, true);
  const source = (f: number) => { const s = new Uint8Array(384); new DataView(s.buffer).setUint32(K.SRC_OFFSET_FLAGS, f, true); return { source: s }; };
  const proof = (flags: number) => ({ primary: { flags, supportEnd: 400n } }) as never;
  assert.deepEqual(mimirV1ClassicQuietStatus({ prefix, proof: proof(0x08), rows: [source(2)] }), { sealed: true, tailSecs: 70n, quiet: true });
  assert.deepEqual(mimirV1ClassicQuietStatus({ prefix, proof: proof(0x08), rows: [source(0)] }), { sealed: false, tailSecs: 70n, quiet: true });
  new DataView(prefix.buffer).setBigInt64(K.OFFSET_SNAPSHOT_UNIX_TS, 460n, true);
  assert.equal(mimirV1ClassicQuietStatus({ prefix, proof: proof(0x08), rows: [source(0)] }).quiet, false);
  assert.deepEqual(mimirV1ClassicQuietStatus({ prefix, proof: null, rows: [source(2)] }), { sealed: true, tailSecs: 0n, quiet: false });
}

// A DEGRADED carry with PRICE_STATE_NO (quiet receipt replaced) has no usable price.
{
  const vectors = JSON.parse(readFileSync(new URL("./fixtures/liveness/VECTORS.json", import.meta.url), "utf8")).vectors;
  const s = Uint8Array.from(Buffer.from(vectors.snap_src5_carried_with_price.hex, "hex"));
  assert.notEqual(validateDegradedSnapshot(s).lastUsable, null);
  s[185] = 2;
  const carried = validateDegradedSnapshot(s);
  assert.deepEqual([carried.form, carried.liveness.priceState, carried.lastUsable], ["carried", 2, null]);
}
console.log("v1Quiet ok");
