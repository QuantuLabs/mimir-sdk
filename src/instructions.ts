import {
  PublicKey,
  TransactionInstruction as Web3TransactionInstruction,
  type AccountMeta,
} from "@solana/web3.js";
import { createHash } from "node:crypto";
import type { MimirMixedBoundedProofV1 } from "./types.js";
import {
  APPROVE_GOVERNANCE_ACTION_LEN,
  APPROVE_GOVERNANCE_ACTION_TAG,
  CLAIM_REFRESH_FEES_V1_LEN,
  CLAIM_REFRESH_FEES_V1_TAG,
  CLOSE_STALE_PROOF_OR_BUCKET_V1_LEN,
  CLOSE_STALE_PROOF_OR_BUCKET_V1_TAG,
  COMPOSITE_COMPONENT_CONFIG_LEN,
  COMPOSITE_FEED_CONFIG_HEADER_LEN,
  CREATE_FEED_CONFIG_COMPACT_LEN,
  CREATE_FEED_CONFIG_COMPACT_TAG,
  CREATE_COMPOSITE_FEED_CONFIG_V1_LEN,
  CREATE_COMPOSITE_FEED_CONFIG_V1_TAG,
  CREATE_FEED_CONFIG_WITH_ADMIN_V1_LEN,
  CREATE_FEED_CONFIG_WITH_ADMIN_V1_TAG,
  CREATE_GOVERNANCE_ACTION_TAG,
  CREATE_SOURCING_PLAN_COMPACT_LEN,
  CREATE_SOURCING_PLAN_COMPACT_TAG,
  FEED_RESERVATION_HEADER_LEN,
  GOVERNANCE_ACTION_HEADER_LEN,
  GOVERNANCE_POLICY_HEADER_LEN,
  ORACLE_REGISTRY_HEADER_LEN,
  PROMOTE_FEED_CONFIG_COMPACT_LEN,
  PROMOTE_FEED_CONFIG_COMPACT_TAG,
  REFRESH_CPMM_SOURCE_AND_FEED_TWAP_LEN,
  REFRESH_CPMM_SOURCE_AND_FEED_TWAP_TAG,
  REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_LEN,
  REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_TAG,
  REFRESH_COMPOSITE_SNAPSHOT_V1_LEN,
  REFRESH_COMPOSITE_SNAPSHOT_V1_TAG,
  REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_AND_COMPOSITE_SNAPSHOT_V1_LEN,
  REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_AND_COMPOSITE_SNAPSHOT_V1_TAG,
  REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_LEN,
  REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_TAG,
  REFRESH_EXISTING_SNAPSHOT_FROM_TWAP_TAG,
  REFRESH_FEED_BUCKET_FROM_SOURCE_BUCKETS_LEN,
  REFRESH_FEED_BUCKET_FROM_SOURCE_BUCKETS_TAG,
  REFRESH_FEED_TWAP_FROM_BUCKETS_LEN,
  REFRESH_FEED_TWAP_FROM_BUCKETS_TAG,
  REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_LEN,
  REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_TAG,
  REFRESH_FEED_TWAP_FROM_RINGS_TAG,
  REFRESH_TWAP_POLICY_LEN,
  REFRESH_FIVE_CPMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_FIVE_CPMM_SOURCES_AND_FEED_TWAP_TAG,
  REFRESH_FOUR_CPMM_COMPONENT_SOURCE_RINGS_LEN,
  REFRESH_FOUR_CPMM_COMPONENT_SOURCE_RINGS_TAG,
  REFRESH_FOUR_CPMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_FOUR_CPMM_SOURCES_AND_FEED_TWAP_TAG,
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
  REFRESH_SOURCE_BUCKET_FROM_RING_LEN,
  REFRESH_SOURCE_BUCKET_FROM_RING_TAG,
  REFRESH_SOURCE_RING_FROM_CPMM_LEN,
  REFRESH_SOURCE_RING_FROM_CPMM_TAG,
  REFRESH_SOURCE_RING_V1_LEN,
  REFRESH_SOURCE_RING_V1_TAG,
  RAYDIUM_CPMM_NATIVE_TWAP_MAX_EXECUTABLE_VS_NATIVE_BPS,
  RAYDIUM_CPMM_NATIVE_TWAP_MAX_LAST_UPDATE_AGE_SECS,
  RAYDIUM_CPMM_NATIVE_TWAP_MIN_WINDOW_SECS,
  REFRESH_SOURCE_RING_FROM_METEORA_DLMM_LEN,
  REFRESH_SOURCE_RING_FROM_METEORA_DLMM_TAG,
  REFRESH_SOURCE_RING_FROM_METEORA_DAMM_V2_LEN,
  REFRESH_SOURCE_RING_FROM_METEORA_DAMM_V2_TAG,
  REFRESH_SOURCE_RING_FROM_ORCA_WHIRLPOOL_LEN,
  REFRESH_SOURCE_RING_FROM_ORCA_WHIRLPOOL_TAG,
  REFRESH_SOURCE_RING_FROM_PUMPSWAP_LEN,
  REFRESH_SOURCE_RING_FROM_PUMPSWAP_TAG,
  REFRESH_SOURCE_RING_FROM_RAYDIUM_CLMM_LEN,
  REFRESH_SOURCE_RING_FROM_RAYDIUM_CLMM_TAG,
  REFRESH_THREE_CPMM_COMPONENT_SOURCE_RINGS_LEN,
  REFRESH_THREE_CPMM_COMPONENT_SOURCE_RINGS_TAG,
  REFRESH_THREE_CPMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_THREE_CPMM_SOURCES_AND_FEED_TWAP_TAG,
  REFRESH_TWO_CPMM_COMPONENT_SOURCE_RINGS_LEN,
  REFRESH_TWO_CPMM_COMPONENT_SOURCE_RINGS_TAG,
  REFRESH_TWO_CPMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_TWO_CPMM_SOURCES_AND_FEED_TWAP_TAG,
  RECLAIM_FEED_RESERVATION_LEN,
  RECLAIM_FEED_RESERVATION_TAG,
  RESERVE_FEED_ID_TAG,
  SOURCE_CONFIG_HEADER_LEN,
  SOURCING_PLAN_HEADER_LEN,
  UPSERT_GOVERNANCE_POLICY_TAG,
  UPSERT_ADMIN_CONFIG_V1_LEN,
  UPSERT_ADMIN_CONFIG_V1_TAG,
  UPSERT_ORACLE_ADMISSION_LEN,
  UPSERT_ORACLE_ADMISSION_TAG,
  UPSERT_REGISTRY_TAG,
  UPSERT_SOURCE_CONFIG_COMPACT_LEN,
  UPSERT_SOURCE_CONFIG_COMPACT_TAG,
  VERIFY_SNAPSHOT_TAG,
  VERIFY_FEED_BUCKET_TIER_A_LEN,
  VERIFY_FEED_BUCKET_TIER_A_TAG,
  VERIFY_FEED_BUCKET_TIER_A_WITH_ORACLE_ADMISSION_LEN,
  VERIFY_FEED_BUCKET_TIER_A_WITH_ORACLE_ADMISSION_TAG,
  MAX_SOURCE_INDEX,
  MAX_TWAP_AGGREGATION_SOURCES,
  SOURCE_MEMBERSHIP_PROOF_DEPTH_V1,
  isSupportedSourceAdapterTypeV0,
  sourceAdapterSupportsVersion,
  VERSION_V0,
  VERSION_V1,
  MAX_COMPOSITE_COMPONENTS,
  MIN_COMPOSITE_COMPONENTS,
  type MimirCluster,
  isMimirAdmittedFeedCreationCollateralMint,
  isMimirAdmittedQuoteMint,
} from "./constants.js";
import {
  freshCanonicalAuthority,
  freshPublicKey,
} from "./internal/canonicalAuthority.js";
import {
  decodeAdminConfigHeader,
} from "./codec.js";
import { Q64 } from "./math.js";
import {
  findCompositeFeedConfigPda,
  findCompositeSnapshotPda,
  findAdminConfigPda,
  findFeedCollateralLockPda,
  findFeedConfigPda,
  findFeedFeeVaultPda,
  findFeedReservationPda,
  findFeedSnapshotPda,
  findOracleRegistryPda,
  findSourceTemporalPda,
} from "./pda.js";
import type {
  CompactCreateFeedConfigArgs,
  CompactCreateSourcingPlanArgs,
  CompactSourceConfigArgs,
  ClaimRefreshFeesV1Args,
  CompositeFeedConfigHeader,
  CreateCompositeFeedConfigV1Args,
  CreateFeedConfigWithAdminV1Args,
  RefreshCompositeSnapshotV1Args,
  RefreshCpmmNativeTwapSourceAndFeedTwapArgs,
  RefreshFeedTwapFromRingsAndSnapshotArgs,
  RefreshSourceRingFromCpmmArgs,
  RefreshTwapPolicy,
  SnapshotPolicy,
} from "./types.js";

const {
  MIMIR_PROGRAM_ID: CANONICAL_MIMIR_PROGRAM_ID,
  METEORA_DAMM_V2_PROGRAM_ID: CANONICAL_METEORA_DAMM_V2_PROGRAM_ID,
  MIMIR_SOL_MINT,
  PUMPSWAP_FEE_PROGRAM_ID,
  PUMPSWAP_PROGRAM_ID,
  COMPOSITE_COMPONENT_OFFSETS,
  COMPOSITE_CONFIG_OFFSETS,
  COMPOSITE_FEED_CONFIG_MAGIC,
  OracleAdmissionStatus,
  PLAN_OFFSETS,
  PlanStatus,
  RouteabilityStatus,
  RiskTier,
  SOURCE_OFFSETS,
  SourceAdapterType,
  VerifyFlags,
  SYSVAR_INSTRUCTIONS_ID,
  SPL_TOKEN_PROGRAM_ID: CANONICAL_SPL_TOKEN_PROGRAM_ID,
  SYSTEM_PROGRAM_ID,
} = freshCanonicalAuthority(PublicKey);

class TransactionInstruction extends Web3TransactionInstruction {
  constructor(opts: {
    keys: AccountMeta[];
    programId: PublicKey;
    data?: Buffer;
  }) {
    super({
      keys: opts.keys.map((meta) => ({
        pubkey: new PublicKey(meta.pubkey.toBytes()),
        isSigner: meta.isSigner,
        isWritable: meta.isWritable,
      })),
      programId: new PublicKey(opts.programId.toBytes()),
      data: opts.data ? Buffer.from(opts.data) : undefined,
    });
  }
}

function instructionProgramId(programId?: PublicKey): PublicKey {
  return programId
    ? new PublicKey(programId.toBytes())
    : freshPublicKey("MIMIR", PublicKey);
}

function tokenProgramId(programId?: PublicKey): PublicKey {
  return programId
    ? new PublicKey(programId.toBytes())
    : freshPublicKey("SPL_TOKEN", PublicKey);
}

export interface CompactPromoteFeedConfigArgs {
  feedId: Uint8Array;
  minCoverageRatioBps: number;
  maxConfidenceBps: number;
  maxSnapshotAgeSlots: number;
}

export interface CompositeSumOfPricesComponentInput {
  feedId: Uint8Array;
  sourceConfig: Uint8Array;
  quantityX64?: bigint;
}

export interface BuildCompositeSumOfPricesConfigArgs
  extends Omit<CreateCompositeFeedConfigV1Args, "components"> {
  components: readonly CompositeSumOfPricesComponentInput[];
}

function deriveCanonicalMintPairFeedId(baseMint: PublicKey, quoteMint: PublicKey): Buffer {
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_MINT_PAIR_FEED_ID_V1", "ascii"));
  hasher.update(Buffer.from([0]));
  hasher.update(baseMint.toBuffer());
  hasher.update(quoteMint.toBuffer());
  return hasher.digest();
}

export interface CompactSourceRingArgs {
  ringVersion: number;
  observationKind: number;
  sampleCount: number;
  capacity: number;
  head: number;
  minSlotGap: number;
  newestSlot: bigint;
  oldestSlot: bigint;
  lastActivitySlot: bigint;
  lastPriceX64: bigint;
  lastConfidenceBps: number;
  lastSpreadBps: number;
  lastDepthTo50BpsNative: bigint;
  lastLiquidityNative: bigint;
  cumulativePriceX64: bigint;
  cumulativeSlotDelta: bigint;
  lastObservationHash: Uint8Array;
  selectedPlanHash: Uint8Array;
}

export interface ApproveGovernanceActionArgs {
  actionHash: Uint8Array;
  expectedActionRevision: bigint;
}

export interface RefreshSourceBucketFromRingArgs {
  feedId: Uint8Array;
  sourceIndex: number;
  ringVersion: number;
  bucketSpanSlots: number;
  expectedBucketStartSlot: bigint;
  expectedPrevUpdateCount: number;
}

export interface RefreshFeedBucketFromSourceBucketsArgs {
  feedId: Uint8Array;
  twapVersion: number;
  bucketSpanSlots: number;
  expectedBucketStartSlot: bigint;
  minSourceCount: number;
  expectedPrevRevision: bigint;
  expectedNewRevision: bigint;
}

export interface RefreshFeedTwapFromBucketsArgs {
  feedId: Uint8Array;
  twapVersion: number;
  maxObservationAgeSlots: number;
  minSourceCount: number;
  shortWindowBucketCount: number;
  mediumWindowBucketCount: number;
  longWindowBucketCount: number;
  bucketSpanSlots: number;
  expectedEndBucketStartSlot: bigint;
  expectedPrevRevision: bigint;
  expectedNewRevision: bigint;
}

export interface VerifyFeedBucketTierAArgs {
  feedId: Uint8Array;
  twapVersion: number;
  bucketSpanSlots: number;
  expectedBucketStartSlot: bigint;
  clockSlot: bigint;
  maxBucketAgeSlots: number;
  minSourceCount: number;
  minCoverageRatioBps: number;
  maxConfidenceBps: number;
  maxDispersionBps: number;
  minDepthTo50BpsWindow: bigint;
  minManipulationCostFloorWindow: bigint;
  expectedFeedConfigRevision: bigint;
  expectedFeedBucketRevision: bigint;
  expectedSourceSetRevision: bigint;
  expectedSourcingPlanHash: Uint8Array;
  expectedCorrelationMaskHash: Uint8Array;
  expectedAnchorPolicyHash: Uint8Array;
  expectedNativeExceptionHash: Uint8Array;
  flags?: number;
}

export interface VerifyFeedBucketTierAWithOracleAdmissionArgs {
  tierA: VerifyFeedBucketTierAArgs;
  expectedOracleParityReportHash: Uint8Array;
  expectedOracleParityProofHash: Uint8Array;
  expectedTierAEvidenceBundleHash: Uint8Array;
  expectedOracleAdmissionRevision: bigint;
}

export interface UpsertOracleAdmissionArgs {
  feedId: Uint8Array;
  expectedRegistryEpoch: bigint;
  expectedFeedConfigRevision: bigint;
  expectedSourcingPlanHash: Uint8Array;
  oracleParityReportHash: Uint8Array;
  oracleParityProofHash: Uint8Array;
  tierAEvidenceBundleHash: Uint8Array;
  signerPubkeyHash: Uint8Array;
  reportSlot: bigint;
  validUntilSlot: bigint;
  expectedPrevRevision: bigint;
  expectedNewRevision: bigint;
  status: number;
}

export interface FeedCreationCollateralAccountMetasArgs {
  feedCollateralLock: PublicKey;
  creatorCollateralTokenAccount: PublicKey;
  collateralMint: PublicKey;
  tokenProgram?: PublicKey;
}

export function createFeedCreationCollateralAccountMetas(
  args: FeedCreationCollateralAccountMetasArgs,
): AccountMeta[] {
  const tokenProgram = tokenProgramId(args.tokenProgram);
  if (!tokenProgram.equals(freshPublicKey("SPL_TOKEN", PublicKey))) {
    throw new Error("InvalidFeedCollateralTokenProgram");
  }
  return [
    { pubkey: args.feedCollateralLock, isSigner: false, isWritable: true },
    {
      pubkey: args.creatorCollateralTokenAccount,
      isSigner: false,
      isWritable: true,
    },
    { pubkey: args.collateralMint, isSigner: false, isWritable: true },
    { pubkey: tokenProgram, isSigner: false, isWritable: false },
  ];
}

const U64_MAX = (1n << 64n) - 1n;
const U128_MAX = (1n << 128n) - 1n;
const MAX_FEED_TWAP_BUCKET_WINDOW_BUCKETS = 32;

function isU16(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= 0xffff;
}

function assertU8(value: number, name: string, min = 0): void {
  if (!Number.isInteger(value) || value < min || value > 0xff) {
    throw new Error(name);
  }
}

function assertAggregationSourceCount(value: number, name: string): void {
  assertU8(value, name, 1);
  if (value > MAX_TWAP_AGGREGATION_SOURCES) {
    throw new Error(name);
  }
}

function assertOptionalAggregationCount(value: number, name: string): void {
  assertU8(value, name);
  if (value > MAX_TWAP_AGGREGATION_SOURCES) {
    throw new Error(name);
  }
}

function assertSourceIndex(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 0 || value > MAX_SOURCE_INDEX) {
    throw new Error(name);
  }
}

function assertBps(value: number, name: string): void {
  if (!isU16(value) || value === 0 || value > 10_000) {
    throw new Error(name);
  }
}

function isZero32(value: Uint8Array): boolean {
  for (const byte of value) {
    if (byte !== 0) return false;
  }
  return true;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

function assertSameFeedId(a: Uint8Array, b: Uint8Array, name: string): void {
  if (!sameBytes(a, b)) throw new Error(name);
}

function assertRefreshTwapPolicy(policy: RefreshTwapPolicy, name: string): void {
  if (
    policy.expectedFeedId.length !== 32 ||
    isZero32(policy.expectedFeedId) ||
    !isU16(policy.twapVersion) ||
    !isU16(policy.maxObservationAgeSlots) ||
    policy.maxObservationAgeSlots === 0 ||
    policy.minSourceCount === 0 ||
    policy.minSourceCount > MAX_TWAP_AGGREGATION_SOURCES ||
    policy.expectedPrevRevision <= 0n ||
    policy.expectedPrevRevision > U64_MAX ||
    policy.expectedNewRevision <= 0n ||
    policy.expectedNewRevision > U64_MAX ||
    policy.expectedNewRevision !== policy.expectedPrevRevision + 1n
  ) {
    throw new Error(name);
  }
}

function encodeTwapPolicyPayload(
  policy: RefreshTwapPolicy,
  allowInitialization = false,
): Buffer {
  const isInitialization =
    policy.expectedPrevRevision === 0n &&
    policy.expectedNewRevision === 1n;
  if (isInitialization) {
    if (
      !allowInitialization ||
      policy.expectedFeedId.length !== 32 ||
      isZero32(policy.expectedFeedId) ||
      !isU16(policy.twapVersion) ||
      !isU16(policy.maxObservationAgeSlots) ||
      policy.maxObservationAgeSlots === 0 ||
      policy.minSourceCount === 0 ||
      policy.minSourceCount > MAX_TWAP_AGGREGATION_SOURCES
    ) {
      throw new Error(
        allowInitialization ? "InvalidInitTwapPolicy" : "InvalidRefreshTwapPolicy",
      );
    }
  } else {
    assertRefreshTwapPolicy(policy, "InvalidRefreshTwapPolicy");
  }
  const out = Buffer.alloc(REFRESH_TWAP_POLICY_LEN);
  let offset = 0;
  offset = putBytes(out, offset, policy.expectedFeedId);
  out.writeUInt16LE(policy.twapVersion, offset);
  offset += 2;
  out.writeUInt16LE(policy.maxObservationAgeSlots, offset);
  offset += 2;
  out.writeUInt8(policy.minSourceCount, offset);
  offset += 1;
  out.writeBigUInt64LE(policy.expectedPrevRevision, offset);
  offset += 8;
  out.writeBigUInt64LE(policy.expectedNewRevision, offset);
  return out;
}

function putBytes(out: Buffer, offset: number, value: Uint8Array): number {
  if (value.length !== 32) throw new Error("Expected32Bytes");
  Buffer.from(value).copy(out, offset);
  return offset + 32;
}

function readBytes(data: Buffer, offset: number, length = 32): Uint8Array {
  return data.subarray(offset, offset + length);
}

function deriveFeedReservationPda(feedId: Uint8Array, programId: PublicKey): PublicKey {
  if (feedId.length !== 32 || isZero32(feedId)) throw new Error("InvalidFeedId");
  return PublicKey.findProgramAddressSync(
    [Buffer.from("feed_reservation"), Buffer.from(feedId)],
    programId,
  )[0];
}

function feedReservationAccount(
  feedReservation: PublicKey | undefined,
  feedId: Uint8Array,
  programId: PublicKey,
): PublicKey {
  return feedReservation ?? deriveFeedReservationPda(feedId, programId);
}

function putU128(out: Buffer, offset: number, value: bigint): number {
  out.writeBigUInt64LE(value & ((1n << 64n) - 1n), offset);
  out.writeBigUInt64LE(value >> 64n, offset + 8);
  return offset + 16;
}

function readU128(data: Buffer, offset: number): bigint {
  return data.readBigUInt64LE(offset) + (data.readBigUInt64LE(offset + 8) << 64n);
}

export function encodeVerifySnapshotData(policy: SnapshotPolicy): Buffer {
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
  if (
    (policy.flags & VerifyFlags.RequireLiveTwapState) !== 0 &&
    (policy.flags & VerifyFlags.RequireLiveSourcingPlan) === 0
  ) {
    throw new Error("InvalidSnapshotPolicy");
  }
  assertAggregationSourceCount(policy.minSourceCount, "InvalidSnapshotPolicy");
  assertOptionalAggregationCount(policy.minVenueCount, "InvalidSnapshotPolicy");
  assertOptionalAggregationCount(
    policy.minCorrelationGroupCount,
    "InvalidSnapshotPolicy",
  );
  assertU8(policy.expectedRouteabilityStatus, "InvalidSnapshotPolicy");
  assertU8(policy.flags, "InvalidSnapshotPolicy");
  assertBps(policy.minCoverageRatioBps, "InvalidSnapshotPolicy");
  assertBps(policy.maxConfidenceBps, "InvalidSnapshotPolicy");
  assertBps(policy.maxDispersionBps, "InvalidSnapshotPolicy");
  if (
    policy.expectedFeedId.length !== 32 ||
    isZero32(policy.expectedFeedId) ||
    policy.expectedPlanHash.length !== 32 ||
    isZero32(policy.expectedPlanHash) ||
    policy.expectedAnchorPolicyHash.length !== 32 ||
    isZero32(policy.expectedAnchorPolicyHash) ||
    !isU16(policy.maxSnapshotAgeSlots) ||
    policy.maxSnapshotAgeSlots === 0 ||
    !isU16(policy.maxSourceActivityAgeSlots) ||
    policy.maxSourceActivityAgeSlots === 0
  ) {
    throw new Error("InvalidSnapshotPolicy");
  }
  const out = Buffer.alloc(
    1 +
      32 +
      4 +
      32 +
      32 +
      32 +
      8 +
      2 +
      2 +
      1 +
      1 +
      1 +
      2 +
      2 +
      2 +
      16 +
      8 +
      8 +
      1 +
      1,
  );
  let offset = 0;
  out[offset] = VERIFY_SNAPSHOT_TAG;
  offset += 1;
  offset = putBytes(out, offset, policy.expectedFeedId);
  out.writeInt32LE(policy.expectedPriceExponent, offset);
  offset += 4;
  offset = putBytes(out, offset, policy.expectedPlanHash);
  offset = putBytes(out, offset, policy.expectedAnchorPolicyHash);
  offset = putBytes(out, offset, policy.expectedNativeExceptionHash);
  out.writeBigUInt64LE(policy.clockSlot, offset);
  offset += 8;
  out.writeUInt16LE(policy.maxSnapshotAgeSlots, offset);
  offset += 2;
  out.writeUInt16LE(policy.maxSourceActivityAgeSlots, offset);
  offset += 2;
  out.writeUInt8(policy.minSourceCount, offset);
  offset += 1;
  out.writeUInt8(policy.minVenueCount, offset);
  offset += 1;
  out.writeUInt8(policy.minCorrelationGroupCount, offset);
  offset += 1;
  out.writeUInt16LE(policy.minCoverageRatioBps, offset);
  offset += 2;
  out.writeUInt16LE(policy.maxConfidenceBps, offset);
  offset += 2;
  out.writeUInt16LE(policy.maxDispersionBps, offset);
  offset += 2;
  out.writeBigUInt64LE(policy.notional & ((1n << 64n) - 1n), offset);
  out.writeBigUInt64LE(policy.notional >> 64n, offset + 8);
  offset += 16;
  out.writeBigUInt64LE(policy.expectedSnapshotRevision, offset);
  offset += 8;
  out.writeBigUInt64LE(policy.expectedTwapRevision, offset);
  offset += 8;
  out.writeUInt8(policy.expectedRouteabilityStatus, offset);
  offset += 1;
  out.writeUInt8(policy.flags, offset);
  return out;
}

export function createVerifySnapshotInstruction(args: {
  snapshot: PublicKey;
  feedConfig?: PublicKey;
  registry?: PublicKey;
  sourcingPlan?: PublicKey;
  feedTwap?: PublicKey;
  policy: SnapshotPolicy;
  programId?: PublicKey;
}): TransactionInstruction {
  const keys = [{ pubkey: args.snapshot, isSigner: false, isWritable: false }];
  if ((args.policy.flags & VerifyFlags.RequireLiveFeedConfig) !== 0) {
    if (!args.feedConfig) throw new Error("MissingFeedConfig");
    keys.push({ pubkey: args.feedConfig, isSigner: false, isWritable: false });
  }
  if ((args.policy.flags & VerifyFlags.RequireLiveRegistry) !== 0) {
    if (!args.registry) throw new Error("MissingRegistry");
    keys.push({ pubkey: args.registry, isSigner: false, isWritable: false });
  }
  if ((args.policy.flags & VerifyFlags.RequireLiveSourcingPlan) !== 0) {
    if (!args.sourcingPlan) throw new Error("MissingSourcingPlan");
    keys.push({
      pubkey: args.sourcingPlan,
      isSigner: false,
      isWritable: false,
    });
  }
  if ((args.policy.flags & VerifyFlags.RequireLiveTwapState) !== 0) {
    if (!args.feedTwap) throw new Error("MissingFeedTwap");
    keys.push({ pubkey: args.feedTwap, isSigner: false, isWritable: false });
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys,
    data: encodeVerifySnapshotData(args.policy),
  });
}

