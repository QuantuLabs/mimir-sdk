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
  MIMIR_FUSED_COMPOSITE_TAG,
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
import { MIMIR_FUSED_CLASSIC_TAG } from "./beta/classicExecution.js";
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
  createVerifySnapshotInstruction,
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
  ["bandCapitalNotional", "bigint"], ["attackerSetFeeLossFloorMirror", "bigint"],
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
  ["unknownActivitySourceMask", "bigint"], ["sanityMinDepthTo50BpsWindow", "bigint"],
  ["sanityFeeLossFloorWindow", "bigint"], ["selectedPlanHash", "bytes32"],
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

/** The only classic producer is the immediately preceding tag-89 publish (`new=previous+1`) over the canonical snapshot/execution pair. */
function tryDerive(derive: () => PublicKey): PublicKey | null {
  try { return derive(); } catch { return null; }
}

function assertClassicProducer(instruction: TransactionInstruction, snapshot: PublicKey, programId: PublicKey): void {
  assertMimirInstruction(instruction, programId);
  const d = instruction.data; const w = (d[51] ?? 0) + (d[92] ?? 0);
  const feedId = d.subarray(1, 33);
  const view = new DataView(d.buffer, d.byteOffset, d.byteLength);
  if (d[0] !== MIMIR_FUSED_CLASSIC_TAG || d.length < 104 || d.length !== 104 + 8 * w || instruction.keys.length < 3 ||
      view.getBigUint64(43, true) !== view.getBigUint64(35, true) + 1n ||
      !tryDerive(() => findFeedSnapshotPda(feedId, programId)[0])?.equals(snapshot) ||
      !tryDerive(() => findOracleRegistryPda(0, programId)[0])?.equals(instruction.keys[1]!.pubkey) ||
      !tryDerive(() => PublicKey.findProgramAddressSync([Buffer.from("classic_execution"), feedId], programId)[0])?.equals(instruction.keys[2]!.pubkey) ||
      instruction.keys.some((meta, index) => meta.isSigner || meta.isWritable !== (index === 0 || index === 2))) {
    throw new Error("InvalidMimirAtomicRefreshInstruction");
  }
  assertInstructionMeta(instruction, 0, snapshot, true);
}

function assertSnapshotAtomicPreReadInstructions(
  preReadInstructions: readonly TransactionInstruction[],
  args: MimirVerifiedConsumerAccounts,
  programId: PublicKey,
): void {
  if (preReadInstructions.length !== 1) throw new Error(preReadInstructions.length ? "InvalidMimirAtomicRefreshInstruction" : "MissingMimirAtomicRefreshInstruction");
  assertClassicProducer(preReadInstructions[0]!, args.snapshot, programId);
}

const ORCA_WHIRLPOOL_PROGRAM_ID = new PublicKey("whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc");
const ORCA_WHIRLPOOL_PROGRAMDATA_ID = new PublicKey("CtXfPzz36dH5Ws4UYKZvrQ1Xqzn42ecDW6y8NKuiN8nD");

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
  if (preReadInstructions.length > 2) throw new Error("InvalidMimirAtomicRefreshInstruction");
  for (const instruction of preReadInstructions.slice(0, -1)) {
    const snapshot = tryDerive(() => findFeedSnapshotPda(instruction.data.subarray(1, 33), programId)[0]);
    if (!snapshot) throw new Error("InvalidMimirAtomicRefreshInstruction");
    assertClassicProducer(instruction, snapshot, programId);
  }
  const instruction = preReadInstructions[preReadInstructions.length - 1]!;
  const componentCount = instruction.data[57] ?? 0;
  const rowCount = (instruction.data.length - 106) / 8;
  if (
    instruction.data[0] !== MIMIR_FUSED_COMPOSITE_TAG ||
    componentCount < 1 ||
    componentCount > 5 ||
    !Number.isInteger(rowCount) ||
    rowCount < componentCount ||
    rowCount > componentCount + 5 ||
    instruction.keys.length < 9
  ) {
    throw new Error("InvalidMimirAtomicRefreshInstruction");
  }
  assertInstructionMeta(instruction, 1, args.compositeSnapshot, true);
  assertInstructionMeta(instruction, 2, args.compositeConfig, false);
  const compositeFeedId = instruction.data.subarray(1, 33);
  const derived: readonly [number, () => PublicKey][] = [
    [1, () => findCompositeSnapshotPda(compositeFeedId, programId)[0]],
    [2, () => findCompositeFeedConfigPda(compositeFeedId, programId)[0]],
    [3, () => findOracleRegistryPda(0, programId)[0]],
    [4, () => findAdminConfigPda(1, programId)[0]],
    [5, () => findFeedFeeVaultPda(compositeFeedId, programId)[0]],
    [7, () => SYSTEM_PROGRAM_ID],
    [8, () => PublicKey.findProgramAddressSync([Buffer.from("composite_execution"), compositeFeedId], programId)[0]],
  ];
  const writable = [true, true, false, false, false, true, true, false, true];
  if (
    derived.some(([index, derive]) => !tryDerive(derive)?.equals(instruction.keys[index]!.pubkey)) ||
    instruction.keys.slice(0, 9).some((meta, index) => meta.isSigner !== (index === 0) || meta.isWritable !== writable[index]) ||
    instruction.keys.slice(9).some((meta) => meta.isSigner || meta.isWritable)
  ) {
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
