import { getCompiledTransactionMessageDecoder } from "@solana/transaction-messages";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { address, type Address } from "@solana/kit";
import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { addressBytes, bytesAddress } from "../src/beta/bytes.js";
import { buildMimirBetaClassicSourceArtifacts, deriveMimirBetaClassicFeedId, deriveMimirBetaFeedPdas,
  deriveMimirBetaPda } from "../src/beta/abi.js";
import { decodeMimirBetaCaptureCandidate, deriveMimirBetaCaptureReadPlan,
  MIMIR_BETA_TOKEN_2022_PROGRAM_ID } from "../src/beta/capture.js";
import { buildMimirBetaPoolCreationBinding } from "../src/beta/discovery.js";
import { computeLifecycleSourceSetRoot, computeLifecycleSourcingPlanHash, decodeLifecycleFeedConfigHeader, decodeSourceConfigHeader,
  decodeFeedTwapStateHeader, decodeSourcingPlanHeader } from "../src/codec.js";
import { CONFIG_OFFSETS, OFFSETS, PLAN_OFFSETS, REGISTRY_OFFSETS, RING_OFFSETS, SOURCE_OFFSETS,
  TWAP_OFFSETS, RAYDIUM_CLMM_MAINNET_PROGRAM_ID, RAYDIUM_CLMM_POOL_STATE_DISCRIMINATOR,
  RAYDIUM_CPMM_MAINNET_PROGRAM_ID, RAYDIUM_CPMM_MAINNET_PROGRAM_DATA_ID,
  CPMM_QUIET_TEMPORAL_MODULE_V2, SnapshotSource, SnapshotStatus,
  RAYDIUM_CPMM_POOL_OFFSET_MINT_0_DECIMALS, RAYDIUM_CPMM_POOL_OFFSET_MINT_1_DECIMALS,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_MINT, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_VAULT,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_MINT, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_VAULT,
  resolveMimirProgramProfile } from "../src/constants.js";
import { buildTestMeteoraDlmmSourceConfigHeader, buildTestRaydiumClmmSourceConfigHeader } from "../src/fixtures.js";
import { findFeedTwapPda, findSourceTemporalPda } from "../src/pda.js";
import { verifyMimirMonoPoolRefreshReadBundle } from "../src/consumer.js";
import { prepareMimirBetaMonoPoolRefreshEvidence } from "../src/beta/live.js";
import { mimirExecutableGenerationPins } from "../src/internal/nativeMonoRefreshCore.js";
import { decodeLifecycleFeedSnapshotSentinel, decodeLifecycleFeedTwapSentinel,
  decodeMimirBrowserCompositeSnapshotHeader, decodeMimirBrowserSourceRingV1, decodeMimirBrowserSourceRingV1Sentinel,
  decodeMimirBrowserCpmmQuietTemporalModuleV2, raydiumCpmmPoolToken0IsBaseForFeed,
  parseRaydiumClmmNativeTwapObservationState,
  selectRaydiumClmmNativeTwapObservationSample, computeRaydiumClmmNativeTwapObservationFingerprint,
  computeMeteoraDlmmNativeTwapPriceX64, extractMeteoraDlmmNativeTwapSample,
  MimirNativeTwapUnavailableError,
} from "../src/internal/nativeMonoRefreshCore.js";
import { extractRaydiumClmmNativeTwapObservationSample, computeRaydiumClmmNativeTwapPriceX64,
  readRaydiumClmmPoolCurrentTick } from "../src/publicApi.js";
import type { RaydiumClmmNativeTwapObservationSample, Token2022ClmmAccount } from "../src/publicApi.js";
import type { MimirBetaEligiblePool } from "../src/beta/discovery.js";
import { fixtureAddress, makeBetaCaptureFixture } from "./fixtures/betaCaptureFixtures.js";
import { SourceDirection } from "../src/sourceDirection.js";
import type { FeedConfigHeader, SourceConfigHeader } from "../src/types.js";
const compositeSnapshot = (componentCount: number) => {
  const data = new Uint8Array(720); const view = new DataView(data.buffer);
  data.set(new TextEncoder().encode("MIMIRCSP")); view.setUint16(10, 720, true);
  data.fill(1, 16, 48); data.fill(2, 48, 80);
  for (const offset of [80, 88, 96, 112, 136, 152]) view.setBigUint64(offset, 1n, true);
  view.setBigUint64(120, 21n, true); data[105] = 4; data[107] = 4; data[109] = componentCount;
  view.setBigUint64(168, 1n, true); view.setBigUint64(184, 1n, true); view.setBigUint64(200, 1n, true);
  data.fill(1, 248, 312); data[313] = 1;
  for (let index = 0; index < componentCount; index += 1) {
    const offset = 320 + index * 80;
    data.fill(index + 3, offset, offset + 32); view.setBigUint64(offset + 32, 1n, true);
    view.setBigUint64(offset + 40, 1n, true); view.setBigUint64(offset + 48, 1n, true);
    view.setBigUint64(offset + 64, 1n, true);
  }
  return data;
};

// Fixed-E math exercises real existing native fingerprint openings, independently of public authority.
{
  const { projectMimirMixedBoundedV1: project } = await import("../src/internal/mixedBoundedCore.js");
  const { computeRaydiumCpmmNativeBoundedFingerprint: v2 } = await import("../src/internal/nativeMonoRefreshCore.js");
  const fingerprint = (row: { observationState: Uint8Array; oldTimestamp: bigint; newTimestamp: bigint;
    oldCumulativeToken0PriceX32: bigint; newCumulativeToken0PriceX32: bigint; price: bigint }) => v2(row.observationState, {
    startTimestamp: row.oldTimestamp, endTimestamp: row.newTimestamp, startCumulativeX32: row.oldCumulativeToken0PriceX32,
    endCumulativeX32: row.newCumulativeToken0PriceX32, lowerX64: row.price, upperX64: row.price, centerX64: 0n });
  const key = (value: number) => new PublicKey(new Uint8Array(32).fill(value));
  const feed = { maxConfidenceBps: 10000, maxDispersionBps: 10000, maxSourceActivityAgeSlots: 150,
    maxSnapshotAgeSlots: 150, minSourceCount: 3, minVenueCount: 3, minCorrelationGroupCount: 3 } as FeedConfigHeader;
  const plan = { planHash: key(1).toBytes(), maxSourceActivityAgeSlots: 150, maxDispersionBps: 10000,
    minSources: 3, minVenues: 3, minCorrelationGroups: 3 } as any;
  const source = (sourceIndex: number, price: bigint, group: number, finite: boolean, loss: bigint) => {
    const oracle = key(20 + sourceIndex).toBytes();
    const proof = finite ? { kind: 2 as const, oraclePubkey: oracle, oldTimestamp: 86n, newTimestamp: 220n,
      selectedOldCumulative: 0n, selectedNewCumulative: 120n, lowerX64: price, upperX64: price } : { kind: 0 as const };
    const hash = finite ? fingerprint({ observationState: oracle, oldTimestamp: 86n, newTimestamp: 220n,
      oldCumulativeToken0PriceX32: 0n, newCumulativeToken0PriceX32: 120n, price }) : key(40).toBytes();
    return { sourceConfig: key(10 + sourceIndex), proof,
      config: { sourceIndex, adapterType: finite ? 2 : 0, adapterVersion: 0, maxSourceWeightBps: 10000,
        routeCorrelationGroup: group, venueGroup: group, sourceConfigRevision: 1n, sourceSetRevision: 1n } as SourceConfigHeader,
      ring: { sourceIndex, newestSlot: 100n, completedEndSlot: 100n, completedActivitySlot: 0n, windowFlags: finite ? 7 : 1,
        lastPriceX64: price, completedPriceX64: price, sourceWeightBps: 10000, routeCorrelationGroup: group,
        sourceConfigRevision: 1n, sourceSetRevision: 1n, selectedPlanHash: plan.planHash, lastObservationHash: hash,
        completedMaxConfidenceBps: 0, completedMinEconLossFloorNative: loss, completedMinCapitalRequiredFloorNative: loss * 2n } as any };
  };
  const sources = [source(0, 105n, 0, false, 1n), source(1, 105n, 2, false, 9n),
    source(2, 100n, 1, true, 2n), source(3, 110n, 2, true, 3n)];
  const input = { feed, plan, programId: key(99), clock: { slot: 100n, unixTs: 220n }, maxObservationAgeSlots: 150, sources };
  const result = project(input);
  assert.deepEqual(result.effectiveSources, [{ sourceIndex: 0, weightBps: 3334 }, { sourceIndex: 2, weightBps: 3333 }, { sourceIndex: 3, weightBps: 3333 }]);
  assert.equal(result.qualifiedMask, 12n); assert.equal(result.qualifiedWeightBps, 6666);
  assert.equal(result.priceX64, 105n, "UNKNOWN can decide the authenticated point median");
  assert.equal(result.lowerX64, 100n); assert.equal(result.upperX64, 110n);
  assert.equal(result.confidenceBps, 477); assert.deepEqual(result.commonSupport, { startUnixTs: 100n, endUnixTs: 220n });
  assert.equal(result.attackerMask, 5n); assert.equal(result.econLossFloorNative, 3n);
  assert.throws(() => project({ ...input, clock: { slot: 100n, unixTs: 281n } }), /InvalidMixedFullSupport/);
  const counterfeit = sources.map(row => ({ ...row, ring: { ...row.ring } })); counterfeit[2]!.ring.lastObservationHash = key(98).toBytes();
  assert.throws(() => project({ ...input, sources: counterfeit }), /InvalidMixedNativeOpening/);
  const half = [source(0, 100n, 0, false, 1n), source(1, 100n, 1, true, 2n)];
  assert.throws(() => project({ ...input, feed: { ...feed, minSourceCount: 2, minVenueCount: 2, minCorrelationGroupCount: 2 },
    plan: { ...plan, minSources: 2, minVenues: 2, minCorrelationGroups: 2 }, sources: half }), /InsufficientFiniteWeight/);
  const short = sources.map(row => ({ ...row, proof: { ...row.proof }, ring: { ...row.ring } }));
  const shortProof = short[2]!.proof as Extract<typeof sources[number]["proof"], { kind: 2 }>;
  shortProof.oldTimestamp = 87n;
  short[2]!.ring.lastObservationHash = fingerprint({ observationState: shortProof.oraclePubkey, oldTimestamp: 87n, newTimestamp: 220n,
    oldCumulativeToken0PriceX32: 0n, newCumulativeToken0PriceX32: 120n, price: 100n });
  assert.throws(() => project({ ...input, sources: short }), /InvalidMixedFullSupport/);
}
for (let count = 1; count <= 5; count += 1) {
  assert.equal(decodeMimirBrowserCompositeSnapshotHeader(compositeSnapshot(count)).componentCount, count);
}
assert.throws(() => decodeMimirBrowserCompositeSnapshotHeader(compositeSnapshot(0)), /InvalidCompositeSnapshot/);

delete (globalThis as { structuredClone?: typeof structuredClone }).structuredClone;
assert.equal("structuredClone" in globalThis, false);
const { buildMimirExistingFeedLiveRefreshEnvelope, buildMimirNativeMonoPoolLiveRefreshPlan,
  buildMimirNativeCpmmLiveRefreshPlanFromPreloaded, buildMimirLiveRefreshPlan,
  captureAuthenticatedMimirLiveRefreshPlan, MimirMixedBoundedWarmingError, MimirCpmmQuietIntervalUnavailableError, MimirDammOnlyBIntervalUnavailableError, getMimirWarmingRecovery, MimirCpmmNativeObservationUnavailableError } = await import("../src/liveRefresh.js");
import type { BuildMimirNativeCpmmLiveRefreshPlanFromPreloadedArgs, MimirCpmmQuietSpotSnapshotRefreshPlanV2,
  MimirTwapLiveRefreshPlan } from "../src/liveRefresh.js";

// Accepted CLMM ring, sparse-maturity, wrap, price and shared fingerprint vectors.
{
  const oraclePool = Uint8Array.from({ length: 32 }, (_, index) => index + 1);
  const writeObservation = (data: Uint8Array, index: number, timestamp: number, cumulative: bigint) => {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const offset = 51 + index * 44;
    view.setUint32(offset, timestamp, true); view.setBigInt64(offset + 4, cumulative, true);
  };
  const oracle = (latestIndex: number, rows: readonly (readonly [number, number, bigint])[], initialized = true) => {
    const data = new Uint8Array(4_483); data.set([122, 174, 197, 53, 129, 9, 165, 132]);
    data[8] = Number(initialized); new DataView(data.buffer).setUint16(17, latestIndex, true);
    data.set(oraclePool, 19); rows.forEach(([index, timestamp, cumulative]) => writeObservation(data, index, timestamp, cumulative));
    return data;
  };
  const parse = (data: Uint8Array, now: bigint) => parseRaydiumClmmNativeTwapObservationState({
    observationState: data, expectedPoolState: oraclePool, currentTimestamp: now,
  });
  const anchor = parse(oracle(0, [[0, 0, 0n]]), 0n);
  assert.deepEqual(anchor.observations.map(({ index, timestamp, cumulativeTick }) => [index, timestamp, cumulativeTick]), [[0, 0n, 0n]]);
  assert.equal(selectRaydiumClmmNativeTwapObservationSample({ state: anchor, currentTick: 0, nowTimestamp: 0n }), null);
  const { deriveMimirMixedClmmSample, raydiumClmmSelectionExpiresAtUnixTs } = await import("../src/internal/nativeMonoRefreshCore.js");
  const staticProof = { kind: 1 as const, oraclePubkey: oraclePool, latestIndex: 1, oldTimestamp: 1000n,
    oldCumulative: 0n, latestTimestamp: 1210n, latestCumulative: 210n, currentTick: 1 };
  const selectionOracle = oracle(1, [[0, 1000, 0n], [1, 1210, 210n]]);
  for (const [prepared, executed] of [[1211n, 1212n], [1225n, 1226n]] as const) {
    const state = parse(selectionOracle, prepared);
    const selected = selectRaydiumClmmNativeTwapObservationSample({ state, currentTick: 1, nowTimestamp: executed })!;
    assert.deepEqual(deriveMimirMixedClmmSample(staticProof, executed), selected);
    assert.equal(raydiumClmmSelectionExpiresAtUnixTs(state, selected), 1405n);
  }
  assert.equal(selectRaydiumClmmNativeTwapObservationSample({ state: parse(selectionOracle, 1405n), currentTick: 1,
    nowTimestamp: 1405n })!.oldTimestamp, 1210n);
  assert.notDeepEqual(deriveMimirMixedClmmSample(staticProof, 1405n), selectRaydiumClmmNativeTwapObservationSample({
    state: parse(selectionOracle, 1405n), currentTick: 1, nowTimestamp: 1405n }));

  const wrapped = parse(oracle(0, [[98, 1_000, -10n], [99, 1_017, 7n], [0, 1_034, 24n]]), 1_034n);
  assert.deepEqual(wrapped.observations.map(({ index }) => index), [0, 99, 98]);

  const firstEver = oracle(1, [[0, 1_000, -10n], [1, 1_194, 100n]]);
  for (const age of [0, 14, 15, 60, 61, 119, 120, 194, 195, 210]) {
    const sample = selectRaydiumClmmNativeTwapObservationSample({ state: parse(firstEver, BigInt(1_194 + age)),
      currentTick: 2, nowTimestamp: BigInt(1_194 + age) });
    assert.equal(sample !== null, age >= 15, `sparse maturity at age ${age}`);
    if (sample) assert.equal(sample.span, age < 195 ? 194n + BigInt(age) : BigInt(age));
  }
  for (let now = 1_195n; now < 1_209n; now += 1n) {
    assert.equal(selectRaydiumClmmNativeTwapObservationSample({ state: parse(firstEver, now), currentTick: 2, nowTimestamp: now }), null,
      `first-ever anchor must remain immature at ${now}`);
  }
  const mature = extractRaydiumClmmNativeTwapObservationSample({ observationState: firstEver, expectedPoolState: oraclePool,
    currentTick: 2, nowTimestamp: 1_209n });
  const publicSample: RaydiumClmmNativeTwapObservationSample = mature;
  assert.equal(publicSample.span, 209n);
  assert.deepEqual([mature.oldTimestamp, mature.oldCumulativeTick, mature.latestTimestamp, mature.latestCumulativeTick,
    mature.derivedBranch, mature.endTimestamp, mature.endCumulativeTick, mature.delta, mature.span],
  [1_000n, -10n, 1_194n, 100n, 1, 1_209n, 130n, 140n, 209n]);

  const wrappedCumulative = BigInt.asIntN(64, ((1n << 63n) - 1n) - 50n + 120n);
  const cumulativeWrap = extractRaydiumClmmNativeTwapObservationSample({
    observationState: oracle(1, [[0, 1_000, (1n << 63n) - 1n - 50n], [1, 1_195, wrappedCumulative]]),
    expectedPoolState: oraclePool, currentTick: 0, nowTimestamp: 1_195n,
  });
  assert.equal(cumulativeWrap.delta, 120n);

  const negativeFraction = extractRaydiumClmmNativeTwapObservationSample({
    observationState: oracle(1, [[0, 1_000, 0n], [1, 1_195, -1n]]), expectedPoolState: oraclePool,
    currentTick: 0, nowTimestamp: 1_195n,
  });
  const mint0 = Uint8Array.from({ length: 32 }, () => 51), mint1 = Uint8Array.from({ length: 32 }, () => 52);
  const baseVault = Uint8Array.from({ length: 32 }, () => 53), quoteVault = Uint8Array.from({ length: 32 }, () => 54);
  const feedIdBytes = Uint8Array.from({ length: 32 }, () => 55);
  const feed = { feedId: feedIdBytes, baseMint: mint0, quoteMint: mint1, baseDecimals: 6, quoteDecimals: 9 } as unknown as FeedConfigHeader;
  const source = { adapterType: 1, adapterVersion: 0,
    programId: addressBytes(bytesAddress(RAYDIUM_CLMM_MAINNET_PROGRAM_ID.toBytes())), direction: SourceDirection.QuotePerBase,
    feedId: feedIdBytes, baseMint: mint0, quoteMint: mint1, baseVault, quoteVault } as unknown as SourceConfigHeader;
  const poolState = new Uint8Array(1_544); poolState.set(RAYDIUM_CLMM_POOL_STATE_DISCRIMINATOR);
  poolState.set(mint0, 73); poolState.set(mint1, 105); poolState.set(baseVault, 137); poolState.set(quoteVault, 169);
  new DataView(poolState.buffer).setBigUint64(261, 1n, true);
  poolState[233] = 6; poolState[234] = 9; new DataView(poolState.buffer).setInt32(269, 0, true);
  assert.equal(readRaydiumClmmPoolCurrentTick(poolState), 0);
  assert.throws(() => readRaydiumClmmPoolCurrentTick(poolState.subarray(1)), /InvalidRaydiumClmmPoolState/);
  const badPoolDiscriminator = poolState.slice(); badPoolDiscriminator[0] ^= 1;
  assert.throws(() => readRaydiumClmmPoolCurrentTick(badPoolDiscriminator), /InvalidRaydiumClmmPoolState/);
  new DataView(poolState.buffer).setInt32(269, 443_637, true);
  assert.throws(() => readRaydiumClmmPoolCurrentTick(poolState), /InvalidRaydiumClmmTick/);
  new DataView(poolState.buffer).setInt32(269, 0, true);
  assert.equal(computeRaydiumClmmNativeTwapPriceX64({ poolStateData: poolState, sourceConfig: source,
    feedConfig: feed, sample: negativeFraction }), 18_446_734_614_316_183n);
  assert.equal(computeRaydiumClmmNativeTwapPriceX64({ poolStateData: poolState, sourceConfig: {
    ...source, direction: SourceDirection.BasePerQuote,
  }, feedConfig: feed, sample: negativeFraction }), 18_446_753_533_107_770n);

  const sharedSample = { oldTimestamp: 1_000n, oldCumulativeTick: -10n, latestIndex: 7,
    latestTimestamp: 1_119n, latestCumulativeTick: 100n, currentTick: 2, nowTimestamp: 1_134n,
    derivedBranch: 1 as const, endTimestamp: 1_134n, endCumulativeTick: 130n, delta: 140n, span: 134n };
  const fingerprint = computeRaydiumClmmNativeTwapObservationFingerprint({
    observationState: new Uint8Array(32).fill(1), sourceConfig: new Uint8Array(32).fill(2),
    pool: new Uint8Array(32).fill(3), selectedPlanHash: new Uint8Array(32).fill(4),
    sourceConfigRevision: 5n, sourceSetRevision: 6n, adapterVersion: 1, sample: sharedSample,
    token2022Binding: { mintAddress: mint0, selectedBase: true, selectedMultiplierQ64: 2n << 64n },
  });
  const multiplierBytes = Buffer.alloc(16); multiplierBytes.writeBigUInt64LE(2n, 8);
  const expectedEconomicFingerprint = createHash("sha256").update("MIMIR_RAYDIUM_CLMM_NATIVE_TOKEN2022_ECONOMIC_V1")
    .update(Buffer.from("3a453a6949780e00bc73517a501c4e1817ba339cda8c9bc4bf10487762281e8c", "hex"))
    .update(mint0).update(Uint8Array.of(1)).update(multiplierBytes).digest();
  assert.deepEqual(Buffer.from(fingerprint), expectedEconomicFingerprint);

  const malformed = [
    oracle(100, [[0, 1_000, 0n]]),
    oracle(1, [[0, 1_000, 0n], [1, 1_014, 1n]]),
    oracle(1, [[0, 1_000, 0n], [1, 1_015, 10_000_000n]]),
  ];
  for (const data of malformed) assert.throws(() => parse(data, 2_000n));
  assert.throws(() => parse(firstEver, 1_193n));
  const n402 = selectRaydiumClmmNativeTwapObservationSample({ state: parse(oracle(2, [[0, 1_790_867_639, 0n], [1, 1_790_867_700, 0n],
    [2, 1_790_867_855, 0n]]), 1_790_867_855n), currentTick: 0, nowTimestamp: 1_790_867_855n })!;
  assert.equal(n402.oldTimestamp, 1_790_867_639n);
  assert.ok(1_790_867_851n - n402.oldTimestamp >= 135n);
  assert.throws(() => extractRaydiumClmmNativeTwapObservationSample({ observationState: oracle(1, [[0, 1_000, 0n], [1, 1_194, 0n]]),
    expectedPoolState: oraclePool, currentTick: 0, nowTimestamp: 1_194n }),
  (error: unknown) => error instanceof MimirNativeTwapUnavailableError && error.reason === "history-too-short");
  assert.throws(() => parse(firstEver.subarray(0, 4_482), 2_000n));
  assert.throws(() => parseRaydiumClmmNativeTwapObservationState({
    observationState: firstEver, expectedPoolState: new Uint8Array(32).fill(99), currentTimestamp: 2_000n,
  }));
}

// Public, unsigned devnet capture. This test never submits or modifies an account.
const capture = JSON.parse(fs.readFileSync(
  new URL("./fixtures/nativeMonoPublicProjectionCapture.json", import.meta.url),
  "utf8",
));
const postAddresses = capture.addresses as Address[];
const postAccounts = capture.accounts as Array<{
  data: [string, "base64"];
  executable: boolean;
  owner: Address;
}>;
const contextSlot = BigInt(capture.contextSlot);
const payer = address("3Lk3Yan6ftm7tQXMQVdmumnzYZtPcpckNU37gsWaLX1Y");
const blockhash = capture.blockhash as string;

const account = (index: number) => {
  const data = Uint8Array.from(Buffer.from(postAccounts[index]!.data[0], "base64"));
  if (Buffer.from(data.subarray(0, 8)).toString() === "MIMIRREG") data.fill(0, 48, 80);
  return {
    address: postAddresses[index]!,
    owner: address(postAccounts[index]!.owner),
    executable: postAccounts[index]!.executable,
    data,
  };
};
const structuralClmmAuthRing = Uint8Array.from(account(2).data);
structuralClmmAuthRing[RING_OFFSETS.adapterType] = 1;
const decodedClmmAuthRing = decodeMimirBrowserSourceRingV1(structuralClmmAuthRing);
assert.deepEqual([decodedClmmAuthRing.adapterType, decodedClmmAuthRing.windowFlags], [1, 3]);
const unsupportedOrcaAuthRing = Uint8Array.from(structuralClmmAuthRing);
unsupportedOrcaAuthRing[RING_OFFSETS.adapterType] = 0;
assert.throws(() => decodeMimirBrowserSourceRingV1(unsupportedOrcaAuthRing), /InvalidSourceRing/);
const rpcValue = (value: Omit<ReturnType<typeof account>, "data"> & { data: Uint8Array }) => ({
  owner: value.owner,
  executable: value.executable,
  lamports: 1,
  data: [Buffer.from(value.data).toString("base64"), "base64"],
});
const pending = <T>(value: T) => ({ send: async () => value });
type CpmmVariant = "advance" | "noop" | "twap-noop-snapshot-advance" | "changed-twap-noop" |
  "changed-snapshot-noop" | "twap-advance-snapshot-previous" | "arbitrary-twap" | "stale-noop" |
  "first-noop" | "wrong-owner" | "wrong-prior-revision" | "mismatch";
type CpmmQuietScenario = "first-use" | "warming-119s" | "ready-799s" | "wrong-generation" | "wrong-context" | "bad-q" |
  "reanchor" | "reanchor-unchanged-ring" | "reanchor-absent" | "reanchor-invalidated" | "reanchor-noncurrent" | "reanchor-malformed" |
  "reanchor-simfail" | "rewarm-0s" | "ready-120s" | "activity-reanchor" | "activity-invalidated";
const quietCapture: { postModule?: Uint8Array; postRing?: Uint8Array; temporalModule?: Address; ring?: Address } = {};