export function encodeRefreshFeedTwapFromRingsData(
  policy: RefreshTwapPolicy,
): Buffer {
  const out = Buffer.alloc(1 + REFRESH_TWAP_POLICY_LEN);
  out[0] = REFRESH_FEED_TWAP_FROM_RINGS_TAG;
  encodeTwapPolicyPayload(policy).copy(out, 1);
  return out;
}

export function createRefreshFeedTwapFromRingsInstruction(args: {
  feedTwap: PublicKey;
  sourcingPlan: PublicKey;
  sourceRings: PublicKey[];
  policy: RefreshTwapPolicy;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.feedTwap, isSigner: false, isWritable: true },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      ...args.sourceRings.map((pubkey) => ({
        pubkey,
        isSigner: false,
        isWritable: false,
      })),
    ],
    data: encodeRefreshFeedTwapFromRingsData(args.policy),
  });
}

export function encodeRefreshFeedTwapFromRingsAndSnapshotData(
  args: RefreshFeedTwapFromRingsAndSnapshotArgs,
): Buffer {
  const isInitTwap =
    args.twapPolicy.expectedPrevRevision === 0n &&
    args.twapPolicy.expectedNewRevision === 1n;
  if (
    !isU16(args.maxTwapAgeSlots) ||
    args.maxTwapAgeSlots === 0 ||
    args.expectedPrevSnapshotRevision < 0n ||
    args.expectedPrevSnapshotRevision > U64_MAX ||
    args.expectedNewSnapshotRevision <= 0n ||
    args.expectedNewSnapshotRevision > U64_MAX ||
    args.expectedNewSnapshotRevision !== args.expectedPrevSnapshotRevision + 1n ||
    !Number.isInteger(args.sourceCount) ||
    args.sourceCount <= 0 ||
    args.sourceCount > MAX_TWAP_AGGREGATION_SOURCES
  ) {
    throw new Error("InvalidRefreshFeedTwapFromRingsAndSnapshotArgs");
  }
  const twapPolicy = encodeTwapPolicyPayload(args.twapPolicy, isInitTwap);
  const out = Buffer.alloc(1 + REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_LEN);
  let offset = 0;
  out[offset] = REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_TAG;
  offset += 1;
  twapPolicy.copy(out, offset);
  offset += twapPolicy.length;
  out.writeUInt16LE(args.maxTwapAgeSlots, offset);
  offset += 2;
  out.writeBigUInt64LE(args.expectedPrevSnapshotRevision, offset);
  offset += 8;
  out.writeBigUInt64LE(args.expectedNewSnapshotRevision, offset);
  offset += 8;
  out[offset] = args.sourceCount;
  return out;
}

export function createRefreshFeedTwapFromRingsAndSnapshotInstruction(args: {
  snapshot: PublicKey;
  feedConfig: PublicKey;
  registry: PublicKey;
  sourcingPlan: PublicKey;
  feedTwap: PublicKey;
  sourceConfigs: PublicKey[];
  sourceRings: PublicKey[];
  refresh: RefreshFeedTwapFromRingsAndSnapshotArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  if (
    args.sourceConfigs.length !== args.sourceRings.length ||
    args.refresh.sourceCount !== args.sourceConfigs.length ||
    args.sourceConfigs.length > MAX_TWAP_AGGREGATION_SOURCES
  ) {
    throw new Error("InvalidRefreshFeedTwapFromRingsAndSnapshotAccounts");
  }
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: args.snapshot, isSigner: false, isWritable: true },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.registry, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.feedTwap, isSigner: false, isWritable: true },
      ...args.sourceConfigs.map((pubkey) => ({
        pubkey,
        isSigner: false,
        isWritable: false,
      })),
      ...args.sourceRings.map((pubkey) => ({
        pubkey,
        isSigner: false,
        isWritable: false,
      })),
    ],
    data: encodeRefreshFeedTwapFromRingsAndSnapshotData(args.refresh),
  });
}

export function encodeRefreshSourceBucketFromRingData(
  args: RefreshSourceBucketFromRingArgs,
): Buffer {
  if (
    args.feedId.length !== 32 ||
    isZero32(args.feedId) ||
    !isU16(args.ringVersion) ||
    !isU16(args.bucketSpanSlots) ||
    args.bucketSpanSlots === 0 ||
    args.expectedBucketStartSlot < 0n ||
    args.expectedBucketStartSlot > U64_MAX ||
    !isU16(args.expectedPrevUpdateCount)
  ) {
    throw new Error("InvalidRefreshSourceBucketArgs");
  }
  assertSourceIndex(args.sourceIndex, "InvalidRefreshSourceBucketArgs");
  const out = Buffer.alloc(1 + REFRESH_SOURCE_BUCKET_FROM_RING_LEN);
  let offset = 0;
  out[offset] = REFRESH_SOURCE_BUCKET_FROM_RING_TAG;
  offset += 1;
  offset = putBytes(out, offset, args.feedId);
  out[offset] = args.sourceIndex;
  offset += 1;
  out.writeUInt16LE(args.ringVersion, offset);
  offset += 2;
  out.writeUInt16LE(args.bucketSpanSlots, offset);
  offset += 2;
  out.writeBigUInt64LE(args.expectedBucketStartSlot, offset);
  offset += 8;
  out.writeUInt16LE(args.expectedPrevUpdateCount, offset);
  return out;
}

export function createRefreshSourceBucketFromRingInstruction(args: {
  payer: PublicKey;
  sourceBucket: PublicKey;
  sourceRing: PublicKey;
  refresh: RefreshSourceBucketFromRingArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceBucket, isSigner: false, isWritable: true },
      { pubkey: args.sourceRing, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshSourceBucketFromRingData(args.refresh),
  });
}

export function encodeRefreshFeedBucketFromSourceBucketsData(
  args: RefreshFeedBucketFromSourceBucketsArgs,
): Buffer {
  if (
    args.feedId.length !== 32 ||
    isZero32(args.feedId) ||
    !isU16(args.twapVersion) ||
    !isU16(args.bucketSpanSlots) ||
    args.bucketSpanSlots === 0 ||
    args.expectedBucketStartSlot < 0n ||
    args.expectedBucketStartSlot > U64_MAX ||
    !Number.isInteger(args.minSourceCount) ||
    args.minSourceCount <= 0 ||
    args.minSourceCount > MAX_TWAP_AGGREGATION_SOURCES ||
    args.expectedPrevRevision < 0n ||
    args.expectedPrevRevision > U64_MAX ||
    args.expectedNewRevision < 0n ||
    args.expectedNewRevision > U64_MAX ||
    args.expectedNewRevision !== args.expectedPrevRevision + 1n
  ) {
    throw new Error("InvalidRefreshFeedBucketArgs");
  }
  const out = Buffer.alloc(1 + REFRESH_FEED_BUCKET_FROM_SOURCE_BUCKETS_LEN);
  let offset = 0;
  out[offset] = REFRESH_FEED_BUCKET_FROM_SOURCE_BUCKETS_TAG;
  offset += 1;
  offset = putBytes(out, offset, args.feedId);
  out.writeUInt16LE(args.twapVersion, offset);
  offset += 2;
  out.writeUInt16LE(args.bucketSpanSlots, offset);
  offset += 2;
  out.writeBigUInt64LE(args.expectedBucketStartSlot, offset);
  offset += 8;
  out.writeUInt8(args.minSourceCount, offset);
  offset += 1;
  out.writeBigUInt64LE(args.expectedPrevRevision, offset);
  offset += 8;
  out.writeBigUInt64LE(args.expectedNewRevision, offset);
  return out;
}

export function createRefreshFeedBucketFromSourceBucketsInstruction(args: {
  payer: PublicKey;
  feedBucket: PublicKey;
  sourcingPlan: PublicKey;
  sourceBuckets: PublicKey[];
  refresh: RefreshFeedBucketFromSourceBucketsArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  if (
    args.sourceBuckets.length > MAX_TWAP_AGGREGATION_SOURCES ||
    args.refresh.minSourceCount > args.sourceBuckets.length
  ) {
    throw new Error("InvalidRefreshFeedBucketArgs");
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.feedBucket, isSigner: false, isWritable: true },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
      ...args.sourceBuckets.map((pubkey) => ({
        pubkey,
        isSigner: false,
        isWritable: false,
      })),
    ],
    data: encodeRefreshFeedBucketFromSourceBucketsData(args.refresh),
  });
}

export function encodeRefreshFeedTwapFromBucketsData(
  args: RefreshFeedTwapFromBucketsArgs,
): Buffer {
  if (
    args.feedId.length !== 32 ||
    isZero32(args.feedId) ||
    !isU16(args.twapVersion) ||
    !isU16(args.maxObservationAgeSlots) ||
    args.maxObservationAgeSlots === 0 ||
    !Number.isInteger(args.minSourceCount) ||
    args.minSourceCount <= 0 ||
    args.minSourceCount > MAX_TWAP_AGGREGATION_SOURCES ||
    !Number.isInteger(args.shortWindowBucketCount) ||
    args.shortWindowBucketCount <= 0 ||
    args.shortWindowBucketCount > 255 ||
    !Number.isInteger(args.mediumWindowBucketCount) ||
    args.mediumWindowBucketCount < args.shortWindowBucketCount ||
    args.mediumWindowBucketCount > 255 ||
    !Number.isInteger(args.longWindowBucketCount) ||
    args.longWindowBucketCount < args.mediumWindowBucketCount ||
    args.longWindowBucketCount > MAX_FEED_TWAP_BUCKET_WINDOW_BUCKETS ||
    !isU16(args.bucketSpanSlots) ||
    args.bucketSpanSlots === 0 ||
    args.expectedEndBucketStartSlot < 0n ||
    args.expectedEndBucketStartSlot > U64_MAX ||
    args.expectedEndBucketStartSlot % BigInt(args.bucketSpanSlots) !== 0n ||
    args.expectedPrevRevision <= 0n ||
    args.expectedPrevRevision > U64_MAX ||
    args.expectedNewRevision <= 0n ||
    args.expectedNewRevision > U64_MAX ||
    args.expectedNewRevision !== args.expectedPrevRevision + 1n
  ) {
    throw new Error("InvalidRefreshFeedTwapFromBucketsArgs");
  }
  const out = Buffer.alloc(1 + REFRESH_FEED_TWAP_FROM_BUCKETS_LEN);
  let offset = 0;
  out[offset] = REFRESH_FEED_TWAP_FROM_BUCKETS_TAG;
  offset += 1;
  offset = putBytes(out, offset, args.feedId);
  out.writeUInt16LE(args.twapVersion, offset);
  offset += 2;
  out.writeUInt16LE(args.maxObservationAgeSlots, offset);
  offset += 2;
  out.writeUInt8(args.minSourceCount, offset);
  offset += 1;
  out[offset] = args.shortWindowBucketCount;
  offset += 1;
  out[offset] = args.mediumWindowBucketCount;
  offset += 1;
  out[offset] = args.longWindowBucketCount;
  offset += 1;
  out.writeUInt16LE(args.bucketSpanSlots, offset);
  offset += 2;
  out.writeBigUInt64LE(args.expectedEndBucketStartSlot, offset);
  offset += 8;
  out.writeBigUInt64LE(args.expectedPrevRevision, offset);
  offset += 8;
  out.writeBigUInt64LE(args.expectedNewRevision, offset);
  return out;
}

export function createRefreshFeedTwapFromBucketsInstruction(args: {
  feedTwap: PublicKey;
  sourcingPlan: PublicKey;
  feedBuckets: PublicKey[];
  refresh: RefreshFeedTwapFromBucketsArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  if (
    args.feedBuckets.length !== args.refresh.longWindowBucketCount ||
    args.feedBuckets.length > MAX_FEED_TWAP_BUCKET_WINDOW_BUCKETS
  ) {
    throw new Error("InvalidRefreshFeedTwapFromBucketsAccounts");
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.feedTwap, isSigner: false, isWritable: true },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      ...args.feedBuckets.map((pubkey) => ({
        pubkey,
        isSigner: false,
        isWritable: false,
      })),
    ],
    data: encodeRefreshFeedTwapFromBucketsData(args.refresh),
  });
}

export function encodeVerifyFeedBucketTierAData(
  args: VerifyFeedBucketTierAArgs,
): Buffer {
  const flags = args.flags ?? 0;
  if (
    args.feedId.length !== 32 ||
    isZero32(args.feedId) ||
    !isU16(args.twapVersion) ||
    !isU16(args.bucketSpanSlots) ||
    args.bucketSpanSlots === 0 ||
    args.expectedBucketStartSlot < 0n ||
    args.expectedBucketStartSlot > U64_MAX ||
    args.expectedBucketStartSlot % BigInt(args.bucketSpanSlots) !== 0n ||
    args.clockSlot < args.expectedBucketStartSlot ||
    args.clockSlot > U64_MAX ||
    !isU16(args.maxBucketAgeSlots) ||
    args.maxBucketAgeSlots === 0 ||
    !Number.isInteger(args.minSourceCount) ||
    args.minSourceCount <= 0 ||
    args.minSourceCount > MAX_TWAP_AGGREGATION_SOURCES ||
    !isU16(args.minCoverageRatioBps) ||
    args.minCoverageRatioBps === 0 ||
    args.minCoverageRatioBps > 10_000 ||
    !isU16(args.maxConfidenceBps) ||
    args.maxConfidenceBps === 0 ||
    args.maxConfidenceBps > 10_000 ||
    !isU16(args.maxDispersionBps) ||
    args.maxDispersionBps === 0 ||
    args.maxDispersionBps > 10_000 ||
    args.minDepthTo50BpsWindow <= 0n ||
    args.minDepthTo50BpsWindow > U128_MAX ||
    args.minManipulationCostFloorWindow <= 0n ||
    args.minManipulationCostFloorWindow > U128_MAX ||
    args.expectedFeedConfigRevision <= 0n ||
    args.expectedFeedConfigRevision > U64_MAX ||
    args.expectedFeedBucketRevision <= 0n ||
    args.expectedFeedBucketRevision > U64_MAX ||
    args.expectedSourceSetRevision <= 0n ||
    args.expectedSourceSetRevision > U64_MAX ||
    args.expectedSourcingPlanHash.length !== 32 ||
    isZero32(args.expectedSourcingPlanHash) ||
    args.expectedCorrelationMaskHash.length !== 32 ||
    isZero32(args.expectedCorrelationMaskHash) ||
    args.expectedAnchorPolicyHash.length !== 32 ||
    isZero32(args.expectedAnchorPolicyHash) ||
    args.expectedNativeExceptionHash.length !== 32 ||
    (!isZero32(args.expectedNativeExceptionHash) &&
      (flags & VerifyFlags.AllowNativeException) === 0) ||
    (isZero32(args.expectedNativeExceptionHash) &&
      (flags & VerifyFlags.AllowNativeException) !== 0) ||
    !Number.isInteger(flags) ||
    (flags & ~VerifyFlags.AllowNativeException) !== 0
  ) {
    throw new Error("InvalidVerifyFeedBucketTierAArgs");
  }
  const out = Buffer.alloc(1 + VERIFY_FEED_BUCKET_TIER_A_LEN);
  let offset = 0;
  out[offset] = VERIFY_FEED_BUCKET_TIER_A_TAG;
  offset += 1;
  offset = putBytes(out, offset, args.feedId);
  out.writeUInt16LE(args.twapVersion, offset);
  offset += 2;
  out.writeUInt16LE(args.bucketSpanSlots, offset);
  offset += 2;
  out.writeBigUInt64LE(args.expectedBucketStartSlot, offset);
  offset += 8;
  out.writeBigUInt64LE(args.clockSlot, offset);
  offset += 8;
  out.writeUInt16LE(args.maxBucketAgeSlots, offset);
  offset += 2;
  out.writeUInt8(args.minSourceCount, offset);
  offset += 1;
  out.writeUInt16LE(args.minCoverageRatioBps, offset);
  offset += 2;
  out.writeUInt16LE(args.maxConfidenceBps, offset);
  offset += 2;
  out.writeUInt16LE(args.maxDispersionBps, offset);
  offset += 2;
  offset = putU128(out, offset, args.minDepthTo50BpsWindow);
  offset = putU128(out, offset, args.minManipulationCostFloorWindow);
  out.writeBigUInt64LE(args.expectedFeedConfigRevision, offset);
  offset += 8;
  out.writeBigUInt64LE(args.expectedFeedBucketRevision, offset);
  offset += 8;
  out.writeBigUInt64LE(args.expectedSourceSetRevision, offset);
  offset += 8;
  offset = putBytes(out, offset, args.expectedSourcingPlanHash);
  offset = putBytes(out, offset, args.expectedCorrelationMaskHash);
  offset = putBytes(out, offset, args.expectedAnchorPolicyHash);
  offset = putBytes(out, offset, args.expectedNativeExceptionHash);
  out[offset] = flags;
  return out;
}

export function encodeVerifyFeedBucketTierAWithOracleAdmissionData(
  args: VerifyFeedBucketTierAWithOracleAdmissionArgs,
): Buffer {
  if (
    args.expectedOracleParityReportHash.length !== 32 ||
    isZero32(args.expectedOracleParityReportHash) ||
    args.expectedOracleParityProofHash.length !== 32 ||
    isZero32(args.expectedOracleParityProofHash) ||
    args.expectedTierAEvidenceBundleHash.length !== 32 ||
    isZero32(args.expectedTierAEvidenceBundleHash) ||
    args.expectedOracleAdmissionRevision <= 0n ||
    args.expectedOracleAdmissionRevision > U64_MAX
  ) {
    throw new Error("InvalidVerifyFeedBucketTierAWithOracleAdmissionArgs");
  }
  const base = encodeVerifyFeedBucketTierAData(args.tierA);
  const out = Buffer.alloc(
    1 + VERIFY_FEED_BUCKET_TIER_A_WITH_ORACLE_ADMISSION_LEN,
  );
  out[0] = VERIFY_FEED_BUCKET_TIER_A_WITH_ORACLE_ADMISSION_TAG;
  base.copy(out, 1, 1);
  let offset = 1 + VERIFY_FEED_BUCKET_TIER_A_LEN;
  offset = putBytes(out, offset, args.expectedOracleParityReportHash);
  offset = putBytes(out, offset, args.expectedOracleParityProofHash);
  offset = putBytes(out, offset, args.expectedTierAEvidenceBundleHash);
  out.writeBigUInt64LE(args.expectedOracleAdmissionRevision, offset);
  return out;
}

export function createVerifyFeedBucketTierAInstruction(args: {
  feedBucket: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  verify: VerifyFeedBucketTierAArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.feedBucket, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
    ],
    data: encodeVerifyFeedBucketTierAData(args.verify),
  });
}

export function createVerifyFeedBucketTierAWithOracleAdmissionInstruction(args: {
  feedBucket: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  oracleAdmission: PublicKey;
  verify: VerifyFeedBucketTierAWithOracleAdmissionArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.feedBucket, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.oracleAdmission, isSigner: false, isWritable: false },
    ],
    data: encodeVerifyFeedBucketTierAWithOracleAdmissionData(args.verify),
  });
}

export function encodeUpsertOracleAdmissionData(
  args: UpsertOracleAdmissionArgs,
): Buffer {
  if (
    args.feedId.length !== 32 ||
    isZero32(args.feedId) ||
    args.expectedRegistryEpoch <= 0n ||
    args.expectedRegistryEpoch > U64_MAX ||
    args.expectedFeedConfigRevision <= 0n ||
    args.expectedFeedConfigRevision > U64_MAX ||
    args.expectedSourcingPlanHash.length !== 32 ||
    isZero32(args.expectedSourcingPlanHash) ||
    args.oracleParityReportHash.length !== 32 ||
    isZero32(args.oracleParityReportHash) ||
    args.oracleParityProofHash.length !== 32 ||
    isZero32(args.oracleParityProofHash) ||
    args.tierAEvidenceBundleHash.length !== 32 ||
    isZero32(args.tierAEvidenceBundleHash) ||
    args.signerPubkeyHash.length !== 32 ||
    isZero32(args.signerPubkeyHash) ||
    args.reportSlot < 0n ||
    args.reportSlot > U64_MAX ||
    args.validUntilSlot < args.reportSlot ||
    args.validUntilSlot > U64_MAX ||
    args.expectedPrevRevision < 0n ||
    args.expectedPrevRevision > U64_MAX ||
    args.expectedNewRevision <= 0n ||
    args.expectedNewRevision > U64_MAX ||
    args.expectedNewRevision !== args.expectedPrevRevision + 1n ||
    !Number.isInteger(args.status) ||
    (args.status !== OracleAdmissionStatus.Active &&
      args.status !== OracleAdmissionStatus.Revoked)
  ) {
    throw new Error("InvalidUpsertOracleAdmissionArgs");
  }
  const out = Buffer.alloc(1 + UPSERT_ORACLE_ADMISSION_LEN);
  let offset = 0;
  out[offset] = UPSERT_ORACLE_ADMISSION_TAG;
  offset += 1;
  offset = putBytes(out, offset, args.feedId);
  out.writeBigUInt64LE(args.expectedRegistryEpoch, offset);
  offset += 8;
  out.writeBigUInt64LE(args.expectedFeedConfigRevision, offset);
  offset += 8;
  offset = putBytes(out, offset, args.expectedSourcingPlanHash);
  offset = putBytes(out, offset, args.oracleParityReportHash);
  offset = putBytes(out, offset, args.oracleParityProofHash);
  offset = putBytes(out, offset, args.tierAEvidenceBundleHash);
  offset = putBytes(out, offset, args.signerPubkeyHash);
  out.writeBigUInt64LE(args.reportSlot, offset);
  offset += 8;
  out.writeBigUInt64LE(args.validUntilSlot, offset);
  offset += 8;
  out.writeBigUInt64LE(args.expectedPrevRevision, offset);
  offset += 8;
  out.writeBigUInt64LE(args.expectedNewRevision, offset);
  offset += 8;
  out[offset] = args.status;
  return out;
}

export function createUpsertOracleAdmissionInstruction(args: {
  payer: PublicKey;
  authority: PublicKey;
  registry: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  oracleAdmission: PublicKey;
  upsert: UpsertOracleAdmissionArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.authority, isSigner: true, isWritable: false },
      { pubkey: args.registry, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.oracleAdmission, isSigner: false, isWritable: true },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeUpsertOracleAdmissionData(args.upsert),
  });
}

export function encodeRefreshSourceRingFromCpmmData(
  args: RefreshSourceRingFromCpmmArgs,
): Buffer {
  if (args.feedId.length !== 32 || args.expectedPlanHash.length !== 32) {
    throw new Error("Expected32Bytes");
  }
  if (
    isZero32(args.feedId) ||
    !Number.isInteger(args.sourceIndex) ||
    args.sourceIndex < 0 ||
    args.sourceIndex > 63 ||
    !Number.isInteger(args.ringVersion) ||
    args.ringVersion < 0 ||
    args.ringVersion > 65_535 ||
    !Number.isInteger(args.minSlotGap) ||
    args.minSlotGap < 0 ||
    args.minSlotGap > 65_535 ||
    args.expectedSourceConfigRevision <= 0n ||
    args.expectedSourceConfigRevision > U64_MAX ||
    args.expectedSourceSetRevision <= 0n ||
    args.expectedSourceSetRevision > U64_MAX ||
    args.expectedPrevNewestSlot < 0n ||
    args.expectedPrevNewestSlot > U64_MAX
  ) {
    throw new Error("InvalidRefreshSourceRingFromCpmmArgs");
  }
  const out = Buffer.alloc(1 + REFRESH_SOURCE_RING_FROM_CPMM_LEN);
  let offset = 0;
  out[offset] = REFRESH_SOURCE_RING_FROM_CPMM_TAG;
  offset += 1;
  offset = putBytes(out, offset, args.feedId);
  out[offset] = args.sourceIndex;
  offset += 1;
  out.writeUInt16LE(args.ringVersion, offset);
  offset += 2;
  out.writeUInt16LE(args.minSlotGap, offset);
  offset += 2;
  out.writeBigUInt64LE(args.expectedSourceConfigRevision, offset);
  offset += 8;
  out.writeBigUInt64LE(args.expectedSourceSetRevision, offset);
  offset += 8;
  out.writeBigUInt64LE(args.expectedPrevNewestSlot, offset);
  offset += 8;
  putBytes(out, offset, args.expectedPlanHash);
  return out;
}

export function createRefreshSourceRingFromCpmmInstruction(args: {
  payer: PublicKey;
  sourceRing: PublicKey;
  sourceConfig: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  poolOrMarket: PublicKey;
  ammConfig?: PublicKey;
  refresh: RefreshSourceRingFromCpmmArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  if (args.ammConfig == null) {
    throw new Error("MissingAmmConfig");
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceRing, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.baseVault, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault, isSigner: false, isWritable: false },
      { pubkey: args.poolOrMarket, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshSourceRingFromCpmmData(args.refresh),
  });
}

