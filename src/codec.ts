import { decodeFeedCollateralLockHeader, decodeFeedSnapshotHeader, decodeMimirBrowserCompositeSnapshotHeader, validateEnum, bitCountU64, decodeFeedTwapStateHeader, decodeSourceCapEntriesV2, validCapModelSourceTable, decodeLifecycleFeedConfigHeader, decodeFeedConfigHeader, decodeOracleRegistryHeader, decodeSourcingPlanHeader, decodeSourceConfigHeader, readRaydiumCpmmPoolObservationKey, readRaydiumCpmmPoolAmmConfig, raydiumCpmmPoolToken0IsBaseForFeed, raydiumCpmmPoolToken0IsBase, extractRaydiumCpmmNativeTwapObservationSample, raydiumCpmmObservationOffset, computeRaydiumCpmmNativeTwapPriceX64, assertRaydiumCpmmNativeTwapSampleMatchesPool } from "./internal/nativeMonoRefreshCore.js";
export { decodeFeedCollateralLockHeader, decodeFeedSnapshotHeader, decodeFeedTwapStateHeader, decodeLifecycleFeedConfigHeader, decodeFeedConfigHeader, decodeOracleRegistryHeader, decodeSourcingPlanHeader, decodeSourceConfigHeader, decodeLifecycleFeedTwapSentinel, decodeLifecycleFeedSnapshotSentinel, readRaydiumCpmmPoolObservationKey, readMeteoraDlmmPoolObservationKey, readRaydiumCpmmPoolAmmConfig, raydiumCpmmPoolToken0IsBaseForFeed, raydiumCpmmPoolToken0IsBase, extractRaydiumCpmmNativeTwapObservationSample, computeRaydiumCpmmNativeTwapPriceX64, extractMeteoraDlmmNativeTwapSample, computeMeteoraDlmmNativeTwapPriceX64, METEORA_DLMM_NATIVE_TWAP_MIN_WINDOW_SECS, METEORA_DLMM_NATIVE_TWAP_MAX_LAST_UPDATE_AGE_SECS } from "./internal/nativeMonoRefreshCore.js";
export type { MeteoraDlmmNativeTwapSample } from "./internal/nativeMonoRefreshCore.js";

/** A typed bounded snapshot is not a scalar TWAP or a preparation authority. */
export function decodeMixedBoundedSnapshotV1(input: Uint8Array) {
  const snapshot = decodeFeedSnapshotHeader(input);
  if (snapshot.snapshotSource !== 5) throw new Error("InvalidMixedBoundedSnapshot");
  return { ...snapshot, snapshotSource: 5 as const };
}
import { decodeMimirBrowserSourceRingFields, decodeMimirBrowserSourceRingV1, decodeMimirBrowserSourceRingDammOnlyBTailV1,
  decodeMimirBrowserDammReserveTemporalModuleV3, decodeMimirBrowserSourceTemporalModuleV1, decodeMimirBrowserCpmmQuietTemporalModuleV2 } from "./internal/nativeMonoRefreshCore.js";
export { SOURCE_RING_DAMM_ONLYB_V1, SOURCE_TEMPORAL_MODULE_V1 } from "./internal/nativeMonoRefreshCore.js";
import { createHash } from "node:crypto";
import {
  FEED_CONFIG_HEADER_LEN,
  FEED_CONFIG_IDENTITY_ASSET_OFFSET,
  FEED_CONFIG_V1_HEADER_LEN,
  FEED_RESERVATION_HEADER_LEN,
  FEED_SNAPSHOT_MIN_HEADER_LEN,
  FEED_TWAP_HEADER_LEN,
  GOVERNANCE_ACTION_HEADER_LEN,
  GOVERNANCE_POLICY_HEADER_LEN,
  ORACLE_ADMISSION_HEADER_LEN,
  EXECUTABLE_SOURCE_ADAPTER_MASK_V0,
  FEED_BUCKET_HEADER_LEN,
  ADMIN_CONFIG_HEADER_LEN,
  FEED_FEE_VAULT_HEADER_LEN,
  COMPOSITE_COMPONENT_CONFIG_LEN,
  COMPOSITE_FEED_CONFIG_HEADER_LEN,
  CAP_MODEL_ATTACKER_WEIGHT_THRESHOLD_BPS,
  CAP_MODEL_ECON_LOSS_BAND_BPS,
  CAP_MODEL_MAX_SOURCES,
  CAP_MODEL_SOURCE_ENTRY_LEN,
  CAP_MODEL_VERSION_V2,
  FEE_SOURCE_DLMM_PAIR,
  MAX_COMPOSITE_COMPONENTS,
  MIN_COMPOSITE_COMPONENTS,
  MAX_SUPPORTED_SOURCE_ADAPTER_VERSION,
  ORACLE_REGISTRY_HEADER_LEN,
  PLAN_ACCOUNTS_BINDING_STATIC_V1,
  PLAN_CANONICAL_RING_VERSION_MERKLE_V1,
  PLAN_HASH_SCHEME_MERKLE_V1,
  PLAN_MEMBERSHIP_LEAF_COUNT_V1,
  REGISTRY_ADAPTER_VERSION_MASK_BYTES,
  REGISTRY_ADAPTER_VERSION_MASK_COUNT,
  MAX_SOURCE_INDEX,
  MAX_TWAP_AGGREGATION_SOURCES,
  SOURCE_CONFIG_HEADER_LEN,
  SOURCE_BUCKET_HEADER_LEN,
  SOURCE_RING_HEADER_LEN,
  SOURCE_RING_V1_HEADER_LEN,
  isKnownSourceAdapterType,
  SOURCING_PLAN_HEADER_LEN,
  RAYDIUM_CPMM_OBSERVATION_CUMULATIVE_TOKEN0_PRICE_X32_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_CUMULATIVE_TOKEN1_PRICE_X32_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_STATE_INDEX_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_STATE_INITIALIZED_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_STATE_LAST_UPDATE_TIMESTAMP_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_STATE_LEN,
  RAYDIUM_CPMM_OBSERVATION_STATE_OBSERVATION_COUNT,
  RAYDIUM_CPMM_OBSERVATION_STATE_OBSERVATION_LEN,
  RAYDIUM_CPMM_OBSERVATION_STATE_OBSERVATIONS_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_STATE_POOL_ID_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_TIMESTAMP_OFFSET,
  RAYDIUM_CPMM_POOL_OFFSET_AMM_CONFIG,
  RAYDIUM_CPMM_POOL_OFFSET_MINT_0_DECIMALS,
  RAYDIUM_CPMM_POOL_OFFSET_MINT_1_DECIMALS,
  RAYDIUM_CPMM_POOL_OBSERVATION_KEY_OFFSET,
  RAYDIUM_CPMM_POOL_OFFSET_STATUS,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_MINT,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_PROGRAM,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_VAULT,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_MINT,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_PROGRAM,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_VAULT,
  RAYDIUM_CPMM_STATUS_SWAP_DISABLED_MASK,
  RAYDIUM_CLMM_POOL_OFFSET_AMM_CONFIG,
  VERSION_V0,
  VERSION_V1,
  sourceAdapterSupportsVersion,
} from "./constants.js";
import { freshCanonicalAuthority } from "./internal/canonicalAuthority.js";
import {
  findCompositeFeedConfigPda,
  findFeedSnapshotPda,
} from "./pda.js";
import { normalizedCpmmNativeTwapPriceX64 } from "./math.js";
import { RaydiumCpmmNativeTwapWindowWarmingError } from "./errors.js";
import { PublicKey } from "@solana/web3.js";
import type {
  AdminConfigHeader,
  Bytes32,
  CompositeFeedConfigHeader,
  CompositeSnapshotHeader,
  FeedFeeVaultClaimSummary,
  FeedFeeVaultHeader,
  FeedConfigHeader,
  FeedObservationBucketHeader,
  FeedReservationHeader,
  FeedSnapshotHeader,
  FeedTwapStateHeader,
  LifecycleFeedConfigHeader,
  LifecycleSourcingPlanHeader,
  GovernanceActionHeader,
  GovernancePolicyHeader,
  OracleAdmissionHeader,
  OracleRegistryHeader,
  SnapshotPolicy,
  SourceConfigHeader,
  SourceCapEntryV2,
  SourceObservationBucketHeader,
  SourceObservationRingHeader,
  SourceObservationRingV1Header,
  SourcingPlanHeader,
  RaydiumCpmmNativeTwapObservationSample,
  ProjectRaydiumCpmmObservationAfterCrankParams,
} from "./types.js";

const {
  AnchorProvider,
  AnchorStatus,
  CONFIG_OFFSETS,
  FEED_CONFIG_MAGIC,
  FEED_RESERVATION_MAGIC,
  FEED_SNAPSHOT_MAGIC,
  FeedReservationStatus,
  FeedLifecycleState,
  FEED_TWAP_MAGIC,
  FreshnessProfile,
  GOVERNANCE_ACTION_MAGIC,
  GOVERNANCE_ACTION_OFFSETS,
  GOVERNANCE_POLICY_MAGIC,
  GOVERNANCE_POLICY_OFFSETS,
  GovernanceActionStatus,
  GovernanceActionTargetKind,
  GovernancePolicyStatus,
  ORACLE_ADMISSION_MAGIC,
  ORACLE_ADMISSION_OFFSETS,
  OracleAdmissionStatus,
  FEED_BUCKET_MAGIC,
  FEED_BUCKET_OFFSETS,
  ADMIN_CONFIG_MAGIC,
  ADMIN_CONFIG_OFFSETS,
  AdminConfigStatus,
  FEED_FEE_VAULT_MAGIC,
  FEED_FEE_VAULT_OFFSETS,
  FeedFeeVaultStatus,
  COMPOSITE_COMPONENT_OFFSETS,
  COMPOSITE_CONFIG_OFFSETS,
  COMPOSITE_FEED_CONFIG_MAGIC,
  CAP_MODEL_HASH_V2,
  MIMIR_PROGRAM_ID: CANONICAL_MIMIR_PROGRAM_ID,
  ObservationKind,
  OFFSETS,
  ORACLE_REGISTRY_MAGIC,
  PLAN_OFFSETS,
  PlanStatus,
  PlanProfile,
  QuoteStatus,
  REGISTRY_OFFSETS,
  RegistryStatus,
  RESERVATION_OFFSETS,
  RiskTier,
  SOURCE_CONFIG_MAGIC,
  SOURCE_OFFSETS,
  SOURCE_CAP_ENTRY_OFFSETS,
  SOURCE_BUCKET_MAGIC,
  SOURCE_BUCKET_OFFSETS,
  SOURCE_RING_MAGIC,
  SourceAdapterType,
  SourceDirection,
  SourceStatus,
  SOURCING_PLAN_MAGIC,
  RouteabilityStatus,
  RAYDIUM_CPMM_OBSERVATION_STATE_DISCRIMINATOR,
  RAYDIUM_CPMM_POOL_STATE_DISCRIMINATOR,
  RAYDIUM_CLMM_POOL_STATE_DISCRIMINATOR,
  SnapshotSource,
  SnapshotStatus,
  SPL_TOKEN_PROGRAM_ID: CANONICAL_SPL_TOKEN_PROGRAM_ID,
  RING_OFFSETS,
  TWAP_OFFSETS,
  TwapStatus,
  VerifyFlags,
} = freshCanonicalAuthority(PublicKey);

const RAYDIUM_CPMM_POOL_MIN_TOKEN_READABLE_LEN =
  RAYDIUM_CPMM_POOL_OFFSET_MINT_1_DECIMALS + 1;