const cpmmClusterTrace: { addresses: Address[]; dataSlice?: unknown }[] = [];
async function capturedCpmmPlan(base: 0 | 10, variant: CpmmVariant = "advance",
  proofRequirement?: "cpmm-quiet-interval-v2", quietScenario: CpmmQuietScenario = "first-use",
  cluster: "localnet" | "mainnet-beta" | "devnet" = "localnet", pinCluster: "mainnet" | "devnet" = cluster === "devnet" ? "devnet" : "mainnet") {
  const pre = new Map(postAddresses.map((key, index) => [key, account(index)]));
  const source = decodeSourceConfigHeader(account(base + 5).data);
  assert.equal(source.adapterType, 2, "the public capture row must really be CPMM");
  const asAddress = bytesAddress;
  const programId = account(base + 5).owner;
  const poolAddress = asAddress(source.poolOrMarket);
  const poolIndex = postAddresses.indexOf(poolAddress);
  assert.ok(poolIndex >= 0, "captured CPMM pool address must be indexed");
  let poolForSimulation = account(poolIndex);
  const baseVault = asAddress(source.baseVault);
  const quoteVault = asAddress(source.quoteVault);
  const observationState = account(base === 0 ? 8 : 17).address;
  const quietModule = proofRequirement === "cpmm-quiet-interval-v2";
  const feed = decodeLifecycleFeedConfigHeader(account(base + 3).data);
  assert.ok(pre.has(poolAddress), "captured CPMM pool account must be present");
  if (quietModule && base === 10) {
    const token1BasePool = Uint8Array.from(poolForSimulation.data);
    token1BasePool.set(source.quoteVault, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_VAULT);
    token1BasePool.set(source.baseVault, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_VAULT);
    token1BasePool.set(source.quoteMint, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_MINT);
    token1BasePool.set(source.baseMint, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_MINT);
    token1BasePool[RAYDIUM_CPMM_POOL_OFFSET_MINT_0_DECIMALS] = feed.quoteDecimals;
    token1BasePool[RAYDIUM_CPMM_POOL_OFFSET_MINT_1_DECIMALS] = feed.baseDecimals;
    poolForSimulation = { ...poolForSimulation, data: Buffer.from(token1BasePool) };
    pre.set(poolAddress, poolForSimulation);
  }
  if (quietModule) assert.equal(raydiumCpmmPoolToken0IsBaseForFeed(poolForSimulation.data, feed, source), base === 0);
  const [cpmmProgram, cpmmProgramData, cpmmDeploySlot] = mimirExecutableGenerationPins(pinCluster).cpmm;
  const upgradeableLoader = address("BPFLoaderUpgradeab1e11111111111111111111111");
  const temporalModule = quietModule
    ? address(findSourceTemporalPda(source.feedId, source.sourceIndex, 2, new PublicKey(programId))[0].toBase58())
    : undefined;
  const extraSimulatedAccounts = new Map<Address, ReturnType<typeof account>>();
  let quietPostRingData: Uint8Array | undefined;
  let quietPostSnapshotData: Uint8Array | undefined;
  let quietPostTwapData: Uint8Array | undefined;
  if (quietModule) {
    assert.equal(asAddress(source.programId), address(RAYDIUM_CPMM_MAINNET_PROGRAM_ID.toBase58()));
    const loaderProgramData = Buffer.alloc(45);
    loaderProgramData.writeUInt32LE(3, 0);
    loaderProgramData.writeBigUInt64LE(quietScenario === "wrong-generation" ? cpmmDeploySlot - 1n : cpmmDeploySlot, 4);
    const loaderProgram = Buffer.alloc(36);
    loaderProgram.writeUInt32LE(2, 0);
    new PublicKey(cpmmProgramData).toBuffer().copy(loaderProgram, 4);
    pre.set(cpmmProgram, { address: cpmmProgram, owner: upgradeableLoader, executable: true, data: loaderProgram });
    pre.set(cpmmProgramData, { address: cpmmProgramData, owner: upgradeableLoader, executable: false, data: loaderProgramData });

    quietPostRingData = Uint8Array.from(account(base + 2).data);
    const ringView = new DataView(quietPostRingData.buffer, quietPostRingData.byteOffset, quietPostRingData.byteLength);
    quietPostRingData[RING_OFFSETS.windowFlags] = 1;
    ringView.setBigUint64(RING_OFFSETS.newestSlot, contextSlot, true);
    ringView.setBigUint64(RING_OFFSETS.completedEndSlot, contextSlot, true);
    ringView.setBigUint64(RING_OFFSETS.completedActivitySlot, 0n, true);
    const ring = decodeMimirBrowserSourceRingV1(quietPostRingData);
    const clockData = account(9).data;
    const clock = new DataView(clockData.buffer, clockData.byteOffset, clockData.byteLength);
    const unixTs = clock.getBigInt64(32, true);
    quietPostSnapshotData = Uint8Array.from(account(base).data);
    const snapshotView = new DataView(quietPostSnapshotData.buffer, quietPostSnapshotData.byteOffset,
      quietPostSnapshotData.byteLength);
    const setU64 = (data: Uint8Array, offset: number, value: bigint) =>
      new DataView(data.buffer, data.byteOffset, data.byteLength).setBigUint64(offset, value, true);
    const setU128 = (data: Uint8Array, offset: number, value: bigint) => {
      setU64(data, offset, value & ((1n << 64n) - 1n));
      setU64(data, offset + 8, value >> 64n);
    };
    const safetyFactor = feed.riskTier === 3 ? 6 : feed.riskTier === 2 ? 8 : feed.riskTier === 1 ? 10 : 0;
    assert.ok(safetyFactor > 0 && ring.econLossBandBps > 0);
    const bandCapitalNotional = ring.completedMinCapitalRequiredFloorNative * 10_000n /
      BigInt(ring.econLossBandBps) / BigInt(safetyFactor);
    const spotX64 = ring.completedPriceX64;
    quietPostSnapshotData[OFFSETS.status] = SnapshotStatus.Fresh;
    quietPostSnapshotData[OFFSETS.snapshotSource] = SnapshotSource.AtomicLite;
    quietPostSnapshotData[OFFSETS.riskTier] = feed.riskTier;
    quietPostSnapshotData[OFFSETS.confidenceBps] = 0;
    snapshotView.setUint16(OFFSETS.confidenceBps, 0, true);
    snapshotView.setUint16(OFFSETS.dispersionBps, 0, true);
    snapshotView.setUint16(OFFSETS.sourceCount, 1, true);
    quietPostSnapshotData[OFFSETS.venueCount] = 1;
    quietPostSnapshotData[OFFSETS.correlationGroupCount] = 1;
    snapshotView.setUint16(OFFSETS.coverageRatioBps, 10_000, true);
    snapshotView.setBigUint64(OFFSETS.snapshotSlot, contextSlot, true);
    snapshotView.setBigUint64(OFFSETS.validUntilSlot, contextSlot + 16n, true);
    snapshotView.setBigInt64(OFFSETS.snapshotUnixTs, unixTs, true);
    for (const offset of [OFFSETS.spotSlot, OFFSETS.oldestSourceObservedSlot]) {
      snapshotView.setBigUint64(offset, ring.completedEndSlot, true);
    }
    for (const offset of [OFFSETS.oldestSourceActivitySlot, OFFSETS.twapShortEndSlot,
      OFFSETS.twapMediumEndSlot, OFFSETS.twapLongEndSlot]) snapshotView.setBigUint64(offset, 0n, true);
    setU128(quietPostSnapshotData, OFFSETS.priceX64, spotX64);
    setU128(quietPostSnapshotData, OFFSETS.priceLowerX64, spotX64);
    setU128(quietPostSnapshotData, OFFSETS.priceUpperX64, spotX64);
    snapshotView.setInt32(OFFSETS.priceExponent, feed.priceExponent, true);
    snapshotView.setBigUint64(OFFSETS.sourceMask, 1n, true);
    setU128(quietPostSnapshotData, OFFSETS.bandCapitalNotional, bandCapitalNotional);
    setU128(quietPostSnapshotData, OFFSETS.attackerSetFeeLossFloorMirror, ring.completedMinEconLossFloorNative);
    snapshotView.setUint16(OFFSETS.capModelVersion, 2, true);
    snapshotView.setUint16(OFFSETS.capModelFlags, ring.completedCapModelFlags, true);
    snapshotView.setUint16(OFFSETS.econLossBandBps, ring.econLossBandBps, true);
    snapshotView.setUint16(OFFSETS.attackerSetWeightBps, 10_000, true);
    quietPostSnapshotData[OFFSETS.attackerSetSourceCount] = 1;
    quietPostSnapshotData[OFFSETS.effectiveSourceCount] = 1;
    snapshotView.setUint16(OFFSETS.capTierSafetyFactor, safetyFactor, true);
    snapshotView.setBigUint64(OFFSETS.attackerSourceMask, 1n, true);
    setU128(quietPostSnapshotData, OFFSETS.attackerSetEconLossFloorNative, ring.completedMinEconLossFloorNative);
    setU128(quietPostSnapshotData, OFFSETS.attackerSetCapitalRequiredFloorNative,
      ring.completedMinCapitalRequiredFloorNative);
    quietPostTwapData = Uint8Array.from(account(base + 1).data);
    const selectedPool = pre.get(poolAddress)!;
    const observation = pre.get(observationState);
    assert.ok(observation, "captured CPMM observation account must be present");
    const contextHash = createHash("sha256").update("MIMIR_CPMM_QUIET_TEST_CONTEXT_V2")
      .update(account(base + 5).data).update(quietPostRingData).update(quietPostSnapshotData)
      .update(selectedPool.data).update(observation.data).update(clockData).digest();
    const ready = quietScenario === "ready-799s" || quietScenario === "wrong-context" ||
      quietScenario === "bad-q" || quietScenario === "wrong-generation" || quietScenario === "ready-120s";
    const reanchor = quietScenario.startsWith("reanchor"), activity = quietScenario.startsWith("activity");
    const elapsed = quietScenario === "warming-119s" ? 119n : quietScenario === "ready-120s" ? 120n : activity ? 60n
      : ready || reanchor ? 799n : 0n;
    const anchorA = { slot: ring.newestSlot - (elapsed ? elapsed * 3n : 1n), unixTs: unixTs - elapsed,
      nativeLastUpdate: unixTs - 1_000n, netX: 1n, netY: 1n, lpSupply: 1n };
    const anchorB = ready ? { ...anchorA, slot: ring.newestSlot, unixTs } : null;
    const encodeModule = (ringNewestSlot: bigint, lastRefreshUnixTs: bigint, context: Uint8Array,
      includeB: typeof anchorB, invalidQ = false, a = anchorA, extraFlags = 0) => {
      const data = Buffer.alloc(CPMM_QUIET_TEMPORAL_MODULE_V2.headerLen);
      const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
      data.set(Buffer.from(CPMM_QUIET_TEMPORAL_MODULE_V2.magic));
      view.setUint16(4, CPMM_QUIET_TEMPORAL_MODULE_V2.abiVersion, true);
      view.setUint16(6, CPMM_QUIET_TEMPORAL_MODULE_V2.headerLen, true);
      view.setBigUint64(CPMM_QUIET_TEMPORAL_MODULE_V2.ringNewestSlotOffset, ringNewestSlot, true);
      view.setUint16(CPMM_QUIET_TEMPORAL_MODULE_V2.kindOffset, CPMM_QUIET_TEMPORAL_MODULE_V2.kind, true);
      view.setUint16(CPMM_QUIET_TEMPORAL_MODULE_V2.flagsOffset, CPMM_QUIET_TEMPORAL_MODULE_V2.flagA |
        (includeB ? CPMM_QUIET_TEMPORAL_MODULE_V2.flagB | CPMM_QUIET_TEMPORAL_MODULE_V2.flagQ : 0) | extraFlags, true);
      data.set(context, CPMM_QUIET_TEMPORAL_MODULE_V2.contextHashOffset);
      view.setBigInt64(CPMM_QUIET_TEMPORAL_MODULE_V2.lastRefreshUnixTsOffset, lastRefreshUnixTs, true);
      const writeAnchor = (offset: number, anchor: typeof anchorA) => {
        view.setBigUint64(offset, anchor.slot, true);
        view.setBigInt64(offset + 8, anchor.unixTs, true);
        view.setBigUint64(offset + 16, anchor.nativeLastUpdate, true);
        view.setBigUint64(offset + 24, anchor.netX, true);
        view.setBigUint64(offset + 32, anchor.netY, true);
        view.setBigUint64(offset + 40, anchor.lpSupply, true);
      };
      writeAnchor(CPMM_QUIET_TEMPORAL_MODULE_V2.anchorAOffset, a);
      if (includeB) {
        writeAnchor(CPMM_QUIET_TEMPORAL_MODULE_V2.anchorBOffset, includeB);
        setU128(data, CPMM_QUIET_TEMPORAL_MODULE_V2.qLowerX64Offset, spotX64);
        setU128(data, CPMM_QUIET_TEMPORAL_MODULE_V2.qUpperX64Offset, invalidQ ? spotX64 - 1n : spotX64);
      }
      return data;
    };
    let postContextHash = contextHash;
    if (quietScenario === "wrong-context") {
      postContextHash = Buffer.from(contextHash);
      postContextHash[0] ^= 1;
    }
    if (reanchor) { postContextHash = Buffer.from(contextHash); postContextHash[0] ^= 1; }
    const freshA = { ...anchorA, slot: quietScenario === "reanchor-noncurrent" ? ring.newestSlot - 1n : ring.newestSlot, unixTs };
    const invalidatedFlag = quietScenario === "reanchor-invalidated" || quietScenario === "activity-invalidated"
      ? CPMM_QUIET_TEMPORAL_MODULE_V2.flagInvalidated : 0;
    let moduleData = reanchor || activity
      ? encodeModule(quietScenario === "reanchor-noncurrent" ? ring.newestSlot - 1n : ring.newestSlot, unixTs, contextHash, null, false,
        freshA, invalidatedFlag)
      : encodeModule(ring.newestSlot, unixTs, postContextHash, anchorB, quietScenario === "bad-q");
    if (quietScenario === "reanchor-absent") moduleData = Buffer.alloc(0);
    if (quietScenario === "reanchor-malformed") moduleData = moduleData.subarray(1);
    Object.assign(quietCapture, { postModule: moduleData, postRing: quietPostRingData, temporalModule, ring: account(base + 2).address });
    if (quietScenario !== "bad-q" && !reanchor && !activity) {
      const decodedModule = decodeMimirBrowserCpmmQuietTemporalModuleV2(moduleData, ring);
      assert.equal(decodedModule.ringNewestSlot, ring.newestSlot);
      assert.equal(decodedModule.anchorB !== null, ready);
      assert.equal(decodedModule.anchorA.unixTs, anchorA.unixTs);
    }
    extraSimulatedAccounts.set(temporalModule!, { address: temporalModule!, owner: programId, executable: false, data: moduleData });
    extraSimulatedAccounts.set(cpmmProgram, { address: cpmmProgram, owner: upgradeableLoader, executable: true, data: loaderProgram });
    extraSimulatedAccounts.set(cpmmProgramData, { address: cpmmProgramData, owner: upgradeableLoader, executable: false, data: loaderProgramData });

    const priorRing = Uint8Array.from(quietPostRingData);
    const priorRingView = new DataView(priorRing.buffer, priorRing.byteOffset, priorRing.byteLength);
    const priorNewestSlot = ring.newestSlot - 1n;
    for (const offset of [RING_OFFSETS.newestSlot, RING_OFFSETS.oldestSlot, RING_OFFSETS.completedEndSlot]) {
      priorRingView.setBigUint64(offset, priorNewestSlot, true);
    }
    assert.equal(decodeMimirBrowserSourceRingV1(priorRing).status, 0);
    assert.equal(decodeMimirBrowserSourceRingV1(priorRing).newestSlot, contextSlot - 1n);
    if (quietScenario === "first-use") {
      assert.equal(pre.has(temporalModule!), false, "first use starts without a previous temporal module");
    } else {
      pre.set(temporalModule!, { address: temporalModule!, owner: programId, executable: false,
        data: encodeModule(priorNewestSlot, unixTs - (elapsed ? 1n : 0n), reanchor ? postContextHash : contextHash, null) });
    }
    pre.set(account(base + 2).address, { ...account(base + 2),
      data: quietScenario === "reanchor-unchanged-ring" ? Uint8Array.from(quietPostRingData) : priorRing });
  }
  const ammConfig = base === 0
    ? address("D4FPEruKEHrG5TenZ2mpDGEfu1iUvTiqBxvpU8HLBvC2")
    : address("D4FPEruKEHrG5TenZ2mpDGEfu1iUvTiqBxvpU8HLBvC2");
  const staticAccounts = [
    { role: "base-vault", address: baseVault },
    { role: "quote-vault", address: quoteVault },
    { role: "pool", address: poolAddress },
    { role: "amm-config", address: ammConfig },
  ] as const;
  for (const entry of staticAccounts) if (!pre.has(entry.address)) pre.set(entry.address, {
    address: entry.address,
    owner: entry.role === "base-vault" || entry.role === "quote-vault" ? asAddress(source.tokenProgram) : asAddress(source.programId),
    executable: false,
    data: new Uint8Array(),
  });
  for (const mint of [asAddress(source.baseMint), asAddress(source.quoteMint)]) if (!pre.has(mint)) pre.set(mint, {
    address: mint, owner: asAddress(source.tokenProgram), executable: false, data: new Uint8Array(),
  });
  const previousSnapshot = Uint8Array.from(quietPostSnapshotData ?? account(base).data);
  const previousTwap = Uint8Array.from(quietPostTwapData ?? account(base + 1).data);
  const snapshotView = new DataView(previousSnapshot.buffer), twapView = new DataView(previousTwap.buffer);
  const twapNoop = quietModule || ["noop", "twap-noop-snapshot-advance", "changed-twap-noop",
    "changed-snapshot-noop", "stale-noop"].includes(variant);
  const snapshotNoop = ["noop", "changed-twap-noop", "changed-snapshot-noop", "stale-noop"].includes(variant);
  if (!snapshotNoop) snapshotView.setBigUint64(96, snapshotView.getBigUint64(96, true) - 1n, true);
  if (!twapNoop) twapView.setBigUint64(256, twapView.getBigUint64(256, true) - 1n, true);
  if (variant === "first-noop") { snapshotView.setBigUint64(96, 0n, true); twapView.setBigUint64(256, 0n, true); }
  if (variant === "wrong-prior-revision") twapView.setBigUint64(256, twapView.getBigUint64(256, true) - 1n, true);
  if (variant === "changed-twap-noop") previousTwap[639] = 1;
  if (variant === "changed-snapshot-noop") previousSnapshot[511] = 1;
  if (variant === "stale-noop") snapshotView.setBigUint64(124, contextSlot - 1n, true);
  pre.set(account(base).address, { ...account(base), data: previousSnapshot });
  pre.set(account(base + 1).address, { ...account(base + 1), data: previousTwap });
  if (variant === "wrong-owner") pre.set(account(base + 1).address, { ...account(base + 1), owner: payer, data: previousTwap });
  const pool: MimirBetaEligiblePool = {
    eligibility: "eligible", family: "raydium-cpmm", programId: asAddress(source.programId), pool: poolAddress,
    descriptorId: "captured-cpmm", descriptorHash: "0".repeat(64),
    readPlan: { context: { observedSlot: contextSlot - 1n, observedUnixTimestamp: 1n },
      planHash: "0".repeat(64), descriptorId: "captured-cpmm", descriptorHash: "0".repeat(64),
      primary: poolAddress, auxiliary: [], allAddresses: [] },
    canonicalMint0: asAddress(source.baseMint), canonicalMint1: asAddress(source.quoteMint),
    canonicalPairKey: "capture", direction: "quote-per-base", baseMint: asAddress(source.baseMint),
    quoteMint: asAddress(source.quoteMint), baseVault, quoteVault,
    minLiquidityNative: source.minLiquidityNative, minDepthTo50BpsNative: source.minDepthTo50BpsNative,
    observedSlot: contextSlot - 1n, validThroughSlot: contextSlot + 10n, evidenceHash: "1".repeat(64),
    creation: { adapterType: 2, adapterVersion: 0, bindingVariant: "direct",
      tokenProgramId: asAddress(source.tokenProgram), vaultAuthority: asAddress(source.vaultAuthority), staticAccounts,
      observationState, operatorGroup: source.operatorGroup, liquidityOwnerGroup: source.liquidityOwnerGroup,
      quoteAssetGroup: source.quoteAssetGroup, bridgeOrWrapperGroup: source.bridgeOrWrapperGroup,
      oracleSourceClass: source.oracleSourceClass, upgradeAuthorityGroup: source.upgradeAuthorityGroup },
  } as unknown as MimirBetaEligiblePool;
  const dependencies = {
    deployment: { cluster, mimirProgramId: programId },
    discovery: { revalidateSelectedPools: async () => ({ slot: contextSlot - 1n, pools: [pool], freshPools: [pool] }) },
    rpc: {
      getAccountInfo: (requested: Address) => pending({ context: { slot: Number(contextSlot - 1n) },
        value: pre.has(requested) ? rpcValue(pre.get(requested)!) : null }),
      getMultipleAccounts: (requested: Address[], config: { minContextSlot?: bigint; dataSlice?: unknown }) => (cpmmClusterTrace.push({ addresses: [...requested], dataSlice: config.dataSlice }),
        config.minContextSlot === contextSlot)
        ? pending({ context: { slot: Number(contextSlot) }, value: requested.map((entry) => rpcValue(postAddresses.includes(entry) ? account(postAddresses.indexOf(entry)) : pre.get(entry)!)) })
        : pending({ context: { slot: Number(contextSlot - 1n) },
          value: requested.map((entry) => pre.has(entry) ? rpcValue(pre.get(entry)!) : null) }),
      getLatestBlockhash: () => pending({ value: { blockhash, lastValidBlockHeight: 1_000_000_000 } }),
      simulateTransaction: (_wire: string, config: { accounts: { addresses: Address[] } }) => pending({
        context: { slot: Number(contextSlot) }, value: { err: quietScenario === "reanchor-simfail" ? { InstructionError: [0, { Custom: 1 }] } : null,
          logs: [], unitsConsumed: 291_288,
          accounts: config.accounts.addresses.map((entry) => {
            const index = postAddresses.indexOf(entry);
            let value = index < 0 ? extraSimulatedAccounts.get(entry) : account(index);
            if (!value) throw new Error("Missing captured simulated account");
            if (quietModule && entry === poolAddress) value = poolForSimulation;
            if (quietModule && entry === account(base).address) value = { ...value, data: Buffer.from(quietPostSnapshotData!) };
            if (quietModule && entry === account(base + 1).address) value = { ...value, data: Buffer.from(quietPostTwapData!) };
            if (quietModule && entry === account(base + 2).address) value = { ...value, data: Buffer.from(quietPostRingData!) };
            if (variant === "twap-advance-snapshot-previous" && entry === account(base).address) {
              value = { ...value, data: Buffer.from(previousSnapshot) };
            }
            if (variant === "first-noop" && (entry === account(base).address || entry === account(base + 1).address)) {
              value = { ...value, data: Buffer.from(entry === account(base).address ? previousSnapshot : previousTwap) };
            }
            const data = Uint8Array.from(value.data);
            if (variant === "arbitrary-twap" && entry === account(base + 1).address) {
              const view = new DataView(data.buffer); view.setBigUint64(256, view.getBigUint64(256, true) + 1n, true);
            }
            if (variant === "stale-noop" && entry === account(base).address) new DataView(data.buffer).setBigUint64(124, contextSlot - 1n, true);
            if (variant === "mismatch" && entry === account(base + 1).address) new DataView(data.buffer).setBigUint64(136, contextSlot - 1n, true);
            return rpcValue({ ...value, data });
          }) },
      }),
    },
  } as any;
  return buildMimirNativeMonoPoolLiveRefreshPlan(dependencies, {
    payer, pool, maxObservationAgeSlots: 150, maxTwapAgeSlots: 16,
    ...(proofRequirement === undefined ? {} : { proofRequirement }),
  }) as Promise<MimirTwapLiveRefreshPlan>;
}

function capturedCpmmPreloaded(base: 0 | 10, revisionState: "previous" | "current" = "previous"): BuildMimirNativeCpmmLiveRefreshPlanFromPreloadedArgs {
  const key = (index: number) => new PublicKey(account(index).address);
  const value = (index: number) => {
    const source = account(index);
    return { address: key(index), owner: new PublicKey(source.owner), executable: source.executable,
      data: Uint8Array.from(source.data) };
  };
  const programId = new PublicKey(account(base + 5).owner);
  const clockData = account(9).data;
  const snapshot = value(base);
  const twap = value(base + 1);
  if (revisionState === "previous") {
    new DataView(snapshot.data.buffer, snapshot.data.byteOffset, snapshot.data.byteLength)
      .setBigUint64(OFFSETS.snapshotRevision,
        new DataView(snapshot.data.buffer, snapshot.data.byteOffset, snapshot.data.byteLength)
          .getBigUint64(OFFSETS.snapshotRevision, true) - 1n, true);
    new DataView(twap.data.buffer, twap.data.byteOffset, twap.data.byteLength)
      .setBigUint64(TWAP_OFFSETS.revision,
        new DataView(twap.data.buffer, twap.data.byteOffset, twap.data.byteLength)
          .getBigUint64(TWAP_OFFSETS.revision, true) - 1n, true);
  }
  return {
    profile: resolveMimirProgramProfile({ cluster: "localnet", programId }),
    payer: new PublicKey(payer), expectedCpmmProgramId: new PublicKey(account(base + 7).owner),
    contextSlot, clock: { slot: contextSlot, unixTs: new DataView(clockData.buffer).getBigInt64(32, true) },
    maxObservationAgeSlots: 150, maxTwapAgeSlots: 16,
    cohort: {
      feedSnapshot: snapshot, feedConfig: value(base + 3), registry: value(base + 6),
      sourcingPlan: value(base + 4), feedTwap: twap, sourceConfig: value(base + 5),
      sourceRing: value(base + 2), nativePool: value(base + 7), nativeObservationState: value(base + 8),
    },
  };
}

async function capturedCpmmPreloadedWithRawWeight(rawWeightBps: number): Promise<BuildMimirNativeCpmmLiveRefreshPlanFromPreloadedArgs> {
  const args = capturedCpmmPreloaded(0, "current");
  const sourceData = Uint8Array.from(args.cohort.sourceConfig.data);
  const sourceView = new DataView(sourceData.buffer, sourceData.byteOffset, sourceData.byteLength);
  sourceView.setUint16(SOURCE_OFFSETS.maxSourceWeightBps, rawWeightBps, true);
  const source = decodeSourceConfigHeader(sourceData);
  const feedData = Uint8Array.from(args.cohort.feedConfig.data);
  const feed = decodeLifecycleFeedConfigHeader(feedData);
  const sourceSetHash = computeLifecycleSourceSetRoot(feed.feedId, [source]);
  feedData.set(sourceSetHash, CONFIG_OFFSETS.sourceSetHash);
  const planData = Uint8Array.from(args.cohort.sourcingPlan.data);
  planData.set(sourceSetHash, PLAN_OFFSETS.sourceSetHash);
  const asAddress = (value: Uint8Array): Address => address(new PublicKey(value).toBase58());
  const ammConfig = address("D4FPEruKEHrG5TenZ2mpDGEfu1iUvTiqBxvpU8HLBvC2");
  const staticAccounts = [
    { role: "base-vault", address: asAddress(source.baseVault) },
    { role: "quote-vault", address: asAddress(source.quoteVault) },
    { role: "pool", address: asAddress(source.poolOrMarket) },
    { role: "amm-config", address: ammConfig },
  ] as const;
  const pool = {
    eligibility: "eligible", family: "raydium-cpmm", programId: asAddress(source.programId),
    pool: asAddress(source.poolOrMarket), descriptorId: "preloaded-cpmm", descriptorHash: "0".repeat(64),
    readPlan: { context: { observedSlot: args.contextSlot, observedUnixTimestamp: args.clock.unixTs }, planHash: "0".repeat(64),
      descriptorId: "preloaded-cpmm", descriptorHash: "0".repeat(64), primary: asAddress(source.poolOrMarket), auxiliary: [], allAddresses: [] },
    canonicalMint0: asAddress(source.baseMint), canonicalMint1: asAddress(source.quoteMint), canonicalPairKey: "preloaded",
    direction: "quote-per-base", baseMint: asAddress(source.baseMint), quoteMint: asAddress(source.quoteMint),
    baseVault: asAddress(source.baseVault), quoteVault: asAddress(source.quoteVault),
    minLiquidityNative: source.minLiquidityNative, minDepthTo50BpsNative: source.minDepthTo50BpsNative,
    observedSlot: args.contextSlot, validThroughSlot: args.contextSlot, evidenceHash: "0".repeat(64),
    creation: { adapterType: 2, adapterVersion: source.adapterVersion as 0, bindingVariant: "direct",
      tokenProgramId: asAddress(source.tokenProgram), vaultAuthority: asAddress(source.vaultAuthority), staticAccounts,
      observationState: asAddress(args.cohort.nativeObservationState.address.toBytes()),
      operatorGroup: source.operatorGroup, liquidityOwnerGroup: source.liquidityOwnerGroup,
      quoteAssetGroup: source.quoteAssetGroup, bridgeOrWrapperGroup: source.bridgeOrWrapperGroup,
      oracleSourceClass: source.oracleSourceClass, upgradeAuthorityGroup: source.upgradeAuthorityGroup },
  } as unknown as MimirBetaEligiblePool;
  const expectedCpmmProgramId = args.expectedCpmmProgramId.toBase58() as Address;
  const physicalAccounts = [
    { address: asAddress(source.baseVault), owner: asAddress(source.tokenProgram), executable: false },
    { address: asAddress(source.quoteVault), owner: asAddress(source.tokenProgram), executable: false },
    { address: asAddress(source.poolOrMarket), owner: expectedCpmmProgramId, executable: false },
    { address: ammConfig, owner: expectedCpmmProgramId, executable: false },
  ];
  const authoritativeSource = {
    feedId: asAddress(source.feedId), sourceIndex: source.sourceIndex, adapterType: 2 as const,
    direction: source.direction as 0 | 1, adapterVersion: source.adapterVersion as 0,
    venueGroup: source.venueGroup, operatorGroup: source.operatorGroup,
    liquidityOwnerGroup: source.liquidityOwnerGroup, routeCorrelationGroup: source.routeCorrelationGroup,
    quoteAssetGroup: source.quoteAssetGroup, bridgeOrWrapperGroup: source.bridgeOrWrapperGroup,
    oracleSourceClass: source.oracleSourceClass, upgradeAuthorityGroup: source.upgradeAuthorityGroup,
    maxSourceWeightBps: source.maxSourceWeightBps, minLiquidityNative: source.minLiquidityNative,
    minDepthTo50BpsNative: source.minDepthTo50BpsNative, programId: asAddress(source.programId),
    poolOrMarket: asAddress(source.poolOrMarket), baseVault: asAddress(source.baseVault),
    quoteVault: asAddress(source.quoteVault), tokenProgram: asAddress(source.tokenProgram),
    vaultAuthority: asAddress(source.vaultAuthority), sourceConfigRevision: source.sourceConfigRevision,
    sourceSetRevision: source.sourceSetRevision,
  };
  const artifacts = await buildMimirBetaClassicSourceArtifacts({
    programId: args.profile.programId.toBase58() as Address, feedId: asAddress(feed.feedId),
    baseMint: asAddress(feed.baseMint), quoteMint: asAddress(feed.quoteMint), pools: [pool], physicalAccounts,
    authoritativeSources: [authoritativeSource],
  });
  assert.equal(Buffer.from(artifacts.sourceSetRoot).equals(Buffer.from(sourceSetHash)), true);
  planData.set(artifacts.staticAccountsRoot, PLAN_OFFSETS.accountsHash);
  const decodedPlan = decodeSourcingPlanHeader(planData);
  const planHash = computeLifecycleSourcingPlanHash({ ...decodedPlan, hashSchemeVersion: 1,
    ringVersion: 1, accountsBindingVersion: 1 });
  planData.set(planHash, PLAN_OFFSETS.planHash);
  const ringData = Uint8Array.from(args.cohort.sourceRing.data);
  const ringView = new DataView(ringData.buffer, ringData.byteOffset, ringData.byteLength);
  ringView.setUint16(RING_OFFSETS.sourceWeightBps, rawWeightBps, true);
  ringData.set(planHash, RING_OFFSETS.selectedPlanHash);
  const twapData = Uint8Array.from(args.cohort.feedTwap.data);
  twapData.set(planHash, TWAP_OFFSETS.selectedPlanHash);
  twapData.set(sourceSetHash, TWAP_OFFSETS.correlationMaskHash);
  const snapshotData = Uint8Array.from(args.cohort.feedSnapshot.data);
  snapshotData.set(planHash, OFFSETS.sourcingPlanHash);
  return { ...args, cohort: { ...args.cohort,
    feedConfig: { ...args.cohort.feedConfig, data: feedData },
    sourcingPlan: { ...args.cohort.sourcingPlan, data: planData },
    feedTwap: { ...args.cohort.feedTwap, data: twapData },
    feedSnapshot: { ...args.cohort.feedSnapshot, data: snapshotData },
    sourceConfig: { ...args.cohort.sourceConfig, data: sourceData },
    sourceRing: { ...args.cohort.sourceRing, data: ringData },
  } };
}

const frozenArgs = capturedCpmmPreloaded(0);
await assert.rejects(buildMimirNativeMonoPoolLiveRefreshPlan({} as any, {
  pool: { creation: { adapterType: 3 } }, payer: "11111111111111111111111111111111",
  maxObservationAgeSlots: 150, maxTwapAgeSlots: 16, proofRequirement: "cpmm-quiet-interval-v2",
} as any), /MimirCpmmQuietIntervalRequirementNeedsSingleCpmmSource/);
await assert.rejects(buildMimirNativeMonoPoolLiveRefreshPlan({} as any, {
  pool: { creation: { adapterType: 2 } }, payer: "11111111111111111111111111111111",
  maxObservationAgeSlots: 150, maxTwapAgeSlots: 16, proofRequirement: "unknown" as any,
} as any), /MimirMonoPoolProofRequirementUnsupported/);
const cpmmWarming = new MimirCpmmQuietIntervalUnavailableError({ feedId: Uint8Array.of(7), reason: "warming", remainingWarmupSeconds: 1n,
  refreshOnlyInstructions: [new TransactionInstruction({ programId: new PublicKey(Buffer.alloc(32, 30)),
    keys: [], data: Buffer.from([77]) })] });
assert.equal(cpmmWarming.reason, "warming");
assert.equal(cpmmWarming.remainingWarmupSeconds, 1n);
assert.equal(cpmmWarming.refreshOnlyInstructions[0]!.data[0], 77);
{
  const recovery = getMimirWarmingRecovery(cpmmWarming)!;
  assert.equal(cpmmWarming.code, "MimirCpmmQuietIntervalUnavailable");
  assert.deepEqual([...recovery.feedId], [7]);
  assert.equal(recovery.remainingWarmupSeconds, 1n);
  assert.equal(recovery.refreshOnlyInstructions[0]!.data[0], 77);
  const damm = new MimirDammOnlyBIntervalUnavailableError({ feedId: Uint8Array.of(8), reason: "warming", remainingWarmupSeconds: 3n });
  assert.equal(damm.code, "MimirDammOnlyBIntervalUnavailable");
  assert.deepEqual({ ...getMimirWarmingRecovery(damm)!, feedId: [...getMimirWarmingRecovery(damm)!.feedId] },
    { feedId: [8], reason: "warming", refreshOnlyInstructions: [], remainingWarmupSeconds: 3n });
  const mixed = getMimirWarmingRecovery(new MimirMixedBoundedWarmingError(Uint8Array.of(9), [], cpmmWarming.refreshOnlyInstructions))!;
  assert.deepEqual([...mixed.feedId], [9]);
  assert.equal(mixed.remainingWarmupSeconds, null);
  assert.equal(mixed.refreshOnlyInstructions.length, 1);
  assert.equal(getMimirWarmingRecovery(new MimirDammOnlyBIntervalUnavailableError({ feedId: Uint8Array.of(8), reason: "unavailable" })), null);
  assert.equal(getMimirWarmingRecovery(new MimirCpmmQuietIntervalUnavailableError({ feedId: Uint8Array.of(7), reason: "stale" })), null);
  assert.equal(getMimirWarmingRecovery(new Error("x")), null);
}
assert.throws(() => captureAuthenticatedMimirLiveRefreshPlan({
  proof: { mode: "cpmm-quiet-interval-v2" },
} as any), /UnauthenticatedMimirLiveRefreshPlan/);
const pureProjected = await buildMimirNativeCpmmLiveRefreshPlanFromPreloaded(frozenArgs);
const liveProjected = await capturedCpmmPlan(0);
assert.deepEqual(pureProjected.instructions.map((instruction) => ({
  tag: instruction.data[0], data: Buffer.from(instruction.data),
  keys: instruction.keys.map((meta) => [meta.pubkey.toBase58(), meta.isSigner, meta.isWritable]),
})), liveProjected.instructions.map((instruction) => ({
  tag: instruction.data[0], data: Buffer.from(instruction.data),
  keys: instruction.keys.map((meta) => [meta.pubkey.toBase58(), meta.isSigner, meta.isWritable]),
})));
assert.equal(captureAuthenticatedMimirLiveRefreshPlan(pureProjected).payer?.equals(new PublicKey(payer)), true);
assert.equal("acceptedRuntimeRevision" in pureProjected.bridge, false);
assert.deepEqual(pureProjected.proof.actualPostRevisions, { twapRevision: 16n, snapshotRevision: 16n });
assert.equal(pureProjected.bridge.acceptedMimirTwapRevision, 16n);
assert.equal(pureProjected.bridge.acceptedMimirSnapshotRevision, 16n);
assert.equal(pureProjected.instructions[0]!.data.length, 286);
assert.equal(pureProjected.instructions[1]!.data.length, 73);
assert.deepEqual(pureProjected.instructions.map((instruction) => instruction.data[0]), [77, 60]);

// A live source ring with no stored v2 module is the producer's first paired refresh.
await assert.rejects(capturedCpmmPlan(0, "advance", "cpmm-quiet-interval-v2"), (error: unknown) => {
  assert.ok(error instanceof MimirCpmmQuietIntervalUnavailableError,
    `expected typed CPMM warming with tag-77 recovery, got ${String(error)}`);
  if (!(error instanceof MimirCpmmQuietIntervalUnavailableError)) return false;
  assert.equal(error.reason, "warming");
  assert.equal(error.remainingWarmupSeconds, null);
  assert.equal(error.refreshOnlyInstructions.length, 1);
  assert.equal(error.refreshOnlyInstructions[0]!.data[0], 77);
  assert.equal(error.refreshOnlyInstructions[0]!.keys.length, 15);
  return true;
});
await assert.rejects(capturedCpmmPlan(0, "advance", "cpmm-quiet-interval-v2", "warming-119s"),
  (error: unknown) => {
    assert.ok(error instanceof MimirCpmmQuietIntervalUnavailableError,
      `expected typed CPMM 119s warming, got ${String(error)}`);
    if (!(error instanceof MimirCpmmQuietIntervalUnavailableError)) return false;
    assert.equal(error.reason, "warming");
    assert.equal(error.remainingWarmupSeconds, 1n);
    assert.equal(error.refreshOnlyInstructions.length, 0);
    return true;
  });

for (const base of [0, 10] as const) {
  const quietPlan = await capturedCpmmPlan(base, "advance", "cpmm-quiet-interval-v2", "ready-799s") as
    unknown as MimirCpmmQuietSpotSnapshotRefreshPlanV2;
  assert.deepEqual(quietPlan.instructions.map((instruction) => instruction.data[0]), [77, 82]);
  assert.deepEqual(quietPlan.instructionRoles, ["cpmm-quiet-interval-v2", "atomic-lite-spot-snapshot"]);
  assert.equal(quietPlan.interval.anchorB.unixTs - quietPlan.interval.anchorA.unixTs, 799n);
  assert.equal(quietPlan.proof.actualPostRevisions.twapRevision, quietPlan.liveBeforeBuild.twap.revision);
  assert.equal(quietPlan.liveAfterSimulation.twap.revision, quietPlan.liveBeforeBuild.twap.revision);
  assert.equal(quietPlan.liveAfterSimulation.snapshot.snapshotSource, SnapshotSource.AtomicLite);
  assert.equal(quietPlan.liveAfterSimulation.snapshot.twapShortEndSlot, 0n);
  assert.equal(quietPlan.liveAfterSimulation.snapshot.priceX64, quietPlan.interval.lowerX64);
  assert.equal(quietPlan.liveAfterSimulation.snapshot.priceX64, quietPlan.interval.upperX64);
  assert.equal(quietPlan.liveAfterSimulation.snapshot.snapshotRevision,
    quietPlan.liveBeforeBuild.snapshot.snapshotRevision + 1n);
  const sealedQuietPlan = captureAuthenticatedMimirLiveRefreshPlan(quietPlan);
  assert.equal(sealedQuietPlan.proof.mode, "cpmm-quiet-interval-v2");
  assert.throws(() => captureAuthenticatedMimirLiveRefreshPlan({ ...quietPlan }), /UnauthenticatedMimirLiveRefreshPlan/);
}

await assert.rejects(capturedCpmmPlan(0, "advance", "cpmm-quiet-interval-v2", "wrong-generation"),
  /InvalidMimirMonoPoolRefreshReadBundle/);
await assert.rejects(capturedCpmmPlan(0, "advance", "cpmm-quiet-interval-v2", "wrong-context"), (error: unknown) => {
  if (!(error instanceof MimirCpmmQuietIntervalUnavailableError) || error.reason !== "invalid-witness") return false;
  assert.deepEqual(error.refreshOnlyInstructions.map((instruction) => instruction.data[0]), [77]);
  const recovery = getMimirWarmingRecovery(error);
  assert.equal(recovery?.reason, "warming");
  assert.equal(recovery?.remainingWarmupSeconds, null);
  assert.equal(recovery?.refreshOnlyInstructions[0], error.refreshOnlyInstructions[0]);
  assert.equal(getMimirWarmingRecovery(new MimirCpmmQuietIntervalUnavailableError({ feedId: error.feedId, reason: "invalid-witness",
    remainingWarmupSeconds: null, refreshOnlyInstructions: [] })), null);
  return true;
});
await assert.rejects(capturedCpmmPlan(0, "advance", "cpmm-quiet-interval-v2", "bad-q"),
  /InvalidMimirMonoPoolRefreshReadBundle/);

