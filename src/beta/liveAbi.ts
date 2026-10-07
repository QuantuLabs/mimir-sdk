import type { Address } from "@solana/kit";
import { decodeMimirBrowserSourceRingV1,
  decodeMimirBrowserDammReserveTemporalModuleV3, decodeMimirBrowserSourceTemporalModuleV1 } from "../internal/nativeMonoRefreshCore.js";
import { mixedExecutionNativeTag77Positions } from "../internal/mixedExecutionTail.js";
import { mimirExecutableGenerationPins, type MimirGenerationCluster } from "../internal/nativeMonoRefreshCore.js";
import { MIMIR_SAMPLED_SOURCE_ADAPTERS, type MimirSampledReadinessStatus } from "../internal/sampledTemporalCore.js";
import { deriveMimirBetaClassicFeedId, deriveMimirBetaFeedPdas, deriveMimirBetaPda, mimirBetaHashv } from "./abi.js";
import { MIMIR_CURRENT_POINT_PROOF_KIND, mimirTemporalModeFromSourceFlags, type MimirTemporalMode } from "../internal/currentPointCore.js";
import { addressBytes, bytesAddress, bytesEqual, isZeroBytes, utf8 } from "./bytes.js";
import { MIMIR_BETA_SYSTEM_PROGRAM_ID } from "./deployment.js";
import { betaError } from "./errors.js";
import { sourceAdapterSupportsVersion, type MimirBetaAdapterType, type MimirBetaAdapterVersion, type MimirBetaInstruction } from "./types.js";

const SYSVAR_INSTRUCTIONS_ID = "Sysvar1nstructions1111111111111111111111111" as Address;

const U64_MAX = (1n << 64n) - 1n;
const M01_PRICE_MAX_X64 = ((1n << 128n) - 1n) / 300n;
const MAGIC = { feed: "MIMIRCFG", plan: "MIMIRPLN", source: "MIMIRSRC", ring: "MIMIRRNG" } as const;
const FEED = { feedId: 16, baseMint: 48, quoteMint: 80, priceExponent: 112, riskTier: 116, lifecycleState: 117,
  baseDecimals: 118, quoteDecimals: 119, minSourceCount: 120, minVenueCount: 121, minCorrelationGroupCount: 122,
  minCoverageRatioBps: 124, maxConfidenceBps: 126, maxDispersionBps: 128, maxSnapshotAgeSlots: 130,
  maxSourceActivityAgeSlots: 132, sourceSetHash: 136, defaultSourcingPlan: 168, fallbackSourcingPlan: 200,
  anchorPolicyHash: 232, nativeExceptionHash: 264, feedConfigRevision: 296, registryEpoch: 304, bump: 312,
  identityAsset: 320 } as const;
const PLAN = { feedId: 16, planId: 48, planVersion: 50, profile: 52, status: 53, riskTier: 54, minSources: 55,
  minVenues: 56, minCorrelationGroups: 57, maxDispersionBps: 58, maxSourceActivityAgeSlots: 60, priceExponent: 64,
  baseMint: 68, quoteMint: 100, sourceSetHash: 132, accountsHash: 164, planHash: 196, twapState: 228,
  anchorPolicyHash: 260, adapterMask: 292, bump: 300, hashSchemeVersion: 301, ringVersion: 302,
  accountsBindingVersion: 304, reservedTail: 305 } as const;
const SOURCE = { feedId: 16, sourceIndex: 48, adapterType: 49, status: 50, direction: 51, adapterVersion: 52,
  venueGroup: 54, operatorGroup: 56, liquidityOwnerGroup: 58, routeCorrelationGroup: 60, quoteAssetGroup: 62,
  bridgeOrWrapperGroup: 64, oracleSourceClass: 66, upgradeAuthorityGroup: 68, maxSourceWeightBps: 70,
  minLiquidityNative: 72, minDepthTo50BpsNative: 88, programId: 104, poolOrMarket: 136, baseVault: 168,
  quoteVault: 200, baseMint: 232, quoteMint: 264, tokenProgram: 296, vaultAuthority: 328,
  sourceConfigRevision: 360, sourceSetRevision: 368, bump: 376 } as const;
const RING = { feedId: 16, sourceIndex: 48, status: 49, ringVersion: 50, adapterType: 52, observationKind: 53,
  sampleCount: 54, capacity: 56, head: 58, minSlotGap: 60, newestSlot: 64, oldestSlot: 72, lastActivitySlot: 80,
  lastPriceX64: 88, lastConfidenceBps: 104, lastSpreadBps: 106, lastDepthTo50BpsNative: 112,
  lastLiquidityNative: 128, cumulativePriceX64: 144, cumulativeSlotDelta: 160, sourceConfigRevision: 168,
  sourceSetRevision: 176, lastObservationHash: 184, sourceConfig: 216, poolOrMarket: 248, selectedPlanHash: 280,
  bump: 312, lastEconLossFloorNative: 320, lastCapitalRequiredFloorNative: 336, lastFeeRatePpm: 352,
  econLossBandBps: 360, sourceWeightBps: 362, routeCorrelationGroup: 364, capModelFlags: 366, feeSource: 368,
  windowFlags: 369, activeMaxConfidenceBps: 370, activeMaxSpreadBps: 372, activeCapModelFlags: 374,
  completedMaxConfidenceBps: 376, completedMaxSpreadBps: 378, completedCapModelFlags: 380, v1Reserved: 382,
  activeMinDepthTo50BpsNative: 384, activeMinLiquidityNative: 400, activeMinEconLossFloorNative: 416,
  activeMinCapitalRequiredFloorNative: 432, completedEndSlot: 448, completedActivitySlot: 456,
  completedPriceX64: 464, completedMinDepthTo50BpsNative: 480, completedMinLiquidityNative: 496,
  completedMinEconLossFloorNative: 512, completedMinCapitalRequiredFloorNative: 528 } as const;