const U128_MAX = (1n << 128n) - 1n;
const U128_MOD = 1n << 128n;
const U64_MAX = (1n << 64n) - 1n;
const M01_PRICE_MAX_X64 = U128_MAX / 300n;
const RAYDIUM_CPMM_OBSERVATION_UPDATE_DURATION_SECS = 15n;

function bytes32(data: Uint8Array, offset: number): Bytes32 {
  return Uint8Array.from(data.subarray(offset, offset + 32));
}

function eqBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function writeU64(data: Buffer, offset: number, value: bigint): void {
  if (value < 0n || value > (1n << 64n) - 1n) {
    throw new RangeError(`u64 value out of range: ${value}`);
  }
  data.writeBigUInt64LE(value, offset);
}

function writeU128Wrapping(data: Buffer, offset: number, value: bigint): void {
  const wrapped = ((value % U128_MOD) + U128_MOD) % U128_MOD;
  data.writeBigUInt64LE(wrapped & ((1n << 64n) - 1n), offset);
  data.writeBigUInt64LE(wrapped >> 64n, offset + 8);
}

function capV2SafetyFactorForRiskTier(riskTier: number): number {
  switch (riskTier) {
    case RiskTier.TierA:
      return 6;
    case RiskTier.TierB:
      return 8;
    case RiskTier.TierC:
      return 10;
    default:
      throw new Error("InvalidCapModel");
  }
}

function capV2VerifiedMaxRecommendedNotional(
  header: FeedSnapshotHeader,
): bigint {
  const expectedSafetyFactor = capV2SafetyFactorForRiskTier(header.riskTier);
  if (
    header.capModelVersion !== CAP_MODEL_VERSION_V2 ||
    header.attackerSetEconLossFloorNative === 0n ||
    header.attackerSetCapitalRequiredFloorNative === 0n ||
    header.manipulationCostFloor !== header.attackerSetEconLossFloorNative ||
    header.econLossBandBps !== CAP_MODEL_ECON_LOSS_BAND_BPS ||
    header.capTierSafetyFactor !== expectedSafetyFactor ||
    !eqBytes(header.capModelHash, CAP_MODEL_HASH_V2)
  ) {
    throw new Error("InvalidCapModel");
  }
  if (header.attackerSetCapitalRequiredFloorNative > U128_MAX / 10_000n) {
    throw new Error("InvalidCapModel");
  }
  const derived =
    (header.attackerSetCapitalRequiredFloorNative * 10_000n) /
    BigInt(header.econLossBandBps) /
    BigInt(header.capTierSafetyFactor);
  if (header.maxRecommendedNotional !== derived) {
    throw new Error("InvalidCapModel");
  }
  return header.maxRecommendedNotional;
}

function isZeroBytes(value: Uint8Array): boolean {
  for (const byte of value) {
    if (byte !== 0) return false;
  }
  return true;
}

function hashv(items: readonly Uint8Array[]): Buffer {
  const hash = createHash("sha256");
  for (const item of items) hash.update(item);
  return hash.digest();
}

function computeCompositeComponentSetHashForHeader(
  header: Pick<
    CompositeFeedConfigHeader,
    "quoteMint" | "solConversionSourceConfig" | "componentCount" | "components"
  >,
  _programId: PublicKey,
): Buffer {
  const items: Uint8Array[] = [
    Buffer.from("MIMIR_COMPOSITE_COMPONENTS_V1", "ascii"),
    Buffer.from(header.quoteMint),
    Buffer.from([header.componentCount]),
    Buffer.from(header.solConversionSourceConfig),
  ];
  for (let index = 0; index < header.componentCount; index += 1) {
    const component = header.components[index];
    const quantity = Buffer.alloc(16);
    quantity.writeBigUInt64LE(component.quantityX64 & ((1n << 64n) - 1n), 0);
    quantity.writeBigUInt64LE(component.quantityX64 >> 64n, 8);
    items.push(Buffer.from(component.feedId));
    items.push(Buffer.from(component.sourceConfig));
    items.push(quantity);
  }
  return hashv(items);
}

function u64Le(value: bigint): Buffer {
  const out = Buffer.alloc(8);
  out.writeBigUInt64LE(value);
  return out;
}

function u128Le(value: bigint): Buffer {
  const out = Buffer.alloc(16);
  out.writeBigUInt64LE(value & ((1n << 64n) - 1n), 0);
  out.writeBigUInt64LE(value >> 64n, 8);
  return out;
}

export function computeCompositeComponentSnapshotHash(
  header: Pick<CompositeSnapshotHeader, "componentCount" | "components">,
): Buffer {
  if (
    header.componentCount < MIN_COMPOSITE_COMPONENTS ||
    header.componentCount > MAX_COMPOSITE_COMPONENTS ||
    header.components.length < header.componentCount
  ) {
    throw new Error("InvalidCompositeSnapshot");
  }
  const items: Uint8Array[] = [
    Buffer.from("MIMIR_COMPOSITE_SNAPSHOT_COMPONENTS_V1", "ascii"),
  ];
  for (let index = 0; index < header.componentCount; index += 1) {
    const component = header.components[index];
    items.push(Buffer.from(component.feedId));
    items.push(u64Le(component.snapshotRevision));
    items.push(u64Le(component.snapshotSlot));
    items.push(u128Le(component.priceX64));
    items.push(u128Le(component.contributionX64));
  }
  return hashv(items);
}

function computeCompositeFeedIdForHeader(
  header: Pick<
    CompositeFeedConfigHeader,
    "creator" | "quoteMint" | "priceExponent" | "componentCount" | "componentSetHash"
  >,
): Buffer {
  const priceExponent = Buffer.alloc(4);
  priceExponent.writeInt32LE(header.priceExponent, 0);
  return hashv([
    Buffer.from("MIMIR_COMPOSITE_FEED_ID_V1", "ascii"),
    Buffer.from(header.creator),
    Buffer.from(header.quoteMint),
    priceExponent,
    Buffer.from([header.componentCount]),
    Buffer.from(header.componentSetHash),
  ]);
}


function readU16(data: Buffer, offset: number): number {
  return data.readUInt16LE(offset);
}

function readU32(data: Buffer, offset: number): number {
  return data.readUInt32LE(offset);
}

function readU64(data: Buffer, offset: number): bigint {
  return data.readBigUInt64LE(offset);
}

function readI64(data: Buffer, offset: number): bigint {
  return data.readBigInt64LE(offset);
}

function readU128(data: Buffer, offset: number): bigint {
  return data.readBigUInt64LE(offset) | (data.readBigUInt64LE(offset + 8) << 64n);
}




export function normalizedRegistryAdapterVersionMask(rawMask: number): number {
  return rawMask === 0 ? 1 << VERSION_V0 : rawMask;
}

export function registrySupportsAdapterVersion(
  registry: OracleRegistryHeader,
  adapterType: number,
  adapterVersion: number,
): boolean {
  if (!isKnownSourceAdapterType(adapterType)) throw new Error("InvalidEnum");
  if (
    !Number.isInteger(adapterVersion) ||
    adapterVersion < 0 ||
    adapterVersion > MAX_SUPPORTED_SOURCE_ADAPTER_VERSION ||
    !sourceAdapterSupportsVersion(adapterType, adapterVersion)
  ) return false;
  const rawMask = registry.supportedAdapterVersionMasks[adapterType];
  if (rawMask === undefined) throw new Error("InvalidRegistry");
  if (
    rawMask !== 0 &&
    (rawMask < 0 ||
      (rawMask & ~((1 << VERSION_V1) | (1 << VERSION_V0))) !== 0 ||
      (rawMask & (1 << VERSION_V0)) === 0 ||
      (rawMask & (1 << VERSION_V1)) !== 0 &&
        !sourceAdapterSupportsVersion(adapterType, VERSION_V1))
  ) return false;
  return (normalizedRegistryAdapterVersionMask(rawMask) & (1 << adapterVersion)) !== 0;
}

export function verifyRegistryAdapterVersionPolicy(
  registry: OracleRegistryHeader,
): void {
  if (
    registry.supportedAdapterMask === 0n ||
    (registry.supportedAdapterMask & ~EXECUTABLE_SOURCE_ADAPTER_MASK_V0) !== 0n
  ) {
    throw new Error("InvalidRegistry");
  }

  const supportedVersionBits = (1 << (MAX_SUPPORTED_SOURCE_ADAPTER_VERSION + 1)) - 1;
  for (let adapterType = 0; adapterType < REGISTRY_ADAPTER_VERSION_MASK_COUNT; adapterType += 1) {
    const rawMask = registry.supportedAdapterVersionMasks[adapterType] ?? 0;
    const adapterBit = 1n << BigInt(adapterType);
    if ((registry.supportedAdapterMask & adapterBit) === 0n) {
      if (rawMask !== 0) throw new Error("InvalidRegistry");
      continue;
    }
    if (rawMask !== 0 &&
      ((rawMask & ~supportedVersionBits) !== 0 ||
        (rawMask & (1 << VERSION_V0)) === 0 ||
        ((rawMask & (1 << VERSION_V1)) !== 0 &&
          !sourceAdapterSupportsVersion(adapterType, VERSION_V1)))) {
      throw new Error("InvalidRegistry");
    }
  }
}