export function encodeRefreshSourceRingFromPumpSwapData(
  args: RefreshSourceRingFromCpmmArgs,
): Buffer {
  const out = encodeRefreshSourceRingFromCpmmData(args);
  out[0] = REFRESH_SOURCE_RING_FROM_PUMPSWAP_TAG;
  if (out.length !== 1 + REFRESH_SOURCE_RING_FROM_PUMPSWAP_LEN) {
    throw new Error("InvalidRefreshSourceRingFromPumpSwapLength");
  }
  return out;
}

export function createRefreshSourceRingFromPumpSwapInstruction(args: {
  payer: PublicKey;
  sourceRing: PublicKey;
  sourceConfig: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  baseMint: PublicKey;
  quoteMint: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  pool: PublicKey;
  refresh: RefreshSourceRingFromCpmmArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  const [globalConfig] = PublicKey.findProgramAddressSync(
    [Buffer.from("global_config")],
    PUMPSWAP_PROGRAM_ID,
  );
  const [feeConfig] = PublicKey.findProgramAddressSync(
    [Buffer.from("fee_config"), PUMPSWAP_PROGRAM_ID.toBuffer()],
    PUMPSWAP_FEE_PROGRAM_ID,
  );
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceRing, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.baseMint, isSigner: false, isWritable: false },
      { pubkey: args.quoteMint, isSigner: false, isWritable: false },
      { pubkey: args.baseVault, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault, isSigner: false, isWritable: false },
      { pubkey: args.pool, isSigner: false, isWritable: false },
      { pubkey: globalConfig, isSigner: false, isWritable: false },
      { pubkey: feeConfig, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshSourceRingFromPumpSwapData(args.refresh),
  });
}

export interface CpmmComponentSourceRingRefreshTarget {
  sourceRing: PublicKey;
  sourceConfig: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  poolOrMarket: PublicKey;
  refresh: RefreshSourceRingFromCpmmArgs;
}

export interface SourceMembershipProofV1 {
  sourceSetSiblings: readonly Uint8Array[];
  accountsSiblings: readonly Uint8Array[];
}

export interface RefreshClassicAtomicLiteSnapshotV1Args {
  feedId: Uint8Array;
  maxObservationAgeSlots: number;
  expectedPrevSnapshotRevision: bigint;
  expectedNewSnapshotRevision: bigint;
  sourceCount: number;
  expectedSourceSetRevision: bigint;
  expectedPlanHash: Uint8Array;
}

export function encodeRefreshClassicAtomicLiteSnapshotV1Data(
  args: RefreshClassicAtomicLiteSnapshotV1Args,
): Buffer {
  if (
    args.feedId.length !== 32 ||
    args.expectedPlanHash.length !== 32 ||
    isZero32(args.feedId) ||
    isZero32(args.expectedPlanHash) ||
    !Number.isInteger(args.maxObservationAgeSlots) ||
    args.maxObservationAgeSlots < 1 ||
    args.maxObservationAgeSlots > 0xffff ||
    args.expectedPrevSnapshotRevision < 0n ||
    args.expectedPrevSnapshotRevision >= U64_MAX ||
    args.expectedNewSnapshotRevision !== args.expectedPrevSnapshotRevision + 1n ||
    !Number.isInteger(args.sourceCount) ||
    args.sourceCount < 1 ||
    args.sourceCount > 5 ||
    args.expectedSourceSetRevision <= 0n ||
    args.expectedSourceSetRevision > U64_MAX
  ) {
    throw new Error("InvalidRefreshClassicAtomicLiteSnapshotV1Args");
  }
  const out = Buffer.alloc(92);
  let offset = 0;
  out[offset++] = 82;
  offset = putBytes(out, offset, args.feedId);
  out.writeUInt16LE(args.maxObservationAgeSlots, offset); offset += 2;
  out.writeBigUInt64LE(args.expectedPrevSnapshotRevision, offset); offset += 8;
  out.writeBigUInt64LE(args.expectedNewSnapshotRevision, offset); offset += 8;
  out[offset++] = args.sourceCount;
  out.writeBigUInt64LE(args.expectedSourceSetRevision, offset); offset += 8;
  putBytes(out, offset, args.expectedPlanHash);
  return out;
}

export function createRefreshClassicAtomicLiteSnapshotV1Instruction(args: {
  snapshot: PublicKey;
  feedConfig: PublicKey;
  registry: PublicKey;
  sourcingPlan: PublicKey;
  sources: readonly Readonly<{ sourceConfig: PublicKey; sourceRing: PublicKey }>[];
  refresh: RefreshClassicAtomicLiteSnapshotV1Args;
  programId?: PublicKey;
}): TransactionInstruction {
  if (args.sources.length !== args.refresh.sourceCount) {
    throw new Error("InvalidRefreshClassicAtomicLiteSnapshotV1AccountVector");
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.snapshot, isSigner: false, isWritable: true },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.registry, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      ...args.sources.flatMap(({ sourceConfig, sourceRing }) => [
        { pubkey: sourceConfig, isSigner: false, isWritable: false },
        { pubkey: sourceRing, isSigner: false, isWritable: false },
      ]),
    ],
    data: encodeRefreshClassicAtomicLiteSnapshotV1Data(args.refresh),
  });
}

export interface RefreshClassicMixedBoundedSnapshotV1Args extends RefreshClassicAtomicLiteSnapshotV1Args {
  proofs: readonly MimirMixedBoundedProofV1[];
}

function encodeMixedProof(proof: MimirMixedBoundedProofV1): Buffer {
  if (proof.kind === 0 || proof.kind === 4 || proof.kind === 5 || proof.kind === 6) return Buffer.alloc(0);
  const native = proof as Extract<MimirMixedBoundedProofV1, { oraclePubkey: Uint8Array }>;
  const binding = "token2022" in native ? native.token2022 : undefined;
  if (native.kind === 2 && binding) throw new Error("InvalidMixedBoundedProof");
  if (native.oraclePubkey.length !== 32 || isZero32(native.oraclePubkey) ||
      binding && (binding.selectedMint.length !== 32 || isZero32(binding.selectedMint) ||
        typeof binding.selectedBase !== "boolean" || binding.selectedMultiplierQ64 < 1n << 32n ||
        binding.selectedMultiplierQ64 > 1n << 96n)) throw new Error("InvalidMixedBoundedProof");
  const out = Buffer.alloc((native.kind === 1 ? 70 : 80) + (binding ? 49 : 0));
  out.set(native.oraclePubkey); let offset = 32;
  const u64 = (value: bigint) => { out.writeBigUInt64LE(value, offset); offset += 8; };
  const i64 = (value: bigint) => { out.writeBigInt64LE(value, offset); offset += 8; };
  const int128 = (value: bigint, signed = false) => {
    if (value < (signed ? -(1n << 127n) : 0n) || value >= (signed ? 1n << 127n : 1n << 128n))
      throw new Error("InvalidMixedBoundedProof");
    const bits = BigInt.asUintN(128, value); u64(bits & U64_MAX); u64(bits >> 64n);
  };
  if (native.kind === 1) {
    out.writeUInt16LE(native.latestIndex, offset); offset += 2;
    u64(native.oldTimestamp); i64(native.oldCumulative); u64(native.latestTimestamp); i64(native.latestCumulative);
    out.writeInt32LE(native.currentTick, offset); offset += 4;
  } else {
    u64(native.oldTimestamp); u64(native.newTimestamp);
    if (native.kind === 2) { int128(native.selectedOldCumulative); int128(native.selectedNewCumulative); }
    else { int128(native.oldCumulativeBin, true); int128(native.newCumulativeBin, true); }
  }
  if (binding) { out.set(binding.selectedMint, offset); offset += 32; out[offset++] = Number(binding.selectedBase); int128(binding.selectedMultiplierQ64); }
  return out;
}

export function encodeRefreshClassicMixedBoundedSnapshotV1Data(args: RefreshClassicMixedBoundedSnapshotV1Args): Buffer {
  const header = encodeRefreshClassicAtomicLiteSnapshotV1Data(args); header[0] = 83;
  if (args.proofs.length !== args.sourceCount) throw new Error("InvalidMixedBoundedProofCount");
  return Buffer.concat([header, ...args.proofs.map(proof => {
    if (![0, 1, 2, 3, 4, 5, 6].includes(proof.kind)) throw new Error("InvalidMixedBoundedProofKind");
    const payload = encodeMixedProof(proof), entry = Buffer.alloc(3);
    entry[0] = proof.kind; entry.writeUInt16LE(payload.length, 1); return Buffer.concat([entry, payload]);
  })]);
}

/** Strict wire decoder. Adapter-version matching is checked against the authenticated source cohort. */
export function decodeRefreshClassicMixedBoundedSnapshotV1Data(input: Uint8Array): RefreshClassicMixedBoundedSnapshotV1Args {
  const data = Buffer.from(input);
  const invalid = (): never => { throw new Error("InvalidMixedBoundedInstructionData"); };
  if (data.length < 92 || data[0] !== 83) invalid();
  const header: RefreshClassicAtomicLiteSnapshotV1Args = { feedId: data.subarray(1, 33), maxObservationAgeSlots: data.readUInt16LE(33),
    expectedPrevSnapshotRevision: data.readBigUInt64LE(35), expectedNewSnapshotRevision: data.readBigUInt64LE(43),
    sourceCount: data[51]!, expectedSourceSetRevision: data.readBigUInt64LE(52), expectedPlanHash: data.subarray(60, 92) };
  encodeRefreshClassicAtomicLiteSnapshotV1Data(header);
  const proofs: MimirMixedBoundedProofV1[] = []; let offset = 92;
  for (let index = 0; index < header.sourceCount; index++) {
    if (offset + 3 > data.length) invalid();
    const kind = data[offset]!, length = data.readUInt16LE(offset + 1); offset += 3;
    if (offset + length > data.length || ![0, 1, 2, 3, 4, 5, 6].includes(kind) ||
        (kind === 0 || kind === 4 || kind === 5 || kind === 6 ? length !== 0 : kind === 1 ? ![70, 119].includes(length) :
          kind === 2 ? length !== 80 : ![80, 129].includes(length))) invalid();
    const payload = data.subarray(offset, offset + length); offset += length;
    if (kind === 0 || kind === 4 || kind === 5 || kind === 6) { proofs.push({ kind }); continue; }
    let cursor = 32;
    const u64 = () => { const value = payload.readBigUInt64LE(cursor); cursor += 8; return value; };
    const i64 = () => { const value = payload.readBigInt64LE(cursor); cursor += 8; return value; };
    const int128 = (signed = false) => { const value = u64() | u64() << 64n; return signed ? BigInt.asIntN(128, value) : value; };
    const oraclePubkey = Uint8Array.from(payload.subarray(0, 32));
    let proof: Extract<MimirMixedBoundedProofV1, { oraclePubkey: Uint8Array }>;
    if (kind === 1) {
      const latestIndex = payload.readUInt16LE(cursor); cursor += 2;
      const oldTimestamp = u64(), oldCumulative = i64(), latestTimestamp = u64(), latestCumulative = i64();
      const currentTick = payload.readInt32LE(cursor); cursor += 4;
      proof = { kind, oraclePubkey, latestIndex, oldTimestamp, oldCumulative, latestTimestamp, latestCumulative, currentTick };
    } else {
      const oldTimestamp = u64(), newTimestamp = u64();
      proof = kind === 2 ? { kind, oraclePubkey, oldTimestamp, newTimestamp, selectedOldCumulative: int128(), selectedNewCumulative: int128() }
        : { kind: 3, oraclePubkey, oldTimestamp, newTimestamp, oldCumulativeBin: int128(true), newCumulativeBin: int128(true) };
    }
    if (cursor < length) {
      if (proof.kind === 2) return invalid();
      const selectedMint = Uint8Array.from(payload.subarray(cursor, cursor + 32)); cursor += 32;
      const selectedBase = payload[cursor++]; if (selectedBase !== 0 && selectedBase !== 1) invalid();
      proof = { ...proof, token2022: { selectedMint, selectedBase: selectedBase === 1, selectedMultiplierQ64: int128() } };
    }
    if (cursor !== length) invalid();
    encodeMixedProof(proof); proofs.push(proof);
  }
  if (offset !== data.length) invalid();
  return { ...header, proofs };
}

export function createRefreshClassicMixedBoundedSnapshotV1Instruction(args: {
  snapshot: PublicKey; feedConfig: PublicKey; registry: PublicKey; sourcingPlan: PublicKey;
  sources: readonly Readonly<{ sourceConfig: PublicKey; sourceRing: PublicKey;
    quiet?: Readonly<{ temporalModule: PublicKey; sourceProgram: PublicKey; sourceProgramData: PublicKey }> }>[];
  refresh: RefreshClassicMixedBoundedSnapshotV1Args; programId?: PublicKey;
}): TransactionInstruction {
  if (args.sources.length !== args.refresh.sourceCount || args.sources.some((source, index) =>
      Boolean(source.quiet) !== [4, 5, 6].includes(args.refresh.proofs[index]?.kind ?? -1)))
    throw new Error("InvalidMixedBoundedAccountVector");
  const read = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: false });
  return new TransactionInstruction({ programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [{ pubkey: args.snapshot, isSigner: false, isWritable: true }, read(args.feedConfig), read(args.registry), read(args.sourcingPlan),
      read(new PublicKey("Sysvar1nstructions1111111111111111111111111")),
      ...args.sources.flatMap(source => [read(source.sourceConfig), read(source.sourceRing)]),
      ...args.sources.flatMap(source => source.quiet ? [read(source.quiet.temporalModule), read(source.quiet.sourceProgram), read(source.quiet.sourceProgramData)] : [])],
    data: encodeRefreshClassicMixedBoundedSnapshotV1Data(args.refresh) });
}

export function encodeRefreshSourceRingV1Data(args: {
  refresh: RefreshSourceRingFromCpmmArgs;
  membershipProof: SourceMembershipProofV1;
}): Buffer {
  const siblings = [
    ...args.membershipProof.sourceSetSiblings,
    ...args.membershipProof.accountsSiblings,
  ];
  if (
    args.membershipProof.sourceSetSiblings.length !== SOURCE_MEMBERSHIP_PROOF_DEPTH_V1 ||
    args.membershipProof.accountsSiblings.length !== SOURCE_MEMBERSHIP_PROOF_DEPTH_V1 ||
    siblings.some((sibling) => sibling.length !== 32)
  ) {
    throw new Error("InvalidSourceMembershipProofV1");
  }
  const out = Buffer.concat([
    Buffer.from([REFRESH_SOURCE_RING_V1_TAG]),
    encodeRefreshSourceRingFromCpmmData(args.refresh).subarray(1),
    ...siblings.map((sibling) => Buffer.from(sibling)),
  ]);
  if (out.length !== 1 + REFRESH_SOURCE_RING_V1_LEN) {
    throw new Error("InvalidRefreshSourceRingV1Length");
  }
  return out;
}

const TAG_77_ADAPTER_ACCOUNT_COUNTS: Readonly<Record<number, readonly number[]>> = {
  [SourceAdapterType.OrcaWhirlpool]: [4, 7],
  [SourceAdapterType.RaydiumClmm]: [4, 7],
  [SourceAdapterType.RaydiumCpmm]: [4, 5],
  [SourceAdapterType.MeteoraDlmm]: [4, 5, 6, 7],
  [SourceAdapterType.RaydiumAmmV4]: [6],
  [SourceAdapterType.PumpSwap]: [7],
  [SourceAdapterType.MeteoraDammV2]: [3],
};

function tag77AdapterAccountCounts(
  adapterType: number,
  adapterVersion: number,
): readonly number[] | undefined {
  if (adapterType === SourceAdapterType.RaydiumClmm) {
    return adapterVersion === VERSION_V0 ? [4, 7, 8] : adapterVersion === VERSION_V1 ? [8, 9] : undefined;
  }
  if (adapterType === SourceAdapterType.MeteoraDlmm) {
    return adapterVersion === VERSION_V0 ? TAG_77_ADAPTER_ACCOUNT_COUNTS[adapterType]
      : adapterVersion === VERSION_V1 ? TAG_77_ADAPTER_ACCOUNT_COUNTS[adapterType]!.map((count) => count + 1) : undefined;
  }
  return adapterVersion === VERSION_V0
    ? TAG_77_ADAPTER_ACCOUNT_COUNTS[adapterType]
    : undefined;
}

export function createRefreshSourceRingV1Instruction(args: {
  payer: PublicKey;
  sourceRing: PublicKey;
  sourceConfig: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  registry: PublicKey;
  adapterType: number;
  adapterVersion: number;
  /** Canonical adapter roles only; the SDK appends the System program. */
  adapterAccounts: readonly PublicKey[];
  sourceTemporalRoles?: Readonly<{ module: PublicKey; sourceProgram: PublicKey; sourceProgramData: PublicKey }>;
  refresh: RefreshSourceRingFromCpmmArgs;
  membershipProof: SourceMembershipProofV1;
  programId?: PublicKey;
}): TransactionInstruction {
  const adapterVersion = args.adapterVersion;
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  if (!sourceAdapterSupportsVersion(args.adapterType, adapterVersion)) {
    throw new Error("UnsupportedSourceAdapterType");
  }
  const allowedCounts = tag77AdapterAccountCounts(args.adapterType, adapterVersion);
  if (!allowedCounts?.includes(args.adapterAccounts.length)) {
    throw new Error("InvalidRefreshSourceRingV1AccountVector");
  }
  if (args.sourceTemporalRoles) {
    const roles = args.sourceTemporalRoles;
    if (args.adapterType === SourceAdapterType.MeteoraDammV2 && adapterVersion === VERSION_V0) {
      const canonicalModules = [1, 3].map(version => findSourceTemporalPda(args.refresh.feedId, args.refresh.sourceIndex, version, programId)[0]);
      if (!canonicalModules.some(module => roles.module.equals(module)) || args.adapterAccounts.length !== 3 || !roles.sourceProgram.equals(CANONICAL_METEORA_DAMM_V2_PROGRAM_ID) ||
          roles.sourceProgramData.toBase58() !== "AUh8bm2XsMfex3KjYGcM3G4uBqUNSDw6HEhWaWMYnyPH" ||
          new Set([args.payer, args.sourceRing, args.sourceConfig, args.feedConfig, args.sourcingPlan, args.registry,
            ...args.adapterAccounts, roles.module, roles.sourceProgram, roles.sourceProgramData, SYSTEM_PROGRAM_ID]
            .map((key) => key.toBase58())).size !== 13) {
        throw new Error("InvalidSourceTemporalAccountVector");
      }
    } else if (args.adapterType === SourceAdapterType.RaydiumCpmm && adapterVersion === VERSION_V0) {
      const [canonicalModule] = findSourceTemporalPda(args.refresh.feedId, args.refresh.sourceIndex, 2, programId);
      const outerRoles = [args.payer, args.sourceRing, args.sourceConfig, args.feedConfig, args.sourcingPlan,
        args.registry, ...args.adapterAccounts, SYSTEM_PROGRAM_ID, roles.module, roles.sourceProgram,
        roles.sourceProgramData];
      if (args.adapterAccounts.length !== 5 || !roles.module.equals(canonicalModule) ||
          roles.sourceProgram.toBase58() !== "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C" ||
          roles.sourceProgramData.toBase58() !== "DMawCQzbgNTmbzaESc7o6pvL1KAeetY8zA7jNpzntHhU" ||
          new Set(outerRoles.map((key) => key.toBase58())).size !== 15) {
        throw new Error("InvalidSourceTemporalAccountVector");
      }
    } else {
      throw new Error("InvalidSourceTemporalAccountVector");
    }
  }
  const [canonicalRegistry] = findOracleRegistryPda(0, programId);
  if (!args.registry.equals(canonicalRegistry)) throw new Error("InvalidRegistryAddress");
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceRing, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.registry, isSigner: false, isWritable: false },
      ...args.adapterAccounts.map((pubkey) => ({
        pubkey,
        isSigner: false,
        isWritable: false,
      })),
      ...(args.sourceTemporalRoles !== undefined && args.adapterType === SourceAdapterType.RaydiumCpmm
        ? [{ pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false }] : []),
      ...(args.sourceTemporalRoles === undefined ? [] : [
        { pubkey: args.sourceTemporalRoles.module, isSigner: false, isWritable: true },
        { pubkey: args.sourceTemporalRoles.sourceProgram, isSigner: false, isWritable: false },
        { pubkey: args.sourceTemporalRoles.sourceProgramData, isSigner: false, isWritable: false },
      ]),
      ...(args.sourceTemporalRoles === undefined || args.adapterType === SourceAdapterType.MeteoraDammV2
        ? [{ pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false }] : []),
    ],
    data: encodeRefreshSourceRingV1Data({
      refresh: args.refresh,
      membershipProof: args.membershipProof,
    }),
  });
}

function validateCpmmComponentSourceRingRefreshTargets(
  sources: readonly CpmmComponentSourceRingRefreshTarget[],
): void {
  if (sources.length < 2 || sources.length > MAX_COMPOSITE_COMPONENTS) {
    throw new Error("InvalidCpmmComponentSourceRingRefreshCount");
  }
  const sourceRingSet = new Set<string>();
  const sourceConfigSet = new Set<string>();
  const refreshKeySet = new Set<string>();
  for (const source of sources) {
    encodeRefreshSourceRingFromCpmmData(source.refresh);
    const sourceRingKey = source.sourceRing.toBase58();
    const sourceConfigKey = source.sourceConfig.toBase58();
    const refreshKey = `${Buffer.from(source.refresh.feedId).toString("hex")}:${source.refresh.sourceIndex}`;
    if (sourceRingSet.has(sourceRingKey)) {
      throw new Error("InvalidCpmmComponentSourceRingDuplicateRing");
    }
    if (sourceConfigSet.has(sourceConfigKey) || refreshKeySet.has(refreshKey)) {
      throw new Error("InvalidCpmmComponentSourceRingDuplicateSource");
    }
    sourceRingSet.add(sourceRingKey);
    sourceConfigSet.add(sourceConfigKey);
    refreshKeySet.add(refreshKey);
  }
}

function encodeRefreshCpmmComponentSourceRingsData(args: {
  sources: readonly CpmmComponentSourceRingRefreshTarget[];
  tag: number;
  expectedLen: number;
  invalidLengthError: string;
}): Buffer {
  validateCpmmComponentSourceRingRefreshTargets(args.sources);
  const out = Buffer.concat([
    Buffer.from([args.tag]),
    ...args.sources.map((source) =>
      encodeRefreshSourceRingFromCpmmData(source.refresh).subarray(1),
    ),
  ]);
  if (out.length !== 1 + args.expectedLen) {
    throw new Error(args.invalidLengthError);
  }
  return out;
}

function createRefreshCpmmComponentSourceRingsInstructionInternal(args: {
  payer: PublicKey;
  sources: readonly CpmmComponentSourceRingRefreshTarget[];
  programId?: PublicKey;
  tag: number;
  expectedLen: number;
  invalidLengthError: string;
}): TransactionInstruction {
  validateCpmmComponentSourceRingRefreshTargets(args.sources);
  const keys: AccountMeta[] = [
    { pubkey: args.payer, isSigner: true, isWritable: true },
  ];
  for (const source of args.sources) {
    keys.push({ pubkey: source.sourceRing, isSigner: false, isWritable: true });
    keys.push({ pubkey: source.sourceConfig, isSigner: false, isWritable: false });
    keys.push({ pubkey: source.feedConfig, isSigner: false, isWritable: false });
    keys.push({ pubkey: source.sourcingPlan, isSigner: false, isWritable: false });
    keys.push({ pubkey: source.baseVault, isSigner: false, isWritable: false });
    keys.push({ pubkey: source.quoteVault, isSigner: false, isWritable: false });
    keys.push({ pubkey: source.poolOrMarket, isSigner: false, isWritable: false });
  }
  keys.push({ pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false });
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys,
    data: encodeRefreshCpmmComponentSourceRingsData({
      sources: args.sources,
      tag: args.tag,
      expectedLen: args.expectedLen,
      invalidLengthError: args.invalidLengthError,
    }),
  });
}

export function encodeRefreshTwoCpmmComponentSourceRingsData(args: {
  sources: readonly [
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
  ];
}): Buffer {
  return encodeRefreshCpmmComponentSourceRingsData({
    sources: args.sources,
    tag: REFRESH_TWO_CPMM_COMPONENT_SOURCE_RINGS_TAG,
    expectedLen: REFRESH_TWO_CPMM_COMPONENT_SOURCE_RINGS_LEN,
    invalidLengthError: "InvalidRefreshTwoCpmmComponentSourceRingsLength",
  });
}

export function createRefreshTwoCpmmComponentSourceRingsInstruction(args: {
  payer: PublicKey;
  sources: readonly [
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
  ];
  programId?: PublicKey;
}): TransactionInstruction {
  return createRefreshCpmmComponentSourceRingsInstructionInternal({
    payer: args.payer,
    sources: args.sources,
    programId: args.programId,
    tag: REFRESH_TWO_CPMM_COMPONENT_SOURCE_RINGS_TAG,
    expectedLen: REFRESH_TWO_CPMM_COMPONENT_SOURCE_RINGS_LEN,
    invalidLengthError: "InvalidRefreshTwoCpmmComponentSourceRingsLength",
  });
}

export function encodeRefreshThreeCpmmComponentSourceRingsData(args: {
  sources: readonly [
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
  ];
}): Buffer {
  return encodeRefreshCpmmComponentSourceRingsData({
    sources: args.sources,
    tag: REFRESH_THREE_CPMM_COMPONENT_SOURCE_RINGS_TAG,
    expectedLen: REFRESH_THREE_CPMM_COMPONENT_SOURCE_RINGS_LEN,
    invalidLengthError: "InvalidRefreshThreeCpmmComponentSourceRingsLength",
  });
}