// N1223 B2: a context/native-update mismatch re-anchors through the verified tag 77 alone.
const quietRecovery = async (scenario: CpmmQuietScenario) => {
  const error = await capturedCpmmPlan(0, "advance", "cpmm-quiet-interval-v2", scenario).then(() => null, (e: unknown) => e);
  assert.ok(error, `${scenario}: must not plan a publication`);
  return { error, recovery: getMimirWarmingRecovery(error) };
};
{
  const { error, recovery } = await quietRecovery("reanchor");
  assert.ok(error instanceof MimirCpmmQuietIntervalUnavailableError && error.reason === "invalid-witness", String(error));
  assert.deepEqual(error.refreshOnlyInstructions.map((ix) => ix.data[0]), [77]);
  const keys = error.refreshOnlyInstructions[0]!.keys.map((key) => key.pubkey.toBase58());
  assert.ok(keys.includes(quietCapture.ring!) && keys.includes(quietCapture.temporalModule!), "B2: tag 77 writes the canonical ring and module");
  assert.equal(recovery?.reason, "warming"); assert.equal(recovery?.remainingWarmupSeconds, null);
  assert.equal(recovery?.refreshOnlyInstructions[0], error.refreshOnlyInstructions[0]);
  const postRing = decodeMimirBrowserSourceRingV1(quietCapture.postRing!);
  const predicted = decodeMimirBrowserCpmmQuietTemporalModuleV2(quietCapture.postModule!, postRing);
  const clockData = account(9).data;
  assert.equal(predicted.anchorA.unixTs, new DataView(clockData.buffer, clockData.byteOffset).getBigInt64(32, true), "B2: new anchor A");
  assert.equal(predicted.anchorA.slot, postRing.newestSlot);
  assert.equal(predicted.anchorB, null); assert.equal(predicted.qLowerX64, 0n); assert.equal(predicted.qUpperX64, 0n);
  assert.equal(predicted.invalidated, false); assert.equal(predicted.ringNewestSlot, postRing.newestSlot);
}
// N1223 B3: after commit/refetch the anchor warms on chain time, then [77,82] publishes Fresh at 120 s.
await assert.rejects(capturedCpmmPlan(0, "advance", "cpmm-quiet-interval-v2", "rewarm-0s"), (error: unknown) => {
  assert.ok(error instanceof MimirCpmmQuietIntervalUnavailableError && error.reason === "warming", String(error));
  assert.equal(error.remainingWarmupSeconds, 120n);
  assert.equal(getMimirWarmingRecovery(error)?.remainingWarmupSeconds, 120n);
  return true;
});
{
  const plan = await capturedCpmmPlan(0, "advance", "cpmm-quiet-interval-v2", "ready-120s") as unknown as MimirCpmmQuietSpotSnapshotRefreshPlanV2;
  assert.deepEqual(plan.instructions.map((ix) => ix.data[0]), [77, 82]);
  assert.ok(plan.instructions[0]!.keys.some((key) => key.pubkey.toBase58() === quietCapture.ring));
  assert.equal(plan.interval.anchorB.unixTs - plan.interval.anchorA.unixTs, 120n);
  assert.equal(plan.liveAfterSimulation.snapshot.status, SnapshotStatus.Fresh);
}
// N1223 B4: unsafe invalid/stale states expose no recovery.
for (const scenario of ["reanchor-unchanged-ring", "reanchor-absent", "reanchor-invalidated", "reanchor-noncurrent",
  "reanchor-malformed", "reanchor-simfail"] as const) {
  const { error, recovery } = await quietRecovery(scenario);
  assert.equal(recovery, null, `${scenario}: no projected recovery`);
  const typed = ["reanchor-unchanged-ring", "reanchor-invalidated", "reanchor-noncurrent"].includes(scenario);
  assert.equal(error instanceof MimirCpmmQuietIntervalUnavailableError && error.reason === "invalid-witness" &&
    error.refreshOnlyInstructions.length === 0, typed, `${scenario}: ${String(error)}`);
  if (!typed) assert.match(String(error), /SIMULATION_FAILED/, scenario);
}
// N1223 B5: activity during warm-up re-anchors (fresh elapsed) or invalidates; it never publishes on the old elapsed time.
{
  const moved = await quietRecovery("activity-reanchor");
  assert.ok(moved.error instanceof MimirCpmmQuietIntervalUnavailableError && moved.error.reason === "invalid-witness", String(moved.error));
  assert.deepEqual(moved.error.refreshOnlyInstructions.map((ix) => ix.data[0]), [77]);
  const postRing = decodeMimirBrowserSourceRingV1(quietCapture.postRing!);
  const reAnchored = decodeMimirBrowserCpmmQuietTemporalModuleV2(quietCapture.postModule!, postRing);
  assert.equal(reAnchored.anchorA.slot, postRing.newestSlot); assert.equal(reAnchored.anchorB, null);
  const killed = await quietRecovery("activity-invalidated");
  assert.ok(killed.error instanceof MimirCpmmQuietIntervalUnavailableError && killed.error.reason === "invalid-witness");
  assert.equal(killed.recovery, null);
}

// CPMM temporal roles follow the deployment cluster's executable-generation pin, read header-only; the other cluster's pair fails closed.
for (const cluster of ["devnet", "mainnet-beta", "localnet"] as const) {
  const [own, other] = cluster === "devnet" ? [mimirExecutableGenerationPins("devnet").cpmm, mimirExecutableGenerationPins("mainnet").cpmm]
    : [mimirExecutableGenerationPins("mainnet").cpmm, mimirExecutableGenerationPins("devnet").cpmm];
  cpmmClusterTrace.length = 0;
  // The captured source config binds the mainnet CPMM program, so on devnet the final verifier refuses it after a successful build.
  const built = capturedCpmmPlan(0, "advance", "cpmm-quiet-interval-v2", "ready-799s", cluster);
  const plan = cluster === "devnet" ? await assert.rejects(built, /SIMULATION_FAILED.*InvalidMimirMonoPoolRefreshReadBundle/) as undefined
    : await built as unknown as MimirCpmmQuietSpotSnapshotRefreshPlanV2;
  const requested = cpmmClusterTrace.flatMap((entry) => entry.addresses);
  assert(requested.includes(own[0]) && requested.includes(own[1]) && !requested.includes(other[0]) && !requested.includes(other[1]));
  assert(cpmmClusterTrace.filter((entry) => entry.addresses.includes(own[1]))
    .every((entry) => JSON.stringify(entry.dataSlice) === JSON.stringify({ offset: 0, length: 45 })));
  const tag77 = plan ? plan.instructions[0]!.keys.map((key) => key.pubkey.toBase58()) : [...own];
  assert(tag77.includes(own[0]) && tag77.includes(own[1]) && !tag77.includes(other[0]) && !tag77.includes(other[1]));
  await assert.rejects(capturedCpmmPlan(0, "advance", "cpmm-quiet-interval-v2", "ready-799s", cluster,
    cluster === "devnet" ? "mainnet" : "devnet"), /PLAN_STALE|PROGRAM_ABI_MISMATCH|InvalidMimirMonoPoolRefreshReadBundle/);
}

const atomicLiteToTwap = new Uint8Array(640);
const atomicLiteToTwapView = new DataView(atomicLiteToTwap.buffer);
atomicLiteToTwap.set(Buffer.from("MIMIRTWP")); atomicLiteToTwapView.setUint16(8, 0, true);
atomicLiteToTwapView.setUint16(10, 640, true);
const frozenFeed = decodeLifecycleFeedConfigHeader(frozenArgs.cohort.feedConfig.data);
const frozenPlan = decodeSourcingPlanHeader(frozenArgs.cohort.sourcingPlan.data);
const frozenTwap = decodeFeedTwapStateHeader(frozenArgs.cohort.feedTwap.data);
atomicLiteToTwap.set(frozenFeed.feedId, TWAP_OFFSETS.feedId);
atomicLiteToTwapView.setUint16(TWAP_OFFSETS.twapVersion, frozenTwap.twapVersion, true);
atomicLiteToTwap[TWAP_OFFSETS.status] = 2;
atomicLiteToTwap.set(frozenPlan.planHash, TWAP_OFFSETS.selectedPlanHash);
atomicLiteToTwapView.setBigUint64(TWAP_OFFSETS.sourceSetRevision, 1n, true);
atomicLiteToTwap[TWAP_OFFSETS.bump] = frozenArgs.cohort.feedTwap.data[TWAP_OFFSETS.bump]!;
const atomicLiteToTwapPlan = await buildMimirNativeCpmmLiveRefreshPlanFromPreloaded({
  ...frozenArgs, cohort: { ...frozenArgs.cohort,
    feedTwap: { ...frozenArgs.cohort.feedTwap, data: atomicLiteToTwap } },
});
assert.equal(new DataView(atomicLiteToTwapPlan.instructions[1]!.data.buffer,
  atomicLiteToTwapPlan.instructions[1]!.data.byteOffset, atomicLiteToTwapPlan.instructions[1]!.data.byteLength)
  .getBigUint64(38, true), 0n);
assert.equal(new DataView(atomicLiteToTwapPlan.instructions[1]!.data.buffer,
  atomicLiteToTwapPlan.instructions[1]!.data.byteOffset, atomicLiteToTwapPlan.instructions[1]!.data.byteLength)
  .getBigUint64(46, true), 1n);
assert.equal(atomicLiteToTwapPlan.expected.expectedPrevTwapRevision, 0n);
assert.equal(atomicLiteToTwapPlan.expected.expectedNewTwapRevision, 1n);
assert.equal(atomicLiteToTwapPlan.expected.expectedPrevSnapshotRevision, 16n);
assert.equal(atomicLiteToTwapPlan.expected.expectedNewSnapshotRevision, 17n);
assert.deepEqual(atomicLiteToTwapPlan.proof.actualPostRevisions, { twapRevision: 1n, snapshotRevision: 17n });
const snapshotOnlyAdvance = Uint8Array.from(frozenArgs.cohort.feedSnapshot.data);
snapshotOnlyAdvance[OFFSETS.priceLowerX64] ^= 1;
const twapNoopSnapshotAdvancePlan = await buildMimirNativeCpmmLiveRefreshPlanFromPreloaded({
  ...frozenArgs, cohort: { ...frozenArgs.cohort,
    feedSnapshot: { ...frozenArgs.cohort.feedSnapshot, data: snapshotOnlyAdvance } },
});
assert.deepEqual(twapNoopSnapshotAdvancePlan.proof.actualPostRevisions, { twapRevision: 16n, snapshotRevision: 17n });
assert.equal(twapNoopSnapshotAdvancePlan.proof.validUntilSlot, contextSlot + 150n);
assert.equal(twapNoopSnapshotAdvancePlan.bridge.acceptedMimirTwapRevision, 16n);
assert.equal(twapNoopSnapshotAdvancePlan.bridge.acceptedMimirSnapshotRevision, 17n);

const pureCurrentNoop = await buildMimirNativeCpmmLiveRefreshPlanFromPreloaded(capturedCpmmPreloaded(0, "current"));
const liveCurrentNoop = await capturedCpmmPlan(0, "noop");
assert.deepEqual(pureCurrentNoop.proof.actualPostRevisions, liveCurrentNoop.proof.actualPostRevisions);
assert.deepEqual(pureCurrentNoop.proof.actualPostRevisions, { twapRevision: 17n, snapshotRevision: 17n });
assert.equal(pureCurrentNoop.bridge.acceptedMimirTwapRevision, 17n);
assert.equal(pureCurrentNoop.bridge.acceptedMimirSnapshotRevision, 17n);
const quoteStatusTampered = capturedCpmmPreloaded(0, "current");
const quoteStatusData = Uint8Array.from(quoteStatusTampered.cohort.feedSnapshot.data);
quoteStatusData[OFFSETS.quoteStatus] = 1;
const quoteStatusNoop = await buildMimirNativeCpmmLiveRefreshPlanFromPreloaded({
  ...quoteStatusTampered, cohort: { ...quoteStatusTampered.cohort,
    feedSnapshot: { ...quoteStatusTampered.cohort.feedSnapshot, data: quoteStatusData } },
});
assert.deepEqual(quoteStatusNoop.proof.actualPostRevisions, pureCurrentNoop.proof.actualPostRevisions);
assert.equal(quoteStatusNoop.bridge.acceptedMimirTwapRevision, 17n);
assert.equal(quoteStatusNoop.bridge.acceptedMimirSnapshotRevision, 17n);

for (const rawWeightBps of [8_000, 1]) {
  const rawWeightArgs = await capturedCpmmPreloadedWithRawWeight(rawWeightBps);
  assert.equal(decodeSourceConfigHeader(rawWeightArgs.cohort.sourceConfig.data).maxSourceWeightBps, rawWeightBps);
  const rawWeightPlan = await buildMimirNativeCpmmLiveRefreshPlanFromPreloaded(rawWeightArgs);
  assert.deepEqual(rawWeightPlan.proof.actualPostRevisions, { twapRevision: 17n, snapshotRevision: 17n });
  assert.equal(rawWeightPlan.bridge.acceptedMimirTwapRevision, 17n);
  assert.equal(rawWeightPlan.bridge.acceptedMimirSnapshotRevision, 17n);
}

const pureAdvanceArgs = capturedCpmmPreloaded(0);
const advanceClock = { slot: contextSlot + 1n, unixTs: pureAdvanceArgs.clock.unixTs };
const pureBothAdvance = await buildMimirNativeCpmmLiveRefreshPlanFromPreloaded({
  ...pureAdvanceArgs, contextSlot: contextSlot + 1n, clock: advanceClock,
});
const liveBothAdvance = await capturedCpmmPlan(0, "advance");
assert.deepEqual(pureBothAdvance.proof.actualPostRevisions, { twapRevision: 17n, snapshotRevision: 17n });
assert.deepEqual(pureBothAdvance.proof.actualPostRevisions, liveBothAdvance.proof.actualPostRevisions);
assert.equal(pureBothAdvance.proof.validUntilSlot, contextSlot + 1n + 150n);

const actualGapArgs = capturedCpmmPreloaded(0, "current");
new DataView(actualGapArgs.cohort.feedSnapshot.data.buffer).setBigUint64(OFFSETS.snapshotRevision, 2n, true);
new DataView(actualGapArgs.cohort.feedTwap.data.buffer).setBigUint64(TWAP_OFFSETS.revision, 1n, true);
const actualGapPlan = await buildMimirNativeCpmmLiveRefreshPlanFromPreloaded(actualGapArgs);
assert.deepEqual(actualGapPlan.proof.actualPostRevisions, { twapRevision: 1n, snapshotRevision: 2n });
assert.equal(actualGapPlan.bridge.acceptedMimirTwapRevision, 1n);
assert.equal(actualGapPlan.bridge.acceptedMimirSnapshotRevision, 2n);

const twapFreshnessTampered = Uint8Array.from(frozenArgs.cohort.feedTwap.data);
twapFreshnessTampered[TWAP_OFFSETS.freshnessProfile] = 2;
const twapTamperedPlan = await buildMimirNativeCpmmLiveRefreshPlanFromPreloaded({
  ...frozenArgs, cohort: { ...frozenArgs.cohort,
    feedTwap: { ...frozenArgs.cohort.feedTwap, data: twapFreshnessTampered } },
});
assert.deepEqual(twapTamperedPlan.proof.actualPostRevisions, { twapRevision: 17n, snapshotRevision: 17n });
const tokenProgramTampered = Uint8Array.from(frozenArgs.cohort.sourceConfig.data);
tokenProgramTampered[SOURCE_OFFSETS.tokenProgram] ^= 1;
await assert.rejects(buildMimirNativeCpmmLiveRefreshPlanFromPreloaded({
  ...frozenArgs, cohort: { ...frozenArgs.cohort,
    sourceConfig: { ...frozenArgs.cohort.sourceConfig, data: tokenProgramTampered } },
}), /InvalidMimirMonoPoolPreloadedCohort/);
const ringPriceTampered = Uint8Array.from(frozenArgs.cohort.sourceRing.data);
ringPriceTampered[RING_OFFSETS.completedPriceX64] ^= 1;
await assert.rejects(buildMimirNativeCpmmLiveRefreshPlanFromPreloaded({
  ...frozenArgs, cohort: { ...frozenArgs.cohort,
    sourceRing: { ...frozenArgs.cohort.sourceRing, data: ringPriceTampered } },
}), /InvalidMimirMonoPoolPreloadedCohort/);
const ringFingerprintTampered = Uint8Array.from(frozenArgs.cohort.sourceRing.data);
ringFingerprintTampered[RING_OFFSETS.lastObservationHash] ^= 1;
await assert.rejects(buildMimirNativeCpmmLiveRefreshPlanFromPreloaded({
  ...frozenArgs, cohort: { ...frozenArgs.cohort,
    sourceRing: { ...frozenArgs.cohort.sourceRing, data: ringFingerprintTampered } },
}), /InvalidMimirMonoPoolPreloadedCohort/);
await assert.rejects(buildMimirNativeCpmmLiveRefreshPlanFromPreloaded({ ...frozenArgs,
  profile: resolveMimirProgramProfile({ cluster: "localnet", programId: new PublicKey("11111111111111111111111111111111") }),
}), /InvalidMimirMonoPoolPreloadedCohort/);
await assert.rejects(buildMimirNativeCpmmLiveRefreshPlanFromPreloaded({ ...frozenArgs,
  clock: { slot: contextSlot - 1n, unixTs: frozenArgs.clock.unixTs },
}), /InvalidMimirMonoPoolPreloadedCohort/);
await assert.rejects(buildMimirNativeCpmmLiveRefreshPlanFromPreloaded({ ...frozenArgs,
  cohort: { ...frozenArgs.cohort, nativePool: { ...frozenArgs.cohort.nativePool, address: new PublicKey(payer) } },
}), /InvalidMimirMonoPoolPreloadedCohort/);
await assert.rejects(buildMimirNativeCpmmLiveRefreshPlanFromPreloaded({ ...frozenArgs,
  cohort: { ...frozenArgs.cohort, feedTwap: { ...frozenArgs.cohort.feedTwap, owner: new PublicKey(payer) } },
}), /InvalidMimirMonoPoolPreloadedCohort/);
const hashTamperedSource = Uint8Array.from(frozenArgs.cohort.sourceConfig.data); hashTamperedSource[120] ^= 1;
await assert.rejects(buildMimirNativeCpmmLiveRefreshPlanFromPreloaded({ ...frozenArgs,
  cohort: { ...frozenArgs.cohort, sourceConfig: { ...frozenArgs.cohort.sourceConfig, data: hashTamperedSource } },
}), /InvalidMimirMonoPoolPreloadedCohort/);
const revisionTamperedTwap = Uint8Array.from(frozenArgs.cohort.feedTwap.data);
new DataView(revisionTamperedTwap.buffer).setBigUint64(TWAP_OFFSETS.revision, 15n, true);
const independentTwapRevisionPlan = await buildMimirNativeCpmmLiveRefreshPlanFromPreloaded({ ...frozenArgs,
  cohort: { ...frozenArgs.cohort, feedTwap: { ...frozenArgs.cohort.feedTwap, data: revisionTamperedTwap } },
});
assert.deepEqual(independentTwapRevisionPlan.proof.actualPostRevisions, { twapRevision: 15n, snapshotRevision: 16n });

await assert.rejects(capturedCpmmPlan(0, "mismatch"), /InvalidMimirMonoPoolRefreshReadBundle/);

for (const base of [0, 10] as const) {
  const plan = await capturedCpmmPlan(base);
  assert.deepEqual(plan.instructions.map((instruction) => instruction.data[0]), [77, 60]);
  assert.equal(plan.liveBeforeBuild.sourceRings[0]!.lastActivitySlot, 0n);
  assert.equal(plan.proof.sourceActivitySlot, contextSlot);
  assert.deepEqual(plan.proof.actualPostRevisions, {
    twapRevision: plan.expected.expectedNewTwapRevision,
    snapshotRevision: plan.expected.expectedNewSnapshotRevision,
  });
}
const noop = await capturedCpmmPlan(0, "noop");
assert.equal(noop.proof.revisionBehavior, "advance");
assert.equal(noop.expected.expectedNewTwapRevision, noop.expected.expectedPrevTwapRevision + 1n);
assert.equal(noop.expected.expectedNewSnapshotRevision, noop.expected.expectedPrevSnapshotRevision + 1n);
assert.deepEqual(noop.proof.actualPostRevisions, {
  twapRevision: noop.expected.expectedPrevTwapRevision,
  snapshotRevision: noop.expected.expectedPrevSnapshotRevision,
});
assert.equal(noop.bridge.acceptedMimirTwapRevision, noop.expected.expectedPrevTwapRevision);
assert.equal(noop.bridge.acceptedMimirSnapshotRevision, noop.expected.expectedPrevSnapshotRevision);
const sealedNoop = captureAuthenticatedMimirLiveRefreshPlan(noop);
assert.deepEqual(sealedNoop.proof.actualPostRevisions, noop.proof.actualPostRevisions);
await assert.rejects(async () => captureAuthenticatedMimirLiveRefreshPlan({ ...noop }), /UnauthenticatedMimirLiveRefreshPlan/);
assert.throws(() => { (noop.proof.actualPostRevisions as { twapRevision: bigint }).twapRevision += 1n; }, TypeError);
assert.deepEqual(captureAuthenticatedMimirLiveRefreshPlan(noop).proof.actualPostRevisions,
  sealedNoop.proof.actualPostRevisions);

const twapNoopSnapshotAdvance = await capturedCpmmPlan(0, "twap-noop-snapshot-advance");
assert.deepEqual(twapNoopSnapshotAdvance.proof.actualPostRevisions, {
  twapRevision: twapNoopSnapshotAdvance.expected.expectedPrevTwapRevision,
  snapshotRevision: twapNoopSnapshotAdvance.expected.expectedNewSnapshotRevision,
});
for (const variant of ["changed-twap-noop", "changed-snapshot-noop", "twap-advance-snapshot-previous",
  "arbitrary-twap", "stale-noop", "first-noop", "wrong-owner", "wrong-prior-revision"] as const) {
  await assert.rejects(capturedCpmmPlan(0, variant));
}

const writeU64 = (data: Uint8Array, offset: number, value: bigint) =>
  new DataView(data.buffer, data.byteOffset).setBigUint64(offset, value, true);
const writeU128 = (data: Uint8Array, offset: number, value: bigint) => {
  writeU64(data, offset, value & ((1n << 64n) - 1n)); writeU64(data, offset + 8, value >> 64n);
};

// Deterministic SDK verification vector only; these derived bytes are not native/runtime captured-post proof.
{
  const base = 0, plan = await capturedCpmmPlan(base);
  const feed = decodeLifecycleFeedConfigHeader(account(base + 3).data);
  const sourcingPlan = decodeSourcingPlanHeader(account(base + 4).data);
  const source = decodeSourceConfigHeader(account(base + 5).data);
  const activeTwap = decodeFeedTwapStateHeader(account(base + 1).data);
  const programId = new PublicKey(account(base + 5).owner);
  const snapshot = new Uint8Array(512), twap = new Uint8Array(640), ring = new Uint8Array(544);
  const snapshotView = new DataView(snapshot.buffer), twapView = new DataView(twap.buffer), ringView = new DataView(ring.buffer);
  snapshot.set(Buffer.from("MIMIRSNP")); snapshotView.setUint16(8, 0, true); snapshotView.setUint16(10, snapshot.length, true);
  snapshot.set(feed.feedId, OFFSETS.feedId); snapshot.set(addressBytes(account(base + 3).address), OFFSETS.feedConfig);
  snapshotView.setBigUint64(OFFSETS.registryEpoch, feed.registryEpoch, true);
  snapshotView.setBigUint64(OFFSETS.feedConfigRevision, 1n, true); snapshot[OFFSETS.status] = 3;
  snapshot[OFFSETS.routeabilityStatus] = 5; snapshot[OFFSETS.riskTier] = feed.riskTier;
  snapshot[OFFSETS.snapshotSource] = 0; snapshot[OFFSETS.freshnessProfile] = 0;
  snapshot[OFFSETS.planProfile] = sourcingPlan.profile; snapshotView.setInt32(OFFSETS.priceExponent, feed.priceExponent, true);
  snapshotView.setUint16(OFFSETS.sourcingPlanId, sourcingPlan.planId, true);
  snapshotView.setUint16(OFFSETS.sourcingPlanVersion, sourcingPlan.planVersion, true);
  snapshot.set(sourcingPlan.planHash, OFFSETS.sourcingPlanHash);
  snapshot.set(feed.anchorPolicyHash, OFFSETS.anchorPolicyHash);
  snapshot.set(feed.nativeExceptionHash, OFFSETS.nativeExceptionHash);

  twap.set(Buffer.from("MIMIRTWP")); twapView.setUint16(8, 0, true); twapView.setUint16(10, twap.length, true);
  twap.set(feed.feedId, TWAP_OFFSETS.feedId); twapView.setUint16(TWAP_OFFSETS.twapVersion, activeTwap.twapVersion, true);
  twap[TWAP_OFFSETS.status] = 2; twap.set(sourcingPlan.planHash, TWAP_OFFSETS.selectedPlanHash);
  twapView.setBigUint64(TWAP_OFFSETS.sourceSetRevision, 1n, true);
  twap[TWAP_OFFSETS.bump] = findFeedTwapPda(feed.feedId, activeTwap.twapVersion, programId)[1];

  ring.set(Buffer.from("MIMIRRNG")); ringView.setUint16(8, 0, true); ringView.setUint16(10, ring.length, true);
  ring.set(feed.feedId, RING_OFFSETS.feedId); ring[RING_OFFSETS.sourceIndex] = source.sourceIndex;
  ring[RING_OFFSETS.status] = 2; ringView.setUint16(RING_OFFSETS.ringVersion, 1, true);
  ring[RING_OFFSETS.adapterType] = source.adapterType; ring[RING_OFFSETS.observationKind] = 0;
  ringView.setBigUint64(RING_OFFSETS.sourceConfigRevision, source.sourceConfigRevision, true);
  ringView.setBigUint64(RING_OFFSETS.sourceSetRevision, source.sourceSetRevision, true);
  ring.set(addressBytes(account(base + 5).address), RING_OFFSETS.sourceConfig);
  ring.set(source.poolOrMarket, RING_OFFSETS.poolOrMarket); ring.set(sourcingPlan.planHash, RING_OFFSETS.selectedPlanHash);
  ring[RING_OFFSETS.bump] = account(base + 2).data[RING_OFFSETS.bump]!;
  ringView.setUint16(RING_OFFSETS.sourceWeightBps, source.maxSourceWeightBps, true);
  ringView.setUint16(RING_OFFSETS.routeCorrelationGroup, source.routeCorrelationGroup, true);

  decodeLifecycleFeedSnapshotSentinel(snapshot, { feedId: feed.feedId, feedConfig: addressBytes(account(base + 3).address),
    registryEpoch: feed.registryEpoch, riskTier: feed.riskTier, planProfile: sourcingPlan.profile,
    priceExponent: feed.priceExponent, sourcingPlanId: sourcingPlan.planId, sourcingPlanVersion: sourcingPlan.planVersion,
    sourcingPlanHash: sourcingPlan.planHash, anchorPolicyHash: feed.anchorPolicyHash,
    nativeExceptionHash: feed.nativeExceptionHash });
  decodeLifecycleFeedTwapSentinel(twap, { feedId: feed.feedId, twapVersion: activeTwap.twapVersion,
    selectedPlanHash: sourcingPlan.planHash, bump: twap[TWAP_OFFSETS.bump]! });
  decodeMimirBrowserSourceRingV1Sentinel(ring, { feedId: feed.feedId, sourceIndex: source.sourceIndex,
    adapterType: source.adapterType, sourceConfigRevision: source.sourceConfigRevision,
    sourceSetRevision: source.sourceSetRevision, sourceConfig: addressBytes(account(base + 5).address),
    poolOrMarket: source.poolOrMarket, selectedPlanHash: sourcingPlan.planHash, bump: ring[RING_OFFSETS.bump]!,
    sourceWeightBps: source.maxSourceWeightBps, routeCorrelationGroup: source.routeCorrelationGroup });

  const instructions = plan.instructions.map((instruction) => new TransactionInstruction({ programId: instruction.programId,
    keys: instruction.keys, data: Buffer.from(instruction.data) })) as [TransactionInstruction, TransactionInstruction];
  writeU64(instructions[0].data, 54, 0n);
  for (const [offset, value] of [[38, 0n], [46, 1n], [56, 0n], [64, 1n]] as const) writeU64(instructions[1].data, offset, value);
  const postSnapshot = Uint8Array.from(account(base).data), postTwap = Uint8Array.from(account(base + 1).data);
  writeU64(postSnapshot, OFFSETS.snapshotRevision, 1n); writeU64(postTwap, TWAP_OFFSETS.revision, 1n);
  const owned = (data: Uint8Array, index = base + 5) => ({ owner: new PublicKey(account(index).owner), data });
  const verified = verifyMimirMonoPoolRefreshReadBundle({ programId, instructions, expected: {
    payer: new PublicKey(payer), feedId: feed.feedId, twapVersion: activeTwap.twapVersion,
    simulationContextSlot: contextSlot,
    sourceSetSiblings: [0, 1, 2].map((index) => Uint8Array.from(instructions[0].data.subarray(94 + index * 32, 126 + index * 32))),
    accountsSiblings: [3, 4, 5].map((index) => Uint8Array.from(instructions[0].data.subarray(94 + index * 32, 126 + index * 32))),
    accounts: { feedSnapshot: instructions[1].keys[0]!.pubkey, feedConfig: instructions[1].keys[1]!.pubkey,
      registry: instructions[1].keys[2]!.pubkey, sourcingPlan: instructions[1].keys[3]!.pubkey,
      feedTwap: instructions[1].keys[4]!.pubkey, sourceConfig: instructions[0].keys[2]!.pubkey,
      sourceRing: instructions[0].keys[1]!.pubkey, baseVault: instructions[0].keys[6]!.pubkey,
      quoteVault: instructions[0].keys[7]!.pubkey, poolOrMarket: instructions[0].keys[8]!.pubkey,
      ammConfig: instructions[0].keys[9]!.pubkey, observationState: instructions[0].keys[10]!.pubkey },
    previous: { snapshot: owned(snapshot), twap: owned(twap), sourceRing: owned(ring) },
    post: { snapshot: owned(postSnapshot), twap: owned(postTwap), sourceRing: owned(account(base + 2).data) },
    feedConfig: owned(account(base + 3).data), sourcingPlan: owned(account(base + 4).data),
    sourceConfig: owned(account(base + 5).data), registry: owned(account(base + 6).data),
    pool: owned(account(base + 7).data, base + 7), observation: owned(account(base + 8).data, base + 8),
    clock: { data: account(base + 9).data },
  } });
  assert.deepEqual({ previousTwapRevision: verified.previousTwapRevision, nextTwapRevision: verified.nextTwapRevision,
    actualTwapRevision: verified.actualTwapRevision, previousSnapshotRevision: verified.previousSnapshotRevision,
    nextSnapshotRevision: verified.nextSnapshotRevision, actualSnapshotRevision: verified.actualSnapshotRevision }, {
    previousTwapRevision: 0n, nextTwapRevision: 1n, actualTwapRevision: 1n,
    previousSnapshotRevision: 0n, nextSnapshotRevision: 1n, actualSnapshotRevision: 1n,
  });
}