const view = (data: Uint8Array) => new DataView(data.buffer, data.byteOffset, data.byteLength);
const bytes = (data: Uint8Array, offset: number) => Uint8Array.from(data.subarray(offset, offset + 32));
const u16 = (data: Uint8Array, offset: number) => view(data).getUint16(offset, true);
const i32 = (data: Uint8Array, offset: number) => view(data).getInt32(offset, true);
const u64 = (data: Uint8Array, offset: number) => view(data).getBigUint64(offset, true);
const u128 = (data: Uint8Array, offset: number) => u64(data, offset) | (u64(data, offset + 8) << 64n);
const le16 = (value: number) => Uint8Array.of(value, value >> 8);
const le32 = (value: number) => { const out = new Uint8Array(4); new DataView(out.buffer).setInt32(0, value, true); return out; };
const le64 = (value: bigint) => { const out = new Uint8Array(8); new DataView(out.buffer).setBigUint64(0, value, true); return out; };
const magic = (data: Uint8Array, value: string) => bytesEqual(data.subarray(0, 8), utf8(value));
const knownAdapter = (value: number) => Number.isInteger(value) && value >= 0 && value <= 7;

function header(data: Uint8Array, length: number, value: string, version: number, headerLength: number): void {
  if (!(data instanceof Uint8Array) || data.length !== length || !magic(data, value) || u16(data, 8) !== version || u16(data, 10) !== headerLength) {
    throw new Error("InvalidAccountData");
  }
}

export function decodeMimirBetaLiveFeed(data: Uint8Array) {
  header(data, 352, MAGIC.feed, 1, 352);
  const decoded = { feedId: bytes(data, FEED.feedId), baseMint: bytes(data, FEED.baseMint), quoteMint: bytes(data, FEED.quoteMint),
    priceExponent: i32(data, FEED.priceExponent), riskTier: data[FEED.riskTier]!, lifecycleState: data[FEED.lifecycleState]!,
    baseDecimals: data[FEED.baseDecimals]!, quoteDecimals: data[FEED.quoteDecimals]!, minSourceCount: data[FEED.minSourceCount]!,
    minVenueCount: data[FEED.minVenueCount]!, minCorrelationGroupCount: data[FEED.minCorrelationGroupCount]!,
    minCoverageRatioBps: u16(data, FEED.minCoverageRatioBps), maxConfidenceBps: u16(data, FEED.maxConfidenceBps),
    maxDispersionBps: u16(data, FEED.maxDispersionBps), maxSnapshotAgeSlots: u16(data, FEED.maxSnapshotAgeSlots),
    maxSourceActivityAgeSlots: u16(data, FEED.maxSourceActivityAgeSlots), sourceSetHash: bytes(data, FEED.sourceSetHash),
    defaultSourcingPlan: bytes(data, FEED.defaultSourcingPlan), fallbackSourcingPlan: bytes(data, FEED.fallbackSourcingPlan),
    anchorPolicyHash: bytes(data, FEED.anchorPolicyHash), nativeExceptionHash: bytes(data, FEED.nativeExceptionHash),
    feedConfigRevision: u64(data, FEED.feedConfigRevision), registryEpoch: u64(data, FEED.registryEpoch), bump: data[FEED.bump]!,
    identityAsset: bytes(data, FEED.identityAsset) };
  if (decoded.riskTier > 3 || decoded.lifecycleState > 7 || isZeroBytes(decoded.baseMint) || isZeroBytes(decoded.quoteMint) ||
      bytesEqual(decoded.baseMint, decoded.quoteMint) || decoded.minCoverageRatioBps > 10_000 || decoded.maxConfidenceBps > 10_000 ||
      decoded.maxDispersionBps > 10_000 || isZeroBytes(decoded.identityAsset)) throw new Error("InvalidLifecycleFeedConfig");
  return decoded;
}

export async function decodeMimirBetaLivePlan(data: Uint8Array) {
  header(data, 320, MAGIC.plan, 0, 320);
  const decoded = { feedId: bytes(data, PLAN.feedId), planId: u16(data, PLAN.planId), planVersion: u16(data, PLAN.planVersion),
    profile: data[PLAN.profile]!, status: data[PLAN.status]!, riskTier: data[PLAN.riskTier]!, minSources: data[PLAN.minSources]!,
    minVenues: data[PLAN.minVenues]!, minCorrelationGroups: data[PLAN.minCorrelationGroups]!,
    maxDispersionBps: u16(data, PLAN.maxDispersionBps), maxSourceActivityAgeSlots: u16(data, PLAN.maxSourceActivityAgeSlots),
    priceExponent: i32(data, PLAN.priceExponent), baseMint: bytes(data, PLAN.baseMint), quoteMint: bytes(data, PLAN.quoteMint),
    sourceSetHash: bytes(data, PLAN.sourceSetHash), accountsHash: bytes(data, PLAN.accountsHash), planHash: bytes(data, PLAN.planHash),
    twapState: bytes(data, PLAN.twapState), anchorPolicyHash: bytes(data, PLAN.anchorPolicyHash), adapterMask: u64(data, PLAN.adapterMask),
    bump: data[PLAN.bump]!, hashSchemeVersion: data[PLAN.hashSchemeVersion]!, ringVersion: u16(data, PLAN.ringVersion),
    accountsBindingVersion: data[PLAN.accountsBindingVersion]! };
  if (decoded.profile > 4 || decoded.status > 3 || decoded.riskTier > 3 || isZeroBytes(decoded.baseMint) || isZeroBytes(decoded.quoteMint) ||
      bytesEqual(decoded.baseMint, decoded.quoteMint) || decoded.maxDispersionBps > 10_000 || decoded.hashSchemeVersion !== 1 ||
      decoded.ringVersion !== 1 || decoded.accountsBindingVersion !== 1 || data.subarray(PLAN.reservedTail).some(Boolean) ||
      decoded.status !== 0 || decoded.minSources < 1 || decoded.minSources > 5 || decoded.adapterMask === 0n ||
      isZeroBytes(decoded.sourceSetHash) || isZeroBytes(decoded.accountsHash) || isZeroBytes(decoded.anchorPolicyHash)) {
    throw new Error("InvalidLifecycleSourcingPlan");
  }
  const expected = await mimirBetaHashv([utf8("MIMIR_MINT_ORACLE_PLAN_V3"), Uint8Array.of(decoded.hashSchemeVersion),
    le16(decoded.ringVersion), Uint8Array.of(decoded.accountsBindingVersion), decoded.feedId, le16(decoded.planId),
    le16(decoded.planVersion), Uint8Array.of(decoded.profile, decoded.riskTier, decoded.minSources, decoded.minVenues,
      decoded.minCorrelationGroups), le16(decoded.maxDispersionBps), le16(decoded.maxSourceActivityAgeSlots),
    le32(decoded.priceExponent), decoded.baseMint, decoded.quoteMint, decoded.sourceSetHash, decoded.accountsHash,
    decoded.twapState, decoded.anchorPolicyHash, le64(decoded.adapterMask)]);
  if (!bytesEqual(decoded.planHash, expected)) throw new Error("InvalidLifecycleSourcingPlan");
  return decoded;
}

