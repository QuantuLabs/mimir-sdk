import {
  PublicKey,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  MAX_SOURCE_INDEX,
  MAX_TWAP_AGGREGATION_SOURCES,
} from "./constants.js";
import { freshCanonicalAuthority } from "./internal/canonicalAuthority.js";
import {
  createRefreshFeedBucketFromSourceBucketsInstruction,
  createRefreshFeedTwapFromBucketsInstruction,
  createRefreshSourceBucketFromRingInstruction,
  type RefreshFeedBucketFromSourceBucketsArgs,
  type RefreshFeedTwapFromBucketsArgs,
  type RefreshSourceBucketFromRingArgs,
} from "./instructions.js";
import { findFeedBucketPda, findSourceBucketPda } from "./pda.js";
import {
  evaluateRouteableDepthEvidence,
  type EvaluateRouteableDepthEvidenceArgs,
  type RouteableDepthEvidenceEvaluation,
} from "./routeableDepth.js";
import {
  evaluateTierAOracleParityReport,
  type EvaluateTierAOracleParityReportArgs,
  type TierAOracleParityReportEvaluation,
} from "./oracleParity.js";
import type { FeedObservationBucketHeader } from "./types.js";

const {
  MIMIR_PROGRAM_ID: CANONICAL_MIMIR_PROGRAM_ID,
  AnchorProvider,
  AnchorStatus,
  FreshnessProfile,
  TwapStatus,
} = freshCanonicalAuthority(PublicKey);

const U64_MAX = (1n << 64n) - 1n;
const U128_MAX = (1n << 128n) - 1n;

export const MAX_FEED_TWAP_BUCKET_WINDOW_BUCKETS = 32;

export interface BucketStartForSlotArgs {
  slot: bigint;
  bucketSpanSlots: number;
}

export interface FeedBucketWindowStartSlotsArgs {
  endBucketStartSlot: bigint;
  bucketSpanSlots: number;
  bucketCount: number;
}

export interface SourceBucketPdasForStartArgs {
  feedId: Uint8Array;
  sourceIndices: readonly number[];
  ringVersion: number;
  bucketSpanSlots: number;
  bucketStartSlot: bigint;
  programId?: PublicKey;
}

export interface FeedBucketPdasForWindowArgs extends FeedBucketWindowStartSlotsArgs {
  feedId: Uint8Array;
  twapVersion: number;
  programId?: PublicKey;
}

export interface BucketKeeperWindowPlanArgs {
  feedId: Uint8Array;
  sourceIndices: readonly number[];
  ringVersion: number;
  twapVersion: number;
  bucketSpanSlots: number;
  currentSlot: bigint;
  longWindowBucketCount: number;
  programId?: PublicKey;
}

export interface BucketKeeperCadencePlanArgs extends BucketKeeperWindowPlanArgs {
  lastContiguousFeedBucketStartSlot?: bigint | null;
  lastTwapEndBucketStartSlot?: bigint | null;
  maxFeedBucketsPerRun?: number;
}

export interface PlannedSourceBucketRefresh {
  sourceIndex: number;
  sourceBucket: PublicKey;
}

export interface BucketKeeperWindowPlan {
  currentBucketStartSlot: bigint;
  retainedFeedBucketStartSlots: bigint[];
  staleBeforeBucketStartSlot: bigint | null;
  sourceBucketsToRefresh: PlannedSourceBucketRefresh[];
  feedBucketToRefresh: PublicKey;
  refreshFeedTwapFeedBuckets: PublicKey[];
}

export interface PlannedFeedBucketRefresh {
  bucketStartSlot: bigint;
  sourceBucketsToRefresh: PlannedSourceBucketRefresh[];
  feedBucketToRefresh: PublicKey;
}

export interface BucketKeeperCadencePlan extends BucketKeeperWindowPlan {
  nextBucketStartSlot: bigint;
  nextWakeSlot: bigint;
  missingFeedBucketStartSlots: bigint[];
  plannedFeedBucketStartSlots: bigint[];
  feedBucketsToRefresh: PlannedFeedBucketRefresh[];
  backfillCompleteAfterPlan: boolean;
  shouldRefreshFeedTwap: boolean;
}

export interface CreateRefreshFeedTwapFromBucketWindowInstructionArgs {
  feedTwap: PublicKey;
  sourcingPlan: PublicKey;
  refresh: RefreshFeedTwapFromBucketsArgs;
  programId?: PublicKey;
}

export interface BucketKeeperSourceRing {
  sourceIndex: number;
  sourceRing: PublicKey;
}

export interface BucketKeeperSourceBucketUpdateCount {
  bucketStartSlot: bigint;
  sourceIndex: number;
  expectedPrevUpdateCount: number;
}

export interface BucketKeeperFeedBucketRevision {
  bucketStartSlot: bigint;
  expectedPrevRevision: bigint;
}

export interface BuildBucketKeeperDaemonRunArgs extends BucketKeeperCadencePlanArgs {
  payer: PublicKey;
  sourcingPlan: PublicKey;
  feedTwap: PublicKey;
  sourceRings: readonly BucketKeeperSourceRing[];
  minSourceCount: number;
  maxObservationAgeSlots: number;
  shortWindowBucketCount: number;
  mediumWindowBucketCount: number;
  sourceBucketPreviousUpdateCounts?: readonly BucketKeeperSourceBucketUpdateCount[];
  feedBucketPreviousRevisions?: readonly BucketKeeperFeedBucketRevision[];
  expectedTwapRevision?: bigint | null;
}

export interface BucketKeeperInstructionBatch {
  bucketStartSlot: bigint;
  sourceBucketInstructions: TransactionInstruction[];
  feedBucketInstruction: TransactionInstruction;
  instructions: TransactionInstruction[];
}

export interface BucketKeeperDaemonTelemetry {
  currentBucketStartSlot: bigint;
  nextBucketStartSlot: bigint;
  nextWakeSlot: bigint;
  staleBeforeBucketStartSlot: bigint | null;
  missingFeedBucketCount: number;
  plannedFeedBucketCount: number;
  sourceBucketInstructionCount: number;
  feedBucketInstructionCount: number;
  plannedInstructionCount: number;
  backfillCompleteAfterPlan: boolean;
  shouldRefreshFeedTwap: boolean;
  twapRefreshInstructionBuilt: boolean;
  twapRefreshBlockedReason: "MissingExpectedTwapRevision" | null;
}

export interface BucketKeeperDaemonRun {
  cadencePlan: BucketKeeperCadencePlan;
  bucketBatches: BucketKeeperInstructionBatch[];
  refreshFeedTwapInstruction: TransactionInstruction | null;
  instructions: TransactionInstruction[];
  telemetry: BucketKeeperDaemonTelemetry;
}

export type BucketKeeperHealthSeverity = "ok" | "warn" | "critical";

export type BucketKeeperHealthAlertSeverity = "warn" | "critical";

export type BucketKeeperHealthAlertCode =
  | "KeeperWakeOverdue"
  | "BackfillLag"
  | "BackfillBatchSaturated"
  | "MissingExpectedTwapRevision"
  | "NoKeeperInstructions";

export interface BucketKeeperHealthAlert {
  code: BucketKeeperHealthAlertCode;
  severity: BucketKeeperHealthAlertSeverity;
  message: string;
  slotLag?: bigint;
  missingFeedBucketCount?: number;
  plannedFeedBucketCount?: number;
  remainingFeedBucketCount?: number;
}

export interface EvaluateBucketKeeperHealthArgs {
  run: BucketKeeperDaemonRun;
  observedSlot: bigint;
  maxWakeDelaySlots?: number | bigint;
  warnBackfillLagBuckets?: number;
  criticalBackfillLagBuckets?: number;
  requireInstructionsWhenDue?: boolean;
}

export interface BucketKeeperHealthReport {
  severity: BucketKeeperHealthSeverity;
  observedSlot: bigint;
  nextWakeSlot: bigint;
  slotLag: bigint;
  missingFeedBucketCount: number;
  plannedFeedBucketCount: number;
  remainingFeedBucketCount: number;
  plannedInstructionCount: number;
  alerts: BucketKeeperHealthAlert[];
}

export type BucketKeeperExecutionMode = "plan" | "simulate" | "send";

export type BucketKeeperExecutionBlockReason =
  | "CriticalKeeperHealth"
  | "SendNotApproved";

export type BucketKeeperExecutionStepKind =
  | "bucket-batch"
  | "feed-twap-refresh";

export interface BucketKeeperExecutionStep {
  label: string;
  kind: BucketKeeperExecutionStepKind;
  bucketStartSlot: bigint | null;
  instructions: TransactionInstruction[];
  instructionCount: number;
  instructionDataBytes: number;
  accountMetaCount: number;
  writableAccountCount: number;
  signerCount: number;
  requiresSimulationBeforeSend: boolean;
}

