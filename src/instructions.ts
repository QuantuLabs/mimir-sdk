import {
  PublicKey,
  TransactionInstruction as Web3TransactionInstruction,
  type AccountMeta,
} from "@solana/web3.js";
import { createHash } from "node:crypto";
import type { MimirMixedBoundedProofV1 } from "./types.js";
import { mixedExecutionNativeTailWidth, mixedExecutionNativeTag77Positions } from "./internal/mixedExecutionTail.js";
export { mixedExecutionNativeTailWidth, mixedExecutionNativeTag77Positions };
import {
  APPROVE_GOVERNANCE_ACTION_LEN,
  APPROVE_GOVERNANCE_ACTION_TAG,
  CLAIM_REFRESH_FEES_V1_LEN,
  CLAIM_REFRESH_FEES_V1_TAG,
  WITHDRAW_PROTOCOL_TREASURY_V1_TAG,
  WITHDRAW_PROTOCOL_TREASURY_V1_LEN,
  CLOSE_STALE_PROOF_OR_BUCKET_V1_LEN,
  CLOSE_STALE_PROOF_OR_BUCKET_V1_TAG,
  COMPOSITE_COMPONENT_CONFIG_LEN,
  COMPOSITE_FEED_CONFIG_HEADER_LEN,
  CREATE_GOVERNANCE_ACTION_TAG,
  GOVERNANCE_ACTION_HEADER_LEN,
  GOVERNANCE_POLICY_HEADER_LEN,
  ORACLE_REGISTRY_HEADER_LEN,
  REFRESH_COMPOSITE_SNAPSHOT_V1_LEN,
  REFRESH_COMPOSITE_SNAPSHOT_V1_TAG,
  REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_LEN,
  REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_TAG,
  REFRESH_TWAP_POLICY_LEN,
  REFRESH_SOURCE_RING_FROM_CPMM_LEN,
  REFRESH_SOURCE_RING_FROM_CPMM_TAG,
  REFRESH_SOURCE_RING_V1_LEN,
  REFRESH_SOURCE_RING_V1_TAG,
  RECLAIM_FEED_RESERVATION_LEN,
  RECLAIM_FEED_RESERVATION_TAG,
  UPSERT_GOVERNANCE_POLICY_TAG,
  UPSERT_ADMIN_CONFIG_V1_LEN,
  UPSERT_ADMIN_CONFIG_V1_TAG,
  UPSERT_REGISTRY_TAG,
  VERIFY_SNAPSHOT_TAG,
  MAX_TWAP_AGGREGATION_SOURCES,
  SOURCE_MEMBERSHIP_PROOF_DEPTH_V1,
  sourceAdapterSupportsVersion,
  VERSION_V0,
  VERSION_V1,
  MAX_COMPOSITE_COMPONENTS,
  MIN_COMPOSITE_COMPONENTS,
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
  findProtocolTreasuryPda,
  findFeedFeeVaultPda,
  findFeedSnapshotPda,
  findOracleRegistryPda,
  findSourceTemporalPda,
  findOnlyBWitnessPda,
  findFeedConfigPda,
} from "./pda.js";
import { mimirExecutableGenerationPins, type MimirGenerationCluster } from "./internal/nativeMonoRefreshCore.js";
import { MIMIR_SAMPLED_SOURCE_ADAPTERS } from "./internal/sampledTemporalCore.js";
import type {
  ClaimRefreshFeesV1Args,
  CompositeFeedConfigHeader,
  CreateCompositeFeedConfigV1Args,
  RefreshCompositeSnapshotV1Args,
  RefreshFeedTwapFromRingsAndSnapshotArgs,
  RefreshSourceRingFromCpmmArgs,
  RefreshTwapPolicy,
  SnapshotPolicy,
} from "./types.js";

