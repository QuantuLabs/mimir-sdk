import type { Address } from "@solana/kit";
import type { MimirBetaInstruction } from "./beta/types.js";
import { verifyMimirMonoPoolRefreshCore, type MimirMonoRefreshCoreInput } from "./internal/nativeMonoRefreshCore.js";
import {
  PublicKey,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  CAP_MODEL_MAX_SOURCES,
  CAP_MODEL_SOURCE_ENTRY_LEN,
  FEED_CONFIG_HEADER_LEN,
  FEED_SNAPSHOT_MIN_HEADER_LEN,
  FEED_TWAP_HEADER_LEN,
  ORACLE_REGISTRY_HEADER_LEN,
  RAYDIUM_CLMM_MAINNET_PROGRAM_ID,
  RAYDIUM_CLMM_POOL_STATE_LEN,
  RAYDIUM_CPMM_POOL_STATE_LEN,
  RAYDIUM_CPMM_NATIVE_TWAP_MIN_WINDOW_SECS,
  RAYDIUM_CPMM_OBSERVATION_STATE_LEN,
  REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_LEN,
  REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_TAG,
  REFRESH_CPMM_SOURCE_AND_FEED_TWAP_LEN,
  REFRESH_CPMM_SOURCE_AND_FEED_TWAP_TAG,
  REFRESH_COMPOSITE_SNAPSHOT_V1_LEN,
  REFRESH_COMPOSITE_SNAPSHOT_V1_TAG,
  REFRESH_FEED_TWAP_FROM_BUCKETS_LEN,
  REFRESH_FEED_TWAP_FROM_BUCKETS_TAG,
  REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_LEN,
  REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_TAG,
  REFRESH_FEED_TWAP_FROM_RINGS_TAG,
  REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_AND_COMPOSITE_SNAPSHOT_V1_LEN,
  REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_AND_COMPOSITE_SNAPSHOT_V1_TAG,
  REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_LEN,
  REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_TAG,
  REFRESH_FIVE_CPMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_FIVE_CPMM_SOURCES_AND_FEED_TWAP_TAG,
  REFRESH_FOUR_CPMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_FOUR_CPMM_SOURCES_AND_FEED_TWAP_TAG,
  REFRESH_FOUR_CPMM_COMPONENT_SOURCE_RINGS_LEN,
  REFRESH_FOUR_CPMM_COMPONENT_SOURCE_RINGS_TAG,
  REFRESH_METEORA_DLMM_SOURCE_AND_FEED_TWAP_LEN,
  REFRESH_METEORA_DLMM_SOURCE_AND_FEED_TWAP_TAG,
  REFRESH_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_TAG,
  REFRESH_ORCA_METEORA_DLMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_ORCA_METEORA_DLMM_SOURCES_AND_FEED_TWAP_TAG,
  REFRESH_ORCA_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_ORCA_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_TAG,
  REFRESH_ORCA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_ORCA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_TAG,
  REFRESH_ORCA_WHIRLPOOL_SOURCE_AND_FEED_TWAP_LEN,
  REFRESH_ORCA_WHIRLPOOL_SOURCE_AND_FEED_TWAP_TAG,
  REFRESH_RAYDIUM_CLMM_SOURCE_AND_FEED_TWAP_LEN,
  REFRESH_RAYDIUM_CLMM_SOURCE_AND_FEED_TWAP_TAG,
  REFRESH_SOURCE_RING_FROM_CPMM_LEN,
  REFRESH_SOURCE_RING_FROM_CPMM_TAG,
  REFRESH_SOURCE_RING_V1_LEN,
  REFRESH_SOURCE_RING_V1_TAG,
  REFRESH_SOURCE_RING_FROM_METEORA_DLMM_LEN,
  REFRESH_SOURCE_RING_FROM_METEORA_DLMM_TAG,
  REFRESH_SOURCE_RING_FROM_ORCA_WHIRLPOOL_LEN,
  REFRESH_SOURCE_RING_FROM_ORCA_WHIRLPOOL_TAG,
  REFRESH_SOURCE_RING_FROM_RAYDIUM_CLMM_LEN,
  REFRESH_SOURCE_RING_FROM_RAYDIUM_CLMM_TAG,
  REFRESH_THREE_CPMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_THREE_CPMM_SOURCES_AND_FEED_TWAP_TAG,
  REFRESH_THREE_CPMM_COMPONENT_SOURCE_RINGS_LEN,
  REFRESH_THREE_CPMM_COMPONENT_SOURCE_RINGS_TAG,
  REFRESH_TWAP_POLICY_LEN,
  REFRESH_TWO_CPMM_COMPONENT_SOURCE_RINGS_LEN,
  REFRESH_TWO_CPMM_COMPONENT_SOURCE_RINGS_TAG,
  REFRESH_TWO_CPMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_TWO_CPMM_SOURCES_AND_FEED_TWAP_TAG,
  SOURCE_CONFIG_HEADER_LEN,
  SOURCE_OFFSETS,
  SOURCE_RING_HEADER_LEN,
  SOURCE_RING_V1_HEADER_LEN,
  SOURCING_PLAN_HEADER_LEN,
} from "./constants.js";
import {
  freshCanonicalAuthority,
  freshPublicKey,
} from "./internal/canonicalAuthority.js";
import {
  findFeedConfigPda,
  findFeedSnapshotPda,
  findFeedTwapPda,
  findNativeTwapProofPda,
  findOracleRegistryPda,
  findMeteoraDlmmObservationStatePda,
  findRaydiumCpmmObservationStatePda,
  findSourceConfigPda,
  findSourceRingPda,
  findSourcingPlanPda,
} from "./pda.js";
import {
  createVerifySnapshotInstruction,
  decodeRefreshCpmmNativeTwapSourceAndFeedTwapData,
  encodeRefreshCpmmNativeTwapSourceAndFeedTwapData,
} from "./instructions.js";
import {
  verifyFeedSnapshotAccount,
  verifyFeedTwapStateAccount,
  verifySourceConfigAccount,
  verifySourceObservationRingAccount,
} from "./account.js";
import {
  decodeFeedConfigHeader,
  decodeLifecycleFeedConfigHeader,
  decodeOracleRegistryHeader,
  decodeFeedSnapshotHeader,
  decodeFeedTwapStateHeader,
  decodeSourceConfigHeader,
  decodeSourceObservationRingV1Header,
  decodeSourcingPlanHeader,
  computeRaydiumCpmmNativeTwapPriceX64,
  extractRaydiumCpmmNativeTwapObservationSample,
  raydiumCpmmPoolToken0IsBaseForFeed,
  readRaydiumCpmmPoolAmmConfig,
  readRaydiumCpmmPoolObservationKey,
} from "./codec.js";

const {
  FeedLifecycleState,
  PlanStatus,
  OFFSETS,
  RegistryStatus,
  SnapshotSource,
  SnapshotStatus,
  SourceAdapterType,
  SourceDirection,
  SourceStatus,
  TWAP_OFFSETS,
  TwapStatus,
  VerifyFlags,
  SYSTEM_PROGRAM_ID,
} = freshCanonicalAuthority(PublicKey);
import type {
  FeedConfigHeader,
  FeedSnapshotHeader,
  FeedTwapStateHeader,
  SnapshotPolicy,
  SourceConfigHeader,
  SourceObservationRingHeader,
  SourcingPlanHeader,
} from "./types.js";

interface FixedTwapRefreshInstructionLayout {
  feedTwapIndex: number;
  feedConfigIndex: number;
  sourcingPlanIndex: number;
  sourceRingIndex?: number;
  sourceConfigIndex?: number;
}