let dlmmThreeBinFixture = false, dlmmUnitScaledMint = false;
async function syntheticDlmmPlan(noop = false, ringRead = false, family: "meteora-dlmm" | "raydium-clmm" = "meteora-dlmm",
  corruptPostFingerprint = false, token2022Side: "base" | "quote" | null = null,
  nonPdaClmmObservation = false, rejectObservationSubstitution = false,
  corruptCompletedPrice = false, token2022Multiplier = 1, nativeCumulativeTickDelta = 0n, fixtureSeed = 61, captureFixture?: (value: any) => void): Promise<MimirTwapLiveRefreshPlan & { nativePriceX64: bigint }> {
  const isClmm = family === "raydium-clmm";
  const programId = account(5).owner;
  const feed = decodeLifecycleFeedConfigHeader(account(3).data);
  const fixture = await makeBetaCaptureFixture(family, { seed: fixtureSeed,
    baseMint: bytesAddress(feed.baseMint), quoteMint: bytesAddress(feed.quoteMint),
    baseDecimals: feed.baseDecimals, quoteDecimals: feed.quoteDecimals,
    ...(dlmmThreeBinFixture && !isClmm ? { activeId: 35, binStep: 1 } : {}) });
  const token2022Mint = token2022Side === "base" ? fixture.input.pair.baseMint :
    token2022Side === "quote" ? fixture.input.pair.quoteMint : null;
  const token2022Vault = token2022Side === "base" ? fixture.input.expectedPlan.baseVault :
    token2022Side === "quote" ? fixture.input.expectedPlan.quoteVault : null;
  const newTimestamp = new DataView(account(9).data.buffer, account(9).data.byteOffset).getBigInt64(32, true);
  const fixtureAccounts = fixture.fixtureAccounts.map((entry) => ({ ...entry, data: entry.data.slice(),
    ...(token2022Mint !== null && (entry.address === token2022Mint || entry.address === token2022Vault)
      ? { owner: MIMIR_BETA_TOKEN_2022_PROGRAM_ID } : {}) }));
  if (token2022Mint !== null && (token2022Multiplier !== 1 || dlmmUnitScaledMint)) {
    const mintIndex = fixtureAccounts.findIndex((entry) => entry.address === token2022Mint);
    const mint = fixtureAccounts[mintIndex]!;
    const data = new Uint8Array(226); data.set(mint.data); data[165] = 1;
    const view = new DataView(data.buffer); view.setUint16(166, 25, true); view.setUint16(168, 56, true);
    const bits = (value: number) => { const out = new DataView(new ArrayBuffer(8)); out.setFloat64(0, value, true); return out.getBigUint64(0, true); };
    view.setBigUint64(202, bits(1), true); view.setBigInt64(210, newTimestamp, true);
    view.setBigUint64(218, bits(token2022Multiplier), true); fixtureAccounts[mintIndex] = { ...mint, data };
  }
  const poolIndex = fixtureAccounts.findIndex((entry) => entry.fixtureRole === "pool");
  const poolRow = fixtureAccounts[poolIndex]!;
  const [pdaOracle] = await deriveMimirBetaPda({ programId: poolRow.owner,
    seed: isClmm ? "observation" : "oracle", values: [addressBytes(poolRow.address)] });
  const oracle = isClmm && nonPdaClmmObservation ? fixtureAddress(503) : pdaOracle;
  if (isClmm && nonPdaClmmObservation) assert.notEqual(oracle, pdaOracle);
  if (isClmm && nonPdaClmmObservation) {
    poolRow.data.set(addressBytes(oracle), 201);
    const oracleIndex = fixtureAccounts.findIndex((entry) => entry.fixtureRole === "clmm-observation");
    fixtureAccounts[oracleIndex] = { ...fixtureAccounts[oracleIndex]!, address: oracle };
  }
  if (!isClmm) poolRow.data.set(addressBytes(oracle), 552);
  const oldTimestamp = newTimestamp - (isClmm ? 195n : 240n);
  const readPlan = deriveMimirBetaCaptureReadPlan({ descriptor: fixture.input.descriptor, primary: poolRow,
    pair: fixture.input.pair, context: { observedSlot: contextSlot - 1n, observedUnixTimestamp: isClmm ? newTimestamp : 1n } });
  const candidate = await decodeMimirBetaCaptureCandidate({ ...fixture.input, context: readPlan.context, expectedPlan: readPlan,
    accounts: fixtureAccounts.map(({ fixtureRole: _role, fixtureIndex: _index, ...entry }) => entry) });
  const pool: MimirBetaEligiblePool = { ...candidate, eligibility: "eligible", direction: "quote-per-base", readPlan,
    observedSlot: contextSlot - 1n, validThroughSlot: contextSlot + 10n, evidenceHash: "3".repeat(64),
    creation: token2022Mint === null ? fixture.creation : buildMimirBetaPoolCreationBinding(candidate) };
  const feedId = await deriveMimirBetaClassicFeedId(pool.baseMint, pool.quoteMint);
  const pdas = await deriveMimirBetaFeedPdas({ programId, feedId });
  const [registry, registryBump] = await deriveMimirBetaPda({ programId, seed: "mimir_registry", values: [Uint8Array.of(0, 0)] });
  const [sourceConfig, sourceBump] = await deriveMimirBetaPda({ programId, seed: "source_config",
    values: [addressBytes(feedId), Uint8Array.of(0)] });
  const facts = [...new Set([...pool.creation.staticAccounts.map(({ address: key }) => key), pool.baseMint, pool.quoteMint])].map((key) => {
    const value = fixtureAccounts.find((entry) => entry.address === key)!;
    return { address: key, owner: value.owner, executable: value.executable };
  });
  const artifacts = await buildMimirBetaClassicSourceArtifacts({ programId, feedId, baseMint: pool.baseMint,
    quoteMint: pool.quoteMint, pools: [pool], physicalAccounts: facts });
  const artifact = artifacts.artifacts[0]!;

  const feedData = Uint8Array.from(account(3).data); feedData.set(artifacts.sourceSetRoot, CONFIG_OFFSETS.sourceSetHash);
  const planData = Uint8Array.from(account(4).data); planData.set(artifacts.sourceSetRoot, PLAN_OFFSETS.sourceSetHash);
  planData.set(artifacts.staticAccountsRoot, PLAN_OFFSETS.accountsHash); writeU64(planData, PLAN_OFFSETS.adapterMask, artifacts.adapterMask);
  const planHash = computeLifecycleSourcingPlanHash({ ...decodeSourcingPlanHeader(planData), hashSchemeVersion: 1,
    ringVersion: 1, accountsBindingVersion: 1 }); planData.set(planHash, PLAN_OFFSETS.planHash);
  const buildSourceHeader = isClmm ? buildTestRaydiumClmmSourceConfigHeader : buildTestMeteoraDlmmSourceConfigHeader;
  const sourceData = buildSourceHeader(0, (data) => {
    const source = artifact.source; data.set(addressBytes(feedId), SOURCE_OFFSETS.feedId);
    for (const [offset, value] of [[SOURCE_OFFSETS.adapterType, source.adapterType], [SOURCE_OFFSETS.direction, source.direction]] as const) data[offset] = value;
    data.writeUInt16LE(source.adapterVersion, SOURCE_OFFSETS.adapterVersion);
    for (const [offset, value] of [[SOURCE_OFFSETS.venueGroup, source.venueGroup], [SOURCE_OFFSETS.operatorGroup, source.operatorGroup],
      [SOURCE_OFFSETS.liquidityOwnerGroup, source.liquidityOwnerGroup], [SOURCE_OFFSETS.routeCorrelationGroup, source.routeCorrelationGroup],
      [SOURCE_OFFSETS.quoteAssetGroup, source.quoteAssetGroup], [SOURCE_OFFSETS.bridgeOrWrapperGroup, source.bridgeOrWrapperGroup],
      [SOURCE_OFFSETS.oracleSourceClass, source.oracleSourceClass], [SOURCE_OFFSETS.upgradeAuthorityGroup, source.upgradeAuthorityGroup],
      [SOURCE_OFFSETS.maxSourceWeightBps, source.maxSourceWeightBps]] as const) data.writeUInt16LE(value, offset);
    writeU128(data, SOURCE_OFFSETS.minLiquidityNative, source.minLiquidityNative);
    writeU128(data, SOURCE_OFFSETS.minDepthTo50BpsNative, source.minDepthTo50BpsNative);
    for (const [offset, value] of [[SOURCE_OFFSETS.programId, source.programId], [SOURCE_OFFSETS.poolOrMarket, source.poolOrMarket],
      [SOURCE_OFFSETS.baseVault, source.baseVault], [SOURCE_OFFSETS.quoteVault, source.quoteVault], [SOURCE_OFFSETS.baseMint, pool.baseMint],
      [SOURCE_OFFSETS.quoteMint, pool.quoteMint], [SOURCE_OFFSETS.tokenProgram, source.tokenProgram],
      [SOURCE_OFFSETS.vaultAuthority, source.vaultAuthority]] as const) data.set(addressBytes(value), offset);
    data[SOURCE_OFFSETS.bump] = sourceBump;
  });

  let priceX64: bigint;
  let fingerprint: Uint8Array;
  let oracleData: Uint8Array;
  if (isClmm) {
    const oracleRow = fixtureAccounts.find((entry) => entry.address === oracle)!;
    oracleData = Uint8Array.from(oracleRow.data); oracleData[8] = 1;
    const oracleView = new DataView(oracleData.buffer); oracleView.setUint16(17, 1, true);
    oracleView.setUint32(51, Number(oldTimestamp), true); oracleView.setBigInt64(55, 0n, true);
    oracleView.setUint32(95, Number(newTimestamp), true); oracleView.setBigInt64(99, nativeCumulativeTickDelta, true);
    oracleRow.data.set(oracleData);
    const source = decodeSourceConfigHeader(sourceData);
    const sample = extractRaydiumClmmNativeTwapObservationSample({ observationState: oracleData,
      expectedPoolState: addressBytes(pool.pool), currentTick: new DataView(poolRow.data.buffer).getInt32(269, true),
      nowTimestamp: newTimestamp });
    const mintAccount = token2022Mint === null ? undefined : fixtureAccounts.find((entry) => entry.address === token2022Mint)!;
    const vaultAccount = token2022Vault === null ? undefined : fixtureAccounts.find((entry) => entry.address === token2022Vault)!;
    priceX64 = computeRaydiumClmmNativeTwapPriceX64({ poolStateData: poolRow.data, sourceConfig: source,
      feedConfig: feed, sample, nowTimestamp: newTimestamp,
      ...(mintAccount && vaultAccount ? { token2022MintAccount: mintAccount, token2022SelectedVaultAccount: vaultAccount } : {}) });
    fingerprint = computeRaydiumClmmNativeTwapObservationFingerprint({ observationState: addressBytes(oracle),
      sourceConfig: addressBytes(sourceConfig), pool: addressBytes(pool.pool), selectedPlanHash: planHash,
      sourceConfigRevision: source.sourceConfigRevision, sourceSetRevision: source.sourceSetRevision,
      adapterVersion: source.adapterVersion, sample,
      ...(token2022Mint === null ? {} : { token2022Binding: { mintAddress: addressBytes(token2022Mint),
        selectedBase: token2022Side === "base", selectedMultiplierQ64: BigInt(token2022Multiplier) << 64n } }) });
  } else {
    priceX64 = (1n << 64n) * 10n ** BigInt(feed.baseDecimals - feed.quoteDecimals);
    if (token2022Mint !== null) {
      const q64 = 1n << 64n, multiplierQ64 = BigInt(token2022Multiplier) << 64n;
      const numerator = token2022Side === "base" ? q64 : multiplierQ64;
      const denominator = token2022Side === "base" ? multiplierQ64 : q64;
      priceX64 = priceX64 * numerator / denominator;
    }
    const scalar = (value: bigint, bytes: number) => { const out = Buffer.alloc(bytes); let bits = BigInt.asUintN(bytes * 8, value);
      for (let index = 0; index < bytes; index += 1) { out[index] = Number(bits & 255n); bits >>= 8n; } return out; };
    const fingerprintHash = createHash("sha256").update("MIMIR_METEORA_DLMM_NATIVE_RING_V1", "ascii")
      .update(addressBytes(oracle)).update(addressBytes(sourceConfig)).update(addressBytes(pool.pool)).update(planHash)
      .update(scalar(oldTimestamp, 8)).update(scalar(newTimestamp, 8)).update(scalar(0n, 16)).update(scalar(0n, 16));
    const baseFingerprint = fingerprintHash.digest();
    fingerprint = token2022Mint === null ? baseFingerprint : createHash("sha256")
      .update("MIMIR_METEORA_DLMM_NATIVE_TOKEN2022_ECONOMIC_V1", "ascii").update(baseFingerprint)
      .update(addressBytes(token2022Mint)).update(Buffer.from([token2022Side === "base" ? 1 : 0]))
      .update(scalar(BigInt(token2022Multiplier) << 64n, 16)).digest();
    const dlmmOracle = Buffer.alloc(128); dlmmOracle.set([139, 194, 131, 179, 140, 179, 229, 244]);
    writeU64(dlmmOracle, 8, 2n); writeU64(dlmmOracle, 16, 3n); writeU64(dlmmOracle, 24, 3n);
    writeU64(dlmmOracle, 48, oldTimestamp); writeU64(dlmmOracle, 56, oldTimestamp);
    writeU64(dlmmOracle, 80, oldTimestamp + 120n); writeU64(dlmmOracle, 88, oldTimestamp + 120n);
    writeU64(dlmmOracle, 112, newTimestamp); writeU64(dlmmOracle, 120, newTimestamp);
    oracleData = dlmmOracle;
    if (token2022Mint !== null) {
      const source = decodeSourceConfigHeader(sourceData);
      const mintAccount = fixtureAccounts.find((entry) => entry.address === token2022Mint)!;
      const vaultAccount = fixtureAccounts.find((entry) => entry.address === token2022Vault)!;
      const nativePriceArgs = { poolStateData: poolRow.data, sourceConfig: source, feedConfig: feed,
        sample: extractMeteoraDlmmNativeTwapSample({ oracleData, currentTimestamp: newTimestamp }),
        token2022MintAccount: mintAccount, token2022SelectedVaultAccount: vaultAccount, nowTimestamp: newTimestamp };
      assert.equal(computeMeteoraDlmmNativeTwapPriceX64(nativePriceArgs), priceX64);
      assert.throws(() => computeMeteoraDlmmNativeTwapPriceX64({ ...nativePriceArgs,
        token2022MintAccount: { ...mintAccount, data: mintAccount.data.slice(0, 82) } }), /InvalidMeteoraDlmmToken2022Binding/);
    }
  }

  const ringData = Uint8Array.from(account(2).data); ringData[RING_OFFSETS.adapterType] = isClmm ? 1 : 3; ringData[RING_OFFSETS.feeSource] = 3;
  ringData.set(addressBytes(pool.pool), RING_OFFSETS.poolOrMarket); ringData.set(planHash, RING_OFFSETS.selectedPlanHash);
  ringData.set(fingerprint, RING_OFFSETS.lastObservationHash); writeU128(ringData, RING_OFFSETS.lastPriceX64, priceX64);
  writeU128(ringData, RING_OFFSETS.completedPriceX64, priceX64);
  const twapData = Uint8Array.from(account(1).data); const snapshotData = Uint8Array.from(account(0).data);
  for (const offset of [TWAP_OFFSETS.twapShortX64, TWAP_OFFSETS.twapMediumX64, TWAP_OFFSETS.twapLongX64]) writeU128(twapData, offset, priceX64);
  twapData.set(planHash, TWAP_OFFSETS.selectedPlanHash); twapData.set(artifacts.sourceSetRoot, TWAP_OFFSETS.correlationMaskHash);
  const confidenceBps = new DataView(twapData.buffer, twapData.byteOffset).getUint16(TWAP_OFFSETS.maxConfidenceBps, true);
  const confidenceDelta = (priceX64 * BigInt(confidenceBps) + 9_999n) / 10_000n;
  writeU128(snapshotData, OFFSETS.priceX64, priceX64);
  writeU128(snapshotData, OFFSETS.priceLowerX64, priceX64 - confidenceDelta);
  writeU128(snapshotData, OFFSETS.priceUpperX64, priceX64 + confidenceDelta);
  writeU64(snapshotData, OFFSETS.priceMantissa, 100_000_000_000n); snapshotData.set(planHash, OFFSETS.sourcingPlanHash);
  const previousSnapshot = Uint8Array.from(snapshotData); const previousTwap = Uint8Array.from(twapData);
  if (!noop) {
    writeU64(previousSnapshot, OFFSETS.snapshotRevision, new DataView(previousSnapshot.buffer).getBigUint64(OFFSETS.snapshotRevision, true) - 1n);
    writeU64(previousTwap, TWAP_OFFSETS.revision, new DataView(previousTwap.buffer).getBigUint64(TWAP_OFFSETS.revision, true) - 1n);
  }
  const registryData = Uint8Array.from(account(6).data); const registryView = new DataView(registryData.buffer);
  writeU64(registryData, REGISTRY_OFFSETS.supportedAdapterMask,
    registryView.getBigUint64(REGISTRY_OFFSETS.supportedAdapterMask, true) | (isClmm ? 2n : 8n));
  registryView.setUint16(REGISTRY_OFFSETS.adapterVersionMasks + (isClmm ? 2 : 6),
    token2022Mint !== null ? 3 : 1, true); registryData[REGISTRY_OFFSETS.bump] = registryBump;
  const clockData = Uint8Array.from(account(9).data); new DataView(clockData.buffer).setBigInt64(32, newTimestamp, true);

  const rows = new Map<Address, { address: Address; owner: Address; executable: boolean; data: Uint8Array }>();
  const add = (key: Address, owner: Address, data: Uint8Array, executable = false) => rows.set(key, { address: key, owner, executable, data });
  add(pdas.snapshot[0], programId, previousSnapshot); add(pdas.twap[0], programId, previousTwap); add(artifact.sourceRing, programId, ringData);
  add(pdas.feed[0], programId, feedData); add(pdas.sourcingPlan[0], programId, planData); add(sourceConfig, programId, sourceData);
  add(registry, programId, registryData);
  if (!isClmm) add(oracle, pool.programId, oracleData);
  for (const value of fixtureAccounts) add(value.address, value.owner, value.data, value.executable);
  const discoveryClock = Uint8Array.from(clockData); writeU64(discoveryClock, 0, contextSlot - 1n);
  new DataView(discoveryClock.buffer).setBigInt64(32, readPlan.context.observedUnixTimestamp, true);
  add(address("SysvarC1ock11111111111111111111111111111111"), address("Sysvar1111111111111111111111111111111111111"), discoveryClock);
  const post = new Map(rows);
  post.set(pdas.snapshot[0], { ...rows.get(pdas.snapshot[0])!, data: snapshotData });
  post.set(pdas.twap[0], { ...rows.get(pdas.twap[0])!, data: twapData });
  const postRingData = Uint8Array.from(ringData);
  if (corruptPostFingerprint) postRingData[RING_OFFSETS.lastObservationHash] ^= 1;
  if (corruptCompletedPrice) postRingData[RING_OFFSETS.completedPriceX64] ^= 1;
  post.set(artifact.sourceRing, { ...rows.get(artifact.sourceRing)!, data: postRingData });
  if (isClmm) post.set(oracle, { ...rows.get(oracle)!, data: oracleData });
  post.set(address("SysvarC1ock11111111111111111111111111111111"), { address: address("SysvarC1ock11111111111111111111111111111111"),
    owner: address("Sysvar1111111111111111111111111111111111111"), executable: false, data: clockData });
  if (captureFixture) {
    captureFixture({ rows, post, pool, pdas, sourceData, feedId, registry, feedData, planData, clockData, priceX64 });
    return null as any;
  }
  const rpc = {
    getAccountInfo: (key: Address) => pending({ context: { slot: Number(contextSlot - 1n) }, value: rows.has(key) ? rpcValue(rows.get(key)!) : null }),
    getMultipleAccounts: (keys: Address[], config: { minContextSlot?: bigint }) => config.minContextSlot === contextSlot
      ? pending({ context: { slot: Number(contextSlot) }, value: keys.map((key) => rpcValue(post.get(key)!)) })
      : pending({ context: { slot: Number(contextSlot - 1n) }, value: keys.map((key) => rows.has(key) ? rpcValue(rows.get(key)!) : null) }),
    getLatestBlockhash: () => pending({ value: { blockhash, lastValidBlockHeight: 1_000_000_000 } }),
    simulateTransaction: (_wire: string, config: { accounts: { addresses: Address[] } }) => pending({ context: { slot: Number(contextSlot) },
      value: { err: null, logs: [], unitsConsumed: 291_288, accounts: config.accounts.addresses.map((key) => rpcValue(post.get(key)!)) } }),
  };
  if (ringRead) {
    const publicConnection = {
      getMultipleAccountsInfo: async (keys: PublicKey[]) => keys.map((key) => {
        const value = rows.get(address(key.toBase58()));
        return value ? { owner: new PublicKey(value.owner), executable: value.executable,
          lamports: 1, rentEpoch: 0, data: Buffer.from(value.data) } : null;
      }),
      getSlot: async () => Number(contextSlot),
      getBlockTime: async () => Number(newTimestamp),
    } as any;
    const result = await buildMimirLiveRefreshPlan({ connection: publicConnection,
      profile: resolveMimirProgramProfile({ cluster: "localnet", programId: new PublicKey(programId) }),
      feedId: addressBytes(feedId), registryVersion: 0,
      sourcingPlanId: decodeSourcingPlanHeader(planData).planId,
      sourcingPlanVersion: decodeSourcingPlanHeader(planData).planVersion,
      twapVersion: decodeFeedTwapStateHeader(twapData).twapVersion,
      sourceRingVersion: 1, mode: "rings-and-snapshot",
      clock: { slot: contextSlot, unixTs: newTimestamp },
      policy: { maxObservationAgeSlots: 150, maxSnapshotAgeSlots: 16,
        minSourceCount: 1, priceExponent: feed.priceExponent },
    });
    return { ...result, nativePriceX64: priceX64 };
  }
  const refreshArgs = { payer, pool, maxObservationAgeSlots: 150, maxTwapAgeSlots: 16 };
  if (!isClmm && token2022Mint !== null) {
    const { prepared } = await prepareMimirBetaMonoPoolRefreshEvidence({
      deployment: { cluster: "localnet", mimirProgramId: programId },
      discovery: { revalidateSelectedPools: async () => ({ slot: contextSlot - 1n, pools: [pool], freshPools: [pool] }) }, rpc,
    } as any, refreshArgs);
    assert.equal(prepared.adapterVersion, 1);
  }
  const result = await buildMimirNativeMonoPoolLiveRefreshPlan({ deployment: { cluster: "localnet", mimirProgramId: programId },
    discovery: { revalidateSelectedPools: async () => ({ slot: contextSlot - 1n, pools: [pool], freshPools: [pool] }) }, rpc } as any,
  refreshArgs) as MimirTwapLiveRefreshPlan;
  if (rejectObservationSubstitution || !isClmm) {
    const { evidence } = await prepareMimirBetaMonoPoolRefreshEvidence({
      deployment: { cluster: "localnet", mimirProgramId: programId },
      discovery: { revalidateSelectedPools: async () => ({ slot: contextSlot - 1n, pools: [pool], freshPools: [pool] }) }, rpc,
    } as any, refreshArgs);
    const key = (value: Address) => new PublicKey(value);
    const owned = (value: { owner: Address; data: Uint8Array }) => ({ owner: key(value.owner), data: value.data });
    const instruction = (value: typeof evidence.instructions[number]) => new TransactionInstruction({
      programId: key(value.programAddress), data: Buffer.from(value.data),
      keys: value.accounts.map((meta) => ({ pubkey: key(meta.address), isSigner: meta.isSigner, isWritable: meta.isWritable })),
    });
    const [tag77, tag60] = evidence.instructions.map(instruction) as [TransactionInstruction, TransactionInstruction];
    const token2022 = (value: { address: Address; owner: Address; executable: boolean; data: Uint8Array }) =>
      ({ address: key(value.address), owner: key(value.owner), executable: value.executable, data: value.data });
    const verifyTag77 = (keys: typeof tag77.keys, observationState = evidence.accounts.observationState,
      observation = { owner: evidence.observation!.owner, data: evidence.observation!.data }) => {
      const accounts = evidence.accounts;
      verifyMimirMonoPoolRefreshReadBundle({ programId: key(evidence.programId),
        instructions: [new TransactionInstruction({ programId: tag77.programId, data: tag77.data, keys }), tag60], expected: {
          payer: key(evidence.payer), feedId: evidence.feedId, twapVersion: evidence.twapVersion,
          simulationContextSlot: evidence.simulationContextSlot, sourceSetSiblings: evidence.sourceSetSiblings,
          accountsSiblings: evidence.accountsSiblings,
          accounts: { feedSnapshot: key(accounts.feedSnapshot), feedConfig: key(accounts.feedConfig), registry: key(accounts.registry),
            sourcingPlan: key(accounts.sourcingPlan), feedTwap: key(accounts.feedTwap), sourceConfig: key(accounts.sourceConfig),
            sourceRing: key(accounts.sourceRing), baseVault: key(accounts.baseVault), quoteVault: key(accounts.quoteVault),
            poolOrMarket: key(accounts.poolOrMarket), observationState: key(observationState!),
            ...(accounts.ammConfig === undefined ? {} : { ammConfig: key(accounts.ammConfig) }),
            ...(accounts.dlmmBinArrays === undefined ? {} : { dlmmBinArrays: accounts.dlmmBinArrays.map(key) }) },
          previous: { snapshot: owned(evidence.previous.snapshot), twap: owned(evidence.previous.twap), sourceRing: owned(evidence.previous.sourceRing) },
          post: { snapshot: owned(evidence.post.snapshot), twap: owned(evidence.post.twap), sourceRing: owned(evidence.post.sourceRing) },
          feedConfig: owned(evidence.feedConfig), sourcingPlan: owned(evidence.sourcingPlan), sourceConfig: owned(evidence.sourceConfig),
          registry: owned(evidence.registry), pool: owned(evidence.pool), observation: owned(observation),
          clock: { data: evidence.clock.data },
          ...(evidence.token2022MintAccount === undefined ? {} : { token2022MintAccount: token2022(evidence.token2022MintAccount),
            token2022SelectedVaultAccount: token2022(evidence.token2022SelectedVaultAccount!) }),
        } });
    };
    if (!isClmm) {
      const bins = evidence.accounts.dlmmBinArrays!;
      const v1 = token2022Mint !== null;
      assert.ok(bins.length === 1 || bins.length === 3);
      assert.equal(tag77.keys.length, 13 + bins.length + (v1 ? 1 : 0));
      assert.equal(evidence.accounts.observationState, oracle);
      assert.deepEqual(tag77.keys.slice(-4).map((meta) => meta.pubkey.toBase58()), [oracle,
        "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo", "HZcJwcJ2njPDxZtpPoKnF8v2w9QAx2rS7TdJPSRkbEhu", "11111111111111111111111111111111"]);
      assert.ok(tag77.keys.slice(6).every((meta) => !meta.isSigner && !meta.isWritable));
      verifyTag77(tag77.keys);
      const n = tag77.keys.length;
      for (const mutate of [
        (keys: typeof tag77.keys) => { keys[n - 3] = { ...keys[n - 3]!, isWritable: true }; },
        (keys: typeof tag77.keys) => { keys[n - 3] = { ...keys[n - 3]!, isSigner: true }; },
        (keys: typeof tag77.keys) => { keys[n - 2] = { ...keys[n - 2]!, isWritable: true }; },
        (keys: typeof tag77.keys) => { keys[n - 2] = { ...keys[n - 2]!, isSigner: true }; },
        (keys: typeof tag77.keys) => { [keys[n - 3], keys[n - 2]] = [keys[n - 2]!, keys[n - 3]!]; },
        (keys: typeof tag77.keys) => { keys.splice(n - 3, 2); },
      ]) {
        const keys = tag77.keys.map((meta) => ({ ...meta })); mutate(keys);
        assert.throws(() => verifyTag77(keys), /InvalidMimirMonoPoolRefreshReadBundle/);
      }
    }
  }
  if (rejectObservationSubstitution) {
    const { evidence } = await prepareMimirBetaMonoPoolRefreshEvidence({
      deployment: { cluster: "localnet", mimirProgramId: programId },
      discovery: { revalidateSelectedPools: async () => ({ slot: contextSlot - 1n, pools: [pool], freshPools: [pool] }) }, rpc,
    } as any, refreshArgs);
    const key = (value: Address) => new PublicKey(value);
    const owned = (value: { owner: Address; data: Uint8Array }) => ({ owner: key(value.owner), data: value.data });
    const instruction = (value: typeof evidence.instructions[number]) => new TransactionInstruction({
      programId: key(value.programAddress), data: Buffer.from(value.data),
      keys: value.accounts.map((meta) => ({ pubkey: key(meta.address), isSigner: meta.isSigner, isWritable: meta.isWritable })),
    });
    const [tag77, tag60] = evidence.instructions.map(instruction) as [TransactionInstruction, TransactionInstruction];
    const alternateOracle = fixtureAddress(504);
    assert.notEqual(alternateOracle, oracle);
    const alternateObservation = { owner: evidence.observation!.owner, data: Uint8Array.from(evidence.observation!.data) };
    assert.equal(bytesAddress(evidence.pool.data.subarray(201, 233)), oracle);
    assert.equal(alternateObservation.owner, pool.programId);
    assert.equal(alternateObservation.data.length, 4_483);
    assert.deepEqual([...alternateObservation.data.subarray(19, 51)], [...addressBytes(pool.pool)]);
    const observationMeta = tag77.keys.length === 16 ? 14 : 13;
    const substitutedTag77 = new TransactionInstruction({ programId: tag77.programId, data: tag77.data,
      keys: tag77.keys.map((meta, index) => ({ ...meta,
        pubkey: index === observationMeta ? key(alternateOracle) : meta.pubkey })) });
    const accounts = evidence.accounts;
    assert.throws(() => verifyMimirMonoPoolRefreshReadBundle({ programId: key(evidence.programId),
      instructions: [substitutedTag77, tag60], expected: {
        payer: key(evidence.payer), feedId: evidence.feedId, twapVersion: evidence.twapVersion,
        simulationContextSlot: evidence.simulationContextSlot, sourceSetSiblings: evidence.sourceSetSiblings,
        accountsSiblings: evidence.accountsSiblings,
        accounts: { feedSnapshot: key(accounts.feedSnapshot), feedConfig: key(accounts.feedConfig), registry: key(accounts.registry),
          sourcingPlan: key(accounts.sourcingPlan), feedTwap: key(accounts.feedTwap), sourceConfig: key(accounts.sourceConfig),
          sourceRing: key(accounts.sourceRing), baseVault: key(accounts.baseVault), quoteVault: key(accounts.quoteVault),
          poolOrMarket: key(accounts.poolOrMarket), observationState: key(alternateOracle),
          ...(accounts.ammConfig === undefined ? {} : { ammConfig: key(accounts.ammConfig) }),
          ...(accounts.dlmmBinArrays === undefined ? {} : { dlmmBinArrays: accounts.dlmmBinArrays.map(key) }) },
        previous: { snapshot: owned(evidence.previous.snapshot), twap: owned(evidence.previous.twap), sourceRing: owned(evidence.previous.sourceRing) },
        post: { snapshot: owned(evidence.post.snapshot), twap: owned(evidence.post.twap), sourceRing: owned(evidence.post.sourceRing) },
        feedConfig: owned(evidence.feedConfig), sourcingPlan: owned(evidence.sourcingPlan), sourceConfig: owned(evidence.sourceConfig),
        registry: owned(evidence.registry), pool: owned(evidence.pool), observation: owned(alternateObservation),
        clock: { data: evidence.clock.data },
      } }), /InvalidMimirMonoPoolRefreshReadBundle/);
  }
  return { ...result, nativePriceX64: priceX64 };
}

const dlmm = await syntheticDlmmPlan();
assert.deepEqual(dlmm.instructions.map((instruction) => instruction.data[0]), [77, 60]);
assert.equal(dlmm.liveBeforeBuild.sourceConfigs[0]!.adapterType, 3);
assert.equal(dlmm.liveBeforeBuild.sourceRings[0]!.lastActivitySlot, 0n);
assert.equal(dlmm.proof.sourceActivitySlot, contextSlot);
const dlmmEconomicBase = await syntheticDlmmPlan(false, false, "meteora-dlmm", false, "base", false, false, false, 2);
assert.equal(dlmmEconomicBase.liveBeforeBuild.sourceConfigs[0]!.adapterVersion, 1);
assert.equal(dlmmEconomicBase.nativePriceX64, dlmm.nativePriceX64 / 2n);
const dlmmEconomicQuote = await syntheticDlmmPlan(false, false, "meteora-dlmm", false, "quote", false, false, false, 2);
assert.equal(dlmmEconomicQuote.nativePriceX64, dlmm.nativePriceX64 * 2n);
await assert.rejects(() => syntheticDlmmPlan(false, false, "meteora-dlmm", true, "base", false, false, false, 2),
  /mono simulation proof cohort mismatch/);
await assert.rejects(() => syntheticDlmmPlan(false, false, "meteora-dlmm", false, "base", false, false, true, 2),
  /mono simulation proof cohort mismatch/);
const dlmmNoop = await syntheticDlmmPlan(true);
assert.deepEqual(dlmmNoop.proof.actualPostRevisions, {
  twapRevision: dlmmNoop.expected.expectedPrevTwapRevision,
  snapshotRevision: dlmmNoop.expected.expectedPrevSnapshotRevision,
});
const dlmmRingRead = await syntheticDlmmPlan(false, true);
assert.deepEqual(dlmmRingRead.instructions.map((instruction) => instruction.data[0]), [60]);
assert.equal(dlmmRingRead.proof.sourceActivitySlot,
  new DataView(account(2).data.buffer, account(2).data.byteOffset).getBigUint64(RING_OFFSETS.completedEndSlot, true));
assert.equal(dlmmRingRead.instructions[0]!.keys.find((meta) =>
  meta.pubkey.equals(dlmmRingRead.accounts.sourceAccounts[0]!.sourceRingPda))!.isWritable, false);

const clmmBeta = await syntheticDlmmPlan(false, false, "raydium-clmm");
assert.deepEqual(clmmBeta.instructions.map((instruction) => instruction.data[0]), [77, 60]);
assert.equal(clmmBeta.liveBeforeBuild.sourceConfigs[0]!.adapterType, 1);
assert.equal(clmmBeta.instructionRoles[0], "native-raydium-clmm-twap");
assert.equal(clmmBeta.proof.sourceActivitySlot, contextSlot);
const clmmStoredPointerBeta = await syntheticDlmmPlan(false, false, "raydium-clmm", false, null, true, true);
assert.deepEqual(clmmStoredPointerBeta.instructions.map((instruction) => instruction.data[0]), [77, 60]);
assert.equal(clmmStoredPointerBeta.liveBeforeBuild.sourceConfigs[0]!.adapterType, 1);
assert.equal(clmmStoredPointerBeta.proof.sourceActivitySlot, contextSlot);
const clmmPublic = await syntheticDlmmPlan(false, true, "raydium-clmm");
assert.deepEqual(clmmPublic.instructions.map((instruction) => instruction.data[0]), [60]);
assert.equal(clmmPublic.proof.sourceActivitySlot,
  new DataView(account(2).data.buffer, account(2).data.byteOffset).getBigUint64(RING_OFFSETS.completedEndSlot, true));
assert.equal(clmmPublic.instructions[0]!.keys.find((meta) =>
  meta.pubkey.equals(clmmPublic.accounts.sourceAccounts[0]!.sourceRingPda))!.isWritable, false);
const clmmStoredPointerPublic = await syntheticDlmmPlan(false, true, "raydium-clmm", false, null, true);
assert.deepEqual(clmmStoredPointerPublic.instructions.map((instruction) => instruction.data[0]), [60]);
assert.equal(clmmStoredPointerPublic.proof.sourceActivitySlot,
  new DataView(account(2).data.buffer, account(2).data.byteOffset).getBigUint64(RING_OFFSETS.completedEndSlot, true));