const {
  MIMIR_PROGRAM_ID: CANONICAL_MIMIR_PROGRAM_ID,
  METEORA_DAMM_V2_PROGRAM_ID: CANONICAL_METEORA_DAMM_V2_PROGRAM_ID,
  MIMIR_SOL_MINT,
  COMPOSITE_COMPONENT_OFFSETS,
  COMPOSITE_CONFIG_OFFSETS,
  COMPOSITE_FEED_CONFIG_MAGIC,
  PlanStatus,
  RouteabilityStatus,
  RiskTier,
  SourceAdapterType,
  VerifyFlags,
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

export interface CompositeSumOfPricesComponentInput {
  feedId: Uint8Array;
  sourceConfig: Uint8Array;
  quantityX64?: bigint;
}

export interface BuildCompositeSumOfPricesConfigArgs
  extends Omit<CreateCompositeFeedConfigV1Args, "components"> {
  components: readonly CompositeSumOfPricesComponentInput[];
}

function deriveCanonicalMintPairFeedId(baseMint: PublicKey, quoteMint: PublicKey, variant = 0): Buffer {
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_MINT_PAIR_FEED_ID_V1", "ascii"));
  hasher.update(variant === 0 ? Buffer.from([0]) : Buffer.from([1, variant & 0xff, variant >> 8]));
  hasher.update(baseMint.toBuffer());
  hasher.update(quoteMint.toBuffer());
  return hasher.digest();
}

export interface ApproveGovernanceActionArgs {
  actionHash: Uint8Array;
  expectedActionRevision: bigint;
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

function putU128(out: Buffer, offset: number, value: bigint): number {
  out.writeBigUInt64LE(value & ((1n << 64n) - 1n), offset);
  out.writeBigUInt64LE(value >> 64n, offset + 8);
  return offset + 16;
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

function encodeRefreshSourceRingFromCpmmData(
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

export function createInitOnlyBWitnessV1Instruction(args: {
  payer: PublicKey;
  feedId: Uint8Array;
  programId?: PublicKey;
}): TransactionInstruction {
  if (args.feedId.length !== 32 || isZero32(args.feedId)) throw new Error("InvalidInitOnlyBWitnessV1Args");
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: findOnlyBWitnessPda(args.feedId, programId)[0], isSigner: false, isWritable: true },
      { pubkey: findFeedConfigPda(args.feedId, programId)[0], isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([Buffer.of(85), Buffer.from(args.feedId)]),
  });
}

/** Strong OnlyB tag 82: the single-source legacy vector plus module R (find-derived, read-only) and witness W (writable). */
export function createStrongOnlyBRefreshInstruction(args: {
  snapshot: PublicKey;
  feedConfig: PublicKey;
  registry: PublicKey;
  sourcingPlan: PublicKey;
  sourceConfig: PublicKey;
  sourceRing: PublicKey;
  sourceIndex: number;
  refresh: RefreshClassicAtomicLiteSnapshotV1Args;
  programId?: PublicKey;
}): TransactionInstruction {
  if (args.refresh.sourceCount !== 1) throw new Error("InvalidStrongOnlyBRefreshAccountVector");
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  const legacy = createRefreshClassicAtomicLiteSnapshotV1Instruction({ ...args, sources: [args], programId });
  legacy.keys.push(
    { pubkey: findSourceTemporalPda(args.refresh.feedId, args.sourceIndex, 1, programId)[0], isSigner: false, isWritable: false },
    { pubkey: findOnlyBWitnessPda(args.refresh.feedId, programId)[0], isSigner: false, isWritable: true },
  );
  return legacy;
}

/** `[85?, 77, 82-strong]`: `InitOnlyBWitnessV1` is prepended when the witness account is absent. */
export function buildStrongOnlyBPublicationInstructions(args: {
  payer: PublicKey;
  tag77: TransactionInstruction;
  tag82: Parameters<typeof createStrongOnlyBRefreshInstruction>[0];
  witnessExists: boolean;
}): TransactionInstruction[] {
  const strong = createStrongOnlyBRefreshInstruction(args.tag82);
  return [
    ...(args.witnessExists ? [] : [createInitOnlyBWitnessV1Instruction({ payer: args.payer, feedId: args.tag82.refresh.feedId, programId: args.tag82.programId })]),
    args.tag77,
    strong,
  ];
}

/** Conditioned (DEGRADED) bundle: zero payload of canonical length; only the program's conditioned branch accepts it. */
export type MimirConditionedNativeProofV1 = Readonly<{ kind: 1 | 2 | 3; openingMode: "conditioned"; withToken2022: boolean }>;

export interface RefreshClassicMixedBoundedSnapshotV1Args extends RefreshClassicAtomicLiteSnapshotV1Args {
  proofs: readonly (MimirMixedBoundedProofV1 | MimirConditionedNativeProofV1)[];
}

export const MIXED_EXECUTION_OPENING_FLAG = 0x80;

/** Kind 2 (CPMM) opens only in execution mode; the program rejects a serialized kind-2 proof. */
export class MimirPreparedCpmmProofUnsupportedError extends Error {
  constructor() { super("MimirPreparedCpmmProofUnsupported"); this.name = "MimirPreparedCpmmProofUnsupportedError"; }
}

const isExecutionProof = (proof: MimirMixedBoundedProofV1 | MimirConditionedNativeProofV1) => "openingMode" in proof && proof.openingMode === "execution";

/** A cohort with a CPMM (kind 2) native proof opens every prepared native proof in execution mode; otherwise proofs are unchanged. */
export function uniformMixedNativeOpening(proofs: readonly MimirMixedBoundedProofV1[]): MimirMixedBoundedProofV1[] {
  if (!proofs.some(proof => proof.kind === 2 && isExecutionProof(proof))) return [...proofs];
  return proofs.map(proof => proof.kind >= 1 && proof.kind <= 3 && "oraclePubkey" in proof ? { kind: proof.kind, openingMode: "execution" } : proof);
}

const isConditionedProof = (proof: MimirMixedBoundedProofV1 | MimirConditionedNativeProofV1): proof is MimirConditionedNativeProofV1 => "openingMode" in proof && proof.openingMode === "conditioned";

function encodeMixedProof(proof: MimirMixedBoundedProofV1 | MimirConditionedNativeProofV1): Buffer {
  if (proof.kind === 0 || proof.kind === 4 || proof.kind === 5 || proof.kind === 6 || proof.kind === 7 || proof.kind === 9 || proof.kind === 10) return Buffer.alloc(0);
  if (isConditionedProof(proof)) {
    const token2022 = proof.withToken2022;
    if (typeof token2022 !== "boolean" || (proof.kind === 2 && token2022)) throw new Error("InvalidMixedBoundedProof");
    return Buffer.alloc((proof.kind === 1 ? 70 : proof.kind === 2 ? 112 : 80) + (token2022 ? 49 : 0));
  }
  if (isExecutionProof(proof)) {
    if (Object.keys(proof).some(key => key !== "kind" && key !== "openingMode")) throw new Error("InvalidMixedBoundedProof");
    return Buffer.alloc(0);
  }
  const native = proof as Extract<MimirMixedBoundedProofV1, { oraclePubkey: Uint8Array }>;
  if (native.kind === 2) throw new MimirPreparedCpmmProofUnsupportedError();
  const binding = "token2022" in native ? native.token2022 : undefined;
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
    u64(native.oldTimestamp); u64(native.newTimestamp); int128(native.oldCumulativeBin, true); int128(native.newCumulativeBin, true);
  }
  if (binding) { out.set(binding.selectedMint, offset); offset += 32; out[offset++] = Number(binding.selectedBase); int128(binding.selectedMultiplierQ64); }
  return out;
}

export function encodeRefreshClassicMixedBoundedSnapshotV1Data(args: RefreshClassicMixedBoundedSnapshotV1Args): Buffer {
  const header = encodeRefreshClassicAtomicLiteSnapshotV1Data(args); header[0] = 83;
  if (args.proofs.length !== args.sourceCount) throw new Error("InvalidMixedBoundedProofCount");
  const natives = args.proofs.filter(proof => proof.kind >= 1 && proof.kind <= 3);
  if (natives.some(proof => isExecutionProof(proof) !== isExecutionProof(natives[0]!))) throw new Error("InvalidMixedBoundedNativeOpeningMode");
  return Buffer.concat([header, ...args.proofs.map(proof => {
    if (![0, 1, 2, 3, 4, 5, 6, 7, 9, 10].includes(proof.kind) || ("openingMode" in proof && proof.openingMode !== undefined &&
        (proof.kind < 1 || proof.kind > 3 || (proof.openingMode !== "execution" && proof.openingMode !== "prepared" && proof.openingMode !== "conditioned"))))
      throw new Error("InvalidMixedBoundedProofKind");
    const payload = encodeMixedProof(proof), entry = Buffer.alloc(3);
    entry[0] = isExecutionProof(proof) ? MIXED_EXECUTION_OPENING_FLAG | proof.kind : proof.kind;
    entry.writeUInt16LE(payload.length, 1); return Buffer.concat([entry, payload]);
  })]);
}

/** Strict wire decoder. Adapter-version matching is checked against the authenticated source cohort. */
export function decodeRefreshClassicMixedBoundedSnapshotV1Data(input: Uint8Array): RefreshClassicAtomicLiteSnapshotV1Args & { proofs: MimirMixedBoundedProofV1[] } {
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
    if (kind >= 0x81 && kind <= 0x83) {
      if (length !== 0) invalid();
      proofs.push({ kind: (kind & 0x7f) as 1 | 2 | 3, openingMode: "execution" }); continue;
    }
    if (offset + length > data.length || ![0, 1, 2, 3, 4, 5, 6, 7, 9, 10].includes(kind) ||
        (kind === 0 || kind >= 4 ? length !== 0 : kind === 1 ? ![70, 119].includes(length) :
          kind === 2 ? length !== 112 : ![80, 129].includes(length))) invalid();
    const payload = data.subarray(offset, offset + length); offset += length;
    if (kind === 0 || kind >= 4) { proofs.push({ kind: kind as 0 | 4 | 5 | 6 | 7 | 9 | 10 }); continue; }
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
      proof = kind === 2 ? { kind, oraclePubkey, oldTimestamp, newTimestamp, selectedOldCumulative: int128(), selectedNewCumulative: int128(),
          lowerX64: int128(), upperX64: int128() }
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
  const natives = proofs.filter(proof => proof.kind >= 1 && proof.kind <= 3);
  if (natives.some(proof => isExecutionProof(proof) !== isExecutionProof(natives[0]!))) invalid();
  return { ...header, proofs };
}

export function createRefreshClassicMixedBoundedSnapshotV1Instruction(args: {
  snapshot: PublicKey; feedConfig: PublicKey; registry: PublicKey; sourcingPlan: PublicKey;
  sources: readonly Readonly<{ sourceConfig: PublicKey; sourceRing: PublicKey;
    /** Kind 7: temporalModule is the read-only Whirlpool account. */
    quiet?: Readonly<{ temporalModule: PublicKey; sourceProgram: PublicKey; sourceProgramData: PublicKey }>;
    /** Execution-native producer tail in exact §3.2 role order; adapterVersion is the authenticated SourceConfig version. */
    executionNative?: Readonly<{ adapterVersion: number; accounts: readonly PublicKey[] }> }>[];
  refresh: RefreshClassicMixedBoundedSnapshotV1Args; programId?: PublicKey;
}): TransactionInstruction {
  if (args.sources.length !== args.refresh.sourceCount || args.sources.some((source, index) => {
    const proof = args.refresh.proofs[index];
    if (!proof || Boolean(source.quiet) !== [4, 5, 6, 7, 9, 10].includes(proof.kind)) return true;
    if (!isExecutionProof(proof)) return Boolean(source.executionNative);
    const tail = source.executionNative, width = tail && mixedExecutionNativeTailWidth(proof.kind, tail.adapterVersion);
    return !tail || width === null || tail.accounts.length !== width;
  })) throw new Error("InvalidMixedBoundedAccountVector");
  const read = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: false });
  return new TransactionInstruction({ programId: args.programId ?? CANONICAL_MIMIR_PROGRAM_ID,
    keys: [{ pubkey: args.snapshot, isSigner: false, isWritable: true }, read(args.feedConfig), read(args.registry), read(args.sourcingPlan),
      read(new PublicKey("Sysvar1nstructions1111111111111111111111111")),
      ...args.sources.flatMap(source => [read(source.sourceConfig), read(source.sourceRing)]),
      ...args.sources.flatMap(source => source.quiet ? [read(source.quiet.temporalModule), read(source.quiet.sourceProgram), read(source.quiet.sourceProgramData)] : []),
      ...args.sources.flatMap(source => source.executionNative ? source.executionNative.accounts.map(read) : [])],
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
  [SourceAdapterType.MeteoraDlmm]: [4, 6, 7, 9],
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
  cluster?: MimirGenerationCluster;
  refresh: RefreshSourceRingFromCpmmArgs;
  membershipProof: SourceMembershipProofV1;
  programId?: PublicKey;
}): TransactionInstruction {
  const adapterVersion = args.adapterVersion;
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  if (!sourceAdapterSupportsVersion(args.adapterType, adapterVersion)) {
    throw new Error("UnsupportedSourceAdapterType");
  }
  if (!args.sourceTemporalRoles && (args.adapterType === SourceAdapterType.RaydiumAmmV4 || args.adapterType === SourceAdapterType.PumpSwap)) {
    const sampled = MIMIR_SAMPLED_SOURCE_ADAPTERS[args.adapterType];
    args = { ...args, sourceTemporalRoles: { module: findSourceTemporalPda(args.refresh.feedId, args.refresh.sourceIndex, 4, programId)[0],
      sourceProgram: new PublicKey(sampled.program), sourceProgramData: new PublicKey(sampled.programData) } };
  }
  const allowedCounts = tag77AdapterAccountCounts(args.adapterType, adapterVersion);
  if (!allowedCounts?.includes(args.adapterAccounts.length)) {
    throw new Error("InvalidRefreshSourceRingV1AccountVector");
  }
  if (args.adapterType === SourceAdapterType.MeteoraDlmm) {
    const native = args.adapterAccounts.length === (adapterVersion === VERSION_V1 ? 8 : 7) ||
      args.adapterAccounts.length === (adapterVersion === VERSION_V1 ? 10 : 9);
    const [program, programData] = args.adapterAccounts.slice(-2);
    if (native !== (program!.toBase58() === "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo" &&
        programData!.toBase58() === "HZcJwcJ2njPDxZtpPoKnF8v2w9QAx2rS7TdJPSRkbEhu")) {
      throw new Error("InvalidRefreshSourceRingV1AccountVector");
    }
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
          roles.sourceProgram.toBase58() !== mimirExecutableGenerationPins(args.cluster).cpmm[0] ||
          roles.sourceProgramData.toBase58() !== mimirExecutableGenerationPins(args.cluster).cpmm[1] ||
          new Set(outerRoles.map((key) => key.toBase58())).size !== 15) {
        throw new Error("InvalidSourceTemporalAccountVector");
      }
    } else if (args.adapterType === SourceAdapterType.RaydiumAmmV4 || args.adapterType === SourceAdapterType.PumpSwap) {
      const sampled = MIMIR_SAMPLED_SOURCE_ADAPTERS[args.adapterType];
      const [canonicalModule] = findSourceTemporalPda(args.refresh.feedId, args.refresh.sourceIndex, 4, programId);
      const outerRoles = [args.payer, args.sourceRing, args.sourceConfig, args.feedConfig, args.sourcingPlan,
        args.registry, ...args.adapterAccounts, SYSTEM_PROGRAM_ID, roles.module, roles.sourceProgram, roles.sourceProgramData];
      const systemOpenOrders = args.adapterType === SourceAdapterType.RaydiumAmmV4 && args.adapterAccounts[3]?.equals(SYSTEM_PROGRAM_ID);
      if (args.adapterAccounts.length !== sampled.adapterAccounts || !roles.module.equals(canonicalModule) ||
          roles.sourceProgram.toBase58() !== sampled.program || roles.sourceProgramData.toBase58() !== sampled.programData ||
          new Set(outerRoles.map((key) => key.toBase58())).size !== sampled.tag77Accounts - (systemOpenOrders ? 1 : 0)) {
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
      ...(args.sourceTemporalRoles !== undefined && args.adapterType !== SourceAdapterType.MeteoraDammV2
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

export function encodeWithdrawProtocolTreasuryV1Data(amountLamports: bigint): Buffer {
  if (amountLamports <= 0n || amountLamports > 0xffff_ffff_ffff_ffffn) {
    throw new Error("InvalidWithdrawAmount");
  }
  const out = Buffer.alloc(1 + WITHDRAW_PROTOCOL_TREASURY_V1_LEN);
  out[0] = WITHDRAW_PROTOCOL_TREASURY_V1_TAG;
  out.writeBigUInt64LE(amountLamports, 1);
  return out;
}

export function createWithdrawProtocolTreasuryV1Instruction(args: {
  governanceAuthority: PublicKey;
  adminConfig: PublicKey;
  protocolTreasury: PublicKey;
  amountLamports: bigint;
  programId?: PublicKey;
}): TransactionInstruction {
  const programId = args.programId ?? CANONICAL_MIMIR_PROGRAM_ID;
  if (!args.adminConfig.equals(findAdminConfigPda(1, programId)[0])) {
    throw new Error("InvalidAdminConfigAddress");
  }
  if (!args.protocolTreasury.equals(findProtocolTreasuryPda(programId)[0])) {
    throw new Error("InvalidProtocolTreasuryAddress");
  }
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: args.governanceAuthority, isSigner: true, isWritable: true },
      { pubkey: args.adminConfig, isSigner: false, isWritable: false },
      { pubkey: args.protocolTreasury, isSigner: false, isWritable: true },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: encodeWithdrawProtocolTreasuryV1Data(args.amountLamports),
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
  if (cluster !== "mainnet" && cluster !== "localnet" && cluster !== "devnet") {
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
    feedId?: Uint8Array;
  };
  systemProgram?: PublicKey;
  /** Required when any component is a current-point source: appends the Instructions sysvar last. */
  currentPointComponents?: boolean;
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
    const solFeedId = args.solUsdConversion.feedId ?? deriveCanonicalMintPairFeedId(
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
  if (args.currentPointComponents === true) {
    keys.push({
      pubkey: new PublicKey("Sysvar1nstructions1111111111111111111111111"),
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