export interface BuildBucketKeeperExecutionPlanArgs {
  run: BucketKeeperDaemonRun;
  mode?: BucketKeeperExecutionMode;
  sendApproved?: boolean;
  health?: BucketKeeperHealthReport | null;
  blockOnCriticalHealth?: boolean;
}

export interface BucketKeeperExecutionPlan {
  mode: BucketKeeperExecutionMode;
  sendApproved: boolean;
  canExecute: boolean;
  canSend: boolean;
  blockedReason: BucketKeeperExecutionBlockReason | null;
  stepCount: number;
  instructionCount: number;
  instructionDataBytes: number;
  accountMetaCount: number;
  writableAccountCount: number;
  signerCount: number;
  requiresSimulationBeforeSend: boolean;
  steps: BucketKeeperExecutionStep[];
}

export interface SummarizeFeedTwapFromBucketsArgs {
  feedId: Uint8Array;
  twapVersion: number;
  bucketSpanSlots: number;
  expectedEndBucketStartSlot: bigint;
  clockSlot: bigint;
  maxObservationAgeSlots: number;
  minSourceCount: number;
  shortWindowBucketCount: number;
  mediumWindowBucketCount: number;
  longWindowBucketCount: number;
  selectedPlanHash: Uint8Array;
  correlationMaskHash: Uint8Array;
  maxDispersionBps: number;
  feedBuckets: readonly FeedObservationBucketHeader[];
}

export interface FeedBucketTwapWindowSummary {
  bucketCount: number;
  bucketStartSlot: bigint;
  bucketEndStartSlot: bigint;
  twapPriceX64: bigint;
  endSlot: bigint;
  depthMin: bigint;
  liquidityMin: bigint;
  confidenceMaxBps: number;
  maxDispersionBps: number;
  sourceSetRevisionMin: bigint;
}

export interface FeedBucketDerivedTwapSummary {
  feedId: Uint8Array;
  twapVersion: number;
  freshnessProfile: number;
  short: FeedBucketTwapWindowSummary;
  medium: FeedBucketTwapWindowSummary;
  long: FeedBucketTwapWindowSummary;
  coverageRatioBps: number;
  sourceActivitySlotMin: bigint;
  sourceMask: bigint;
  sourceCount: number;
  minBucketSourceCount: number;
  unknownActivitySourceMask: bigint;
  minDepthTo50BpsWindow: bigint;
  manipulationCostFloorWindow: bigint;
  selectedPlanHash: Uint8Array;
  correlationMaskHash: Uint8Array;
  sourceSetRevision: bigint;
  maxConfidenceBps: number;
  maxDispersionBps: number;
}

export type FeedBucketDerivedPolicyFailureCode =
  | "CoverageTooLow"
  | "SourceCountTooLow"
  | "ConfidenceTooWide"
  | "DispersionTooWide"
  | "DepthTooLow"
  | "ManipulationCostTooLow";

export interface FeedBucketDerivedPolicyFailure {
  code: FeedBucketDerivedPolicyFailureCode;
  actual: bigint | number;
  required: bigint | number;
}

export interface EvaluateFeedBucketDerivedPolicyArgs {
  summary: FeedBucketDerivedTwapSummary;
  minCoverageRatioBps?: number;
  minSourceCount?: number;
  maxConfidenceBps?: number;
  maxDispersionBps?: number;
  minDepthTo50BpsWindow?: bigint;
  minManipulationCostFloorWindow?: bigint;
}

export interface FeedBucketDerivedPolicyEvaluation {
  eligible: boolean;
  failures: FeedBucketDerivedPolicyFailure[];
}

export interface FeedBucketTierAAnchorEvidence {
  anchorProvider: number;
  anchorStatus: number;
  anchorPolicyHash: Uint8Array;
  expectedAnchorPolicyHash: Uint8Array;
  nativeExceptionHash?: Uint8Array;
  expectedNativeExceptionHash?: Uint8Array;
  allowNativeOnlyException?: boolean;
  anchorConfidenceBps?: number;
  maxAnchorConfidenceBps?: number;
  anchorDivergenceBps?: number;
  maxAnchorDivergenceBps?: number;
}

export type FeedBucketRouteableDepthEvidenceArgs = Omit<
  EvaluateRouteableDepthEvidenceArgs,
  "acceptedNotional" | "manipulationSafetyFactor" | "minLiquidityAgeSlots"
>;

export type FeedBucketOracleParityReportArgs = Omit<
  EvaluateTierAOracleParityReportArgs,
  | "expectedFeedId"
  | "expectedAnchorPolicyHash"
  | "expectedNativeExceptionHash"
  | "allowNativeOnlyException"
  | "minSourceCount"
  | "minVenueGroupCount"
  | "minCorrelationGroupCount"
>;

export interface EvaluateFeedBucketTierAEvidenceArgs {
  summary: FeedBucketDerivedTwapSummary;
  sourceWeightsBps: readonly number[];
  venueGroupCount: number;
  correlationGroupWeightsBps: readonly number[];
  acceptedNotional: bigint;
  manipulationSafetyFactor?: number;
  minSourceCount?: number;
  minVenueGroupCount?: number;
  minCorrelationGroupCount?: number;
  maxSingleSourceWeightBps?: number;
  maxCorrelationGroupWeightBps?: number;
  maxTwapDivergenceBps?: number;
  minLiquidityAgeSlots?: number | bigint;
  liquidityAgeSlotsMin?: number | bigint | null;
  parityReportHash?: Uint8Array | null;
  expectedParityReportHash?: Uint8Array | null;
  parityReport?: FeedBucketOracleParityReportArgs | null;
  routeableDepth?: FeedBucketRouteableDepthEvidenceArgs | null;
  requireRouteableDepthEvidence?: boolean;
  anchor: FeedBucketTierAAnchorEvidence;
}

export type FeedBucketTierAEvidenceFailureCode =
  | "SourceCountTooLow"
  | "VenueGroupCountTooLow"
  | "CorrelationGroupCountTooLow"
  | "SourceWeightTooHigh"
  | "CorrelationGroupWeightTooHigh"
  | "TwapDivergenceTooWide"
  | "ManipulationCostTooLow"
  | "LiquidityAgeMissing"
  | "LiquidityAgeTooYoung"
  | "ParityReportMissing"
  | "ParityReportMismatch"
  | "ParityReportFailed"
  | "RouteableDepthMissing"
  | "RouteableDepthFailed"
  | "AnchorProviderInvalid"
  | "AnchorNotOk"
  | "AnchorPolicyMismatch"
  | "AnchorConfidenceTooWide"
  | "AnchorDivergenceTooWide"
  | "NativeExceptionNotAllowed"
  | "NativeExceptionMismatch";

export interface FeedBucketTierAEvidenceFailure {
  code: FeedBucketTierAEvidenceFailureCode;
  actual?: bigint | number | string;
  required?: bigint | number | string;
}

export interface FeedBucketTierAEvidenceEvaluation {
  eligible: boolean;
  failures: FeedBucketTierAEvidenceFailure[];
  shortLongDivergenceBps: number;
  mediumLongDivergenceBps: number;
  requiredManipulationCostFloor: bigint;
  routeableDepth: RouteableDepthEvidenceEvaluation | null;
  parityReport: TierAOracleParityReportEvaluation | null;
}

function assertFeedId(feedId: Uint8Array): void {
  assertBytes32(feedId, "Expected32Bytes");
}

function assertBytes32(value: Uint8Array, label: string): void {
  if (value.length !== 32) throw new Error(label);
}

function assertU16(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 0xffff) {
    throw new Error(label);
  }
}

function assertBucketSpanSlots(bucketSpanSlots: number): void {
  if (!Number.isInteger(bucketSpanSlots) || bucketSpanSlots <= 0 || bucketSpanSlots > 0xffff) {
    throw new Error("InvalidBucketSpanSlots");
  }
}

function assertBucketSlot(slot: bigint): void {
  if (slot < 0n || slot > U64_MAX) {
    throw new Error("InvalidBucketSlot");
  }
}

function assertU128(value: bigint): void {
  if (value < 0n || value > U128_MAX) {
    throw new Error("ArithmeticOverflow");
  }
}

function checkedAddU128(left: bigint, right: bigint): bigint {
  assertU128(left);
  assertU128(right);
  const result = left + right;
  if (result > U128_MAX) throw new Error("ArithmeticOverflow");
  return result;
}

function assertBps(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 10_000) {
    throw new Error(label);
  }
}

function assertBucketCount(bucketCount: number): void {
  if (
    !Number.isInteger(bucketCount) ||
    bucketCount <= 0 ||
    bucketCount > MAX_FEED_TWAP_BUCKET_WINDOW_BUCKETS
  ) {
    throw new Error("InvalidBucketWindow");
  }
}

function assertMaxFeedBucketsPerRun(maxFeedBucketsPerRun: number): void {
  if (
    !Number.isInteger(maxFeedBucketsPerRun) ||
    maxFeedBucketsPerRun <= 0 ||
    maxFeedBucketsPerRun > MAX_FEED_TWAP_BUCKET_WINDOW_BUCKETS
  ) {
    throw new Error("InvalidBucketKeeperCadence");
  }
}