const clmmToken2022Beta = await syntheticDlmmPlan(false, false, "raydium-clmm", false, "base");
assert.equal(clmmToken2022Beta.liveBeforeBuild.sourceConfigs[0]!.adapterVersion, 1);
assert.deepEqual(clmmToken2022Beta.instructions.map((instruction) => instruction.data[0]), [77, 60]);
const clmmEconomicBase = await syntheticDlmmPlan(false, false, "raydium-clmm", false, "base", false, false, false, 2);
const clmmEconomicQuote = await syntheticDlmmPlan(false, false, "raydium-clmm", false, "quote", false, false, false, 2);
assert.equal(clmmEconomicBase.nativePriceX64, clmmBeta.nativePriceX64 / 2n);
assert.equal(clmmEconomicQuote.nativePriceX64, clmmBeta.nativePriceX64 * 2n);
const clmmEconomicAtCap = await syntheticDlmmPlan(false, false, "raydium-clmm", false, "base", false, false, false, 2, 6_000n);
assert.ok(clmmEconomicAtCap.nativePriceX64 > clmmEconomicBase.nativePriceX64);
await syntheticDlmmPlan(false, false, "raydium-clmm", false, "base", false, false, false, 2, 9_945n);
await assert.rejects(() => syntheticDlmmPlan(false, false, "raydium-clmm", false, "base", false, false, false, 2, -9_945n),
  /RaydiumClmmNativeSpotDeviationTooWide/);
await assert.rejects(() => syntheticDlmmPlan(false, false, "raydium-clmm", false, "base", false, false, true, 2),
  /mono simulation proof cohort mismatch/);
const clmmToken2022Public = await syntheticDlmmPlan(false, true, "raydium-clmm", false, "base");
assert.deepEqual(clmmToken2022Public.instructions.map((instruction) => instruction.data[0]), [60]);
await assert.rejects(() => syntheticDlmmPlan(false, false, "raydium-clmm", true),
  /mono simulation proof cohort mismatch: InvalidMimirMonoPoolRefreshReadBundle/);

const pre = new Map(postAddresses.map((key, index) => [key, account(index)]));
for (const base of [0, 10] as const) {
  for (const [offset, revisionOffset] of [[0, 96], [1, 256]] as const) {
    const value = account(base + offset), data = Uint8Array.from(value.data), view = new DataView(data.buffer);
    if (base === 10) view.setBigUint64(revisionOffset, view.getBigUint64(revisionOffset, true) - 1n, true);
    pre.set(value.address, { ...value, data });
  }
}
const preBankRow = (key: Address, rows: ReadonlyMap<Address, ReturnType<typeof account>> = pre) => {
  const row = rows.get(key);
  if (!row || key !== "SysvarC1ock11111111111111111111111111111111") return row;
  const data = Uint8Array.from(row.data); new DataView(data.buffer).setBigUint64(0, contextSlot - 1n, true);
  return { ...row, data };
};
const tokenAccount = (mint: Uint8Array, authority: Uint8Array) => {
  const data = Buffer.alloc(165); Buffer.from(mint).copy(data, 0); Buffer.from(authority).copy(data, 32);
  data.writeBigUInt64LE((1n << 64n) - 1n, 64); data[108] = 1;
  return data;
};
for (const base of [0, 10] as const) {
  const source = decodeSourceConfigHeader(account(base + 5).data);
  const feed = decodeLifecycleFeedConfigHeader(account(base + 3).data);
  const mintAccount = (decimals: number) => { const data = Buffer.alloc(82); data[44] = decimals; data[45] = 1; return data; };
  const entries = [
    [bytesAddress(source.baseVault), bytesAddress(source.tokenProgram), tokenAccount(source.baseMint, source.vaultAuthority)],
    [bytesAddress(source.quoteVault), bytesAddress(source.tokenProgram), tokenAccount(source.quoteMint, source.vaultAuthority)],
    [address("D4FPEruKEHrG5TenZ2mpDGEfu1iUvTiqBxvpU8HLBvC2"), bytesAddress(source.programId), (() => {
      const data = Buffer.alloc(236); data.set([218, 244, 33, 104, 203, 203, 43, 111]); return data;
    })()],
    [bytesAddress(source.baseMint), bytesAddress(source.tokenProgram), mintAccount(feed.baseDecimals)],
    [bytesAddress(source.quoteMint), bytesAddress(source.tokenProgram), mintAccount(feed.quoteDecimals)],
  ] as const;
  for (const [key, owner, data] of entries) pre.set(key, { address: key, owner, executable: false, data });
  const program = bytesAddress(source.programId);
  pre.set(program, { address: program, owner: address("11111111111111111111111111111111"), executable: true, data: new Uint8Array() });
}
const web3 = (value: ReturnType<typeof account>) => ({ owner: new PublicKey(value.owner), executable: value.executable,
  lamports: 1, rentEpoch: 0, data: Buffer.from(value.data) });
type RpcTrace = { method: string; commitment: unknown; minContextSlot?: number; addresses?: string[] };
let rpcTrace: RpcTrace[] | null = null;
let lastSourceApprovalIdentities: any;
let ordinaryDerivationSource: Address | null = null;
const connection = {
  getAccountInfo: async (key: PublicKey, commitment: unknown) => {
    rpcTrace?.push({ method: "getAccountInfo", commitment, addresses: [key.toBase58()] });
    const keyAddress = address(key.toBase58());
    const value = pre.get(keyAddress);
    if (!value) return null;
    if (keyAddress === ordinaryDerivationSource) {
      const data = Uint8Array.from(value.data); data[SOURCE_OFFSETS.adapterType] = 0;
      return web3({ ...value, data });
    }
    return web3(value);
  },
  getMultipleAccountsInfo: async (keys: PublicKey[], commitment: unknown) => {
    rpcTrace?.push({ method: "getMultipleAccountsInfo", commitment, addresses: keys.map((key) => key.toBase58()) });
    return keys.map((key) => pre.has(address(key.toBase58())) ? web3(pre.get(address(key.toBase58()))!) : null);
  },
  getAccountInfoAndContext: async (key: PublicKey, config: any) => {
    rpcTrace?.push({ method: "getAccountInfoAndContext", commitment: config.commitment, minContextSlot: config.minContextSlot,
      addresses: [key.toBase58()] });
    const row = preBankRow(address(key.toBase58()));
    return { context: { slot: Number(contextSlot - 1n) }, value: row ? web3(row) : null };
  },
  getMultipleAccountsInfoAndContext: async (keys: PublicKey[], config: any) => {
    if (config.minContextSlot === Number(contextSlot)) {
      return { context: { slot: Number(contextSlot) }, value: keys.map((key) => web3(account(postAddresses.indexOf(address(key.toBase58()))))) };
    }
    rpcTrace?.push({ method: "getMultipleAccountsInfoAndContext", commitment: config.commitment, minContextSlot: config.minContextSlot,
      addresses: keys.map((key) => key.toBase58()) });
    return { context: { slot: Number(contextSlot - 1n) },
      value: keys.map((key) => { const row = preBankRow(address(key.toBase58())); if (!row) return null;
        if (row.address !== ordinaryDerivationSource) return web3(row);
        const data = Uint8Array.from(row.data); data[SOURCE_OFFSETS.adapterType] = 0; return web3({ ...row, data }); }) };
  },
  getSlot: async (commitment: unknown) => {
    rpcTrace?.push({ method: "getSlot", commitment }); return Number(contextSlot - 1n);
  },
  getBlockTime: async () => Number(new DataView(account(9).data.buffer).getBigInt64(32, true)),
  getLatestBlockhash: async (commitment: unknown) => {
    rpcTrace?.push({ method: "getLatestBlockhash", commitment });
    return { blockhash, lastValidBlockHeight: 1_000_000_000 };
  },
  _rpcRequest: async (_method: string, args: any[]) => {
    rpcTrace?.push({ method: "simulateTransaction", commitment: args[1].commitment, minContextSlot: args[1].minContextSlot });
    return { result: { context: { slot: Number(contextSlot) }, value: {
      err: null, logs: [], unitsConsumed: 582_576, accounts: args[1].accounts.addresses.map((key: Address) =>
        rpcValue(account(postAddresses.indexOf(key)))) } } };
  },
} as any;

function mixedSentinelState(mutate?: (rows: typeof pre, twap: Uint8Array) => void, base: 0 | 10 = 10) {
  const rows = new Map(pre);
  const snapshotValue = account(base), snapshot = Uint8Array.from(snapshotValue.data);
  new DataView(snapshot.buffer, snapshot.byteOffset).setBigUint64(OFFSETS.snapshotRevision, 1n, true);
  rows.set(snapshotValue.address, { ...snapshotValue, data: snapshot });
  const source = decodeSourceConfigHeader(account(base + 5).data);
  const plan = decodeSourcingPlanHeader(account(base + 4).data);
  const activeTwap = decodeFeedTwapStateHeader(account(base + 1).data);
  const twap = new Uint8Array(account(base + 1).data.length), view = new DataView(twap.buffer);
  twap.set(Buffer.from("MIMIRTWP"), TWAP_OFFSETS.magic);
  view.setUint16(TWAP_OFFSETS.version, 0, true);
  view.setUint16(TWAP_OFFSETS.headerLen, twap.length, true);
  twap.set(source.feedId, TWAP_OFFSETS.feedId);
  view.setUint16(TWAP_OFFSETS.twapVersion, activeTwap.twapVersion, true);
  twap[TWAP_OFFSETS.status] = 2;
  twap.set(plan.planHash, TWAP_OFFSETS.selectedPlanHash);
  view.setBigUint64(TWAP_OFFSETS.sourceSetRevision, 1n, true);
  twap[TWAP_OFFSETS.bump] = findFeedTwapPda(source.feedId, activeTwap.twapVersion,
    new PublicKey(account(base + 1).owner))[1];
  const twapValue = account(base + 1);
  rows.set(twapValue.address, { ...twapValue, data: twap });
  mutate?.(rows, twap);
  return { base, rows, feedId: source.feedId };
}

function mixedSentinelConnection(state: ReturnType<typeof mixedSentinelState>, malformedPost = false) {
  const fromRows = (key: PublicKey) => state.rows.has(address(key.toBase58()))
    ? web3(state.rows.get(address(key.toBase58()))!) : null;
  const preBank = (key: PublicKey) => key.toBase58() === "SysvarC1ock11111111111111111111111111111111" && state.rows.has(address(key.toBase58()))
    ? web3(preBankRow(address(key.toBase58()), state.rows as never)!) : fromRows(key);
  return { ...connection,
    getAccountInfo: async (key: PublicKey, commitment: unknown) => {
      rpcTrace?.push({ method: "getAccountInfo", commitment }); return fromRows(key);
    },
    getMultipleAccountsInfo: async (keys: PublicKey[], commitment: unknown) => {
      rpcTrace?.push({ method: "getMultipleAccountsInfo", commitment }); return keys.map(fromRows);
    },
    getAccountInfoAndContext: async (key: PublicKey, config: any) => {
      rpcTrace?.push({ method: "getAccountInfoAndContext", commitment: config.commitment, minContextSlot: config.minContextSlot });
      return { context: { slot: Number(contextSlot - 1n) }, value: preBank(key) };
    },
    getMultipleAccountsInfoAndContext: async (keys: PublicKey[], config: any) => {
      if (config.minContextSlot === Number(contextSlot)) {
        return { context: { slot: Number(contextSlot) }, value: keys.map((key) => web3(account(postAddresses.indexOf(address(key.toBase58()))))) };
      }
      rpcTrace?.push({ method: "getMultipleAccountsInfoAndContext", commitment: config.commitment, minContextSlot: config.minContextSlot });
      return { context: { slot: Number(contextSlot - 1n) }, value: keys.map(preBank) };
    },
    _rpcRequest: async (_method: string, args: any[]) => {
      rpcTrace?.push({ method: "simulateTransaction", commitment: args[1].commitment, minContextSlot: args[1].minContextSlot });
      return { result: { context: { slot: Number(contextSlot) }, value: { err: null, logs: [], unitsConsumed: 291_288,
        accounts: args[1].accounts.addresses.map((key: Address) => {
          const value = account(postAddresses.indexOf(key)), data = Uint8Array.from(value.data);
          if (key === account(state.base).address) writeU64(data, OFFSETS.snapshotRevision, 2n);
          if (key === account(state.base + 1).address) writeU64(data, TWAP_OFFSETS.revision, malformedPost ? 2n : 1n);
          return rpcValue({ ...value, data });
        }) } } };
    },
  } as any;
}

const capturedPublicRingRead = async (base: 0 | 10, options: {
  rows?: typeof pre; clockSlot?: bigint; maxObservationAgeSlots?: number;
} = {}) => {
  const rows = options.rows ?? pre;
  const source = decodeSourceConfigHeader(account(base + 5).data);
  const sourcingPlan = decodeSourcingPlanHeader(account(base + 4).data);
  const twap = decodeFeedTwapStateHeader(account(base + 1).data);
  return buildMimirLiveRefreshPlan({
    connection: { ...connection,
      getMultipleAccountsInfo: async (keys: PublicKey[]) =>
        keys.map((key) => rows.has(address(key.toBase58())) ? web3(rows.get(address(key.toBase58()))!) : null) },
    profile: resolveMimirProgramProfile({ cluster: "localnet", programId: new PublicKey(account(base + 5).owner) }),
    payer: new PublicKey(payer),
    feedId: source.feedId,
    registryVersion: 0,
    sourcingPlanId: sourcingPlan.planId,
    sourcingPlanVersion: sourcingPlan.planVersion,
    twapVersion: twap.twapVersion,
    sourceRingVersion: 1,
    mode: "rings-and-snapshot",
    clock: { slot: options.clockSlot ?? contextSlot,
      unixTs: new DataView(account(9).data.buffer).getBigInt64(32, true) },
    policy: {
      maxObservationAgeSlots: options.maxObservationAgeSlots ?? 150,
      maxSnapshotAgeSlots: 16,
      minSourceCount: sourcingPlan.minSources,
      priceExponent: sourcingPlan.priceExponent,
      nativeWindowSecs: 120n,
      maxNativeLastUpdateAgeSecs: 300n,
    },
  });
};
for (const base of [0, 10] as const) {
  const completedEndSlot = new DataView(account(base + 2).data.buffer, account(base + 2).data.byteOffset)
    .getBigUint64(RING_OFFSETS.completedEndSlot, true);
  const ringRead = await capturedPublicRingRead(base);
  assert.deepEqual(ringRead.instructions.map((instruction) => instruction.data[0]), [60]);
  assert.equal(ringRead.proof.sourceActivitySlot, completedEndSlot);
  assert.ok(ringRead.proof.sourceActivitySlot <= completedEndSlot);
  assert.equal(ringRead.instructions[0]!.keys.find((meta) =>
    meta.pubkey.equals(ringRead.accounts.sourceAccounts[0]!.sourceRingPda))!.isWritable, false);
  await capturedPublicRingRead(base, { clockSlot: completedEndSlot + 150n, maxObservationAgeSlots: 150 });
  await assert.rejects(capturedPublicRingRead(base,
    { clockSlot: completedEndSlot + 151n, maxObservationAgeSlots: 150 }), /StaleSourceActivity/);
  await assert.rejects(capturedPublicRingRead(base,
    { clockSlot: completedEndSlot - 1n, maxObservationAgeSlots: 150 }), /FuturePriorState|InvalidSourceRing/);
}
const invalidPublicRingRead = async (mutate: (rows: typeof pre, ring: Uint8Array) => void) => {
  const rows = new Map(pre), value = account(2), ring = Uint8Array.from(value.data);
  rows.set(value.address, { ...value, data: ring }); mutate(rows, ring);
  await assert.rejects(capturedPublicRingRead(0, { rows }), /SourceRing|InvalidSourceRing|InvalidPlan/);
};
await invalidPublicRingRead((rows) => { rows.set(account(2).address, { ...rows.get(account(2).address)!, owner: payer }); });
await invalidPublicRingRead((_rows, ring) => { ring[RING_OFFSETS.selectedPlanHash] ^= 1; });
await invalidPublicRingRead((_rows, ring) => { ring[RING_OFFSETS.windowFlags] = 1; });
await invalidPublicRingRead((_rows, ring) => { ring[RING_OFFSETS.windowFlags] = 0; ring.fill(0, RING_OFFSETS.completedEndSlot); });
{
  const rows = new Map(pre), value = account(0), snapshot = Uint8Array.from(value.data);
  const lower = new DataView(snapshot.buffer, snapshot.byteOffset).getBigUint64(OFFSETS.priceLowerX64, true) |
    (new DataView(snapshot.buffer, snapshot.byteOffset).getBigUint64(OFFSETS.priceLowerX64 + 8, true) << 64n);
  writeU128(snapshot, OFFSETS.priceLowerX64, lower + 1n); rows.set(value.address, { ...value, data: snapshot });
  await assert.rejects(capturedPublicRingRead(0, { rows }), /InvalidTwapState/);
}

rpcTrace = [];
const envelope = await buildMimirExistingFeedLiveRefreshEnvelope({ connection,
  profile: resolveMimirProgramProfile({ cluster: "localnet", programId: new PublicKey(account(5).owner) }),
  payer: new PublicKey(payer), feeds: [0, 10].map((base) => ({ feedId: decodeSourceConfigHeader(account(base + 5).data).feedId })) });
const defaultTrace = rpcTrace;
assert.deepEqual(envelope.plans.flatMap((plan) => plan.instructions.map((instruction) => instruction.data[0])), [77, 60, 77, 60]);
assert.deepEqual(envelope.plans.map((plan) => plan.proof.sourceActivitySlot), [contextSlot, contextSlot]);
assert.deepEqual(envelope.plans.map((plan) => plan.proof.actualPostRevisions), [
  { twapRevision: envelope.plans[0]!.expected.expectedPrevTwapRevision,
    snapshotRevision: envelope.plans[0]!.expected.expectedPrevSnapshotRevision },
  { twapRevision: envelope.plans[1]!.expected.expectedNewTwapRevision,
    snapshotRevision: envelope.plans[1]!.expected.expectedNewSnapshotRevision },
]);
assert.ok(defaultTrace.length > 0);
assert.ok(defaultTrace.every((entry) => entry.commitment === "confirmed"));
assert.deepEqual([...new Set(defaultTrace.filter((entry) => ["getLatestBlockhash", "simulateTransaction"].includes(entry.method))
  .map((entry) => `${entry.method}:${entry.commitment}`))].sort(), ["getLatestBlockhash:confirmed", "simulateTransaction:confirmed"]);
assert.equal(defaultTrace.filter((entry) => entry.method === "simulateTransaction").length, 1);
for (const base of [0, 10] as const) {
  const pool = bytesAddress(decodeSourceConfigHeader(account(base + 5).data).poolOrMarket);
  assert.equal(defaultTrace.filter((entry) => entry.method === "getAccountInfo" && entry.addresses?.includes(pool)).length, 1);
  assert.equal(defaultTrace.filter((entry) => entry.method === "getMultipleAccountsInfoAndContext" && entry.addresses?.includes(pool)).length, 4);
}
const decodedClock = new DataView(envelope.clock.data.buffer, envelope.clock.data.byteOffset, envelope.clock.data.byteLength);
assert.ok(envelope.plans.every((plan) => plan.liveBeforeBuild.clockSlot === decodedClock.getBigUint64(0, true) &&
  plan.liveBeforeBuild.clockUnixTs === decodedClock.getBigInt64(32, true)));

rpcTrace = [];
const confirmedEnvelope = await buildMimirExistingFeedLiveRefreshEnvelope({ connection, commitment: "confirmed",
  profile: resolveMimirProgramProfile({ cluster: "localnet", programId: new PublicKey(account(5).owner) }),
  payer: new PublicKey(payer), feeds: [0, 10].map((base) => ({ feedId: decodeSourceConfigHeader(account(base + 5).data).feedId })) });
const confirmedTrace = rpcTrace;
assert.ok(confirmedTrace.length > 0);
assert.ok(confirmedTrace.every((entry) => entry.commitment === "confirmed"));
assert.equal(confirmedTrace.filter((entry) => entry.method === "simulateTransaction").length, 1);
const confirmedMinimums = confirmedTrace.filter((entry) => entry.minContextSlot !== undefined);
assert.ok(confirmedMinimums.every((entry) => entry.minContextSlot! >= Number(contextSlot - 1n)));
assert.deepEqual(confirmedEnvelope, envelope);

for (const base of [0, 10] as const) {
  rpcTrace = [];
  const mixedState = mixedSentinelState(undefined, base);
  const mixedPlan = (await buildMimirExistingFeedLiveRefreshEnvelope({ connection: mixedSentinelConnection(mixedState),
    commitment: "confirmed", profile: resolveMimirProgramProfile({ cluster: "localnet",
      programId: new PublicKey(account(mixedState.base + 5).owner) }), payer: new PublicKey(payer),
    feeds: [{ feedId: mixedState.feedId }] })).plans[0]!;
  assert.deepEqual(mixedPlan.instructions.map((instruction) => instruction.data[0]), [77, 60]);
  assert.deepEqual(mixedPlan.expected, { expectedPrevTwapRevision: 0n, expectedNewTwapRevision: 1n,
    expectedPrevSnapshotRevision: 1n, expectedNewSnapshotRevision: 2n });
  assert.equal(mixedPlan.liveBeforeBuild.twap.revision, 0n);
  assert.equal(mixedPlan.liveBeforeBuild.snapshot.snapshotRevision, 1n);
  assert.equal(mixedPlan.liveAfterSimulation?.twap.revision, 1n);
  assert.equal(mixedPlan.liveAfterSimulation?.snapshot.snapshotRevision, 2n);
  assert.equal(mixedPlan.liveAfterSimulation?.sourceRings[0]?.status, 0);
  assert.deepEqual(mixedPlan.proof.actualPostRevisions, { twapRevision: 1n, snapshotRevision: 2n });
  assert.equal(mixedPlan.instructions.flatMap((instruction) => instruction.keys).filter((meta) => meta.isSigner).length, 1);
  assert.equal(mixedPlan.instructions[1]!.keys[4]!.pubkey.equals(mixedPlan.accounts.feedTwapPda), true);
  assert.equal(mixedPlan.instructions[1]!.keys[6]!.pubkey.equals(mixedPlan.accounts.sourceAccounts[0]!.sourceRingPda), true);
  const sealedMixed = captureAuthenticatedMimirLiveRefreshPlan(mixedPlan);
  assert.notEqual(sealedMixed.liveBeforeBuild, mixedPlan.liveBeforeBuild);
  assert.notEqual(sealedMixed.liveAfterSimulation, mixedPlan.liveAfterSimulation);
  const sealedPostFeedId = Buffer.from(sealedMixed.liveAfterSimulation!.twap.feedId);
  mixedPlan.liveAfterSimulation!.twap.feedId[0] ^= 1;
  assert.deepEqual(Buffer.from(captureAuthenticatedMimirLiveRefreshPlan(mixedPlan).liveAfterSimulation!.twap.feedId), sealedPostFeedId);
  await assert.rejects(async () => captureAuthenticatedMimirLiveRefreshPlan({ ...mixedPlan,
    liveAfterSimulation: mixedPlan.liveBeforeBuild as any }), /UnauthenticatedMimirLiveRefreshPlan/);
  assert.equal(rpcTrace.filter((entry) => entry.method === "simulateTransaction").length, 1);
  assert.ok(rpcTrace.every((entry) => entry.commitment === "confirmed"));
}

const malformedSentinels: Array<(rows: typeof pre, twap: Uint8Array) => void> = [
  (_rows, twap) => { twap[TWAP_OFFSETS.sourceTable] = 1; },
  (_rows, twap) => { twap[TWAP_OFFSETS.status] = 0; },
  (_rows, twap) => { twap[TWAP_OFFSETS.feedId] ^= 1; },
  (_rows, twap) => { new DataView(twap.buffer).setUint16(TWAP_OFFSETS.twapVersion, 1, true); },
  (_rows, twap) => { twap[TWAP_OFFSETS.selectedPlanHash] ^= 1; },
  (_rows, twap) => { new DataView(twap.buffer).setBigUint64(TWAP_OFFSETS.sourceSetRevision, 2n, true); },
  (_rows, twap) => { twap[TWAP_OFFSETS.bump] ^= 1; },
  (rows) => { const value = rows.get(account(11).address)!; rows.set(value.address, { ...value, owner: payer }); },
  (rows) => { const value = rows.get(account(11).address)!; rows.set(value.address, { ...value, executable: true }); },
  (rows) => { const value = rows.get(account(14).address)!, data = Uint8Array.from(value.data);
    data[PLAN_OFFSETS.twapState] ^= 1; rows.set(value.address, { ...value, data }); },
];
for (const mutate of malformedSentinels) {
  rpcTrace = [];
  const state = mixedSentinelState(mutate), malformedConnection = mixedSentinelConnection(state);
  await assert.rejects(buildMimirExistingFeedLiveRefreshEnvelope({ connection: malformedConnection, commitment: "confirmed",
    profile: resolveMimirProgramProfile({ cluster: "localnet", programId: new PublicKey(account(state.base + 5).owner) }),
    payer: new PublicKey(payer), feeds: [{ feedId: state.feedId }] }));
  assert.equal(rpcTrace.filter((entry) => entry.method === "simulateTransaction").length, 0);
  assert.equal("sendTransaction" in malformedConnection, false);
}
rpcTrace = [];
const predecessorState = mixedSentinelState();
await assert.rejects(buildMimirExistingFeedLiveRefreshEnvelope({ connection: mixedSentinelConnection(predecessorState, true),
  commitment: "confirmed", profile: resolveMimirProgramProfile({ cluster: "localnet",
    programId: new PublicKey(account(predecessorState.base + 5).owner) }), payer: new PublicKey(payer),
  feeds: [{ feedId: predecessorState.feedId }] }), /InvalidMimirMonoPoolRefreshReadBundle/);
assert.equal(rpcTrace.filter((entry) => entry.method === "simulateTransaction").length, 1);

rpcTrace = [];
ordinaryDerivationSource = account(15).address;
const mixedEnvelope = await buildMimirExistingFeedLiveRefreshEnvelope({ connection, commitment: "confirmed",
  profile: resolveMimirProgramProfile({ cluster: "localnet", programId: new PublicKey(account(5).owner) }),
  payer: new PublicKey(payer), feeds: [0, 10].map((base) => ({ feedId: decodeSourceConfigHeader(account(base + 5).data).feedId })) });
ordinaryDerivationSource = null;
assert.deepEqual(mixedEnvelope.plans.map((plan) => plan.instructions.map((instruction) => instruction.data[0])), [[77, 60], [60]]);
assert.equal(mixedEnvelope.plans[1]!.liveBeforeBuild.clockSlot,
  new DataView(mixedEnvelope.clock.data.buffer, mixedEnvelope.clock.data.byteOffset).getBigUint64(0, true));
assert.ok(rpcTrace.every((entry) => entry.commitment === "confirmed"));
assert.ok(rpcTrace.some((entry) => entry.method === "getMultipleAccountsInfo"));
assert.equal(rpcTrace.filter((entry) => entry.method === "simulateTransaction").length, 1);
await assert.rejects(buildMimirExistingFeedLiveRefreshEnvelope({ connection, commitment: "processed" as any,
  profile: resolveMimirProgramProfile({ cluster: "localnet", programId: new PublicKey(account(5).owner) }),
  payer: new PublicKey(payer), feeds: [{ feedId: decodeSourceConfigHeader(account(5).data).feedId }] }),
  /MimirCommitmentUnsupported/);