export function createRefreshThreeCpmmComponentSourceRingsInstruction(args: {
  payer: PublicKey;
  sources: readonly [
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
  ];
  programId?: PublicKey;
}): TransactionInstruction {
  return createRefreshCpmmComponentSourceRingsInstructionInternal({
    payer: args.payer,
    sources: args.sources,
    programId: args.programId,
    tag: REFRESH_THREE_CPMM_COMPONENT_SOURCE_RINGS_TAG,
    expectedLen: REFRESH_THREE_CPMM_COMPONENT_SOURCE_RINGS_LEN,
    invalidLengthError: "InvalidRefreshThreeCpmmComponentSourceRingsLength",
  });
}

export function encodeRefreshFourCpmmComponentSourceRingsData(args: {
  sources: readonly [
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
  ];
}): Buffer {
  return encodeRefreshCpmmComponentSourceRingsData({
    sources: args.sources,
    tag: REFRESH_FOUR_CPMM_COMPONENT_SOURCE_RINGS_TAG,
    expectedLen: REFRESH_FOUR_CPMM_COMPONENT_SOURCE_RINGS_LEN,
    invalidLengthError: "InvalidRefreshFourCpmmComponentSourceRingsLength",
  });
}

export function createRefreshFourCpmmComponentSourceRingsInstruction(args: {
  payer: PublicKey;
  sources: readonly [
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
  ];
  programId?: PublicKey;
}): TransactionInstruction {
  return createRefreshCpmmComponentSourceRingsInstructionInternal({
    payer: args.payer,
    sources: args.sources,
    programId: args.programId,
    tag: REFRESH_FOUR_CPMM_COMPONENT_SOURCE_RINGS_TAG,
    expectedLen: REFRESH_FOUR_CPMM_COMPONENT_SOURCE_RINGS_LEN,
    invalidLengthError: "InvalidRefreshFourCpmmComponentSourceRingsLength",
  });
}

export function encodeRefreshFiveCpmmComponentSourceRingsData(args: {
  sources: readonly [
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
  ];
}): Buffer {
  return encodeRefreshCpmmComponentSourceRingsData({
    sources: args.sources,
    tag: REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_TAG,
    expectedLen: REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_LEN,
    invalidLengthError: "InvalidRefreshFiveCpmmComponentSourceRingsLength",
  });
}

export function createRefreshFiveCpmmComponentSourceRingsInstruction(args: {
  payer: PublicKey;
  sources: readonly [
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
  ];
  programId?: PublicKey;
}): TransactionInstruction {
  return createRefreshCpmmComponentSourceRingsInstructionInternal({
    payer: args.payer,
    sources: args.sources,
    programId: args.programId,
    tag: REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_TAG,
    expectedLen: REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_LEN,
    invalidLengthError: "InvalidRefreshFiveCpmmComponentSourceRingsLength",
  });
}

export function encodeRefreshFiveCpmmComponentSourceRingsAndCompositeSnapshotV1Data(args: {
  sources: readonly [
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
    CpmmComponentSourceRingRefreshTarget,
  ];
  refresh: RefreshCompositeSnapshotV1Args;
}): Buffer {
  validateCpmmComponentSourceRingRefreshTargets(args.sources);
  if (args.refresh.componentCount !== args.sources.length) {
    throw new Error("InvalidCompositeComponentCount");
  }
  const out = Buffer.concat([
    Buffer.from([
      REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_AND_COMPOSITE_SNAPSHOT_V1_TAG,
    ]),
    ...args.sources.map((source) =>
      encodeRefreshSourceRingFromCpmmData(source.refresh).subarray(1),
    ),
    encodeRefreshCompositeSnapshotV1Data(args.refresh).subarray(1),
  ]);
  if (
    out.length !==
    1 + REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_AND_COMPOSITE_SNAPSHOT_V1_LEN
  ) {
    throw new Error(
      "InvalidRefreshFiveCpmmComponentSourceRingsAndCompositeSnapshotV1Length",
    );
  }
  return out;
}

export function createRefreshCpmmComponentSourceRingsInstruction(args: {
  payer: PublicKey;
  sources: readonly CpmmComponentSourceRingRefreshTarget[];
  programId?: PublicKey;
}): TransactionInstruction {
  switch (args.sources.length) {
    case 2:
      return createRefreshTwoCpmmComponentSourceRingsInstruction({
        payer: args.payer,
        sources: args.sources as [
          CpmmComponentSourceRingRefreshTarget,
          CpmmComponentSourceRingRefreshTarget,
        ],
        programId: args.programId,
      });
    case 3:
      return createRefreshThreeCpmmComponentSourceRingsInstruction({
        payer: args.payer,
        sources: args.sources as [
          CpmmComponentSourceRingRefreshTarget,
          CpmmComponentSourceRingRefreshTarget,
          CpmmComponentSourceRingRefreshTarget,
        ],
        programId: args.programId,
      });
    case 4:
      return createRefreshFourCpmmComponentSourceRingsInstruction({
        payer: args.payer,
        sources: args.sources as [
          CpmmComponentSourceRingRefreshTarget,
          CpmmComponentSourceRingRefreshTarget,
          CpmmComponentSourceRingRefreshTarget,
          CpmmComponentSourceRingRefreshTarget,
        ],
        programId: args.programId,
      });
    case 5:
      return createRefreshFiveCpmmComponentSourceRingsInstruction({
        payer: args.payer,
        sources: args.sources as [
          CpmmComponentSourceRingRefreshTarget,
          CpmmComponentSourceRingRefreshTarget,
          CpmmComponentSourceRingRefreshTarget,
          CpmmComponentSourceRingRefreshTarget,
          CpmmComponentSourceRingRefreshTarget,
        ],
        programId: args.programId,
      });
    default:
      throw new Error("InvalidCpmmComponentSourceRingRefreshCount");
  }
}

export function createRefreshFiveCpmmComponentSourceRingsAndCompositeSnapshotV1Instruction(
  args: {
    payer: PublicKey;
    feedFeeVault?: PublicKey;
    config: CompositeFeedConfigHeader;
    refresh: RefreshCompositeSnapshotV1Args;
    compositeFeedConfig?: PublicKey;
    compositeSnapshot?: PublicKey;
    sources: readonly [
      CpmmComponentSourceRingRefreshTarget,
      CpmmComponentSourceRingRefreshTarget,
      CpmmComponentSourceRingRefreshTarget,
      CpmmComponentSourceRingRefreshTarget,
      CpmmComponentSourceRingRefreshTarget,
    ];
    solUsdConversion?: {
      sourceConfig?: PublicKey;
      snapshot: PublicKey;
    };
    systemProgram?: PublicKey;
    programId?: PublicKey;
  },
): TransactionInstruction {
  validateCpmmComponentSourceRingRefreshTargets(args.sources);
  if (
    args.sources.length !== 5 ||
    args.config.componentCount !== args.refresh.componentCount ||
    !sameBytes(args.config.compositeFeedId, args.refresh.compositeFeedId) ||
    args.refresh.componentCount !== 5
  ) {
    throw new Error("InvalidCompositeComponentCount");
  }
  for (let index = 0; index < args.sources.length; index += 1) {
    const component = args.config.components[index];
    const source = args.sources[index];
    if (
      !sameBytes(component.feedId, source.refresh.feedId) ||
      !new PublicKey(component.sourceConfig).equals(source.sourceConfig)
    ) {
      throw new Error("InvalidCompositeComponent");
    }
  }
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  const [compositeSnapshot] = findCompositeSnapshotPda(
    args.refresh.compositeFeedId,
    programId,
  );
  const [compositeFeedConfig] = findCompositeFeedConfigPda(
    args.refresh.compositeFeedId,
    programId,
  );
  const [feedFeeVault] = findFeedFeeVaultPda(args.refresh.compositeFeedId, programId);
  if (
    args.compositeFeedConfig != null &&
    !args.compositeFeedConfig.equals(compositeFeedConfig)
  ) {
    throw new Error("InvalidCompositeFeedConfig");
  }
  if (
    args.compositeSnapshot != null &&
    !args.compositeSnapshot.equals(compositeSnapshot)
  ) {
    throw new Error("InvalidCompositeSnapshot");
  }
  if (args.feedFeeVault != null && !args.feedFeeVault.equals(feedFeeVault)) {
    throw new Error("InvalidFeedFeeVault");
  }
  if (!isZero32(args.config.solConversionSourceConfig)) {
    if (args.solUsdConversion == null) {
      throw new Error("InvalidCompositeSolConversionSnapshot");
    }
    const expectedSolSourceConfig = new PublicKey(
      args.config.solConversionSourceConfig,
    );
    const solSourceConfig =
      args.solUsdConversion.sourceConfig ?? expectedSolSourceConfig;
    const solFeedId = deriveCanonicalMintPairFeedId(
      MIMIR_SOL_MINT,
      new PublicKey(args.config.quoteMint),
    );
    const [expectedSolSnapshot] = findFeedSnapshotPda(solFeedId, programId);
    if (!solSourceConfig.equals(expectedSolSourceConfig)) {
      throw new Error("InvalidCompositeSolConversionSourceConfig");
    }
    if (!args.solUsdConversion.snapshot.equals(expectedSolSnapshot)) {
      throw new Error("InvalidCompositeSolConversionSourceConfig");
    }
  } else if (args.solUsdConversion != null) {
    throw new Error("InvalidCompositeSolConversionSourceConfig");
  }

  const keys: AccountMeta[] = [
    { pubkey: args.payer, isSigner: true, isWritable: true },
    { pubkey: compositeSnapshot, isSigner: false, isWritable: true },
    { pubkey: compositeFeedConfig, isSigner: false, isWritable: false },
    { pubkey: feedFeeVault, isSigner: false, isWritable: true },
    {
      pubkey: args.systemProgram ?? SYSTEM_PROGRAM_ID,
      isSigner: false,
      isWritable: false,
    },
  ];
  for (const source of args.sources) {
    keys.push({ pubkey: source.sourceRing, isSigner: false, isWritable: true });
    keys.push({ pubkey: source.sourceConfig, isSigner: false, isWritable: false });
    keys.push({ pubkey: source.feedConfig, isSigner: false, isWritable: false });
    keys.push({ pubkey: source.sourcingPlan, isSigner: false, isWritable: false });
    keys.push({ pubkey: source.baseVault, isSigner: false, isWritable: false });
    keys.push({ pubkey: source.quoteVault, isSigner: false, isWritable: false });
    keys.push({ pubkey: source.poolOrMarket, isSigner: false, isWritable: false });
  }
  if (args.solUsdConversion != null) {
    keys.push({
      pubkey:
        args.solUsdConversion.sourceConfig ??
        new PublicKey(args.config.solConversionSourceConfig),
      isSigner: false,
      isWritable: false,
    });
    keys.push({
      pubkey: args.solUsdConversion.snapshot,
      isSigner: false,
      isWritable: false,
    });
  }

  return new TransactionInstruction({
    programId,
    keys,
    data: encodeRefreshFiveCpmmComponentSourceRingsAndCompositeSnapshotV1Data({
      sources: args.sources,
      refresh: args.refresh,
    }),
  });
}

export function encodeRefreshSourceRingFromOrcaWhirlpoolData(
  args: RefreshSourceRingFromCpmmArgs,
): Buffer {
  const refresh = encodeRefreshSourceRingFromCpmmData(args).subarray(1);
  const out = Buffer.concat([
    Buffer.from([REFRESH_SOURCE_RING_FROM_ORCA_WHIRLPOOL_TAG]),
    refresh,
  ]);
  if (out.length !== 1 + REFRESH_SOURCE_RING_FROM_ORCA_WHIRLPOOL_LEN) {
    throw new Error("InvalidRefreshSourceRingFromOrcaWhirlpoolLength");
  }
  return out;
}

export function createRefreshSourceRingFromOrcaWhirlpoolInstruction(args: {
  payer: PublicKey;
  sourceRing: PublicKey;
  sourceConfig: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  whirlpool: PublicKey;
  whirlpoolsConfig: PublicKey;
  refresh: RefreshSourceRingFromCpmmArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceRing, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.baseVault, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault, isSigner: false, isWritable: false },
      { pubkey: args.whirlpool, isSigner: false, isWritable: false },
      { pubkey: args.whirlpoolsConfig, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshSourceRingFromOrcaWhirlpoolData(args.refresh),
  });
}

export function createRefreshSourceRingFromOrcaWhirlpoolRouteableInstruction(args: {
  payer: PublicKey;
  sourceRing: PublicKey;
  sourceConfig: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  whirlpool: PublicKey;
  whirlpoolsConfig: PublicKey;
  lowerTickArray: PublicKey;
  activeTickArray: PublicKey;
  upperTickArray: PublicKey;
  refresh: RefreshSourceRingFromCpmmArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceRing, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.baseVault, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault, isSigner: false, isWritable: false },
      { pubkey: args.whirlpool, isSigner: false, isWritable: false },
      { pubkey: args.whirlpoolsConfig, isSigner: false, isWritable: false },
      { pubkey: args.lowerTickArray, isSigner: false, isWritable: false },
      { pubkey: args.activeTickArray, isSigner: false, isWritable: false },
      { pubkey: args.upperTickArray, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshSourceRingFromOrcaWhirlpoolData(args.refresh),
  });
}

export function encodeRefreshSourceRingFromMeteoraDlmmData(
  args: RefreshSourceRingFromCpmmArgs,
): Buffer {
  const refresh = encodeRefreshSourceRingFromCpmmData(args).subarray(1);
  const out = Buffer.concat([
    Buffer.from([REFRESH_SOURCE_RING_FROM_METEORA_DLMM_TAG]),
    refresh,
  ]);
  if (out.length !== 1 + REFRESH_SOURCE_RING_FROM_METEORA_DLMM_LEN) {
    throw new Error("InvalidRefreshSourceRingFromMeteoraDlmmLength");
  }
  return out;
}

function meteoraDlmmToken2022MintMeta(
  adapterVersion: 0 | 1 | undefined,
  token2022Mint: PublicKey | undefined,
): readonly AccountMeta[] {
  if (adapterVersion === VERSION_V1) {
    if (token2022Mint == null) throw new Error("MissingToken2022Mint");
    return [{ pubkey: token2022Mint, isSigner: false, isWritable: false }];
  }
  if ((adapterVersion !== undefined && adapterVersion !== VERSION_V0) || token2022Mint !== undefined) {
    throw new Error("InvalidMeteoraDlmmToken2022Binding");
  }
  return [];
}

function assertMeteoraDlmmV0ForComposite(adapterVersion: 0 | 1 | undefined, token2022Mint?: PublicKey): void {
  if (meteoraDlmmToken2022MintMeta(adapterVersion, token2022Mint).length !== 0) {
    throw new Error("MeteoraDlmmV1OnlySupportsPumpSwapComposition");
  }
}

export function createRefreshSourceRingFromMeteoraDlmmInstruction(args: {
  payer: PublicKey;
  sourceRing: PublicKey;
  sourceConfig: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  lbPair: PublicKey;
  adapterVersion?: 0 | 1;
  token2022Mint?: PublicKey;
  activeBinArray: PublicKey;
  refresh: RefreshSourceRingFromCpmmArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceRing, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.baseVault, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault, isSigner: false, isWritable: false },
      { pubkey: args.lbPair, isSigner: false, isWritable: false },
      ...meteoraDlmmToken2022MintMeta(args.adapterVersion, args.token2022Mint),
      { pubkey: args.activeBinArray, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshSourceRingFromMeteoraDlmmData(args.refresh),
  });
}

export function createRefreshSourceRingFromMeteoraDlmmRouteableInstruction(args: {
  payer: PublicKey;
  sourceRing: PublicKey;
  sourceConfig: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  lbPair: PublicKey;
  adapterVersion?: 0 | 1;
  token2022Mint?: PublicKey;
  lowerBinArray: PublicKey;
  activeBinArray: PublicKey;
  upperBinArray: PublicKey;
  refresh: RefreshSourceRingFromCpmmArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceRing, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.baseVault, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault, isSigner: false, isWritable: false },
      { pubkey: args.lbPair, isSigner: false, isWritable: false },
      ...meteoraDlmmToken2022MintMeta(args.adapterVersion, args.token2022Mint),
      { pubkey: args.lowerBinArray, isSigner: false, isWritable: false },
      { pubkey: args.activeBinArray, isSigner: false, isWritable: false },
      { pubkey: args.upperBinArray, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshSourceRingFromMeteoraDlmmData(args.refresh),
  });
}

export function encodeRefreshSourceRingFromMeteoraDammV2Data(
  args: RefreshSourceRingFromCpmmArgs,
): Buffer {
  const refresh = encodeRefreshSourceRingFromCpmmData(args).subarray(1);
  const out = Buffer.concat([
    Buffer.from([REFRESH_SOURCE_RING_FROM_METEORA_DAMM_V2_TAG]),
    refresh,
  ]);
  if (out.length !== 1 + REFRESH_SOURCE_RING_FROM_METEORA_DAMM_V2_LEN) {
    throw new Error("InvalidRefreshSourceRingFromMeteoraDammV2Length");
  }
  return out;
}

export function createRefreshSourceRingFromMeteoraDammV2Instruction(args: {
  payer: PublicKey;
  sourceRing: PublicKey;
  sourceConfig: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  pool: PublicKey;
  refresh: RefreshSourceRingFromCpmmArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceRing, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.baseVault, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault, isSigner: false, isWritable: false },
      { pubkey: args.pool, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshSourceRingFromMeteoraDammV2Data(args.refresh),
  });
}

export function encodeRefreshSourceRingFromRaydiumClmmData(
  args: RefreshSourceRingFromCpmmArgs,
): Buffer {
  const refresh = encodeRefreshSourceRingFromCpmmData(args).subarray(1);
  const out = Buffer.concat([
    Buffer.from([REFRESH_SOURCE_RING_FROM_RAYDIUM_CLMM_TAG]),
    refresh,
  ]);
  if (out.length !== 1 + REFRESH_SOURCE_RING_FROM_RAYDIUM_CLMM_LEN) {
    throw new Error("InvalidRefreshSourceRingFromRaydiumClmmLength");
  }
  return out;
}

export function createRefreshSourceRingFromRaydiumClmmInstruction(args: {
  payer: PublicKey;
  sourceRing: PublicKey;
  sourceConfig: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  pool: PublicKey;
  ammConfig: PublicKey;
  refresh: RefreshSourceRingFromCpmmArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  if (args.ammConfig == null) {
    throw new Error("MissingAmmConfig");
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceRing, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.baseVault, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault, isSigner: false, isWritable: false },
      { pubkey: args.pool, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshSourceRingFromRaydiumClmmData(args.refresh),
  });
}

export function createRefreshSourceRingFromRaydiumClmmRouteableInstruction(args: {
  payer: PublicKey;
  sourceRing: PublicKey;
  sourceConfig: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  pool: PublicKey;
  ammConfig: PublicKey;
  lowerTickArray: PublicKey;
  activeTickArray: PublicKey;
  upperTickArray: PublicKey;
  refresh: RefreshSourceRingFromCpmmArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  if (args.ammConfig == null) {
    throw new Error("MissingAmmConfig");
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceRing, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.baseVault, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault, isSigner: false, isWritable: false },
      { pubkey: args.pool, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig, isSigner: false, isWritable: false },
      { pubkey: args.lowerTickArray, isSigner: false, isWritable: false },
      { pubkey: args.activeTickArray, isSigner: false, isWritable: false },
      { pubkey: args.upperTickArray, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshSourceRingFromRaydiumClmmData(args.refresh),
  });
}

export function encodeRefreshOrcaWhirlpoolSourceAndFeedTwapData(args: {
  refresh: RefreshSourceRingFromCpmmArgs;
  policy: RefreshTwapPolicy;
}): Buffer {
  assertSameFeedId(
    args.refresh.feedId,
    args.policy.expectedFeedId,
    "InvalidRefreshOrcaWhirlpoolSourceAndFeedTwapArgs",
  );
  const refresh = encodeRefreshSourceRingFromOrcaWhirlpoolData(
    args.refresh,
  ).subarray(1);
  const policy = encodeRefreshFeedTwapFromRingsData(args.policy).subarray(1);
  const out = Buffer.concat([
    Buffer.from([REFRESH_ORCA_WHIRLPOOL_SOURCE_AND_FEED_TWAP_TAG]),
    refresh,
    policy,
  ]);
  if (out.length !== 1 + REFRESH_ORCA_WHIRLPOOL_SOURCE_AND_FEED_TWAP_LEN) {
    throw new Error("InvalidRefreshOrcaWhirlpoolSourceAndFeedTwapLength");
  }
  return out;
}

export function createRefreshOrcaWhirlpoolSourceAndFeedTwapInstruction(args: {
  payer: PublicKey;
  sourceRing: PublicKey;
  feedTwap: PublicKey;
  sourceConfig: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  whirlpool: PublicKey;
  whirlpoolsConfig: PublicKey;
  refresh: RefreshSourceRingFromCpmmArgs;
  policy: RefreshTwapPolicy;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceRing, isSigner: false, isWritable: true },
      { pubkey: args.feedTwap, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.baseVault, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault, isSigner: false, isWritable: false },
      { pubkey: args.whirlpool, isSigner: false, isWritable: false },
      { pubkey: args.whirlpoolsConfig, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshOrcaWhirlpoolSourceAndFeedTwapData({
      refresh: args.refresh,
      policy: args.policy,
    }),
  });
}

export function encodeRefreshMeteoraDlmmSourceAndFeedTwapData(args: {
  refresh: RefreshSourceRingFromCpmmArgs;
  policy: RefreshTwapPolicy;
}): Buffer {
  assertSameFeedId(
    args.refresh.feedId,
    args.policy.expectedFeedId,
    "InvalidRefreshMeteoraDlmmSourceAndFeedTwapArgs",
  );
  const refresh = encodeRefreshSourceRingFromMeteoraDlmmData(
    args.refresh,
  ).subarray(1);
  const policy = encodeRefreshFeedTwapFromRingsData(args.policy).subarray(1);
  const out = Buffer.concat([
    Buffer.from([REFRESH_METEORA_DLMM_SOURCE_AND_FEED_TWAP_TAG]),
    refresh,
    policy,
  ]);
  if (out.length !== 1 + REFRESH_METEORA_DLMM_SOURCE_AND_FEED_TWAP_LEN) {
    throw new Error("InvalidRefreshMeteoraDlmmSourceAndFeedTwapLength");
  }
  return out;
}

export function createRefreshMeteoraDlmmSourceAndFeedTwapInstruction(args: {
  payer: PublicKey;
  sourceRing: PublicKey;
  feedTwap: PublicKey;
  sourceConfig: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  lbPair: PublicKey;
  adapterVersion?: 0 | 1;
  token2022Mint?: PublicKey;
  activeBinArray: PublicKey;
  refresh: RefreshSourceRingFromCpmmArgs;
  policy: RefreshTwapPolicy;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceRing, isSigner: false, isWritable: true },
      { pubkey: args.feedTwap, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.baseVault, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault, isSigner: false, isWritable: false },
      { pubkey: args.lbPair, isSigner: false, isWritable: false },
      ...meteoraDlmmToken2022MintMeta(args.adapterVersion, args.token2022Mint),
      { pubkey: args.activeBinArray, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshMeteoraDlmmSourceAndFeedTwapData({
      refresh: args.refresh,
      policy: args.policy,
    }),
  });
}

export function encodeRefreshRaydiumClmmSourceAndFeedTwapData(args: {
  refresh: RefreshSourceRingFromCpmmArgs;
  policy: RefreshTwapPolicy;
}): Buffer {
  assertSameFeedId(
    args.refresh.feedId,
    args.policy.expectedFeedId,
    "InvalidRefreshRaydiumClmmSourceAndFeedTwapArgs",
  );
  const refresh = encodeRefreshSourceRingFromRaydiumClmmData(
    args.refresh,
  ).subarray(1);
  const policy = encodeRefreshFeedTwapFromRingsData(args.policy).subarray(1);
  const out = Buffer.concat([
    Buffer.from([REFRESH_RAYDIUM_CLMM_SOURCE_AND_FEED_TWAP_TAG]),
    refresh,
    policy,
  ]);
  if (out.length !== 1 + REFRESH_RAYDIUM_CLMM_SOURCE_AND_FEED_TWAP_LEN) {
    throw new Error("InvalidRefreshRaydiumClmmSourceAndFeedTwapLength");
  }
  return out;
}

export function createRefreshRaydiumClmmSourceAndFeedTwapInstruction(args: {
  payer: PublicKey;
  sourceRing: PublicKey;
  feedTwap: PublicKey;
  sourceConfig: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  pool: PublicKey;
  ammConfig: PublicKey;
  refresh: RefreshSourceRingFromCpmmArgs;
  policy: RefreshTwapPolicy;
  programId?: PublicKey;
}): TransactionInstruction {
  if (args.ammConfig == null) {
    throw new Error("MissingAmmConfig");
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceRing, isSigner: false, isWritable: true },
      { pubkey: args.feedTwap, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.baseVault, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault, isSigner: false, isWritable: false },
      { pubkey: args.pool, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshRaydiumClmmSourceAndFeedTwapData({
      refresh: args.refresh,
      policy: args.policy,
    }),
  });
}