function fixedTwapRefreshInstructionLayout(
  instruction: TransactionInstruction,
): FixedTwapRefreshInstructionLayout | null {
  const tag = instruction.data[0];
  const singleSourceLayout = {
    feedTwapIndex: 2,
    feedConfigIndex: 4,
    sourcingPlanIndex: 5,
    sourceRingIndex: 1,
    sourceConfigIndex: 3,
  } as const;
  const nativeSingleSourceLayout = {
    feedTwapIndex: 2,
    feedConfigIndex: 5,
    sourcingPlanIndex: 6,
    sourceRingIndex: 1,
    sourceConfigIndex: 4,
  } as const;
  const multiSourceLayout = {
    feedTwapIndex: 1,
    feedConfigIndex: 2,
    sourcingPlanIndex: 3,
  } as const;
  if (
    (tag === REFRESH_CPMM_SOURCE_AND_FEED_TWAP_TAG &&
      instruction.data.length === 1 + REFRESH_CPMM_SOURCE_AND_FEED_TWAP_LEN) ||
    (tag === REFRESH_ORCA_WHIRLPOOL_SOURCE_AND_FEED_TWAP_TAG &&
      instruction.data.length === 1 + REFRESH_ORCA_WHIRLPOOL_SOURCE_AND_FEED_TWAP_LEN) ||
    (tag === REFRESH_METEORA_DLMM_SOURCE_AND_FEED_TWAP_TAG &&
      instruction.data.length === 1 + REFRESH_METEORA_DLMM_SOURCE_AND_FEED_TWAP_LEN) ||
    (tag === REFRESH_RAYDIUM_CLMM_SOURCE_AND_FEED_TWAP_TAG &&
      instruction.data.length === 1 + REFRESH_RAYDIUM_CLMM_SOURCE_AND_FEED_TWAP_LEN)
  ) {
    return singleSourceLayout;
  }
  if (
    tag === REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_TAG &&
    instruction.data.length === 1 + REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_LEN
  ) {
    return nativeSingleSourceLayout;
  }
  if (
    (tag === REFRESH_TWO_CPMM_SOURCES_AND_FEED_TWAP_TAG &&
      instruction.data.length === 1 + REFRESH_TWO_CPMM_SOURCES_AND_FEED_TWAP_LEN) ||
    (tag === REFRESH_THREE_CPMM_SOURCES_AND_FEED_TWAP_TAG &&
      instruction.data.length === 1 + REFRESH_THREE_CPMM_SOURCES_AND_FEED_TWAP_LEN) ||
    (tag === REFRESH_FOUR_CPMM_SOURCES_AND_FEED_TWAP_TAG &&
      instruction.data.length === 1 + REFRESH_FOUR_CPMM_SOURCES_AND_FEED_TWAP_LEN) ||
    (tag === REFRESH_FIVE_CPMM_SOURCES_AND_FEED_TWAP_TAG &&
      instruction.data.length === 1 + REFRESH_FIVE_CPMM_SOURCES_AND_FEED_TWAP_LEN) ||
    (tag === REFRESH_ORCA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_TAG &&
      instruction.data.length === 1 + REFRESH_ORCA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN) ||
    (tag === REFRESH_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_TAG &&
      instruction.data.length === 1 + REFRESH_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN) ||
    (tag === REFRESH_ORCA_METEORA_DLMM_SOURCES_AND_FEED_TWAP_TAG &&
      instruction.data.length === 1 + REFRESH_ORCA_METEORA_DLMM_SOURCES_AND_FEED_TWAP_LEN) ||
    (tag === REFRESH_ORCA_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_TAG &&
      instruction.data.length ===
        1 + REFRESH_ORCA_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN)
  ) {
    return multiSourceLayout;
  }
  return null;
}

export interface MimirVerifiedConsumerAccounts {
  snapshot: PublicKey;
  feedConfig?: PublicKey;
  registry?: PublicKey;
  sourcingPlan?: PublicKey;
  feedTwap?: PublicKey;
}

export interface MimirAuditedDirectReadConsumerContract {
  auditId: string;
  consumerProgramId: PublicKey;
  requiresTwapRead?: boolean;
}

export interface MimirCompositeConsumerAccounts {
  compositeSnapshot: PublicKey;
  compositeConfig?: PublicKey;
}

export interface CreateMimirAuditedDirectReadConsumerInstructionsArgs
  extends MimirVerifiedConsumerAccounts {
  policy: SnapshotPolicy;
  consumerInstruction: TransactionInstruction;
  auditedConsumer: MimirAuditedDirectReadConsumerContract;
  preReadInstructions: readonly TransactionInstruction[];
  programId?: PublicKey;
  requireRevisionBinding?: boolean;
}

export interface CreateMimirRefreshReadConsumerInstructionsArgs
  extends MimirVerifiedConsumerAccounts {
  policy: SnapshotPolicy;
  consumerInstruction: TransactionInstruction;
  preReadInstructions: readonly TransactionInstruction[];
  programId?: PublicKey;
  requireRevisionBinding?: boolean;
  requiresTwapRead?: boolean;
}

export interface CreateMimirCompositeRefreshReadConsumerInstructionsArgs
  extends MimirCompositeConsumerAccounts {
  consumerInstruction: TransactionInstruction;
  preReadInstructions: readonly TransactionInstruction[];
  programId?: PublicKey;
}

export interface MimirMonoPoolRefreshAccounts {
  feedSnapshot: PublicKey;
  feedConfig: PublicKey;
  registry: PublicKey;
  sourcingPlan: PublicKey;
  feedTwap: PublicKey;
  sourceConfig: PublicKey;
  sourceRing: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  poolOrMarket: PublicKey;
  ammConfig?: PublicKey;
  observationState: PublicKey;
  dlmmBinArrays?: readonly PublicKey[];
}

export interface VerifyMimirMonoPoolRefreshReadBundleArgs {
  programId: PublicKey;
  instructions: readonly [TransactionInstruction, TransactionInstruction];
  expected: {
    payer: PublicKey;
    feedId: Uint8Array;
    twapVersion: number;
    simulationContextSlot: bigint;
    sourceSetSiblings: readonly Uint8Array[];
    accountsSiblings: readonly Uint8Array[];
    accounts: MimirMonoPoolRefreshAccounts;
    token2022MintAccount?: { address: PublicKey; owner: PublicKey; executable: boolean; data: Uint8Array };
    token2022SelectedVaultAccount?: { address: PublicKey; owner: PublicKey; executable: boolean; data: Uint8Array };
    previous: {
      snapshot: { owner: PublicKey; data: Uint8Array };
      twap: { owner: PublicKey; data: Uint8Array };
      sourceRing: { owner: PublicKey; data: Uint8Array };
    };
    post: {
      snapshot: { owner: PublicKey; data: Uint8Array };
      twap: { owner: PublicKey; data: Uint8Array };
      sourceRing: { owner: PublicKey; data: Uint8Array };
    };
    feedConfig: { owner: PublicKey; data: Uint8Array };
    sourcingPlan: { owner: PublicKey; data: Uint8Array };
    sourceConfig: { owner: PublicKey; data: Uint8Array };
    registry: { owner: PublicKey; data: Uint8Array };
    pool: { owner: PublicKey; data: Uint8Array };
    observation: { owner: PublicKey; data: Uint8Array };
    clock: { data: Uint8Array };
  };
}

export interface VerifiedMimirMonoPoolRefreshReadBundle {
  proofClass: "native-cumulative";
  sourceIndex: number;
  previousTwapRevision: bigint;
  nextTwapRevision: bigint;
  actualTwapRevision: bigint;
  previousSnapshotRevision: bigint;
  nextSnapshotRevision: bigint;
  actualSnapshotRevision: bigint;
  sourceRing: PublicKey;
  poolOrMarket: PublicKey;
  observationState: PublicKey;
}

function samePubkey(a: PublicKey, b: PublicKey): boolean {
  return a.equals(b);
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return Buffer.from(a).equals(Buffer.from(b));
}

function sameDecodedValue(actual: unknown, expected: unknown): boolean {
  if (actual instanceof Uint8Array && expected instanceof Uint8Array) {
    return sameBytes(actual, expected);
  }
  if (Array.isArray(actual) || Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      Array.isArray(expected) &&
      actual.length === expected.length &&
      actual.every((value, index) => sameDecodedValue(value, expected[index]))
    );
  }
  if (
    actual !== null &&
    expected !== null &&
    typeof actual === "object" &&
    typeof expected === "object"
  ) {
    const actualRecord = actual as Record<string, unknown>;
    const expectedRecord = expected as Record<string, unknown>;
    const actualKeys = Object.keys(actualRecord);
    const expectedKeys = Object.keys(expectedRecord);
    return (
      actualKeys.length === expectedKeys.length &&
      actualKeys.every(
        (key) =>
          Object.prototype.hasOwnProperty.call(expectedRecord, key) &&
          sameDecodedValue(actualRecord[key], expectedRecord[key]),
      )
    );
  }
  return actual === expected;
}

function assertNativeBundle(condition: boolean): asserts condition {
  if (!condition) throw new Error("InvalidMimirMonoPoolRefreshReadBundle");
}

type CapturedHeaderFieldKind = "number" | "bigint" | "bytes32";
type CapturedHeaderField = readonly [name: string, kind: CapturedHeaderFieldKind];

function captureExactBytes(value: unknown, expectedLength: number): Buffer {
  assertNativeBundle(value instanceof Uint8Array);
  const length = value.length;
  assertNativeBundle(length === expectedLength);
  const captured = Buffer.allocUnsafe(expectedLength);
  for (let index = 0; index < expectedLength; index += 1) {
    captured[index] = value[index]!;
  }
  return captured;
}

function captureBytes(value: unknown): Buffer {
  assertNativeBundle(value instanceof Uint8Array);
  return Buffer.from(value);
}

function capturePublicKey(value: unknown): PublicKey {
  assertNativeBundle(value instanceof PublicKey);
  const bytes = PublicKey.prototype.toBuffer.call(value);
  return new PublicKey(captureExactBytes(bytes, 32));
}

function assertExactHeaderShape(
  value: unknown,
  fields: readonly CapturedHeaderField[],
): asserts value is Record<string, unknown> {
  assertNativeBundle(value !== null && typeof value === "object");
  const prototype = Object.getPrototypeOf(value);
  assertNativeBundle(prototype === Object.prototype || prototype === null);

  // `for..in` is the narrowest standard primitive that permits a constant-space,
  // early-exit enumerable-own-key count. No attacker-sized key array is created.
  let enumerableOwnFieldCount = 0;
  for (const key in value) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
    enumerableOwnFieldCount += 1;
    assertNativeBundle(enumerableOwnFieldCount <= fields.length);
  }
  assertNativeBundle(enumerableOwnFieldCount === fields.length);

  for (let index = 0; index < fields.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, fields[index]![0]);
    assertNativeBundle(
      descriptor !== undefined && descriptor.enumerable === true,
    );
  }
}