export function decodeCompositeFeedConfigHeader(
  input: Uint8Array,
  programId = CANONICAL_MIMIR_PROGRAM_ID,
): CompositeFeedConfigHeader {
  const data = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (data.length < COMPOSITE_FEED_CONFIG_HEADER_LEN) {
    throw new Error("InvalidAccountData");
  }
  if (
    !eqBytes(
      data.subarray(
        COMPOSITE_CONFIG_OFFSETS.magic,
        COMPOSITE_CONFIG_OFFSETS.magic + 8,
      ),
      COMPOSITE_FEED_CONFIG_MAGIC,
    )
  ) {
    throw new Error("InvalidMagic");
  }
  if (readU16(data, COMPOSITE_CONFIG_OFFSETS.version) !== VERSION_V0) {
    throw new Error("UnsupportedVersion");
  }
  if (
    readU16(data, COMPOSITE_CONFIG_OFFSETS.headerLen) !==
    COMPOSITE_FEED_CONFIG_HEADER_LEN
  ) {
    throw new Error("InvalidHeaderLength");
  }
  if (readU32(data, COMPOSITE_CONFIG_OFFSETS.flags) !== 0) {
    throw new Error("InvalidCompositeFeed");
  }

  const componentCount = data[COMPOSITE_CONFIG_OFFSETS.componentCount];
  if (
    componentCount < MIN_COMPOSITE_COMPONENTS ||
    componentCount > MAX_COMPOSITE_COMPONENTS
  ) {
    throw new Error("InvalidCompositeFeed");
  }

  const components = [];
  for (let index = 0; index < componentCount; index += 1) {
    const offset =
      COMPOSITE_CONFIG_OFFSETS.components + index * COMPOSITE_COMPONENT_CONFIG_LEN;
    const feedId = bytes32(data, offset + COMPOSITE_COMPONENT_OFFSETS.feedId);
    const sourceConfig = bytes32(
      data,
      offset + COMPOSITE_COMPONENT_OFFSETS.feedConfig,
    );
    const quantityX64 = readU128(
      data,
      offset + COMPOSITE_COMPONENT_OFFSETS.quantityX64,
    );
    if (isZeroBytes(feedId) || isZeroBytes(sourceConfig) || quantityX64 === 0n) {
      throw new Error("InvalidCompositeFeed");
    }
    for (const prior of components) {
      if (
        eqBytes(prior.feedId, feedId) ||
        eqBytes(prior.sourceConfig, sourceConfig)
      ) {
        throw new Error("InvalidCompositeFeed");
      }
    }
    components.push({ feedId, sourceConfig, quantityX64 });
  }
  for (let index = componentCount; index < MAX_COMPOSITE_COMPONENTS; index += 1) {
    const offset =
      COMPOSITE_CONFIG_OFFSETS.components + index * COMPOSITE_COMPONENT_CONFIG_LEN;
    if (
      !isZeroBytes(
        data.subarray(offset, offset + COMPOSITE_COMPONENT_CONFIG_LEN),
      )
    ) {
      throw new Error("InvalidAccountData");
    }
  }

  const header = {
    compositeFeedId: bytes32(data, COMPOSITE_CONFIG_OFFSETS.feedId),
    creator: bytes32(data, COMPOSITE_CONFIG_OFFSETS.creator),
    quoteMint: bytes32(data, COMPOSITE_CONFIG_OFFSETS.quoteMint),
    solConversionSourceConfig: bytes32(
      data,
      COMPOSITE_CONFIG_OFFSETS.solConversionSourceConfig,
    ),
    priceExponent: data.readInt32LE(COMPOSITE_CONFIG_OFFSETS.priceExponent),
    status: data[COMPOSITE_CONFIG_OFFSETS.status],
    routeabilityCap: data[COMPOSITE_CONFIG_OFFSETS.routeabilityCap],
    riskTier: data[COMPOSITE_CONFIG_OFFSETS.riskTier],
    componentCount,
    maxSnapshotAgeSlots: readU16(
      data,
      COMPOSITE_CONFIG_OFFSETS.maxSnapshotAgeSlots,
    ),
    maxComponentSnapshotAgeSlots: readU16(
      data,
      COMPOSITE_CONFIG_OFFSETS.maxComponentSnapshotAgeSlots,
    ),
    maxComponentConfidenceBps: readU16(
      data,
      COMPOSITE_CONFIG_OFFSETS.maxComponentConfidenceBps,
    ),
    maxComponentDispersionBps: readU16(
      data,
      COMPOSITE_CONFIG_OFFSETS.maxComponentDispersionBps,
    ),
    componentSetHash: bytes32(data, COMPOSITE_CONFIG_OFFSETS.componentSetHash),
    registryEpoch: readU64(data, COMPOSITE_CONFIG_OFFSETS.registryEpoch),
    configRevision: readU64(data, COMPOSITE_CONFIG_OFFSETS.configRevision),
    adminConfigRevisionAtCreation: readU64(
      data,
      COMPOSITE_CONFIG_OFFSETS.adminConfigRevisionAtCreation,
    ),
    bump: data[COMPOSITE_CONFIG_OFFSETS.bump],
    components,
  };

  if (
    isZeroBytes(header.compositeFeedId) ||
    isZeroBytes(header.creator) ||
    isZeroBytes(header.quoteMint) ||
    isZeroBytes(header.componentSetHash) ||
    header.status !== 1 ||
    header.routeabilityCap !== RouteabilityStatus.SafetyOnly ||
    header.riskTier !== RiskTier.Unrated ||
    header.maxSnapshotAgeSlots === 0 ||
    header.maxComponentSnapshotAgeSlots === 0 ||
    header.maxComponentConfidenceBps > 10_000 ||
    header.maxComponentDispersionBps > 10_000 ||
    header.configRevision === 0n ||
    header.registryEpoch === 0n ||
    header.adminConfigRevisionAtCreation === 0n
  ) {
    throw new Error("InvalidCompositeFeed");
  }
  const expectedComponentSetHash = computeCompositeComponentSetHashForHeader(
    header,
    programId,
  );
  const expectedCompositeFeedId = computeCompositeFeedIdForHeader(header);
  const [, expectedCompositeFeedConfigBump] = findCompositeFeedConfigPda(
    header.compositeFeedId,
    programId,
  );
  if (
    !eqBytes(header.componentSetHash, expectedComponentSetHash) ||
    !eqBytes(header.compositeFeedId, expectedCompositeFeedId) ||
    header.bump !== expectedCompositeFeedConfigBump
  ) {
    throw new Error("InvalidCompositeFeed");
  }

  return header;
}

export function decodeCompositeSnapshotHeader(
  input: Uint8Array,
  programId: PublicKey = CANONICAL_MIMIR_PROGRAM_ID,
): CompositeSnapshotHeader {
  const header = decodeMimirBrowserCompositeSnapshotHeader(input);
  const [expectedCompositeConfig] = findCompositeFeedConfigPda(
    header.compositeFeedId,
    programId,
  );
  if (!eqBytes(header.compositeConfig, expectedCompositeConfig.toBytes())) {
    throw new Error("InvalidCompositeSnapshot");
  }
  return header;
}




export function decodeGovernancePolicyHeader(input: Uint8Array): GovernancePolicyHeader {
  const data = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (data.length < GOVERNANCE_POLICY_HEADER_LEN) {
    throw new Error("InvalidAccountData");
  }
  if (
    !eqBytes(
      data.subarray(
        GOVERNANCE_POLICY_OFFSETS.magic,
        GOVERNANCE_POLICY_OFFSETS.magic + 8,
      ),
      GOVERNANCE_POLICY_MAGIC,
    )
  ) {
    throw new Error("InvalidMagic");
  }
  if (readU16(data, GOVERNANCE_POLICY_OFFSETS.version) !== VERSION_V0) {
    throw new Error("UnsupportedVersion");
  }
  if (
    readU16(data, GOVERNANCE_POLICY_OFFSETS.headerLen) !==
    GOVERNANCE_POLICY_HEADER_LEN
  ) {
    throw new Error("InvalidHeaderLength");
  }

  const header = {
    authority: bytes32(data, GOVERNANCE_POLICY_OFFSETS.authority),
    signer0: bytes32(data, GOVERNANCE_POLICY_OFFSETS.signer0),
    signer1: bytes32(data, GOVERNANCE_POLICY_OFFSETS.signer1),
    signer2: bytes32(data, GOVERNANCE_POLICY_OFFSETS.signer2),
    threshold: data[GOVERNANCE_POLICY_OFFSETS.threshold],
    status: data[GOVERNANCE_POLICY_OFFSETS.status],
    bump: data[GOVERNANCE_POLICY_OFFSETS.bump],
    minDelaySlots: readU64(data, GOVERNANCE_POLICY_OFFSETS.minDelaySlots),
    actionTtlSlots: readU64(data, GOVERNANCE_POLICY_OFFSETS.actionTtlSlots),
    revision: readU64(data, GOVERNANCE_POLICY_OFFSETS.revision),
  };

  validateEnum(header.status, GovernancePolicyStatus.Paused);
  if (
    isZeroBytes(header.authority) ||
    isZeroBytes(header.signer0) ||
    isZeroBytes(header.signer1) ||
    isZeroBytes(header.signer2) ||
    header.threshold === 0 ||
    header.threshold > 3 ||
    header.minDelaySlots === 0n ||
    header.actionTtlSlots <= header.minDelaySlots ||
    header.revision === 0n ||
    eqBytes(header.signer0, header.signer1) ||
    eqBytes(header.signer0, header.signer2) ||
    eqBytes(header.signer1, header.signer2)
  ) {
    throw new Error("InvalidGovernancePolicy");
  }
  return header;
}

export function decodeGovernanceActionHeader(input: Uint8Array): GovernanceActionHeader {
  const data = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (data.length < GOVERNANCE_ACTION_HEADER_LEN) {
    throw new Error("InvalidAccountData");
  }
  if (
    !eqBytes(
      data.subarray(
        GOVERNANCE_ACTION_OFFSETS.magic,
        GOVERNANCE_ACTION_OFFSETS.magic + 8,
      ),
      GOVERNANCE_ACTION_MAGIC,
    )
  ) {
    throw new Error("InvalidMagic");
  }
  if (readU16(data, GOVERNANCE_ACTION_OFFSETS.version) !== VERSION_V0) {
    throw new Error("UnsupportedVersion");
  }
  if (
    readU16(data, GOVERNANCE_ACTION_OFFSETS.headerLen) !==
    GOVERNANCE_ACTION_HEADER_LEN
  ) {
    throw new Error("InvalidHeaderLength");
  }

  const header = {
    policy: bytes32(data, GOVERNANCE_ACTION_OFFSETS.policy),
    actionHash: bytes32(data, GOVERNANCE_ACTION_OFFSETS.actionHash),
    targetKind: data[GOVERNANCE_ACTION_OFFSETS.targetKind],
    status: data[GOVERNANCE_ACTION_OFFSETS.status],
    approvalMask: data[GOVERNANCE_ACTION_OFFSETS.approvalMask],
    threshold: data[GOVERNANCE_ACTION_OFFSETS.threshold],
    proposedSlot: readU64(data, GOVERNANCE_ACTION_OFFSETS.proposedSlot),
    effectiveSlot: readU64(data, GOVERNANCE_ACTION_OFFSETS.effectiveSlot),
    expiresSlot: readU64(data, GOVERNANCE_ACTION_OFFSETS.expiresSlot),
    revision: readU64(data, GOVERNANCE_ACTION_OFFSETS.revision),
    bump: data[GOVERNANCE_ACTION_OFFSETS.bump],
  };

  validateEnum(header.status, GovernanceActionStatus.Consumed);
  if (
    (header.targetKind !== GovernanceActionTargetKind.Registry &&
      header.targetKind !== GovernanceActionTargetKind.Policy) ||
    isZeroBytes(header.actionHash) ||
    header.threshold === 0 ||
    header.threshold > 3 ||
    header.expiresSlot <= header.effectiveSlot ||
    header.revision === 0n
  ) {
    throw new Error("InvalidGovernanceAction");
  }
  return header;
}

export function decodeOracleAdmissionHeader(input: Uint8Array): OracleAdmissionHeader {
  const data = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (data.length < ORACLE_ADMISSION_HEADER_LEN) {
    throw new Error("InvalidAccountData");
  }
  if (
    !eqBytes(
      data.subarray(
        ORACLE_ADMISSION_OFFSETS.magic,
        ORACLE_ADMISSION_OFFSETS.magic + 8,
      ),
      ORACLE_ADMISSION_MAGIC,
    )
  ) {
    throw new Error("InvalidMagic");
  }
  if (readU16(data, ORACLE_ADMISSION_OFFSETS.version) !== VERSION_V0) {
    throw new Error("UnsupportedVersion");
  }
  if (
    readU16(data, ORACLE_ADMISSION_OFFSETS.headerLen) !==
    ORACLE_ADMISSION_HEADER_LEN
  ) {
    throw new Error("InvalidHeaderLength");
  }
  if (
    data
      .subarray(
        ORACLE_ADMISSION_OFFSETS.reserved0,
        ORACLE_ADMISSION_OFFSETS.feedId,
      )
      .some((byte) => byte !== 0) ||
    data
      .subarray(
        ORACLE_ADMISSION_OFFSETS.reservedTail,
        ORACLE_ADMISSION_HEADER_LEN,
      )
      .some((byte) => byte !== 0)
  ) {
    throw new Error("InvalidAccountData");
  }
  const header = {
    feedId: bytes32(data, ORACLE_ADMISSION_OFFSETS.feedId),
    feedConfig: bytes32(data, ORACLE_ADMISSION_OFFSETS.feedConfig),
    sourcingPlan: bytes32(data, ORACLE_ADMISSION_OFFSETS.sourcingPlan),
    anchorPolicyHash: bytes32(
      data,
      ORACLE_ADMISSION_OFFSETS.anchorPolicyHash,
    ),
    oracleParityReportHash: bytes32(
      data,
      ORACLE_ADMISSION_OFFSETS.oracleParityReportHash,
    ),
    oracleParityProofHash: bytes32(
      data,
      ORACLE_ADMISSION_OFFSETS.oracleParityProofHash,
    ),
    tierAEvidenceBundleHash: bytes32(
      data,
      ORACLE_ADMISSION_OFFSETS.tierAEvidenceBundleHash,
    ),
    signerPubkeyHash: bytes32(data, ORACLE_ADMISSION_OFFSETS.signerPubkeyHash),
    reportSlot: readU64(data, ORACLE_ADMISSION_OFFSETS.reportSlot),
    validUntilSlot: readU64(data, ORACLE_ADMISSION_OFFSETS.validUntilSlot),
    revision: readU64(data, ORACLE_ADMISSION_OFFSETS.revision),
    status: data[ORACLE_ADMISSION_OFFSETS.status],
    bump: data[ORACLE_ADMISSION_OFFSETS.bump],
  };
  validateEnum(header.status, OracleAdmissionStatus.Revoked);
  if (
    isZeroBytes(header.feedId) ||
    isZeroBytes(header.feedConfig) ||
    isZeroBytes(header.sourcingPlan) ||
    isZeroBytes(header.anchorPolicyHash) ||
    isZeroBytes(header.oracleParityReportHash) ||
    isZeroBytes(header.oracleParityProofHash) ||
    isZeroBytes(header.tierAEvidenceBundleHash) ||
    isZeroBytes(header.signerPubkeyHash) ||
    header.validUntilSlot < header.reportSlot ||
    header.revision === 0n
  ) {
    throw new Error("InvalidOracleAdmission");
  }
  return header;
}