export function encodeRefreshOrcaRaydiumClmmSourcesAndFeedTwapData(args: {
  refreshes: [RefreshSourceRingFromCpmmArgs, RefreshSourceRingFromCpmmArgs];
  policy: RefreshTwapPolicy;
}): Buffer {
  if (args.refreshes.length !== 2) {
    throw new Error("InvalidRefreshOrcaRaydiumClmmSourcesCount");
  }
  const [orca, raydiumClmm] = args.refreshes;
  if (orca.sourceIndex >= raydiumClmm.sourceIndex) {
    throw new Error("InvalidRefreshOrcaRaydiumClmmSourcesOrder");
  }
  if (
    !Buffer.from(orca.feedId).equals(Buffer.from(raydiumClmm.feedId)) ||
    !Buffer.from(orca.feedId).equals(Buffer.from(args.policy.expectedFeedId))
  ) {
    throw new Error("InvalidRefreshOrcaRaydiumClmmSourcesFeed");
  }
  const orcaRefresh = encodeRefreshSourceRingFromOrcaWhirlpoolData(orca).subarray(1);
  const raydiumClmmRefresh =
    encodeRefreshSourceRingFromRaydiumClmmData(raydiumClmm).subarray(1);
  const policy = encodeRefreshFeedTwapFromRingsData(args.policy).subarray(1);
  const out = Buffer.concat([
    Buffer.from([REFRESH_ORCA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_TAG]),
    orcaRefresh,
    raydiumClmmRefresh,
    policy,
  ]);
  if (
    out.length !==
    1 + REFRESH_ORCA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN
  ) {
    throw new Error("InvalidRefreshOrcaRaydiumClmmSourcesAndFeedTwapLength");
  }
  return out;
}

export function createRefreshOrcaRaydiumClmmSourcesAndFeedTwapInstruction(args: {
  payer: PublicKey;
  feedTwap: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  orcaSourceRing: PublicKey;
  orcaSourceConfig: PublicKey;
  orcaBaseVault: PublicKey;
  orcaQuoteVault: PublicKey;
  orcaWhirlpool: PublicKey;
  orcaWhirlpoolsConfig: PublicKey;
  raydiumClmmSourceRing: PublicKey;
  raydiumClmmSourceConfig: PublicKey;
  raydiumClmmBaseVault: PublicKey;
  raydiumClmmQuoteVault: PublicKey;
  raydiumClmmPool: PublicKey;
  raydiumClmmAmmConfig: PublicKey;
  refreshes: [RefreshSourceRingFromCpmmArgs, RefreshSourceRingFromCpmmArgs];
  policy: RefreshTwapPolicy;
  programId?: PublicKey;
}): TransactionInstruction {
  if (args.raydiumClmmAmmConfig == null) {
    throw new Error("MissingRaydiumClmmAmmConfig");
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.feedTwap, isSigner: false, isWritable: true },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.orcaSourceRing, isSigner: false, isWritable: true },
      { pubkey: args.orcaSourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.orcaBaseVault, isSigner: false, isWritable: false },
      { pubkey: args.orcaQuoteVault, isSigner: false, isWritable: false },
      { pubkey: args.orcaWhirlpool, isSigner: false, isWritable: false },
      { pubkey: args.orcaWhirlpoolsConfig, isSigner: false, isWritable: false },
      { pubkey: args.raydiumClmmSourceRing, isSigner: false, isWritable: true },
      {
        pubkey: args.raydiumClmmSourceConfig,
        isSigner: false,
        isWritable: false,
      },
      { pubkey: args.raydiumClmmBaseVault, isSigner: false, isWritable: false },
      { pubkey: args.raydiumClmmQuoteVault, isSigner: false, isWritable: false },
      { pubkey: args.raydiumClmmPool, isSigner: false, isWritable: false },
      {
        pubkey: args.raydiumClmmAmmConfig,
        isSigner: false,
        isWritable: false,
      },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshOrcaRaydiumClmmSourcesAndFeedTwapData({
      refreshes: args.refreshes,
      policy: args.policy,
    }),
  });
}

export function encodeRefreshMeteoraRaydiumClmmSourcesAndFeedTwapData(args: {
  refreshes: [RefreshSourceRingFromCpmmArgs, RefreshSourceRingFromCpmmArgs];
  policy: RefreshTwapPolicy;
}): Buffer {
  if (args.refreshes.length !== 2) {
    throw new Error("InvalidRefreshMeteoraRaydiumClmmSourcesCount");
  }
  const [meteora, raydiumClmm] = args.refreshes;
  if (meteora.sourceIndex >= raydiumClmm.sourceIndex) {
    throw new Error("InvalidRefreshMeteoraRaydiumClmmSourcesOrder");
  }
  if (
    !Buffer.from(meteora.feedId).equals(Buffer.from(raydiumClmm.feedId)) ||
    !Buffer.from(meteora.feedId).equals(Buffer.from(args.policy.expectedFeedId))
  ) {
    throw new Error("InvalidRefreshMeteoraRaydiumClmmSourcesFeed");
  }
  const meteoraRefresh =
    encodeRefreshSourceRingFromMeteoraDlmmData(meteora).subarray(1);
  const raydiumClmmRefresh =
    encodeRefreshSourceRingFromRaydiumClmmData(raydiumClmm).subarray(1);
  const policy = encodeRefreshFeedTwapFromRingsData(args.policy).subarray(1);
  const out = Buffer.concat([
    Buffer.from([REFRESH_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_TAG]),
    meteoraRefresh,
    raydiumClmmRefresh,
    policy,
  ]);
  if (
    out.length !==
    1 + REFRESH_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN
  ) {
    throw new Error("InvalidRefreshMeteoraRaydiumClmmSourcesAndFeedTwapLength");
  }
  return out;
}

export function createRefreshMeteoraRaydiumClmmSourcesAndFeedTwapInstruction(args: {
  payer: PublicKey;
  feedTwap: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  meteoraSourceRing: PublicKey;
  meteoraSourceConfig: PublicKey;
  meteoraBaseVault: PublicKey;
  meteoraQuoteVault: PublicKey;
  meteoraLbPair: PublicKey;
  meteoraAdapterVersion?: 0 | 1;
  meteoraToken2022Mint?: PublicKey;
  meteoraActiveBinArray: PublicKey;
  raydiumClmmSourceRing: PublicKey;
  raydiumClmmSourceConfig: PublicKey;
  raydiumClmmBaseVault: PublicKey;
  raydiumClmmQuoteVault: PublicKey;
  raydiumClmmPool: PublicKey;
  raydiumClmmAmmConfig: PublicKey;
  refreshes: [RefreshSourceRingFromCpmmArgs, RefreshSourceRingFromCpmmArgs];
  policy: RefreshTwapPolicy;
  programId?: PublicKey;
}): TransactionInstruction {
  assertMeteoraDlmmV0ForComposite(args.meteoraAdapterVersion, args.meteoraToken2022Mint);
  if (args.raydiumClmmAmmConfig == null) {
    throw new Error("MissingRaydiumClmmAmmConfig");
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.feedTwap, isSigner: false, isWritable: true },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.meteoraSourceRing, isSigner: false, isWritable: true },
      { pubkey: args.meteoraSourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.meteoraBaseVault, isSigner: false, isWritable: false },
      { pubkey: args.meteoraQuoteVault, isSigner: false, isWritable: false },
      { pubkey: args.meteoraLbPair, isSigner: false, isWritable: false },
      { pubkey: args.meteoraActiveBinArray, isSigner: false, isWritable: false },
      { pubkey: args.raydiumClmmSourceRing, isSigner: false, isWritable: true },
      {
        pubkey: args.raydiumClmmSourceConfig,
        isSigner: false,
        isWritable: false,
      },
      { pubkey: args.raydiumClmmBaseVault, isSigner: false, isWritable: false },
      { pubkey: args.raydiumClmmQuoteVault, isSigner: false, isWritable: false },
      { pubkey: args.raydiumClmmPool, isSigner: false, isWritable: false },
      {
        pubkey: args.raydiumClmmAmmConfig,
        isSigner: false,
        isWritable: false,
      },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshMeteoraRaydiumClmmSourcesAndFeedTwapData({
      refreshes: args.refreshes,
      policy: args.policy,
    }),
  });
}

export function encodeRefreshOrcaMeteoraDlmmSourcesAndFeedTwapData(args: {
  refreshes: [RefreshSourceRingFromCpmmArgs, RefreshSourceRingFromCpmmArgs];
  policy: RefreshTwapPolicy;
}): Buffer {
  if (args.refreshes.length !== 2) {
    throw new Error("InvalidRefreshOrcaMeteoraDlmmSourcesCount");
  }
  const [orca, meteora] = args.refreshes;
  if (orca.sourceIndex >= meteora.sourceIndex) {
    throw new Error("InvalidRefreshOrcaMeteoraDlmmSourcesOrder");
  }
  if (
    !Buffer.from(orca.feedId).equals(Buffer.from(meteora.feedId)) ||
    !Buffer.from(orca.feedId).equals(Buffer.from(args.policy.expectedFeedId))
  ) {
    throw new Error("InvalidRefreshOrcaMeteoraDlmmSourcesFeed");
  }
  const orcaRefresh = encodeRefreshSourceRingFromOrcaWhirlpoolData(orca).subarray(1);
  const meteoraRefresh =
    encodeRefreshSourceRingFromMeteoraDlmmData(meteora).subarray(1);
  const policy = encodeRefreshFeedTwapFromRingsData(args.policy).subarray(1);
  const out = Buffer.concat([
    Buffer.from([REFRESH_ORCA_METEORA_DLMM_SOURCES_AND_FEED_TWAP_TAG]),
    orcaRefresh,
    meteoraRefresh,
    policy,
  ]);
  if (
    out.length !==
    1 + REFRESH_ORCA_METEORA_DLMM_SOURCES_AND_FEED_TWAP_LEN
  ) {
    throw new Error("InvalidRefreshOrcaMeteoraDlmmSourcesAndFeedTwapLength");
  }
  return out;
}

export function createRefreshOrcaMeteoraDlmmSourcesAndFeedTwapInstruction(args: {
  payer: PublicKey;
  feedTwap: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  orcaSourceRing: PublicKey;
  orcaSourceConfig: PublicKey;
  orcaBaseVault: PublicKey;
  orcaQuoteVault: PublicKey;
  orcaWhirlpool: PublicKey;
  orcaWhirlpoolsConfig: PublicKey;
  meteoraSourceRing: PublicKey;
  meteoraSourceConfig: PublicKey;
  meteoraBaseVault: PublicKey;
  meteoraQuoteVault: PublicKey;
  meteoraLbPair: PublicKey;
  meteoraAdapterVersion?: 0 | 1;
  meteoraToken2022Mint?: PublicKey;
  meteoraActiveBinArray: PublicKey;
  refreshes: [RefreshSourceRingFromCpmmArgs, RefreshSourceRingFromCpmmArgs];
  policy: RefreshTwapPolicy;
  programId?: PublicKey;
}): TransactionInstruction {
  assertMeteoraDlmmV0ForComposite(args.meteoraAdapterVersion, args.meteoraToken2022Mint);
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.feedTwap, isSigner: false, isWritable: true },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.orcaSourceRing, isSigner: false, isWritable: true },
      { pubkey: args.orcaSourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.orcaBaseVault, isSigner: false, isWritable: false },
      { pubkey: args.orcaQuoteVault, isSigner: false, isWritable: false },
      { pubkey: args.orcaWhirlpool, isSigner: false, isWritable: false },
      { pubkey: args.orcaWhirlpoolsConfig, isSigner: false, isWritable: false },
      { pubkey: args.meteoraSourceRing, isSigner: false, isWritable: true },
      {
        pubkey: args.meteoraSourceConfig,
        isSigner: false,
        isWritable: false,
      },
      { pubkey: args.meteoraBaseVault, isSigner: false, isWritable: false },
      { pubkey: args.meteoraQuoteVault, isSigner: false, isWritable: false },
      { pubkey: args.meteoraLbPair, isSigner: false, isWritable: false },
      { pubkey: args.meteoraActiveBinArray, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshOrcaMeteoraDlmmSourcesAndFeedTwapData({
      refreshes: args.refreshes,
      policy: args.policy,
    }),
  });
}

export function encodeRefreshOrcaMeteoraRaydiumClmmSourcesAndFeedTwapData(args: {
  refreshes: [
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
  ];
  policy: RefreshTwapPolicy;
}): Buffer {
  if (args.refreshes.length !== 3) {
    throw new Error("InvalidRefreshOrcaMeteoraRaydiumClmmSourcesCount");
  }
  const [orca, meteora, raydiumClmm] = args.refreshes;
  if (
    orca.sourceIndex >= meteora.sourceIndex ||
    meteora.sourceIndex >= raydiumClmm.sourceIndex
  ) {
    throw new Error("InvalidRefreshOrcaMeteoraRaydiumClmmSourcesOrder");
  }
  if (
    !Buffer.from(orca.feedId).equals(Buffer.from(meteora.feedId)) ||
    !Buffer.from(orca.feedId).equals(Buffer.from(raydiumClmm.feedId)) ||
    !Buffer.from(orca.feedId).equals(Buffer.from(args.policy.expectedFeedId))
  ) {
    throw new Error("InvalidRefreshOrcaMeteoraRaydiumClmmSourcesFeed");
  }
  const orcaRefresh = encodeRefreshSourceRingFromOrcaWhirlpoolData(orca).subarray(1);
  const meteoraRefresh =
    encodeRefreshSourceRingFromMeteoraDlmmData(meteora).subarray(1);
  const raydiumClmmRefresh =
    encodeRefreshSourceRingFromRaydiumClmmData(raydiumClmm).subarray(1);
  const policy = encodeTwapPolicyPayload(
    args.policy,
    args.policy.expectedPrevRevision === 0n &&
      args.policy.expectedNewRevision === 1n,
  );
  const out = Buffer.concat([
    Buffer.from([REFRESH_ORCA_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_TAG]),
    orcaRefresh,
    meteoraRefresh,
    raydiumClmmRefresh,
    policy,
  ]);
  if (
    out.length !==
    1 + REFRESH_ORCA_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN
  ) {
    throw new Error(
      "InvalidRefreshOrcaMeteoraRaydiumClmmSourcesAndFeedTwapLength",
    );
  }
  return out;
}

export function createRefreshOrcaMeteoraRaydiumClmmSourcesAndFeedTwapInstruction(args: {
  payer: PublicKey;
  feedTwap: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  orcaSourceRing: PublicKey;
  orcaSourceConfig: PublicKey;
  orcaBaseVault: PublicKey;
  orcaQuoteVault: PublicKey;
  orcaWhirlpool: PublicKey;
  orcaWhirlpoolsConfig: PublicKey;
  meteoraSourceRing: PublicKey;
  meteoraSourceConfig: PublicKey;
  meteoraBaseVault: PublicKey;
  meteoraQuoteVault: PublicKey;
  meteoraLbPair: PublicKey;
  meteoraAdapterVersion?: 0 | 1;
  meteoraToken2022Mint?: PublicKey;
  meteoraActiveBinArray: PublicKey;
  raydiumClmmSourceRing: PublicKey;
  raydiumClmmSourceConfig: PublicKey;
  raydiumClmmBaseVault: PublicKey;
  raydiumClmmQuoteVault: PublicKey;
  raydiumClmmPool: PublicKey;
  raydiumClmmAmmConfig: PublicKey;
  refreshes: [
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
  ];
  policy: RefreshTwapPolicy;
  programId?: PublicKey;
}): TransactionInstruction {
  assertMeteoraDlmmV0ForComposite(args.meteoraAdapterVersion, args.meteoraToken2022Mint);
  if (args.raydiumClmmAmmConfig == null) {
    throw new Error("MissingRaydiumClmmAmmConfig");
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.feedTwap, isSigner: false, isWritable: true },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.orcaSourceRing, isSigner: false, isWritable: true },
      { pubkey: args.orcaSourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.orcaBaseVault, isSigner: false, isWritable: false },
      { pubkey: args.orcaQuoteVault, isSigner: false, isWritable: false },
      { pubkey: args.orcaWhirlpool, isSigner: false, isWritable: false },
      { pubkey: args.orcaWhirlpoolsConfig, isSigner: false, isWritable: false },
      { pubkey: args.meteoraSourceRing, isSigner: false, isWritable: true },
      {
        pubkey: args.meteoraSourceConfig,
        isSigner: false,
        isWritable: false,
      },
      { pubkey: args.meteoraBaseVault, isSigner: false, isWritable: false },
      { pubkey: args.meteoraQuoteVault, isSigner: false, isWritable: false },
      { pubkey: args.meteoraLbPair, isSigner: false, isWritable: false },
      { pubkey: args.meteoraActiveBinArray, isSigner: false, isWritable: false },
      { pubkey: args.raydiumClmmSourceRing, isSigner: false, isWritable: true },
      {
        pubkey: args.raydiumClmmSourceConfig,
        isSigner: false,
        isWritable: false,
      },
      { pubkey: args.raydiumClmmBaseVault, isSigner: false, isWritable: false },
      { pubkey: args.raydiumClmmQuoteVault, isSigner: false, isWritable: false },
      { pubkey: args.raydiumClmmPool, isSigner: false, isWritable: false },
      {
        pubkey: args.raydiumClmmAmmConfig,
        isSigner: false,
        isWritable: false,
      },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshOrcaMeteoraRaydiumClmmSourcesAndFeedTwapData({
      refreshes: args.refreshes,
      policy: args.policy,
    }),
  });
}

export function encodeRefreshCpmmSourceAndFeedTwapData(args: {
  refresh: RefreshSourceRingFromCpmmArgs;
  policy: RefreshTwapPolicy;
}): Buffer {
  assertSameFeedId(
    args.refresh.feedId,
    args.policy.expectedFeedId,
    "InvalidRefreshCpmmSourceAndFeedTwapArgs",
  );
  const refresh = encodeRefreshSourceRingFromCpmmData(args.refresh).subarray(1);
  const policy = encodeRefreshFeedTwapFromRingsData(args.policy).subarray(1);
  const out = Buffer.concat([
    Buffer.from([REFRESH_CPMM_SOURCE_AND_FEED_TWAP_TAG]),
    refresh,
    policy,
  ]);
  if (out.length !== 1 + REFRESH_CPMM_SOURCE_AND_FEED_TWAP_LEN) {
    throw new Error("InvalidRefreshCpmmSourceAndFeedTwapLength");
  }
  return out;
}

export function createRefreshCpmmSourceAndFeedTwapInstruction(args: {
  payer: PublicKey;
  sourceRing: PublicKey;
  feedTwap: PublicKey;
  sourceConfig: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  poolOrMarket: PublicKey;
  ammConfig: PublicKey;
  refresh: RefreshSourceRingFromCpmmArgs;
  policy: RefreshTwapPolicy;
  programId?: PublicKey;
}): TransactionInstruction {
  if (args.ammConfig == null) {
    throw new Error("MissingAmmConfig");
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceRing, isSigner: false, isWritable: true },
      { pubkey: args.feedTwap, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.baseVault, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault, isSigner: false, isWritable: false },
      { pubkey: args.poolOrMarket, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshCpmmSourceAndFeedTwapData({
      refresh: args.refresh,
      policy: args.policy,
    }),
  });
}

export function encodeRefreshCpmmNativeTwapSourceAndFeedTwapData(
  args: RefreshCpmmNativeTwapSourceAndFeedTwapArgs,
): Buffer {
  assertSameFeedId(
    args.refresh.feedId,
    args.policy.expectedFeedId,
    "InvalidRefreshCpmmNativeTwapSourceAndFeedTwapArgs",
  );
  if (
    args.windowSecs < BigInt(RAYDIUM_CPMM_NATIVE_TWAP_MIN_WINDOW_SECS) ||
    args.windowSecs > U64_MAX ||
    args.maxNativeLastUpdateAgeSecs <= 0n ||
    args.maxNativeLastUpdateAgeSecs >
      BigInt(RAYDIUM_CPMM_NATIVE_TWAP_MAX_LAST_UPDATE_AGE_SECS) ||
    !isU16(args.maxExecutableVsNativeBps) ||
    args.maxExecutableVsNativeBps === 0 ||
    args.maxExecutableVsNativeBps >
      RAYDIUM_CPMM_NATIVE_TWAP_MAX_EXECUTABLE_VS_NATIVE_BPS
  ) {
    throw new Error("InvalidRefreshCpmmNativeTwapSourceAndFeedTwapArgs");
  }
  const refresh = encodeRefreshSourceRingFromCpmmData(args.refresh).subarray(1);
  const policy = encodeTwapPolicyPayload(
    args.policy,
    args.policy.expectedPrevRevision === 0n &&
      args.policy.expectedNewRevision === 1n,
  );
  const config = Buffer.alloc(8 + 8 + 2);
  config.writeBigUInt64LE(args.windowSecs, 0);
  config.writeBigUInt64LE(args.maxNativeLastUpdateAgeSecs, 8);
  config.writeUInt16LE(args.maxExecutableVsNativeBps, 16);
  const chunks = [
    Buffer.from([REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_TAG]),
    refresh,
    policy,
    config,
  ];
  const out = Buffer.concat(chunks);
  const expectedLen = 1 + REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_LEN;
  if (out.length !== expectedLen) {
    throw new Error("InvalidRefreshCpmmNativeTwapSourceAndFeedTwapLength");
  }
  return out;
}

export function decodeRefreshCpmmNativeTwapSourceAndFeedTwapData(
  data: Uint8Array,
): RefreshCpmmNativeTwapSourceAndFeedTwapArgs {
  const buffer = Buffer.from(data);
  const expectedLen = 1 + REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_LEN;
  if (
    buffer.length !== expectedLen ||
    buffer[0] !== REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_TAG
  ) {
    throw new Error("InvalidRefreshCpmmNativeTwapSourceAndFeedTwapData");
  }
  let offset = 1;
  const refresh: RefreshSourceRingFromCpmmArgs = {
    feedId: readBytes(buffer, offset),
    sourceIndex: buffer[offset + 32]!,
    ringVersion: buffer.readUInt16LE(offset + 33),
    minSlotGap: buffer.readUInt16LE(offset + 35),
    expectedSourceConfigRevision: buffer.readBigUInt64LE(offset + 37),
    expectedSourceSetRevision: buffer.readBigUInt64LE(offset + 45),
    expectedPrevNewestSlot: buffer.readBigUInt64LE(offset + 53),
    expectedPlanHash: readBytes(buffer, offset + 61),
  };
  offset += REFRESH_SOURCE_RING_FROM_CPMM_LEN;
  const policy: RefreshTwapPolicy = {
    expectedFeedId: readBytes(buffer, offset),
    twapVersion: buffer.readUInt16LE(offset + 32),
    maxObservationAgeSlots: buffer.readUInt16LE(offset + 34),
    minSourceCount: buffer[offset + 36]!,
    expectedPrevRevision: buffer.readBigUInt64LE(offset + 37),
    expectedNewRevision: buffer.readBigUInt64LE(offset + 45),
  };
  offset += REFRESH_TWAP_POLICY_LEN;
  return {
    refresh,
    policy,
    windowSecs: buffer.readBigUInt64LE(offset),
    maxNativeLastUpdateAgeSecs: buffer.readBigUInt64LE(offset + 8),
    maxExecutableVsNativeBps: buffer.readUInt16LE(offset + 16),
  };
}