const SOURCE_CAP_ENTRY_FIELDS = [
  ["sourceIndex", "number"],
  ["flags", "number"],
  ["weightBps", "number"],
  ["routeCorrelationGroup", "number"],
  ["econLossFloorNative", "bigint"],
  ["capitalRequiredFloorNative", "bigint"],
  ["sourceSetRevision", "bigint"],
] as const satisfies readonly CapturedHeaderField[];

function captureSourceCapEntries(
  value: unknown,
  expectedLength: number,
): FeedTwapStateHeader["sourceCapEntries"] {
  assertNativeBundle(Array.isArray(value));
  const length = value.length;
  assertNativeBundle(
    expectedLength <= CAP_MODEL_MAX_SOURCES && length === expectedLength,
  );
  const captured: Array<FeedTwapStateHeader["sourceCapEntries"][number]> = [];
  for (let index = 0; index < length; index += 1) {
    captured.push(
      captureKnownHeader<FeedTwapStateHeader["sourceCapEntries"][number]>(
        value[index],
        SOURCE_CAP_ENTRY_FIELDS,
      ),
    );
  }
  return captured;
}

function captureKnownHeader<T>(
  value: unknown,
  fields: readonly CapturedHeaderField[],
  shapeFields: readonly CapturedHeaderField[] = fields,
): T {
  assertExactHeaderShape(value, shapeFields);
  const captured: Record<string, unknown> = {};
  for (let index = 0; index < fields.length; index += 1) {
    const [name, kind] = fields[index]!;
    const fieldValue = value[name];
    if (kind === "bytes32") {
      captured[name] = captureExactBytes(fieldValue, 32);
    } else {
      assertNativeBundle(typeof fieldValue === kind);
      captured[name] = fieldValue;
    }
  }
  return captured as T;
}

const SNAPSHOT_HEADER_FIELDS = [
  ["feedId", "bytes32"], ["feedConfig", "bytes32"],
  ["registryEpoch", "bigint"], ["feedConfigRevision", "bigint"],
  ["snapshotRevision", "bigint"], ["status", "number"],
  ["routeabilityStatus", "number"], ["riskTier", "number"],
  ["snapshotSource", "number"], ["freshnessProfile", "number"],
  ["planProfile", "number"], ["snapshotSlot", "bigint"],
  ["validUntilSlot", "bigint"], ["snapshotUnixTs", "bigint"],
  ["spotSlot", "bigint"], ["oldestSourceObservedSlot", "bigint"],
  ["oldestSourceActivitySlot", "bigint"], ["twapShortEndSlot", "bigint"],
  ["twapMediumEndSlot", "bigint"], ["twapLongEndSlot", "bigint"],
  ["priceMantissa", "bigint"], ["priceExponent", "number"],
  ["priceX64", "bigint"], ["priceLowerX64", "bigint"],
  ["priceUpperX64", "bigint"], ["confidenceBps", "number"],
  ["dispersionBps", "number"], ["sourceCount", "number"],
  ["venueCount", "number"], ["correlationGroupCount", "number"],
  ["coverageRatioBps", "number"], ["quoteStatus", "number"],
  ["sourcingPlanId", "number"], ["sourcingPlanVersion", "number"],
  ["sourcingPlanHash", "bytes32"], ["sourceMask", "bigint"],
  ["maxRecommendedNotional", "bigint"], ["manipulationCostFloor", "bigint"],
  ["anchorProvider", "number"], ["anchorStatus", "number"],
  ["anchorPolicyHash", "bytes32"], ["nativeExceptionHash", "bytes32"],
  ["capModelVersion", "number"], ["capModelFlags", "number"],
  ["econLossBandBps", "number"], ["attackerSetWeightBps", "number"],
  ["attackerSetSourceCount", "number"], ["effectiveSourceCount", "number"],
  ["capTierSafetyFactor", "number"], ["attackerSourceMask", "bigint"],
  ["attackerSetEconLossFloorNative", "bigint"],
  ["attackerSetCapitalRequiredFloorNative", "bigint"],
  ["capModelHash", "bytes32"],
] as const satisfies readonly CapturedHeaderField[];

const FEED_CONFIG_HEADER_FIELDS = [
  ["feedId", "bytes32"], ["baseMint", "bytes32"], ["quoteMint", "bytes32"],
  ["priceExponent", "number"], ["riskTier", "number"],
  ["lifecycleState", "number"], ["baseDecimals", "number"],
  ["quoteDecimals", "number"], ["minSourceCount", "number"],
  ["minVenueCount", "number"], ["minCorrelationGroupCount", "number"],
  ["minCoverageRatioBps", "number"], ["maxConfidenceBps", "number"],
  ["maxDispersionBps", "number"], ["maxSnapshotAgeSlots", "number"],
  ["maxSourceActivityAgeSlots", "number"], ["sourceSetHash", "bytes32"],
  ["defaultSourcingPlan", "bytes32"], ["fallbackSourcingPlan", "bytes32"],
  ["anchorPolicyHash", "bytes32"], ["nativeExceptionHash", "bytes32"],
  ["feedConfigRevision", "bigint"], ["registryEpoch", "bigint"],
  ["bump", "number"],
] as const satisfies readonly CapturedHeaderField[];

const SOURCING_PLAN_HEADER_FIELDS = [
  ["feedId", "bytes32"], ["planId", "number"], ["planVersion", "number"],
  ["profile", "number"], ["status", "number"], ["riskTier", "number"],
  ["minSources", "number"], ["minVenues", "number"],
  ["minCorrelationGroups", "number"], ["maxDispersionBps", "number"],
  ["maxSourceActivityAgeSlots", "number"], ["priceExponent", "number"],
  ["baseMint", "bytes32"], ["quoteMint", "bytes32"],
  ["sourceSetHash", "bytes32"], ["accountsHash", "bytes32"],
  ["planHash", "bytes32"], ["twapState", "bytes32"],
  ["anchorPolicyHash", "bytes32"], ["adapterMask", "bigint"],
  ["bump", "number"],
] as const satisfies readonly CapturedHeaderField[];

const SOURCE_CONFIG_HEADER_FIELDS = [
  ["feedId", "bytes32"], ["sourceIndex", "number"],
  ["adapterType", "number"], ["status", "number"],
  ["direction", "number"], ["adapterVersion", "number"],
  ["venueGroup", "number"], ["operatorGroup", "number"],
  ["liquidityOwnerGroup", "number"], ["routeCorrelationGroup", "number"],
  ["quoteAssetGroup", "number"], ["bridgeOrWrapperGroup", "number"],
  ["oracleSourceClass", "number"], ["upgradeAuthorityGroup", "number"],
  ["maxSourceWeightBps", "number"], ["minLiquidityNative", "bigint"],
  ["minDepthTo50BpsNative", "bigint"], ["programId", "bytes32"],
  ["poolOrMarket", "bytes32"], ["baseVault", "bytes32"],
  ["quoteVault", "bytes32"], ["baseMint", "bytes32"],
  ["quoteMint", "bytes32"], ["tokenProgram", "bytes32"],
  ["vaultAuthority", "bytes32"], ["sourceConfigRevision", "bigint"],
  ["sourceSetRevision", "bigint"], ["bump", "number"],
] as const satisfies readonly CapturedHeaderField[];

const SOURCE_RING_HEADER_FIELDS = [
  ["feedId", "bytes32"], ["sourceIndex", "number"], ["status", "number"],
  ["ringVersion", "number"], ["adapterType", "number"],
  ["observationKind", "number"], ["sampleCount", "number"],
  ["capacity", "number"], ["head", "number"], ["minSlotGap", "number"],
  ["newestSlot", "bigint"], ["oldestSlot", "bigint"],
  ["lastActivitySlot", "bigint"], ["lastPriceX64", "bigint"],
  ["lastConfidenceBps", "number"], ["lastSpreadBps", "number"],
  ["lastDepthTo50BpsNative", "bigint"], ["lastLiquidityNative", "bigint"],
  ["cumulativePriceX64", "bigint"], ["cumulativeSlotDelta", "bigint"],
  ["sourceConfigRevision", "bigint"], ["sourceSetRevision", "bigint"],
  ["lastObservationHash", "bytes32"], ["sourceConfig", "bytes32"],
  ["poolOrMarket", "bytes32"], ["selectedPlanHash", "bytes32"],
  ["bump", "number"], ["lastEconLossFloorNative", "bigint"],
  ["lastCapitalRequiredFloorNative", "bigint"], ["lastFeeRatePpm", "bigint"],
  ["econLossBandBps", "number"], ["sourceWeightBps", "number"],
  ["routeCorrelationGroup", "number"], ["capModelFlags", "number"],
  ["feeSource", "number"],
] as const satisfies readonly CapturedHeaderField[];