// Complete public-envelope fixtures use real discovery, compilation and post-state verification.
let lastF1: any = null;
async function correctedMultiEnvelope(options: { kind5NotReady?: boolean; cpmmWarming?: boolean; cpmmReadySpan?: bigint; economicEmptyBin?: boolean; pausedProbe?: "degraded" | "fresh"; requireFrontierRecordEligible?: boolean; noop?: boolean; changed?: boolean; quorum?: number;
  mixed?: boolean; bounded?: boolean; unmatchedRoot?: boolean; reserveV3?: 1 | 4; v3Negative?: "db" | "dbDecrease" | "version" | "mode" | "layout" | "compounding" | "anchorGeneration"; clmmClock?: { prepared: bigint; executed: bigint; token2022?: boolean; expiry?: bigint; wrongBinding?: "mint" | "base" | "multiplier" }; historicalTwap?: boolean; mixedPredecessor?: boolean; boundedNegative?: "context" | "generation" | "module" | "clock" | "price" | "cap" | "cas" | "stale61" | "span119" | "warming";
  simulationErr?: boolean; ordinaryCpmmSplit?: boolean; freshCpmm?: "module" | "absent"; scalarFresh?: boolean; onSimulate?: (wire: string) => void; corruptOwner?: boolean; corruptRoot?: boolean; dlmm?: { routeable: boolean; v1: boolean; v0Domain?: boolean }; staleSource?: boolean; idleDlmm?: boolean; changedSnapshot?: boolean; missingPool?: boolean; expired?: boolean; execution?: boolean; nativeWrite?: boolean; nativeWriteAll?: boolean; nativeOwner?: boolean; nativeVault?: 0 | 32; cpmmUpgradeAuthority?: boolean; dlmmUpgradeAuthority?: "before" | "all"; execution54?: boolean; codecRefusal?: boolean } = {}) {
  const contextSlot = options.reserveV3 ? 446192692n : BigInt(capture.contextSlot);
  const dammIndex = options.reserveV3 === 1 ? 0 : 2;
  const temporalIndices = options.reserveV3 === 1 ? [0] : [2, 3];
  let v3ContextPreimage: Buffer | undefined;
  const parts: any[] = [];
  // Token2022 uses a separately configured all-CLMM cohort: existing DLMM V1 mixed-set policy is preserved.
  // All three configured source roots/refreshes remain; one correlation group gives E=[0] at10000bps.
  dlmmThreeBinFixture = !!options.dlmm?.routeable; dlmmUnitScaledMint = !!options.dlmm?.v1;
  // DLMM V1 is admitted only as an independently bound all-DLMM-V1 source set.
  for (const [index, family] of (options.clmmClock?.token2022 ? ["raydium-clmm", "raydium-clmm", "raydium-clmm"] : options.dlmm?.v1
    ? ["meteora-dlmm", "meteora-dlmm", "meteora-dlmm"] : ["raydium-clmm", "meteora-dlmm", "raydium-clmm"]).entries()) {
    await syntheticDlmmPlan(false, false, family as any, false, options.clmmClock?.token2022 || options.dlmm?.v1 ? "base" : null,
      false, false, false, options.clmmClock?.token2022 ? 2 : 1,
      index === 2 && !options.clmmClock?.token2022 && !(options.bounded && options.dlmm?.v1) ? 2_400n : 0n, 81 + index, part => parts.push(part));
  }
  if (options.bounded && !options.clmmClock?.token2022 && !options.dlmm?.v1) {
    const template = parts[0], dlmmPart = parts[1]; parts.length = 0;
    if (options.clmmClock) {
      template.clockData = Uint8Array.from(template.clockData);
      new DataView(template.clockData.buffer).setBigInt64(32, options.clmmClock.executed, true);
    }
    const feed = decodeLifecycleFeedConfigHeader(template.feedData);
    for (const [index, family] of (options.reserveV3 === 1 ? ["meteora-damm-v2"] : ["orca-whirlpool", "orca-whirlpool", "meteora-damm-v2", "raydium-cpmm"]).entries()) {
      if (options.clmmClock && index === 0) {
        parts.push({ ...template, rows: new Map(template.rows) }); continue;
      }
      if (options.dlmm && (index === 1 || options.dlmm.v1)) { parts.push({ ...dlmmPart, rows: new Map(dlmmPart.rows) }); continue; }
      const fixture = await makeBetaCaptureFixture(family as any, { seed: 181 + index, baseMint: bytesAddress(feed.baseMint),
        quoteMint: bytesAddress(feed.quoteMint), baseDecimals: feed.baseDecimals, quoteDecimals: feed.quoteDecimals });
      const poolRow = fixture.fixtureAccounts.find(row => row.fixtureRole === "pool")!;
      const context = { observedSlot: contextSlot - 1n, observedUnixTimestamp: new DataView(template.clockData.buffer).getBigInt64(32, true) };
      const readPlan = deriveMimirBetaCaptureReadPlan({ descriptor: fixture.input.descriptor, primary: poolRow, pair: fixture.input.pair, context });
      const candidate = await decodeMimirBetaCaptureCandidate({ ...fixture.input, context, expectedPlan: readPlan,
        accounts: fixture.fixtureAccounts });
      const pool = { ...candidate, eligibility: "eligible", direction: "quote-per-base", readPlan, observedSlot: contextSlot - 1n,
        validThroughSlot: contextSlot + 10n, evidenceHash: "3".repeat(64), creation: fixture.creation };
      const rows = new Map(template.rows);
      for (const row of fixture.fixtureAccounts) rows.set(row.address, { ...row, data: Uint8Array.from(row.data) });
      parts.push({ ...template, rows, pool });
    }
  }
  if (options.reserveV3) for (const part of parts) {
    part.clockData = Uint8Array.from(part.clockData); writeU64(part.clockData, 0, contextSlot);
  }
  const first = parts[0], programId = account(5).owner, feedId = first.feedId;
  const pools = parts.map(part => part.pool);
  if (options.clmmClock?.token2022) for (const part of parts) {
    part.clockData = Uint8Array.from(part.clockData);
    new DataView(part.clockData.buffer).setBigInt64(32, options.clmmClock.executed, true);
  }
  if (options.clmmClock) for (const part of options.clmmClock.token2022 ? parts : parts.slice(0, 1)) {
    const poolRow = part.rows.get(part.pool.pool)!, poolData = Uint8Array.from(poolRow.data);
    new DataView(poolData.buffer).setInt32(269, 0, true);
    part.rows.set(poolRow.address, { ...poolRow, data: poolData });
    const oracle = bytesAddress(poolData.subarray(201, 233));
    const row = part.rows.get(oracle)!, data = Uint8Array.from(row.data);
    const view = new DataView(data.buffer);
    data.fill(0, 51); view.setUint16(17, 1, true); view.setUint32(51, 925, true); view.setUint32(95, 1135, true);
    part.rows.set(oracle, { ...row, data });
    if (options.clmmClock.token2022) {
      const mint = part.rows.get(part.pool.baseMint)!, mintData = Uint8Array.from(mint.data), v = new DataView(mintData.buffer);
      const bits = (n: number) => { const b = new DataView(new ArrayBuffer(8)); b.setFloat64(0, n, true); return b.getBigUint64(0, true); };
      v.setBigUint64(202, bits(2), true); v.setBigInt64(210, options.clmmClock.expiry ?? 1253n, true);
      v.setBigUint64(218, bits(3), true); part.rows.set(mint.address, { ...mint, data: mintData });
    }
  }
  const rows = new Map<Address, ReturnType<typeof account>>();
  for (const part of parts) for (const [key, row] of part.rows) rows.set(key, { ...row, data: Uint8Array.from(row.data) });
  if (options.clmmClock) for (const part of options.clmmClock.token2022 ? parts : parts.slice(0, 1)) {
    const poolRow = part.rows.get(part.pool.pool)!;
    rows.set(poolRow.address, poolRow);
    const oracle = bytesAddress(poolRow.data.subarray(201, 233)); rows.set(oracle, part.rows.get(oracle)!);
    if (options.clmmClock.token2022) rows.set(part.pool.baseMint, part.rows.get(part.pool.baseMint)!);
  }
  if (options.bounded && !options.clmmClock?.token2022 && !options.dlmm?.v1) {
    const pool = pools[dammIndex]!, row = rows.get(pool.pool)!, data = Uint8Array.from(row.data);
    // The old kind4 control is truly OnlyB; V3 uses authenticated BothToken/layoutV1.
    data[484] = options.reserveV3 ? 0 : 1;
    if (options.reserveV3) {
      data[696] = 1; const v = new DataView(data.buffer); v.setUint16(54, 0, true);
      const u128 = (offset: number) => v.getBigUint64(offset, true) | v.getBigUint64(offset + 8, true) << 64n;
      const principal = u128(360) * (u128(456) - u128(424));
      v.setBigUint64(688, (principal + (1n << 128n) - 1n) / (1n << 128n) + 1n, true);
      writeU128(data, 552, 1n);
    }
    if (options.v3Negative === "mode") data[484] = 2;
    if (options.v3Negative === "layout") data[696] = 0;
    if (options.v3Negative === "compounding") new DataView(data.buffer).setUint16(54, 1, true);
    rows.set(row.address, { ...row, data });
  }
  for (const pool of pools) rows.set(pool.programId,{address:pool.programId,owner:address("BPFLoaderUpgradeab1e11111111111111111111111"),executable:true,data:new Uint8Array(36)});
  const physicalAccounts = [...rows.values()].map(row => ({ address: row.address, owner: row.owner, executable: row.executable }));
  const artifacts = await buildMimirBetaClassicSourceArtifacts({ programId, feedId, baseMint: pools[0].baseMint,
    quoteMint: pools[0].quoteMint, pools: pools.map(pool => options.dlmm?.routeable && pool.creation.adapterType === 3
      ? { ...pool, creation: { ...pool.creation, bindingVariant: "routeable" } } : pool), physicalAccounts });
  const feedData = Uint8Array.from(first.feedData), planData = Uint8Array.from(first.planData);
  const quorum = options.reserveV3 === 1 ? 1 : options.clmmClock?.token2022 ? 3 : options.bounded ? options.dlmm?.v1 ? 3 : 4 : options.quorum ?? 2;
  new DataView(planData.buffer).setUint16(PLAN_OFFSETS.maxDispersionBps,10,true);
  feedData[CONFIG_OFFSETS.minSourceCount] = quorum; planData[PLAN_OFFSETS.minSources] = quorum;
  const diversity = options.dlmm?.v1 ? 1 : 2;
  feedData[CONFIG_OFFSETS.minVenueCount] = diversity; planData[PLAN_OFFSETS.minVenues] = diversity;
  feedData[CONFIG_OFFSETS.minCorrelationGroupCount] = diversity; planData[PLAN_OFFSETS.minCorrelationGroups] = diversity;
  if (options.bounded) { new DataView(planData.buffer).setUint16(PLAN_OFFSETS.maxDispersionBps, 10000, true);
    feedData[CONFIG_OFFSETS.minVenueCount] = options.reserveV3 === 1 || options.clmmClock?.token2022 || options.dlmm?.v1 ? 1 : 3; planData[PLAN_OFFSETS.minVenues] = feedData[CONFIG_OFFSETS.minVenueCount];
    feedData[CONFIG_OFFSETS.minCorrelationGroupCount] = options.reserveV3 === 1 || options.clmmClock?.token2022 || options.dlmm?.v1 ? 1 : 3; planData[PLAN_OFFSETS.minCorrelationGroups] = feedData[CONFIG_OFFSETS.minCorrelationGroupCount]; }
  feedData.set(artifacts.sourceSetRoot, CONFIG_OFFSETS.sourceSetHash);
  planData.set(artifacts.sourceSetRoot, PLAN_OFFSETS.sourceSetHash); planData.set(artifacts.staticAccountsRoot, PLAN_OFFSETS.accountsHash);
  writeU64(planData, PLAN_OFFSETS.adapterMask, artifacts.adapterMask);
  if (options.unmatchedRoot) planData[PLAN_OFFSETS.accountsHash] ^= 1;
  const planHash = computeLifecycleSourcingPlanHash({ ...decodeSourcingPlanHeader(planData), hashSchemeVersion: 1, ringVersion: 1, accountsBindingVersion: 1 });
  planData.set(planHash, PLAN_OFFSETS.planHash);
  if (options.idleDlmm) {
    const [oracle] = await deriveMimirBetaPda({ programId: pools[1].programId, seed: "oracle", values: [addressBytes(pools[1].pool)] });
    const row = rows.get(oracle)!, data = Buffer.from(row.data);
    const shift = data.readBigUInt64LE(120) - new DataView(first.clockData.buffer).getBigInt64(32, true) + 61n;
    for (const offset of [48, 56, 80, 88, 112, 120]) data.writeBigUInt64LE(data.readBigUInt64LE(offset) - shift, offset);
    rows.set(oracle, { ...row, data });
  }
  const put = (key: Address, data: Uint8Array) => rows.set(key, { address: key, owner: programId, executable: false, data: Uint8Array.from(data) });
  put(first.pdas.feed[0], feedData); put(first.pdas.sourcingPlan[0], planData);
  const dlmmFingerprint = async (pool: any, sourceConfig: Address) => {
    const oracle = (await deriveMimirBetaPda({ programId: pool.programId, seed: "oracle", values: [addressBytes(pool.pool)] }))[0];
    const now = new DataView(first.clockData.buffer).getBigInt64(32, true);
    const scalar = (v: bigint, size = 8) => { const out = Buffer.alloc(size); out.writeBigUInt64LE(v); return out; };
    const base = createHash("sha256").update("MIMIR_METEORA_DLMM_NATIVE_RING_V1").update(addressBytes(oracle))
      .update(addressBytes(sourceConfig)).update(addressBytes(pool.pool)).update(planHash)
      .update(scalar(now - 240n)).update(scalar(now)).update(Buffer.alloc(32)).digest();
    return !options.dlmm?.v1 || options.dlmm.v0Domain ? base : createHash("sha256").update("MIMIR_METEORA_DLMM_NATIVE_TOKEN2022_ECONOMIC_V1")
      .update(base).update(addressBytes(pool.baseMint)).update(Buffer.from([1])).update(Buffer.concat([scalar(0n), scalar(1n)])).digest();
  };
  const rings: ReturnType<typeof decodeMimirBrowserSourceRingV1>[] = [];
  for (const [index, part] of parts.entries()) {
    const artifact = artifacts.artifacts[index]!, data = Uint8Array.from(part.sourceData), source = artifact.source;
    data[SOURCE_OFFSETS.sourceIndex] = index;
    const [, bump] = await deriveMimirBetaPda({ programId, seed: "source_config", values: [addressBytes(feedId), Uint8Array.of(index)] });
    data[SOURCE_OFFSETS.bump] = bump;
    if (options.bounded) {
      data[SOURCE_OFFSETS.adapterType] = source.adapterType; data[SOURCE_OFFSETS.direction] = source.direction;
      new DataView(data.buffer).setUint16(SOURCE_OFFSETS.adapterVersion, source.adapterVersion, true);
      for (const field of ["venueGroup", "operatorGroup", "liquidityOwnerGroup", "routeCorrelationGroup", "quoteAssetGroup",
        "bridgeOrWrapperGroup", "oracleSourceClass", "upgradeAuthorityGroup", "maxSourceWeightBps"] as const)
        new DataView(data.buffer).setUint16(SOURCE_OFFSETS[field], source[field], true);
      for (const field of ["programId", "poolOrMarket", "baseVault", "quoteVault", "baseMint", "quoteMint", "tokenProgram", "vaultAuthority"] as const)
        data.set(addressBytes(field === "baseMint" ? pools[index]!.baseMint : field === "quoteMint" ? pools[index]!.quoteMint : source[field] as Address), SOURCE_OFFSETS[field]);
      writeU128(data, SOURCE_OFFSETS.minLiquidityNative, source.minLiquidityNative);
      writeU128(data, SOURCE_OFFSETS.minDepthTo50BpsNative, source.minDepthTo50BpsNative);
    }
    for (const [offset, value] of [[SOURCE_OFFSETS.venueGroup, source.venueGroup], [SOURCE_OFFSETS.routeCorrelationGroup, source.routeCorrelationGroup],
      [SOURCE_OFFSETS.maxSourceWeightBps, source.maxSourceWeightBps]] as const) new DataView(data.buffer).setUint16(offset, value, true);
    put(artifact.sourceConfig, data);
    const ringData = Uint8Array.from(part.post.get(artifacts.artifacts[0]!.sourceRing)?.data ?? part.post.get(part.pdas.sourceRing?.[0])?.data ??
      [...part.post.values()].find((row: any) => Buffer.from(row.data.subarray(0,8)).toString() === "MIMIRSRG").data);
    ringData[RING_OFFSETS.sourceIndex] = index;
    ringData.set(addressBytes(artifact.sourceConfig), RING_OFFSETS.sourceConfig); ringData.set(planHash, RING_OFFSETS.selectedPlanHash);
    const [, ringBump] = await deriveMimirBetaPda({ programId, seed: "source_ring", values: [addressBytes(feedId), Uint8Array.of(index), Uint8Array.of(1,0)] });
    ringData[RING_OFFSETS.bump] = ringBump;
    new DataView(ringData.buffer).setUint16(RING_OFFSETS.sourceWeightBps, source.maxSourceWeightBps, true);
    new DataView(ringData.buffer).setUint16(RING_OFFSETS.routeCorrelationGroup, source.routeCorrelationGroup, true);
    if (options.bounded) {
      ringData[RING_OFFSETS.adapterType] = source.adapterType; ringData[RING_OFFSETS.windowFlags] = 1;
      ringData.set(addressBytes(source.poolOrMarket), RING_OFFSETS.poolOrMarket);
      for (const offset of [RING_OFFSETS.newestSlot, RING_OFFSETS.oldestSlot, RING_OFFSETS.completedEndSlot]) writeU64(ringData, offset, contextSlot - 1n);
      for (const offset of [RING_OFFSETS.lastActivitySlot, RING_OFFSETS.completedActivitySlot]) writeU64(ringData, offset, 0n);
      for (const offset of [RING_OFFSETS.lastPriceX64, RING_OFFSETS.completedPriceX64]) writeU128(ringData, offset, first.priceX64);
      new DataView(ringData.buffer).setUint16(RING_OFFSETS.completedMaxConfidenceBps, 0, true);
      const loss = [1n, 9n, 2n, 3n][index]!;
      for (const offset of [RING_OFFSETS.lastEconLossFloorNative, RING_OFFSETS.completedMinEconLossFloorNative]) writeU128(ringData, offset, loss);
      for (const offset of [RING_OFFSETS.lastCapitalRequiredFloorNative, RING_OFFSETS.completedMinCapitalRequiredFloorNative]) writeU128(ringData, offset, loss * 2n);
      if (options.clmmClock && (index === 0 || options.clmmClock.token2022)) {
        ringData[RING_OFFSETS.windowFlags] = 3;
        const poolData = rows.get(part.pool.pool)!.data, oracle = bytesAddress(poolData.subarray(201, 233));
        const sample = extractRaydiumClmmNativeTwapObservationSample({ observationState: rows.get(oracle)!.data,
          expectedPoolState: addressBytes(part.pool.pool), currentTick: 0, nowTimestamp: options.clmmClock.executed });
        const config = decodeSourceConfigHeader(data);
        const binding = options.clmmClock.token2022 ? { mintAddress: config.baseMint, selectedBase: true, selectedMultiplierQ64: 2n << 64n } : undefined;
        ringData.set(computeRaydiumClmmNativeTwapObservationFingerprint({ observationState: addressBytes(oracle),
          sourceConfig: addressBytes(artifact.sourceConfig), pool: config.poolOrMarket, selectedPlanHash: planHash,
          sourceConfigRevision: config.sourceConfigRevision, sourceSetRevision: config.sourceSetRevision,
          adapterVersion: config.adapterVersion, sample, ...(binding ? { token2022Binding: binding } : {}) }), RING_OFFSETS.lastObservationHash);
      }
      if (options.dlmm && (index === 1 || options.dlmm.v1) && !options.idleDlmm) {
        ringData[RING_OFFSETS.windowFlags] = 3;
        ringData.set(await dlmmFingerprint(part.pool, artifact.sourceConfig), RING_OFFSETS.lastObservationHash);
      }
      put(artifact.sourceRing, ringData); rings.push(decodeMimirBrowserSourceRingV1(ringData)); continue;
    }
    const dlmm = part.pool.creation.adapterType === 3;
    const oracle = dlmm ? (await deriveMimirBetaPda({programId:part.pool.programId,seed:"oracle",values:[addressBytes(part.pool.pool)]}))[0] : bytesAddress(part.rows.get(part.pool.pool).data.subarray(201,233));
    const oracleRow = part.post.get(oracle);
    let fingerprint: Uint8Array;
    if (!dlmm) {
      const now = new DataView(first.clockData.buffer).getBigInt64(32,true);
      const sample = extractRaydiumClmmNativeTwapObservationSample({ observationState: oracleRow.data,
        expectedPoolState: addressBytes(part.pool.pool), currentTick: new DataView(part.rows.get(part.pool.pool).data.buffer).getInt32(269,true), nowTimestamp: now });
      const decoded = decodeSourceConfigHeader(data);
      fingerprint = computeRaydiumClmmNativeTwapObservationFingerprint({ observationState: addressBytes(oracle),
        sourceConfig: addressBytes(artifact.sourceConfig), pool: addressBytes(part.pool.pool), selectedPlanHash: planHash,
        sourceConfigRevision: decoded.sourceConfigRevision, sourceSetRevision: decoded.sourceSetRevision, adapterVersion: decoded.adapterVersion, sample });
    } else fingerprint = await dlmmFingerprint(part.pool, artifact.sourceConfig);
    ringData.set(fingerprint,RING_OFFSETS.lastObservationHash);
    if (options.staleSource && index === 2) writeU64(ringData,RING_OFFSETS.completedEndSlot,contextSlot-151n);
    put(artifact.sourceRing,ringData); rings.push(decodeMimirBrowserSourceRingV1(ringData));
  }
  const twapData = Uint8Array.from(first.post.get(first.pdas.twap[0]).data), snapshotData = Uint8Array.from(first.post.get(first.pdas.snapshot[0]).data);
  twapData.set(planHash,TWAP_OFFSETS.selectedPlanHash); twapData.set(artifacts.sourceSetRoot,TWAP_OFFSETS.correlationMaskHash);
  snapshotData.set(planHash,OFFSETS.sourcingPlanHash);
  writeU64(twapData,TWAP_OFFSETS.revision,1n); writeU64(snapshotData,OFFSETS.snapshotRevision,2n);
  writeU64(twapData,TWAP_OFFSETS.sourceMask,3n); writeU64(snapshotData,OFFSETS.sourceMask,3n);
  twapData[TWAP_OFFSETS.sourceTableCount]=2; twapData[TWAP_OFFSETS.effectiveSourceCount]=2;
  twapData[TWAP_OFFSETS.attackerSetSourceCount]=1;
  snapshotData[OFFSETS.effectiveSourceCount]=2; snapshotData[OFFSETS.attackerSetSourceCount]=1;
  new DataView(snapshotData.buffer).setUint16(OFFSETS.sourceCount,2,true); snapshotData[OFFSETS.venueCount]=2; snapshotData[OFFSETS.correlationGroupCount]=2;
  new DataView(twapData.buffer).setUint16(TWAP_OFFSETS.attackerSetWeightBps,5000,true);
  new DataView(snapshotData.buffer).setUint16(OFFSETS.attackerSetWeightBps,5000,true);
  twapData.fill(0,TWAP_OFFSETS.sourceTable);
  const singleEffective = options.reserveV3 === 1 || !!options.dlmm?.v1;
  for (let index=0;index<(singleEffective ? 1 : 2);index++) {
    const offset=TWAP_OFFSETS.sourceTable+index*48, view=new DataView(twapData.buffer);
    twapData[offset]=index; twapData[offset+1]=index===0?1:0; view.setUint16(offset+2,singleEffective ? 10000 : 5000,true); view.setUint16(offset+4,rings[index]!.routeCorrelationGroup,true);
    writeU128(twapData,offset+8,rings[index]!.completedMinEconLossFloorNative);
    writeU128(twapData,offset+24,rings[index]!.completedMinCapitalRequiredFloorNative); writeU64(twapData,offset+40,rings[index]!.sourceSetRevision);
  }
  if (options.dlmm?.v1) {
    twapData[TWAP_OFFSETS.sourceTableCount] = 1; twapData[TWAP_OFFSETS.effectiveSourceCount] = 1;
    new DataView(twapData.buffer).setUint16(TWAP_OFFSETS.attackerSetWeightBps, 10000, true);
    snapshotData[OFFSETS.effectiveSourceCount] = 1; snapshotData[OFFSETS.venueCount] = 1; snapshotData[OFFSETS.correlationGroupCount] = 1;
    new DataView(snapshotData.buffer).setUint16(OFFSETS.attackerSetWeightBps, 10000, true);
  }
  if (options.reserveV3 === 1) {
    writeU64(twapData, TWAP_OFFSETS.sourceMask, 1n); twapData[TWAP_OFFSETS.sourceTableCount] = 1;
    twapData[TWAP_OFFSETS.effectiveSourceCount] = 1; new DataView(twapData.buffer).setUint16(TWAP_OFFSETS.attackerSetWeightBps, 10000, true);
  }
  if (options.historicalTwap) {
    writeU128(twapData, TWAP_OFFSETS.attackerSetEconLossFloorWindowNative, rings[0]!.completedMinEconLossFloorNative);
    writeU128(twapData, TWAP_OFFSETS.attackerSetCapitalRequiredFloorWindowNative, rings[0]!.completedMinCapitalRequiredFloorNative);
    writeU64(twapData, TWAP_OFFSETS.attackerSourceMask, 1n);
  }
  if (options.expired) writeU64(snapshotData,OFFSETS.validUntilSlot,contextSlot-1n);
  put(first.pdas.twap[0],twapData); put(first.pdas.snapshot[0],snapshotData);
  if (pools.some(pool => pool.creation.adapterType === 3)) {
    const loader = address("BPFLoaderUpgradeab1e11111111111111111111111"), programData = address("HZcJwcJ2njPDxZtpPoKnF8v2w9QAx2rS7TdJPSRkbEhu");
    const program = Buffer.alloc(36); program.writeUInt32LE(2); program.set(addressBytes(programData), 4);
    const generation = Buffer.alloc(45, 9); generation.writeUInt32LE(3); generation.writeBigUInt64LE(423977638n, 4); generation[12] = 1;
    rows.set(address("LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo"), { address: address("LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo"), owner: loader, executable: true, data: program });
    rows.set(programData, { address: programData, owner: loader, executable: false, data: generation });
  }
  if (options.bounded && !options.clmmClock?.token2022 && !options.dlmm?.v1) {
    const { computeMimirCpmmQuietContextHash, SOURCE_TEMPORAL_MODULE_V1 } = await import("../src/internal/nativeMonoRefreshCore.js");
    const now = new DataView(first.clockData.buffer).getBigInt64(32, true);
    const priorClock = Buffer.from(first.clockData); writeU64(priorClock, 0, contextSlot - 1n);
    if (options.clmmClock) new DataView(priorClock.buffer, priorClock.byteOffset).setBigInt64(32, options.clmmClock.prepared, true);
    rows.set(address("SysvarC1ock11111111111111111111111111111111"), { address: address("SysvarC1ock11111111111111111111111111111111"),
      owner: address("Sysvar1111111111111111111111111111111111111"), executable: false, data: priorClock });
    for (const index of temporalIndices) {
      const source = decodeSourceConfigHeader(rows.get(artifacts.artifacts[index]!.sourceConfig)!.data), pool = pools[index]!;
      const module = bytesAddress(findSourceTemporalPda(source.feedId, index, index === dammIndex ? options.reserveV3 ? 3 : 1 : 2, new PublicKey(programId))[0].toBytes());
      const programData = address(index === dammIndex ? "AUh8bm2XsMfex3KjYGcM3G4uBqUNSDw6HEhWaWMYnyPH" : "DMawCQzbgNTmbzaESc7o6pvL1KAeetY8zA7jNpzntHhU");
      const program = Buffer.alloc(36); program.writeUInt32LE(2); program.set(addressBytes(programData), 4);
      const generation = Buffer.alloc(45); generation.writeUInt32LE(3); generation.writeBigUInt64LE(index === dammIndex ? 445230614n : 452376460n, 4);
      if (options.boundedNegative === "generation" && index === dammIndex) generation[4] ^= 1;
      const loader = address("BPFLoaderUpgradeab1e11111111111111111111111");
      rows.set(pool.programId, { address: pool.programId, owner: loader, executable: true, data: program });
      rows.set(programData, { address: programData, owner: loader, executable: false, data: generation });
      const o = index === dammIndex ? SOURCE_TEMPORAL_MODULE_V1 : CPMM_QUIET_TEMPORAL_MODULE_V2;
      const data = Buffer.alloc(index === dammIndex && options.reserveV3 ? 320 : o.headerLen); const v = new DataView(data.buffer);
      data.set(index === dammIndex ? Buffer.from(options.reserveV3 ? "MTP3" : "MTP1") : Buffer.from(CPMM_QUIET_TEMPORAL_MODULE_V2.magic));
      v.setUint16(4, index === dammIndex ? options.reserveV3 ? 3 : 1 : 2, true); v.setUint16(6, data.length, true); v.setBigUint64(8, contextSlot - 1n, true);
      v.setUint16(16, index === dammIndex ? options.reserveV3 ? 3 : 1 : 2, true); v.setUint16(18, index === dammIndex ? 5 : 7, true); v.setBigInt64(56, now, true);
      const end = now - (options.boundedNegative === "stale61" ? 61n : 0n);
      const start = (options.clmmClock && end <= 1150n ? 1135n : end) - (options.boundedNegative === "span119" ? 194n : 196n);
      if (index === dammIndex) {
        v.setBigUint64(64, contextSlot - 500n, true); v.setBigInt64(72, start, true); writeU128(data, 80, 1n << 64n); writeU128(data, 120, 1n);
        writeU128(data, 208, first.priceX64); writeU128(data, 224, first.priceX64);
        v.setBigUint64(240, contextSlot - 1n, true); v.setBigInt64(248, end, true);
        const poolData = rows.get(pool.pool)!.data, feed = decodeLifecycleFeedConfigHeader(feedData);
        const le = (value: bigint) => { const out = Buffer.alloc(8); out.writeBigUInt64LE(value); return out; };
        const version = Buffer.alloc(2); version.writeUInt16LE(0);
        const preimage = Buffer.concat([Buffer.from(options.reserveV3 ? "MIMIR_DAMM_RESERVE_INTERVAL_V3" : "MIMIR_DAMM_ONLYB_INTERVAL_V1"),
          Buffer.from("7c479dd7de729ada87d141e9d422a572d42df79f4cc8947a751b5f15719d94e0", "hex"),
          Buffer.from(source.programId), Buffer.from(source.poolOrMarket), Buffer.from(source.baseMint), Buffer.from(source.quoteMint),
          Buffer.from(source.tokenProgram), version, Buffer.from([source.direction, feed.baseDecimals, feed.quoteDecimals]),
          poolData.subarray(424, 440), poolData.subarray(440, 456), Buffer.from([poolData[484], poolData[486], poolData[48], poolData[50]]),
          le(feed.feedConfigRevision), le(feed.registryEpoch), Buffer.from(planHash), le(source.sourceConfigRevision), le(source.sourceSetRevision),
          le(445230614n), Buffer.from([options.reserveV3 ? 3 : 1]), ...(options.reserveV3 ? [Buffer.from([1, 0, 0])] : [])]);
        data.set(createHash("sha256").update(preimage).digest(), 24);
        if (options.reserveV3) v3ContextPreimage = preimage;
      } else {
        const oracle = pool.creation.observationState!, row = rows.get(oracle)!;
        const oracleData = Buffer.from(row.data); oracleData.fill(0, 43, 4043); oracleData.writeUInt16LE(0, 9); oracleData.writeBigUInt64LE(now - 1000n, 43);
        oracleData.writeBigUInt64LE(options.ordinaryCpmmSplit ? now - 998n : now - 1000n, 4043);
        if (options.freshCpmm) {
          oracleData.writeUInt16LE(2, 9);
          // Per-second cumulative rate whose native TWAP equals the cohort price, so the bracket stays coherent with spot.
          const { raydiumCpmmNativeBoundedScales } = await import("../src/internal/nativeMonoRefreshCore.js");
          const scales = raydiumCpmmNativeBoundedScales(decodeLifecycleFeedConfigHeader(feedData), source.direction);
          const rate = first.priceX64 * scales.denominatorScale / (scales.numeratorScale << 32n);
          for (const [slot, t, c] of [[0, now - 1800n, 0n], [1, now - 1799n, rate], [2, now, 1800n * rate]] as const) {
            oracleData.writeBigUInt64LE(t, 43 + slot * 40); oracleData.writeBigUInt64LE(c, 51 + slot * 40); oracleData.writeBigUInt64LE(0n, 59 + slot * 40);
          }
          oracleData.writeBigUInt64LE(now, 4043);
          const vault = rows.get(pool.baseVault)!, vaultData = Buffer.from(vault.data);
          vaultData.writeBigUInt64LE(vaultData.readBigUInt64LE(64) * 3n / 2n, 64); rows.set(pool.baseVault, { ...vault, data: vaultData });
        }
        rows.set(oracle, { ...row, data: oracleData });
        for (const [offset, unix, slot] of [[64, start, contextSlot - 500n], [112, end, contextSlot - 1n]] as const) {
          v.setBigUint64(offset, slot, true); v.setBigInt64(offset + 8, unix, true); v.setBigUint64(offset + 16, now - 1000n, true);
          for (const delta of [24, 32, 40]) v.setBigUint64(offset + delta, 1n, true);
        }
        writeU128(data, 160, first.priceX64); writeU128(data, 176, first.priceX64);
        data.set(computeMimirCpmmQuietContextHash({ sourceConfig: artifacts.artifacts[index]!.sourceConfig, source,
          feed: decodeLifecycleFeedConfigHeader(feedData), planHash, ammConfig: pool.creation.staticAccounts.find((row: any) => row.role === "amm-config")!.address,
          oracle, sourceProgram: pool.programId, sourceProgramData: programData,
          token0IsBase: raydiumCpmmPoolToken0IsBaseForFeed(rows.get(pool.pool)!.data, decodeLifecycleFeedConfigHeader(feedData), source) }), 24);
      }
      if (index === dammIndex && options.reserveV3) {
        data[256] = 1; // Offline mocked Db, no producer theorem/native-account claim.
        if (options.v3Negative === "db") data[280] = 1;
        if (options.v3Negative === "dbDecrease") {
          v.setUint16(18, 7, true); data.set(data.subarray(64, 136), 136);
          v.setBigUint64(136, contextSlot - 400n, true); v.setBigInt64(144, start + 1n, true);
        }
        if (options.v3Negative === "version") v.setUint16(4, 1, true);
        if (options.v3Negative === "anchorGeneration") v.setBigUint64(64, 445230613n, true);
      }
      if (options.boundedNegative === "context" && index === dammIndex) data[24] ^= 1;
      if (options.boundedNegative === "module" && index === dammIndex) v.setBigUint64(8, contextSlot + 1n, true);
      if (options.boundedNegative === "warming" || (options.cpmmWarming && index !== dammIndex)) {
        v.setUint16(18, 1, true); data.fill(0, index === dammIndex ? 136 : 112); v.setBigInt64(72, now - 119n, true);
      }
      if (options.cpmmReadySpan !== undefined && index !== dammIndex) v.setBigInt64(72, end - options.cpmmReadySpan, true);
      if (!(options.freshCpmm === "absent" && index !== dammIndex)) put(module, data);
    }
  }
  if (options.clmmClock?.token2022) {
    const priorClock = Uint8Array.from(first.clockData); writeU64(priorClock, 0, contextSlot - 1n);
    new DataView(priorClock.buffer).setBigInt64(32, options.clmmClock.prepared, true);
    rows.set(address("SysvarC1ock11111111111111111111111111111111"), { address: address("SysvarC1ock11111111111111111111111111111111"),
      owner: address("Sysvar1111111111111111111111111111111111111"), executable: false, data: priorClock });
  }
  if (options.bounded && options.dlmm?.v1) {
    const clock = address("SysvarC1ock11111111111111111111111111111111");
    const data = Uint8Array.from(first.clockData); writeU64(data, 0, contextSlot - 1n);
    rows.set(clock, { address: clock, owner: address("Sysvar1111111111111111111111111111111111111"), executable: false, data });
  }
  const post=new Map(rows); post.set(address("SysvarC1ock11111111111111111111111111111111"), {address:address("SysvarC1ock11111111111111111111111111111111"),owner:address("Sysvar1111111111111111111111111111111111111"),executable:false,data:first.clockData});
  if (!options.noop) {
    const sentinel=new Uint8Array(640); sentinel.set(new TextEncoder().encode("MIMIRTWP")); const view=new DataView(sentinel.buffer);
    view.setUint16(10,640,true); sentinel.set(addressBytes(feedId),16); sentinel[TWAP_OFFSETS.status]=2; sentinel.set(planHash,TWAP_OFFSETS.selectedPlanHash);
    writeU64(sentinel,TWAP_OFFSETS.sourceSetRevision,1n); sentinel[TWAP_OFFSETS.bump]=twapData[TWAP_OFFSETS.bump]; if (!options.historicalTwap) put(first.pdas.twap[0],sentinel);
    const atomic=Uint8Array.from(snapshotData); writeU64(atomic,OFFSETS.snapshotRevision,1n); atomic[OFFSETS.snapshotSource]=SnapshotSource.AtomicLite; for (const offset of [OFFSETS.oldestSourceActivitySlot, OFFSETS.twapShortEndSlot, OFFSETS.twapMediumEndSlot, OFFSETS.twapLongEndSlot]) writeU64(atomic, offset, 0n); put(first.pdas.snapshot[0],atomic);
  }
  if (options.mixedPredecessor) {
    const row = rows.get(first.pdas.snapshot[0])!, data = Uint8Array.from(row.data);
    data[OFFSETS.snapshotSource] = 5;
    for (const offset of [OFFSETS.oldestSourceActivitySlot, OFFSETS.twapShortEndSlot, OFFSETS.twapMediumEndSlot, OFFSETS.twapLongEndSlot]) writeU64(data, offset, 0n);
    put(first.pdas.snapshot[0], data);
  }
  if (options.bounded) {
    const feed = decodeLifecycleFeedConfigHeader(feedData), plan = decodeSourcingPlanHeader(planData);
    const data = Buffer.from(snapshotData); const view = new DataView(data.buffer, data.byteOffset);
    if (options.clmmClock) view.setBigInt64(OFFSETS.snapshotUnixTs, options.clmmClock.executed, true);
    writeU64(data, OFFSETS.snapshotSlot, contextSlot);
    data[OFFSETS.snapshotSource] = 5; data[OFFSETS.sourceCount] = 4; data[OFFSETS.venueCount] = 3; data[OFFSETS.correlationGroupCount] = 3;
    const risk = options.reserveV3 === 1 || options.clmmClock?.token2022 || options.dlmm?.v1 ? 1 : Math.min(feed.riskTier, plan.riskTier, feed.nativeExceptionHash.some(Boolean) ? 3 : 2);
    const safety = risk === 3 ? 6 : risk === 2 ? 8 : 10;
    data[OFFSETS.riskTier] = risk; data[OFFSETS.routeabilityStatus] = risk;
    data[OFFSETS.anchorProvider] = risk === 3 ? 4 : 0; data[OFFSETS.anchorStatus] = risk === 3 ? 0 : 1;
    view.setUint16(OFFSETS.confidenceBps, 0, true); view.setUint16(OFFSETS.dispersionBps, 0, true);
    for (const offset of [OFFSETS.oldestSourceActivitySlot, OFFSETS.twapShortEndSlot, OFFSETS.twapMediumEndSlot, OFFSETS.twapLongEndSlot]) writeU64(data, offset, 0n);
    writeU64(data, OFFSETS.sourceMask, 15n); writeU64(data, OFFSETS.spotSlot, contextSlot); writeU64(data, OFFSETS.oldestSourceObservedSlot, contextSlot);
    const age = BigInt(Math.min(feed.maxSourceActivityAgeSlots, plan.maxSourceActivityAgeSlots));
    writeU64(data, OFFSETS.validUntilSlot, contextSlot + BigInt(feed.maxSnapshotAgeSlots) < (contextSlot - (options.clmmClock?.token2022 || options.dlmm?.v1 ? 0n : 1n)) + age ? contextSlot + BigInt(feed.maxSnapshotAgeSlots) : (contextSlot - (options.clmmClock?.token2022 || options.dlmm?.v1 ? 0n : 1n)) + age);
    for (const offset of [OFFSETS.priceX64, OFFSETS.priceLowerX64, OFFSETS.priceUpperX64]) writeU128(data, offset, first.priceX64);
    writeU128(data, OFFSETS.attackerSetFeeLossFloorMirror, 3n); writeU128(data, OFFSETS.attackerSetEconLossFloorNative, 3n);
    writeU128(data, OFFSETS.attackerSetCapitalRequiredFloorNative, 6n); writeU128(data, OFFSETS.bandCapitalNotional, 6n * 10000n / 50n / BigInt(safety));
    view.setUint16(OFFSETS.attackerSetWeightBps, 6667, true); data[OFFSETS.attackerSetSourceCount] = 2; data[OFFSETS.effectiveSourceCount] = 3;
    view.setUint16(OFFSETS.capTierSafetyFactor, safety, true); writeU64(data, OFFSETS.attackerSourceMask, 5n);
    view.setUint16(OFFSETS.capModelFlags, rings[0]!.completedCapModelFlags | (rings[2]?.completedCapModelFlags ?? 0) | (rings[options.clmmClock ? 1 : 3]?.completedCapModelFlags ?? 0), true);
    if (options.clmmClock?.token2022 || options.dlmm?.v1) {
      const { deriveMimirOracleSnapshotPriceFromX64 } = await import("../src/liveRefresh.js");
      writeU64(data, OFFSETS.priceMantissa, deriveMimirOracleSnapshotPriceFromX64({ priceX64: first.priceX64, priceExponent: feed.priceExponent }));
      data[OFFSETS.sourceCount] = 3; data[OFFSETS.venueCount] = 1; data[OFFSETS.correlationGroupCount] = 1;
      writeU64(data, OFFSETS.sourceMask, 7n); writeU64(data, OFFSETS.attackerSourceMask, 1n);
      view.setUint16(OFFSETS.attackerSetWeightBps, 10000, true); data[OFFSETS.attackerSetSourceCount] = 1; data[OFFSETS.effectiveSourceCount] = 1;
      writeU128(data, OFFSETS.attackerSetFeeLossFloorMirror, 1n); writeU128(data, OFFSETS.attackerSetEconLossFloorNative, 1n);
      writeU128(data, OFFSETS.attackerSetCapitalRequiredFloorNative, 2n); writeU128(data, OFFSETS.bandCapitalNotional, 40n);
      view.setUint16(OFFSETS.capModelFlags, rings[0]!.completedCapModelFlags | rings[1]!.completedCapModelFlags, true);
    }
    if (options.reserveV3 === 1) {
      data[OFFSETS.sourceCount] = 1; data[OFFSETS.venueCount] = 1; data[OFFSETS.correlationGroupCount] = 1;
      data[OFFSETS.attackerSetSourceCount] = 1; data[OFFSETS.effectiveSourceCount] = 1;
      writeU64(data, OFFSETS.sourceMask, 1n); writeU64(data, OFFSETS.attackerSourceMask, 1n);
      view.setUint16(OFFSETS.attackerSetWeightBps, 10000, true);
      for (const offset of [OFFSETS.attackerSetFeeLossFloorMirror, OFFSETS.attackerSetEconLossFloorNative]) writeU128(data, offset, 1n);
      writeU128(data, OFFSETS.attackerSetCapitalRequiredFloorNative, 2n);
      writeU128(data, OFFSETS.bandCapitalNotional, 2n * 10000n / 50n / BigInt(safety));
      view.setUint16(OFFSETS.capModelFlags, rings[0]!.completedCapModelFlags, true);
    }
    if (options.freshCpmm) { // Sound native CPMM envelope [D/T, (D+T-14)/(T-14)] widens the effective upper median.
      writeU128(data, OFFSETS.priceUpperX64, 18591343415648378779091n);
      view.setUint16(OFFSETS.confidenceBps, 79, true); view.setUint16(OFFSETS.dispersionBps, 39, true);
    }
    if (options.boundedNegative === "price") data[OFFSETS.priceX64] ^= 1;
    if (options.boundedNegative === "cap") data[OFFSETS.bandCapitalNotional] ^= 1;
    if (options.boundedNegative === "cas") writeU64(data, OFFSETS.snapshotRevision, 3n);
    post.set(first.pdas.snapshot[0], { ...post.get(first.pdas.snapshot[0])!, data });
    post.set(first.pdas.twap[0], rows.get(first.pdas.twap[0])!);
    for (const artifact of artifacts.artifacts) {
      const row = post.get(artifact.sourceRing)!, data = Buffer.from(row.data);
      writeU64(data, RING_OFFSETS.newestSlot, contextSlot); writeU64(data, RING_OFFSETS.completedEndSlot, contextSlot);
      writeU64(data, RING_OFFSETS.oldestSlot, contextSlot);
      if (options.clmmClock?.wrongBinding && artifact.source.sourceIndex === 0) {
        const config = decodeSourceConfigHeader(rows.get(artifact.sourceConfig)!.data);
        const oracle = bytesAddress(rows.get(pools[0]!.pool)!.data.subarray(201, 233));
        const sample = extractRaydiumClmmNativeTwapObservationSample({ observationState: rows.get(oracle)!.data,
          expectedPoolState: config.poolOrMarket, currentTick: 0, nowTimestamp: options.clmmClock.executed });
        data.set(computeRaydiumClmmNativeTwapObservationFingerprint({ observationState: addressBytes(oracle),
          sourceConfig: addressBytes(artifact.sourceConfig), pool: config.poolOrMarket, selectedPlanHash: planHash,
          sourceConfigRevision: config.sourceConfigRevision, sourceSetRevision: config.sourceSetRevision, adapterVersion: 1, sample,
          token2022Binding: { mintAddress: options.clmmClock.wrongBinding === "mint" ? config.quoteMint : config.baseMint,
            selectedBase: options.clmmClock.wrongBinding !== "base",
            selectedMultiplierQ64: (options.clmmClock.wrongBinding === "multiplier" ? 3n : 2n) << 64n } }), RING_OFFSETS.lastObservationHash);
      }
      post.set(artifact.sourceRing, { ...row, data });
    }
    for (const index of options.clmmClock?.token2022 || options.dlmm?.v1 ? [] : temporalIndices) {
      const module = bytesAddress(findSourceTemporalPda(addressBytes(feedId), index, index === dammIndex ? options.reserveV3 ? 3 : 1 : 2, new PublicKey(programId))[0].toBytes());
      if (!post.has(module)) continue;
      const row = post.get(module)!, data = Buffer.from(row.data); writeU64(data, 8, contextSlot);
      post.set(module, { ...row, data });
    }
    if (options.boundedNegative === "clock") {
      const clock = address("SysvarC1ock11111111111111111111111111111111"), row = post.get(clock)!, data = Buffer.from(row.data);
      writeU64(data, 0, contextSlot - 1n); post.set(clock, { ...row, data });
    }
  }
  if (options.cpmmUpgradeAuthority) for (const map of [rows, post]) {
    const key = address("DMawCQzbgNTmbzaESc7o6pvL1KAeetY8zA7jNpzntHhU"), row = map.get(key);
    if (row) { const data = Uint8Array.from(row.data); data[12] = 1; data.fill(7, 13, 45); map.set(key, { ...row, data }); }
  }
  if (options.dlmmUpgradeAuthority) for (const map of options.dlmmUpgradeAuthority === "all" ? [rows, post] : [rows]) {
    const key = address("HZcJwcJ2njPDxZtpPoKnF8v2w9QAx2rS7TdJPSRkbEhu"), row = map.get(key)!;
    const data = Uint8Array.from(row.data); data.fill(7, 13, 45);
    map.set(key, { ...row, data });
  }
  if (options.nativeWrite) { const row = post.get(pools[0]!.pool)!, data = Uint8Array.from(row.data); data[data.length - 1] ^= 1; post.set(pools[0]!.pool, { ...row, data }); }
  if (options.nativeWriteAll) for (const value of new Set(pools.flatMap(pool => [pool.pool, pool.baseVault, pool.quoteVault]))) {
    const row = post.get(value); if (!row?.data.length) continue; const data = Uint8Array.from(row.data); data[data.length - 1] ^= 1; post.set(value, { ...row, data });
  }
  if (options.nativeVault !== undefined) { const row = post.get(pools[1]!.baseVault)!, data = Uint8Array.from(row.data); data.fill(7, options.nativeVault, options.nativeVault + 32); post.set(pools[1]!.baseVault, { ...row, data }); }
  if (options.nativeOwner) post.set(pools[0]!.baseVault, { ...post.get(pools[0]!.baseVault)!, owner: payer });
  if (options.changedSnapshot) { const changed=Uint8Array.from(snapshotData); changed[OFFSETS.confidenceBps]^=1; post.set(first.pdas.snapshot[0],{...post.get(first.pdas.snapshot[0])!,data:changed}); }
  if (options.changed) { const changed=Uint8Array.from(twapData); changed[TWAP_OFFSETS.maxConfidenceBps]^=1; post.set(first.pdas.twap[0],{...post.get(first.pdas.twap[0])!,data:changed}); }
  if (options.corruptOwner) post.set(artifacts.artifacts[1]!.sourceConfig,{...post.get(artifacts.artifacts[1]!.sourceConfig)!,owner:payer});
  if (options.corruptRoot) { const changed=Uint8Array.from(post.get(first.pdas.sourcingPlan[0])!.data); changed[PLAN_OFFSETS.sourceSetHash]^=1; post.set(first.pdas.sourcingPlan[0],{...post.get(first.pdas.sourcingPlan[0])!,data:changed}); }
  const feeds: Array<{ feedId: Uint8Array; proofRequirement?: "mixed-bounded-v1"; nativeOpeningMode?: "execution"; requireFrontierRecordEligible?: boolean }> = [{feedId:addressBytes(feedId), ...(options.bounded && !options.ordinaryCpmmSplit && !options.scalarFresh ? { proofRequirement: "mixed-bounded-v1" as const } : {}), ...(options.execution ? { nativeOpeningMode: "execution" as const } : {}), ...(options.requireFrontierRecordEligible ? { requireFrontierRecordEligible: true } : {})}];
  if(options.mixed) { for(const [key,row] of pre) if(!rows.has(key)) rows.set(key,row); for(let index=0;index<postAddresses.length;index++){const row=account(index);if(!post.has(row.address))post.set(row.address,row);} feeds.push({feedId:decodeSourceConfigHeader(account(15).data).feedId}); }
  if(options.missingPool) rows.delete(pools[0].pool);
  if (options.economicEmptyBin) {
    for (const pool of pools.filter(p=>p.creation.adapterType===3)) {
      const active=new DataView(rows.get(pool.pool)!.data.buffer).getInt32(76,true);
      for(const node of pool.readPlan.auxiliary.filter((n:any)=>n.role==='depth-bin-array')){
        const row=rows.get(node.address)!, data=Uint8Array.from(row.data), index=new DataView(data.buffer).getBigInt64(8,true), local=active-Number(index)*70;
        if(local>=0&&local<70){data.fill(0,56+local*144,56+local*144+16);rows.set(node.address,{...row,data});post.set(node.address,{...(post.get(node.address)??row),data});}
      }
    }
  }
  if (options.pausedProbe || options.economicEmptyBin) {
    // Paused Token-2022 mint plus PausableAccount on every selected vault; the program stamps each ring and publishes DEGRADED.
    if (options.pausedProbe) {
    const mintAddress = pools[0]!.baseMint, mint = rows.get(mintAddress)!, data = new Uint8Array(mint.data.length + 37);
    data.set(mint.data); const at = mint.data.length, mv = new DataView(data.buffer);
    mv.setUint16(at, 26, true); mv.setUint16(at + 2, 33, true); data[at + 36] = 1;
    rows.set(mintAddress, { ...mint, data }); post.set(mintAddress, { ...mint, data });
    for (const selectedVault of new Set(pools.map(pool => pool.baseVault))) {
      const vault = rows.get(selectedVault)!, vd = new Uint8Array(170); vd.set(vault.data.subarray(0, 165)); vd[165] = 2;
      new DataView(vd.buffer).setUint16(166, 27, true);
      rows.set(selectedVault, { ...vault, data: vd }); post.set(selectedVault, { ...vault, data: vd });
    }
    }
    const { classifyMimirSourceTokenConditions } = await import("../src/conditionedRefresh.js");
    const { predictMimirDegradedSnapshot } = await import("../src/liveness.js");
    const feed = decodeLifecycleFeedConfigHeader(feedData), clock = post.get(address("SysvarC1ock11111111111111111111111111111111"))!.data;
    let cond = 0, mask = 0;
    artifacts.artifacts.forEach((artifact, index) => {
      const pool = pools[index]!, source = decodeSourceConfigHeader(rows.get(artifact.sourceConfig)!.data);
      const stamp = classifyMimirSourceTokenConditions({ baseMint: rows.get(pool.baseMint)!, quoteMint: rows.get(pool.quoteMint)!,
        baseVault: rows.get(pool.baseVault)!, quoteVault: rows.get(pool.quoteVault)!, baseDecimals: feed.baseDecimals,
        quoteDecimals: feed.quoteDecimals, vaultAuthority: new PublicKey(source.vaultAuthority), nowUnix: new DataView(clock.buffer, clock.byteOffset).getBigInt64(32, true) });
      const ring = post.get(artifact.sourceRing)!, rd = Uint8Array.from(ring.data), rv = new DataView(rd.buffer);
      const stamped = stamp.conditions | (options.economicEmptyBin && pool.creation.adapterType === 3 ? 1 << 5 : 0);
      rv.setUint16(108, stamped, true); rd[110] = 1; rv.setUint16(382, stamp.mask, true);
      post.set(artifact.sourceRing, { ...ring, data: rd }); cond |= stamped; mask |= stamp.mask;
    });
    if (options.pausedProbe === "degraded" || options.economicEmptyBin) {
      const pre = Uint8Array.from(rows.get(first.pdas.snapshot[0])!.data), view = new DataView(clock.buffer, clock.byteOffset);
      pre[OFFSETS.sourceCount] = 3; writeU64(pre, OFFSETS.sourceMask, 7n); rows.set(first.pdas.snapshot[0], { ...rows.get(first.pdas.snapshot[0])!, data: pre });
      post.set(first.pdas.snapshot[0], { ...post.get(first.pdas.snapshot[0])!, data: Uint8Array.from(predictMimirDegradedSnapshot(pre, {
        newRevision: new DataView(pre.buffer, pre.byteOffset).getBigUint64(OFFSETS.snapshotRevision, true) + 1n, minSources: 3, sourceCount: 3, snapshotSource: 5,
        clock: { slot: view.getBigUint64(0, true), unixTs: view.getBigInt64(32, true) }, conditionFlags: cond, powersMask: mask,
        conditionedSources: (1 << artifacts.artifacts.length) - 1 })) });
    }
  }
  if (options.cpmmWarming) {
    const unixTs = new DataView(Uint8Array.from(post.get(address("SysvarC1ock11111111111111111111111111111111"))!.data).buffer).getBigInt64(32, true);
    const pre = Uint8Array.from(rows.get(first.pdas.snapshot[0])!.data); pre[OFFSETS.sourceCount] = 4; writeU64(pre, OFFSETS.sourceMask, 15n);
    new DataView(pre.buffer).setBigInt64(OFFSETS.snapshotUnixTs, unixTs, true);
    rows.set(first.pdas.snapshot[0], { ...rows.get(first.pdas.snapshot[0])!, data: pre });
    const { predictMimirDegradedSnapshot } = await import("../src/liveness.js");
    post.set(first.pdas.snapshot[0], { ...post.get(first.pdas.snapshot[0])!, data: Uint8Array.from(predictMimirDegradedSnapshot(pre, {
      newRevision: new DataView(pre.buffer).getBigUint64(OFFSETS.snapshotRevision, true) + 1n, minSources: 3, sourceCount: 4, snapshotSource: 5,
      clock: { slot: contextSlot, unixTs }, conditionFlags: 256, powersMask: 0, conditionedSources: 8 })) });
  }
  if (options.kind5NotReady) {
    // Authentic transition: a swap is already >60s old, so native history selects quiet kind 5;
    // old ready module still binds the prior native observation. The next tag77 resets A.
    const now = new DataView(first.clockData.buffer).getBigInt64(32, true);
    const oracle = pools[3]!.creation.observationState!, row = rows.get(oracle)!;
    const changed = Buffer.from(row.data); changed.writeBigUInt64LE(now - 100n, 4043);
    rows.set(oracle, {...row, data:changed}); post.set(oracle,{...row,data:changed});
    const moduleKey = bytesAddress(findSourceTemporalPda(addressBytes(feedId), 3, 2, new PublicKey(programId))[0].toBytes());
    const mrow = rows.get(moduleKey)!, module = Buffer.from(mrow.data);
    module.writeBigUInt64LE(contextSlot,8); module.writeUInt16LE(1,18); module.writeBigInt64LE(now,56);
    module.fill(0,64); module.writeBigUInt64LE(contextSlot,64); module.writeBigInt64LE(now,72); module.writeBigUInt64LE(now-100n,80);
    for(const offset of [88,96,104])module.writeBigUInt64LE(1n,offset);
    post.set(moduleKey,{...mrow,data:module});
    const pre=Uint8Array.from(rows.get(first.pdas.snapshot[0])!.data); pre[OFFSETS.sourceCount]=4; writeU64(pre,OFFSETS.sourceMask,15n);
    rows.set(first.pdas.snapshot[0],{...rows.get(first.pdas.snapshot[0])!,data:pre});
    const {predictMimirDegradedSnapshot}=await import('../src/liveness.js');
    const pred=predictMimirDegradedSnapshot(pre,{newRevision:new DataView(pre.buffer).getBigUint64(OFFSETS.snapshotRevision,true)+1n,minSources:3,sourceCount:4,snapshotSource:5,
      clock:{slot:contextSlot,unixTs:now},conditionFlags:256,powersMask:0,conditionedSources:8});
    post.set(first.pdas.snapshot[0],{...post.get(first.pdas.snapshot[0])!,data:Uint8Array.from(pred)});
  }
  // Native kind-2 producer poststate: flags 7 (V3 bounded) ring for the fresh CPMM bracket (fixture spot equals the cohort price).
  const freshCpmmPostRing = async () => {
    const { computeRaydiumCpmmNativeBoundedFingerprint, extractRaydiumCpmmNativeBoundedSample, raydiumCpmmNativeBoundedScales } =
      await import("../src/internal/nativeMonoRefreshCore.js");
    const feed = decodeLifecycleFeedConfigHeader(feedData), source = decodeSourceConfigHeader(rows.get(artifacts.artifacts[3]!.sourceConfig)!.data);
    const token0IsBase = raydiumCpmmPoolToken0IsBaseForFeed(post.get(pools[3]!.pool)!.data, feed, source);
    const oracle = pools[3]!.creation.observationState!;
    const sample = extractRaydiumCpmmNativeBoundedSample({ observationState: post.get(oracle)!.data,
      useToken0Price: token0IsBase === (source.direction === SourceDirection.QuotePerBase),
      ...raydiumCpmmNativeBoundedScales(feed, source.direction), spotPriceX64: first.priceX64,
      currentTimestamp: new DataView(first.clockData.buffer).getBigInt64(32, true) });
    const ringAddress = artifacts.artifacts[3]!.sourceRing, row = post.get(ringAddress)!, data = Buffer.from(row.data);
    data[RING_OFFSETS.windowFlags] = 7;
    data.set(computeRaydiumCpmmNativeBoundedFingerprint(addressBytes(oracle), sample), RING_OFFSETS.lastObservationHash);
    writeU128(data, RING_OFFSETS.completedPriceX64, sample.centerX64); writeU128(data, RING_OFFSETS.lastPriceX64, sample.centerX64);
    post.set(ringAddress, { ...row, data });
  };
  const web=(key:PublicKey)=>rows.has(address(key.toBase58()))?web3(rows.get(address(key.toBase58()))!):null;
  const webPre=(key:PublicKey)=>{if(key.toBase58()!=="SysvarC1ock11111111111111111111111111111111")return web(key);
    const data=Uint8Array.from(rows.get(address(key.toBase58()))?.data??first.clockData);new DataView(data.buffer).setBigUint64(0,contextSlot-1n,true);
    return web3({address:address(key.toBase58()),owner:address("Sysvar1111111111111111111111111111111111111"),executable:false,data});};
  let simulations=0, blockhashes=0; const postReads: Address[] = [], wires: string[] = [];
  const connection={ getAccountInfo:async(key:PublicKey)=>web(key), getMultipleAccountsInfo:async(keys:PublicKey[])=>keys.map(web),
    getMultipleAccountsInfoAndContext:async(keys:PublicKey[],config:any)=>{
      if (options.execution54 && simulations >= 1) {
        return {context:{slot:Number(contextSlot+1n)},value:keys.map(key=>{
          const entry=address(key.toBase58()), row=post.get(entry)??rows.get(entry);
          if(!row)return null;
          if(entry!==address("SysvarC1ock11111111111111111111111111111111"))return web3(row);
          const data=Uint8Array.from(row.data);new DataView(data.buffer).setBigUint64(0,contextSlot+1n,true);
          return web3({...row,data});
        })};
      }
      if(config?.minContextSlot===Number(contextSlot)){postReads.push(...keys.map(key=>address(key.toBase58())));
      return {context:{slot:Number(contextSlot)},value:keys.map(key=>post.has(address(key.toBase58()))?web3(post.get(address(key.toBase58()))!):null)};}
      return {context:{slot:Number(contextSlot-1n)},value:keys.map(webPre)};},
    getAccountInfoAndContext:async(key:PublicKey)=>({context:{slot:Number(contextSlot-1n)},value:webPre(key)}),
    getSlot:async()=>Number(contextSlot-1n),getBlockTime:async()=>Number(new DataView(first.clockData.buffer).getBigInt64(32,true)),
    getLatestBlockhash:async()=>{blockhashes++;return {blockhash,lastValidBlockHeight:1000000000};},
    _rpcRequest:async(_method:string,args:any[])=>{simulations++;wires.push(args[0]);const messageKeys=getCompiledTransactionMessageDecoder().decode(Buffer.from(args[0],"base64")).staticAccounts;
assert.ok(args[1].accounts.addresses.includes(address("SysvarC1ock11111111111111111111111111111111")));assert.ok(args[1].accounts.addresses.length<=messageKeys.length);options.onSimulate?.(args[0]);
const decodedIx=getCompiledTransactionMessageDecoder().decode(Buffer.from(args[0],"base64"));
const lastIx=decodedIx.version===1?decodedIx.instructionPayloads.length-1:-1;
if((options.execution54 && simulations===1) || (options.codecRefusal && lastIx>=0 && (decodedIx as any).instructionPayloads[lastIx].instructionData[0]===83)) {
 const code=options.execution54?54:1;
 return {result:{context:{slot:Number(contextSlot)},value:{err:{InstructionError:[lastIx,{Custom:code}]},logs:[`Program ${programId} invoke [1]`,`Program ${programId} failed: custom program error: 0x${code.toString(16)}`],accounts:[]}}};
}
if(options.freshCpmm)await freshCpmmPostRing();return {result:{context:{slot:Number(contextSlot)},value:{err:options.simulationErr?{InstructionError:[4,{Custom:15}]}:null,logs:[],unitsConsumed:300000,
      accounts:args[1].accounts.addresses.map((key:Address)=>post.has(key)?rpcValue(post.get(key)!):null)}}};}};
  const build=()=>buildMimirExistingFeedLiveRefreshEnvelope({connection:connection as any,
    profile:resolveMimirProgramProfile({cluster:"localnet",programId:new PublicKey(programId)}),payer:new PublicKey(payer),feeds});
  // Program model: the tag-83 writer publishes the F1 block (and the source-6 floor); adopt only those bytes from the SDK prediction.
  const envelope=await build().catch(async (error: any) => {
    const row=post.get(first.pdas.snapshot[0]); if(!error?.expected||!row||!options.bounded)throw error;
    const data=Uint8Array.from(row.data); data.set(error.expected.subarray(156,188),156); if(data[OFFSETS.snapshotSource]===6)data.set(error.expected.subarray(456,472),456);
    const { decodePublicationBlock, frontierBindTag, frontierWireKind } = await import("../src/frontier.js");
    const block=decodePublicationBlock(data) as any;
    assert.equal(block.kind,"f1"); assert.deepEqual([...block.bindTag],[...frontierBindTag(feedData,planData)]);
    post.set(first.pdas.snapshot[0],{...row,data}); simulations=0; blockhashes=0; wires.length=0;
    const rebuilt=await build(); const { decodeRefreshClassicMixedBoundedSnapshotV1Data } = await import("../src/instructions.js");
    const wire=decodeRefreshClassicMixedBoundedSnapshotV1Data(rebuilt.plans[0]!.instructions.at(-1)!.data);
    assert.deepEqual(block.kinds,wire.proofs.map(frontierWireKind)); assert.equal(block.wireAge,wire.maxObservationAgeSlots);
    lastF1=block; return rebuilt;
  });
  assert.ok(simulations===1||simulations===2&&new Set(wires).size===1);
  if (options.pausedProbe || options.economicEmptyBin || options.kind5NotReady || options.cpmmWarming || options.cpmmReadySpan !== undefined) return envelope;assert.equal(blockhashes,1);assert.ok(!postReads.includes(address("SysvarC1ock11111111111111111111111111111111")));
  if (options.dlmm && !options.idleDlmm) {
    const pool = pools[1]!, ix = envelope.plans[0]!.instructions[1]!, keys = ix.keys.map(meta => address(meta.pubkey.toBase58()));
    const [oracle] = await deriveMimirBetaPda({ programId: pool.programId, seed: "oracle", values: [addressBytes(pool.pool)] });
    assert.equal(pool.creation.adapterType, 3); assert.equal(pool.creation.adapterVersion, options.dlmm.v1 ? 1 : 0);
    assert.equal(keys.length, 14 + (options.dlmm.routeable ? 2 : 0) + (options.dlmm.v1 ? 1 : 0));
    assert.equal(keys.filter(key => pool.readPlan.auxiliary.some((node: any) => node.role === "depth-bin-array" && node.address === key)).length,
      options.dlmm.routeable ? 3 : 1);
    assert.ok(keys.includes(oracle));
    assert.equal(options.dlmm.v1, keys.includes(pool.baseMint));
    if (options.bounded && options.dlmm.v1) {
      for (const [index, resolvedPool] of pools.entries()) {
        const metas = envelope.plans[0]!.instructions[index]!.keys;
        assert.equal(metas.length, options.dlmm.routeable ? 17 : 15);
        const [oraclePda] = await deriveMimirBetaPda({ programId: resolvedPool.programId, seed: "oracle", values: [addressBytes(resolvedPool.pool)] });
        assert.equal(metas.at(-4)!.pubkey.toBase58(), oraclePda);
        assert.equal(metas.at(-3)!.pubkey.toBase58(), "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo");
        assert.equal(metas.at(-2)!.pubkey.toBase58(), "HZcJwcJ2njPDxZtpPoKnF8v2w9QAx2rS7TdJPSRkbEhu");
        assert.ok(metas.every((meta, position) => position === 0 || !meta.isSigner));
        assert.ok(metas.slice(-4).every(meta => !meta.isWritable));
      }
    }

  }
  if (options.bounded) {
    const plan = envelope.plans[0]!;
    assert.equal(plan.proof.mode, "mixedBounded");
    if (!("mixedBounded" in plan)) throw new Error("mixed public plan missing");
    assert.deepEqual(plan.instructions.map(ix => ix.data[0]), options.reserveV3 === 1 ? [77, 83] : options.clmmClock?.token2022 || options.dlmm?.v1 ? [77, 77, 77, 83] : [77, 77, 77, 77, 83]);
    assert.deepEqual(plan.instructions.slice(0, parts.length).map(ix => ix.data[33]), parts.map((_, index) => index));
    assert.throws(() => plan.instructions.reverse(), TypeError);
    assert.deepEqual(plan.mixedBounded.effectiveSources, options.reserveV3 === 1 || options.clmmClock?.token2022 || options.dlmm?.v1 ? [{ sourceIndex: 0, weightBps: 10000 }] : options.clmmClock
      ? [{ sourceIndex: 0, weightBps: 3334 }, { sourceIndex: 1, weightBps: 3333 }, { sourceIndex: 2, weightBps: 3333 }]
      : [{ sourceIndex: 0, weightBps: 3334 }, { sourceIndex: 2, weightBps: 3333 }, { sourceIndex: 3, weightBps: 3333 }]);
    assert.equal(plan.mixedBounded.qualifiedWeightBps, options.reserveV3 === 1 || options.clmmClock?.token2022 || options.dlmm?.v1 ? 10000 : options.clmmClock ? 6667 : 6666);
    assert.equal(plan.mixedBounded.qualifiedMask, options.reserveV3 === 1 || options.clmmClock?.token2022 || options.dlmm?.v1 ? 1n : options.clmmClock ? 5n : 12n);
    assert.deepEqual(plan.mixedBounded.sourceKinds, options.dlmm?.v1 ? [3, 3, 3] : options.idleDlmm ? [0, 0, 4, 5] : options.dlmm ? [0, 3, 4, 5] : options.reserveV3 === 1 ? [6] : options.reserveV3 === 4 ? [0, 0, 6, 5] : options.clmmClock?.token2022 ? [1, 1, 1] : options.clmmClock ? [1, 0, 4, 5] : options.freshCpmm ? [0, 0, 4, 2] : [0, 0, 4, 5]);
    if (options.clmmClock) {
      const { decodeRefreshClassicMixedBoundedSnapshotV1Data } = await import("../src/instructions.js");
      const ix = plan.instructions.at(-1)!;
      assert.equal(ix.data.readUInt16LE(93), options.execution ? 0 : options.clmmClock.token2022 ? 119 : 70);
      const wire = decodeRefreshClassicMixedBoundedSnapshotV1Data(ix.data);
      if (options.execution) {
        assert.equal(ix.data[92], 0x81); assert.deepEqual(wire.proofs[0], { kind: 1, openingMode: "execution" });
        assert.equal(plan.mixedBounded.nativeOpeningMode, "execution");
        assert.equal(plan.proof.validBeforeUnixTs, null, "no frozen-selection or multiplier lease in execution mode");
        const consumerWidth = 5 + wire.sourceCount * 2 + wire.proofs.filter(proof => proof.kind >= 4).length * 3;
        assert.equal(plan.mixedBounded.preparedTail.length, consumerWidth - 5);
        const tails = plan.mixedBounded.executionNativeTail;
        assert.deepEqual(tails.map(row => row.sourceIndex), wire.proofs.flatMap((proof, index) => "openingMode" in proof ? [index] : []));
        assert.deepEqual(ix.keys.slice(consumerWidth).map(meta => meta.pubkey.toBase58()), tails.flatMap(row => row.accounts.map(value => value.toBase58())));
        for (const row of tails) {
          const tag77: readonly { pubkey: PublicKey }[] = plan.instructions[row.sourceIndex]!.keys;
          assert.deepEqual(row.accounts.map(value => value.toBase58()), (row.adapterVersion ? [8, 14, 10] : [8, 13]).map(position => tag77[position]!.pubkey.toBase58()));
        }
        assert.ok(ix.keys.slice(consumerWidth).every(meta => !meta.isSigner && !meta.isWritable));
      } else {
      assert.equal((wire.proofs[0] as any).oldTimestamp, 925n);
      assert.equal(plan.proof.validBeforeUnixTs, options.clmmClock.token2022 ? options.clmmClock.expiry ?? 1253n : 1330n);
      }
      assert.equal(plan.liveAfterSimulation.clockUnixTs, options.clmmClock.executed);
      assert.deepEqual(plan.mixedBounded.supports[0], { sourceIndex: 0, kind: 1, startUnixTs: 925n,
        endUnixTs: options.clmmClock.executed <= 1150n ? 1135n : options.clmmClock.executed, endSlot: contextSlot });
    }
    if (options.reserveV3 === 1) {
      const { decodeDammReserveTemporalModuleV3, decodeSourceTemporalModuleV1 } = await import("../src/codec.js");
      const module = plan.mixedBounded.preparedTail[2]!.data;
      const decoded = decodeDammReserveTemporalModuleV3(module, plan.liveAfterSimulation!.sourceRings[0] as any);
      assert.equal(decoded.abiVersion, 3); assert.equal(decoded.dammReserveTail.anchor.db, 1n);
      assert.throws(() => decodeSourceTemporalModuleV1(module, plan.liveAfterSimulation!.sourceRings[0] as any));
      for (const mutate of [
        (data: Buffer) => { data[288] = 1; }, // absent B requires all Db_B zero
        (data: Buffer) => { data[20] = 1; },
        (data: Buffer) => { data[18] |= 16; },
        (data: Buffer) => { data.fill(0, 24, 56); },
        (data: Buffer) => { data.writeBigInt64LE(-1n, 56); },
        (data: Buffer) => { data.writeBigInt64LE(decoded.dammReserveTail.anchor.unixTs + 119n, 248); },
        (data: Buffer) => { data.writeBigUInt64LE(0n, 120); },
      ]) { const bad = Buffer.from(module); mutate(bad);
        assert.throws(() => decodeDammReserveTemporalModuleV3(bad, plan.liveAfterSimulation!.sourceRings[0] as any)); }

      console.log("N122_VECTOR " + JSON.stringify({ moduleHex: Buffer.from(module).toString("hex"),
        contextHashHex: Buffer.from(decoded.dammReserveTail.contextHash).toString("hex"), contextPreimageHex: v3ContextPreimage!.toString("hex"),
        modulePda: plan.mixedBounded.preparedTail[2]!.address.toBase58(), provenanceHex: Buffer.from(plan.mixedBounded.provenance).toString("hex") }));
    }
    assert.deepEqual(plan.liveAfterSimulation.twap, plan.liveBeforeBuild.twap);
    assert.equal(captureAuthenticatedMimirLiveRefreshPlan(plan).proof.mode, "mixedBounded");
    const { captureAuthenticatedMimirMixedBoundedPlanForSigning } = await import("../src/liveRefresh.js");
    const signed = captureAuthenticatedMimirMixedBoundedPlanForSigning(plan, envelope.clock);
    assert.equal(signed.proof.mode, "mixedBounded");
    const identities = signed.sourceApprovalIdentities;
    assert.deepEqual(identities.map(row => row.sourceIndex), plan.accounts.sourceAccounts.map(row => row.sourceIndex));
    assert.deepEqual(identities.map(row => row.sourceIndex), identities.map((_, index) => index));
    for (const row of identities) {
      assert.deepEqual(row.inputs.slice(0, 2).map(input => input[0]), ["source-config", "source-ring"]);
      assert.ok(row.inputs.length > 2 && row.inputs.every(input => input.length === 4));
      if (row.adapterType === 2 || row.adapterType === 7)
        assert.equal(row.temporalPolicies.length, 1);
      else assert.equal(row.temporalPolicies.length, 0);
      if (row.adapterType === 2 || row.adapterType === 7 || row.adapterType === 3 || row.adapterType === 0 && row.adapterVersion === 0) {
        assert.equal(row.generationPolicies.length, 1);
        assert.equal(row.generationPolicies[0]![3], "canonical-option");
      } else assert.equal(row.generationPolicies.length, 0);
    }
    for (const row of identities.filter(row => row.adapterType === 3)) {
      assert.deepEqual(row.generationPolicies[0]!.slice(0, 3).map(String), ["LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo", "HZcJwcJ2njPDxZtpPoKnF8v2w9QAx2rS7TdJPSRkbEhu", "423977638"]);
      assert.equal(row.generationPolicies[0]![5]?.[0], 423977638n);
      assert.ok(row.inputs.some(input => input[0] === "source-program-data"));
    }
    if (plan.mixedBounded.sourceKinds.includes(7))
      assert.ok(identities.some(row => row.generationPolicies[0]?.[5] !== null));
    lastSourceApprovalIdentities = identities;
    if (options.clmmClock?.token2022 && options.clmmClock.expiry === 1170n) {
      const beforeExpiry = Uint8Array.from(envelope.clock.data), v = new DataView(beforeExpiry.buffer);
      v.setBigInt64(32, 1164n, true);
      assert.equal(captureAuthenticatedMimirMixedBoundedPlanForSigning(plan, { ...envelope.clock, data: beforeExpiry }).proof.mode, "mixedBounded");
      let signingCalls = 0;
      const signingFunction = () => { signingCalls++; };
      v.setBigInt64(32, 1165n, true);
      if (options.execution) assert.equal(captureAuthenticatedMimirMixedBoundedPlanForSigning(plan, { ...envelope.clock, data: beforeExpiry }).proof.mode,
        "mixedBounded", "preparation multiplier transition is not a signed-witness expiry in execution mode");
      else {
      assert.throws(() => { captureAuthenticatedMimirMixedBoundedPlanForSigning(plan, { ...envelope.clock, data: beforeExpiry });
        signingFunction(); }, /Refresh mixed preparation/);
      assert.equal(signingCalls, 0);
      }
    }
    if (options.clmmClock?.executed === 1249n) {
      let signingCalls = 0;
      const signingFunction = () => { signingCalls++; };
      const cutoffClock = Uint8Array.from(envelope.clock.data);
      new DataView(cutoffClock.buffer).setBigInt64(32, 1250n, true);
      assert.throws(() => { captureAuthenticatedMimirMixedBoundedPlanForSigning(plan, { ...envelope.clock, data: cutoffClock });
        signingFunction(); }, /Refresh mixed preparation/);
      assert.equal(signingCalls, 0);
      assert.ok(plan.liveAfterSimulation.twap.revision > 0n);
      assert.deepEqual(Buffer.from(post.get(first.pdas.twap[0])!.data), Buffer.from(rows.get(first.pdas.twap[0])!.data));
    }
    const expiredClock = Uint8Array.from(envelope.clock.data); const clockView = new DataView(expiredClock.buffer);
    clockView.setBigInt64(32, clockView.getBigInt64(32, true) + 61n, true);
    if (options.execution && plan.mixedBounded.sourceKinds.every(kind => kind <= 3))
      assert.equal(captureAuthenticatedMimirMixedBoundedPlanForSigning(plan, { ...envelope.clock, data: expiredClock }).proof.mode, "mixedBounded",
        "preparation endpoint age is not a signed-witness expiry in execution mode");
    else assert.throws(() => captureAuthenticatedMimirMixedBoundedPlanForSigning(plan, { ...envelope.clock, data: expiredClock }), /Refresh mixed preparation/);
    await assert.rejects(async () => captureAuthenticatedMimirLiveRefreshPlan({ ...plan }), /Unauthenticated/);
    return envelope;
  }
  const scalar = envelope.plans[0] as MimirTwapLiveRefreshPlan;
  assert.equal(scalar.accounts.sourceAccounts.length,3);
  assert.deepEqual(scalar.instructions.map(ix=>ix.data[0]),[77,77,77,60]);
  assert.equal(scalar.liveAfterSimulation!.twap.sourceMask,3n);
  assert.deepEqual(scalar.proof.actualPostRevisions,{twapRevision:1n,snapshotRevision:2n});
  assert.equal(scalar.expected.expectedNewTwapRevision,1n);
  assert.equal(scalar.expected.expectedNewSnapshotRevision,2n);
  assert.equal(scalar.bridge!.acceptedMimirTwapRevision,1n);
  assert.ok(envelope.plans.every(plan=>plan.liveBeforeBuild.clockSlot===contextSlot));
  return envelope;
}
await correctedMultiEnvelope();
await correctedMultiEnvelope({noop:true});
await correctedMultiEnvelope({mixed:true});
await correctedMultiEnvelope({staleSource:true});
await assert.rejects(correctedMultiEnvelope({quorum:3}),/DispersionTooWide/);
await assert.rejects(correctedMultiEnvelope({noop:true,changed:true}),/InvalidMimirMultiSourceRefreshCohort/);
await assert.rejects(correctedMultiEnvelope({corruptOwner:true}),/InvalidMimirMultiSourceRefreshCohort/);
await assert.rejects(correctedMultiEnvelope({corruptRoot:true}),/InvalidMimirMultiSourceRefreshCohort/);
await assert.rejects(correctedMultiEnvelope({noop:true,changedSnapshot:true}),/InvalidMimirMultiSourceRefreshCohort/);
await assert.rejects(correctedMultiEnvelope({noop:true,expired:true}),/InvalidMimirMultiSourceRefreshCohort/);
await assert.rejects(correctedMultiEnvelope({mixed:true,missingPool:true}),/MimirExistingPoolAccountMissing/);
console.log("N80 full-envelope corrections: 4 positive / 7 negative fixtures passed");
for (const routeable of [false, true]) for (const [v1, bounded] of [[false, false], [false, true], [true, false]] as const)
  await correctedMultiEnvelope({ bounded, staleSource: v1, dlmm: { routeable, v1 } });