export function createRefreshCpmmNativeTwapSourceAndFeedTwapInstruction(args: {
  payer: PublicKey;
  sourceRing: PublicKey;
  feedTwap: PublicKey;
  nativeTwapProof: PublicKey;
  sourceConfig: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  poolOrMarket: PublicKey;
  ammConfig: PublicKey;
  observationState: PublicKey;
  refresh: RefreshSourceRingFromCpmmArgs;
  policy: RefreshTwapPolicy;
  windowSecs: bigint;
  maxNativeLastUpdateAgeSecs: bigint;
  maxExecutableVsNativeBps: number;
  instructionsSysvar?: PublicKey;
  programId?: PublicKey;
}): TransactionInstruction {
  if (!args.observationState) {
    throw new Error("MissingObservationState");
  }
  if (
    args.instructionsSysvar !== undefined &&
    !args.instructionsSysvar.equals(SYSVAR_INSTRUCTIONS_ID)
  ) {
    throw new Error("InvalidInstructionsSysvar");
  }
  const keys: AccountMeta[] = [
    { pubkey: args.payer, isSigner: true, isWritable: true },
    { pubkey: args.sourceRing, isSigner: false, isWritable: true },
    { pubkey: args.feedTwap, isSigner: false, isWritable: true },
    { pubkey: args.nativeTwapProof, isSigner: false, isWritable: true },
    { pubkey: args.sourceConfig, isSigner: false, isWritable: false },
    { pubkey: args.feedConfig, isSigner: false, isWritable: false },
    { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
    { pubkey: args.baseVault, isSigner: false, isWritable: false },
    { pubkey: args.quoteVault, isSigner: false, isWritable: false },
    { pubkey: args.poolOrMarket, isSigner: false, isWritable: false },
    { pubkey: args.ammConfig, isSigner: false, isWritable: false },
    {
      pubkey: args.observationState,
      isSigner: false,
      isWritable: false,
    },
    { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
  ];
  if (args.instructionsSysvar !== undefined) {
    keys.push({
      pubkey: args.instructionsSysvar,
      isSigner: false,
      isWritable: false,
    });
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys,
    data: encodeRefreshCpmmNativeTwapSourceAndFeedTwapData({
      refresh: args.refresh,
      policy: args.policy,
      windowSecs: args.windowSecs,
      maxNativeLastUpdateAgeSecs: args.maxNativeLastUpdateAgeSecs,
      maxExecutableVsNativeBps: args.maxExecutableVsNativeBps,
    }),
  });
}

export function encodeRefreshTwoCpmmSourcesAndFeedTwapData(args: {
  refreshes: [RefreshSourceRingFromCpmmArgs, RefreshSourceRingFromCpmmArgs];
  policy: RefreshTwapPolicy;
}): Buffer {
  if (args.refreshes.length !== 2) {
    throw new Error("InvalidRefreshTwoCpmmSourcesCount");
  }
  const [first, second] = args.refreshes;
  if (first.sourceIndex >= second.sourceIndex) {
    throw new Error("InvalidRefreshTwoCpmmSourcesOrder");
  }
  if (
    !Buffer.from(first.feedId).equals(Buffer.from(second.feedId)) ||
    !Buffer.from(first.feedId).equals(Buffer.from(args.policy.expectedFeedId))
  ) {
    throw new Error("InvalidRefreshTwoCpmmSourcesFeed");
  }
  const refresh0 = encodeRefreshSourceRingFromCpmmData(first).subarray(1);
  const refresh1 = encodeRefreshSourceRingFromCpmmData(second).subarray(1);
  const policy = encodeRefreshFeedTwapFromRingsData(args.policy).subarray(1);
  const out = Buffer.concat([
    Buffer.from([REFRESH_TWO_CPMM_SOURCES_AND_FEED_TWAP_TAG]),
    refresh0,
    refresh1,
    policy,
  ]);
  if (out.length !== 1 + REFRESH_TWO_CPMM_SOURCES_AND_FEED_TWAP_LEN) {
    throw new Error("InvalidRefreshTwoCpmmSourcesAndFeedTwapLength");
  }
  return out;
}

export function createRefreshTwoCpmmSourcesAndFeedTwapInstruction(args: {
  payer: PublicKey;
  feedTwap: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  sourceRing0: PublicKey;
  sourceConfig0: PublicKey;
  baseVault0: PublicKey;
  quoteVault0: PublicKey;
  poolOrMarket0: PublicKey;
  ammConfig0: PublicKey;
  sourceRing1: PublicKey;
  sourceConfig1: PublicKey;
  baseVault1: PublicKey;
  quoteVault1: PublicKey;
  poolOrMarket1: PublicKey;
  ammConfig1: PublicKey;
  refreshes: [RefreshSourceRingFromCpmmArgs, RefreshSourceRingFromCpmmArgs];
  policy: RefreshTwapPolicy;
  programId?: PublicKey;
}): TransactionInstruction {
  if (args.ammConfig0 == null || args.ammConfig1 == null) {
    throw new Error("MissingAmmConfig");
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.feedTwap, isSigner: false, isWritable: true },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.sourceRing0, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig0, isSigner: false, isWritable: false },
      { pubkey: args.baseVault0, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault0, isSigner: false, isWritable: false },
      { pubkey: args.poolOrMarket0, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig0, isSigner: false, isWritable: false },
      { pubkey: args.sourceRing1, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig1, isSigner: false, isWritable: false },
      { pubkey: args.baseVault1, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault1, isSigner: false, isWritable: false },
      { pubkey: args.poolOrMarket1, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig1, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshTwoCpmmSourcesAndFeedTwapData({
      refreshes: args.refreshes,
      policy: args.policy,
    }),
  });
}

export function encodeRefreshThreeCpmmSourcesAndFeedTwapData(args: {
  refreshes: [
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
  ];
  policy: RefreshTwapPolicy;
}): Buffer {
  if (args.refreshes.length !== 3) {
    throw new Error("InvalidRefreshThreeCpmmSourcesCount");
  }
  const [first, second, third] = args.refreshes;
  if (first.sourceIndex >= second.sourceIndex || second.sourceIndex >= third.sourceIndex) {
    throw new Error("InvalidRefreshThreeCpmmSourcesOrder");
  }
  if (
    !Buffer.from(first.feedId).equals(Buffer.from(second.feedId)) ||
    !Buffer.from(first.feedId).equals(Buffer.from(third.feedId)) ||
    !Buffer.from(first.feedId).equals(Buffer.from(args.policy.expectedFeedId))
  ) {
    throw new Error("InvalidRefreshThreeCpmmSourcesFeed");
  }
  const refresh0 = encodeRefreshSourceRingFromCpmmData(first).subarray(1);
  const refresh1 = encodeRefreshSourceRingFromCpmmData(second).subarray(1);
  const refresh2 = encodeRefreshSourceRingFromCpmmData(third).subarray(1);
  const policy = encodeRefreshFeedTwapFromRingsData(args.policy).subarray(1);
  const out = Buffer.concat([
    Buffer.from([REFRESH_THREE_CPMM_SOURCES_AND_FEED_TWAP_TAG]),
    refresh0,
    refresh1,
    refresh2,
    policy,
  ]);
  if (out.length !== 1 + REFRESH_THREE_CPMM_SOURCES_AND_FEED_TWAP_LEN) {
    throw new Error("InvalidRefreshThreeCpmmSourcesAndFeedTwapLength");
  }
  return out;
}

export function createRefreshThreeCpmmSourcesAndFeedTwapInstruction(args: {
  payer: PublicKey;
  feedTwap: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  sourceRing0: PublicKey;
  sourceConfig0: PublicKey;
  baseVault0: PublicKey;
  quoteVault0: PublicKey;
  poolOrMarket0: PublicKey;
  ammConfig0: PublicKey;
  sourceRing1: PublicKey;
  sourceConfig1: PublicKey;
  baseVault1: PublicKey;
  quoteVault1: PublicKey;
  poolOrMarket1: PublicKey;
  ammConfig1: PublicKey;
  sourceRing2: PublicKey;
  sourceConfig2: PublicKey;
  baseVault2: PublicKey;
  quoteVault2: PublicKey;
  poolOrMarket2: PublicKey;
  ammConfig2: PublicKey;
  refreshes: [
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
  ];
  policy: RefreshTwapPolicy;
  programId?: PublicKey;
}): TransactionInstruction {
  if (
    args.ammConfig0 == null ||
    args.ammConfig1 == null ||
    args.ammConfig2 == null
  ) {
    throw new Error("MissingAmmConfig");
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.feedTwap, isSigner: false, isWritable: true },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.sourceRing0, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig0, isSigner: false, isWritable: false },
      { pubkey: args.baseVault0, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault0, isSigner: false, isWritable: false },
      { pubkey: args.poolOrMarket0, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig0, isSigner: false, isWritable: false },
      { pubkey: args.sourceRing1, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig1, isSigner: false, isWritable: false },
      { pubkey: args.baseVault1, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault1, isSigner: false, isWritable: false },
      { pubkey: args.poolOrMarket1, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig1, isSigner: false, isWritable: false },
      { pubkey: args.sourceRing2, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig2, isSigner: false, isWritable: false },
      { pubkey: args.baseVault2, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault2, isSigner: false, isWritable: false },
      { pubkey: args.poolOrMarket2, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig2, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshThreeCpmmSourcesAndFeedTwapData({
      refreshes: args.refreshes,
      policy: args.policy,
    }),
  });
}

export function encodeRefreshFourCpmmSourcesAndFeedTwapData(args: {
  refreshes: [
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
  ];
  policy: RefreshTwapPolicy;
}): Buffer {
  if (args.refreshes.length !== 4) {
    throw new Error("InvalidRefreshFourCpmmSourcesCount");
  }
  const [first, second, third, fourth] = args.refreshes;
  if (
    first.sourceIndex >= second.sourceIndex ||
    second.sourceIndex >= third.sourceIndex ||
    third.sourceIndex >= fourth.sourceIndex
  ) {
    throw new Error("InvalidRefreshFourCpmmSourcesOrder");
  }
  if (
    !Buffer.from(first.feedId).equals(Buffer.from(second.feedId)) ||
    !Buffer.from(first.feedId).equals(Buffer.from(third.feedId)) ||
    !Buffer.from(first.feedId).equals(Buffer.from(fourth.feedId)) ||
    !Buffer.from(first.feedId).equals(Buffer.from(args.policy.expectedFeedId))
  ) {
    throw new Error("InvalidRefreshFourCpmmSourcesFeed");
  }
  const refresh0 = encodeRefreshSourceRingFromCpmmData(first).subarray(1);
  const refresh1 = encodeRefreshSourceRingFromCpmmData(second).subarray(1);
  const refresh2 = encodeRefreshSourceRingFromCpmmData(third).subarray(1);
  const refresh3 = encodeRefreshSourceRingFromCpmmData(fourth).subarray(1);
  const policy = encodeRefreshFeedTwapFromRingsData(args.policy).subarray(1);
  const out = Buffer.concat([
    Buffer.from([REFRESH_FOUR_CPMM_SOURCES_AND_FEED_TWAP_TAG]),
    refresh0,
    refresh1,
    refresh2,
    refresh3,
    policy,
  ]);
  if (out.length !== 1 + REFRESH_FOUR_CPMM_SOURCES_AND_FEED_TWAP_LEN) {
    throw new Error("InvalidRefreshFourCpmmSourcesAndFeedTwapLength");
  }
  return out;
}

export function createRefreshFourCpmmSourcesAndFeedTwapInstruction(args: {
  payer: PublicKey;
  feedTwap: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  sourceRing0: PublicKey;
  sourceConfig0: PublicKey;
  baseVault0: PublicKey;
  quoteVault0: PublicKey;
  poolOrMarket0: PublicKey;
  ammConfig0: PublicKey;
  sourceRing1: PublicKey;
  sourceConfig1: PublicKey;
  baseVault1: PublicKey;
  quoteVault1: PublicKey;
  poolOrMarket1: PublicKey;
  ammConfig1: PublicKey;
  sourceRing2: PublicKey;
  sourceConfig2: PublicKey;
  baseVault2: PublicKey;
  quoteVault2: PublicKey;
  poolOrMarket2: PublicKey;
  ammConfig2: PublicKey;
  sourceRing3: PublicKey;
  sourceConfig3: PublicKey;
  baseVault3: PublicKey;
  quoteVault3: PublicKey;
  poolOrMarket3: PublicKey;
  ammConfig3: PublicKey;
  refreshes: [
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
  ];
  policy: RefreshTwapPolicy;
  programId?: PublicKey;
}): TransactionInstruction {
  if (
    args.ammConfig0 == null ||
    args.ammConfig1 == null ||
    args.ammConfig2 == null ||
    args.ammConfig3 == null
  ) {
    throw new Error("MissingAmmConfig");
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.feedTwap, isSigner: false, isWritable: true },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.sourceRing0, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig0, isSigner: false, isWritable: false },
      { pubkey: args.baseVault0, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault0, isSigner: false, isWritable: false },
      { pubkey: args.poolOrMarket0, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig0, isSigner: false, isWritable: false },
      { pubkey: args.sourceRing1, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig1, isSigner: false, isWritable: false },
      { pubkey: args.baseVault1, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault1, isSigner: false, isWritable: false },
      { pubkey: args.poolOrMarket1, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig1, isSigner: false, isWritable: false },
      { pubkey: args.sourceRing2, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig2, isSigner: false, isWritable: false },
      { pubkey: args.baseVault2, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault2, isSigner: false, isWritable: false },
      { pubkey: args.poolOrMarket2, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig2, isSigner: false, isWritable: false },
      { pubkey: args.sourceRing3, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig3, isSigner: false, isWritable: false },
      { pubkey: args.baseVault3, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault3, isSigner: false, isWritable: false },
      { pubkey: args.poolOrMarket3, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig3, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshFourCpmmSourcesAndFeedTwapData({
      refreshes: args.refreshes,
      policy: args.policy,
    }),
  });
}

export function encodeRefreshFiveCpmmSourcesAndFeedTwapData(args: {
  refreshes: [
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
  ];
  policy: RefreshTwapPolicy;
}): Buffer {
  if (args.refreshes.length !== 5) {
    throw new Error("InvalidRefreshFiveCpmmSourcesCount");
  }
  const [first, second, third, fourth, fifth] = args.refreshes;
  if (
    first.sourceIndex >= second.sourceIndex ||
    second.sourceIndex >= third.sourceIndex ||
    third.sourceIndex >= fourth.sourceIndex ||
    fourth.sourceIndex >= fifth.sourceIndex
  ) {
    throw new Error("InvalidRefreshFiveCpmmSourcesOrder");
  }
  if (
    !Buffer.from(first.feedId).equals(Buffer.from(second.feedId)) ||
    !Buffer.from(first.feedId).equals(Buffer.from(third.feedId)) ||
    !Buffer.from(first.feedId).equals(Buffer.from(fourth.feedId)) ||
    !Buffer.from(first.feedId).equals(Buffer.from(fifth.feedId)) ||
    !Buffer.from(first.feedId).equals(Buffer.from(args.policy.expectedFeedId))
  ) {
    throw new Error("InvalidRefreshFiveCpmmSourcesFeed");
  }
  const refresh0 = encodeRefreshSourceRingFromCpmmData(first).subarray(1);
  const refresh1 = encodeRefreshSourceRingFromCpmmData(second).subarray(1);
  const refresh2 = encodeRefreshSourceRingFromCpmmData(third).subarray(1);
  const refresh3 = encodeRefreshSourceRingFromCpmmData(fourth).subarray(1);
  const refresh4 = encodeRefreshSourceRingFromCpmmData(fifth).subarray(1);
  const policy = encodeRefreshFeedTwapFromRingsData(args.policy).subarray(1);
  const out = Buffer.concat([
    Buffer.from([REFRESH_FIVE_CPMM_SOURCES_AND_FEED_TWAP_TAG]),
    refresh0,
    refresh1,
    refresh2,
    refresh3,
    refresh4,
    policy,
  ]);
  if (out.length !== 1 + REFRESH_FIVE_CPMM_SOURCES_AND_FEED_TWAP_LEN) {
    throw new Error("InvalidRefreshFiveCpmmSourcesAndFeedTwapLength");
  }
  return out;
}

export function createRefreshFiveCpmmSourcesAndFeedTwapInstruction(args: {
  payer: PublicKey;
  feedTwap: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  sourceRing0: PublicKey;
  sourceConfig0: PublicKey;
  baseVault0: PublicKey;
  quoteVault0: PublicKey;
  poolOrMarket0: PublicKey;
  ammConfig0: PublicKey;
  sourceRing1: PublicKey;
  sourceConfig1: PublicKey;
  baseVault1: PublicKey;
  quoteVault1: PublicKey;
  poolOrMarket1: PublicKey;
  ammConfig1: PublicKey;
  sourceRing2: PublicKey;
  sourceConfig2: PublicKey;
  baseVault2: PublicKey;
  quoteVault2: PublicKey;
  poolOrMarket2: PublicKey;
  ammConfig2: PublicKey;
  sourceRing3: PublicKey;
  sourceConfig3: PublicKey;
  baseVault3: PublicKey;
  quoteVault3: PublicKey;
  poolOrMarket3: PublicKey;
  ammConfig3: PublicKey;
  sourceRing4: PublicKey;
  sourceConfig4: PublicKey;
  baseVault4: PublicKey;
  quoteVault4: PublicKey;
  poolOrMarket4: PublicKey;
  ammConfig4: PublicKey;
  refreshes: [
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
  ];
  policy: RefreshTwapPolicy;
  programId?: PublicKey;
}): TransactionInstruction {
  if (
    args.ammConfig0 == null ||
    args.ammConfig1 == null ||
    args.ammConfig2 == null ||
    args.ammConfig3 == null ||
    args.ammConfig4 == null
  ) {
    throw new Error("MissingAmmConfig");
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.feedTwap, isSigner: false, isWritable: true },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: false },
      { pubkey: args.sourceRing0, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig0, isSigner: false, isWritable: false },
      { pubkey: args.baseVault0, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault0, isSigner: false, isWritable: false },
      { pubkey: args.poolOrMarket0, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig0, isSigner: false, isWritable: false },
      { pubkey: args.sourceRing1, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig1, isSigner: false, isWritable: false },
      { pubkey: args.baseVault1, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault1, isSigner: false, isWritable: false },
      { pubkey: args.poolOrMarket1, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig1, isSigner: false, isWritable: false },
      { pubkey: args.sourceRing2, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig2, isSigner: false, isWritable: false },
      { pubkey: args.baseVault2, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault2, isSigner: false, isWritable: false },
      { pubkey: args.poolOrMarket2, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig2, isSigner: false, isWritable: false },
      { pubkey: args.sourceRing3, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig3, isSigner: false, isWritable: false },
      { pubkey: args.baseVault3, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault3, isSigner: false, isWritable: false },
      { pubkey: args.poolOrMarket3, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig3, isSigner: false, isWritable: false },
      { pubkey: args.sourceRing4, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig4, isSigner: false, isWritable: false },
      { pubkey: args.baseVault4, isSigner: false, isWritable: false },
      { pubkey: args.quoteVault4, isSigner: false, isWritable: false },
      { pubkey: args.poolOrMarket4, isSigner: false, isWritable: false },
      { pubkey: args.ammConfig4, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeRefreshFiveCpmmSourcesAndFeedTwapData({
      refreshes: args.refreshes,
      policy: args.policy,
    }),
  });
}

function encodeCreateFeedConfigCompactData(
  args: CompactCreateFeedConfigArgs,
): Buffer {
  if (args.feedId.length !== 32) {
    throw new Error("Expected32Bytes");
  }
  if (
    isZero32(args.feedId) ||
    !Number.isInteger(args.priceExponent) ||
    args.priceExponent < -36 ||
    args.priceExponent > 19 ||
    !Number.isInteger(args.riskTier) ||
    args.riskTier < RiskTier.TierC ||
    args.riskTier > RiskTier.TierA ||
    !Number.isInteger(args.baseDecimals) ||
    args.baseDecimals < 0 ||
    args.baseDecimals > 18 ||
    !Number.isInteger(args.quoteDecimals) ||
    args.quoteDecimals < 0 ||
    args.quoteDecimals > 18
  ) {
    throw new Error("InvalidCompactCreateFeedConfigArgs");
  }
  const out = Buffer.alloc(1 + CREATE_FEED_CONFIG_COMPACT_LEN);
  let offset = 0;
  out[offset] = CREATE_FEED_CONFIG_COMPACT_TAG;
  offset += 1;
  offset = putBytes(out, offset, args.feedId);
  out.writeInt32LE(args.priceExponent, offset);
  offset += 4;
  out[offset] = args.riskTier;
  offset += 1;
  out[offset] = args.baseDecimals;
  offset += 1;
  out[offset] = args.quoteDecimals;
  return out;
}

function createFeedConfigCompactInstruction(args: {
  payer: PublicKey;
  authority: PublicKey;
  registry: PublicKey;
  feedReservation: PublicKey;
  feedConfig: PublicKey;
  config: CompactCreateFeedConfigArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.authority, isSigner: true, isWritable: false },
      { pubkey: args.registry, isSigner: false, isWritable: false },
      { pubkey: args.feedReservation, isSigner: false, isWritable: true },
      { pubkey: args.feedConfig, isSigner: false, isWritable: true },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeCreateFeedConfigCompactData(args.config),
  });
}

export function encodeCreateFeedConfigWithAdminV1Data(
  args: CreateFeedConfigWithAdminV1Args,
): Buffer {
  if (
    args.expectedAdminConfigRevision <= 0n ||
    args.expectedAdminConfigRevision > U64_MAX
  ) {
    throw new Error("InvalidCreateFeedConfigWithAdminV1Args");
  }
  const compact = encodeCreateFeedConfigCompactData(args.config);
  const out = Buffer.alloc(1 + CREATE_FEED_CONFIG_WITH_ADMIN_V1_LEN);
  compact.copy(out, 0, 0, 1 + CREATE_FEED_CONFIG_COMPACT_LEN);
  out[0] = CREATE_FEED_CONFIG_WITH_ADMIN_V1_TAG;
  let offset = 1 + CREATE_FEED_CONFIG_COMPACT_LEN;
  out.writeBigUInt64LE(args.expectedAdminConfigRevision, offset);
  return out;
}

export function createUpsertAdminConfigV1Instruction(args: {
  payer: PublicKey;
  authority: PublicKey;
  adminConfig: PublicKey;
  adminConfigHeader: Uint8Array;
  programId?: PublicKey;
}): TransactionInstruction {
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  if (args.adminConfigHeader.length !== UPSERT_ADMIN_CONFIG_V1_LEN) {
    throw new Error("InvalidAdminConfigHeaderLength");
  }
  const header = decodeAdminConfigHeader(args.adminConfigHeader);
  const [expectedAdminConfig, expectedBump] = findAdminConfigPda(1, programId);
  if (!args.adminConfig.equals(expectedAdminConfig)) {
    throw new Error("InvalidAdminConfigAddress");
  }
  if (!sameBytes(header.adminAuthority, args.authority.toBytes())) {
    throw new Error("InvalidGovernanceAuthority");
  }
  if (header.bump !== expectedBump) {
    throw new Error("InvalidAdminConfigAddress");
  }
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.authority, isSigner: true, isWritable: false },
      { pubkey: args.adminConfig, isSigner: false, isWritable: true },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([
      Buffer.from([UPSERT_ADMIN_CONFIG_V1_TAG]),
      Buffer.from(args.adminConfigHeader),
    ]),
  });
}

