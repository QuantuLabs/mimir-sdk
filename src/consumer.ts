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
  MIMIR_MAINNET_PROGRAM_ID,
  ORACLE_REGISTRY_HEADER_LEN,
  RAYDIUM_CLMM_MAINNET_PROGRAM_ID,
  RAYDIUM_CLMM_POOL_STATE_LEN,
  RAYDIUM_CPMM_POOL_STATE_LEN,
  RAYDIUM_CPMM_NATIVE_TWAP_MIN_WINDOW_SECS,
  RAYDIUM_CPMM_OBSERVATION_STATE_LEN,
  REFRESH_COMPOSITE_SNAPSHOT_V1_LEN,
  REFRESH_COMPOSITE_SNAPSHOT_V1_TAG,
  REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_LEN,
  REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_TAG,
  REFRESH_SOURCE_RING_V1_LEN,
  REFRESH_SOURCE_RING_V1_TAG,
  REFRESH_TWAP_POLICY_LEN,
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
  findAdminConfigPda,
  findCompositeFeedConfigPda,
  findCompositeSnapshotPda,
  findFeedConfigPda,
  findFeedFeeVaultPda,
  findFeedSnapshotPda,
  findFeedTwapPda,
  findNativeTwapProofPda,
  findOracleRegistryPda,
  findMeteoraDlmmObservationStatePda,
  findRaydiumCpmmObservationStatePda,
  findSourceConfigPda,
  findSourceRingPda,
  findSourceTemporalPda,
  findSourcingPlanPda,
} from "./pda.js";
import {
  createRefreshClassicAtomicLiteSnapshotV1Instruction,
  createRefreshClassicMixedBoundedSnapshotV1Instruction,
  createRefreshSourceRingV1Instruction,
  createStrongOnlyBRefreshInstruction,
  createVerifySnapshotInstruction,
  decodeRefreshClassicMixedBoundedSnapshotV1Data,
  mixedExecutionNativeTag77Positions,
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
const SYSVAR_INSTRUCTIONS_ID = new PublicKey("Sysvar1nstructions1111111111111111111111111");
const REFRESH_CLASSIC_ATOMIC_LITE_SNAPSHOT_TAG = 82;
const REFRESH_CLASSIC_MIXED_BOUNDED_SNAPSHOT_TAG = 83;
import type {
  FeedConfigHeader,
  FeedSnapshotHeader,
  FeedTwapStateHeader,
  MimirMixedBoundedProofV1,
  SnapshotPolicy,
  SourceConfigHeader,
  SourceObservationRingHeader,
  SourcingPlanHeader,
} from "./types.js";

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
        (adapterVersion === 0 ? tag77KeyCount === 14 || tag77KeyCount === 16
          : adapterVersion === 1 && (tag77KeyCount === 15 || tag77KeyCount === 17))));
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
        tag === REFRESH_SOURCE_RING_V1_TAG &&
        instruction.data.length === 1 + REFRESH_SOURCE_RING_V1_LEN;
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
  throw new Error("InvalidMimirAtomicRefreshInstruction");
}

const ORCA_WHIRLPOOL_PROGRAM_ID = new PublicKey("whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc");
const ORCA_WHIRLPOOL_PROGRAMDATA_ID = new PublicKey("CtXfPzz36dH5Ws4UYKZvrQ1Xqzn42ecDW6y8NKuiN8nD");

function isStrictMixedBoundedData(data: Uint8Array): boolean {
  try {
    decodeRefreshClassicMixedBoundedSnapshotV1Data(data);
    return true;
  } catch {
    return false;
  }
}

type ConverterTag77Candidate = Readonly<{
  adapterType: number;
  adapterVersion: number;
  temporalModuleVersion?: number;
  adapterAccounts?: number;
}>;