await assert.rejects(correctedMultiEnvelope({ staleSource: true, dlmm: { routeable: true, v1: true, v0Domain: true } }), /InvalidMimirMultiSourceRefreshCohort/);
await assert.rejects(correctedMultiEnvelope({ corruptRoot: true, dlmm: { routeable: true, v1: false } }), /InvalidMimirMultiSourceRefreshCohort/);
dlmmThreeBinFixture = false; dlmmUnitScaledMint = false;
console.log("existing-feed DLMM direct/routeable x V0/V1 x ordinary/mixed-bounded resolved through discovery; V0-domain and root negatives");
await correctedMultiEnvelope({ bounded: true });
assert.equal(lastF1.recordEligible, true);
await correctedMultiEnvelope({ bounded: true, requireFrontierRecordEligible: true });
for (const boundedNegative of ["context", "generation", "module", "clock", "price", "cap", "cas", "stale61", "span119", "warming"] as const)
  await assert.rejects(correctedMultiEnvelope({ bounded: true, boundedNegative }));
console.log("N103 real public N77+83 verifier/WeakMap: quiet DAMM+CPMM finite6666, unchanged TWAP; 10 negatives (offline account poststate; native/UI unproved)");

for (const [prepared, executed] of [[1136n, 1137n], [1150n, 1151n]] as const) {
  await correctedMultiEnvelope({ bounded: true, clmmClock: { prepared, executed } });
  await correctedMultiEnvelope({ bounded: true, clmmClock: { prepared, executed, token2022: true } });
}
await correctedMultiEnvelope({ bounded: true, clmmClock: { prepared: 1323n, executed: 1324n }, historicalTwap: true });
await assert.rejects(correctedMultiEnvelope({ bounded: true, clmmClock: { prepared: 1323n, executed: 1330n } }), /InvalidMixedNativeOpening/);
await correctedMultiEnvelope({ mixedPredecessor: true });
await correctedMultiEnvelope({ bounded: true, clmmClock: { prepared: 1150n, executed: 1151n, token2022: true, expiry: 1170n } });
for (const wrongBinding of ["mint", "base", "multiplier"] as const)
  await assert.rejects(correctedMultiEnvelope({ bounded: true, clmmClock: { prepared: 1150n, executed: 1151n,
    token2022: true, expiry: 1170n, wrongBinding } }), /InvalidMimirMultiSourceRefreshCohort/);