export function decodeMimirBetaLiveSource(data: Uint8Array) {
  header(data, 384, MAGIC.source, 0, 384);
  const decoded = { feedId: bytes(data, SOURCE.feedId), sourceIndex: data[SOURCE.sourceIndex]!, adapterType: data[SOURCE.adapterType]!,
    status: data[SOURCE.status]!, direction: data[SOURCE.direction]!, adapterVersion: u16(data, SOURCE.adapterVersion),
    venueGroup: u16(data, SOURCE.venueGroup), operatorGroup: u16(data, SOURCE.operatorGroup),
    liquidityOwnerGroup: u16(data, SOURCE.liquidityOwnerGroup), routeCorrelationGroup: u16(data, SOURCE.routeCorrelationGroup),
    quoteAssetGroup: u16(data, SOURCE.quoteAssetGroup), bridgeOrWrapperGroup: u16(data, SOURCE.bridgeOrWrapperGroup),
    oracleSourceClass: u16(data, SOURCE.oracleSourceClass), upgradeAuthorityGroup: u16(data, SOURCE.upgradeAuthorityGroup),
    maxSourceWeightBps: u16(data, SOURCE.maxSourceWeightBps), minLiquidityNative: u128(data, SOURCE.minLiquidityNative),
    minDepthTo50BpsNative: u128(data, SOURCE.minDepthTo50BpsNative), programId: bytes(data, SOURCE.programId),
    poolOrMarket: bytes(data, SOURCE.poolOrMarket), baseVault: bytes(data, SOURCE.baseVault), quoteVault: bytes(data, SOURCE.quoteVault),
    baseMint: bytes(data, SOURCE.baseMint), quoteMint: bytes(data, SOURCE.quoteMint), tokenProgram: bytes(data, SOURCE.tokenProgram),
    vaultAuthority: bytes(data, SOURCE.vaultAuthority), sourceConfigRevision: u64(data, SOURCE.sourceConfigRevision),
    sourceSetRevision: u64(data, SOURCE.sourceSetRevision), bump: data[SOURCE.bump]!, flags: view(data).getUint32(12, true) };
  const temporalMode = mimirTemporalModeFromSourceFlags(decoded.flags, decoded.adapterType, decoded.adapterVersion);
  if (!knownAdapter(decoded.adapterType) || !sourceAdapterSupportsVersion(decoded.adapterType, decoded.adapterVersion) || decoded.status > 2 || decoded.direction > 1 || decoded.sourceIndex > 63 ||
      decoded.maxSourceWeightBps === 0 || decoded.maxSourceWeightBps > 10_000 || decoded.minLiquidityNative === 0n ||
      decoded.minDepthTo50BpsNative === 0n || isZeroBytes(decoded.programId) || isZeroBytes(decoded.poolOrMarket) ||
      isZeroBytes(decoded.baseMint) || isZeroBytes(decoded.quoteMint) || bytesEqual(decoded.baseMint, decoded.quoteMint)) {
    throw new Error("InvalidSourceConfig");
  }
  return { ...decoded, temporalMode };
}

export function decodeMimirBetaLiveRing(data: Uint8Array) {
  return decodeMimirBrowserSourceRingV1(data);
}

export function decodeMimirBetaLiveSourceTemporalModuleV1(data: Uint8Array, ring: ReturnType<typeof decodeMimirBetaLiveRing>) {
  return decodeMimirBrowserSourceTemporalModuleV1(data, ring);
}

export interface MimirBetaLiveRefreshVector {
  readonly feedId: Uint8Array; readonly sourceIndex: number; readonly ringVersion: number; readonly minSlotGap: number;
  readonly expectedSourceConfigRevision: bigint; readonly expectedSourceSetRevision: bigint;
  readonly expectedPrevNewestSlot: bigint; readonly expectedPlanHash: Uint8Array;
}