function assertBucketKeeperHealthThreshold(value: number, label: string): void {
  if (
    !Number.isInteger(value) ||
    value < 0 ||
    value > MAX_FEED_TWAP_BUCKET_WINDOW_BUCKETS
  ) {
    throw new Error(label);
  }
}

function bucketSlotDeltaToBigint(
  value: number | bigint | undefined,
  defaultValue: bigint,
): bigint {
  if (value == null) return defaultValue;
  if (typeof value === "bigint") {
    if (value < 0n || value > U64_MAX) {
      throw new Error("InvalidBucketKeeperHealthThreshold");
    }
    return value;
  }
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error("InvalidBucketKeeperHealthThreshold");
  }
  return BigInt(value);
}

function assertAlignedBucketStartSlot(
  bucketStartSlot: bigint,
  bucketSpanSlots: number,
): void {
  assertBucketSlot(bucketStartSlot);
  const span = BigInt(bucketSpanSlots);
  if (bucketStartSlot % span !== 0n) {
    throw new Error("InvalidBucketWindow");
  }
}

function assertSourceIndices(sourceIndices: readonly number[]): void {
  if (sourceIndices.length === 0) throw new Error("InvalidSourceIndices");
  if (sourceIndices.length > MAX_TWAP_AGGREGATION_SOURCES) {
    throw new Error("TooManySourceIndices");
  }
  let previous = -1;
  for (const sourceIndex of sourceIndices) {
    if (
      !Number.isInteger(sourceIndex) ||
      sourceIndex < 0 ||
      sourceIndex > MAX_SOURCE_INDEX
    ) {
      throw new Error("InvalidSourceIndex");
    }
    if (sourceIndex <= previous) {
      throw new Error("InvalidSourceIndexOrder");
    }
    previous = sourceIndex;
  }
}

function assertMinSourceCount(minSourceCount: number): void {
  if (
    !Number.isInteger(minSourceCount) ||
    minSourceCount <= 0 ||
    minSourceCount > MAX_TWAP_AGGREGATION_SOURCES
  ) {
    throw new Error("InvalidMinSourceCount");
  }
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

function isZeroBytes(value: Uint8Array): boolean {
  for (const byte of value) {
    if (byte !== 0) return false;
  }
  return true;
}

function bitCountU64(value: bigint): number {
  if (value < 0n || value > U64_MAX) {
    throw new Error("InvalidFeedBucket");
  }
  let remaining = value;
  let count = 0;
  while (remaining !== 0n) {
    count += Number(remaining & 1n);
    remaining >>= 1n;
  }
  return count;
}

function assertBpsList(values: readonly number[], label: string): void {
  if (values.length === 0) throw new Error(label);
  for (const value of values) {
    assertBps(value, label);
  }
}

function sumBps(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0);
}

function bpsDelta(value: bigint, reference: bigint): number {
  if (value === 0n || reference === 0n) throw new Error("InvalidFeedBucket");
  const diff = value > reference ? value - reference : reference - value;
  const bps = (diff * 10_000n + reference - 1n) / reference;
  if (bps > BigInt(Number.MAX_SAFE_INTEGER)) return Number.MAX_SAFE_INTEGER;
  return Number(bps);
}

function assertBucketKeeperExecutionMode(
  mode: BucketKeeperExecutionMode,
): void {
  if (mode !== "plan" && mode !== "simulate" && mode !== "send") {
    throw new Error("InvalidBucketKeeperExecutionMode");
  }
}

function instructionDataBytes(
  instructions: readonly TransactionInstruction[],
): number {
  return instructions.reduce(
    (sum, instruction) => sum + instruction.data.length,
    0,
  );
}

function accountMetaCount(
  instructions: readonly TransactionInstruction[],
): number {
  return instructions.reduce(
    (sum, instruction) => sum + instruction.keys.length,
    0,
  );
}

function writableAccountCount(
  instructions: readonly TransactionInstruction[],
): number {
  return instructions.reduce(
    (sum, instruction) =>
      sum + instruction.keys.filter((key) => key.isWritable).length,
    0,
  );
}

function signerCount(
  instructions: readonly TransactionInstruction[],
): number {
  const signers = new Set<string>();
  for (const instruction of instructions) {
    for (const key of instruction.keys) {
      if (key.isSigner) signers.add(key.pubkey.toBase58());
    }
  }
  return signers.size;
}

function buildBucketKeeperExecutionStep(args: {
  label: string;
  kind: BucketKeeperExecutionStepKind;
  bucketStartSlot: bigint | null;
  instructions: TransactionInstruction[];
}): BucketKeeperExecutionStep {
  return {
    label: args.label,
    kind: args.kind,
    bucketStartSlot: args.bucketStartSlot,
    instructions: args.instructions,
    instructionCount: args.instructions.length,
    instructionDataBytes: instructionDataBytes(args.instructions),
    accountMetaCount: accountMetaCount(args.instructions),
    writableAccountCount: writableAccountCount(args.instructions),
    signerCount: signerCount(args.instructions),
    requiresSimulationBeforeSend: true,
  };
}

function assertSourceRings(
  sourceRings: readonly BucketKeeperSourceRing[],
): Map<number, PublicKey> {
  if (sourceRings.length === 0) throw new Error("InvalidBucketKeeperSourceRing");
  const ringByIndex = new Map<number, PublicKey>();
  for (const entry of sourceRings) {
    if (
      !Number.isInteger(entry.sourceIndex) ||
      entry.sourceIndex < 0 ||
      entry.sourceIndex > MAX_SOURCE_INDEX ||
      ringByIndex.has(entry.sourceIndex)
    ) {
      throw new Error("InvalidBucketKeeperSourceRing");
    }
    ringByIndex.set(entry.sourceIndex, entry.sourceRing);
  }
  return ringByIndex;
}

function sourceBucketPreviousUpdateCount(
  args: BuildBucketKeeperDaemonRunArgs,
  bucketStartSlot: bigint,
  sourceIndex: number,
): number {
  const found = args.sourceBucketPreviousUpdateCounts?.find(
    (entry) =>
      entry.bucketStartSlot === bucketStartSlot &&
      entry.sourceIndex === sourceIndex,
  );
  const expectedPrevUpdateCount = found?.expectedPrevUpdateCount ?? 0;
  assertU16(expectedPrevUpdateCount, "InvalidSourceBucketUpdateCount");
  return expectedPrevUpdateCount;
}

function feedBucketPreviousRevision(
  args: BuildBucketKeeperDaemonRunArgs,
  bucketStartSlot: bigint,
): bigint {
  const found = args.feedBucketPreviousRevisions?.find(
    (entry) => entry.bucketStartSlot === bucketStartSlot,
  );
  const expectedPrevRevision = found?.expectedPrevRevision ?? 0n;
  assertBucketSlot(expectedPrevRevision);
  return expectedPrevRevision;
}

function freshnessProfileForMaxAge(maxObservationAgeSlots: number): number {
  if (maxObservationAgeSlots <= 1) return FreshnessProfile.Hot1;
  if (maxObservationAgeSlots <= 2) return FreshnessProfile.Fast2;
  return FreshnessProfile.Safe5;
}

function assertFeedBucketWindowCounts(
  shortWindowBucketCount: number,
  mediumWindowBucketCount: number,
  longWindowBucketCount: number,
): void {
  if (
    !Number.isInteger(shortWindowBucketCount) ||
    shortWindowBucketCount <= 0 ||
    !Number.isInteger(mediumWindowBucketCount) ||
    mediumWindowBucketCount < shortWindowBucketCount ||
    !Number.isInteger(longWindowBucketCount) ||
    longWindowBucketCount < mediumWindowBucketCount
  ) {
    throw new Error("InvalidBucketWindow");
  }
  assertBucketCount(longWindowBucketCount);
}