for (const clmmClock of [{ prepared: 1136n, executed: 1137n }, { prepared: 1150n, executed: 1151n, token2022: true },
  { prepared: 1150n, executed: 1151n, token2022: true, expiry: 1170n }])
  await correctedMultiEnvelope({ bounded: true, clmmClock, execution: true });
await correctedMultiEnvelope({ bounded: true, clmmClock: { prepared: 1150n, executed: 1151n, token2022: true }, execution: true, nativeWrite: true });
for (const nativeVault of [0, 32] as const) await assert.rejects(correctedMultiEnvelope({ bounded: true, clmmClock: { prepared: 1136n, executed: 1137n }, execution: true, nativeVault }),
  /InvalidMimirMultiSourceRefreshCohort/);
{
  const identities = async (options: Parameters<typeof correctedMultiEnvelope>[0]) => {
    await correctedMultiEnvelope(options); return lastSourceApprovalIdentities as any[]; };
  const execution3 = { bounded: true, clmmClock: { prepared: 1150n, executed: 1151n, token2022: true }, execution: true } as const;
  const three = await identities(execution3);
  assert.equal(three.length, 3);
  assert.deepEqual(await identities({ ...execution3, nativeWrite: true }), three);
  const four = await identities({ bounded: true });
  assert.deepEqual(four.map(row => row.adapterType), [0, 0, 7, 2]);
  assert.deepEqual(await identities({ bounded: true, clmmClock: { prepared: 1136n, executed: 1137n } }),
    await identities({ bounded: true, clmmClock: { prepared: 1150n, executed: 1151n } }));
  const upgraded = await identities({ bounded: true, cpmmUpgradeAuthority: true });
  assert.notDeepEqual(upgraded, four);
  assert.deepEqual(upgraded.map(row => row.inputs), four.map(row => row.inputs));
  console.log("N455 source approval identities: 3/4-source complete+ordered, native-byte stable, generation-sensitive");
}
await assert.rejects(correctedMultiEnvelope({ bounded: true, clmmClock: { prepared: 1150n, executed: 1151n, token2022: true }, nativeWrite: true }),
  (error: any) => error?.details?.reason === "source-drift" || /source-drift/.test(String(error?.message)));
{
  const all = { bounded: true, clmmClock: { prepared: 1150n, executed: 1151n, token2022: true }, nativeWriteAll: true } as const;
  await correctedMultiEnvelope({ ...all, execution: true });
  await assert.rejects(correctedMultiEnvelope(all), (error: any) => error?.reason === "source-drift" || error?.details?.reason === "source-drift");
  await assert.rejects(correctedMultiEnvelope({ ...all, execution: true, nativeOwner: true }), /InvalidMimirMultiSourceRefreshCohort/);
}
await assert.rejects(correctedMultiEnvelope({ execution: true }), (error: any) => error?.code === "MimirExecutionOpeningUnsupported" && error.details.stage === "request");
{
  const { MimirBetaSimulationError } = await import("../src/beta/errors.js");
  const n54 = { bounded: true, clmmClock: { prepared: 1150n, executed: 1151n, token2022: true }, nativeWrite: true, execution54: true } as const;
  await assert.rejects(correctedMultiEnvelope({ ...n54, execution: true }),
    (error: unknown) => error instanceof MimirBetaSimulationError && error.customCode === 54 && error.logs.length === 2);
  await assert.rejects(correctedMultiEnvelope(n54), (error: any) => error?.code === "PREPARATION_STALE" && error.reason === "source-drift" && error.retryable === true);
  await assert.rejects(correctedMultiEnvelope({ bounded: true, clmmClock: { prepared: 1136n, executed: 1137n }, execution: true, codecRefusal: true }),
    (error: any) => error?.code === "MimirExecutionOpeningUnsupported" && error.details.stage === "simulation" &&
      error.details.reason === "publisher-rejected-execution-encoding" && error.details.programId !== undefined &&
      error.cause instanceof MimirBetaSimulationError && error.cause.customCode === 1);
  await assert.rejects(correctedMultiEnvelope({ bounded: true, execution: true, codecRefusal: true }),
    (error: unknown) => error instanceof MimirBetaSimulationError && error.code === "SIMULATION_FAILED" && error.customCode === 1);
}
console.log("N429 execution-opening CLMM: flagged empty 83 entries, tag77-bound producer tails, consumer-only preparedTail, no witness lease");
console.log("N110 public canonical CLMM static70/119 shifted Clock, selection/multiplier lifetime and binding negatives, historical-TWAP/mixed-to-native passed (offline poststate verifier)");

for (const reserveV3 of [1, 4] as const) {
  await correctedMultiEnvelope({ bounded: true, reserveV3, historicalTwap: true });
  for (const v3Negative of ["db", "dbDecrease", "version", "mode", "layout", "compounding", "anchorGeneration"] as const)
    await assert.rejects(correctedMultiEnvelope({ bounded: true, reserveV3, v3Negative }));
  for (const boundedNegative of ["context", "generation", "module", "stale61", "span119"] as const)
    await assert.rejects(correctedMultiEnvelope({ bounded: true, reserveV3, boundedNegative }));
}
console.log("N122 public kind6 N1/N4 preparation/capture/provenance and rejection table passed (offline mocked poststates; native/UI unproved)");

for (const reserveV3 of [1, 4] as const) {
  await assert.rejects(correctedMultiEnvelope({ bounded: true, reserveV3, boundedNegative: "warming" }), (error: unknown) => {
    assert.ok(error instanceof MimirMixedBoundedWarmingError);
    const source = error.sources.find(row => row.sourceIndex === (reserveV3 === 1 ? 0 : 2))!;
    assert.equal(source.readyAtUnixTs! - source.committedAnchorUnixTs!, 195n);
    assert.ok(source.committedAnchorUnixTs !== null); assert.equal(error.refreshOnlyInstructions.length, reserveV3);
    return true;
  });
}
await assert.rejects(correctedMultiEnvelope({ bounded: true, ordinaryCpmmSplit: true }), (error: unknown) => {
  assert.ok(error instanceof MimirCpmmNativeObservationUnavailableError);
  assert.equal(error.sourceIndex, 3); assert.equal(error.lastUpdateTimestamp - error.latestEntryTimestamp, 2n);
  return true;
});
await assert.rejects(correctedMultiEnvelope({ bounded: true, clmmClock: { prepared: 1150n, executed: 1151n },
  boundedNegative: "warming", simulationErr: true }), (error: unknown) => {
  assert.ok(error instanceof MimirMixedBoundedWarmingError);
  assert.ok(error.sources.length > 0 && error.refreshOnlyInstructions.length > 0);
  assert.ok(error.refreshOnlyInstructions.every(ix => ix.data[0] === 77));
  return true;
});
{
  const dlmm = { routeable: false, v1: false };
  const { MimirBetaSimulationError } = await import("../src/beta/errors.js");
  const idle = await correctedMultiEnvelope({ bounded: true, dlmm, idleDlmm: true });
  assert.equal(idle.plans[0]!.instructions[1]!.keys.length, 11);
  await assert.rejects(correctedMultiEnvelope({ bounded: true, dlmm, idleDlmm: true, simulationErr: true }),
    (error: unknown) => error instanceof MimirBetaSimulationError && error.customCode === 15 && error.instructionIndex === 4);
  await assert.rejects(correctedMultiEnvelope({ bounded: true, dlmm: { routeable: false, v1: true }, idleDlmm: true }), /stale-oracle/);
}
console.log("idle DLMM V0 falls back to authenticated spot77/kind0; insufficient support stays a typed simulation refusal");
console.log("mixed warming with a native opening: failed 83 simulation maps to refresh-only warming error");

// Fresh native CPMM selects kind 2 with the 12-account tag77 prefix; quiet CPMM keeps kind 5 with 15 accounts.
{
  const { getCompiledTransactionMessageDecoder } = await import("@solana/transaction-messages");
  const { getTransactionDecoder } = await import("@solana/transactions");
  const prefixCounts = async (options: Parameters<typeof correctedMultiEnvelope>[0]) => {
    let wire: string | undefined, failure: unknown;
    await correctedMultiEnvelope({ ...options, onSimulate: value => { wire = value; } }).catch(error => { failure = error; });
    const message = getCompiledTransactionMessageDecoder().decode(getTransactionDecoder().decode(Buffer.from(wire!, "base64")).messageBytes);
    if (message.version !== 1) throw new Error("expected Transaction v1");
    const ixs = message.instructionPayloads.map(ix => ({ accountKeyIndexes: ix.instructionAccountIndices, data: ix.instructionData }));
    const { proofs } = decodeRefreshClassicMixedBoundedSnapshotV1Data(Buffer.from(ixs.at(-1)!.data));
    return { failure, counts: ixs.map(ix => ix.accountKeyIndexes.length), tags: ixs.map(ix => ix.data[0]), kinds: proofs.map(proof => proof.kind), proofs };
  };
  const { decodeRefreshClassicMixedBoundedSnapshotV1Data } = await import("../src/instructions.js");
  const quiet = await prefixCounts({ bounded: true });
  assert.equal(quiet.failure, undefined); assert.deepEqual(quiet.tags, [77, 77, 77, 77, 83]);
  assert.equal(quiet.kinds[3], 5); assert.equal(quiet.counts[3], 15);
  for (const freshCpmm of ["module", "absent"] as const) {
    const fresh = await prefixCounts({ bounded: true, freshCpmm });
    assert.equal(fresh.failure, undefined);
    assert.deepEqual(fresh.tags, [77, 77, 77, 77, 83]); assert.equal(fresh.kinds[3], 2); assert.equal(fresh.counts[3], 12);
    assert.deepEqual(fresh.proofs[3], { kind: 2, openingMode: "execution" }); assert.deepEqual(fresh.proofs.slice(0, 3).map(p => "openingMode" in p), [false, false, false]);
  }
}
// Scalar refresh over the same cohort: the CPMM ring (adapter 2) is the only NATIVE_BOUNDED post-ring, with a valid V2 opening.
// Without the scalar guard this cohort fails later with InvalidMimirNativeSourceObservation instead.
await assert.rejects(correctedMultiEnvelope({ bounded: true, freshCpmm: "module", scalarFresh: true, historicalTwap: true }),
  /InvalidMimirMultiSourceRefreshCohort/);
{
  const tags: number[][] = [];
  const plan = (await correctedMultiEnvelope({ bounded: true, kind5NotReady: true, onSimulate: (wire) => {
    const message = getCompiledTransactionMessageDecoder().decode(Buffer.from(wire, "base64")) as any;
    tags.push(message.instructionPayloads.map((ix: any) => ix.instructionData[0]));
  } })).plans[0] as any;
  assert.equal(plan.semantics, "mixedDegraded");
  assert.deepEqual(tags.at(-1)!.filter((tag) => tag === 77 || tag === 83), [77, 77, 77, 77, 83]);
  assert.equal(plan.degraded.liveness.conditionFlags, 256); assert.equal(plan.degraded.liveness.conditionedSources, 8);
  assert.equal(plan.degraded.liveness.powersMask, 0);
  assert.deepEqual(plan.warming.map((entry: any) => entry.sourceIndex), [3]);
  assert.equal(plan.warming[0].readyAtUnixTs - plan.warming[0].committedAnchorUnixTs, 120n);
  const recovery = getMimirWarmingRecovery(plan)!;
  assert.equal(recovery.reason, "warming"); assert.ok(recovery.refreshOnlyInstructions.every((ix) => ix.data[0] === 77));
  console.log("D-02 kind-5 prefix reset: typed NotReady DEGRADED bundle authenticated from the post-simulation module");
}
{
  const plan = (await correctedMultiEnvelope({ bounded: true, clmmClock: { prepared: 1150n, executed: 1151n }, cpmmWarming: true })).plans[0] as any;
  assert.equal(plan.semantics, "mixedDegraded");
  assert.deepEqual(plan.proof.sourceKinds, [1, 0, 4, 5]);
  assert.equal(plan.degraded.liveness.conditionFlags, 256); assert.equal(plan.degraded.liveness.conditionedSources, 8);
  assert.deepEqual(plan.warming.map((entry: any) => entry.sourceIndex), [3]);
  assert.equal(plan.warming[0].readyAtUnixTs - plan.warming[0].committedAnchorUnixTs, 120n); assert.equal(plan.warming[0].readyAtUnixTs, 1152n);
  assert.ok(getMimirWarmingRecovery(plan)!.refreshOnlyInstructions.every((ix) => ix.data[0] === 77));
  console.log("r9 partial warm-up: ready sources plus a kind-5 warming CPMM return the NotReady DEGRADED plan");
}
for (const span of [120n, 195n]) {
  const plan = (await correctedMultiEnvelope({ bounded: true, clmmClock: { prepared: 1150n, executed: 1151n }, cpmmReadySpan: span })).plans[0] as any;
  assert.equal(plan.semantics, "mixedBounded");
}
await assert.rejects(correctedMultiEnvelope({ bounded: true, clmmClock: { prepared: 1150n, executed: 1151n }, cpmmReadySpan: 119n }),
  /InvalidSourceTemporalModule/);
console.log("kind-5 readiness follows the 120 s module duration: 119 refused, 120/195 ready plan mixedBounded");
console.log("CPMM prefix layout follows the selected proof (kind2 12 / kind5 15 accounts); scalar refuses NATIVE_BOUNDED post-rings");

// Existing-feed all-DLMM-V1 mixed-bounded: DIRECT/ROUTEABLE committed roots, V0-domain/root negatives, zero-match refusal before simulation.

for (const routeable of [false, true]) {
  await correctedMultiEnvelope({ bounded: true, dlmm: { routeable, v1: true } });
  if (!routeable) {
    const { MIMIR_COND } = await import("../src/liveness.js");
    const conditioned = (await correctedMultiEnvelope({ bounded: true, dlmm: { routeable, v1: true }, pausedProbe: "degraded" })).plans[0] as any;
    assert.equal(conditioned.semantics, "mixedDegraded"); assert.equal(conditioned.bridge, undefined);
    assert.deepEqual(conditioned.instructions.map((ix: any) => ix.data[0]), [77, 77, 77, 83]);
    assert.ok(conditioned.degraded.liveness.conditionFlags & MIMIR_COND.PAUSED); assert.equal(conditioned.degraded.liveness.conditionedSources, 7);
    assert.equal(conditioned.degraded.liveness.priceState, 1); assert.equal(conditioned.degraded.form, "carried");
    assert.deepEqual(conditioned.proof.sourceKinds, [3, 3, 3]);
    await assert.rejects(correctedMultiEnvelope({ bounded: true, dlmm: { routeable, v1: true }, pausedProbe: "fresh" }));
    const economic = (await correctedMultiEnvelope({ bounded: true, dlmm: { routeable, v1: true }, economicEmptyBin: true })).plans[0] as any;
    assert.equal(economic.semantics, "mixedDegraded");
    assert.deepEqual(economic.instructions.map((ix: any) => ix.data[0]), [77, 77, 77, 83]);
    assert.ok(economic.degraded.liveness.conditionFlags & MIMIR_COND.DEPTH_BELOW_FLOOR);
    assert.deepEqual(economic.proof.sourceKinds, [3, 3, 3]);
    console.log("D-02 canonical conditioned DLMM-V1 preparation returns [77,77,77,83] with the predicted DEGRADED post-image; a FRESH post-image is refused");
  }
  const execution = await correctedMultiEnvelope({ bounded: true, dlmm: { routeable, v1: true }, execution: true });
  const plan = execution.plans[0] as any, ix = plan.instructions.at(-1)!;
  assert.deepEqual([...ix.data.subarray(92)], [0x83, 0, 0, 0x83, 0, 0, 0x83, 0, 0]);
  assert.equal(ix.keys.length, 5 + 6 + 15);
  for (const row of plan.mixedBounded.executionNativeTail) {
    const tag77 = plan.instructions[row.sourceIndex].keys, b = routeable ? 3 : 1;
    assert.deepEqual(row.accounts.map((value: PublicKey) => value.toBase58()), [8, 10 + b, 11 + b, 12 + b, 9].map(position => tag77[position].pubkey.toBase58()));
    assert.equal(row.accounts[2].toBase58(), "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo");
  }
  console.log("N271 DLMM V1 mixed-bounded PASS variant=" + (routeable ? "ROUTEABLE" : "DIRECT"));
}
// Initial-only ProgramData authority forgery rejects; coherent generation changes remain valid.
{
  const dlmm = { bounded: true, dlmm: { routeable: false, v1: true }, execution: true } as const;
  await assert.rejects(correctedMultiEnvelope({ ...dlmm, dlmmUpgradeAuthority: "before" }), /InvalidMimirMultiSourceRefreshCohort/);
  await correctedMultiEnvelope({ ...dlmm, dlmmUpgradeAuthority: "all" });
  assert.equal(lastSourceApprovalIdentities[0]!.generationPolicies[0]![5]![1]?.toBase58(), new PublicKey(new Uint8Array(32).fill(7)).toBase58());
  console.log("initial-only authority forgery rejected; coherent DLMM authority change captured");
}
await assert.rejects(correctedMultiEnvelope({ bounded: true, dlmm: { routeable: true, v1: true, v0Domain: true } }), /InvalidMimirMultiSourceRefreshCohort/);
await assert.rejects(correctedMultiEnvelope({ bounded: true, corruptRoot: true, dlmm: { routeable: true, v1: true } }), /InvalidMimirMultiSourceRefreshCohort/);
console.log("N271 DLMM V1 mixed-bounded V0-domain/root negatives PASS");

let zeroMatchSimulations = 0;
await assert.rejects(correctedMultiEnvelope({ bounded: true, unmatchedRoot: true, dlmm: { routeable: true, v1: true }, onSimulate: () => { zeroMatchSimulations++; } }), (error: unknown) => {
  assert.ok(error instanceof Error);
  assert.equal((error as any).code, "PLAN_STALE");
  assert.equal(error.message, "PLAN_STALE:live-refresh Merkle roots or adapter mask changed");
  return true;
});
assert.equal(zeroMatchSimulations, 0);
console.log("N271 no authenticated variant: PLAN_STALE before simulation, no fallback PASS");

{
  const { mimirDammOnlyBColdWarming } = await import("../src/beta/live.js");
  const anchor = (unixTs: bigint) => ({ slot: 1n, unixTs, sqrtPrice: 1n, lpBCumulative: 0n, protocolBCumulative: 0n, permanentK: 1n });
  assert.deepEqual(mimirDammOnlyBColdWarming(null, 1_000n), { remainingWarmupSeconds: null });
  assert.deepEqual(mimirDammOnlyBColdWarming({ anchor: anchor(1_000n), pendingAnchor: null, publication: null }, 1_000n), { remainingWarmupSeconds: 120n });
  assert.deepEqual(mimirDammOnlyBColdWarming({ anchor: anchor(1_000n), pendingAnchor: null, publication: null }, 1_119n), { remainingWarmupSeconds: 1n });
  assert.equal(mimirDammOnlyBColdWarming({ anchor: anchor(1_000n), pendingAnchor: null, publication: null }, 1_120n), null);
  assert.deepEqual(mimirDammOnlyBColdWarming({ anchor: anchor(900n), pendingAnchor: anchor(1_000n), publication: null }, 1_060n), { remainingWarmupSeconds: 60n });
  assert.equal(mimirDammOnlyBColdWarming({ anchor: anchor(1_000n), pendingAnchor: null, publication: {} as any }, 1_001n), null);
  console.log("N1047 cold strong OnlyB: warming before tag 82, remaining warmup, ready at 120 s PASS");
}

// Strong OnlyB authenticates the planning Clock (owner, executable, layout, slot, time) before any warmup decision or simulation.
{
  const programId = account(5).owner, slot = 1_000n, sysvar = "Sysvar1111111111111111111111111111111111111" as Address;
  const CLOCK_ADDRESS = "SysvarC1ock11111111111111111111111111111111" as Address;
  const addr = (byte: number) => bytesAddress(Uint8Array.from({ length: 32 }, (_, index) => index === 0 ? byte : 1));
  const clockData = (clockSlot: bigint, unix: bigint, length = 40) => {
    const data = new Uint8Array(length); const view = new DataView(data.buffer);
    if (length >= 40) { view.setBigUint64(0, clockSlot, true); view.setBigInt64(32, unix, true); }
    return data;
  };
  const cases: [string, ReturnType<typeof account> | null][] = [
    ["owner", { address: CLOCK_ADDRESS, owner: programId, executable: false, data: clockData(slot, 1_120n) }],
    ["executable", { address: CLOCK_ADDRESS, owner: sysvar, executable: true, data: clockData(slot, 1_120n) }],
    ["slot", { address: CLOCK_ADDRESS, owner: sysvar, executable: false, data: clockData(slot - 1n, 1_120n) }],
    ["negative", { address: CLOCK_ADDRESS, owner: sysvar, executable: false, data: clockData(slot, -1n) }],
    ["length", { address: CLOCK_ADDRESS, owner: sysvar, executable: false, data: clockData(slot, 1_120n, 41) }],
    ["authentic", { address: CLOCK_ADDRESS, owner: sysvar, executable: false, data: clockData(slot, 1_120n) }],
  ];
  const pool = { pool: addr(201), baseMint: addr(202), quoteMint: addr(203), baseVault: addr(204), quoteVault: addr(205),
    observedSlot: slot - 1n, readPlan: { allAddresses: [], auxiliary: [] },
    creation: { adapterType: 7, adapterVersion: 0, staticAccounts: [{ role: "pool", address: addr(201) }] } } as unknown as MimirBetaEligiblePool;
  for (const [name, clock] of cases) {
    let simulations = 0;
    const rpc = {
      getMultipleAccounts: (keys: Address[]) => pending({ context: { slot: Number(slot) }, value: keys.map((key) => rpcValue(key === CLOCK_ADDRESS ? clock!
        : { address: key, owner: programId, executable: false, data: new Uint8Array(64) })) }),
      getLatestBlockhash: () => pending({ value: { blockhash, lastValidBlockHeight: 1_000_000_000 } }),
      simulateTransaction: () => { simulations++; throw new Error("must not simulate"); },
    };
    const error = await prepareMimirBetaMonoPoolRefreshEvidence({ deployment: { cluster: "localnet", mimirProgramId: programId },
      discovery: { revalidateSelectedPools: async () => ({ slot: slot - 1n, pools: [pool], freshPools: [pool] }) }, rpc } as any,
    { payer, pool, maxObservationAgeSlots: 150, maxTwapAgeSlots: 16, proofRequirement: "damm-onlyb-interval-v1", strongOnlyB: true })
      .then(() => null, (value: unknown) => value as Error);
    assert.equal(simulations, 0);
    if (name === "authentic") assert.doesNotMatch(String(error), /RPC_CONTEXT_MISMATCH/);
    else assert.match(String(error), /RPC_CONTEXT_MISMATCH:live-refresh cohort Clock is not authentic/, name);
  }
  console.log("N1062 strong OnlyB Clock: wrong owner/executable/slot/time/length fail closed before simulation PASS");
}

{
  const { mimirReadinessFromBuildError } = await import("../src/beta/refreshPlanner.js");
  const { MimirNativeObservationUnavailableError } = await import("../src/liveRefresh.js");
  let captured: any;
  await syntheticDlmmPlan(false, false, "meteora-dlmm", false, null, false, false, false, 1, 0n, 61, (value) => { captured = value; });
  const { rows, pool } = captured;
  const [oracle] = await deriveMimirBetaPda({ programId: rows.get(pool.pool).owner, seed: "oracle", values: [addressBytes(pool.pool)] });
  assert.ok(rows.delete(oracle));
  const rpc = {
    getAccountInfo: (key: Address) => pending({ context: { slot: Number(contextSlot - 1n) }, value: rows.has(key) ? rpcValue(rows.get(key)!) : null }),
    getMultipleAccounts: (keys: Address[]) => pending({ context: { slot: Number(contextSlot - 1n) },
      value: keys.map((key) => rows.has(key) ? rpcValue(rows.get(key)!) : null) }),
    getLatestBlockhash: () => pending({ value: { blockhash, lastValidBlockHeight: 1_000_000_000 } }),
    simulateTransaction: () => { throw new Error("missing oracle must not simulate"); },
  };
  const error = await buildMimirNativeMonoPoolLiveRefreshPlan({ deployment: { cluster: "localnet", mimirProgramId: account(5).owner },
    discovery: { revalidateSelectedPools: async () => ({ slot: contextSlot - 1n, pools: [pool], freshPools: [pool] }) }, rpc } as any,
  { payer, pool, maxObservationAgeSlots: 150, maxTwapAgeSlots: 16 }).then(() => null, (value: unknown) => value);
  assert.ok(error instanceof MimirNativeObservationUnavailableError, String(error));
  assert.equal(error.reason, "missing-oracle"); assert.equal(error.adapter, "meteora-dlmm"); assert.equal(error.sourceIndex, 0);
  assert.deepEqual(mimirReadinessFromBuildError(error, null), { state: "not-ready", reason: "native-missing-oracle", retryAfter: null,
    dependency: "dex-activity", sourceIndex: 0, evidence: { code: "MimirNativeObservationUnavailable" } });
  console.log("N1047 missing DLMM oracle: typed missing-oracle / dex-activity, not PLAN_STALE PASS");
}