export function createFeedConfigWithAdminV1Instruction(args: {
  payer: PublicKey;
  authority: PublicKey;
  registry: PublicKey;
  feedReservation: PublicKey;
  feedConfig: PublicKey;
  adminConfig: PublicKey;
  config: CreateFeedConfigWithAdminV1Args;
  collateral?: {
    feedCollateralLock: PublicKey;
    creatorCollateralTokenAccount: PublicKey;
    collateralMint: PublicKey;
    tokenProgram?: PublicKey;
    cluster: MimirCluster;
  };
  programId?: PublicKey;
}): TransactionInstruction {
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  const [expectedRegistry] = findOracleRegistryPda(0, programId);
  const [expectedAdminConfig] = findAdminConfigPda(1, programId);
  const [expectedFeedReservation] = findFeedReservationPda(
    args.config.config.feedId,
    programId,
  );
  const [expectedFeedConfig] = findFeedConfigPda(args.config.config.feedId, programId);
  if (!args.feedReservation.equals(expectedFeedReservation)) {
    throw new Error("InvalidFeedReservation");
  }
  if (!args.feedConfig.equals(expectedFeedConfig)) {
    throw new Error("InvalidFeedConfig");
  }
  if (!args.registry.equals(expectedRegistry)) {
    throw new Error("InvalidRegistryAddress");
  }
  if (!args.adminConfig.equals(expectedAdminConfig)) {
    throw new Error("InvalidAdminConfigAddress");
  }
  if (args.collateral) {
    const [expectedCollateralLock] = findFeedCollateralLockPda(
      args.config.config.feedId,
      programId,
    );
    if (!args.collateral.feedCollateralLock.equals(expectedCollateralLock)) {
      throw new Error("InvalidFeedCollateralLock");
    }
    if (
      !isMimirAdmittedFeedCreationCollateralMint(
        args.collateral.collateralMint,
        args.collateral.cluster,
      )
    ) {
      throw new Error("UnsupportedFeedCreationCollateralMint");
    }
    const collateralTokenProgram =
      args.collateral.tokenProgram ?? CANONICAL_SPL_TOKEN_PROGRAM_ID;
    if (!collateralTokenProgram.equals(CANONICAL_SPL_TOKEN_PROGRAM_ID)) {
      throw new Error("InvalidFeedCollateralTokenProgram");
    }
  }
  const keys: AccountMeta[] = [
    { pubkey: args.payer, isSigner: true, isWritable: true },
    { pubkey: args.authority, isSigner: true, isWritable: false },
    { pubkey: args.registry, isSigner: false, isWritable: false },
    { pubkey: args.feedReservation, isSigner: false, isWritable: true },
    { pubkey: args.feedConfig, isSigner: false, isWritable: true },
    { pubkey: args.adminConfig, isSigner: false, isWritable: false },
    { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
  ];
  if (args.collateral) {
    keys.push(
      {
        pubkey: args.collateral.feedCollateralLock,
        isSigner: false,
        isWritable: true,
      },
      {
        pubkey: args.collateral.creatorCollateralTokenAccount,
        isSigner: false,
        isWritable: true,
      },
      { pubkey: args.collateral.collateralMint, isSigner: false, isWritable: true },
      {
        pubkey: args.collateral.tokenProgram ?? CANONICAL_SPL_TOKEN_PROGRAM_ID,
        isSigner: false,
        isWritable: false,
      },
    );
  }
  return new TransactionInstruction({
    programId,
    keys,
    data: encodeCreateFeedConfigWithAdminV1Data(args.config),
  });
}

export function encodePromoteFeedConfigCompactData(
  args: CompactPromoteFeedConfigArgs,
): Buffer {
  if (args.feedId.length !== 32) throw new Error("Expected32Bytes");
  if (isZero32(args.feedId)) {
    throw new Error("InvalidCompactPromoteFeedConfigArgs");
  }
  if (
    args.minCoverageRatioBps === 0 ||
    args.minCoverageRatioBps > 10_000 ||
    !isU16(args.maxConfidenceBps) ||
    args.maxConfidenceBps === 0 ||
    args.maxConfidenceBps > 10_000 ||
    !isU16(args.maxSnapshotAgeSlots) ||
    args.maxSnapshotAgeSlots === 0
  ) {
    throw new Error("InvalidCompactPromoteFeedConfigArgs");
  }
  const out = Buffer.alloc(1 + PROMOTE_FEED_CONFIG_COMPACT_LEN);
  let offset = 0;
  out[offset] = PROMOTE_FEED_CONFIG_COMPACT_TAG;
  offset += 1;
  Buffer.from(args.feedId).copy(out, offset);
  offset += 32;
  out.writeUInt16LE(args.minCoverageRatioBps, offset);
  offset += 2;
  out.writeUInt16LE(args.maxConfidenceBps, offset);
  offset += 2;
  out.writeUInt16LE(args.maxSnapshotAgeSlots, offset);
  return out;
}

export function encodeCreateSourcingPlanCompactData(
  args: CompactCreateSourcingPlanArgs,
): Buffer {
  if (
    args.feedId.length !== 32 ||
    args.sourceSetHash.length !== 32 ||
    args.accountsHash.length !== 32 ||
    args.planHash.length !== 32 ||
    args.anchorPolicyHash.length !== 32 ||
    args.nativeExceptionHash.length !== 32
  ) {
    throw new Error("Expected32Bytes");
  }
  if (
    isZero32(args.feedId) ||
    isZero32(args.sourceSetHash) ||
    isZero32(args.accountsHash) ||
    isZero32(args.planHash) ||
    isZero32(args.anchorPolicyHash) ||
    !isU16(args.planId) ||
    !isU16(args.planVersion) ||
    !Number.isInteger(args.profile) ||
    args.profile < 0 ||
    args.profile > 4 ||
    !Number.isInteger(args.riskTier) ||
    args.riskTier < RiskTier.TierC ||
    args.riskTier > RiskTier.TierA ||
    !Number.isInteger(args.minSources) ||
    args.minSources <= 0 ||
    args.minSources > MAX_TWAP_AGGREGATION_SOURCES ||
    !Number.isInteger(args.minVenues) ||
    args.minVenues <= 0 ||
    args.minVenues > MAX_TWAP_AGGREGATION_SOURCES ||
    !Number.isInteger(args.minCorrelationGroups) ||
    args.minCorrelationGroups <= 0 ||
    args.minCorrelationGroups > MAX_TWAP_AGGREGATION_SOURCES ||
    !isU16(args.maxDispersionBps) ||
    args.maxDispersionBps <= 0 ||
    args.maxDispersionBps > 10_000 ||
    !isU16(args.maxSourceActivityAgeSlots) ||
    args.maxSourceActivityAgeSlots <= 0 ||
    !isU16(args.minCoverageRatioBps) ||
    args.minCoverageRatioBps <= 0 ||
    args.minCoverageRatioBps > 10_000 ||
    !isU16(args.maxConfidenceBps) ||
    args.maxConfidenceBps <= 0 ||
    args.maxConfidenceBps > 9_999 ||
    !isU16(args.maxSnapshotAgeSlots) ||
    args.maxSnapshotAgeSlots <= 0 ||
    ((args.riskTier === RiskTier.TierA && isZero32(args.nativeExceptionHash)) ||
      (args.riskTier !== RiskTier.TierA && !isZero32(args.nativeExceptionHash))) ||
    args.adapterMask <= 0n ||
    args.adapterMask > U64_MAX
  ) {
    throw new Error("InvalidCompactSourcingPlanArgs");
  }
  const out = Buffer.alloc(1 + CREATE_SOURCING_PLAN_COMPACT_LEN);
  let offset = 0;
  out[offset] = CREATE_SOURCING_PLAN_COMPACT_TAG;
  offset += 1;
  offset = putBytes(out, offset, args.feedId);
  out.writeUInt16LE(args.planId, offset);
  offset += 2;
  out.writeUInt16LE(args.planVersion, offset);
  offset += 2;
  out[offset] = args.profile;
  offset += 1;
  out[offset] = args.riskTier;
  offset += 1;
  out[offset] = args.minSources;
  offset += 1;
  out[offset] = args.minVenues;
  offset += 1;
  out[offset] = args.minCorrelationGroups;
  offset += 1;
  out.writeUInt16LE(args.maxDispersionBps, offset);
  offset += 2;
  out.writeUInt16LE(args.maxSourceActivityAgeSlots, offset);
  offset += 2;
  out.writeUInt16LE(args.minCoverageRatioBps, offset);
  offset += 2;
  out.writeUInt16LE(args.maxConfidenceBps, offset);
  offset += 2;
  out.writeUInt16LE(args.maxSnapshotAgeSlots, offset);
  offset += 2;
  offset = putBytes(out, offset, args.sourceSetHash);
  offset = putBytes(out, offset, args.accountsHash);
  offset = putBytes(out, offset, args.planHash);
  offset = putBytes(out, offset, args.anchorPolicyHash);
  offset = putBytes(out, offset, args.nativeExceptionHash);
  out.writeBigUInt64LE(args.adapterMask, offset);
  return out;
}

export function compactSourcingPlanArgsFromHeader(
  sourcingPlanHeader: Uint8Array,
): CompactCreateSourcingPlanArgs {
  if (sourcingPlanHeader.length !== SOURCING_PLAN_HEADER_LEN) {
    throw new Error("InvalidSourcingPlanHeaderLength");
  }
  const data = Buffer.from(sourcingPlanHeader);
  return {
    feedId: data.subarray(PLAN_OFFSETS.feedId, PLAN_OFFSETS.feedId + 32),
    planId: data.readUInt16LE(PLAN_OFFSETS.planId),
    planVersion: data.readUInt16LE(PLAN_OFFSETS.planVersion),
    profile: data[PLAN_OFFSETS.profile],
    riskTier: data[PLAN_OFFSETS.riskTier],
    minSources: data[PLAN_OFFSETS.minSources],
    minVenues: data[PLAN_OFFSETS.minVenues],
    minCorrelationGroups: data[PLAN_OFFSETS.minCorrelationGroups],
    maxDispersionBps: data.readUInt16LE(PLAN_OFFSETS.maxDispersionBps),
    maxSourceActivityAgeSlots: data.readUInt16LE(
      PLAN_OFFSETS.maxSourceActivityAgeSlots,
    ),
    minCoverageRatioBps: 10_000,
    maxConfidenceBps: 100,
    maxSnapshotAgeSlots: data.readUInt16LE(PLAN_OFFSETS.maxSourceActivityAgeSlots),
    sourceSetHash: data.subarray(
      PLAN_OFFSETS.sourceSetHash,
      PLAN_OFFSETS.sourceSetHash + 32,
    ),
    accountsHash: data.subarray(
      PLAN_OFFSETS.accountsHash,
      PLAN_OFFSETS.accountsHash + 32,
    ),
    planHash: data.subarray(PLAN_OFFSETS.planHash, PLAN_OFFSETS.planHash + 32),
    anchorPolicyHash: data.subarray(
      PLAN_OFFSETS.anchorPolicyHash,
      PLAN_OFFSETS.anchorPolicyHash + 32,
    ),
    nativeExceptionHash: Buffer.alloc(32),
    adapterMask: data.readBigUInt64LE(PLAN_OFFSETS.adapterMask),
  };
}

export function createSourcingPlanCompactInstruction(args: {
  payer: PublicKey;
  authority: PublicKey;
  registry: PublicKey;
  feedConfig: PublicKey;
  feedTwap: PublicKey;
  sourcingPlan: PublicKey;
  feedReservation?: PublicKey;
  sourceConfigs: readonly PublicKey[];
  sourcingPlanArgs: CompactCreateSourcingPlanArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  if (
    args.sourceConfigs.length === 0 ||
    args.sourceConfigs.length > MAX_TWAP_AGGREGATION_SOURCES
  ) {
    throw new Error("InvalidSourcingPlanSourceConfigs");
  }
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.authority, isSigner: true, isWritable: false },
      { pubkey: args.registry, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: true },
      { pubkey: args.feedTwap, isSigner: false, isWritable: false },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: true },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
      {
        pubkey: feedReservationAccount(
          args.feedReservation,
          args.sourcingPlanArgs.feedId,
          programId,
        ),
        isSigner: false,
        isWritable: false,
      },
      ...args.sourceConfigs.map((pubkey) => ({
        pubkey,
        isSigner: false,
        isWritable: false,
      })),
    ],
    data: encodeCreateSourcingPlanCompactData(args.sourcingPlanArgs),
  });
}

export function encodeReserveFeedIdData(
  feedReservationHeader: Uint8Array,
): Buffer {
  if (feedReservationHeader.length !== FEED_RESERVATION_HEADER_LEN) {
    throw new Error("InvalidFeedReservationHeaderLength");
  }
  return Buffer.concat([
    Buffer.from([RESERVE_FEED_ID_TAG]),
    Buffer.from(feedReservationHeader),
  ]);
}

export function createReserveFeedIdInstruction(args: {
  payer: PublicKey;
  authority: PublicKey;
  registry: PublicKey;
  feedReservation: PublicKey;
  feedReservationHeader: Uint8Array;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.authority, isSigner: true, isWritable: false },
      { pubkey: args.registry, isSigner: false, isWritable: false },
      { pubkey: args.feedReservation, isSigner: false, isWritable: true },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeReserveFeedIdData(args.feedReservationHeader),
  });
}

export function encodeReclaimFeedReservationData(feedId: Uint8Array): Buffer {
  if (feedId.length !== 32) throw new Error("Expected32Bytes");
  if (isZero32(feedId)) throw new Error("InvalidReclaimFeedReservationArgs");
  const out = Buffer.alloc(1 + RECLAIM_FEED_RESERVATION_LEN);
  out[0] = RECLAIM_FEED_RESERVATION_TAG;
  Buffer.from(feedId).copy(out, 1);
  return out;
}

export function reclaimFeedReservationInstruction(args: {
  authority: PublicKey;
  registry: PublicKey;
  feedReservation: PublicKey;
  feedConfig: PublicKey;
  feedId: Uint8Array;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.authority, isSigner: true, isWritable: true },
      { pubkey: args.registry, isSigner: false, isWritable: false },
      { pubkey: args.feedReservation, isSigner: false, isWritable: true },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
    ],
    data: encodeReclaimFeedReservationData(args.feedId),
  });
}

export function encodeClaimRefreshFeesV1Data(args: ClaimRefreshFeesV1Args): Buffer {
  if (args.feedId.length !== 32) throw new Error("Expected32Bytes");
  if (isZero32(args.feedId)) throw new Error("InvalidClaimRefreshFeesArgs");
  assertU64(args.expectedOwnerClaimedLamports, "InvalidClaimRefreshFeesArgs");
  assertU64(args.claimAmountLamports, "InvalidClaimRefreshFeesArgs");
  if (args.claimAmountLamports === 0n) throw new Error("InvalidClaimRefreshFeesArgs");
  const out = Buffer.alloc(1 + CLAIM_REFRESH_FEES_V1_LEN);
  out[0] = CLAIM_REFRESH_FEES_V1_TAG;
  Buffer.from(args.feedId).copy(out, 1);
  out.writeBigUInt64LE(args.expectedOwnerClaimedLamports, 33);
  out.writeBigUInt64LE(args.claimAmountLamports, 41);
  return out;
}

export function createClaimRefreshFeesV1Instruction(args: {
  feedFeeVault?: PublicKey;
  compositeFeedConfig?: PublicKey;
  currentOwner: PublicKey;
  coreAsset: PublicKey;
  claim: ClaimRefreshFeesV1Args;
  programId?: PublicKey;
}): TransactionInstruction {
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  const [feedFeeVault] = findFeedFeeVaultPda(args.claim.feedId, programId);
  const [compositeFeedConfig] = findCompositeFeedConfigPda(args.claim.feedId, programId);
  if (args.feedFeeVault != null && !args.feedFeeVault.equals(feedFeeVault)) {
    throw new Error("InvalidFeedFeeVault");
  }
  if (args.compositeFeedConfig != null && !args.compositeFeedConfig.equals(compositeFeedConfig)) {
    throw new Error("InvalidCompositeFeedConfig");
  }
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: args.currentOwner, isSigner: true, isWritable: true },
      { pubkey: compositeFeedConfig, isSigner: false, isWritable: false },
      { pubkey: feedFeeVault, isSigner: false, isWritable: true },
      { pubkey: args.coreAsset, isSigner: false, isWritable: false },
    ],
    data: encodeClaimRefreshFeesV1Data(args.claim),
  });
}

export function encodeCloseStaleProofOrBucketV1Data(): Buffer {
  const out = Buffer.alloc(1 + CLOSE_STALE_PROOF_OR_BUCKET_V1_LEN);
  out[0] = CLOSE_STALE_PROOF_OR_BUCKET_V1_TAG;
  return out;
}

export function createCloseStaleProofOrBucketV1Instruction(args: {
  caller: PublicKey;
  target: PublicKey;
  feedTwap: PublicKey;
  adminConfig: PublicKey;
  recipient: PublicKey;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.caller, isSigner: true, isWritable: false },
      { pubkey: args.target, isSigner: false, isWritable: true },
      { pubkey: args.feedTwap, isSigner: false, isWritable: false },
      { pubkey: args.adminConfig, isSigner: false, isWritable: false },
      { pubkey: args.recipient, isSigner: false, isWritable: true },
    ],
    data: encodeCloseStaleProofOrBucketV1Data(),
  });
}

function hashv(items: readonly Uint8Array[]): Buffer {
  const hash = createHash("sha256");
  for (const item of items) {
    hash.update(Buffer.from(item));
  }
  return hash.digest();
}

function assertU64(value: bigint, name: string): void {
  if (value < 0n || value > U64_MAX) {
    throw new Error(name);
  }
}

function assertU128(value: bigint, name: string): void {
  if (value < 0n || value > U128_MAX) {
    throw new Error(name);
  }
}

function assertPriceExponent(value: number, name: string): void {
  if (!Number.isInteger(value) || value < -36 || value > 36) {
    throw new Error(name);
  }
}

function assertCompositeComponents(
  components: readonly CreateCompositeFeedConfigV1Args["components"][number][],
  _programId = CANONICAL_MIMIR_PROGRAM_ID,
): void {
  if (
    !Number.isInteger(components.length) ||
    components.length < MIN_COMPOSITE_COMPONENTS ||
    components.length > MAX_COMPOSITE_COMPONENTS
  ) {
    throw new Error("InvalidCompositeComponentCount");
  }

  for (let index = 0; index < components.length; index += 1) {
    const component = components[index];
    if (
      component.feedId.length !== 32 ||
      component.sourceConfig.length !== 32 ||
      isZero32(component.feedId) ||
      isZero32(component.sourceConfig)
    ) {
      throw new Error("InvalidCompositeComponent");
    }
    assertU128(component.quantityX64, "InvalidCompositeQuantity");
    if (component.quantityX64 === 0n) {
      throw new Error("InvalidCompositeQuantity");
    }
    for (let previous = 0; previous < index; previous += 1) {
      const prior = components[previous];
      if (
        sameBytes(prior.feedId, component.feedId) ||
        sameBytes(prior.sourceConfig, component.sourceConfig)
      ) {
        throw new Error("DuplicateCompositeComponent");
      }
    }
  }
}

function compareCompositeComponents(
  a: CreateCompositeFeedConfigV1Args["components"][number],
  b: CreateCompositeFeedConfigV1Args["components"][number],
): number {
  const feedDelta = Buffer.from(a.feedId).compare(Buffer.from(b.feedId));
  if (feedDelta !== 0) return feedDelta;
  const sourceDelta = Buffer.from(a.sourceConfig).compare(Buffer.from(b.sourceConfig));
  if (sourceDelta !== 0) return sourceDelta;
  if (a.quantityX64 < b.quantityX64) return -1;
  if (a.quantityX64 > b.quantityX64) return 1;
  return 0;
}

function canonicalCompositeComponents(
  components: readonly CreateCompositeFeedConfigV1Args["components"][number][],
): CreateCompositeFeedConfigV1Args["components"][number][] {
  assertCompositeComponents(components);
  return [...components].sort(compareCompositeComponents);
}

export function buildCompositeSumOfPricesComponents(
  components: readonly CompositeSumOfPricesComponentInput[],
): CreateCompositeFeedConfigV1Args["components"][number][] {
  const normalized = components.map((component) => ({
    feedId: component.feedId,
    sourceConfig: component.sourceConfig,
    quantityX64: component.quantityX64 ?? Q64,
  }));
  return canonicalCompositeComponents(normalized);
}

export function buildCompositeSumOfPricesConfig(
  args: BuildCompositeSumOfPricesConfigArgs,
): CreateCompositeFeedConfigV1Args {
  return {
    ...args,
    components: buildCompositeSumOfPricesComponents(args.components),
  };
}

export function computeCompositeComponentSetHash(
  args: Pick<
    CreateCompositeFeedConfigV1Args,
    "quoteMint" | "solConversionSourceConfig" | "components"
  >,
  programId = CANONICAL_MIMIR_PROGRAM_ID,
): Buffer {
  if (args.quoteMint.length !== 32 || isZero32(args.quoteMint)) {
    throw new Error("InvalidCompositeQuoteMint");
  }
  const solConversionSourceConfig =
    args.solConversionSourceConfig ?? Buffer.alloc(32);
  if (solConversionSourceConfig.length !== 32) {
    throw new Error("InvalidCompositeSolConversionSourceConfig");
  }
  const components = canonicalCompositeComponents(args.components);
  const items: Uint8Array[] = [
    Buffer.from("MIMIR_COMPOSITE_COMPONENTS_V1", "ascii"),
    Buffer.from(args.quoteMint),
    Buffer.from([components.length]),
    Buffer.from(solConversionSourceConfig),
  ];
  for (const component of components) {
    const quantity = Buffer.alloc(16);
    putU128(quantity, 0, component.quantityX64);
    items.push(Buffer.from(component.feedId));
    items.push(Buffer.from(component.sourceConfig));
    items.push(quantity);
  }
  return hashv(items);
}

export function deriveCompositeFeedId(
  args: Pick<
    CreateCompositeFeedConfigV1Args,
    "creator" | "quoteMint" | "solConversionSourceConfig" | "priceExponent" | "components"
  >,
  programId = CANONICAL_MIMIR_PROGRAM_ID,
): Buffer {
  if (
    args.creator.length !== 32 ||
    args.quoteMint.length !== 32 ||
    (args.solConversionSourceConfig != null &&
      args.solConversionSourceConfig.length !== 32) ||
    isZero32(args.creator) ||
    isZero32(args.quoteMint)
  ) {
    throw new Error("InvalidCompositeFeedConfig");
  }
  assertPriceExponent(args.priceExponent, "InvalidCompositeFeedConfig");
  const componentSetHash = computeCompositeComponentSetHash(args, programId);
  const priceExponent = Buffer.alloc(4);
  priceExponent.writeInt32LE(args.priceExponent, 0);
  return hashv([
    Buffer.from("MIMIR_COMPOSITE_FEED_ID_V1", "ascii"),
    Buffer.from(args.creator),
    Buffer.from(args.quoteMint),
    priceExponent,
    Buffer.from([canonicalCompositeComponents(args.components).length]),
    componentSetHash,
  ]);
}

export function encodeCompositeFeedConfigHeader(
  args: CreateCompositeFeedConfigV1Args,
  programId = CANONICAL_MIMIR_PROGRAM_ID,
): Buffer {
  if (
    args.creator.length !== 32 ||
    args.quoteMint.length !== 32 ||
    isZero32(args.creator) ||
    isZero32(args.quoteMint) ||
    !isU16(args.maxSnapshotAgeSlots) ||
    args.maxSnapshotAgeSlots === 0 ||
    !isU16(args.maxComponentSnapshotAgeSlots) ||
    args.maxComponentSnapshotAgeSlots === 0
  ) {
    throw new Error("InvalidCompositeFeedConfig");
  }
  assertPriceExponent(args.priceExponent, "InvalidCompositeFeedConfig");
  const quoteMint = new PublicKey(args.quoteMint);
  const cluster = args.cluster;
  if (cluster !== "mainnet" && cluster !== "localnet") {
    throw new Error("MissingCompositeCluster");
  }
  if (!isMimirAdmittedQuoteMint(quoteMint, cluster)) {
    throw new Error("InvalidCompositeQuoteMint");
  }
  if (quoteMint.equals(MIMIR_SOL_MINT) && args.solConversionSourceConfig != null &&
      !isZero32(args.solConversionSourceConfig)) {
    throw new Error("InvalidCompositeQuoteMint");
  }
  if (
    !isU16(args.maxComponentConfidenceBps) ||
    args.maxComponentConfidenceBps > 10_000
  ) {
    throw new Error("InvalidCompositeConfidenceBps");
  }
  if (
    !isU16(args.maxComponentDispersionBps) ||
    args.maxComponentDispersionBps > 10_000
  ) {
    throw new Error("InvalidCompositeDispersionBps");
  }
  assertU64(args.registryEpoch, "InvalidRegistryEpoch");
  assertU64(args.configRevision, "InvalidConfigRevision");
  assertU64(args.adminConfigRevisionAtCreation, "InvalidAdminConfigRevision");
  assertU64(args.refreshFeeLamports, "InvalidRefreshFee");
  if (args.refreshFeeLamports === 0n) throw new Error("InvalidRefreshFee");
  if (args.registryEpoch === 0n) throw new Error("InvalidRegistryEpoch");
  if (args.configRevision === 0n) throw new Error("InvalidConfigRevision");
  if (args.adminConfigRevisionAtCreation === 0n) {
    throw new Error("InvalidAdminConfigRevision");
  }
  const components = canonicalCompositeComponents(args.components);
  if (
    args.solConversionSourceConfig != null &&
    args.solConversionSourceConfig.length !== 32
  ) {
    throw new Error("InvalidCompositeSolConversionSourceConfig");
  }

  const compositeFeedId = deriveCompositeFeedId(args, programId);
  const componentSetHash = computeCompositeComponentSetHash(args, programId);
  const solConversionSourceConfig =
    args.solConversionSourceConfig ?? Buffer.alloc(32);
  const [, bump] = findCompositeFeedConfigPda(compositeFeedId, programId);
  const out = Buffer.alloc(COMPOSITE_FEED_CONFIG_HEADER_LEN);
  COMPOSITE_FEED_CONFIG_MAGIC.copy(out, COMPOSITE_CONFIG_OFFSETS.magic);
  out.writeUInt16LE(0, COMPOSITE_CONFIG_OFFSETS.version);
  out.writeUInt16LE(
    COMPOSITE_FEED_CONFIG_HEADER_LEN,
    COMPOSITE_CONFIG_OFFSETS.headerLen,
  );
  Buffer.from(compositeFeedId).copy(out, COMPOSITE_CONFIG_OFFSETS.feedId);
  Buffer.from(args.creator).copy(out, COMPOSITE_CONFIG_OFFSETS.creator);
  Buffer.from(args.quoteMint).copy(out, COMPOSITE_CONFIG_OFFSETS.quoteMint);
  Buffer.from(solConversionSourceConfig).copy(
    out,
    COMPOSITE_CONFIG_OFFSETS.solConversionSourceConfig,
  );
  out.writeInt32LE(args.priceExponent, COMPOSITE_CONFIG_OFFSETS.priceExponent);
  out[COMPOSITE_CONFIG_OFFSETS.status] = 1;
  out[COMPOSITE_CONFIG_OFFSETS.routeabilityCap] = RouteabilityStatus.SafetyOnly;
  out[COMPOSITE_CONFIG_OFFSETS.riskTier] = RiskTier.Unrated;
  out[COMPOSITE_CONFIG_OFFSETS.componentCount] = components.length;
  out.writeUInt16LE(
    args.maxSnapshotAgeSlots,
    COMPOSITE_CONFIG_OFFSETS.maxSnapshotAgeSlots,
  );
  out.writeUInt16LE(
    args.maxComponentSnapshotAgeSlots,
    COMPOSITE_CONFIG_OFFSETS.maxComponentSnapshotAgeSlots,
  );
  out.writeUInt16LE(
    args.maxComponentConfidenceBps,
    COMPOSITE_CONFIG_OFFSETS.maxComponentConfidenceBps,
  );
  out.writeUInt16LE(
    args.maxComponentDispersionBps,
    COMPOSITE_CONFIG_OFFSETS.maxComponentDispersionBps,
  );
  componentSetHash.copy(out, COMPOSITE_CONFIG_OFFSETS.componentSetHash);
  out.writeBigUInt64LE(args.registryEpoch, COMPOSITE_CONFIG_OFFSETS.registryEpoch);
  out.writeBigUInt64LE(args.configRevision, COMPOSITE_CONFIG_OFFSETS.configRevision);
  out.writeBigUInt64LE(
    args.adminConfigRevisionAtCreation,
    COMPOSITE_CONFIG_OFFSETS.adminConfigRevisionAtCreation,
  );
  out[COMPOSITE_CONFIG_OFFSETS.bump] = bump;

  for (let index = 0; index < components.length; index += 1) {
    const component = components[index];
    const offset =
      COMPOSITE_CONFIG_OFFSETS.components + index * COMPOSITE_COMPONENT_CONFIG_LEN;
    Buffer.from(component.feedId).copy(
      out,
      offset + COMPOSITE_COMPONENT_OFFSETS.feedId,
    );
    Buffer.from(component.sourceConfig).copy(
      out,
      offset + COMPOSITE_COMPONENT_OFFSETS.feedConfig,
    );
    putU128(out, offset + COMPOSITE_COMPONENT_OFFSETS.quantityX64, component.quantityX64);
  }

  return out;
}

export function encodeCreateCompositeFeedConfigV1Data(
  args: CreateCompositeFeedConfigV1Args,
  programId = CANONICAL_MIMIR_PROGRAM_ID,
): Buffer {
  const header = encodeCompositeFeedConfigHeader(args, programId);
  const out = Buffer.alloc(1 + CREATE_COMPOSITE_FEED_CONFIG_V1_LEN);
  out[0] = CREATE_COMPOSITE_FEED_CONFIG_V1_TAG;
  header.copy(out, 1);
  out.writeBigUInt64LE(args.refreshFeeLamports, 1 + COMPOSITE_FEED_CONFIG_HEADER_LEN);
  return out;
}