export function decodeAdminConfigHeader(input: Uint8Array): AdminConfigHeader {
  const data = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (data.length !== ADMIN_CONFIG_HEADER_LEN) {
    throw new Error("InvalidAccountData");
  }
  if (
    !eqBytes(
      data.subarray(ADMIN_CONFIG_OFFSETS.magic, ADMIN_CONFIG_OFFSETS.magic + 8),
      ADMIN_CONFIG_MAGIC,
    )
  ) {
    throw new Error("InvalidMagic");
  }
  if (readU16(data, ADMIN_CONFIG_OFFSETS.version) !== VERSION_V1) {
    throw new Error("UnsupportedVersion");
  }
  if (readU16(data, ADMIN_CONFIG_OFFSETS.headerLen) !== ADMIN_CONFIG_HEADER_LEN) {
    throw new Error("InvalidHeaderLength");
  }
  if (
    data
      .subarray(ADMIN_CONFIG_OFFSETS.reserved1, ADMIN_CONFIG_OFFSETS.feeTreasury)
      .some((byte) => byte !== 0) ||
    data
      .subarray(89, ADMIN_CONFIG_OFFSETS.compositeRefreshFeeLamports)
      .some((byte) => byte !== 0)
  ) {
    throw new Error("InvalidAdminConfig");
  }

  const header = {
    compositeOwnerShareBps: readU16(
      data,
      ADMIN_CONFIG_OFFSETS.compositeOwnerShareBps,
    ),
    adminAuthority: bytes32(data, ADMIN_CONFIG_OFFSETS.adminAuthority),
    feedCreationCollateralMint: bytes32(data, ADMIN_CONFIG_OFFSETS.collateralMint),
    feedCreationCollateralAmountRaw: readU64(
      data,
      ADMIN_CONFIG_OFFSETS.collateralAmountRaw,
    ),
    feedCreationCollateralRequired: data[ADMIN_CONFIG_OFFSETS.collateralRequired],
    compositeRefreshFeeLamports: readU64(
      data,
      ADMIN_CONFIG_OFFSETS.compositeRefreshFeeLamports,
    ),
    feeTreasury: bytes32(data, ADMIN_CONFIG_OFFSETS.feeTreasury),
    configRevision: readU64(data, ADMIN_CONFIG_OFFSETS.configRevision),
    rentRecoveryDestination: bytes32(
      data,
      ADMIN_CONFIG_OFFSETS.rentRecoveryDestination,
    ),
    status: data[ADMIN_CONFIG_OFFSETS.status],
    bump: data[ADMIN_CONFIG_OFFSETS.bump],
  };

  if (
    header.status !== AdminConfigStatus.Active
  ) {
    throw new Error("InvalidAdminConfig");
  }
  if (
    isZeroBytes(header.adminAuthority) ||
    isZeroBytes(header.feeTreasury) ||
    isZeroBytes(header.rentRecoveryDestination) ||
    header.configRevision === 0n ||
    header.feedCreationCollateralRequired > 1 ||
    header.compositeOwnerShareBps > 10_000
  ) {
    throw new Error("InvalidAdminConfig");
  }
  if (
    header.feedCreationCollateralRequired === 1 &&
    (isZeroBytes(header.feedCreationCollateralMint) ||
      header.feedCreationCollateralAmountRaw === 0n)
  ) {
    throw new Error("InvalidAdminConfig");
  }
  return header;
}

export function calculateFeedFeeVaultClaims(
  feeVault: FeedFeeVaultHeader,
): FeedFeeVaultClaimSummary {
  if (feeVault.ownerClaimedLamports > feeVault.ownerGeneratedLamports) {
    throw new Error("InvalidFeedFeeVault");
  }
  const ownerClaimableLamports =
    feeVault.ownerGeneratedLamports - feeVault.ownerClaimedLamports;
  return {
    eligible: ownerClaimableLamports > 0n,
    ownerGeneratedLamports: feeVault.ownerGeneratedLamports,
    ownerClaimedLamports: feeVault.ownerClaimedLamports,
    ownerClaimableLamports,
  };
}

export function decodeFeedFeeVaultHeader(input: Uint8Array): FeedFeeVaultHeader {
  const data = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (data.length !== FEED_FEE_VAULT_HEADER_LEN) {
    throw new Error("InvalidAccountData");
  }
  if (
    !eqBytes(
      data.subarray(
        FEED_FEE_VAULT_OFFSETS.magic,
        FEED_FEE_VAULT_OFFSETS.magic + 8,
      ),
      FEED_FEE_VAULT_MAGIC,
    )
  ) {
    throw new Error("InvalidMagic");
  }
  if (readU16(data, FEED_FEE_VAULT_OFFSETS.version) !== VERSION_V1) {
    throw new Error("UnsupportedVersion");
  }
  if (
    readU16(data, FEED_FEE_VAULT_OFFSETS.headerLen) !==
    FEED_FEE_VAULT_HEADER_LEN
  ) {
    throw new Error("InvalidHeaderLength");
  }
  if (
    data
      .subarray(FEED_FEE_VAULT_OFFSETS.flags, FEED_FEE_VAULT_OFFSETS.feedId)
      .some((byte) => byte !== 0) ||
    data
      .subarray(
        FEED_FEE_VAULT_OFFSETS.reservedTail,
        FEED_FEE_VAULT_HEADER_LEN,
      )
      .some((byte) => byte !== 0)
  ) {
    throw new Error("InvalidFeedFeeVault");
  }

  const header = {
    feedId: bytes32(data, FEED_FEE_VAULT_OFFSETS.feedId),
    compositeConfig: bytes32(data, FEED_FEE_VAULT_OFFSETS.compositeConfig),
    identityAsset: bytes32(data, FEED_FEE_VAULT_OFFSETS.identityAsset),
    ownerGeneratedLamports: readU64(
      data,
      FEED_FEE_VAULT_OFFSETS.ownerGeneratedLamports,
    ),
    totalRefreshFeesLamports: readU64(
      data,
      FEED_FEE_VAULT_OFFSETS.totalRefreshFeesLamports,
    ),
    ownerClaimedLamports: readU64(
      data,
      FEED_FEE_VAULT_OFFSETS.ownerClaimedLamports,
    ),
    treasuryPaidLamports: readU64(
      data,
      FEED_FEE_VAULT_OFFSETS.treasuryPaidLamports,
    ),
    lastAccrualConfigRevision: readU64(
      data,
      FEED_FEE_VAULT_OFFSETS.lastAccrualConfigRevision,
    ),
    status: data[FEED_FEE_VAULT_OFFSETS.status],
    bump: data[FEED_FEE_VAULT_OFFSETS.bump],
  };

  validateEnum(header.status, FeedFeeVaultStatus.Active);
  if (
    header.status !== FeedFeeVaultStatus.Active ||
    isZeroBytes(header.feedId) ||
    isZeroBytes(header.compositeConfig) ||
    isZeroBytes(header.identityAsset) ||
    header.ownerClaimedLamports > header.ownerGeneratedLamports ||
    header.ownerGeneratedLamports + header.treasuryPaidLamports !==
      header.totalRefreshFeesLamports ||
    (header.totalRefreshFeesLamports === 0n) !==
      (header.lastAccrualConfigRevision === 0n)
  ) {
    throw new Error("InvalidFeedFeeVault");
  }
  calculateFeedFeeVaultClaims(header);
  return header;
}

export function decodeFeedReservationHeader(input: Uint8Array): FeedReservationHeader {
  const data = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (data.length < FEED_RESERVATION_HEADER_LEN) {
    throw new Error("InvalidAccountData");
  }
  if (!eqBytes(data.subarray(RESERVATION_OFFSETS.magic, RESERVATION_OFFSETS.magic + 8), FEED_RESERVATION_MAGIC)) {
    throw new Error("InvalidMagic");
  }
  if (readU16(data, RESERVATION_OFFSETS.version) !== VERSION_V0) {
    throw new Error("UnsupportedVersion");
  }
  if (readU16(data, RESERVATION_OFFSETS.headerLen) !== FEED_RESERVATION_HEADER_LEN) {
    throw new Error("InvalidHeaderLength");
  }
  if (
    data.subarray(RESERVATION_OFFSETS.flags, RESERVATION_OFFSETS.flags + 4).some((byte) => byte !== 0) ||
    data.subarray(RESERVATION_OFFSETS.bump + 1, RESERVATION_OFFSETS.registryEpoch).some((byte) => byte !== 0) ||
    data.subarray(RESERVATION_OFFSETS.reservationRevision + 8, FEED_RESERVATION_HEADER_LEN).some((byte) => byte !== 0)
  ) {
    throw new Error("InvalidFeedReservation");
  }

  const header = {
    feedId: bytes32(data, RESERVATION_OFFSETS.feedId),
    authority: bytes32(data, RESERVATION_OFFSETS.authority),
    baseMint: bytes32(data, RESERVATION_OFFSETS.baseMint),
    quoteMint: bytes32(data, RESERVATION_OFFSETS.quoteMint),
    maxRiskTier: data[RESERVATION_OFFSETS.maxRiskTier],
    status: data[RESERVATION_OFFSETS.status],
    bump: data[RESERVATION_OFFSETS.bump],
    registryEpoch: readU64(data, RESERVATION_OFFSETS.registryEpoch),
    reservationRevision: readU64(data, RESERVATION_OFFSETS.reservationRevision),
  };

  validateEnum(header.maxRiskTier, RiskTier.TierA);
  validateEnum(header.status, FeedReservationStatus.Revoked);
  const zero = new Uint8Array(32);
  if (
    eqBytes(header.feedId, zero) ||
    eqBytes(header.authority, zero) ||
    eqBytes(header.baseMint, zero) ||
    eqBytes(header.quoteMint, zero) ||
    eqBytes(header.baseMint, header.quoteMint) ||
    header.maxRiskTier === RiskTier.Unrated ||
    header.reservationRevision === 0n
  ) {
    throw new Error("InvalidFeedReservation");
  }
  return header;
}