function collectFeedBucketTwapWindowSummary(
  feedBuckets: readonly FeedObservationBucketHeader[],
  startIndex: number,
  endIndex: number,
): FeedBucketTwapWindowSummary {
  if (startIndex >= endIndex || endIndex > feedBuckets.length) {
    throw new Error("InvalidFeedBucket");
  }
  let sumPriceX64 = 0n;
  let sumWeight = 0n;
  let endSlot = 0n;
  let depthMin: bigint | null = null;
  let liquidityMin: bigint | null = null;
  let confidenceMaxBps = 0;
  let maxDispersionBps = 0;
  let sourceSetRevisionMin: bigint | null = null;
  for (const bucket of feedBuckets.slice(startIndex, endIndex)) {
    sumPriceX64 = checkedAddU128(sumPriceX64, bucket.sumPriceX64);
    sumWeight = checkedAddU128(sumWeight, bucket.sumWeight);
    if (bucket.newestObservationSlot > endSlot) {
      endSlot = bucket.newestObservationSlot;
    }
    if (depthMin == null || bucket.depthTo50BpsMin < depthMin) {
      depthMin = bucket.depthTo50BpsMin;
    }
    if (liquidityMin == null || bucket.liquidityMin < liquidityMin) {
      liquidityMin = bucket.liquidityMin;
    }
    if (bucket.confidenceMaxBps > confidenceMaxBps) {
      confidenceMaxBps = bucket.confidenceMaxBps;
    }
    if (bucket.maxDispersionBps > maxDispersionBps) {
      maxDispersionBps = bucket.maxDispersionBps;
    }
    if (
      sourceSetRevisionMin == null ||
      bucket.sourceSetRevision < sourceSetRevisionMin
    ) {
      sourceSetRevisionMin = bucket.sourceSetRevision;
    }
  }
  if (
    sumWeight === 0n ||
    endSlot === 0n ||
    depthMin == null ||
    liquidityMin == null ||
    sourceSetRevisionMin == null
  ) {
    throw new Error("InvalidFeedBucket");
  }
  const twapPriceX64 = sumWeight === 0n ? 0n : sumPriceX64 / sumWeight;
  if (twapPriceX64 === 0n) throw new Error("InvalidFeedBucket");
  return {
    bucketCount: endIndex - startIndex,
    bucketStartSlot: feedBuckets[startIndex].bucketStartSlot,
    bucketEndStartSlot: feedBuckets[endIndex - 1].bucketStartSlot,
    twapPriceX64,
    endSlot,
    depthMin,
    liquidityMin,
    confidenceMaxBps,
    maxDispersionBps,
    sourceSetRevisionMin,
  };
}

export function bucketStartForSlot(args: BucketStartForSlotArgs): bigint {
  assertBucketSpanSlots(args.bucketSpanSlots);
  assertBucketSlot(args.slot);
  const span = BigInt(args.bucketSpanSlots);
  return (args.slot / span) * span;
}

export function feedBucketWindowStartSlots(
  args: FeedBucketWindowStartSlotsArgs,
): bigint[] {
  assertBucketSpanSlots(args.bucketSpanSlots);
  assertBucketSlot(args.endBucketStartSlot);
  assertBucketCount(args.bucketCount);
  const span = BigInt(args.bucketSpanSlots);
  if (args.endBucketStartSlot % span !== 0n) {
    throw new Error("InvalidBucketWindow");
  }
  const firstStart =
    args.endBucketStartSlot - BigInt(args.bucketCount - 1) * span;
  if (firstStart < 0n) {
    throw new Error("InvalidBucketWindow");
  }
  const starts: bigint[] = [];
  for (let index = 0; index < args.bucketCount; index += 1) {
    starts.push(firstStart + BigInt(index) * span);
  }
  return starts;
}

export function sourceBucketPdasForStart(
  args: SourceBucketPdasForStartArgs,
): PlannedSourceBucketRefresh[] {
  assertFeedId(args.feedId);
  assertSourceIndices(args.sourceIndices);
  assertU16(args.ringVersion, "InvalidRingVersion");
  assertBucketSpanSlots(args.bucketSpanSlots);
  assertBucketSlot(args.bucketStartSlot);
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  return args.sourceIndices.map((sourceIndex) => ({
    sourceIndex,
    sourceBucket: findSourceBucketPda(
      args.feedId,
      sourceIndex,
      args.ringVersion,
      args.bucketSpanSlots,
      args.bucketStartSlot,
      programId,
    )[0],
  }));
}

export function feedBucketPdasForWindow(
  args: FeedBucketPdasForWindowArgs,
): PublicKey[] {
  assertFeedId(args.feedId);
  assertU16(args.twapVersion, "InvalidTwapVersion");
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  return feedBucketWindowStartSlots(args).map(
    (bucketStartSlot) =>
      findFeedBucketPda(
        args.feedId,
        args.twapVersion,
        args.bucketSpanSlots,
        bucketStartSlot,
        programId,
      )[0],
  );
}

export function planBucketKeeperWindow(
  args: BucketKeeperWindowPlanArgs,
): BucketKeeperWindowPlan {
  assertFeedId(args.feedId);
  assertSourceIndices(args.sourceIndices);
  assertU16(args.ringVersion, "InvalidRingVersion");
  assertU16(args.twapVersion, "InvalidTwapVersion");
  const currentBucketStartSlot = bucketStartForSlot({
    slot: args.currentSlot,
    bucketSpanSlots: args.bucketSpanSlots,
  });
  const retainedFeedBucketStartSlots = feedBucketWindowStartSlots({
    endBucketStartSlot: currentBucketStartSlot,
    bucketSpanSlots: args.bucketSpanSlots,
    bucketCount: args.longWindowBucketCount,
  });
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  const staleBeforeBucketStartSlot =
    retainedFeedBucketStartSlots[0] === 0n
      ? null
      : retainedFeedBucketStartSlots[0];
  return {
    currentBucketStartSlot,
    retainedFeedBucketStartSlots,
    staleBeforeBucketStartSlot,
      sourceBucketsToRefresh: sourceBucketPdasForStart({
        feedId: args.feedId,
        sourceIndices: args.sourceIndices,
        ringVersion: args.ringVersion,
        bucketSpanSlots: args.bucketSpanSlots,
        bucketStartSlot: currentBucketStartSlot,
        programId,
      }),
      feedBucketToRefresh: findFeedBucketPda(
        args.feedId,
        args.twapVersion,
        args.bucketSpanSlots,
        currentBucketStartSlot,
        programId,
    )[0],
    refreshFeedTwapFeedBuckets: feedBucketPdasForWindow({
      feedId: args.feedId,
      twapVersion: args.twapVersion,
      endBucketStartSlot: currentBucketStartSlot,
      bucketSpanSlots: args.bucketSpanSlots,
      bucketCount: args.longWindowBucketCount,
      programId,
    }),
  };
}

export function planBucketKeeperCadence(
  args: BucketKeeperCadencePlanArgs,
): BucketKeeperCadencePlan {
  const windowPlan = planBucketKeeperWindow(args);
  const maxFeedBucketsPerRun = args.maxFeedBucketsPerRun ?? 1;
  assertMaxFeedBucketsPerRun(maxFeedBucketsPerRun);
  const span = BigInt(args.bucketSpanSlots);
  const nextBucketStartSlot = windowPlan.currentBucketStartSlot + span;
  assertBucketSlot(nextBucketStartSlot);
  if (args.lastContiguousFeedBucketStartSlot != null) {
    assertAlignedBucketStartSlot(
      args.lastContiguousFeedBucketStartSlot,
      args.bucketSpanSlots,
    );
    if (args.lastContiguousFeedBucketStartSlot > windowPlan.currentBucketStartSlot) {
      throw new Error("InvalidBucketKeeperCursor");
    }
  }
  if (args.lastTwapEndBucketStartSlot != null) {
    assertAlignedBucketStartSlot(
      args.lastTwapEndBucketStartSlot,
      args.bucketSpanSlots,
    );
    if (args.lastTwapEndBucketStartSlot > windowPlan.currentBucketStartSlot) {
      throw new Error("InvalidBucketKeeperCursor");
    }
  }
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  const missingFeedBucketStartSlots =
    args.lastContiguousFeedBucketStartSlot == null
      ? [...windowPlan.retainedFeedBucketStartSlots]
      : windowPlan.retainedFeedBucketStartSlots.filter(
          (bucketStartSlot) =>
            bucketStartSlot > args.lastContiguousFeedBucketStartSlot!,
        );
  const plannedFeedBucketStartSlots = missingFeedBucketStartSlots.slice(
    0,
    maxFeedBucketsPerRun,
  );
  const feedBucketsToRefresh = plannedFeedBucketStartSlots.map(
    (bucketStartSlot): PlannedFeedBucketRefresh => ({
      bucketStartSlot,
      sourceBucketsToRefresh: sourceBucketPdasForStart({
        feedId: args.feedId,
        sourceIndices: args.sourceIndices,
        ringVersion: args.ringVersion,
        bucketSpanSlots: args.bucketSpanSlots,
        bucketStartSlot,
        programId,
      }),
      feedBucketToRefresh: findFeedBucketPda(
        args.feedId,
        args.twapVersion,
        args.bucketSpanSlots,
        bucketStartSlot,
        programId,
      )[0],
    }),
  );
  const backfillCompleteAfterPlan =
    plannedFeedBucketStartSlots.length === missingFeedBucketStartSlots.length;
  const shouldRefreshFeedTwap =
    backfillCompleteAfterPlan &&
    args.lastTwapEndBucketStartSlot !== windowPlan.currentBucketStartSlot;
  return {
    ...windowPlan,
    nextBucketStartSlot,
    nextWakeSlot: backfillCompleteAfterPlan
      ? nextBucketStartSlot
      : args.currentSlot,
    missingFeedBucketStartSlots,
    plannedFeedBucketStartSlots,
    feedBucketsToRefresh,
    backfillCompleteAfterPlan,
    shouldRefreshFeedTwap,
  };
}