export function buildMimirBetaClassicAtomicLiteSnapshotInstruction(args: Readonly<{
  programId: Address; snapshot: Address; feedConfig: Address; registry: Address; sourcingPlan: Address;
  sources: readonly Readonly<{ sourceConfig: Address; sourceRing: Address }>[]; feedId: Uint8Array;
  maxObservationAgeSlots: number; previousSnapshotRevision: bigint; nextSnapshotRevision: bigint;
  expectedSourceSetRevision: bigint; expectedPlanHash: Uint8Array;
}>): MimirBetaInstruction {
  const count = args.sources.length;
  if (!(args.feedId instanceof Uint8Array) || args.feedId.length !== 32 || isZeroBytes(args.feedId) ||
      !(args.expectedPlanHash instanceof Uint8Array) || args.expectedPlanHash.length !== 32 || isZeroBytes(args.expectedPlanHash) ||
      !Number.isInteger(args.maxObservationAgeSlots) || args.maxObservationAgeSlots < 1 || args.maxObservationAgeSlots > 0xffff ||
      args.previousSnapshotRevision < 0n || args.previousSnapshotRevision >= U64_MAX ||
      args.nextSnapshotRevision !== args.previousSnapshotRevision + 1n || count < 1 || count > 5 ||
      args.expectedSourceSetRevision <= 0n || args.expectedSourceSetRevision > U64_MAX) {
    betaError("PROGRAM_ABI_MISMATCH", "invalid tag-82 atomic-lite vector");
  }
  const data = new Uint8Array(92); const dataView = new DataView(data.buffer); let offset = 0;
  data[offset++] = 82; data.set(args.feedId, offset); offset += 32;
  dataView.setUint16(offset, args.maxObservationAgeSlots, true); offset += 2;
  dataView.setBigUint64(offset, args.previousSnapshotRevision, true); offset += 8;
  dataView.setBigUint64(offset, args.nextSnapshotRevision, true); offset += 8;
  data[offset++] = count; dataView.setBigUint64(offset, args.expectedSourceSetRevision, true); offset += 8;
  data.set(args.expectedPlanHash, offset);
  return { programAddress: args.programId, accounts: [
    { address: args.snapshot, isSigner: false, isWritable: true }, { address: args.feedConfig, isSigner: false, isWritable: false },
    { address: args.registry, isSigner: false, isWritable: false }, { address: args.sourcingPlan, isSigner: false, isWritable: false },
    ...args.sources.flatMap(({ sourceConfig, sourceRing }) => [
      { address: sourceConfig, isSigner: false, isWritable: false }, { address: sourceRing, isSigner: false, isWritable: false },
    ]),
  ], data };
}

export async function buildMimirBetaSampledSnapshotInstruction(args: Readonly<{
  programId: Address; snapshot: Address; feedConfig: Address; registry: Address; sourcingPlan: Address;
  sources: readonly Readonly<{ sourceConfig: Address; sourceRing: Address; sourceIndex: number; adapterType: MimirBetaAdapterType;
    temporalMode?: MimirTemporalMode }>[];
  feedId: Uint8Array; maxObservationAgeSlots: number; previousSnapshotRevision: bigint; nextSnapshotRevision: bigint;
  expectedSourceSetRevision: bigint; expectedPlanHash: Uint8Array;
  /** Required for sampled-interval sources; current-point sources are ready after their same-transaction tag-77. */
  readiness?: Readonly<{ status: MimirSampledReadinessStatus }>;
}>): Promise<MimirBetaInstruction> {
  if (args.sources.some((source) => source.temporalMode !== "current-point") && args.readiness?.status !== "ready") {
    betaError("PLAN_STALE", "sampled source history is not ready for tag-83 kind-9 publication");
  }
  const tails = await Promise.all(args.sources.map(async (source) => {
    const sampled = source.adapterType === 4 || source.adapterType === 6 ? MIMIR_SAMPLED_SOURCE_ADAPTERS[source.adapterType] : null;
    if (!sampled || !Number.isInteger(source.sourceIndex) || source.sourceIndex < 0 || source.sourceIndex > 4) {
      return betaError("PROGRAM_ABI_MISMATCH", "tag-83 kind-9 requires AMM-v4/PumpSwap sources");
    }
    const [module] = await deriveMimirBetaPda({ programId: args.programId, seed: "source_temporal",
      values: [args.feedId, Uint8Array.of(source.sourceIndex), Uint8Array.of(4, 0)] });
    return [module, sampled.program as Address, sampled.programData as Address];
  }));
  const base = buildMimirBetaClassicAtomicLiteSnapshotInstruction(args);
  const data = new Uint8Array(base.data.length + 3 * args.sources.length);
  data.set(base.data); data[0] = 83;
  for (let index = 0; index < args.sources.length; index += 1) {
    data[base.data.length + 3 * index] = args.sources[index]!.temporalMode === "current-point" ? MIMIR_CURRENT_POINT_PROOF_KIND : 9;
  }
  const read = (address: Address) => ({ address, isSigner: false, isWritable: false });
  return { programAddress: args.programId, accounts: [...base.accounts.slice(0, 4), read(SYSVAR_INSTRUCTIONS_ID),
    ...base.accounts.slice(4), ...tails.flat().map(read)], data };
}