export function computeLifecycleSourcingPlanHash(
  plan: LifecycleSourcingPlanHeader,
): Buffer {
  const u16 = (value: number) => {
    const out = Buffer.alloc(2);
    out.writeUInt16LE(value);
    return out;
  };
  const i32 = Buffer.alloc(4);
  i32.writeInt32LE(plan.priceExponent);
  return hashv([
    Buffer.from("MIMIR_MINT_ORACLE_PLAN_V3", "ascii"),
    Buffer.from([plan.hashSchemeVersion]),
    u16(plan.ringVersion),
    Buffer.from([plan.accountsBindingVersion]),
    plan.feedId,
    u16(plan.planId),
    u16(plan.planVersion),
    Buffer.from([
      plan.profile,
      plan.riskTier,
      plan.minSources,
      plan.minVenues,
      plan.minCorrelationGroups,
    ]),
    u16(plan.maxDispersionBps),
    u16(plan.maxSourceActivityAgeSlots),
    i32,
    plan.baseMint,
    plan.quoteMint,
    plan.sourceSetHash,
    plan.accountsHash,
    plan.twapState,
    plan.anchorPolicyHash,
    u64Le(plan.adapterMask),
  ]);
}

export function decodeLifecycleSourcingPlanHeader(
  input: Uint8Array,
): LifecycleSourcingPlanHeader {
  if (input.byteLength !== SOURCING_PLAN_HEADER_LEN) {
    throw new Error("InvalidLifecycleSourcingPlan");
  }
  const data = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  const plan: LifecycleSourcingPlanHeader = {
    ...decodeSourcingPlanHeader(data),
    hashSchemeVersion: data[PLAN_OFFSETS.hashSchemeVersion],
    ringVersion: readU16(data, PLAN_OFFSETS.ringVersion),
    accountsBindingVersion: data[PLAN_OFFSETS.accountsBindingVersion],
  };
  if (
    plan.hashSchemeVersion !== PLAN_HASH_SCHEME_MERKLE_V1 ||
    plan.ringVersion !== PLAN_CANONICAL_RING_VERSION_MERKLE_V1 ||
    plan.accountsBindingVersion !== PLAN_ACCOUNTS_BINDING_STATIC_V1 ||
    data.subarray(PLAN_OFFSETS.reservedTail).some((byte) => byte !== 0) ||
    plan.status !== PlanStatus.Active ||
    plan.minSources < 1 ||
    plan.minSources > MAX_TWAP_AGGREGATION_SOURCES ||
    plan.adapterMask === 0n ||
    isZeroBytes(plan.sourceSetHash) ||
    isZeroBytes(plan.accountsHash) ||
    isZeroBytes(plan.anchorPolicyHash) ||
    !eqBytes(plan.planHash, computeLifecycleSourcingPlanHash(plan))
  ) {
    throw new Error("InvalidLifecycleSourcingPlan");
  }
  return plan;
}

function lifecycleSourceLeaf(source: SourceConfigHeader): Buffer {
  const material = Buffer.alloc(362);
  let offset = 0;
  material[offset++] = 1;
  for (const value of [source.feedId]) { Buffer.from(value).copy(material, offset); offset += 32; }
  for (const value of [source.sourceIndex, source.adapterType, source.status, source.direction]) material[offset++] = value;
  for (const value of [source.adapterVersion, source.venueGroup, source.operatorGroup, source.liquidityOwnerGroup,
    source.routeCorrelationGroup, source.quoteAssetGroup, source.bridgeOrWrapperGroup, source.oracleSourceClass,
    source.upgradeAuthorityGroup, source.maxSourceWeightBps]) { material.writeUInt16LE(value, offset); offset += 2; }
  for (const value of [source.minLiquidityNative, source.minDepthTo50BpsNative]) {
    material.writeBigUInt64LE(value & ((1n << 64n) - 1n), offset);
    material.writeBigUInt64LE(value >> 64n, offset + 8);
    offset += 16;
  }
  for (const value of [source.programId, source.poolOrMarket, source.baseVault, source.quoteVault,
    source.baseMint, source.quoteMint, source.tokenProgram, source.vaultAuthority]) {
    Buffer.from(value).copy(material, offset); offset += 32;
  }
  for (const value of [source.sourceConfigRevision, source.sourceSetRevision]) {
    material.writeBigUInt64LE(value, offset); offset += 8;
  }
  material[offset++] = source.bump;
  if (offset !== material.length) throw new Error("InvalidLifecycleSourceSet");
  return hashv([Buffer.from("MIMIR_SOURCE_CONFIG_LEAF_V1", "ascii"), material]);
}

export function computeLifecycleSourceSetRoot(
  feedId: Uint8Array,
  sourceConfigs: readonly SourceConfigHeader[],
): Buffer {
  if (sourceConfigs.length < 1 || sourceConfigs.length > MAX_TWAP_AGGREGATION_SOURCES) {
    throw new Error("InvalidLifecycleSourceSet");
  }
  let nodes = Array.from({ length: PLAN_MEMBERSHIP_LEAF_COUNT_V1 }, (_, index) =>
    index < sourceConfigs.length
      ? lifecycleSourceLeaf(sourceConfigs[index]!)
      : hashv([Buffer.from("MIMIR_SOURCE_CONFIG_EMPTY_V1", "ascii"), Buffer.from([1]), feedId, Buffer.from([index])]),
  );
  for (let level = 0; nodes.length > 1; level += 1) {
    const parents: Buffer[] = [];
    for (let index = 0; index < nodes.length; index += 2) {
      parents.push(hashv([Buffer.from("MIMIR_MERKLE_NODE_V1", "ascii"), Buffer.from([1, level, index / 2]), nodes[index]!, nodes[index + 1]!]));
    }
    nodes = parents;
  }
  return nodes[0]!;
}


export function verifySourceConfigHeader(
  sourceConfig: SourceConfigHeader,
  expectedFeedId: Uint8Array,
  expectedSourceIndex: number,
): void {
  if (!eqBytes(sourceConfig.feedId, expectedFeedId) || sourceConfig.sourceIndex !== expectedSourceIndex) {
    throw new Error("InvalidSourceConfig");
  }
  if (sourceConfig.status !== SourceStatus.Active) throw new Error("SourceConfigNotActive");
  if (!sourceAdapterSupportsVersion(sourceConfig.adapterType, sourceConfig.adapterVersion)) {
    throw new Error("UnsupportedVersion");
  }
  if (sourceConfig.sourceConfigRevision === 0n || sourceConfig.sourceSetRevision === 0n) {
    throw new Error("InvalidSourceConfig");
  }
}



export function readRaydiumClmmPoolAmmConfig(poolStateData: Uint8Array): Bytes32 {
  const data = Buffer.from(
    poolStateData.buffer,
    poolStateData.byteOffset,
    poolStateData.byteLength,
  );
  if (
    data.length <= RAYDIUM_CLMM_POOL_OFFSET_AMM_CONFIG + 31 ||
    !eqBytes(
      data.subarray(0, RAYDIUM_CLMM_POOL_STATE_DISCRIMINATOR.length),
      RAYDIUM_CLMM_POOL_STATE_DISCRIMINATOR,
    )
  ) {
    throw new Error("InvalidRaydiumClmmPoolState");
  }
  return bytes32(data, RAYDIUM_CLMM_POOL_OFFSET_AMM_CONFIG);
}

export function readRaydiumClmmPoolObservationKey(poolStateData: Uint8Array): Bytes32 {
  const data = Buffer.from(poolStateData.buffer, poolStateData.byteOffset, poolStateData.byteLength);
  if (data.length !== 1544 || !eqBytes(data.subarray(0, 8), RAYDIUM_CLMM_POOL_STATE_DISCRIMINATOR)) {
    throw new Error("InvalidRaydiumClmmPoolState");
  }
  const observation = bytes32(data, 201);
  if (observation.every((byte) => byte === 0)) throw new Error("InvalidRaydiumClmmPoolState");
  return observation;
}





export function projectRaydiumCpmmObservationAfterCrank(
  params: ProjectRaydiumCpmmObservationAfterCrankParams,
): Uint8Array {
  const out = Buffer.from(params.observationData);
  const observationIndex = readU16(
    out,
    RAYDIUM_CPMM_OBSERVATION_STATE_INDEX_OFFSET,
  );
  const latestOffset = raydiumCpmmObservationOffset(observationIndex);
  const latestTimestamp = readU64(
    out,
    latestOffset + RAYDIUM_CPMM_OBSERVATION_TIMESTAMP_OFFSET,
  );
  let lastUpdateTimestamp = readU64(
    out,
    RAYDIUM_CPMM_OBSERVATION_STATE_LAST_UPDATE_TIMESTAMP_OFFSET,
  );
  if (lastUpdateTimestamp === 0n) {
    lastUpdateTimestamp = latestTimestamp;
    writeU64(
      out,
      RAYDIUM_CPMM_OBSERVATION_STATE_LAST_UPDATE_TIMESTAMP_OFFSET,
      lastUpdateTimestamp,
    );
  }
  const timeSinceLastObservation =
    params.currentUnixTs > latestTimestamp
      ? params.currentUnixTs - latestTimestamp
      : 0n;
  const timeSinceLastUpdate =
    params.currentUnixTs > lastUpdateTimestamp
      ? params.currentUnixTs - lastUpdateTimestamp
      : 0n;
  if (timeSinceLastObservation === 0n || timeSinceLastUpdate === 0n) {
    return out;
  }
  const nextCumulative0 =
    readU128(
      out,
      latestOffset +
        RAYDIUM_CPMM_OBSERVATION_CUMULATIVE_TOKEN0_PRICE_X32_OFFSET,
    ) + params.token0PriceX32 * timeSinceLastUpdate;
  const nextCumulative1 =
    readU128(
      out,
      latestOffset +
        RAYDIUM_CPMM_OBSERVATION_CUMULATIVE_TOKEN1_PRICE_X32_OFFSET,
    ) + params.token1PriceX32 * timeSinceLastUpdate;
  let writeOffset = latestOffset;
  if (
    timeSinceLastObservation >=
    RAYDIUM_CPMM_OBSERVATION_UPDATE_DURATION_SECS
  ) {
    const nextIndex =
      observationIndex ===
      RAYDIUM_CPMM_OBSERVATION_STATE_OBSERVATION_COUNT - 1
        ? 0
        : observationIndex + 1;
    out.writeUInt16LE(nextIndex, RAYDIUM_CPMM_OBSERVATION_STATE_INDEX_OFFSET);
    writeOffset = raydiumCpmmObservationOffset(nextIndex);
    writeU64(
      out,
      writeOffset + RAYDIUM_CPMM_OBSERVATION_TIMESTAMP_OFFSET,
      params.currentUnixTs,
    );
  }
  writeU128Wrapping(
    out,
    writeOffset +
      RAYDIUM_CPMM_OBSERVATION_CUMULATIVE_TOKEN0_PRICE_X32_OFFSET,
    nextCumulative0,
  );
  writeU128Wrapping(
    out,
    writeOffset +
      RAYDIUM_CPMM_OBSERVATION_CUMULATIVE_TOKEN1_PRICE_X32_OFFSET,
    nextCumulative1,
  );
  writeU64(
    out,
    RAYDIUM_CPMM_OBSERVATION_STATE_LAST_UPDATE_TIMESTAMP_OFFSET,
    params.currentUnixTs,
  );
  return out;
}