export function createRefreshFeedTwapFromBucketWindowInstruction(
  args: CreateRefreshFeedTwapFromBucketWindowInstructionArgs,
): TransactionInstruction {
  return createRefreshFeedTwapFromBucketsInstruction({
    feedTwap: args.feedTwap,
    sourcingPlan: args.sourcingPlan,
    feedBuckets: feedBucketPdasForWindow({
      feedId: args.refresh.feedId,
      twapVersion: args.refresh.twapVersion,
      endBucketStartSlot: args.refresh.expectedEndBucketStartSlot,
      bucketSpanSlots: args.refresh.bucketSpanSlots,
      bucketCount: args.refresh.longWindowBucketCount,
      programId: args.programId,
    }),
    refresh: args.refresh,
    programId: args.programId,
  });
}

export function buildBucketKeeperDaemonRun(
  args: BuildBucketKeeperDaemonRunArgs,
): BucketKeeperDaemonRun {
  assertFeedId(args.feedId);
  assertSourceIndices(args.sourceIndices);
  assertMinSourceCount(args.minSourceCount);
  if (args.minSourceCount > args.sourceIndices.length) {
    throw new Error("InvalidMinSourceCount");
  }
  const sourceRingByIndex = assertSourceRings(args.sourceRings);
  const cadencePlan = planBucketKeeperCadence(args);
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  const bucketBatches = cadencePlan.feedBucketsToRefresh.map((feedBucket) => {
    const sourceBucketInstructions = feedBucket.sourceBucketsToRefresh.map(
      (sourceBucket) => {
        const sourceRing = sourceRingByIndex.get(sourceBucket.sourceIndex);
        if (sourceRing == null) throw new Error("MissingSourceRingForBucketKeeper");
        const refresh: RefreshSourceBucketFromRingArgs = {
          feedId: args.feedId,
          sourceIndex: sourceBucket.sourceIndex,
          ringVersion: args.ringVersion,
          bucketSpanSlots: args.bucketSpanSlots,
          expectedBucketStartSlot: feedBucket.bucketStartSlot,
          expectedPrevUpdateCount: sourceBucketPreviousUpdateCount(
            args,
            feedBucket.bucketStartSlot,
            sourceBucket.sourceIndex,
          ),
        };
        return createRefreshSourceBucketFromRingInstruction({
          payer: args.payer,
          sourceBucket: sourceBucket.sourceBucket,
          sourceRing,
          refresh,
          programId,
        });
      },
    );
    const expectedPrevRevision = feedBucketPreviousRevision(
      args,
      feedBucket.bucketStartSlot,
    );
    const refreshFeedBucket: RefreshFeedBucketFromSourceBucketsArgs = {
      feedId: args.feedId,
      twapVersion: args.twapVersion,
      bucketSpanSlots: args.bucketSpanSlots,
      expectedBucketStartSlot: feedBucket.bucketStartSlot,
      minSourceCount: args.minSourceCount,
      expectedPrevRevision,
      expectedNewRevision: expectedPrevRevision + 1n,
    };
    const feedBucketInstruction =
      createRefreshFeedBucketFromSourceBucketsInstruction({
        payer: args.payer,
        feedBucket: feedBucket.feedBucketToRefresh,
        sourcingPlan: args.sourcingPlan,
        sourceBuckets: feedBucket.sourceBucketsToRefresh.map(
          (sourceBucket) => sourceBucket.sourceBucket,
        ),
        refresh: refreshFeedBucket,
        programId,
      });
    return {
      bucketStartSlot: feedBucket.bucketStartSlot,
      sourceBucketInstructions,
      feedBucketInstruction,
      instructions: [...sourceBucketInstructions, feedBucketInstruction],
    };
  });
  const canBuildTwapRefresh =
    cadencePlan.shouldRefreshFeedTwap && args.expectedTwapRevision != null;
  const refreshFeedTwapInstruction = canBuildTwapRefresh
    ? createRefreshFeedTwapFromBucketWindowInstruction({
        feedTwap: args.feedTwap,
        sourcingPlan: args.sourcingPlan,
        refresh: {
          feedId: args.feedId,
          twapVersion: args.twapVersion,
          maxObservationAgeSlots: args.maxObservationAgeSlots,
          minSourceCount: args.minSourceCount,
          shortWindowBucketCount: args.shortWindowBucketCount,
          mediumWindowBucketCount: args.mediumWindowBucketCount,
          longWindowBucketCount: args.longWindowBucketCount,
          bucketSpanSlots: args.bucketSpanSlots,
          expectedEndBucketStartSlot: cadencePlan.currentBucketStartSlot,
          expectedPrevRevision: args.expectedTwapRevision!,
          expectedNewRevision: args.expectedTwapRevision! + 1n,
        },
        programId,
      })
    : null;
  const instructions = bucketBatches.flatMap((batch) => batch.instructions);
  if (refreshFeedTwapInstruction != null) instructions.push(refreshFeedTwapInstruction);
  const sourceBucketInstructionCount = bucketBatches.reduce(
    (count, batch) => count + batch.sourceBucketInstructions.length,
    0,
  );
  const feedBucketInstructionCount = bucketBatches.length;
  return {
    cadencePlan,
    bucketBatches,
    refreshFeedTwapInstruction,
    instructions,
    telemetry: {
      currentBucketStartSlot: cadencePlan.currentBucketStartSlot,
      nextBucketStartSlot: cadencePlan.nextBucketStartSlot,
      nextWakeSlot: cadencePlan.nextWakeSlot,
      staleBeforeBucketStartSlot: cadencePlan.staleBeforeBucketStartSlot,
      missingFeedBucketCount: cadencePlan.missingFeedBucketStartSlots.length,
      plannedFeedBucketCount: cadencePlan.plannedFeedBucketStartSlots.length,
      sourceBucketInstructionCount,
      feedBucketInstructionCount,
      plannedInstructionCount: instructions.length,
      backfillCompleteAfterPlan: cadencePlan.backfillCompleteAfterPlan,
      shouldRefreshFeedTwap: cadencePlan.shouldRefreshFeedTwap,
      twapRefreshInstructionBuilt: refreshFeedTwapInstruction != null,
      twapRefreshBlockedReason:
        cadencePlan.shouldRefreshFeedTwap && refreshFeedTwapInstruction == null
          ? "MissingExpectedTwapRevision"
          : null,
    },
  };
}

export function evaluateBucketKeeperHealth(
  args: EvaluateBucketKeeperHealthArgs,
): BucketKeeperHealthReport {
  assertBucketSlot(args.observedSlot);
  assertBucketSlot(args.run.telemetry.nextWakeSlot);
  const maxWakeDelaySlots = bucketSlotDeltaToBigint(
    args.maxWakeDelaySlots,
    0n,
  );
  const warnBackfillLagBuckets = args.warnBackfillLagBuckets ?? 1;
  const criticalBackfillLagBuckets =
    args.criticalBackfillLagBuckets ?? MAX_FEED_TWAP_BUCKET_WINDOW_BUCKETS;
  assertBucketKeeperHealthThreshold(
    warnBackfillLagBuckets,
    "InvalidBucketKeeperHealthThreshold",
  );
  assertBucketKeeperHealthThreshold(
    criticalBackfillLagBuckets,
    "InvalidBucketKeeperHealthThreshold",
  );
  if (
    warnBackfillLagBuckets > 0 &&
    criticalBackfillLagBuckets > 0 &&
    criticalBackfillLagBuckets < warnBackfillLagBuckets
  ) {
    throw new Error("InvalidBucketKeeperHealthThreshold");
  }

  const telemetry = args.run.telemetry;
  const slotLag =
    args.observedSlot > telemetry.nextWakeSlot
      ? args.observedSlot - telemetry.nextWakeSlot
      : 0n;
  const remainingFeedBucketCount = Math.max(
    0,
    telemetry.missingFeedBucketCount - telemetry.plannedFeedBucketCount,
  );
  const alerts: BucketKeeperHealthAlert[] = [];

  const pushAlert = (alert: BucketKeeperHealthAlert): void => {
    alerts.push(alert);
  };

  if (slotLag > maxWakeDelaySlots) {
    pushAlert({
      code: "KeeperWakeOverdue",
      severity: "critical",
      message: "Bucket keeper wake slot is overdue.",
      slotLag,
    });
  }

  if (
    criticalBackfillLagBuckets > 0 &&
    remainingFeedBucketCount >= criticalBackfillLagBuckets
  ) {
    pushAlert({
      code: "BackfillLag",
      severity: "critical",
      message: "Bucket keeper retained-window backfill is critically behind.",
      missingFeedBucketCount: telemetry.missingFeedBucketCount,
      plannedFeedBucketCount: telemetry.plannedFeedBucketCount,
      remainingFeedBucketCount,
    });
  } else if (
    warnBackfillLagBuckets > 0 &&
    remainingFeedBucketCount >= warnBackfillLagBuckets
  ) {
    pushAlert({
      code: "BackfillLag",
      severity: "warn",
      message: "Bucket keeper retained-window backfill remains incomplete.",
      missingFeedBucketCount: telemetry.missingFeedBucketCount,
      plannedFeedBucketCount: telemetry.plannedFeedBucketCount,
      remainingFeedBucketCount,
    });
  }

  if (
    telemetry.plannedFeedBucketCount > 0 &&
    !telemetry.backfillCompleteAfterPlan
  ) {
    pushAlert({
      code: "BackfillBatchSaturated",
      severity: "warn",
      message: "Bucket keeper batch limit was saturated before backfill completed.",
      missingFeedBucketCount: telemetry.missingFeedBucketCount,
      plannedFeedBucketCount: telemetry.plannedFeedBucketCount,
      remainingFeedBucketCount,
    });
  }

  if (telemetry.twapRefreshBlockedReason === "MissingExpectedTwapRevision") {
    pushAlert({
      code: "MissingExpectedTwapRevision",
      severity: "critical",
      message: "Bucket keeper cannot build the retained-bucket TWAP refresh without the expected TWAP revision.",
    });
  }

  if (
    args.requireInstructionsWhenDue !== false &&
    telemetry.plannedInstructionCount === 0 &&
    args.observedSlot >= telemetry.nextWakeSlot
  ) {
    pushAlert({
      code: "NoKeeperInstructions",
      severity: "warn",
      message: "Bucket keeper is due but the run contains no instructions.",
    });
  }

  const severity = alerts.some((alert) => alert.severity === "critical")
    ? "critical"
    : alerts.length > 0
      ? "warn"
      : "ok";

  return {
    severity,
    observedSlot: args.observedSlot,
    nextWakeSlot: telemetry.nextWakeSlot,
    slotLag,
    missingFeedBucketCount: telemetry.missingFeedBucketCount,
    plannedFeedBucketCount: telemetry.plannedFeedBucketCount,
    remainingFeedBucketCount,
    plannedInstructionCount: telemetry.plannedInstructionCount,
    alerts,
  };
}

