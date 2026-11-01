import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Address } from "@solana/kit";
import { decodeMimirBetaCaptureCandidate, type MimirBetaEligiblePool } from "../src/beta/index.js";
import { deriveMimirClassicRecipe, decodeEvidence, encodeEvidence } from "../src/beta/classicExecution.js";
import { validateDegradedSnapshot } from "../src/liveness.js";
import { mimirTemporalModeFromSourceFlags } from "../src/internal/currentPointCore.js";
import { autoChoice } from "../src/create/recommend.js";
import { makeBetaCaptureFixture } from "./fixtures/betaCaptureFixtures.js";
import { buildMimirV1ClassicDefinition, MIMIR_V1_MAINNET_PROGRAM_ID, mimirDlmmQuietRows, mimirV1ClassicQuietStatus } from "../src/v1/index.js";
import * as K from "../src/v1/layout/classic.js";

const dlmm = { creation: { adapterType: 3 } } as Pick<MimirBetaEligiblePool, "creation">;
const clmm = { creation: { adapterType: 1 } } as Pick<MimirBetaEligiblePool, "creation">;

// Quiet bit: DLMM native-bounded primaries only, every row required, no current-point / DUAL / interval set.
assert.deepEqual(mimirDlmmQuietRows({ pools: [dlmm], recipes: ["native-bounded"] }), [true]);
assert.deepEqual(mimirDlmmQuietRows({ pools: [dlmm, clmm], recipes: ["native-bounded", "native-bounded"] }), [true, false]);
assert.deepEqual(mimirDlmmQuietRows({ pools: [dlmm, dlmm], recipes: ["native-bounded", "native-bounded"], minSources: 1 }), [false, false], "quorum q < n");
assert.deepEqual(mimirDlmmQuietRows({ pools: [dlmm], recipes: ["native-bounded"], temporalMode: "current-point" }), [false]);
assert.deepEqual(mimirDlmmQuietRows({ pools: [dlmm, dlmm], recipes: ["native-bounded", "current-point"] }), [false, false], "point set");
assert.deepEqual(mimirDlmmQuietRows({ pools: [dlmm], recipes: ["dual-native-point"] }), [false]);
assert.deepEqual(mimirDlmmQuietRows({ pools: [dlmm, dlmm], recipes: ["native-bounded", "damm-onlyb-interval-v1"] }), [false, false], "interval set");
assert.deepEqual(mimirDlmmQuietRows({ pools: [dlmm], recipes: [null] }), [false]);
assert.deepEqual(mimirDlmmQuietRows({ pools: [dlmm], recipes: ["native-bounded"], enabled: false }), [false]);

// Sealed at tag 93: source flags 2 and the NATIVE_QUIET_V1 leaf (a different source set hash); refresh decoders read it as a native row.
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
  const recipe = deriveMimirClassicRecipe({ role: "primary", adapterType: 3, adapterVersion: c.adapterVersion, externalWidth: 7, minSlotGap: 1 });
  const policy = { profile: 0, riskTier: 1, priceExponent: -8, maxDispersionBps: 100, maxSourceActivityAgeSlots: 150, minCoverageRatioBps: 10_000,
    maxConfidenceBps: 300, maxSnapshotAgeSlots: 150, anchorPolicyHash: new Uint8Array(32).fill(7), nativeExceptionHash: new Uint8Array(32).fill(8) };
  const args = { programId: MIMIR_V1_MAINNET_PROGRAM_ID, baseMint: c.baseMint, quoteMint: c.quoteMint, baseDecimals: 9, quoteDecimals: 6, ticker: "QDLMM", variant: 1,
    registryEpoch: 3n, policy, pools: [pool], physicalAccounts, rows: [{ recipe }] };
  const plain = await buildMimirV1ClassicDefinition(args), quiet = await buildMimirV1ClassicDefinition({ ...args, nativeQuietRows: [true] });
  const flags = (d: typeof plain) => new DataView(d.definition.rows[0]!.sourceImage.buffer, d.definition.rows[0]!.sourceImage.byteOffset).getUint32(K.SRC_OFFSET_FLAGS, true);
  assert.deepEqual([flags(plain), flags(quiet)], [0, 2]);
  const setHash = (d: typeof plain) => Buffer.from(d.definition.planImage.subarray(K.PLAN_OFFSET_SOURCE_SET_HASH, K.PLAN_OFFSET_SOURCE_SET_HASH + 32)).toString("hex");
  assert.notEqual(setHash(plain), setHash(quiet));
  assert.deepEqual(autoChoice(pool), { recipe: "native-bounded", routeable: false }, "DLMM default: native-bounded (quiet bit at creation)");
  assert.equal(mimirTemporalModeFromSourceFlags(2, 3, 0), "sampled-interval");
  assert.throws(() => mimirTemporalModeFromSourceFlags(2, 1, 0), /InvalidSourceConfig/);
}