const NATIVE_AND_QUIET_TAG77_CANDIDATES: Readonly<Record<number, readonly ConverterTag77Candidate[]>> = {
  1: [{ adapterType: 1, adapterVersion: 0 }, { adapterType: 1, adapterVersion: 1 }],
  2: [{ adapterType: 2, adapterVersion: 0 }],
  3: [{ adapterType: 3, adapterVersion: 0 }, { adapterType: 3, adapterVersion: 1 }],
  4: [{ adapterType: 7, adapterVersion: 0, temporalModuleVersion: 1 }],
  5: [{ adapterType: 2, adapterVersion: 0, temporalModuleVersion: 2 }],
  6: [{ adapterType: 7, adapterVersion: 0, temporalModuleVersion: 3 }],
  7: [{ adapterType: 0, adapterVersion: 0, adapterAccounts: 7 }],
  9: [{ adapterType: 4, adapterVersion: 0 }, { adapterType: 6, adapterVersion: 0 }],
  10: [{ adapterType: 4, adapterVersion: 0 }, { adapterType: 6, adapterVersion: 0 }],
};
const CONVERTER_TAG77_CANDIDATES: Readonly<Record<number, readonly ConverterTag77Candidate[]>> = {
  ...NATIVE_AND_QUIET_TAG77_CANDIDATES,
  0: [
    ...[0, 1, 2, 3, 4, 6, 7].flatMap((adapterType) =>
      [0, 1].map((adapterVersion) => ({ adapterType, adapterVersion }))),
    ...NATIVE_AND_QUIET_TAG77_CANDIDATES[4]!,
    ...NATIVE_AND_QUIET_TAG77_CANDIDATES[6]!,
    ...NATIVE_AND_QUIET_TAG77_CANDIDATES[5]!,
  ],
};
type ConverterSourceShape = Readonly<{
  sourceConfig: PublicKey;
  sourceRing: PublicKey;
  sourceIndex: number;
  quiet?: Readonly<{ temporalModule: PublicKey; sourceProgram: PublicKey; sourceProgramData: PublicKey }>;
  executionNative?: Readonly<{ adapterVersion: number; accounts: readonly PublicKey[] }>;
}>;

function sameInstructionShape(
  actual: TransactionInstruction,
  expected: TransactionInstruction,
  promotable: ReadonlySet<number> = new Set(),
): boolean {
  return (
    actual.programId.equals(expected.programId) &&
    sameBytes(actual.data, expected.data) &&
    actual.keys.length === expected.keys.length &&
    actual.keys.every((meta, index) => {
      const want = expected.keys[index]!;
      return (
        meta.pubkey.equals(want.pubkey) &&
        meta.isSigner === want.isSigner &&
        (meta.isWritable === want.isWritable || (promotable.has(index) && meta.isWritable))
      );
    })
  );
}

function decodeRefreshSourceRingV1(data: Uint8Array) {
  const bytes = Buffer.from(data);
  const sibling = (index: number) => bytes.subarray(94 + index * 32, 126 + index * 32);
  return {
    refresh: {
      feedId: bytes.subarray(1, 33),
      sourceIndex: bytes[33]!,
      ringVersion: bytes.readUInt16LE(34),
      minSlotGap: bytes.readUInt16LE(36),
      expectedSourceConfigRevision: bytes.readBigUInt64LE(38),
      expectedSourceSetRevision: bytes.readBigUInt64LE(46),
      expectedPrevNewestSlot: bytes.readBigUInt64LE(54),
      expectedPlanHash: bytes.subarray(62, 94),
    },
    membershipProof: {
      sourceSetSiblings: [0, 1, 2].map(sibling),
      accountsSiblings: [3, 4, 5].map(sibling),
    },
  };
}

function decodePublicationHeader(data: Uint8Array) {
  const bytes = Buffer.from(data);
  return {
    feedId: bytes.subarray(1, 33),
    maxObservationAgeSlots: bytes.readUInt16LE(33),
    expectedPrevSnapshotRevision: bytes.readBigUInt64LE(35),
    expectedNewSnapshotRevision: bytes.readBigUInt64LE(43),
    sourceCount: bytes[51]!,
    expectedSourceSetRevision: bytes.readBigUInt64LE(52),
    expectedPlanHash: bytes.subarray(60, 92),
  };
}

function tryDerive(derive: () => PublicKey): PublicKey | null {
  try {
    return derive();
  } catch {
    return null;
  }
}

function tryBuild(build: () => TransactionInstruction): TransactionInstruction | null {
  try {
    return build();
  } catch {
    return null;
  }
}