export function computeRaydiumCpmmNativeTwapPriceX64ForFeed(params: {
  poolStateAddress: Uint8Array;
  poolStateData: Uint8Array;
  sourceConfig: SourceConfigHeader;
  feedConfig: FeedConfigHeader;
  direction: number;
  sample: RaydiumCpmmNativeTwapObservationSample;
}): bigint {
  if (
    params.poolStateAddress.length !== 32 ||
    !eqBytes(params.poolStateAddress, params.sourceConfig.poolOrMarket) ||
    params.direction !== params.sourceConfig.direction
  ) {
    throw new Error("InvalidSourceConfig");
  }
  const token0IsBase = raydiumCpmmPoolToken0IsBaseForFeed(
    params.poolStateData,
    params.feedConfig,
    params.sourceConfig,
  );
  assertRaydiumCpmmNativeTwapSampleMatchesPool(
    params.poolStateData,
    params.sample,
  );
  return normalizedCpmmNativeTwapPriceX64({
    token0IsBase,
    direction: params.sourceConfig.direction,
    baseDecimals: params.feedConfig.baseDecimals,
    quoteDecimals: params.feedConfig.quoteDecimals,
    oldTimestamp: params.sample.oldTimestamp,
    newTimestamp: params.sample.newTimestamp,
    oldCumulativeToken0PriceX32: params.sample.oldCumulativeToken0PriceX32,
    newCumulativeToken0PriceX32: params.sample.newCumulativeToken0PriceX32,
    oldCumulativeToken1PriceX32: params.sample.oldCumulativeToken1PriceX32,
    newCumulativeToken1PriceX32: params.sample.newCumulativeToken1PriceX32,
  });
}


export function decodeSourceObservationRingHeader(input: Uint8Array): SourceObservationRingHeader {
  const data = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (data.length !== SOURCE_RING_HEADER_LEN) {
    throw new Error("InvalidAccountData");
  }
  if (!eqBytes(data.subarray(RING_OFFSETS.magic, RING_OFFSETS.magic + 8), SOURCE_RING_MAGIC)) {
    throw new Error("InvalidMagic");
  }
  if (readU16(data, RING_OFFSETS.version) !== VERSION_V0) {
    throw new Error("UnsupportedVersion");
  }
  if (readU16(data, RING_OFFSETS.headerLen) !== SOURCE_RING_HEADER_LEN) {
    throw new Error("InvalidHeaderLength");
  }

  const header = decodeMimirBrowserSourceRingFields(data);

  validateEnum(header.status, SourceStatus.Paused);
  if (!isKnownSourceAdapterType(header.adapterType)) throw new Error("InvalidEnum");
  validateEnum(header.observationKind, ObservationKind.Bucket);
  const zero = new Uint8Array(32);
  if (
    header.sourceIndex > MAX_SOURCE_INDEX ||
    header.sampleCount === 0 ||
    header.capacity === 0 ||
    header.sampleCount > header.capacity ||
    header.head >= header.capacity ||
    header.oldestSlot > header.newestSlot ||
    header.lastActivitySlot > header.newestSlot ||
    header.lastPriceX64 === 0n ||
    header.lastConfidenceBps > 10_000 ||
    header.lastSpreadBps > 10_000 ||
    header.lastDepthTo50BpsNative === 0n ||
    header.lastLiquidityNative === 0n ||
    header.cumulativePriceX64 === 0n ||
    header.cumulativeSlotDelta === 0n ||
    header.sourceConfigRevision === 0n ||
    header.sourceSetRevision === 0n ||
    eqBytes(header.lastObservationHash, zero) ||
    eqBytes(header.sourceConfig, zero) ||
    eqBytes(header.poolOrMarket, zero) ||
    eqBytes(header.selectedPlanHash, zero) ||
    header.lastEconLossFloorNative === 0n ||
    header.lastCapitalRequiredFloorNative === 0n ||
    header.lastFeeRatePpm === 0n ||
    header.lastFeeRatePpm > 1_000_000n ||
    header.econLossBandBps !== CAP_MODEL_ECON_LOSS_BAND_BPS ||
    header.sourceWeightBps === 0 ||
    header.sourceWeightBps > 10_000 ||
    header.feeSource > FEE_SOURCE_DLMM_PAIR
  ) {
    throw new Error("InvalidSourceRing");
  }
  return header;
}

export function decodeSourceObservationRingV1Header(input: Uint8Array): SourceObservationRingV1Header {
  return decodeMimirBrowserSourceRingV1(input);
}

/** Structural tail decoding only; callers still authenticate owner/PDA/context, Clock, freshness, quality, and caps. */
export function decodeSourceObservationRingDammOnlyBTailV1(input: Uint8Array) {
  return decodeMimirBrowserSourceRingDammOnlyBTailV1(input);
}

export function decodeSourceTemporalModuleV1(input: Uint8Array, ring: SourceObservationRingV1Header) {
  return decodeMimirBrowserSourceTemporalModuleV1(input, ring);
}

export function decodeCpmmQuietTemporalModuleV2(input: Uint8Array, ring: SourceObservationRingV1Header) {
  return decodeMimirBrowserCpmmQuietTemporalModuleV2(input, ring);
}

export function verifySourceObservationRingHeader(
  ring: SourceObservationRingHeader | SourceObservationRingV1Header,
  expectedFeedId: Uint8Array,
  expectedSourceIndex: number,
  expectedRingVersion: number,
  expectedPlanHash: Uint8Array,
  clockSlot: bigint,
  maxObservationAgeSlots: number,
): void {
  if (
    !eqBytes(ring.feedId, expectedFeedId) ||
    ring.sourceIndex !== expectedSourceIndex ||
    ring.ringVersion !== expectedRingVersion
  ) {
    throw new Error("InvalidSourceRing");
  }
  if (ring.status !== SourceStatus.Active) throw new Error("SourceRingNotActive");
  if (!eqBytes(ring.selectedPlanHash, expectedPlanHash)) throw new Error("InvalidPlan");
  const nativeV1 = "completedEndSlot" in ring;
  if (nativeV1 && ring.windowFlags !== 3) throw new Error("InvalidSourceRing");
  const activitySlot = nativeV1 ? ring.completedEndSlot : ring.lastActivitySlot;
  if (ring.newestSlot > clockSlot || activitySlot > clockSlot) {
    throw new Error("StaleSourceActivity");
  }
  if (
    (!nativeV1 && clockSlot - ring.newestSlot > BigInt(maxObservationAgeSlots)) ||
    clockSlot - activitySlot > BigInt(maxObservationAgeSlots)
  ) {
    throw new Error("StaleSourceActivity");
  }
}

export function decodeSourceObservationBucketHeader(input: Uint8Array): SourceObservationBucketHeader {
  const data = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (data.length < SOURCE_BUCKET_HEADER_LEN) throw new Error("InvalidAccountData");
  if (
    !eqBytes(
      data.subarray(SOURCE_BUCKET_OFFSETS.magic, SOURCE_BUCKET_OFFSETS.magic + 8),
      SOURCE_BUCKET_MAGIC,
    )
  ) {
    throw new Error("InvalidMagic");
  }
  if (readU16(data, SOURCE_BUCKET_OFFSETS.version) !== VERSION_V0) {
    throw new Error("UnsupportedVersion");
  }
  if (readU16(data, SOURCE_BUCKET_OFFSETS.headerLen) !== SOURCE_BUCKET_HEADER_LEN) {
    throw new Error("InvalidHeaderLength");
  }

  const header = {
    feedId: bytes32(data, SOURCE_BUCKET_OFFSETS.feedId),
    sourceIndex: data[SOURCE_BUCKET_OFFSETS.sourceIndex],
    status: data[SOURCE_BUCKET_OFFSETS.status],
    ringVersion: readU16(data, SOURCE_BUCKET_OFFSETS.ringVersion),
    bucketSpanSlots: readU16(data, SOURCE_BUCKET_OFFSETS.bucketSpanSlots),
    updateCount: readU16(data, SOURCE_BUCKET_OFFSETS.updateCount),
    bucketStartSlot: readU64(data, SOURCE_BUCKET_OFFSETS.bucketStartSlot),
    firstObservationSlot: readU64(data, SOURCE_BUCKET_OFFSETS.firstObservationSlot),
    newestObservationSlot: readU64(data, SOURCE_BUCKET_OFFSETS.newestObservationSlot),
    sourceActivitySlotMin: readU64(data, SOURCE_BUCKET_OFFSETS.sourceActivitySlotMin),
    openPriceX64: readU128(data, SOURCE_BUCKET_OFFSETS.openPriceX64),
    closePriceX64: readU128(data, SOURCE_BUCKET_OFFSETS.closePriceX64),
    minPriceX64: readU128(data, SOURCE_BUCKET_OFFSETS.minPriceX64),
    maxPriceX64: readU128(data, SOURCE_BUCKET_OFFSETS.maxPriceX64),
    sumPriceX64: readU128(data, SOURCE_BUCKET_OFFSETS.sumPriceX64),
    sumWeight: readU128(data, SOURCE_BUCKET_OFFSETS.sumWeight),
    depthTo50BpsMin: readU128(data, SOURCE_BUCKET_OFFSETS.depthTo50BpsMin),
    liquidityMin: readU128(data, SOURCE_BUCKET_OFFSETS.liquidityMin),
    confidenceMaxBps: readU16(data, SOURCE_BUCKET_OFFSETS.confidenceMaxBps),
    spreadMaxBps: readU16(data, SOURCE_BUCKET_OFFSETS.spreadMaxBps),
    sourceConfigRevision: readU64(data, SOURCE_BUCKET_OFFSETS.sourceConfigRevision),
    sourceSetRevision: readU64(data, SOURCE_BUCKET_OFFSETS.sourceSetRevision),
    sourceRing: bytes32(data, SOURCE_BUCKET_OFFSETS.sourceRing),
    selectedPlanHash: bytes32(data, SOURCE_BUCKET_OFFSETS.selectedPlanHash),
    lastObservationHash: bytes32(data, SOURCE_BUCKET_OFFSETS.lastObservationHash),
    bump: data[SOURCE_BUCKET_OFFSETS.bump],
    econLossFloorMinNative: readU128(
      data,
      SOURCE_BUCKET_OFFSETS.econLossFloorMinNative,
    ),
    capitalRequiredFloorMinNative: readU128(
      data,
      SOURCE_BUCKET_OFFSETS.capitalRequiredFloorMinNative,
    ),
    econLossBandBps: readU16(data, SOURCE_BUCKET_OFFSETS.econLossBandBps),
    sourceWeightBps: readU16(data, SOURCE_BUCKET_OFFSETS.sourceWeightBps),
    routeCorrelationGroup: readU16(
      data,
      SOURCE_BUCKET_OFFSETS.routeCorrelationGroup,
    ),
    capModelFlags: readU16(data, SOURCE_BUCKET_OFFSETS.capModelFlags),
  };

  validateEnum(header.status, SourceStatus.Paused);
  const zero = new Uint8Array(32);
  const bucketEndSlot = header.bucketStartSlot + BigInt(header.bucketSpanSlots);
  if (
    header.sourceIndex > MAX_SOURCE_INDEX ||
    header.bucketSpanSlots === 0 ||
    header.updateCount === 0 ||
    header.firstObservationSlot < header.bucketStartSlot ||
    header.newestObservationSlot < header.firstObservationSlot ||
    header.newestObservationSlot >= bucketEndSlot ||
    header.sourceActivitySlotMin > header.newestObservationSlot ||
    header.openPriceX64 === 0n ||
    header.closePriceX64 === 0n ||
    header.minPriceX64 === 0n ||
    header.maxPriceX64 === 0n ||
    header.minPriceX64 > header.maxPriceX64 ||
    header.sumPriceX64 === 0n ||
    header.sumWeight === 0n ||
    header.depthTo50BpsMin === 0n ||
    header.liquidityMin === 0n ||
    header.confidenceMaxBps > 10_000 ||
    header.spreadMaxBps > 10_000 ||
    header.sourceConfigRevision === 0n ||
    header.sourceSetRevision === 0n ||
    eqBytes(header.sourceRing, zero) ||
    eqBytes(header.selectedPlanHash, zero) ||
    eqBytes(header.lastObservationHash, zero) ||
    header.econLossFloorMinNative === 0n ||
    header.capitalRequiredFloorMinNative === 0n ||
    header.econLossBandBps !== CAP_MODEL_ECON_LOSS_BAND_BPS ||
    header.sourceWeightBps === 0 ||
    header.sourceWeightBps > 10_000
  ) {
    throw new Error("InvalidSourceBucket");
  }
  return header;
}