export function buildBucketKeeperExecutionPlan(
  args: BuildBucketKeeperExecutionPlanArgs,
): BucketKeeperExecutionPlan {
  const mode = args.mode ?? "plan";
  assertBucketKeeperExecutionMode(mode);
  const sendApproved = args.sendApproved === true;
  const blockOnCriticalHealth = args.blockOnCriticalHealth !== false;
  const steps: BucketKeeperExecutionStep[] = args.run.bucketBatches.map(
    (batch) =>
      buildBucketKeeperExecutionStep({
        label: `bucket-batch/${batch.bucketStartSlot.toString()}`,
        kind: "bucket-batch",
        bucketStartSlot: batch.bucketStartSlot,
        instructions: batch.instructions,
      }),
  );
  if (args.run.refreshFeedTwapInstruction != null) {
    steps.push(
      buildBucketKeeperExecutionStep({
        label: `feed-twap-refresh/${args.run.cadencePlan.currentBucketStartSlot.toString()}`,
        kind: "feed-twap-refresh",
        bucketStartSlot: args.run.cadencePlan.currentBucketStartSlot,
        instructions: [args.run.refreshFeedTwapInstruction],
      }),
    );
  }

  let blockedReason: BucketKeeperExecutionBlockReason | null = null;
  if (
    mode !== "plan" &&
    blockOnCriticalHealth &&
    args.health?.severity === "critical"
  ) {
    blockedReason = "CriticalKeeperHealth";
  } else if (mode === "send" && !sendApproved) {
    blockedReason = "SendNotApproved";
  }

  return {
    mode,
    sendApproved,
    canExecute: blockedReason == null,
    canSend: mode === "send" && sendApproved && blockedReason == null,
    blockedReason,
    stepCount: steps.length,
    instructionCount: steps.reduce(
      (sum, step) => sum + step.instructionCount,
      0,
    ),
    instructionDataBytes: steps.reduce(
      (sum, step) => sum + step.instructionDataBytes,
      0,
    ),
    accountMetaCount: steps.reduce(
      (sum, step) => sum + step.accountMetaCount,
      0,
    ),
    writableAccountCount: steps.reduce(
      (sum, step) => sum + step.writableAccountCount,
      0,
    ),
    signerCount: Math.max(0, ...steps.map((step) => step.signerCount)),
    requiresSimulationBeforeSend: steps.length > 0,
    steps,
  };
}

export function summarizeFeedTwapFromBuckets(
  args: SummarizeFeedTwapFromBucketsArgs,
): FeedBucketDerivedTwapSummary {
  assertFeedId(args.feedId);
  assertU16(args.twapVersion, "InvalidTwapVersion");
  assertBucketSpanSlots(args.bucketSpanSlots);
  assertAlignedBucketStartSlot(
    args.expectedEndBucketStartSlot,
    args.bucketSpanSlots,
  );
  assertBucketSlot(args.clockSlot);
  assertU16(args.maxObservationAgeSlots, "InvalidRefreshFeedTwapFromBucketsArgs");
  if (args.maxObservationAgeSlots === 0) {
    throw new Error("InvalidRefreshFeedTwapFromBucketsArgs");
  }
  assertMinSourceCount(args.minSourceCount);
  assertFeedBucketWindowCounts(
    args.shortWindowBucketCount,
    args.mediumWindowBucketCount,
    args.longWindowBucketCount,
  );
  assertBytes32(args.selectedPlanHash, "Expected32Bytes");
  assertBytes32(args.correlationMaskHash, "Expected32Bytes");
  assertBps(args.maxDispersionBps, "InvalidFeedBucketPolicy");
  if (args.feedBuckets.length !== args.longWindowBucketCount) {
    throw new Error("InvalidBucketWindow");
  }

  const span = BigInt(args.bucketSpanSlots);
  let sourceMask = 0n;
  let coverageRatioBps = Number.MAX_SAFE_INTEGER;
  let latestEndSlot = 0n;
  let latestSourceActivitySlotMin = 0n;
  let minBucketSourceCount = Number.MAX_SAFE_INTEGER;
  for (let index = 0; index < args.feedBuckets.length; index += 1) {
    const bucket = args.feedBuckets[index];
    const remainingBuckets = args.longWindowBucketCount - index - 1;
    const expectedBucketStartSlot =
      args.expectedEndBucketStartSlot - BigInt(remainingBuckets) * span;
    if (
      bucket.status !== TwapStatus.Active ||
      !bytesEqual(bucket.feedId, args.feedId) ||
      bucket.twapVersion !== args.twapVersion ||
      bucket.bucketSpanSlots !== args.bucketSpanSlots ||
      bucket.bucketStartSlot !== expectedBucketStartSlot ||
      bucket.coverageRatioBps <= 0 ||
      bucket.coverageRatioBps > 10_000 ||
      bucket.sourceCount < args.minSourceCount ||
      bucket.sourceCount > MAX_TWAP_AGGREGATION_SOURCES ||
      bitCountU64(bucket.sourceMask) < bucket.sourceCount ||
      !bytesEqual(bucket.selectedPlanHash, args.selectedPlanHash) ||
      !bytesEqual(bucket.correlationMaskHash, args.correlationMaskHash)
    ) {
      throw new Error("InvalidFeedBucket");
    }
    if (
      bucket.newestObservationSlot > args.clockSlot ||
      bucket.sourceActivitySlotMin > args.clockSlot
    ) {
      throw new Error("StaleSourceActivity");
    }
    if (sourceMask === 0n) {
      sourceMask = bucket.sourceMask;
    } else if (bucket.sourceMask !== sourceMask) {
      throw new Error("InvalidFeedBucket");
    }
    coverageRatioBps = Math.min(coverageRatioBps, bucket.coverageRatioBps);
    minBucketSourceCount = Math.min(minBucketSourceCount, bucket.sourceCount);
    if (index + 1 === args.longWindowBucketCount) {
      latestEndSlot = bucket.newestObservationSlot;
      latestSourceActivitySlotMin = bucket.sourceActivitySlotMin;
      const newestAge = args.clockSlot - bucket.newestObservationSlot;
      const activityAge = args.clockSlot - bucket.sourceActivitySlotMin;
      if (
        newestAge > BigInt(args.maxObservationAgeSlots) ||
        activityAge > BigInt(args.maxObservationAgeSlots)
      ) {
        throw new Error("StaleSourceActivity");
      }
    }
  }
  if (
    sourceMask === 0n ||
    bitCountU64(sourceMask) < args.minSourceCount ||
    coverageRatioBps === Number.MAX_SAFE_INTEGER ||
    latestEndSlot === 0n ||
    latestSourceActivitySlotMin === 0n
  ) {
    throw new Error("InvalidFeedBucket");
  }

  const shortStart = args.feedBuckets.length - args.shortWindowBucketCount;
  const mediumStart = args.feedBuckets.length - args.mediumWindowBucketCount;
  const mediumEnd = mediumStart + args.shortWindowBucketCount;
  const longEnd = args.shortWindowBucketCount;
  if (longEnd > mediumStart || mediumEnd > shortStart) {
    throw new Error("InvalidFeedBucket");
  }
  const shortSummary = collectFeedBucketTwapWindowSummary(
    args.feedBuckets,
    shortStart,
    args.feedBuckets.length,
  );
  const mediumSummary = collectFeedBucketTwapWindowSummary(
    args.feedBuckets,
    mediumStart,
    mediumEnd,
  );
  const longSummary = collectFeedBucketTwapWindowSummary(
    args.feedBuckets,
    0,
    longEnd,
  );
  const fullSummary = collectFeedBucketTwapWindowSummary(
    args.feedBuckets,
    0,
    args.feedBuckets.length,
  );
  if (
    shortSummary.endSlot !== latestEndSlot ||
    shortSummary.endSlot <= mediumSummary.endSlot ||
    mediumSummary.endSlot <= longSummary.endSlot
  ) {
    throw new Error("InvalidFeedBucket");
  }
  if (fullSummary.maxDispersionBps > args.maxDispersionBps) {
    throw new Error("DispersionTooWide");
  }

  return {
    feedId: new Uint8Array(args.feedId),
    twapVersion: args.twapVersion,
    freshnessProfile: freshnessProfileForMaxAge(args.maxObservationAgeSlots),
    short: shortSummary,
    medium: mediumSummary,
    long: longSummary,
    coverageRatioBps,
    sourceActivitySlotMin: latestSourceActivitySlotMin,
    sourceMask,
    sourceCount: bitCountU64(sourceMask),
    minBucketSourceCount,
    unknownActivitySourceMask: 0n,
    minDepthTo50BpsWindow: fullSummary.depthMin,
    manipulationCostFloorWindow:
      fullSummary.depthMin < fullSummary.liquidityMin
        ? fullSummary.depthMin
        : fullSummary.liquidityMin,
    selectedPlanHash: new Uint8Array(args.selectedPlanHash),
    correlationMaskHash: new Uint8Array(args.correlationMaskHash),
    sourceSetRevision: fullSummary.sourceSetRevisionMin,
    maxConfidenceBps: fullSummary.confidenceMaxBps,
    maxDispersionBps: fullSummary.maxDispersionBps,
  };
}