function rebuildConverterTag77(
  refresh: TransactionInstruction,
  proof: MimirMixedBoundedProofV1 | undefined,
  sourcingPlan: PublicKey,
  programId: PublicKey,
): ConverterSourceShape | null {
  const keys = refresh.keys.map((meta) => meta.pubkey);
  const decoded = decodeRefreshSourceRingV1(refresh.data);
  const feedConfig = tryDerive(() => findFeedConfigPda(decoded.refresh.feedId, programId)[0]);
  const sourceConfig = tryDerive(() => findSourceConfigPda(decoded.refresh.feedId, decoded.refresh.sourceIndex, programId)[0]);
  const sourceRing = tryDerive(
    () => findSourceRingPda(decoded.refresh.feedId, decoded.refresh.sourceIndex, decoded.refresh.ringVersion, programId)[0],
  );
  const mainnetPlan = programId.equals(MIMIR_MAINNET_PROGRAM_ID)
    ? tryDerive(() => findSourcingPlanPda(decoded.refresh.feedId, 0, 0, programId)[0])
    : sourcingPlan;
  if (
    feedConfig == null ||
    sourceConfig == null ||
    sourceRing == null ||
    mainnetPlan == null ||
    !keys[2]?.equals(sourceConfig) ||
    !keys[1]?.equals(sourceRing) ||
    !sourcingPlan.equals(mainnetPlan)
  ) {
    return null;
  }
  const kind = proof?.kind ?? 0;
  const executionOpening = proof != null && "openingMode" in proof && proof.openingMode === "execution";
  const oraclePubkey = proof != null && "oraclePubkey" in proof ? proof.oraclePubkey : null;
  for (const candidate of CONVERTER_TAG77_CANDIDATES[kind] ?? []) {
    const nativePositions =
      kind >= 1 && kind <= 3
        ? mixedExecutionNativeTag77Positions(kind, candidate.adapterVersion, keys.length)
        : null;
    if (
      (kind >= 1 && kind <= 3 && nativePositions == null) ||
      (oraclePubkey != null && !sameBytes(keys[nativePositions![1]!]!.toBytes(), oraclePubkey))
    ) {
      continue;
    }
    const moduleVersion = candidate.temporalModuleVersion;
    const sampled = candidate.adapterType === 4 || candidate.adapterType === 6;
    const adapterCount = keys.length - 7 - (moduleVersion != null || sampled ? 3 : 0);
    if (candidate.adapterAccounts != null && candidate.adapterAccounts !== adapterCount) continue;
    const temporalStart = moduleVersion === 2 ? 7 + adapterCount : 6 + adapterCount;
    const sourceTemporalRoles =
      moduleVersion == null
        ? undefined
        : {
            module: findSourceTemporalPda(decoded.refresh.feedId, decoded.refresh.sourceIndex, moduleVersion, programId)[0],
            sourceProgram: keys[temporalStart + 1]!,
            sourceProgramData: keys[temporalStart + 2]!,
          };
    const expected =
      adapterCount >= 0 &&
      tryBuild(() =>
        createRefreshSourceRingV1Instruction({
          payer: keys[0]!,
          sourceRing: keys[1]!,
          sourceConfig: keys[2]!,
          feedConfig,
          sourcingPlan,
          registry: findOracleRegistryPda(0, programId)[0],
          adapterType: candidate.adapterType,
          adapterVersion: candidate.adapterVersion,
          adapterAccounts: keys.slice(6, 6 + adapterCount),
          sourceTemporalRoles,
          ...decoded,
          programId,
        }),
      );
    if (!expected || !sameInstructionShape(refresh, expected)) continue;
    const temporal = expected.keys.findIndex((meta, index) => index > 1 && meta.isWritable);
    return {
      sourceConfig: keys[2]!,
      sourceRing: keys[1]!,
      sourceIndex: decoded.refresh.sourceIndex,
      quiet:
        kind === 7
          ? { temporalModule: keys[8]!, sourceProgram: ORCA_WHIRLPOOL_PROGRAM_ID, sourceProgramData: ORCA_WHIRLPOOL_PROGRAMDATA_ID }
          : kind >= 4 && temporal > 0
            ? { temporalModule: keys[temporal]!, sourceProgram: keys[temporal + 1]!, sourceProgramData: keys[temporal + 2]! }
            : undefined,
      executionNative:
        executionOpening && nativePositions != null
          ? { adapterVersion: candidate.adapterVersion, accounts: nativePositions.map((position) => keys[position]!) }
          : undefined,
    };
  }
  return null;
}