const TWAP_HEADER_FIELDS_WITHOUT_CAP_ENTRIES = [
  ["feedId", "bytes32"], ["twapVersion", "number"], ["status", "number"],
  ["freshnessProfile", "number"], ["shortEndSlot", "bigint"],
  ["mediumEndSlot", "bigint"], ["longEndSlot", "bigint"],
  ["twapShortX64", "bigint"], ["twapMediumX64", "bigint"],
  ["twapLongX64", "bigint"], ["coverageRatioBps", "number"],
  ["sourceActivitySlotMin", "bigint"], ["sourceMask", "bigint"],
  ["unknownActivitySourceMask", "bigint"], ["minDepthTo50BpsWindow", "bigint"],
  ["manipulationCostFloorWindow", "bigint"], ["selectedPlanHash", "bytes32"],
  ["correlationMaskHash", "bytes32"], ["revision", "bigint"],
  ["sourceSetRevision", "bigint"], ["bump", "number"],
  ["maxConfidenceBps", "number"], ["maxDispersionBps", "number"],
  ["attackerSetEconLossFloorWindowNative", "bigint"],
  ["attackerSetCapitalRequiredFloorWindowNative", "bigint"],
  ["attackerSetWeightBps", "number"], ["attackerSetSourceCount", "number"],
  ["effectiveSourceCount", "number"], ["capModelFlags", "number"],
  ["econLossBandBps", "number"], ["attackerSourceMask", "bigint"],
  ["sourceTableCount", "number"],
] as const satisfies readonly CapturedHeaderField[];

const TWAP_HEADER_SHAPE_FIELDS = [
  ...TWAP_HEADER_FIELDS_WITHOUT_CAP_ENTRIES,
  ["sourceCapEntries", "number"],
] as const satisfies readonly CapturedHeaderField[];

function captureTwapHeader(value: unknown): FeedTwapStateHeader {
  const captured = captureKnownHeader<Omit<FeedTwapStateHeader, "sourceCapEntries">>(
    value,
    TWAP_HEADER_FIELDS_WITHOUT_CAP_ENTRIES,
    TWAP_HEADER_SHAPE_FIELDS,
  );
  const sourceTableCount = captured.sourceTableCount;
  assertNativeBundle(Number.isInteger(sourceTableCount) && sourceTableCount >= 0);
  const headerInput = value as Record<string, unknown>;
  return {
    ...captured,
    sourceCapEntries: captureSourceCapEntries(
      headerInput.sourceCapEntries,
      sourceTableCount,
    ),
  };
}

function captureBundleInstruction(
  instruction: TransactionInstruction,
  expectedKeyCount: number,
  expectedDataLength: number,
): TransactionInstruction {
  const programIdInput = instruction.programId;
  const keysInput = instruction.keys;
  const dataInput = instruction.data;
  assertNativeBundle(Array.isArray(keysInput));
  const keyCount = keysInput.length;
  assertNativeBundle(keyCount === expectedKeyCount);
  const keys = new Array<(typeof keysInput)[number]>(expectedKeyCount);
  for (let index = 0; index < expectedKeyCount; index += 1) {
    const metaInput = keysInput[index];
    assertNativeBundle(metaInput !== null && typeof metaInput === "object");
    const pubkeyInput = metaInput.pubkey;
    const isSigner = metaInput.isSigner;
    const isWritable = metaInput.isWritable;
    assertNativeBundle(
      typeof isSigner === "boolean" && typeof isWritable === "boolean",
    );
    keys[index] = {
      pubkey: capturePublicKey(pubkeyInput),
      isSigner,
      isWritable,
    };
  }
  return new TransactionInstruction({
    programId: capturePublicKey(programIdInput),
    keys,
    data: captureExactBytes(dataInput, expectedDataLength),
  });
}

function assertExactBundleMeta(
  instruction: TransactionInstruction,
  index: number,
  pubkey: PublicKey,
  isSigner: boolean,
  isWritable: boolean,
): void {
  const meta = instruction.keys[index];
  assertNativeBundle(
    meta !== undefined &&
      meta.pubkey.equals(pubkey) &&
      meta.isSigner === isSigner &&
      meta.isWritable === isWritable,
  );
}