/** Same-transaction tag-83 for a mixed cohort: kind 10 for point sources, execution-native openings bound to each source's tag-77, kind 0 otherwise. */
export async function buildMimirBetaMixedPointSnapshotInstruction(args: Readonly<{
  programId: Address; snapshot: Address; feedConfig: Address; registry: Address; sourcingPlan: Address;
  sources: readonly Readonly<{ sourceConfig: Address; sourceRing: Address; sourceIndex: number; adapterType: MimirBetaAdapterType;
    adapterVersion: MimirBetaAdapterVersion; temporalMode?: MimirTemporalMode; refresh: MimirBetaInstruction }>[];
  feedId: Uint8Array; maxObservationAgeSlots: number; previousSnapshotRevision: bigint; nextSnapshotRevision: bigint;
  expectedSourceSetRevision: bigint; expectedPlanHash: Uint8Array;
}>): Promise<MimirBetaInstruction> {
  const base = buildMimirBetaClassicAtomicLiteSnapshotInstruction(args);
  const entries: number[] = [], quiet: Address[] = [], tails: Address[] = [];
  for (const source of args.sources) {
    if (source.temporalMode === "current-point") {
      const sampled = source.adapterType === 4 || source.adapterType === 6 ? MIMIR_SAMPLED_SOURCE_ADAPTERS[source.adapterType] : null;
      if (!sampled) return betaError("PROGRAM_ABI_MISMATCH", "kind-10 requires an AMM-v4/PumpSwap source");
      const [module] = await deriveMimirBetaPda({ programId: args.programId, seed: "source_temporal",
        values: [args.feedId, Uint8Array.of(source.sourceIndex), Uint8Array.of(4, 0)] });
      entries.push(MIMIR_CURRENT_POINT_PROOF_KIND); quiet.push(module, sampled.program as Address, sampled.programData as Address);
      continue;
    }
    const positions = source.adapterType >= 1 && source.adapterType <= 3 ?
      mixedExecutionNativeTag77Positions(source.adapterType, source.adapterVersion, source.refresh.accounts.length) : null;
    entries.push(positions ? 0x80 | source.adapterType : 0);
    if (positions) tails.push(...positions.map((position) => source.refresh.accounts[position]!.address));
  }
  const data = new Uint8Array(base.data.length + 3 * entries.length);
  data.set(base.data); data[0] = 83;
  entries.forEach((entry, index) => { data[base.data.length + 3 * index] = entry; });
  const read = (address: Address) => ({ address, isSigner: false, isWritable: false });
  return { programAddress: args.programId, accounts: [...base.accounts.slice(0, 4), read(SYSVAR_INSTRUCTIONS_ID),
    ...base.accounts.slice(4), ...quiet.map(read), ...tails.map(read)], data };
}

export const MIMIR_BETA_COMPUTE_BUDGET_PROGRAM_ID = "ComputeBudget111111111111111111111111111111" as Address;
/** Measured r6: point tag-77 246-336k CU, mono [77+83] 750-763k CU; ~15% margin, never the 1.4M blanket for mono. */
export const MIMIR_CURRENT_POINT_COMPUTE_UNITS = Object.freeze({ base: 490_000, perSource: 390_000, max: 1_400_000 } as const);
/** Measured tag-65 composite publication: 71,730 CU at 5 components; ~2x margin, tag 65 only. */
export const MIMIR_COMPOSITE_SNAPSHOT_COMPUTE_UNITS = 150_000;

export function mimirCurrentPointComputeUnitLimit(sourceCount: number): number {
  if (!Number.isInteger(sourceCount) || sourceCount < 1 || sourceCount > 5) betaError("PROGRAM_ABI_MISMATCH", "point source count must be 1..5");
  const c = MIMIR_CURRENT_POINT_COMPUTE_UNITS;
  return Math.min(c.max, c.base + c.perSource * sourceCount);
}

export function buildMimirBetaComputeUnitLimitInstruction(units: number): MimirBetaInstruction {
  if (!Number.isInteger(units) || units < 1 || units > MIMIR_CURRENT_POINT_COMPUTE_UNITS.max) betaError("INVALID_ARGUMENT", "compute unit limit invalid");
  const data = new Uint8Array(5); data[0] = 2; new DataView(data.buffer).setUint32(1, units, true);
  return { programAddress: MIMIR_BETA_COMPUTE_BUDGET_PROGRAM_ID, accounts: [], data };
}