export function createCompositeFeedConfigV1Instruction(args: {
  payer: PublicKey;
  authority: PublicKey;
  registry: PublicKey;
  adminConfig: PublicKey;
  config: CreateCompositeFeedConfigV1Args;
  compositeFeedConfig?: PublicKey;
  feedFeeVault?: PublicKey;
  systemProgram?: PublicKey;
  collateral?: FeedCreationCollateralAccountMetasArgs & {
    cluster: MimirCluster;
  };
  programId?: PublicKey;
}): TransactionInstruction {
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  const [expectedRegistry] = findOracleRegistryPda(0, programId);
  const [expectedAdminConfig] = findAdminConfigPda(1, programId);
  if (!sameBytes(args.config.creator, args.authority.toBytes())) {
    throw new Error("InvalidCompositeCreator");
  }
  const compositeFeedId = deriveCompositeFeedId(args.config, programId);
  const [compositeFeedConfig] = findCompositeFeedConfigPda(compositeFeedId, programId);
  const [feedFeeVault] = findFeedFeeVaultPda(compositeFeedId, programId);
  if (
    args.compositeFeedConfig != null &&
    !args.compositeFeedConfig.equals(compositeFeedConfig)
  ) {
    throw new Error("InvalidCompositeFeedConfig");
  }
  if (args.feedFeeVault != null && !args.feedFeeVault.equals(feedFeeVault)) {
    throw new Error("InvalidFeedFeeVault");
  }
  if (!args.registry.equals(expectedRegistry)) {
    throw new Error("InvalidRegistryAddress");
  }
  if (!args.adminConfig.equals(expectedAdminConfig)) {
    throw new Error("InvalidAdminConfigAddress");
  }

  const keys: AccountMeta[] = [
    { pubkey: args.payer, isSigner: true, isWritable: true },
    { pubkey: args.authority, isSigner: true, isWritable: false },
    { pubkey: args.registry, isSigner: false, isWritable: false },
    { pubkey: compositeFeedConfig, isSigner: false, isWritable: true },
    { pubkey: args.adminConfig, isSigner: false, isWritable: false },
    { pubkey: feedFeeVault, isSigner: false, isWritable: true },
    {
      pubkey: args.systemProgram ?? SYSTEM_PROGRAM_ID,
      isSigner: false,
      isWritable: false,
    },
  ];
  const components = canonicalCompositeComponents(args.config.components);
  for (const component of components) {
    keys.push({
      pubkey: new PublicKey(component.sourceConfig),
      isSigner: false,
      isWritable: false,
    });
  }
  const solConversionSourceConfig =
    args.config.solConversionSourceConfig ?? Buffer.alloc(32);
  if (solConversionSourceConfig.length !== 32) {
    throw new Error("InvalidCompositeSolConversionSourceConfig");
  }
  if (!isZero32(solConversionSourceConfig)) {
    keys.push({
      pubkey: new PublicKey(solConversionSourceConfig),
      isSigner: false,
      isWritable: false,
    });
  }
  if (args.collateral != null) {
    const [expectedCollateralLock] = findFeedCollateralLockPda(
      compositeFeedId,
      programId,
    );
    if (!args.collateral.feedCollateralLock.equals(expectedCollateralLock)) {
      throw new Error("InvalidFeedCollateralLock");
    }
    if (
      !isMimirAdmittedFeedCreationCollateralMint(
        args.collateral.collateralMint,
        args.collateral.cluster,
      )
    ) {
      throw new Error("UnsupportedFeedCreationCollateralMint");
    }
    const collateralTokenProgram =
      args.collateral.tokenProgram ?? CANONICAL_SPL_TOKEN_PROGRAM_ID;
    if (!collateralTokenProgram.equals(CANONICAL_SPL_TOKEN_PROGRAM_ID)) {
      throw new Error("InvalidFeedCollateralTokenProgram");
    }
    keys.push(...createFeedCreationCollateralAccountMetas(args.collateral));
  }

  return new TransactionInstruction({
    programId,
    keys,
    data: encodeCreateCompositeFeedConfigV1Data(args.config, programId),
  });
}

export function encodeRefreshCompositeSnapshotV1Data(
  args: RefreshCompositeSnapshotV1Args,
): Buffer {
  const allowsNoopRefresh =
    args.expectedNewSnapshotRevision === args.expectedPrevSnapshotRevision;
  const allowsAdvancingRefresh =
    args.expectedNewSnapshotRevision === args.expectedPrevSnapshotRevision + 1n;
  if (
    args.compositeFeedId.length !== 32 ||
    isZero32(args.compositeFeedId) ||
    !Number.isInteger(args.componentCount) ||
    args.componentCount < MIN_COMPOSITE_COMPONENTS ||
    args.componentCount > MAX_COMPOSITE_COMPONENTS ||
    args.expectedComponentSourceConfigRevisions.length !== args.componentCount ||
    (!allowsNoopRefresh && !allowsAdvancingRefresh)
  ) {
    throw new Error("InvalidRefreshCompositeSnapshotArgs");
  }
  assertU64(args.expectedConfigRevision, "InvalidConfigRevision");
  assertU64(args.expectedPrevSnapshotRevision, "InvalidSnapshotRevision");
  assertU64(args.expectedNewSnapshotRevision, "InvalidSnapshotRevision");
  assertU64(args.maxRefreshFeeLamports, "InvalidRefreshFee");
  if (args.expectedConfigRevision === 0n || args.expectedNewSnapshotRevision === 0n) {
    throw new Error("InvalidRefreshCompositeSnapshotArgs");
  }
  for (const revision of args.expectedComponentSourceConfigRevisions) {
    assertU64(revision, "InvalidComponentSourceConfigRevision");
    if (revision !== 1n) {
      throw new Error("InvalidComponentSourceConfigRevision");
    }
  }

  const out = Buffer.alloc(1 + REFRESH_COMPOSITE_SNAPSHOT_V1_LEN);
  let offset = 0;
  out[offset] = REFRESH_COMPOSITE_SNAPSHOT_V1_TAG;
  offset += 1;
  Buffer.from(args.compositeFeedId).copy(out, offset);
  offset += 32;
  out.writeBigUInt64LE(args.expectedConfigRevision, offset);
  offset += 8;
  out.writeBigUInt64LE(args.expectedPrevSnapshotRevision, offset);
  offset += 8;
  out.writeBigUInt64LE(args.expectedNewSnapshotRevision, offset);
  offset += 8;
  out[offset] = args.componentCount;
  offset += 1;
  for (let index = 0; index < MAX_COMPOSITE_COMPONENTS; index += 1) {
    out.writeBigUInt64LE(
      args.expectedComponentSourceConfigRevisions[index] ?? 0n,
      offset,
    );
    offset += 8;
  }
  out.writeBigUInt64LE(args.maxRefreshFeeLamports, offset);
  return out;
}

export function createRefreshCompositeSnapshotV1Instruction(args: {
  payer: PublicKey;
  registry?: PublicKey;
  adminConfig?: PublicKey;
  treasury?: PublicKey;
  feedFeeVault?: PublicKey;
  config: CompositeFeedConfigHeader;
  refresh: RefreshCompositeSnapshotV1Args;
  compositeFeedConfig?: PublicKey;
  compositeSnapshot?: PublicKey;
  componentSourceRings: readonly PublicKey[];
  solUsdConversion?: {
    sourceConfig?: PublicKey;
    snapshot: PublicKey;
  };
  systemProgram?: PublicKey;
  programId?: PublicKey;
}): TransactionInstruction {
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  if (!args.registry || !args.adminConfig || !args.treasury) {
    throw new Error("MissingCompositeRefreshFeeAccounts");
  }
  if (
    args.config.componentCount !== args.refresh.componentCount ||
    !sameBytes(args.config.compositeFeedId, args.refresh.compositeFeedId)
  ) {
    throw new Error("InvalidCompositeComponentCount");
  }
  if (args.componentSourceRings.length !== args.refresh.componentCount) {
    throw new Error("InvalidCompositeComponentCount");
  }
  const [compositeSnapshot] = findCompositeSnapshotPda(
    args.refresh.compositeFeedId,
    programId,
  );
  const [compositeFeedConfig] = findCompositeFeedConfigPda(
    args.refresh.compositeFeedId,
    programId,
  );
  const [feedFeeVault] = findFeedFeeVaultPda(args.refresh.compositeFeedId, programId);
  const [expectedRegistry] = findOracleRegistryPda(0, programId);
  const [expectedAdminConfig] = findAdminConfigPda(1, programId);
  if (
    args.compositeFeedConfig != null &&
    !args.compositeFeedConfig.equals(compositeFeedConfig)
  ) {
    throw new Error("InvalidCompositeFeedConfig");
  }
  if (
    args.compositeSnapshot != null &&
    !args.compositeSnapshot.equals(compositeSnapshot)
  ) {
    throw new Error("InvalidCompositeSnapshot");
  }
  if (args.feedFeeVault != null && !args.feedFeeVault.equals(feedFeeVault)) {
    throw new Error("InvalidFeedFeeVault");
  }
  if (!args.registry.equals(expectedRegistry)) throw new Error("InvalidRegistryAddress");
  if (!args.adminConfig.equals(expectedAdminConfig)) throw new Error("InvalidAdminConfigAddress");
  if (!isZero32(args.config.solConversionSourceConfig)) {
    if (args.solUsdConversion == null) {
      throw new Error("InvalidCompositeSolConversionSnapshot");
    }
    const expectedSolSourceConfig = new PublicKey(
      args.config.solConversionSourceConfig,
    );
    const solSourceConfig =
      args.solUsdConversion.sourceConfig ?? expectedSolSourceConfig;
    const solFeedId = deriveCanonicalMintPairFeedId(
      MIMIR_SOL_MINT,
      new PublicKey(args.config.quoteMint),
    );
    const [expectedSolSnapshot] = findFeedSnapshotPda(solFeedId, programId);
    if (!solSourceConfig.equals(expectedSolSourceConfig)) {
      throw new Error("InvalidCompositeSolConversionSourceConfig");
    }
    if (!args.solUsdConversion.snapshot.equals(expectedSolSnapshot)) {
      throw new Error("InvalidCompositeSolConversionSourceConfig");
    }
  } else if (args.solUsdConversion != null) {
    throw new Error("InvalidCompositeSolConversionSourceConfig");
  }

  const keys: AccountMeta[] = [
    { pubkey: args.payer, isSigner: true, isWritable: true },
    { pubkey: compositeSnapshot, isSigner: false, isWritable: true },
    { pubkey: compositeFeedConfig, isSigner: false, isWritable: false },
    { pubkey: args.registry, isSigner: false, isWritable: false },
    { pubkey: args.adminConfig, isSigner: false, isWritable: false },
    { pubkey: feedFeeVault, isSigner: false, isWritable: true },
    { pubkey: args.treasury, isSigner: false, isWritable: true },
    {
      pubkey: args.systemProgram ?? SYSTEM_PROGRAM_ID,
      isSigner: false,
      isWritable: false,
    },
  ];
  for (let index = 0; index < args.refresh.componentCount; index += 1) {
    const component = args.config.components[index];
    if (
      component.feedId.length !== 32 ||
      isZero32(component.feedId) ||
      isZero32(component.sourceConfig)
    ) {
      throw new Error("InvalidCompositeComponent");
    }
    keys.push({
      pubkey: args.componentSourceRings[index],
      isSigner: false,
      isWritable: false,
    });
    keys.push({
      pubkey: new PublicKey(component.sourceConfig),
      isSigner: false,
      isWritable: false,
    });
  }
  if (args.solUsdConversion != null) {
    keys.push({
      pubkey: args.solUsdConversion.sourceConfig ?? new PublicKey(args.config.solConversionSourceConfig),
      isSigner: false,
      isWritable: false,
    });
    keys.push({
      pubkey: args.solUsdConversion.snapshot,
      isSigner: false,
      isWritable: false,
    });
  }

  return new TransactionInstruction({
    programId,
    keys,
    data: encodeRefreshCompositeSnapshotV1Data(args.refresh),
  });
}

export function encodeUpsertRegistryData(registryHeader: Uint8Array): Buffer {
  if (registryHeader.length !== ORACLE_REGISTRY_HEADER_LEN) {
    throw new Error("InvalidRegistryHeaderLength");
  }
  return Buffer.concat([
    Buffer.from([UPSERT_REGISTRY_TAG]),
    Buffer.from(registryHeader),
  ]);
}

export function computeRegistryGovernanceActionHash(
  currentRegistryHeader: Uint8Array,
  proposedRegistryHeader: Uint8Array,
): Buffer {
  if (
    currentRegistryHeader.length !== ORACLE_REGISTRY_HEADER_LEN ||
    proposedRegistryHeader.length !== ORACLE_REGISTRY_HEADER_LEN
  ) {
    throw new Error("InvalidRegistryHeaderLength");
  }
  return createHash("sha256")
    .update(Buffer.from("MIMIR_GOV_REGISTRY_V1", "ascii"))
    .update(Buffer.from(currentRegistryHeader))
    .update(Buffer.from(proposedRegistryHeader))
    .digest();
}

export function computeGovernancePolicyActionHash(
  currentPolicyHeader: Uint8Array,
  proposedPolicyHeader: Uint8Array,
): Buffer {
  if (
    currentPolicyHeader.length !== GOVERNANCE_POLICY_HEADER_LEN ||
    proposedPolicyHeader.length !== GOVERNANCE_POLICY_HEADER_LEN
  ) {
    throw new Error("InvalidGovernancePolicyHeaderLength");
  }
  return createHash("sha256")
    .update(Buffer.from("MIMIR_GOV_POLICY_V1", "ascii"))
    .update(Buffer.from(currentPolicyHeader))
    .update(Buffer.from(proposedPolicyHeader))
    .digest();
}

export function encodeUpsertGovernancePolicyData(policyHeader: Uint8Array): Buffer {
  if (policyHeader.length !== GOVERNANCE_POLICY_HEADER_LEN) {
    throw new Error("InvalidGovernancePolicyHeaderLength");
  }
  return Buffer.concat([
    Buffer.from([UPSERT_GOVERNANCE_POLICY_TAG]),
    Buffer.from(policyHeader),
  ]);
}

export function upsertGovernancePolicyInstruction(args: {
  payer: PublicKey;
  authority: PublicKey;
  policy: PublicKey;
  policyHeader: Uint8Array;
  governanceAction?: PublicKey;
  programId?: PublicKey;
}): TransactionInstruction {
  const keys = [
    { pubkey: args.payer, isSigner: true, isWritable: true },
    { pubkey: args.authority, isSigner: true, isWritable: false },
    { pubkey: args.policy, isSigner: false, isWritable: true },
    { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
  ];
  if (args.governanceAction) {
    keys.push({
      pubkey: args.governanceAction,
      isSigner: false,
      isWritable: false,
    });
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys,
    data: encodeUpsertGovernancePolicyData(args.policyHeader),
  });
}

export function encodeCreateGovernanceActionData(actionHeader: Uint8Array): Buffer {
  if (actionHeader.length !== GOVERNANCE_ACTION_HEADER_LEN) {
    throw new Error("InvalidGovernanceActionHeaderLength");
  }
  return Buffer.concat([
    Buffer.from([CREATE_GOVERNANCE_ACTION_TAG]),
    Buffer.from(actionHeader),
  ]);
}

export function createGovernanceActionInstruction(args: {
  payer: PublicKey;
  proposer: PublicKey;
  policy: PublicKey;
  action: PublicKey;
  actionHeader: Uint8Array;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.proposer, isSigner: true, isWritable: false },
      { pubkey: args.policy, isSigner: false, isWritable: false },
      { pubkey: args.action, isSigner: false, isWritable: true },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeCreateGovernanceActionData(args.actionHeader),
  });
}

export function encodeApproveGovernanceActionData(
  args: ApproveGovernanceActionArgs,
): Buffer {
  if (args.actionHash.length !== 32 || isZero32(args.actionHash)) {
    throw new Error("InvalidGovernanceActionHash");
  }
  if (args.expectedActionRevision <= 0n || args.expectedActionRevision > U64_MAX) {
    throw new Error("InvalidGovernanceActionRevision");
  }
  const out = Buffer.alloc(1 + APPROVE_GOVERNANCE_ACTION_LEN);
  let offset = 0;
  out[offset] = APPROVE_GOVERNANCE_ACTION_TAG;
  offset += 1;
  Buffer.from(args.actionHash).copy(out, offset);
  offset += 32;
  out.writeBigUInt64LE(args.expectedActionRevision, offset);
  return out;
}

export function approveGovernanceActionInstruction(args: {
  signer: PublicKey;
  policy: PublicKey;
  action: PublicKey;
  actionHash: Uint8Array;
  expectedActionRevision: bigint;
  programId?: PublicKey;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.signer, isSigner: true, isWritable: false },
      { pubkey: args.policy, isSigner: false, isWritable: false },
      { pubkey: args.action, isSigner: false, isWritable: true },
    ],
    data: encodeApproveGovernanceActionData(args),
  });
}

export function upsertRegistryInstruction(args: {
  payer: PublicKey;
  authority: PublicKey;
  registry: PublicKey;
  registryHeader: Uint8Array;
  governancePolicy?: PublicKey;
  governanceAction?: PublicKey;
  programId?: PublicKey;
}): TransactionInstruction {
  if ((args.governancePolicy && !args.governanceAction) || (!args.governancePolicy && args.governanceAction)) {
    throw new Error("IncompleteGovernanceAction");
  }
  const keys = [
    { pubkey: args.payer, isSigner: true, isWritable: true },
    { pubkey: args.authority, isSigner: true, isWritable: false },
    { pubkey: args.registry, isSigner: false, isWritable: true },
    { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
  ];
  if (args.governancePolicy && args.governanceAction) {
    keys.push(
      { pubkey: args.governancePolicy, isSigner: false, isWritable: false },
      { pubkey: args.governanceAction, isSigner: false, isWritable: false },
    );
  }
  return new TransactionInstruction({
    programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys,
    data: encodeUpsertRegistryData(args.registryHeader),
  });
}

export function encodeUpsertSourceConfigCompactData(
  args: CompactSourceConfigArgs,
): Buffer {
  if (
    args.feedId.length !== 32 ||
    args.programId.length !== 32 ||
    args.poolOrMarket.length !== 32 ||
    args.baseVault.length !== 32 ||
    args.quoteVault.length !== 32 ||
    args.tokenProgram.length !== 32 ||
    args.vaultAuthority.length !== 32
  ) {
    throw new Error("Expected32Bytes");
  }
  if (
    isZero32(args.feedId) ||
    isZero32(args.programId) ||
    isZero32(args.poolOrMarket) ||
    isZero32(args.baseVault) ||
    isZero32(args.quoteVault) ||
    isZero32(args.tokenProgram) ||
    isZero32(args.vaultAuthority) ||
    !Number.isInteger(args.sourceIndex) ||
    args.sourceIndex < 0 ||
    args.sourceIndex > 63 ||
    !Number.isInteger(args.adapterType) ||
    args.adapterType < 0 ||
    !isSupportedSourceAdapterTypeV0(args.adapterType) ||
    !Number.isInteger(args.direction) ||
    args.direction < 0 ||
    args.direction > 1 ||
    !isU16(args.adapterVersion) ||
    !sourceAdapterSupportsVersion(args.adapterType, args.adapterVersion) ||
    !isU16(args.venueGroup) ||
    !isU16(args.operatorGroup) ||
    !isU16(args.liquidityOwnerGroup) ||
    !isU16(args.routeCorrelationGroup) ||
    !isU16(args.quoteAssetGroup) ||
    !isU16(args.bridgeOrWrapperGroup) ||
    !isU16(args.oracleSourceClass) ||
    !isU16(args.upgradeAuthorityGroup) ||
    !isU16(args.maxSourceWeightBps) ||
    args.maxSourceWeightBps <= 0 ||
    args.maxSourceWeightBps > 10_000 ||
    args.minLiquidityNative <= 0n ||
    args.minLiquidityNative > U128_MAX ||
    args.minDepthTo50BpsNative <= 0n ||
    args.minDepthTo50BpsNative > U128_MAX ||
    args.sourceConfigRevision <= 0n ||
    args.sourceConfigRevision > U64_MAX ||
    args.sourceSetRevision <= 0n ||
    args.sourceSetRevision > U64_MAX
  ) {
    throw new Error("InvalidCompactSourceConfigArgs");
  }
  const out = Buffer.alloc(1 + UPSERT_SOURCE_CONFIG_COMPACT_LEN);
  let offset = 0;
  out[offset] = UPSERT_SOURCE_CONFIG_COMPACT_TAG;
  offset += 1;
  offset = putBytes(out, offset, args.feedId);
  out[offset] = args.sourceIndex;
  offset += 1;
  out[offset] = args.adapterType;
  offset += 1;
  out[offset] = args.direction;
  offset += 1;
  out.writeUInt16LE(args.adapterVersion, offset);
  offset += 2;
  for (const value of [
    args.venueGroup,
    args.operatorGroup,
    args.liquidityOwnerGroup,
    args.routeCorrelationGroup,
    args.quoteAssetGroup,
    args.bridgeOrWrapperGroup,
    args.oracleSourceClass,
    args.upgradeAuthorityGroup,
    args.maxSourceWeightBps,
  ]) {
    out.writeUInt16LE(value, offset);
    offset += 2;
  }
  offset = putU128(out, offset, args.minLiquidityNative);
  offset = putU128(out, offset, args.minDepthTo50BpsNative);
  offset = putBytes(out, offset, args.programId);
  offset = putBytes(out, offset, args.poolOrMarket);
  offset = putBytes(out, offset, args.baseVault);
  offset = putBytes(out, offset, args.quoteVault);
  offset = putBytes(out, offset, args.tokenProgram);
  offset = putBytes(out, offset, args.vaultAuthority);
  out.writeBigUInt64LE(args.sourceConfigRevision, offset);
  offset += 8;
  out.writeBigUInt64LE(args.sourceSetRevision, offset);
  return out;
}

export function compactSourceConfigArgsFromHeader(
  sourceConfigHeader: Uint8Array,
): CompactSourceConfigArgs {
  if (sourceConfigHeader.length !== SOURCE_CONFIG_HEADER_LEN) {
    throw new Error("InvalidSourceConfigHeaderLength");
  }
  const data = Buffer.from(sourceConfigHeader);
  return {
    feedId: data.subarray(SOURCE_OFFSETS.feedId, SOURCE_OFFSETS.feedId + 32),
    sourceIndex: data[SOURCE_OFFSETS.sourceIndex],
    adapterType: data[SOURCE_OFFSETS.adapterType],
    direction: data[SOURCE_OFFSETS.direction],
    adapterVersion: data.readUInt16LE(SOURCE_OFFSETS.adapterVersion),
    venueGroup: data.readUInt16LE(SOURCE_OFFSETS.venueGroup),
    operatorGroup: data.readUInt16LE(SOURCE_OFFSETS.operatorGroup),
    liquidityOwnerGroup: data.readUInt16LE(SOURCE_OFFSETS.liquidityOwnerGroup),
    routeCorrelationGroup: data.readUInt16LE(
      SOURCE_OFFSETS.routeCorrelationGroup,
    ),
    quoteAssetGroup: data.readUInt16LE(SOURCE_OFFSETS.quoteAssetGroup),
    bridgeOrWrapperGroup: data.readUInt16LE(
      SOURCE_OFFSETS.bridgeOrWrapperGroup,
    ),
    oracleSourceClass: data.readUInt16LE(SOURCE_OFFSETS.oracleSourceClass),
    upgradeAuthorityGroup: data.readUInt16LE(
      SOURCE_OFFSETS.upgradeAuthorityGroup,
    ),
    maxSourceWeightBps: data.readUInt16LE(SOURCE_OFFSETS.maxSourceWeightBps),
    minLiquidityNative: readU128(data, SOURCE_OFFSETS.minLiquidityNative),
    minDepthTo50BpsNative: readU128(
      data,
      SOURCE_OFFSETS.minDepthTo50BpsNative,
    ),
    programId: data.subarray(SOURCE_OFFSETS.programId, SOURCE_OFFSETS.programId + 32),
    poolOrMarket: data.subarray(
      SOURCE_OFFSETS.poolOrMarket,
      SOURCE_OFFSETS.poolOrMarket + 32,
    ),
    baseVault: data.subarray(SOURCE_OFFSETS.baseVault, SOURCE_OFFSETS.baseVault + 32),
    quoteVault: data.subarray(SOURCE_OFFSETS.quoteVault, SOURCE_OFFSETS.quoteVault + 32),
    tokenProgram: data.subarray(
      SOURCE_OFFSETS.tokenProgram,
      SOURCE_OFFSETS.tokenProgram + 32,
    ),
    vaultAuthority: data.subarray(
      SOURCE_OFFSETS.vaultAuthority,
      SOURCE_OFFSETS.vaultAuthority + 32,
    ),
    sourceConfigRevision: data.readBigUInt64LE(
      SOURCE_OFFSETS.sourceConfigRevision,
    ),
    sourceSetRevision: data.readBigUInt64LE(SOURCE_OFFSETS.sourceSetRevision),
  };
}

export function createUpsertSourceConfigCompactInstruction(args: {
  payer: PublicKey;
  authority: PublicKey;
  registry: PublicKey;
  feedConfig: PublicKey;
  sourceConfig: PublicKey;
  feedReservation?: PublicKey;
  sourceConfigArgs: CompactSourceConfigArgs;
  programId?: PublicKey;
}): TransactionInstruction {
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.authority, isSigner: true, isWritable: false },
      { pubkey: args.registry, isSigner: false, isWritable: false },
      { pubkey: args.feedConfig, isSigner: false, isWritable: false },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: true },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
      {
        pubkey: feedReservationAccount(
          args.feedReservation,
          args.sourceConfigArgs.feedId,
          programId,
        ),
        isSigner: false,
        isWritable: false,
      },
    ],
    data: encodeUpsertSourceConfigCompactData(args.sourceConfigArgs),
  });
}