export function verifyMimirMonoPoolRefreshReadBundle(
  args: VerifyMimirMonoPoolRefreshReadBundleArgs,
): VerifiedMimirMonoPoolRefreshReadBundle {
  const fail = () => { throw new Error("InvalidMimirMonoPoolRefreshReadBundle"); };
  const programId = capturePublicKey(args.programId);
  const payer = capturePublicKey(args.expected.payer);
  const feedId = captureExactBytes(args.expected.feedId, 32);
  const twapVersion = args.expected.twapVersion;
  const simulationContextSlot = args.expected.simulationContextSlot;
  assertNativeBundle(Number.isInteger(twapVersion) && twapVersion >= 0 && twapVersion <= 0xffff);
  assertNativeBundle(typeof simulationContextSlot === "bigint" && simulationContextSlot >= 0n);
  const captureAccount = (account: { owner: PublicKey; data: Uint8Array }, length: number) => ({
    owner: capturePublicKey(account.owner), data: captureExactBytes(account.data, length),
  });
  const sourceAccount = captureAccount(args.expected.sourceConfig, SOURCE_CONFIG_HEADER_LEN);
  const adapterType = sourceAccount.data[49];
  const adapterVersion = new DataView(sourceAccount.data.buffer, sourceAccount.data.byteOffset)
    .getUint16(SOURCE_OFFSETS.adapterVersion, true);
  assertNativeBundle(adapterType === SourceAdapterType.RaydiumClmm || adapterType === SourceAdapterType.RaydiumCpmm ||
    adapterType === SourceAdapterType.MeteoraDlmm);
  const rawTag77Keys = args.instructions[0]?.keys;
  assertNativeBundle(Array.isArray(rawTag77Keys));
  const tag77KeyCount = adapterType === SourceAdapterType.RaydiumCpmm ? 12
    : adapterType === SourceAdapterType.RaydiumClmm
      ? adapterVersion === 0 ? 15 : adapterVersion === 1 ? 16 : -1
      : rawTag77Keys.length;
  assertNativeBundle(adapterType === SourceAdapterType.RaydiumClmm
    ? tag77KeyCount === rawTag77Keys.length
    : adapterType === SourceAdapterType.RaydiumCpmm ||
      (adapterType === SourceAdapterType.MeteoraDlmm &&
        (adapterVersion === 0 ? tag77KeyCount === 12 || tag77KeyCount === 14
          : adapterVersion === 1 && (tag77KeyCount === 13 || tag77KeyCount === 15))));
  const tag77 = captureBundleInstruction(args.instructions[0], tag77KeyCount, 1 + REFRESH_SOURCE_RING_V1_LEN);
  const tag60 = captureBundleInstruction(args.instructions[1], 7, 1 + REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_LEN);
  assertNativeBundle(args.expected.sourceSetSiblings.length === 3 && args.expected.accountsSiblings.length === 3);
  const expectedSiblings = [...args.expected.sourceSetSiblings, ...args.expected.accountsSiblings]
    .map((value) => captureExactBytes(value, 32));
  const inputAccounts = args.expected.accounts;
  const accounts = {
    feedSnapshot: capturePublicKey(inputAccounts.feedSnapshot), feedConfig: capturePublicKey(inputAccounts.feedConfig),
    registry: capturePublicKey(inputAccounts.registry), sourcingPlan: capturePublicKey(inputAccounts.sourcingPlan),
    feedTwap: capturePublicKey(inputAccounts.feedTwap), sourceConfig: capturePublicKey(inputAccounts.sourceConfig),
    sourceRing: capturePublicKey(inputAccounts.sourceRing), baseVault: capturePublicKey(inputAccounts.baseVault),
    quoteVault: capturePublicKey(inputAccounts.quoteVault), poolOrMarket: capturePublicKey(inputAccounts.poolOrMarket),
    ...(inputAccounts.ammConfig === undefined ? {} : { ammConfig: capturePublicKey(inputAccounts.ammConfig) }),
    observationState: capturePublicKey(inputAccounts.observationState),
    ...(inputAccounts.dlmmBinArrays === undefined ? {} : {
      dlmmBinArrays: inputAccounts.dlmmBinArrays.map(capturePublicKey),
    }),
  };
  const previous = {
    snapshot: captureAccount(args.expected.previous.snapshot, FEED_SNAPSHOT_MIN_HEADER_LEN),
    twap: captureAccount(args.expected.previous.twap, FEED_TWAP_HEADER_LEN),
    sourceRing: captureAccount(args.expected.previous.sourceRing, SOURCE_RING_V1_HEADER_LEN),
  };
  const post = {
    snapshot: captureAccount(args.expected.post.snapshot, FEED_SNAPSHOT_MIN_HEADER_LEN),
    twap: captureAccount(args.expected.post.twap, FEED_TWAP_HEADER_LEN),
    sourceRing: captureAccount(args.expected.post.sourceRing, SOURCE_RING_V1_HEADER_LEN),
  };
  const feedConfigData = args.expected.feedConfig.data;
  assertNativeBundle(feedConfigData instanceof Uint8Array);
  const feedConfigLength = feedConfigData.length;
  assertNativeBundle(feedConfigLength === FEED_CONFIG_HEADER_LEN || feedConfigLength === 352);
  const feedConfigAccount = { owner: capturePublicKey(args.expected.feedConfig.owner), data: captureExactBytes(feedConfigData, feedConfigLength) };
  const planAccount = captureAccount(args.expected.sourcingPlan, SOURCING_PLAN_HEADER_LEN);
  const registryAccount = captureAccount(args.expected.registry, ORACLE_REGISTRY_HEADER_LEN);
  const pool = captureAccount(args.expected.pool,
    adapterType === SourceAdapterType.RaydiumCpmm ? RAYDIUM_CPMM_POOL_STATE_LEN
      : adapterType === SourceAdapterType.RaydiumClmm ? RAYDIUM_CLMM_POOL_STATE_LEN : 904);
  const observation = { owner: capturePublicKey(args.expected.observation.owner), data: captureBytes(args.expected.observation.data) };
  const clockData = captureExactBytes(args.expected.clock.data, 40);
  // Caller-owned graph capture ends here.
  try {
    const sourceIndex = tag77.data[33]!;
    const ringVersion = new DataView(tag77.data.buffer, tag77.data.byteOffset).getUint16(34, true);
    const plan = decodeSourcingPlanHeader(planAccount.data);
    const source = decodeSourceConfigHeader(sourceAccount.data);
    const expectedFeed = findFeedConfigPda(feedId, programId);
    const expectedTwap = findFeedTwapPda(feedId, twapVersion, programId);
    const expectedPlan = findSourcingPlanPda(feedId, plan.planId, plan.planVersion, programId);
    const nativeProgram = new PublicKey(source.programId); const poolAddress = new PublicKey(source.poolOrMarket);
    const dlmmProgram = new PublicKey("LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo");
    const portableAddress = (key: PublicKey) => key.toBase58() as Address;
    const portablePda = ([key, bump]: [PublicKey, number]) => [portableAddress(key), bump] as const;
    const portableToken2022Account = (value: { address: PublicKey; owner: PublicKey; executable: boolean; data: Uint8Array }) => {
      assertNativeBundle(typeof value.executable === "boolean");
      return { address: portableAddress(capturePublicKey(value.address)), owner: portableAddress(capturePublicKey(value.owner)),
        executable: value.executable, data: captureBytes(value.data) };
    };
    const expectedObservation = adapterType === SourceAdapterType.RaydiumClmm
      ? portableAddress(new PublicKey(pool.data.subarray(201, 233)))
      : portablePda(adapterType === SourceAdapterType.RaydiumCpmm
        ? findRaydiumCpmmObservationStatePda(poolAddress, nativeProgram)
        : findMeteoraDlmmObservationStatePda(poolAddress));
    const inputBins = accounts.dlmmBinArrays;
    if (adapterType === SourceAdapterType.MeteoraDlmm && inputBins?.length !== 1 && inputBins?.length !== 3) fail();
    const activeIndex = adapterType === SourceAdapterType.MeteoraDlmm
      ? Math.floor(new DataView(pool.data.buffer, pool.data.byteOffset).getInt32(76, true) / 70) : 0;
    const binIndexes = adapterType === SourceAdapterType.MeteoraDlmm
      ? (inputBins!.length === 1 ? [activeIndex] : [activeIndex - 1, activeIndex, activeIndex + 1]) : [];
    const expectedBinPdas = binIndexes.map(index => {
      const encoded = Buffer.alloc(8); encoded.writeBigInt64LE(BigInt(index));
      return PublicKey.findProgramAddressSync([Buffer.from("bin_array"), poolAddress.toBuffer(), encoded], dlmmProgram);
    });
    const expectedClmmTickPdas = adapterType === SourceAdapterType.RaydiumClmm ? (() => {
      const poolView = new DataView(pool.data.buffer, pool.data.byteOffset);
      const tick = poolView.getInt32(269, true); const spacing = poolView.getUint16(235, true);
      if (spacing === 0 || tick < -443_636 || tick > 443_636) fail();
      const span = spacing * 60; const active = Math.floor(tick / span) * span;
      return [active - span, active, active + span].map(start => {
        const encoded = Buffer.alloc(4); encoded.writeInt32BE(start);
        return PublicKey.findProgramAddressSync([Buffer.from("tick_array"), poolAddress.toBuffer(), encoded],
          new PublicKey(RAYDIUM_CLMM_MAINNET_PROGRAM_ID));
      });
    })() : [];

    const portableAccount = (value: { owner: PublicKey; data: Uint8Array }) => ({ owner: portableAddress(value.owner), data: value.data });
    const portableState = (value: typeof previous) => ({
      snapshot: portableAccount(value.snapshot), twap: portableAccount(value.twap), sourceRing: portableAccount(value.sourceRing),
    });
    const portableInstruction = (value: TransactionInstruction): MimirBetaInstruction => ({
      programAddress: portableAddress(value.programId), data: value.data,
      accounts: value.keys.map(meta => ({ address: portableAddress(meta.pubkey), isSigner: meta.isSigner, isWritable: meta.isWritable })),
    });
    const result = verifyMimirMonoPoolRefreshCore({
      programId: portableAddress(programId), payer: portableAddress(payer), feedId, twapVersion, simulationContextSlot,
      tag77: portableInstruction(tag77), tag60: portableInstruction(tag60), expectedSiblings,
      accounts: { feedSnapshot: portableAddress(accounts.feedSnapshot), feedConfig: portableAddress(accounts.feedConfig),
        registry: portableAddress(accounts.registry), sourcingPlan: portableAddress(accounts.sourcingPlan),
        feedTwap: portableAddress(accounts.feedTwap), sourceConfig: portableAddress(accounts.sourceConfig),
        sourceRing: portableAddress(accounts.sourceRing), baseVault: portableAddress(accounts.baseVault),
        quoteVault: portableAddress(accounts.quoteVault), poolOrMarket: portableAddress(accounts.poolOrMarket),
        observationState: portableAddress(accounts.observationState),
        ...(accounts.ammConfig ? { ammConfig: portableAddress(accounts.ammConfig) } : {}),
        ...(accounts.dlmmBinArrays ? { dlmmBinArrays: accounts.dlmmBinArrays.map(portableAddress) } : {}) },
      previous: portableState(previous), post: portableState(post), feedConfigAccount: portableAccount(feedConfigAccount),
      planAccount: portableAccount(planAccount), sourceAccount: portableAccount(sourceAccount), registryAccount: portableAccount(registryAccount),
      pool: portableAccount(pool), observation: portableAccount(observation), clockData,
      ...(args.expected.token2022MintAccount === undefined ? {} : {
        token2022MintAccount: portableToken2022Account(args.expected.token2022MintAccount),
      }),
      ...(args.expected.token2022SelectedVaultAccount === undefined ? {} : {
        token2022SelectedVaultAccount: portableToken2022Account(args.expected.token2022SelectedVaultAccount),
      }),
      pdas: {
        snapshot: portablePda(findFeedSnapshotPda(feedId, programId)),
        feed: portablePda(expectedFeed), registry: portablePda(findOracleRegistryPda(0, programId)),
        twap: portablePda(expectedTwap), plan: portablePda(expectedPlan),
        source: portablePda(findSourceConfigPda(feedId, sourceIndex, programId)),
        ring: portablePda(findSourceRingPda(feedId, sourceIndex, ringVersion, programId)),
        observation: expectedObservation,
        ...(expectedClmmTickPdas.length ? { clmmTickArrays: expectedClmmTickPdas.map(portablePda) } : {}),
        ...(expectedBinPdas.length ? { dlmmBinArrays: expectedBinPdas.map(portablePda) } : {}),
      },
    });
    return { ...result, sourceRing: new PublicKey(result.sourceRing),
      poolOrMarket: new PublicKey(result.poolOrMarket), observationState: new PublicKey(result.observationState) };
  } catch { return fail(); }
}

function verifiedOracleAccounts(
  accounts: MimirVerifiedConsumerAccounts,
): PublicKey[] {
  return [
    accounts.snapshot,
    accounts.feedConfig,
    accounts.registry,
    accounts.sourcingPlan,
    accounts.feedTwap,
  ].filter((value): value is PublicKey => value !== undefined);
}

function verifiedCompositeOracleAccounts(
  accounts: MimirCompositeConsumerAccounts,
): PublicKey[] {
  return [accounts.compositeSnapshot, accounts.compositeConfig].filter(
    (value): value is PublicKey => value !== undefined,
  );
}

function assertRevisionBound(policy: SnapshotPolicy): void {
  if (policy.expectedSnapshotRevision === 0n) {
    throw new Error("MissingSnapshotRevisionBinding");
  }
  if (
    (policy.flags & VerifyFlags.RequireLiveTwapState) !== 0 &&
    policy.expectedTwapRevision === 0n
  ) {
    throw new Error("MissingTwapRevisionBinding");
  }
}

function assertConsumerDoesNotWriteVerifiedOracleAccounts(
  consumerInstruction: TransactionInstruction,
  oracleAccounts: readonly PublicKey[],
): void {
  for (const meta of consumerInstruction.keys) {
    if (!meta.isWritable) continue;
    if (oracleAccounts.some((account) => samePubkey(account, meta.pubkey))) {
      throw new Error("ConsumerWritesVerifiedOracleAccount");
    }
  }
}

function assertConsumerReadsSnapshot(
  consumerInstruction: TransactionInstruction,
  snapshot: PublicKey,
): void {
  const snapshotMeta = consumerInstruction.keys.find((meta) =>
    samePubkey(meta.pubkey, snapshot),
  );
  if (snapshotMeta === undefined) {
    throw new Error("ConsumerMissingSnapshotRead");
  }
  if (snapshotMeta.isSigner) {
    throw new Error("ConsumerRequiresSnapshotSigner");
  }
}