/**
 * Rebuilds each converter tag-77 prefix and the tag-82/83 publication with the SDK's canonical
 * builders from parameters carried by the bundle, then requires exact program id, data, key order
 * and signer/writable flags; tag-83 quiet modules other than the kind-7 Whirlpool may be promoted
 * to writable. Snapshot, feed-config, source-config, registry and source-temporal PDAs are derived
 * from wire feed ids, source rings from the wire feed id, source index and ring version, and on the
 * mainnet program the sourcing plan is the plan-0/version-0 PDA; prefix sourcing plans are bound to
 * publication key 3. Sourcing-plan identities on other programs and adapter-account identities that
 * depend on on-chain state (for example SourceConfig-bound pool vaults) are enforced on-chain, not here.
 */
function converterPublicationMatchesBuilders(
  publication: TransactionInstruction,
  sourceRefreshes: readonly TransactionInstruction[],
  programId: PublicKey,
): boolean {
  const mixed = publication.data[0] === REFRESH_CLASSIC_MIXED_BOUNDED_SNAPSHOT_TAG;
  const decoded = mixed ? decodeRefreshClassicMixedBoundedSnapshotV1Data(publication.data) : null;
  const sources: ConverterSourceShape[] = [];
  for (const [index, refresh] of sourceRefreshes.entries()) {
    const source = rebuildConverterTag77(refresh, decoded?.proofs[index], publication.keys[3]!.pubkey, programId);
    if (source == null) return false;
    sources.push(source);
  }
  const feedId = publication.data.subarray(1, 33);
  const snapshot = tryDerive(() => findFeedSnapshotPda(feedId, programId)[0]);
  const feedConfig = tryDerive(() => findFeedConfigPda(feedId, programId)[0]);
  if (snapshot == null || feedConfig == null) return false;
  const accounts = {
    snapshot,
    feedConfig,
    registry: findOracleRegistryPda(0, programId)[0],
    sourcingPlan: publication.keys[3]!.pubkey,
    programId,
  };
  if (decoded != null) {
    const expected = tryBuild(() =>
      createRefreshClassicMixedBoundedSnapshotV1Instruction({ ...accounts, sources, refresh: decoded }),
    );
    const pairsEnd = 5 + sources.length * 2;
    const promotable = new Set<number>();
    let quietOffset = pairsEnd;
    for (const [index, source] of sources.entries()) {
      if (source.quiet == null) continue;
      if (decoded.proofs[index]!.kind !== 7) promotable.add(quietOffset);
      quietOffset += 3;
    }
    return expected != null && sameInstructionShape(publication, expected, promotable);
  }
  const refresh = decodePublicationHeader(publication.data);
  const lite = tryBuild(() =>
    createRefreshClassicAtomicLiteSnapshotV1Instruction({ ...accounts, sources, refresh }),
  );
  const strong =
    sources.length === 1
      ? tryBuild(() => createStrongOnlyBRefreshInstruction({ ...accounts, ...sources[0]!, refresh }))
      : null;
  return (
    (lite != null && sameInstructionShape(publication, lite)) ||
    (strong != null && sameInstructionShape(publication, strong))
  );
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
  if (!isCompositeRefreshInstruction) {
    throw new Error("InvalidMimirAtomicRefreshInstruction");
  }
  assertInstructionMeta(instruction, 1, args.compositeSnapshot, true);
  assertInstructionMeta(instruction, 2, args.compositeConfig, false);
  const compositeFeedId = instruction.data.subarray(1, 33);
  const derivedRoles = [
    () => findCompositeSnapshotPda(compositeFeedId, programId)[0],
    () => findCompositeFeedConfigPda(compositeFeedId, programId)[0],
    () => findOracleRegistryPda(0, programId)[0],
    () => findAdminConfigPda(1, programId)[0],
    () => findFeedFeeVaultPda(compositeFeedId, programId)[0],
  ];
  if (
    derivedRoles.some((derive, index) => {
      const meta = instruction.keys[index + 1];
      return meta == null || !tryDerive(derive)?.equals(meta.pubkey);
    })
  ) {
    throw new Error("InvalidMimirAtomicRefreshInstruction");
  }
  const prefix = 8;
  const compositeConfigMeta = instruction.keys[2];
  const componentCount = instruction.data[1 + 32 + 8 + 8 + 8];
  const lastMeta = instruction.keys[instruction.keys.length - 1];
  const keyCount =
    lastMeta != null &&
    lastMeta.pubkey.equals(SYSVAR_INSTRUCTIONS_ID) &&
    !lastMeta.isSigner &&
    !lastMeta.isWritable
      ? instruction.keys.length - 1
      : instruction.keys.length;
  const payerMeta = instruction.keys[0];
  const systemProgramMeta = instruction.keys[7];
  if (
    componentCount == null ||
    componentCount < 1 ||
    componentCount > 5 ||
    (keyCount !== prefix + componentCount * 2 &&
      keyCount !== prefix + componentCount * 2 + 2) ||
    payerMeta == null ||
    !payerMeta.isSigner ||
    !payerMeta.isWritable ||
    compositeConfigMeta == null ||
    compositeConfigMeta.isSigner ||
    compositeConfigMeta.isWritable ||
    [3, 4].some((index) => {
      const meta = instruction.keys[index]!;
      return meta.isSigner || meta.isWritable;
    }) ||
    [5, 6].some((index) => {
      const meta = instruction.keys[index]!;
      return meta.isSigner || !meta.isWritable;
    }) ||
    systemProgramMeta == null ||
    !systemProgramMeta.pubkey.equals(SYSTEM_PROGRAM_ID) ||
    systemProgramMeta.isSigner ||
    systemProgramMeta.isWritable
  ) {
    throw new Error("InvalidMimirAtomicRefreshInstruction");
  }
  const conversionStart = prefix + componentCount * 2;
  const solConversionSourceConfigMeta =
    keyCount === conversionStart + 2 ? instruction.keys[conversionStart] : null;
  const solConversionSnapshotMeta =
    keyCount === conversionStart + 2 ? instruction.keys[conversionStart + 1] : null;
  if (
    (solConversionSourceConfigMeta != null &&
      (solConversionSourceConfigMeta.isSigner ||
        solConversionSourceConfigMeta.isWritable)) ||
    (solConversionSnapshotMeta != null && solConversionSnapshotMeta.isSigner)
  ) {
    throw new Error("InvalidMimirAtomicRefreshInstruction");
  }
  const validPairs = new Set<string>();
  for (let index = 0; index < componentCount; index += 1) {
    const ringMeta = instruction.keys[prefix + index * 2];
    const configMeta = instruction.keys[prefix + index * 2 + 1];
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
  const pendingSolConversionPairs = new Map<string, { pair: string; data: Uint8Array; position: number }>();
  let sawSolConversionRefresh = false;
  for (const [position, refreshInstruction] of preReadInstructions.slice(0, -1).entries()) {
    const tag = refreshInstruction.data[0];
    const singleSourceRefresh =
      tag === REFRESH_SOURCE_RING_V1_TAG &&
      refreshInstruction.data.length === 1 + REFRESH_SOURCE_RING_V1_LEN;
    const fusedSolConversionRefresh =
      tag === REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_TAG &&
      refreshInstruction.data.length ===
        1 + REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_LEN;
    const solConversionPublication =
      (tag === REFRESH_CLASSIC_ATOMIC_LITE_SNAPSHOT_TAG &&
        refreshInstruction.data.length === 92) ||
      (tag === REFRESH_CLASSIC_MIXED_BOUNDED_SNAPSHOT_TAG &&
        isStrictMixedBoundedData(refreshInstruction.data));
    if (fusedSolConversionRefresh || solConversionPublication) {
      if (
        solConversionSourceConfigMeta == null ||
        solConversionSnapshotMeta == null ||
        sawSolConversionRefresh
      ) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      const snapshotMeta = refreshInstruction.keys[0];
      if (
        snapshotMeta == null ||
        !snapshotMeta.isWritable ||
        snapshotMeta.isSigner ||
        !samePubkey(snapshotMeta.pubkey, solConversionSnapshotMeta.pubkey) ||
        [1, 2, 3].some((index) => {
          const meta = refreshInstruction.keys[index];
          return meta == null || meta.isSigner || meta.isWritable;
        })
      ) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      const sourceCount = fusedSolConversionRefresh
        ? refreshInstruction.data[1 + REFRESH_TWAP_POLICY_LEN + 18]
        : refreshInstruction.data[51];
      const sysvarMeta = refreshInstruction.keys[4];
      const pairStart = tag === REFRESH_CLASSIC_ATOMIC_LITE_SNAPSHOT_TAG ? 4 : 5;
      if (
        sourceCount == null ||
        sourceCount === 0 ||
        sourceCount > 5 ||
        refreshInstruction.keys.length < pairStart + sourceCount * 2 ||
        (tag === REFRESH_CLASSIC_MIXED_BOUNDED_SNAPSHOT_TAG &&
          (sysvarMeta == null ||
            !sysvarMeta.pubkey.equals(SYSVAR_INSTRUCTIONS_ID) ||
            sysvarMeta.isSigner ||
            sysvarMeta.isWritable))
      ) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      let matchedSolSourceConfig = false;
      const publicationPairs = new Map<string, number>();
      for (let index = 0; index < sourceCount; index += 1) {
        const sourceConfigMeta = fusedSolConversionRefresh
          ? refreshInstruction.keys[pairStart + index]
          : refreshInstruction.keys[pairStart + index * 2];
        const sourceRingMeta = fusedSolConversionRefresh
          ? refreshInstruction.keys[pairStart + sourceCount + index]
          : refreshInstruction.keys[pairStart + index * 2 + 1];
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
        publicationPairs.set(
          fusedSolConversionRefresh
            ? sourceRingMeta.pubkey.toBase58()
            : `${sourceRingMeta.pubkey.toBase58()}:${sourceConfigMeta.pubkey.toBase58()}`,
          index,
        );
      }
      if (!matchedSolSourceConfig) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      const publicationData = refreshInstruction.data;
      for (const [ring, { pair, data, position: pendingPosition }] of pendingSolConversionPairs) {
        if (
          fusedSolConversionRefresh
            ? !publicationPairs.has(ring) ||
              pair !== `${ring}:${solConversionSourceConfigMeta.pubkey.toBase58()}`
            : publicationPairs.get(pair) !== data[33] ||
              pendingPosition !== position - sourceCount + data[33]! ||
              !sameBytes(data.subarray(1, 33), publicationData.subarray(1, 33)) ||
              !sameBytes(data.subarray(46, 54), publicationData.subarray(52, 60)) ||
              !sameBytes(data.subarray(62, 94), publicationData.subarray(60, 92))
        ) {
          throw new Error("InvalidMimirAtomicRefreshInstruction");
        }
      }
      if (
        !fusedSolConversionRefresh &&
        (preReadInstructions.slice(position - sourceCount, position).some((sourceRefresh, index) => {
          const ringMeta = sourceRefresh.keys[1];
          const configMeta = sourceRefresh.keys[2];
          return (
            sourceRefresh.data[0] !== REFRESH_SOURCE_RING_V1_TAG ||
            sourceRefresh.data.length !== 1 + REFRESH_SOURCE_RING_V1_LEN ||
            sourceRefresh.data[33] !== index ||
            ringMeta == null ||
            configMeta == null ||
            publicationPairs.get(`${ringMeta.pubkey.toBase58()}:${configMeta.pubkey.toBase58()}`) !== index ||
            !sameBytes(sourceRefresh.data.subarray(1, 33), publicationData.subarray(1, 33)) ||
            !sameBytes(sourceRefresh.data.subarray(46, 54), publicationData.subarray(52, 60)) ||
            !sameBytes(sourceRefresh.data.subarray(62, 94), publicationData.subarray(60, 92))
          );
        }) ||
          position < sourceCount ||
          !converterPublicationMatchesBuilders(
            refreshInstruction,
            preReadInstructions.slice(position - sourceCount, position),
            programId,
          ))
      ) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      pendingSolConversionPairs.clear();
      sawSolConversionRefresh = true;
      continue;
    }
    const payerMeta = refreshInstruction.keys[0];
    if (payerMeta == null || !payerMeta.isSigner || !payerMeta.isWritable) {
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
        if (
          seenPairs.has(pairKey) ||
          rebuildConverterTag77(refreshInstruction, undefined, refreshInstruction.keys[4]!.pubkey, programId) == null
        ) {
          throw new Error("InvalidMimirAtomicRefreshInstruction");
        }
        seenPairs.add(pairKey);
        continue;
      }
      if (solConversionSourceConfigMeta == null || sawSolConversionRefresh) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      const ringKey = ringMeta.pubkey.toBase58();
      if (
        pendingSolConversionPairs.has(ringKey) ||
        rebuildConverterTag77(refreshInstruction, undefined, refreshInstruction.keys[4]!.pubkey, programId) == null
      ) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      pendingSolConversionPairs.set(ringKey, { pair: pairKey, data: refreshInstruction.data, position });
      continue;
    }
    throw new Error("InvalidMimirAtomicRefreshInstruction");
  }
  if (pendingSolConversionPairs.size > 0) {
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