export function evaluateFeedBucketDerivedPolicy(
  args: EvaluateFeedBucketDerivedPolicyArgs,
): FeedBucketDerivedPolicyEvaluation {
  const failures: FeedBucketDerivedPolicyFailure[] = [];
  const minCoverageRatioBps = args.minCoverageRatioBps ?? 10_000;
  assertBps(minCoverageRatioBps, "InvalidFeedBucketPolicy");
  if (args.summary.coverageRatioBps < minCoverageRatioBps) {
    failures.push({
      code: "CoverageTooLow",
      actual: args.summary.coverageRatioBps,
      required: minCoverageRatioBps,
    });
  }
  if (args.minSourceCount != null) {
    assertMinSourceCount(args.minSourceCount);
    if (args.summary.minBucketSourceCount < args.minSourceCount) {
      failures.push({
        code: "SourceCountTooLow",
        actual: args.summary.minBucketSourceCount,
        required: args.minSourceCount,
      });
    }
  }
  if (args.maxConfidenceBps != null) {
    assertBps(args.maxConfidenceBps, "InvalidFeedBucketPolicy");
    if (args.summary.maxConfidenceBps > args.maxConfidenceBps) {
      failures.push({
        code: "ConfidenceTooWide",
        actual: args.summary.maxConfidenceBps,
        required: args.maxConfidenceBps,
      });
    }
  }
  if (args.maxDispersionBps != null) {
    assertBps(args.maxDispersionBps, "InvalidFeedBucketPolicy");
    if (args.summary.maxDispersionBps > args.maxDispersionBps) {
      failures.push({
        code: "DispersionTooWide",
        actual: args.summary.maxDispersionBps,
        required: args.maxDispersionBps,
      });
    }
  }
  if (args.minDepthTo50BpsWindow != null) {
    assertU128(args.minDepthTo50BpsWindow);
    if (args.summary.minDepthTo50BpsWindow < args.minDepthTo50BpsWindow) {
      failures.push({
        code: "DepthTooLow",
        actual: args.summary.minDepthTo50BpsWindow,
        required: args.minDepthTo50BpsWindow,
      });
    }
  }
  if (args.minManipulationCostFloorWindow != null) {
    assertU128(args.minManipulationCostFloorWindow);
    if (
      args.summary.manipulationCostFloorWindow <
      args.minManipulationCostFloorWindow
    ) {
      failures.push({
        code: "ManipulationCostTooLow",
        actual: args.summary.manipulationCostFloorWindow,
        required: args.minManipulationCostFloorWindow,
      });
    }
  }
  return {
    eligible: failures.length === 0,
    failures,
  };
}