function assertConsumerReadsAccount(
  consumerInstruction: TransactionInstruction,
  account: PublicKey,
  errorName: string,
): void {
  const meta = consumerInstruction.keys.find((candidate) =>
    samePubkey(candidate.pubkey, account),
  );
  if (meta === undefined) {
    throw new Error(errorName);
  }
  if (meta.isSigner) {
    throw new Error("ConsumerRequiresOracleSigner");
  }
}

function assertInstructionMeta(
  instruction: TransactionInstruction,
  index: number,
  account: PublicKey | undefined,
  writable: boolean | null,
): void {
  if (account == null) return;
  const meta = instruction.keys[index];
  if (
    meta == null ||
    !samePubkey(meta.pubkey, account) ||
    meta.isSigner ||
    (writable != null && meta.isWritable !== writable)
  ) {
    throw new Error("InvalidMimirAtomicRefreshInstruction");
  }
}

function assertMimirInstruction(
  instruction: TransactionInstruction,
  programId: PublicKey,
): void {
  if (!instruction.programId.equals(programId)) {
    throw new Error("InvalidMimirAtomicRefreshInstruction");
  }
}

function assertSnapshotAtomicPreReadInstructions(
  preReadInstructions: readonly TransactionInstruction[],
  args: MimirVerifiedConsumerAccounts,
  programId: PublicKey,
): void {
  if (preReadInstructions.length === 0) {
    throw new Error("MissingMimirAtomicRefreshInstruction");
  }
  for (const instruction of preReadInstructions) {
    assertMimirInstruction(instruction, programId);
  }
  if (preReadInstructions.length === 1) {
    const instruction = preReadInstructions[0]!;
    if (
      instruction.data[0] !== REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_TAG ||
      instruction.data.length !== 1 + REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_LEN
    ) {
      throw new Error("InvalidMimirAtomicRefreshInstruction");
    }
    assertInstructionMeta(instruction, 0, args.snapshot, true);
    assertInstructionMeta(instruction, 1, args.feedConfig, false);
    assertInstructionMeta(instruction, 2, args.registry, false);
    assertInstructionMeta(instruction, 3, args.sourcingPlan, false);
    assertInstructionMeta(instruction, 4, args.feedTwap, true);
    return;
  }
  const lastInstruction = preReadInstructions[preReadInstructions.length - 1]!;
  if (
    lastInstruction.data[0] === REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_TAG &&
    lastInstruction.data.length === 1 + REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_LEN
  ) {
    assertInstructionMeta(lastInstruction, 0, args.snapshot, true);
    assertInstructionMeta(lastInstruction, 1, args.feedConfig, false);
    assertInstructionMeta(lastInstruction, 2, args.registry, false);
    assertInstructionMeta(lastInstruction, 3, args.sourcingPlan, false);
    assertInstructionMeta(lastInstruction, 4, args.feedTwap, true);
    const sourceCount = lastInstruction.data[1 + REFRESH_TWAP_POLICY_LEN + 18];
    if (
      sourceCount == null ||
      sourceCount === 0 ||
      lastInstruction.keys.length < 5 + sourceCount * 2
    ) {
      throw new Error("InvalidMimirAtomicRefreshInstruction");
    }
    const sourceConfigStart = 5;
    const sourceRingStart = sourceConfigStart + sourceCount;
    const validSourceConfigs = new Set<string>();
    const validSourceRings = new Set<string>();
    for (let index = 0; index < sourceCount; index += 1) {
      const sourceConfigMeta = lastInstruction.keys[sourceConfigStart + index];
      const sourceRingMeta = lastInstruction.keys[sourceRingStart + index];
      if (
        sourceConfigMeta == null ||
        sourceRingMeta == null ||
        sourceConfigMeta.isSigner ||
        sourceConfigMeta.isWritable ||
        sourceRingMeta.isSigner ||
        sourceRingMeta.isWritable
      ) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      validSourceConfigs.add(sourceConfigMeta.pubkey.toBase58());
      validSourceRings.add(sourceRingMeta.pubkey.toBase58());
    }
    for (const instruction of preReadInstructions.slice(0, -1)) {
      const tag = instruction.data[0];
      const lengthOk =
        (tag === REFRESH_SOURCE_RING_FROM_CPMM_TAG &&
          instruction.data.length === 1 + REFRESH_SOURCE_RING_FROM_CPMM_LEN) ||
        (tag === REFRESH_SOURCE_RING_FROM_ORCA_WHIRLPOOL_TAG &&
          instruction.data.length === 1 + REFRESH_SOURCE_RING_FROM_ORCA_WHIRLPOOL_LEN) ||
        (tag === REFRESH_SOURCE_RING_FROM_METEORA_DLMM_TAG &&
          instruction.data.length === 1 + REFRESH_SOURCE_RING_FROM_METEORA_DLMM_LEN) ||
        (tag === REFRESH_SOURCE_RING_FROM_RAYDIUM_CLMM_TAG &&
          instruction.data.length === 1 + REFRESH_SOURCE_RING_FROM_RAYDIUM_CLMM_LEN);
      if (!lengthOk || instruction.keys.length < 9) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      const payerMeta = instruction.keys[0];
      const sourceRingMeta = instruction.keys[1];
      const sourceConfigMeta = instruction.keys[2];
      const systemProgramMeta = instruction.keys[instruction.keys.length - 1];
      if (
        payerMeta == null ||
        !payerMeta.isSigner ||
        !payerMeta.isWritable ||
        sourceRingMeta == null ||
        !sourceRingMeta.isWritable ||
        sourceRingMeta.isSigner ||
        !validSourceRings.has(sourceRingMeta.pubkey.toBase58()) ||
        sourceConfigMeta == null ||
        sourceConfigMeta.isSigner ||
        sourceConfigMeta.isWritable ||
        !validSourceConfigs.has(sourceConfigMeta.pubkey.toBase58()) ||
        systemProgramMeta == null ||
        !systemProgramMeta.pubkey.equals(SYSTEM_PROGRAM_ID) ||
        systemProgramMeta.isSigner ||
        systemProgramMeta.isWritable
      ) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      assertInstructionMeta(instruction, 3, args.feedConfig, false);
      assertInstructionMeta(instruction, 4, args.sourcingPlan, false);
    }
    return;
  }
  if (preReadInstructions.length !== 2) {
    throw new Error("InvalidMimirAtomicRefreshInstruction");
  }
  const twapInstruction = preReadInstructions[0]!;
  if (
    !(
      (twapInstruction.data[0] === REFRESH_FEED_TWAP_FROM_RINGS_TAG &&
        twapInstruction.data.length === 1 + REFRESH_TWAP_POLICY_LEN) ||
      (twapInstruction.data[0] === REFRESH_FEED_TWAP_FROM_BUCKETS_TAG &&
        twapInstruction.data.length === 1 + REFRESH_FEED_TWAP_FROM_BUCKETS_LEN) ||
      fixedTwapRefreshInstructionLayout(twapInstruction) != null
    )
  ) {
    throw new Error("InvalidMimirAtomicRefreshInstruction");
  }
  const fixedTwapLayout = fixedTwapRefreshInstructionLayout(twapInstruction);
  if (fixedTwapLayout != null) {
    const payerMeta = twapInstruction.keys[0];
    const systemProgramMeta =
      twapInstruction.keys[twapInstruction.keys.length - 1];
    if (
      payerMeta == null ||
      !payerMeta.isSigner ||
      !payerMeta.isWritable ||
      systemProgramMeta == null ||
      !systemProgramMeta.pubkey.equals(SYSTEM_PROGRAM_ID) ||
      systemProgramMeta.isSigner ||
      systemProgramMeta.isWritable
    ) {
      throw new Error("InvalidMimirAtomicRefreshInstruction");
    }
    assertInstructionMeta(
      twapInstruction,
      fixedTwapLayout.feedTwapIndex,
      args.feedTwap,
      true,
    );
    assertInstructionMeta(
      twapInstruction,
      fixedTwapLayout.feedConfigIndex,
      args.feedConfig,
      false,
    );
    assertInstructionMeta(
      twapInstruction,
      fixedTwapLayout.sourcingPlanIndex,
      args.sourcingPlan,
      false,
    );
    if (fixedTwapLayout.sourceRingIndex != null) {
      const sourceRingMeta = twapInstruction.keys[fixedTwapLayout.sourceRingIndex];
      const sourceConfigMeta = twapInstruction.keys[fixedTwapLayout.sourceConfigIndex!];
      if (
        sourceRingMeta == null ||
        !sourceRingMeta.isWritable ||
        sourceRingMeta.isSigner ||
        sourceConfigMeta == null ||
        sourceConfigMeta.isSigner ||
        sourceConfigMeta.isWritable
      ) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
    }
  } else {
    assertInstructionMeta(twapInstruction, 0, args.feedTwap, true);
    assertInstructionMeta(twapInstruction, 1, args.sourcingPlan, false);
  }

  throw new Error("InvalidMimirAtomicRefreshInstruction");
}