export function verifySourceObservationBucketHeader(
  bucket: SourceObservationBucketHeader,
  expectedFeedId: Uint8Array,
  expectedSourceIndex: number,
  expectedRingVersion: number,
  expectedBucketSpanSlots: number,
  expectedBucketStartSlot: bigint,
  expectedSourceRing: Uint8Array,
  expectedPlanHash: Uint8Array,
): void {
  if (
    !eqBytes(bucket.feedId, expectedFeedId) ||
    bucket.sourceIndex !== expectedSourceIndex ||
    bucket.ringVersion !== expectedRingVersion ||
    bucket.bucketSpanSlots !== expectedBucketSpanSlots ||
    bucket.bucketStartSlot !== expectedBucketStartSlot ||
    !eqBytes(bucket.sourceRing, expectedSourceRing)
  ) {
    throw new Error("InvalidSourceBucket");
  }
  if (bucket.status !== SourceStatus.Active) throw new Error("SourceBucketNotActive");
  if (!eqBytes(bucket.selectedPlanHash, expectedPlanHash)) throw new Error("InvalidPlan");
}

export function decodeFeedObservationBucketHeader(input: Uint8Array): FeedObservationBucketHeader {
  const data = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (data.length < FEED_BUCKET_HEADER_LEN) throw new Error("InvalidAccountData");
  if (!eqBytes(data.subarray(FEED_BUCKET_OFFSETS.magic, FEED_BUCKET_OFFSETS.magic + 8), FEED_BUCKET_MAGIC)) {
    throw new Error("InvalidMagic");
  }
  if (readU16(data, FEED_BUCKET_OFFSETS.version) !== VERSION_V0) {
    throw new Error("UnsupportedVersion");
  }
  if (readU16(data, FEED_BUCKET_OFFSETS.headerLen) !== FEED_BUCKET_HEADER_LEN) {
    throw new Error("InvalidHeaderLength");
  }

  const sourceTableCount = data[FEED_BUCKET_OFFSETS.sourceTableCount];
  if (sourceTableCount === 0) {
    throw new Error("InvalidFeedBucket");
  }

  const header = {
    feedId: bytes32(data, FEED_BUCKET_OFFSETS.feedId),
    twapVersion: readU16(data, FEED_BUCKET_OFFSETS.twapVersion),
    status: data[FEED_BUCKET_OFFSETS.status],
    sourceCount: data[FEED_BUCKET_OFFSETS.sourceCount],
    bucketSpanSlots: readU16(data, FEED_BUCKET_OFFSETS.bucketSpanSlots),
    coverageRatioBps: readU16(data, FEED_BUCKET_OFFSETS.coverageRatioBps),
    bucketStartSlot: readU64(data, FEED_BUCKET_OFFSETS.bucketStartSlot),
    firstObservationSlot: readU64(data, FEED_BUCKET_OFFSETS.firstObservationSlot),
    newestObservationSlot: readU64(data, FEED_BUCKET_OFFSETS.newestObservationSlot),
    sourceActivitySlotMin: readU64(data, FEED_BUCKET_OFFSETS.sourceActivitySlotMin),
    openPriceX64: readU128(data, FEED_BUCKET_OFFSETS.openPriceX64),
    closePriceX64: readU128(data, FEED_BUCKET_OFFSETS.closePriceX64),
    twapPriceX64: readU128(data, FEED_BUCKET_OFFSETS.twapPriceX64),
    minPriceX64: readU128(data, FEED_BUCKET_OFFSETS.minPriceX64),
    maxPriceX64: readU128(data, FEED_BUCKET_OFFSETS.maxPriceX64),
    sumPriceX64: readU128(data, FEED_BUCKET_OFFSETS.sumPriceX64),
    sumWeight: readU128(data, FEED_BUCKET_OFFSETS.sumWeight),
    depthTo50BpsMin: readU128(data, FEED_BUCKET_OFFSETS.depthTo50BpsMin),
    liquidityMin: readU128(data, FEED_BUCKET_OFFSETS.liquidityMin),
    confidenceMaxBps: readU16(data, FEED_BUCKET_OFFSETS.confidenceMaxBps),
    spreadMaxBps: readU16(data, FEED_BUCKET_OFFSETS.spreadMaxBps),
    maxDispersionBps: readU16(data, FEED_BUCKET_OFFSETS.maxDispersionBps),
    revision: readU64(data, FEED_BUCKET_OFFSETS.revision),
    sourceSetRevision: readU64(data, FEED_BUCKET_OFFSETS.sourceSetRevision),
    sourceMask: readU64(data, FEED_BUCKET_OFFSETS.sourceMask),
    sourceBucketUpdateCountSum: readU64(data, FEED_BUCKET_OFFSETS.sourceBucketUpdateCountSum),
    selectedPlanHash: bytes32(data, FEED_BUCKET_OFFSETS.selectedPlanHash),
    correlationMaskHash: bytes32(data, FEED_BUCKET_OFFSETS.correlationMaskHash),
    aggregationHash: bytes32(data, FEED_BUCKET_OFFSETS.aggregationHash),
    bump: data[FEED_BUCKET_OFFSETS.bump],
    attackerSetEconLossFloorNative: readU128(
      data,
      FEED_BUCKET_OFFSETS.attackerSetEconLossFloorNative,
    ),
    attackerSetCapitalRequiredFloorNative: readU128(
      data,
      FEED_BUCKET_OFFSETS.attackerSetCapitalRequiredFloorNative,
    ),
    attackerSetWeightBps: readU16(
      data,
      FEED_BUCKET_OFFSETS.attackerSetWeightBps,
    ),
    attackerSetSourceCount: data[FEED_BUCKET_OFFSETS.attackerSetSourceCount],
    effectiveSourceCount: data[FEED_BUCKET_OFFSETS.effectiveSourceCount],
    capModelFlags: readU16(data, FEED_BUCKET_OFFSETS.capModelFlags),
    econLossBandBps: readU16(data, FEED_BUCKET_OFFSETS.econLossBandBps),
    attackerSourceMask: readU64(data, FEED_BUCKET_OFFSETS.attackerSourceMask),
    sourceTableCount,
    sourceCapEntries: decodeSourceCapEntriesV2(
      data,
      FEED_BUCKET_OFFSETS.sourceTable,
      sourceTableCount,
    ),
  };

  validateEnum(header.status, TwapStatus.Paused);
  const zero = new Uint8Array(32);
  const bucketEndSlot = header.bucketStartSlot + BigInt(header.bucketSpanSlots);
  if (
    header.sourceCount === 0 ||
    header.sourceCount > MAX_TWAP_AGGREGATION_SOURCES ||
    header.bucketSpanSlots === 0 ||
    header.coverageRatioBps > 10_000 ||
    header.firstObservationSlot < header.bucketStartSlot ||
    header.newestObservationSlot < header.firstObservationSlot ||
    header.newestObservationSlot >= bucketEndSlot ||
    header.sourceActivitySlotMin > header.newestObservationSlot ||
    header.openPriceX64 === 0n ||
    header.closePriceX64 === 0n ||
    header.twapPriceX64 === 0n ||
    header.minPriceX64 === 0n ||
    header.maxPriceX64 === 0n ||
    header.minPriceX64 > header.maxPriceX64 ||
    header.sumPriceX64 === 0n ||
    header.sumWeight === 0n ||
    header.depthTo50BpsMin === 0n ||
    header.liquidityMin === 0n ||
    header.confidenceMaxBps > 10_000 ||
    header.spreadMaxBps > 10_000 ||
    header.maxDispersionBps > 10_000 ||
    header.revision === 0n ||
    header.sourceSetRevision === 0n ||
    header.sourceMask === 0n ||
    bitCountU64(header.sourceMask) < header.sourceCount ||
    header.sourceBucketUpdateCountSum === 0n ||
    eqBytes(header.selectedPlanHash, zero) ||
    eqBytes(header.correlationMaskHash, zero) ||
    eqBytes(header.aggregationHash, zero) ||
    header.attackerSetEconLossFloorNative === 0n ||
    header.attackerSetCapitalRequiredFloorNative === 0n ||
    header.attackerSetWeightBps < CAP_MODEL_ATTACKER_WEIGHT_THRESHOLD_BPS ||
    header.attackerSetWeightBps > 10_000 ||
    header.attackerSetSourceCount === 0 ||
    header.attackerSetSourceCount > CAP_MODEL_MAX_SOURCES ||
    header.effectiveSourceCount === 0 ||
    header.effectiveSourceCount > CAP_MODEL_MAX_SOURCES ||
    header.attackerSetSourceCount > header.effectiveSourceCount ||
    header.econLossBandBps !== CAP_MODEL_ECON_LOSS_BAND_BPS ||
    header.attackerSourceMask === 0n ||
    header.sourceTableCount === 0 ||
    header.sourceTableCount > CAP_MODEL_MAX_SOURCES ||
    !validCapModelSourceTable(header)
  ) {
    throw new Error("InvalidFeedBucket");
  }
  return header;
}

export function verifyFeedObservationBucketHeader(
  bucket: FeedObservationBucketHeader,
  expectedFeedId: Uint8Array,
  expectedTwapVersion: number,
  expectedBucketSpanSlots: number,
  expectedBucketStartSlot: bigint,
  expectedPlanHash: Uint8Array,
  expectedCorrelationMaskHash: Uint8Array,
): void {
  if (
    !eqBytes(bucket.feedId, expectedFeedId) ||
    bucket.twapVersion !== expectedTwapVersion ||
    bucket.bucketSpanSlots !== expectedBucketSpanSlots ||
    bucket.bucketStartSlot !== expectedBucketStartSlot
  ) {
    throw new Error("InvalidFeedBucket");
  }
  if (bucket.status !== TwapStatus.Active) throw new Error("FeedBucketNotActive");
  if (
    !eqBytes(bucket.selectedPlanHash, expectedPlanHash) ||
    !eqBytes(bucket.correlationMaskHash, expectedCorrelationMaskHash)
  ) {
    throw new Error("InvalidPlan");
  }
}


export function verifyFeedTwapStateHeader(
  twap: FeedTwapStateHeader,
  expectedFeedId: Uint8Array,
  expectedTwapVersion: number,
  expectedPlanHash: Uint8Array,
  clockSlot: bigint,
  maxTwapAgeSlots: number,
  maxSourceActivityAgeSlots = maxTwapAgeSlots,
): void {
  if (!eqBytes(twap.feedId, expectedFeedId) || twap.twapVersion !== expectedTwapVersion) {
    throw new Error("InvalidTwapState");
  }
  if (twap.status !== TwapStatus.Active) throw new Error("TwapStateNotActive");
  if (twap.revision === 0n || twap.sourceSetRevision === 0n) throw new Error("InvalidTwapState");
  if (!eqBytes(twap.selectedPlanHash, expectedPlanHash)) throw new Error("InvalidPlan");
  if (twap.shortEndSlot > clockSlot || twap.mediumEndSlot > clockSlot || twap.longEndSlot > clockSlot) {
    throw new Error("StaleSnapshot");
  }
  if (clockSlot - twap.shortEndSlot > BigInt(maxTwapAgeSlots)) throw new Error("StaleSnapshot");
  if (twap.sourceActivitySlotMin > clockSlot) throw new Error("StaleSourceActivity");
  if (clockSlot - twap.sourceActivitySlotMin > BigInt(maxSourceActivityAgeSlots)) {
    throw new Error("StaleSourceActivity");
  }
}