export function evaluateFeedBucketTierAEvidence(
  args: EvaluateFeedBucketTierAEvidenceArgs,
): FeedBucketTierAEvidenceEvaluation {
  assertBpsList(args.sourceWeightsBps, "InvalidTierAEvidence");
  assertBpsList(args.correlationGroupWeightsBps, "InvalidTierAEvidence");
  if (
    !Number.isInteger(args.venueGroupCount) ||
    args.venueGroupCount < 0 ||
    args.venueGroupCount > 255 ||
    args.acceptedNotional < 0n
  ) {
    throw new Error("InvalidTierAEvidence");
  }
  const manipulationSafetyFactor = args.manipulationSafetyFactor ?? 10;
  if (!Number.isInteger(manipulationSafetyFactor) || manipulationSafetyFactor <= 0) {
    throw new Error("InvalidTierAEvidence");
  }
  const minSourceCount = args.minSourceCount ?? 4;
  const minVenueGroupCount = args.minVenueGroupCount ?? 3;
  const minCorrelationGroupCount = args.minCorrelationGroupCount ?? 3;
  const maxSingleSourceWeightBps = args.maxSingleSourceWeightBps ?? 3_500;
  const maxCorrelationGroupWeightBps = args.maxCorrelationGroupWeightBps ?? 4_999;
  const maxTwapDivergenceBps = args.maxTwapDivergenceBps ?? 25;
  assertMinSourceCount(minSourceCount);
  if (
    !Number.isInteger(minVenueGroupCount) ||
    minVenueGroupCount <= 0 ||
    minVenueGroupCount > 255 ||
    !Number.isInteger(minCorrelationGroupCount) ||
    minCorrelationGroupCount <= 0 ||
    minCorrelationGroupCount > 255
  ) {
    throw new Error("InvalidTierAEvidence");
  }
  assertBps(maxSingleSourceWeightBps, "InvalidTierAEvidence");
  assertBps(maxCorrelationGroupWeightBps, "InvalidTierAEvidence");
  assertBps(maxTwapDivergenceBps, "InvalidTierAEvidence");
  if (
    args.sourceWeightsBps.length !== args.summary.minBucketSourceCount ||
    sumBps(args.sourceWeightsBps) !== 10_000 ||
    sumBps(args.correlationGroupWeightsBps) !== 10_000
  ) {
    throw new Error("InvalidTierAEvidence");
  }

  const minLiquidityAgeSlots = bucketSlotDeltaToBigint(
    args.minLiquidityAgeSlots,
    0n,
  );
  const liquidityAgeSlotsMin =
    args.liquidityAgeSlotsMin == null
      ? null
      : bucketSlotDeltaToBigint(args.liquidityAgeSlotsMin, 0n);
  const shortLongDivergenceBps = bpsDelta(
    args.summary.short.twapPriceX64,
    args.summary.long.twapPriceX64,
  );
  const mediumLongDivergenceBps = bpsDelta(
    args.summary.medium.twapPriceX64,
    args.summary.long.twapPriceX64,
  );
  const requiredManipulationCostFloor =
    args.acceptedNotional * BigInt(manipulationSafetyFactor);
  assertU128(requiredManipulationCostFloor);
  const requireRouteableDepthEvidence =
    args.requireRouteableDepthEvidence ?? true;

  const failures: FeedBucketTierAEvidenceFailure[] = [];
  const pushFailure = (failure: FeedBucketTierAEvidenceFailure): void => {
    failures.push(failure);
  };

  if (args.summary.minBucketSourceCount < minSourceCount) {
    pushFailure({
      code: "SourceCountTooLow",
      actual: args.summary.minBucketSourceCount,
      required: minSourceCount,
    });
  }
  if (args.venueGroupCount < minVenueGroupCount) {
    pushFailure({
      code: "VenueGroupCountTooLow",
      actual: args.venueGroupCount,
      required: minVenueGroupCount,
    });
  }
  if (args.correlationGroupWeightsBps.length < minCorrelationGroupCount) {
    pushFailure({
      code: "CorrelationGroupCountTooLow",
      actual: args.correlationGroupWeightsBps.length,
      required: minCorrelationGroupCount,
    });
  }
  const maxActualSourceWeightBps = Math.max(...args.sourceWeightsBps);
  if (maxActualSourceWeightBps > maxSingleSourceWeightBps) {
    pushFailure({
      code: "SourceWeightTooHigh",
      actual: maxActualSourceWeightBps,
      required: maxSingleSourceWeightBps,
    });
  }
  const maxActualCorrelationGroupWeightBps = Math.max(
    ...args.correlationGroupWeightsBps,
  );
  if (maxActualCorrelationGroupWeightBps > maxCorrelationGroupWeightBps) {
    pushFailure({
      code: "CorrelationGroupWeightTooHigh",
      actual: maxActualCorrelationGroupWeightBps,
      required: maxCorrelationGroupWeightBps,
    });
  }
  if (
    shortLongDivergenceBps > maxTwapDivergenceBps ||
    mediumLongDivergenceBps > maxTwapDivergenceBps
  ) {
    pushFailure({
      code: "TwapDivergenceTooWide",
      actual: Math.max(shortLongDivergenceBps, mediumLongDivergenceBps),
      required: maxTwapDivergenceBps,
    });
  }
  if (args.summary.manipulationCostFloorWindow < requiredManipulationCostFloor) {
    pushFailure({
      code: "ManipulationCostTooLow",
      actual: args.summary.manipulationCostFloorWindow,
      required: requiredManipulationCostFloor,
    });
  }
  if (liquidityAgeSlotsMin == null) {
    pushFailure({
      code: "LiquidityAgeMissing",
      required: minLiquidityAgeSlots,
    });
  } else if (liquidityAgeSlotsMin < minLiquidityAgeSlots) {
    pushFailure({
      code: "LiquidityAgeTooYoung",
      actual: liquidityAgeSlotsMin,
      required: minLiquidityAgeSlots,
    });
  }
  const anchor = args.anchor;
  assertBytes32(anchor.anchorPolicyHash, "Expected32Bytes");
  assertBytes32(anchor.expectedAnchorPolicyHash, "Expected32Bytes");

  let parityReport: TierAOracleParityReportEvaluation | null = null;
  if (args.parityReport != null) {
    parityReport = evaluateTierAOracleParityReport({
      ...args.parityReport,
      expectedFeedId: args.summary.feedId,
      expectedAnchorPolicyHash: anchor.expectedAnchorPolicyHash,
      expectedNativeExceptionHash: anchor.expectedNativeExceptionHash,
      allowNativeOnlyException: anchor.allowNativeOnlyException,
      minSourceCount,
      minVenueGroupCount,
      minCorrelationGroupCount,
    });
    if (!parityReport.eligible) {
      pushFailure({
        code: "ParityReportFailed",
        actual: parityReport.failures
          .map((failure) => failure.code)
          .join(","),
        required: "eligible",
      });
    }
  }

  const effectiveParityReportHash =
    parityReport?.reportHash ?? args.parityReportHash ?? null;
  if (
    effectiveParityReportHash == null ||
    isZeroBytes(effectiveParityReportHash)
  ) {
    pushFailure({ code: "ParityReportMissing" });
  } else {
    assertBytes32(effectiveParityReportHash, "Expected32Bytes");
    if (
      args.parityReportHash != null &&
      !bytesEqual(effectiveParityReportHash, args.parityReportHash)
    ) {
      assertBytes32(args.parityReportHash, "Expected32Bytes");
      pushFailure({
        code: "ParityReportMismatch",
        actual: Buffer.from(effectiveParityReportHash).toString("hex"),
        required: Buffer.from(args.parityReportHash).toString("hex"),
      });
    }
    if (
      args.expectedParityReportHash != null &&
      !bytesEqual(effectiveParityReportHash, args.expectedParityReportHash)
    ) {
      assertBytes32(args.expectedParityReportHash, "Expected32Bytes");
      pushFailure({
        code: "ParityReportMismatch",
        actual: Buffer.from(effectiveParityReportHash).toString("hex"),
        required: Buffer.from(args.expectedParityReportHash).toString("hex"),
      });
    }
  }

  let routeableDepth: RouteableDepthEvidenceEvaluation | null = null;
  if (args.routeableDepth == null) {
    if (requireRouteableDepthEvidence) {
      pushFailure({
        code: "RouteableDepthMissing",
        required: "adapter-computed routeable-depth evidence",
      });
    }
  } else {
    const requiredRouteableEconomicLossFloor =
      args.routeableDepth.minEconomicLossFloor == null ||
      args.routeableDepth.minEconomicLossFloor < requiredManipulationCostFloor
        ? requiredManipulationCostFloor
        : args.routeableDepth.minEconomicLossFloor;
    routeableDepth = evaluateRouteableDepthEvidence({
      ...args.routeableDepth,
      acceptedNotional: args.acceptedNotional,
      manipulationSafetyFactor,
      minLiquidityAgeSlots,
      minEconomicLossFloor: requiredRouteableEconomicLossFloor,
    });
    if (!routeableDepth.eligible) {
      pushFailure({
        code: "RouteableDepthFailed",
        actual: routeableDepth.failures
          .map((failure) =>
            failure.side == null
              ? failure.code
              : `${failure.side}:${failure.code}`,
          )
          .join(","),
        required: "eligible",
      });
    }
  }

  if (
    anchor.anchorProvider === AnchorProvider.ExternalPrimary ||
    anchor.anchorProvider === AnchorProvider.ExternalSecondary ||
    anchor.anchorProvider === AnchorProvider.Custom
  ) {
    if (anchor.anchorStatus !== AnchorStatus.Ok) {
      pushFailure({
        code: "AnchorNotOk",
        actual: anchor.anchorStatus,
        required: AnchorStatus.Ok,
      });
    }
    if (!bytesEqual(anchor.anchorPolicyHash, anchor.expectedAnchorPolicyHash)) {
      pushFailure({
        code: "AnchorPolicyMismatch",
        actual: Buffer.from(anchor.anchorPolicyHash).toString("hex"),
        required: Buffer.from(anchor.expectedAnchorPolicyHash).toString("hex"),
      });
    }
    if (anchor.anchorConfidenceBps != null) {
      assertBps(anchor.anchorConfidenceBps, "InvalidTierAEvidence");
      const maxAnchorConfidenceBps = anchor.maxAnchorConfidenceBps ?? 10_000;
      assertBps(maxAnchorConfidenceBps, "InvalidTierAEvidence");
      if (anchor.anchorConfidenceBps > maxAnchorConfidenceBps) {
        pushFailure({
          code: "AnchorConfidenceTooWide",
          actual: anchor.anchorConfidenceBps,
          required: maxAnchorConfidenceBps,
        });
      }
    }
    if (anchor.anchorDivergenceBps != null) {
      assertBps(anchor.anchorDivergenceBps, "InvalidTierAEvidence");
      const maxAnchorDivergenceBps = anchor.maxAnchorDivergenceBps ?? 10_000;
      assertBps(maxAnchorDivergenceBps, "InvalidTierAEvidence");
      if (anchor.anchorDivergenceBps > maxAnchorDivergenceBps) {
        pushFailure({
          code: "AnchorDivergenceTooWide",
          actual: anchor.anchorDivergenceBps,
          required: maxAnchorDivergenceBps,
        });
      }
    }
  } else if (anchor.anchorProvider === AnchorProvider.NativeOnlyException) {
    if (anchor.allowNativeOnlyException !== true) {
      pushFailure({ code: "NativeExceptionNotAllowed" });
    }
    if (
      anchor.nativeExceptionHash == null ||
      anchor.expectedNativeExceptionHash == null ||
      isZeroBytes(anchor.nativeExceptionHash) ||
      !bytesEqual(anchor.nativeExceptionHash, anchor.expectedNativeExceptionHash)
    ) {
      if (anchor.nativeExceptionHash != null) {
        assertBytes32(anchor.nativeExceptionHash, "Expected32Bytes");
      }
      if (anchor.expectedNativeExceptionHash != null) {
        assertBytes32(anchor.expectedNativeExceptionHash, "Expected32Bytes");
      }
      pushFailure({ code: "NativeExceptionMismatch" });
    }
  } else {
    pushFailure({
      code: "AnchorProviderInvalid",
      actual: anchor.anchorProvider,
      required: "ExternalPrimary|ExternalSecondary|Custom|NativeOnlyException",
    });
  }

  return {
    eligible: failures.length === 0,
    failures,
    shortLongDivergenceBps,
    mediumLongDivergenceBps,
    requiredManipulationCostFloor,
    routeableDepth,
    parityReport,
  };
}