function assertCompositeAtomicPreReadInstructions(
  preReadInstructions: readonly TransactionInstruction[],
  args: MimirCompositeConsumerAccounts,
  programId: PublicKey,
): void {
  if (preReadInstructions.length === 0) {
    throw new Error("MissingMimirAtomicRefreshInstruction");
  }
  for (const instruction of preReadInstructions) {
    assertMimirInstruction(instruction, programId);
  }
  const instruction = preReadInstructions[preReadInstructions.length - 1]!;
  const isCompositeRefreshInstruction =
    instruction.data[0] === REFRESH_COMPOSITE_SNAPSHOT_V1_TAG &&
    instruction.data.length === 1 + REFRESH_COMPOSITE_SNAPSHOT_V1_LEN;
  const isFusedFiveCpmmCompositeRefreshInstruction =
    instruction.data[0] ===
      REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_AND_COMPOSITE_SNAPSHOT_V1_TAG &&
    instruction.data.length ===
      1 + REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_AND_COMPOSITE_SNAPSHOT_V1_LEN;
  if (!isCompositeRefreshInstruction && !isFusedFiveCpmmCompositeRefreshInstruction) {
    throw new Error("InvalidMimirAtomicRefreshInstruction");
  }
  assertInstructionMeta(instruction, 1, args.compositeSnapshot, true);
  assertInstructionMeta(instruction, 2, args.compositeConfig, false);
  if (preReadInstructions.length === 1) {
    return;
  }
  if (isFusedFiveCpmmCompositeRefreshInstruction) {
    throw new Error("InvalidMimirAtomicRefreshInstruction");
  }
  const componentCount = instruction.data[1 + 32 + 8 + 8 + 8];
  if (
    componentCount == null ||
    componentCount === 0 ||
    instruction.keys.length < 5 + componentCount * 2
  ) {
    throw new Error("InvalidMimirAtomicRefreshInstruction");
  }
  const solConversionSourceConfigMeta =
    instruction.keys.length === 5 + componentCount * 2 + 2
      ? instruction.keys[5 + componentCount * 2]
      : null;
  const solConversionSnapshotMeta =
    instruction.keys.length === 5 + componentCount * 2 + 2
      ? instruction.keys[5 + componentCount * 2 + 1]
      : null;
  if (
    (solConversionSourceConfigMeta == null) !==
      (solConversionSnapshotMeta == null) ||
    (solConversionSourceConfigMeta != null &&
      (solConversionSourceConfigMeta.isSigner ||
        solConversionSourceConfigMeta.isWritable)) ||
    (solConversionSnapshotMeta != null && solConversionSnapshotMeta.isSigner)
  ) {
    throw new Error("InvalidMimirAtomicRefreshInstruction");
  }
  const validPairs = new Set<string>();
  for (let index = 0; index < componentCount; index += 1) {
    const ringMeta = instruction.keys[5 + index * 2];
    const configMeta = instruction.keys[5 + index * 2 + 1];
    if (
      ringMeta == null ||
      configMeta == null ||
      ringMeta.isSigner ||
      configMeta.isSigner ||
      configMeta.isWritable
    ) {
      throw new Error("InvalidMimirAtomicRefreshInstruction");
    }
    validPairs.add(`${ringMeta.pubkey.toBase58()}:${configMeta.pubkey.toBase58()}`);
  }
  const seenPairs = new Set<string>();
  const pendingSolConversionRings = new Set<string>();
  let pendingSolConversionFeedTwap: PublicKey | null = null;
  let sawSolConversionRefresh = false;
  for (const refreshInstruction of preReadInstructions.slice(0, -1)) {
    const tag = refreshInstruction.data[0];
    const singleSourceRefresh =
      (tag === REFRESH_SOURCE_RING_FROM_CPMM_TAG &&
        refreshInstruction.data.length === 1 + REFRESH_SOURCE_RING_FROM_CPMM_LEN) ||
      (tag === REFRESH_SOURCE_RING_FROM_ORCA_WHIRLPOOL_TAG &&
        refreshInstruction.data.length === 1 + REFRESH_SOURCE_RING_FROM_ORCA_WHIRLPOOL_LEN) ||
      (tag === REFRESH_SOURCE_RING_FROM_METEORA_DLMM_TAG &&
        refreshInstruction.data.length === 1 + REFRESH_SOURCE_RING_FROM_METEORA_DLMM_LEN) ||
      (tag === REFRESH_SOURCE_RING_FROM_RAYDIUM_CLMM_TAG &&
        refreshInstruction.data.length === 1 + REFRESH_SOURCE_RING_FROM_RAYDIUM_CLMM_LEN);
    const batchLen =
      tag === REFRESH_TWO_CPMM_COMPONENT_SOURCE_RINGS_TAG
        ? REFRESH_TWO_CPMM_COMPONENT_SOURCE_RINGS_LEN
        : tag === REFRESH_THREE_CPMM_COMPONENT_SOURCE_RINGS_TAG
          ? REFRESH_THREE_CPMM_COMPONENT_SOURCE_RINGS_LEN
          : tag === REFRESH_FOUR_CPMM_COMPONENT_SOURCE_RINGS_TAG
            ? REFRESH_FOUR_CPMM_COMPONENT_SOURCE_RINGS_LEN
            : tag === REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_TAG
              ? REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_LEN
              : null;
    const fixedTwapLayout = fixedTwapRefreshInstructionLayout(refreshInstruction);
    const genericSolConversionTwapRefresh =
      (tag === REFRESH_FEED_TWAP_FROM_RINGS_TAG &&
        refreshInstruction.data.length === 1 + REFRESH_TWAP_POLICY_LEN) ||
      (tag === REFRESH_FEED_TWAP_FROM_BUCKETS_TAG &&
        refreshInstruction.data.length === 1 + REFRESH_FEED_TWAP_FROM_BUCKETS_LEN);
    const fusedSolConversionRefresh =
      tag === REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_TAG &&
      refreshInstruction.data.length ===
        1 + REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_LEN;
    if (fusedSolConversionRefresh) {
      if (
        solConversionSourceConfigMeta == null ||
        solConversionSnapshotMeta == null ||
        sawSolConversionRefresh ||
        pendingSolConversionFeedTwap != null
      ) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      if (refreshInstruction.keys.length < 7) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      const snapshotMeta = refreshInstruction.keys[0];
      if (
        snapshotMeta == null ||
        !snapshotMeta.isWritable ||
        snapshotMeta.isSigner ||
        !samePubkey(snapshotMeta.pubkey, solConversionSnapshotMeta.pubkey)
      ) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      const sourceCount = refreshInstruction.data[1 + REFRESH_TWAP_POLICY_LEN + 18];
      if (
        sourceCount == null ||
        sourceCount === 0 ||
        refreshInstruction.keys.length < 5 + sourceCount * 2
      ) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      const sourceConfigStart = 5;
      const sourceRingStart = sourceConfigStart + sourceCount;
      let matchedSolSourceConfig = false;
      const fusedSourceRings = new Set<string>();
      for (let index = 0; index < sourceCount; index += 1) {
        const sourceConfigMeta = refreshInstruction.keys[sourceConfigStart + index];
        const sourceRingMeta = refreshInstruction.keys[sourceRingStart + index];
        if (
          sourceConfigMeta == null ||
          sourceRingMeta == null ||
          sourceConfigMeta.isSigner ||
          sourceConfigMeta.isWritable ||
          sourceRingMeta.isSigner ||
          sourceRingMeta.isWritable
        ) {
          throw new Error("InvalidMimirAtomicRefreshInstruction");
        }
        if (samePubkey(sourceConfigMeta.pubkey, solConversionSourceConfigMeta.pubkey)) {
          matchedSolSourceConfig = true;
        }
        fusedSourceRings.add(sourceRingMeta.pubkey.toBase58());
      }
      if (!matchedSolSourceConfig) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      for (const ring of pendingSolConversionRings) {
        if (!fusedSourceRings.has(ring)) {
          throw new Error("InvalidMimirAtomicRefreshInstruction");
        }
      }
      pendingSolConversionRings.clear();
      sawSolConversionRefresh = true;
      continue;
    }
    if (fixedTwapLayout != null || genericSolConversionTwapRefresh) {
      if (
        solConversionSourceConfigMeta == null ||
        solConversionSnapshotMeta == null ||
        sawSolConversionRefresh ||
        pendingSolConversionFeedTwap != null
      ) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      if (fixedTwapLayout != null) {
        const payerMeta = refreshInstruction.keys[0];
        const systemProgramMeta =
          refreshInstruction.keys[refreshInstruction.keys.length - 1];
        const feedTwapMeta = refreshInstruction.keys[fixedTwapLayout.feedTwapIndex];
        if (
          payerMeta == null ||
          !payerMeta.isSigner ||
          !payerMeta.isWritable ||
          feedTwapMeta == null ||
          !feedTwapMeta.isWritable ||
          feedTwapMeta.isSigner ||
          systemProgramMeta == null ||
          !systemProgramMeta.pubkey.equals(SYSTEM_PROGRAM_ID) ||
          systemProgramMeta.isSigner ||
          systemProgramMeta.isWritable
        ) {
          throw new Error("InvalidMimirAtomicRefreshInstruction");
        }
        if (
          fixedTwapLayout.sourceRingIndex != null ||
          fixedTwapLayout.sourceConfigIndex != null
        ) {
          const sourceRingMeta = refreshInstruction.keys[fixedTwapLayout.sourceRingIndex!];
          const sourceConfigMeta =
            refreshInstruction.keys[fixedTwapLayout.sourceConfigIndex!];
          if (
            sourceRingMeta == null ||
            !sourceRingMeta.isWritable ||
            sourceRingMeta.isSigner ||
            sourceConfigMeta == null ||
            sourceConfigMeta.isSigner ||
            sourceConfigMeta.isWritable ||
            !samePubkey(sourceConfigMeta.pubkey, solConversionSourceConfigMeta.pubkey) ||
            pendingSolConversionRings.size > 0
          ) {
            throw new Error("InvalidMimirAtomicRefreshInstruction");
          }
        } else if (pendingSolConversionRings.size > 0) {
          throw new Error("InvalidMimirAtomicRefreshInstruction");
        }
        pendingSolConversionFeedTwap = feedTwapMeta.pubkey;
        continue;
      }
      if (refreshInstruction.keys.length < 2) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      const feedTwapMeta = refreshInstruction.keys[0];
      const sourcingPlanMeta = refreshInstruction.keys[1];
      if (
        feedTwapMeta == null ||
        !feedTwapMeta.isWritable ||
        feedTwapMeta.isSigner ||
        sourcingPlanMeta == null ||
        sourcingPlanMeta.isSigner ||
        sourcingPlanMeta.isWritable
      ) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      if (tag === REFRESH_FEED_TWAP_FROM_RINGS_TAG) {
        const sourceRingSet = new Set<string>();
        for (const sourceRingMeta of refreshInstruction.keys.slice(2)) {
          if (sourceRingMeta.isSigner || sourceRingMeta.isWritable) {
            throw new Error("InvalidMimirAtomicRefreshInstruction");
          }
          sourceRingSet.add(sourceRingMeta.pubkey.toBase58());
        }
        for (const ring of pendingSolConversionRings) {
          if (!sourceRingSet.has(ring)) {
            throw new Error("InvalidMimirAtomicRefreshInstruction");
          }
        }
      } else if (pendingSolConversionRings.size > 0) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      pendingSolConversionFeedTwap = feedTwapMeta.pubkey;
      continue;
    }
    const payerMeta = refreshInstruction.keys[0];
    const systemProgramMeta =
      refreshInstruction.keys[refreshInstruction.keys.length - 1];
    if (
      payerMeta == null ||
      !payerMeta.isSigner ||
      !payerMeta.isWritable ||
      systemProgramMeta == null ||
      !systemProgramMeta.pubkey.equals(SYSTEM_PROGRAM_ID) ||
      systemProgramMeta.isSigner ||
      systemProgramMeta.isWritable
    ) {
      throw new Error("InvalidMimirAtomicRefreshInstruction");
    }
    if (singleSourceRefresh) {
      if (refreshInstruction.keys.length < 9) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      const ringMeta = refreshInstruction.keys[1];
      const configMeta = refreshInstruction.keys[2];
      if (
        ringMeta == null ||
        configMeta == null ||
        !ringMeta.isWritable ||
        ringMeta.isSigner ||
        configMeta.isSigner ||
        configMeta.isWritable
      ) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      const pairKey = `${ringMeta.pubkey.toBase58()}:${configMeta.pubkey.toBase58()}`;
      if (validPairs.has(pairKey)) {
        if (seenPairs.has(pairKey)) {
          throw new Error("InvalidMimirAtomicRefreshInstruction");
        }
        seenPairs.add(pairKey);
        continue;
      }
      if (
        solConversionSourceConfigMeta == null ||
        sawSolConversionRefresh ||
        pendingSolConversionFeedTwap != null ||
        !samePubkey(configMeta.pubkey, solConversionSourceConfigMeta.pubkey)
      ) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      const ringKey = ringMeta.pubkey.toBase58();
      if (pendingSolConversionRings.has(ringKey)) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      pendingSolConversionRings.add(ringKey);
      continue;
    }
    if (batchLen != null) {
      if (refreshInstruction.data.length !== 1 + batchLen) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      const sourceCount = (refreshInstruction.keys.length - 2) / 7;
      if (
        sourceCount < 2 ||
        !Number.isInteger(sourceCount) ||
        refreshInstruction.keys.length !== 2 + sourceCount * 7
      ) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      for (let index = 0; index < sourceCount; index += 1) {
        const offset = 1 + index * 7;
        const ringMeta = refreshInstruction.keys[offset];
        const configMeta = refreshInstruction.keys[offset + 1];
        if (
          ringMeta == null ||
          configMeta == null ||
          !ringMeta.isWritable ||
          ringMeta.isSigner ||
          configMeta.isSigner ||
          configMeta.isWritable
        ) {
          throw new Error("InvalidMimirAtomicRefreshInstruction");
        }
        const pairKey = `${ringMeta.pubkey.toBase58()}:${configMeta.pubkey.toBase58()}`;
        if (!validPairs.has(pairKey) || seenPairs.has(pairKey)) {
          throw new Error("InvalidMimirAtomicRefreshInstruction");
        }
        seenPairs.add(pairKey);
      }
      continue;
    }
    throw new Error("InvalidMimirAtomicRefreshInstruction");
  }
  if (pendingSolConversionFeedTwap != null || pendingSolConversionRings.size > 0) {
    throw new Error("InvalidMimirAtomicRefreshInstruction");
  }
}