export function verifySnapshotHeader(
  header: FeedSnapshotHeader,
  policy: SnapshotPolicy,
  context?: {
    snapshot?: PublicKey;
    programId?: PublicKey;
  },
): void {
  if (
    policy.expectedTwapRevision !== 0n &&
    (policy.flags & VerifyFlags.RequireLiveTwapState) === 0
  ) {
    throw new Error("InvalidSnapshotPolicy");
  }
  if (
    policy.expectedSnapshotRevision === 0n ||
    ((policy.flags & VerifyFlags.RequireLiveTwapState) !== 0 &&
      policy.expectedTwapRevision === 0n) ||
    policy.expectedRouteabilityStatus === RouteabilityStatus.Unrated ||
    policy.expectedRouteabilityStatus === RouteabilityStatus.Disabled
  ) {
    throw new Error("InvalidSnapshotPolicy");
  }
  if (!eqBytes(header.feedId, policy.expectedFeedId)) throw new Error("InvalidFeed");
  if ((policy.flags & VerifyFlags.RequireCanonicalSnapshot) !== 0) {
    if (!context?.snapshot) throw new Error("MissingSnapshotAddress");
    const expectedSnapshot = findFeedSnapshotPda(
      policy.expectedFeedId,
      context.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    )[0];
    if (!context.snapshot.equals(expectedSnapshot)) {
      throw new Error("InvalidSnapshotAddress");
    }
  }
  if (!eqBytes(header.sourcingPlanHash, policy.expectedPlanHash)) throw new Error("InvalidPlan");
  if (header.priceExponent !== policy.expectedPriceExponent) throw new Error("InvalidExponent");
  if (
    policy.expectedSnapshotRevision !== 0n &&
    header.snapshotRevision !== policy.expectedSnapshotRevision
  ) {
    throw new Error("UnexpectedSnapshotRevision");
  }
  if (header.status !== SnapshotStatus.Fresh) throw new Error("InvalidStatus");
  if (header.routeabilityStatus !== policy.expectedRouteabilityStatus) {
    throw new Error("InvalidRouteability");
  }
  if ((policy.flags & VerifyFlags.RequireTierA) !== 0 && header.riskTier !== RiskTier.TierA) {
    throw new Error("InvalidRouteability");
  }
  if (header.validUntilSlot < policy.clockSlot) throw new Error("StaleSnapshot");
  if (header.snapshotSlot > policy.clockSlot) throw new Error("StaleSnapshot");
  if (policy.clockSlot - header.snapshotSlot > BigInt(policy.maxSnapshotAgeSlots)) {
    throw new Error("StaleSnapshot");
  }
  if (header.oldestSourceActivitySlot > policy.clockSlot) throw new Error("StaleSourceActivity");
  if (
    policy.clockSlot - header.oldestSourceActivitySlot >
    BigInt(policy.maxSourceActivityAgeSlots)
  ) {
    throw new Error("StaleSourceActivity");
  }
  if (header.quoteStatus !== QuoteStatus.Ok && (policy.flags & VerifyFlags.AllowDepegQuote) === 0) {
    throw new Error("QuoteNotOk");
  }
  if (header.sourceCount < policy.minSourceCount) throw new Error("InsufficientSourceCount");
  if (header.venueCount < policy.minVenueCount) throw new Error("InsufficientVenueCount");
  if (header.correlationGroupCount < policy.minCorrelationGroupCount) {
    throw new Error("InsufficientCorrelationGroupCount");
  }
  if (header.coverageRatioBps < policy.minCoverageRatioBps) {
    throw new Error("InsufficientCoverage");
  }
  if (header.confidenceBps > policy.maxConfidenceBps) throw new Error("ConfidenceTooWide");
  if (header.dispersionBps > policy.maxDispersionBps) throw new Error("DispersionTooWide");
  if (header.riskTier === RiskTier.TierA) {
    const anchored =
      (header.anchorProvider === AnchorProvider.ExternalPrimary ||
        header.anchorProvider === AnchorProvider.ExternalSecondary ||
        header.anchorProvider === AnchorProvider.Custom) &&
      header.anchorStatus === AnchorStatus.Ok &&
      eqBytes(header.anchorPolicyHash, policy.expectedAnchorPolicyHash);
    const nativeException =
      header.anchorProvider === AnchorProvider.NativeOnlyException &&
      (policy.flags & VerifyFlags.AllowNativeException) !== 0 &&
      eqBytes(header.nativeExceptionHash, policy.expectedNativeExceptionHash) &&
      !eqBytes(policy.expectedNativeExceptionHash, new Uint8Array(32));
    if (!anchored && !nativeException) throw new Error("AnchorNotOk");
  }
  const verifiedMaxRecommendedNotional =
    capV2VerifiedMaxRecommendedNotional(header);
  if (policy.notional > verifiedMaxRecommendedNotional) {
    throw new Error("NotionalTooLarge");
  }
}

export function verifyFeedConfigForSnapshot(
  feedConfig: FeedConfigHeader,
  snapshot: FeedSnapshotHeader,
  policy: SnapshotPolicy,
): void {
  if (!eqBytes(feedConfig.feedId, snapshot.feedId) || !eqBytes(feedConfig.feedId, policy.expectedFeedId)) {
    throw new Error("InvalidFeed");
  }
  if (feedConfig.lifecycleState !== FeedLifecycleState.Active) {
    throw new Error("FeedConfigNotActive");
  }
  if (feedConfig.feedConfigRevision !== snapshot.feedConfigRevision) {
    throw new Error("FeedConfigRevisionMismatch");
  }
  if (feedConfig.registryEpoch !== snapshot.registryEpoch) {
    throw new Error("RegistryEpochMismatch");
  }
  if (feedConfig.priceExponent !== snapshot.priceExponent) throw new Error("InvalidExponent");
  if (snapshot.riskTier < feedConfig.riskTier) throw new Error("InvalidRouteability");
  if (snapshot.sourceCount < feedConfig.minSourceCount) throw new Error("InsufficientSourceCount");
  if (snapshot.venueCount < feedConfig.minVenueCount) throw new Error("InsufficientVenueCount");
  if (snapshot.correlationGroupCount < feedConfig.minCorrelationGroupCount) {
    throw new Error("InsufficientCorrelationGroupCount");
  }
  if (snapshot.coverageRatioBps < feedConfig.minCoverageRatioBps) {
    throw new Error("InsufficientCoverage");
  }
  if (snapshot.confidenceBps > feedConfig.maxConfidenceBps) {
    throw new Error("ConfidenceTooWide");
  }
  if (snapshot.dispersionBps > feedConfig.maxDispersionBps) {
    throw new Error("DispersionTooWide");
  }
  if (snapshot.snapshotSlot > policy.clockSlot) throw new Error("StaleSnapshot");
  if (policy.clockSlot - snapshot.snapshotSlot > BigInt(feedConfig.maxSnapshotAgeSlots)) {
    throw new Error("StaleSnapshot");
  }
  if (snapshot.oldestSourceActivitySlot > policy.clockSlot) {
    throw new Error("StaleSourceActivity");
  }
  if (
    policy.clockSlot - snapshot.oldestSourceActivitySlot >
    BigInt(feedConfig.maxSourceActivityAgeSlots)
  ) {
    throw new Error("StaleSourceActivity");
  }
  if (!eqBytes(snapshot.anchorPolicyHash, feedConfig.anchorPolicyHash)) {
    throw new Error("FeedConfigPolicyMismatch");
  }
  if (
    snapshot.anchorProvider === AnchorProvider.NativeOnlyException &&
    !eqBytes(snapshot.nativeExceptionHash, feedConfig.nativeExceptionHash)
  ) {
    throw new Error("FeedConfigPolicyMismatch");
  }
}

export function verifyRegistryForSnapshot(
  registry: OracleRegistryHeader,
  snapshot: FeedSnapshotHeader,
  feedConfig?: FeedConfigHeader,
): void {
  if (registry.status !== RegistryStatus.Active) throw new Error("RegistryNotActive");
  if (registry.registryEpoch < snapshot.registryEpoch) throw new Error("RegistryEpochMismatch");
  if (feedConfig && registry.registryEpoch < feedConfig.registryEpoch) {
    throw new Error("RegistryEpochMismatch");
  }
  if (registry.minFeedConfigVersion > VERSION_V0) throw new Error("UnsupportedVersion");
  verifyRegistryAdapterVersionPolicy(registry);
}

export function verifySourcingPlanForSnapshot(
  plan: SourcingPlanHeader,
  snapshot: FeedSnapshotHeader,
  policy: SnapshotPolicy,
  feedConfig?: FeedConfigHeader,
  registry?: OracleRegistryHeader,
): void {
  if (!eqBytes(plan.feedId, snapshot.feedId)) throw new Error("InvalidFeed");
  if (plan.status !== PlanStatus.Active) throw new Error("SourcingPlanNotActive");
  if (
    plan.planId !== snapshot.sourcingPlanId ||
    plan.planVersion !== snapshot.sourcingPlanVersion ||
    plan.profile !== snapshot.planProfile ||
    !eqBytes(plan.planHash, snapshot.sourcingPlanHash)
  ) {
    throw new Error("InvalidPlan");
  }
  if (plan.priceExponent !== snapshot.priceExponent) throw new Error("InvalidExponent");
  if (snapshot.riskTier < plan.riskTier) throw new Error("InvalidRouteability");
  if (snapshot.sourceCount < plan.minSources) throw new Error("InsufficientSourceCount");
  if (snapshot.venueCount < plan.minVenues) throw new Error("InsufficientVenueCount");
  if (snapshot.correlationGroupCount < plan.minCorrelationGroups) {
    throw new Error("InsufficientCorrelationGroupCount");
  }
  if (snapshot.dispersionBps > plan.maxDispersionBps) throw new Error("DispersionTooWide");
  if (snapshot.oldestSourceActivitySlot > policy.clockSlot) {
    throw new Error("StaleSourceActivity");
  }
  if (
    policy.clockSlot - snapshot.oldestSourceActivitySlot >
    BigInt(plan.maxSourceActivityAgeSlots)
  ) {
    throw new Error("StaleSourceActivity");
  }
  if (!eqBytes(snapshot.anchorPolicyHash, plan.anchorPolicyHash)) {
    throw new Error("InvalidAnchorPolicy");
  }
  const zeroHash = new Uint8Array(32);
  if (eqBytes(plan.planHash, zeroHash)) {
    throw new Error("InvalidPlan");
  }
  if (eqBytes(plan.sourceSetHash, zeroHash) || eqBytes(plan.accountsHash, zeroHash)) {
    throw new Error("InvalidSourcingPlanAccountHash");
  }
  if (
    registry &&
    (registry.supportedAdapterMask === 0n ||
      (plan.adapterMask & registry.supportedAdapterMask) !== plan.adapterMask)
  ) {
    throw new Error("InvalidPlan");
  }
  if (registry) verifyRegistryAdapterVersionPolicy(registry);
  if (feedConfig && !eqBytes(plan.sourceSetHash, feedConfig.sourceSetHash)) {
    throw new Error("InvalidSourcingPlanAccountHash");
  }
}

export function decodeDammReserveTemporalModuleV3(input: Uint8Array, ring: SourceObservationRingV1Header) {
  return decodeMimirBrowserDammReserveTemporalModuleV3(input, ring);
}
