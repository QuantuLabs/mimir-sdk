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
  findFeedConfigPda,
  findFeedSnapshotPda,
  findFeedTwapPda,
  findNativeTwapProofPda,
  findOracleRegistryPda,
  findMeteoraDlmmObservationStatePda,
  findOnlyBWitnessPda,
  findRaydiumCpmmObservationStatePda,
  findSourceConfigPda,
  findSourceRingPda,
  findSourceTemporalPda,
  findSourcingPlanPda,
} from "./pda.js";
import {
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

const QUIET_TAG77_SHAPES: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  4: [[13, 9]],
  5: [[15, 12]],
  6: [[13, 9]],
  7: [[14, -1]],
  9: [[16, 13], [17, 14]],
  10: [[16, 13], [17, 14]],
};

function quietTag77ModuleOffset(kind: number, metaCount: number): number | null {
  return QUIET_TAG77_SHAPES[kind]?.find(([count]) => count === metaCount)?.[1] ?? null;
}

function hasConverterTag77Roles(refresh: TransactionInstruction, writableModule: number): boolean {
  return refresh.keys.every((meta, index) =>
    index === 0
      ? meta.isSigner && meta.isWritable
      : !meta.isSigner && meta.isWritable === (index === 1 || index === writableModule),
  );
}

function converterTag77RolesOk(
  publication: TransactionInstruction,
  sourceRefreshes: readonly TransactionInstruction[],
): boolean {
  const proofs =
    publication.data[0] === REFRESH_CLASSIC_MIXED_BOUNDED_SNAPSHOT_TAG
      ? decodeRefreshClassicMixedBoundedSnapshotV1Data(publication.data).proofs
      : [];
  return sourceRefreshes.every((refresh, index) => {
    const kind = proofs[index]?.kind ?? 0;
    const moduleOffset = [4, 5, 6, 9, 10].includes(kind) ? quietTag77ModuleOffset(kind, refresh.keys.length) : null;
    return hasConverterTag77Roles(refresh, moduleOffset ?? -1);
  });
}

function isMixedBoundedTail(
  instruction: TransactionInstruction,
  sourceRefreshes: readonly TransactionInstruction[],
): boolean {
  const { proofs } = decodeRefreshClassicMixedBoundedSnapshotV1Data(instruction.data);
  const pairsEnd = 5 + proofs.length * 2;
  const quietKeys: PublicKey[] = [];
  const nativeKeys: PublicKey[] = [];
  const readOnlyQuiet = new Set<number>();
  for (const [index, proof] of proofs.entries()) {
    const refresh = sourceRefreshes[index]!;
    const metaCount = refresh.keys.length;
    if ([4, 5, 6, 7, 9, 10].includes(proof.kind)) {
      const moduleOffset = quietTag77ModuleOffset(proof.kind, metaCount);
      if (moduleOffset == null) return false;
      if (proof.kind === 7) {
        quietKeys.push(refresh.keys[8]!.pubkey, ORCA_WHIRLPOOL_PROGRAM_ID, ORCA_WHIRLPOOL_PROGRAMDATA_ID);
        readOnlyQuiet.add(quietKeys.length - 3);
        continue;
      }
      quietKeys.push(...refresh.keys.slice(moduleOffset, moduleOffset + 3).map((meta) => meta.pubkey));
    } else if ("openingMode" in proof && proof.openingMode === "execution") {
      const positions =
        mixedExecutionNativeTag77Positions(proof.kind, 0, metaCount) ??
        mixedExecutionNativeTag77Positions(proof.kind, 1, metaCount);
      if (positions == null) return false;
      nativeKeys.push(...positions.map((position) => refresh.keys[position]!.pubkey));
    }
  }
  const quietEnd = pairsEnd + quietKeys.length;
  const tailKeys = [...quietKeys, ...nativeKeys];
  return (
    instruction.keys.length === pairsEnd + tailKeys.length &&
    instruction.keys.slice(pairsEnd).every(
      (meta, offset) =>
        meta.pubkey.equals(tailKeys[offset]!) &&
        !meta.isSigner &&
        (!meta.isWritable || (pairsEnd + offset < quietEnd && offset % 3 === 0 && !readOnlyQuiet.has(offset))),
    )
  );
}

function isStrongOnlyBTail(
  instruction: TransactionInstruction,
  sourceCount: number,
  sourceRefresh: TransactionInstruction | undefined,
  programId: PublicKey,
): boolean {
  const moduleMeta = instruction.keys[6];
  const witnessMeta = instruction.keys[7];
  const sourceIndex = sourceRefresh?.data[0] === REFRESH_SOURCE_RING_V1_TAG ? sourceRefresh.data[33] : undefined;
  return (
    sourceCount === 1 &&
    instruction.keys.length === 8 &&
    sourceIndex != null &&
    moduleMeta != null &&
    !moduleMeta.isSigner &&
    !moduleMeta.isWritable &&
    moduleMeta.pubkey.equals(
      findSourceTemporalPda(instruction.data.subarray(1, 33), sourceIndex, 1, programId)[0],
    ) &&
    witnessMeta != null &&
    !witnessMeta.isSigner &&
    witnessMeta.isWritable &&
    witnessMeta.pubkey.equals(
      findOnlyBWitnessPda(instruction.data.subarray(1, 33), programId)[0],
    )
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
        (tag === REFRESH_CLASSIC_ATOMIC_LITE_SNAPSHOT_TAG &&
          refreshInstruction.keys.length !== pairStart + sourceCount * 2 &&
          !isStrongOnlyBTail(refreshInstruction, sourceCount, preReadInstructions[position - 1], programId)) ||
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
          !converterTag77RolesOk(refreshInstruction, preReadInstructions.slice(position - sourceCount, position)) ||
          (tag === REFRESH_CLASSIC_MIXED_BOUNDED_SNAPSHOT_TAG &&
            !isMixedBoundedTail(refreshInstruction, preReadInstructions.slice(position - sourceCount, position))))
      ) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      pendingSolConversionPairs.clear();
      sawSolConversionRefresh = true;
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
      if (solConversionSourceConfigMeta == null || sawSolConversionRefresh) {
        throw new Error("InvalidMimirAtomicRefreshInstruction");
      }
      const ringKey = ringMeta.pubkey.toBase58();
      if (pendingSolConversionPairs.has(ringKey)) {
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