export function createMimirRefreshReadConsumerInstructions(
  args: CreateMimirRefreshReadConsumerInstructionsArgs,
): TransactionInstruction[] {
  const mimirProgramId = args.programId
    ? new PublicKey(args.programId.toBytes())
    : freshPublicKey("MIMIR", PublicKey);
  if (args.consumerInstruction.programId.equals(mimirProgramId)) {
    throw new Error("InvalidConsumerProgram");
  }
  if (args.requireRevisionBinding !== false) {
    assertRevisionBound(args.policy);
  }
  const oracleAccounts = verifiedOracleAccounts(args);
  assertConsumerReadsSnapshot(args.consumerInstruction, args.snapshot);
  assertConsumerDoesNotWriteVerifiedOracleAccounts(
    args.consumerInstruction,
    oracleAccounts,
  );
  if (args.requiresTwapRead === true) {
    if (args.feedTwap === undefined) throw new Error("MissingAuditedConsumerTwapAccount");
    assertConsumerReadsAccount(
      args.consumerInstruction,
      args.feedTwap,
      "ConsumerMissingTwapRead",
    );
  }
  assertSnapshotAtomicPreReadInstructions(
    args.preReadInstructions,
    args,
    mimirProgramId,
  );
  const verifySnapshotInstruction = createVerifySnapshotInstruction({
    snapshot: args.snapshot,
    feedConfig: args.feedConfig,
    registry: args.registry,
    sourcingPlan: args.sourcingPlan,
    feedTwap: args.feedTwap,
    policy: args.policy,
    programId: mimirProgramId,
  });
  return [
    ...args.preReadInstructions,
    verifySnapshotInstruction,
    args.consumerInstruction,
  ];
}

export function createMimirAuditedDirectReadConsumerInstructions(
  args: CreateMimirAuditedDirectReadConsumerInstructionsArgs,
): TransactionInstruction[] {
  const mimirProgramId = args.programId
    ? new PublicKey(args.programId.toBytes())
    : freshPublicKey("MIMIR", PublicKey);
  if (args.auditedConsumer.auditId.trim().length === 0) {
    throw new Error("MissingAuditedConsumerContract");
  }
  if (!args.consumerInstruction.programId.equals(args.auditedConsumer.consumerProgramId)) {
    throw new Error("InvalidAuditedConsumerProgram");
  }
  if (args.requireRevisionBinding !== false) {
    assertRevisionBound(args.policy);
  }
  const oracleAccounts = verifiedOracleAccounts(args);
  assertConsumerReadsSnapshot(args.consumerInstruction, args.snapshot);
  assertConsumerDoesNotWriteVerifiedOracleAccounts(
    args.consumerInstruction,
    oracleAccounts,
  );
  if (args.auditedConsumer.requiresTwapRead === true) {
    if (args.feedTwap === undefined) throw new Error("MissingAuditedConsumerTwapAccount");
    assertConsumerReadsAccount(
      args.consumerInstruction,
      args.feedTwap,
      "ConsumerMissingTwapRead",
    );
  }
  assertSnapshotAtomicPreReadInstructions(
    args.preReadInstructions,
    args,
    mimirProgramId,
  );
  return [...args.preReadInstructions, args.consumerInstruction];
}

export function createMimirCompositeRefreshReadConsumerInstructions(
  args: CreateMimirCompositeRefreshReadConsumerInstructionsArgs,
): TransactionInstruction[] {
  const mimirProgramId = args.programId
    ? new PublicKey(args.programId.toBytes())
    : freshPublicKey("MIMIR", PublicKey);
  if (args.consumerInstruction.programId.equals(mimirProgramId)) {
    throw new Error("InvalidConsumerProgram");
  }
  const oracleAccounts = verifiedCompositeOracleAccounts(args);
  assertConsumerReadsSnapshot(args.consumerInstruction, args.compositeSnapshot);
  assertConsumerDoesNotWriteVerifiedOracleAccounts(
    args.consumerInstruction,
    oracleAccounts,
  );
  assertCompositeAtomicPreReadInstructions(
    args.preReadInstructions,
    args,
    mimirProgramId,
  );
  return [...args.preReadInstructions, args.consumerInstruction];
}