// Defaults per family: native-bounded on CLMM, DLMM and CPMM; Default elsewhere.
{
  const admitted = (adapterType: number) => ({ creation: { adapterType, adapterVersion: 0, bindingVariant: "direct" } } as never);
  const pick = (adapterType: number) => { try { return autoChoice(admitted(adapterType))?.recipe ?? null; } catch { return "error"; } };
  assert.deepEqual([0, 4, 6, 7].map(pick), [null, null, null, null]);
}

// Receipt 0x10 (with common support only) decodes; other new bits stay refused.
{
  const base = { declaredWireAge: 150, configuredSourceCount: 1, publishedK: 1, effectiveK: 1, venueCount: 1, correlationDomainCount: 1, quiet: false, sampled: false,
    point: false, commonSupport: true, minRingNewestSlot: 9n, quietLastRefresh: 0n, quietIntervalEnd: 0n, quietIntervalEndSlot: 0n, quietWidthBps: 0, sampledBandBps: 0,
    sampledCloseDeviationBps: 0, supportStart: 100n, supportEnd: 400n, nativeFloor: 0n };
  const bytes = encodeEvidence({ ...base, nativeQuiet: true });
  assert.equal(bytes[7], 0x18);
  assert.equal(decodeEvidence(bytes).nativeQuiet, true);
  assert.equal(decodeEvidence(encodeEvidence(base)).nativeQuiet, undefined);
  const point = encodeEvidence({ ...base, commonSupport: false, point: true, supportStart: 0n, supportEnd: 0n });
  point[7] = 0x14;
  assert.throws(() => decodeEvidence(point), /evidence reserved bits/);
  const high = encodeEvidence(base); high[7] = 0x28;
  assert.throws(() => decodeEvidence(high), /evidence reserved bits/);

  // Quiet status: sealed bit, receipt flag, snapshot unix − support end.
  const prefix = new Uint8Array(512); new DataView(prefix.buffer).setBigInt64(K.OFFSET_SNAPSHOT_UNIX_TS, 470n, true);
  const source = (f: number) => { const s = new Uint8Array(384); new DataView(s.buffer).setUint32(K.SRC_OFFSET_FLAGS, f, true); return { source: s }; };
  const proof = (flags: number) => ({ primary: { flags, supportEnd: 400n } }) as never;
  assert.deepEqual(mimirV1ClassicQuietStatus({ prefix, proof: proof(0x18), rows: [source(2)] }), { sealed: true, receipt: true, tailSecs: 70n, quiet: true });
  assert.deepEqual(mimirV1ClassicQuietStatus({ prefix, proof: proof(0x08), rows: [source(0)] }), { sealed: false, receipt: false, tailSecs: 70n, quiet: true });
  new DataView(prefix.buffer).setBigInt64(K.OFFSET_SNAPSHOT_UNIX_TS, 460n, true);
  assert.equal(mimirV1ClassicQuietStatus({ prefix, proof: proof(0x08), rows: [source(0)] }).quiet, false);
  assert.equal(mimirV1ClassicQuietStatus({ prefix, proof: null, rows: [source(2)] }).quiet, false);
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