export function buildMimirBetaCompositeSnapshotV1Instruction(args: Readonly<{
  programId: Address; payer: Address; compositeSnapshot: Address; compositeConfig: Address; registry: Address;
  adminConfig: Address; feeVault: Address; treasury: Address;
  components: readonly Readonly<{ snapshot: Address; sourceConfig: Address }>[];
  compositeFeedId: Uint8Array; expectedConfigRevision: bigint; previousSnapshotRevision: bigint;
  nextSnapshotRevision: bigint; maxRefreshFeeLamports: bigint;
  solConversion?: Readonly<{ sourceConfig: Address; snapshot: Address }>;
  currentPointComponents?: boolean;
}>): MimirBetaInstruction {
  const count = args.components.length;
  if (args.compositeFeedId.length !== 32 || isZeroBytes(args.compositeFeedId) || count < 1 || count > 5 ||
      args.expectedConfigRevision <= 0n || args.expectedConfigRevision > U64_MAX ||
      args.previousSnapshotRevision < 0n || args.nextSnapshotRevision !== args.previousSnapshotRevision + 1n ||
      args.maxRefreshFeeLamports < 0n || args.maxRefreshFeeLamports > U64_MAX) {
    betaError("PROGRAM_ABI_MISMATCH", "invalid tag-65 composite refresh vector");
  }
  const data = new Uint8Array(106); const dataView = new DataView(data.buffer); let offset = 0;
  data[offset++] = 65; data.set(args.compositeFeedId, offset); offset += 32;
  for (const value of [args.expectedConfigRevision, args.previousSnapshotRevision, args.nextSnapshotRevision]) {
    dataView.setBigUint64(offset, value, true); offset += 8;
  }
  data[offset++] = count;
  for (let index = 0; index < 5; index += 1) { dataView.setBigUint64(offset, index < count ? 1n : 0n, true); offset += 8; }
  dataView.setBigUint64(offset, args.maxRefreshFeeLamports, true);
  return { programAddress: args.programId, accounts: [
    { address: args.payer, isSigner: true, isWritable: true },
    { address: args.compositeSnapshot, isSigner: false, isWritable: true },
    { address: args.compositeConfig, isSigner: false, isWritable: false },
    { address: args.registry, isSigner: false, isWritable: false },
    { address: args.adminConfig, isSigner: false, isWritable: false },
    { address: args.feeVault, isSigner: false, isWritable: true },
    { address: args.treasury, isSigner: false, isWritable: true },
    { address: MIMIR_BETA_SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ...args.components.flatMap(({ snapshot, sourceConfig }) => [
      { address: snapshot, isSigner: false, isWritable: false },
      { address: sourceConfig, isSigner: false, isWritable: false },
    ]),
    ...(args.solConversion ? [
      { address: args.solConversion.sourceConfig, isSigner: false, isWritable: false },
      { address: args.solConversion.snapshot, isSigner: false, isWritable: false },
    ] : []),
    ...(args.currentPointComponents ? [{ address: SYSVAR_INSTRUCTIONS_ID, isSigner: false, isWritable: false }] : []),
  ], data };
}

export function decodeMimirBetaCompositeMetadataCache(data: Uint8Array) {
  header(data, 568, "MIMIRCMC", 0, 568);
  const count = data[120]!;
  if (view(data).getUint32(12, true) !== 0 || count < 1 || count > 5 || !isZeroBytes(data.subarray(124, 128))) throw new Error("InvalidCompositeMetadataCache");
  const components = [];
  for (let index = 0; index < 5; index += 1) {
    const entry = data.subarray(128 + index * 88, 216 + index * 88);
    if (index >= count) { if (!isZeroBytes(entry)) throw new Error("InvalidCompositeMetadataCache"); continue; }
    const component = { sourceIndex: entry[0]!, adapterType: entry[1]!, poolOrMarket: bytesAddress(entry.subarray(8, 40)),
      quoteMint: bytesAddress(entry.subarray(40, 72)), sourceConfigRevision: u64(entry, 72), sourceSetRevision: u64(entry, 80) };
    if (component.sourceIndex > 63 || !knownAdapter(component.adapterType) || !isZeroBytes(entry.subarray(2, 8)) ||
        isZeroBytes(entry.subarray(8, 40)) || isZeroBytes(entry.subarray(40, 72)) ||
        component.sourceConfigRevision === 0n || component.sourceSetRevision === 0n) throw new Error("InvalidCompositeMetadataCache");
    components.push(component);
  }
  const cache = { compositeFeedId: bytes(data, 16), compositeConfig: bytesAddress(data.subarray(48, 80)),
    componentSetHash: bytes(data, 80), configRevision: u64(data, 112), componentCount: count, bump: data[121]!,
    conversionVariant: u16(data, 122), components };
  if (isZeroBytes(cache.compositeFeedId) || isZeroBytes(data.subarray(48, 80)) || isZeroBytes(cache.componentSetHash) || cache.configRevision === 0n) {
    throw new Error("InvalidCompositeMetadataCache");
  }
  return cache;
}

/** Tag 72: tag-65 arguments; accounts are the tag-65 prefix, the metadata cache, one source ring per component, and the conversion snapshot derived from the cache variant. */
export async function buildMimirBetaCachedCompositeSnapshotV1Instruction(args: Readonly<Omit<Parameters<typeof buildMimirBetaCompositeSnapshotV1Instruction>[0], "solConversion" | "components"> & {
  components: readonly Readonly<{ sourceRing: Address; sourceConfig: Address }>[];
  metadataCache: Address; cache: ReturnType<typeof decodeMimirBetaCompositeMetadataCache>;
  solConversion?: Readonly<{ solMint: Address; quoteMint: Address }>;
}>): Promise<MimirBetaInstruction> {
  if (!bytesEqual(args.cache.compositeFeedId, args.compositeFeedId) || args.cache.compositeConfig !== args.compositeConfig ||
      args.cache.configRevision !== args.expectedConfigRevision || args.cache.componentCount !== args.components.length) {
    betaError("PROGRAM_ABI_MISMATCH", "tag 72 metadata cache does not match the composite refresh");
  }
  const snapshot = args.solConversion ? (await deriveMimirBetaFeedPdas({ programId: args.programId,
    feedId: await deriveMimirBetaClassicFeedId(args.solConversion.solMint, args.solConversion.quoteMint, args.cache.conversionVariant) })).snapshot[0] : null;
  const base = buildMimirBetaCompositeSnapshotV1Instruction({ ...args, solConversion: undefined,
    components: args.components.map(({ sourceRing, sourceConfig }) => ({ snapshot: sourceRing, sourceConfig })) });
  const data = Uint8Array.from(base.data); data[0] = 72;
  const read = (address: Address) => ({ address, isSigner: false, isWritable: false });
  return { programAddress: args.programId, data, accounts: [...base.accounts.slice(0, 8), read(args.metadataCache),
    ...args.components.map(({ sourceRing }) => read(sourceRing)), ...(snapshot ? [read(snapshot)] : []),
    ...(args.currentPointComponents ? [read(SYSVAR_INSTRUCTIONS_ID)] : [])] };
}

export function buildMimirBetaMonoPoolTwapInstruction(args: Readonly<{
  programId: Address; snapshot: Address; feedConfig: Address; registry: Address; sourcingPlan: Address;
  feedTwap: Address; sourceConfig: Address; sourceRing: Address; feedId: Uint8Array; twapVersion: number;
  maxObservationAgeSlots: number; previousTwapRevision: bigint; nextTwapRevision: bigint;
  maxTwapAgeSlots: number; previousSnapshotRevision: bigint; nextSnapshotRevision: bigint;
}>): MimirBetaInstruction {
  const u16ok = (value: number) => Number.isInteger(value) && value > 0 && value <= 0xffff;
  if (args.feedId.length !== 32 || isZeroBytes(args.feedId) || !Number.isInteger(args.twapVersion) || args.twapVersion < 0 ||
      args.twapVersion > 0xffff || !u16ok(args.maxObservationAgeSlots) || !u16ok(args.maxTwapAgeSlots) ||
      args.previousTwapRevision < 0n || args.nextTwapRevision !== args.previousTwapRevision + 1n ||
      args.previousSnapshotRevision < 0n || args.nextSnapshotRevision !== args.previousSnapshotRevision + 1n) {
    betaError("PROGRAM_ABI_MISMATCH", "invalid tag-60 mono vector");
  }
  const data = new Uint8Array(73); const dataView = new DataView(data.buffer);
  data[0] = 60; data.set(args.feedId, 1); dataView.setUint16(33, args.twapVersion, true);
  dataView.setUint16(35, args.maxObservationAgeSlots, true); data[37] = 1;
  dataView.setBigUint64(38, args.previousTwapRevision, true); dataView.setBigUint64(46, args.nextTwapRevision, true);
  dataView.setUint16(54, args.maxTwapAgeSlots, true); dataView.setBigUint64(56, args.previousSnapshotRevision, true);
  dataView.setBigUint64(64, args.nextSnapshotRevision, true); data[72] = 1;
  return { programAddress: args.programId, accounts: [
    { address: args.snapshot, isSigner: false, isWritable: true }, { address: args.feedConfig, isSigner: false, isWritable: false },
    { address: args.registry, isSigner: false, isWritable: false }, { address: args.sourcingPlan, isSigner: false, isWritable: false },
    { address: args.feedTwap, isSigner: false, isWritable: true }, { address: args.sourceConfig, isSigner: false, isWritable: false },
    { address: args.sourceRing, isSigner: false, isWritable: false },
  ], data };
}

export async function buildMimirBetaLiveRefreshInstruction(args: Readonly<{
  programId: Address; payer: Address; sourceRing: Address; sourceConfig: Address; feedConfig: Address; sourcingPlan: Address;
  registry: Address; adapterType: MimirBetaAdapterType; adapterVersion: MimirBetaAdapterVersion; adapterAccounts: readonly Address[]; refresh: MimirBetaLiveRefreshVector;
  sourceTemporalRoles?: Readonly<{ module: Address; sourceProgram: Address; sourceProgramData: Address }>;
  sourceSetSiblings: readonly Uint8Array[]; accountsSiblings: readonly Uint8Array[]; cluster?: MimirGenerationCluster;
}>): Promise<MimirBetaInstruction> {
  const adapterVersion = args.adapterVersion;
  if (!sourceAdapterSupportsVersion(args.adapterType, adapterVersion)) betaError("PROGRAM_ABI_MISMATCH", "unsupported source adapter version");
  if (!args.sourceTemporalRoles && (args.adapterType === 4 || args.adapterType === 6)) {
    const sampled = MIMIR_SAMPLED_SOURCE_ADAPTERS[args.adapterType];
    const [module] = await deriveMimirBetaPda({ programId: args.programId, seed: "source_temporal",
      values: [args.refresh.feedId, Uint8Array.of(args.refresh.sourceIndex), Uint8Array.of(4, 0)] });
    args = { ...args, sourceTemporalRoles: { module, sourceProgram: sampled.program as Address, sourceProgramData: sampled.programData as Address } };
  }
  const counts: Readonly<Partial<Record<MimirBetaAdapterType, readonly number[]>>> = {
    0: [4, 7], 1: [4, 7], 2: [4, 5], 3: [4, 6, 7, 9], 4: [6], 6: [7], 7: [3],
  };
  const allowed = args.adapterType === 1
    ? adapterVersion === 0 ? [4, 7, 8] : adapterVersion === 1 ? [8, 9] : undefined
    : args.adapterType === 3 && adapterVersion === 1 ? [5, 7, 8, 10]
    : counts[args.adapterType];
  if (!allowed?.includes(args.adapterAccounts.length)) betaError("PROGRAM_ABI_MISMATCH", "invalid tag-77 adapter account vector");
  if (args.adapterType === 3) {
    const native = args.adapterAccounts.length === (adapterVersion === 1 ? 8 : 7) ||
      args.adapterAccounts.length === (adapterVersion === 1 ? 10 : 9);
    const [program, programData] = args.adapterAccounts.slice(-2);
    if (native !== (program === "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo" &&
        programData === "HZcJwcJ2njPDxZtpPoKnF8v2w9QAx2rS7TdJPSRkbEhu")) {
      betaError("PROGRAM_ABI_MISMATCH", "invalid tag-77 adapter account vector");
    }
  }
  if (args.sourceTemporalRoles) {
    const roles = args.sourceTemporalRoles;
    if (args.adapterType === 7) {
      const modules = await Promise.all([1, 3].map(version => deriveMimirBetaPda({ programId: args.programId,
        seed: "source_temporal", values: [args.refresh.feedId, Uint8Array.of(args.refresh.sourceIndex), Uint8Array.of(version, 0)] })));
      if (!modules.some(module => roles.module === module[0])) betaError("PROGRAM_ABI_MISMATCH", "invalid DAMM temporal PDA");
    }
    if (args.adapterType === 7 && (adapterVersion !== 0 || args.adapterAccounts.length !== 3 ||
        roles.sourceProgram !== "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG" ||
        roles.sourceProgramData !== "AUh8bm2XsMfex3KjYGcM3G4uBqUNSDw6HEhWaWMYnyPH" ||
        new Set([args.payer, args.sourceRing, args.sourceConfig, args.feedConfig, args.sourcingPlan, args.registry,
          ...args.adapterAccounts, roles.module, roles.sourceProgram, roles.sourceProgramData, MIMIR_BETA_SYSTEM_PROGRAM_ID]).size !== 13)) {
      betaError("PROGRAM_ABI_MISMATCH", "invalid DAMM temporal account tail");
    }
    if (args.adapterType === 2 && (adapterVersion !== 0 || args.adapterAccounts.length !== 5 ||
        roles.sourceProgram !== mimirExecutableGenerationPins(args.cluster).cpmm[0] ||
        roles.sourceProgramData !== mimirExecutableGenerationPins(args.cluster).cpmm[1] ||
        new Set([args.payer, args.sourceRing, args.sourceConfig, args.feedConfig, args.sourcingPlan, args.registry,
          ...args.adapterAccounts, MIMIR_BETA_SYSTEM_PROGRAM_ID, roles.module, roles.sourceProgram,
          roles.sourceProgramData]).size !== 15)) {
      betaError("PROGRAM_ABI_MISMATCH", "invalid CPMM temporal account vector");
    }
    if (args.adapterType === 4 || args.adapterType === 6) {
      const sampled = MIMIR_SAMPLED_SOURCE_ADAPTERS[args.adapterType];
      const [module] = await deriveMimirBetaPda({ programId: args.programId, seed: "source_temporal",
        values: [args.refresh.feedId, Uint8Array.of(args.refresh.sourceIndex), Uint8Array.of(4, 0)] });
      const systemOpenOrders = args.adapterType === 4 && args.adapterAccounts[3] === MIMIR_BETA_SYSTEM_PROGRAM_ID;
      if (args.adapterAccounts.length !== sampled.adapterAccounts || roles.module !== module ||
          roles.sourceProgram !== sampled.program || roles.sourceProgramData !== sampled.programData ||
          new Set([args.payer, args.sourceRing, args.sourceConfig, args.feedConfig, args.sourcingPlan, args.registry,
            ...args.adapterAccounts, MIMIR_BETA_SYSTEM_PROGRAM_ID, roles.module, roles.sourceProgram,
            roles.sourceProgramData]).size !== sampled.tag77Accounts - (systemOpenOrders ? 1 : 0)) {
        betaError("PROGRAM_ABI_MISMATCH", "invalid sampled temporal account vector");
      }
    }
    if (![2, 4, 6, 7].includes(args.adapterType)) {
      betaError("PROGRAM_ABI_MISMATCH", "invalid source temporal account tail");
    }
  }
  const [canonicalRegistry] = await deriveMimirBetaPda({ programId: args.programId, seed: "mimir_registry", values: [Uint8Array.of(0, 0)] });
  if (args.registry !== canonicalRegistry) betaError("PROGRAM_ABI_MISMATCH", "invalid tag-77 registry address");
  const refresh = args.refresh;
  if (!(refresh.feedId instanceof Uint8Array) || refresh.feedId.length !== 32 || isZeroBytes(refresh.feedId) ||
      !Number.isInteger(refresh.sourceIndex) || refresh.sourceIndex < 0 || refresh.sourceIndex > 63 ||
      !Number.isInteger(refresh.ringVersion) || refresh.ringVersion < 0 || refresh.ringVersion > 0xffff ||
      !Number.isInteger(refresh.minSlotGap) || refresh.minSlotGap < 0 || refresh.minSlotGap > 0xffff ||
      typeof refresh.expectedSourceConfigRevision !== "bigint" || refresh.expectedSourceConfigRevision <= 0n || refresh.expectedSourceConfigRevision > U64_MAX ||
      typeof refresh.expectedSourceSetRevision !== "bigint" || refresh.expectedSourceSetRevision <= 0n || refresh.expectedSourceSetRevision > U64_MAX ||
      typeof refresh.expectedPrevNewestSlot !== "bigint" || refresh.expectedPrevNewestSlot < 0n || refresh.expectedPrevNewestSlot > U64_MAX ||
      !(refresh.expectedPlanHash instanceof Uint8Array) || refresh.expectedPlanHash.length !== 32) {
    betaError("PROGRAM_ABI_MISMATCH", "invalid tag-77 refresh vector");
  }
  const siblings = [...args.sourceSetSiblings, ...args.accountsSiblings];
  if (args.sourceSetSiblings.length !== 3 || args.accountsSiblings.length !== 3 ||
      siblings.some((sibling) => !(sibling instanceof Uint8Array) || sibling.length !== 32)) {
    betaError("PROGRAM_ABI_MISMATCH", "invalid tag-77 Merkle proof");
  }
  const data = new Uint8Array(1 + 93 + 32 * 6); const dataView = new DataView(data.buffer); let offset = 0;
  data[offset++] = 77; data.set(refresh.feedId, offset); offset += 32; data[offset++] = refresh.sourceIndex;
  dataView.setUint16(offset, refresh.ringVersion, true); offset += 2; dataView.setUint16(offset, refresh.minSlotGap, true); offset += 2;
  for (const value of [refresh.expectedSourceConfigRevision, refresh.expectedSourceSetRevision, refresh.expectedPrevNewestSlot]) {
    dataView.setBigUint64(offset, value, true); offset += 8;
  }
  data.set(refresh.expectedPlanHash, offset); offset += 32;
  for (const sibling of siblings) { data.set(sibling, offset); offset += 32; }
  if (offset !== data.length) betaError("PROGRAM_ABI_MISMATCH", "invalid tag-77 data length");
  return { programAddress: args.programId, accounts: [
    { address: args.payer, isSigner: true, isWritable: true }, { address: args.sourceRing, isSigner: false, isWritable: true },
    { address: args.sourceConfig, isSigner: false, isWritable: false }, { address: args.feedConfig, isSigner: false, isWritable: false },
    { address: args.sourcingPlan, isSigner: false, isWritable: false }, { address: args.registry, isSigner: false, isWritable: false },
    ...args.adapterAccounts.map((address) => ({ address, isSigner: false, isWritable: false })),
    ...(args.sourceTemporalRoles !== undefined && args.adapterType !== 7
      ? [{ address: MIMIR_BETA_SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false }] : []),
    ...(args.sourceTemporalRoles === undefined ? [] : [
      { address: args.sourceTemporalRoles.module, isSigner: false, isWritable: true },
      { address: args.sourceTemporalRoles.sourceProgram, isSigner: false, isWritable: false },
      { address: args.sourceTemporalRoles.sourceProgramData, isSigner: false, isWritable: false },
    ]),
    ...(args.sourceTemporalRoles === undefined || args.adapterType === 7
      ? [{ address: MIMIR_BETA_SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false }] : []),
  ], data };
}

export function decodeMimirBetaLiveDammReserveTemporalModuleV3(data: Uint8Array, ring: ReturnType<typeof decodeMimirBetaLiveRing>) {
  return decodeMimirBrowserDammReserveTemporalModuleV3(data, ring);
}
