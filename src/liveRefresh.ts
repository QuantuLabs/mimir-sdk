import { getMultipleAccountsInfoAndContextChunked } from "./chunkedAccounts.js";
import { findProgramAddressCached } from "./pda.js";
import { mimirPlanSession, type MimirPlanningReuse } from "./planSession.js";
import {
  type AccountInfo,
  type Commitment,
  type Connection,
  PublicKey,
  TransactionInstruction,
} from "@solana/web3.js";
import { address, type Address } from "@solana/kit";
import { createHash } from "node:crypto";
import {
  FEED_CONFIG_HEADER_LEN,
  FEED_CONFIG_V1_HEADER_LEN,
  FEED_SNAPSHOT_MIN_HEADER_LEN,
  FEED_TWAP_HEADER_LEN,
  CAP_MODEL_VERSION_V2,
  MAX_SOURCE_INDEX,
  MAX_TWAP_AGGREGATION_SOURCES,
  ORACLE_REGISTRY_HEADER_LEN,
  PLAN_CANONICAL_RING_VERSION_MERKLE_V1,
  PLAN_HASH_SCHEME_MERKLE_V1,
  RAYDIUM_CPMM_OBSERVATION_STATE_LEN,
  RAYDIUM_CPMM_POOL_STATE_LEN,
  RAYDIUM_CPMM_POOL_OFFSET_PROTOCOL_FEES_TOKEN_0,
  RAYDIUM_CPMM_POOL_OFFSET_FUND_FEES_TOKEN_0,
  RAYDIUM_CPMM_POOL_OFFSET_CREATOR_FEES_TOKEN_0,
  CPMM_QUIET_TEMPORAL_MODULE_V2,
  SOURCE_CONFIG_HEADER_LEN,
  SourceDirection,
  RING_OFFSETS,
  SOURCE_RING_V1_HEADER_LEN,
  SOURCE_TEMPORAL_MODULE_V1_LEN,
  SOURCE_TEMPORAL_POLICY_VERSION,
  SOURCING_PLAN_HEADER_LEN,
  UNKNOWN_CORRELATED_DOMAIN,
  type MimirProgramProfile,
  resolveMimirProgramProfile,
} from "./constants.js";
import {
  freshCanonicalAuthority,
  freshPublicKey,
} from "./internal/canonicalAuthority.js";
import {
  verifyFeedSnapshotAccount,
  verifyFeedTwapStateAccount,
  verifySourceConfigAccount,
  verifySourceObservationRingAccount,
} from "./account.js";
import {
  computeLifecycleSourceSetRoot,
  computeLifecycleSourcingPlanHash,
  computeRaydiumCpmmNativeTwapPriceX64,
  decodeFeedConfigHeader,
  decodeLifecycleFeedConfigHeader,
  decodeLifecycleFeedSnapshotSentinel,
  decodeLifecycleFeedTwapSentinel,
  decodeLifecycleSourcingPlanHeader,
  decodeFeedSnapshotHeader,
  decodeFeedTwapStateHeader,
  decodeOracleRegistryHeader,
  decodeSourceConfigHeader,
  decodeSourceTemporalModuleV1,
  decodeSourceObservationRingHeader,
  decodeSourceObservationRingV1Header,
  decodeSourcingPlanHeader,
  extractRaydiumCpmmNativeTwapObservationSample,
  raydiumCpmmPoolToken0IsBaseForFeed,
  readRaydiumCpmmPoolAmmConfig,
  readRaydiumCpmmPoolObservationKey,
  verifySourceConfigHeader,
  verifySourceObservationRingHeader,
  verifyRegistryAdapterVersionPolicy,
  registrySupportsAdapterVersion,
} from "./codec.js";
import {
  loadMimirBetaExistingLiveFeed,
  prepareMimirBetaLiveRefresh,
  prepareMimirBetaMonoPoolRefreshEvidence,
  MimirBetaDammOnlyBWarming,
  unwrapMimirStrongOnlyB,
  runMimirBetaRefreshEvidenceCohort,
  type MimirBetaMonoSimulationCohort,
  type MimirBetaLiveDependencies,
  type MimirBetaMonoPoolPreparationEvidence,
  type MimirBetaMonoPoolPreparationInternal,
  type PrepareMimirBetaMonoPoolRefreshArgs,
  proveMimirBetaPreparationDrift,
  simulateExactPostAccounts,
} from "./beta/live.js";
import { compileMimirBetaTransactionV1 } from "./beta/transactionV1.js";
import type { MimirBetaPlanningRpc } from "./beta/client.js";
import { buildMimirBetaComputeUnitLimitInstruction, buildMimirBetaLiveRefreshInstruction, mimirCurrentPointComputeUnitLimit } from "./beta/liveAbi.js";
import { MimirSourceConditionedError, MIMIR_COND, predictMimirDegradedSnapshot, readMimirRingStamp, validateDegradedSnapshot, type MimirDegradedSnapshot } from "./liveness.js";
import { classifyMimirSourceTokenConditions } from "./conditionedRefresh.js";
import type { MimirConditionedNativeProofV1 } from "./instructions.js";
import { applyFrontierBlock, frontierBindTag, frontierPrefixGrammarOk, frontierPublisherOk, frontierWireKind, predictF1Block } from "./frontier.js";
import type { MimirBetaInstruction } from "./beta/types.js";
import {
  buildMimirBetaClassicSourceArtifacts,
  type MimirBetaCompactSourceArgs,
  type MimirBetaPhysicalAccountFact,
} from "./beta/abi.js";
import {
  decodeMimirBetaCaptureCandidate,
  deriveMimirBetaCaptureReadPlan,
  mimirBetaCapturePoolCoreLayout,
  mimirBetaCaptureScanDescriptors, mimirBetaAllCaptureScanDescriptors,
} from "./beta/capture.js";
import { createInjectedPoolDiscovery, type MimirBetaEligiblePool, type MimirBetaInjectedPoolDiscovery,
  type MimirBetaPoolDiscovery } from "./beta/discovery.js";
import { canonicalJson } from "./beta/bytes.js";
import { MimirBetaError, MimirBetaSimulationError, MimirBetaStalePreparationError } from "./beta/errors.js";
import { parseMimirProgramError, MimirExecutionOpeningUnsupportedError } from "./errors.js";
import {
  createRefreshFeedTwapFromRingsAndSnapshotInstruction,
  createRefreshClassicAtomicLiteSnapshotV1Instruction,
  createRefreshClassicMixedBoundedSnapshotV1Instruction, uniformMixedNativeOpening,
  mixedExecutionNativeTag77Positions,
  decodeRefreshClassicMixedBoundedSnapshotV1Data,
  createRefreshSourceRingV1Instruction,
  createInitOnlyBWitnessV1Instruction,
  type SourceMembershipProofV1,
} from "./instructions.js";
import {
  normalizedCpmmPriceX64,
  normalizedDirectQ64PriceX64,
  normalizedInverseQ64PriceX64,
  Q64,
  squareQ64ToX64,
} from "./math.js";
import { verifyMimirMonoPoolRefreshReadBundle } from "./consumer.js";
import {
  findCompositeFeedConfigPda,
  findCompositeSnapshotPda,
  findFeedConfigPda,
  findFeedSnapshotPda,
  findFeedTwapPda,
  findOracleRegistryPda,
  findRaydiumCpmmObservationStatePda,
  findSourceConfigPda,
  findSourceRingPda,
  findSourceTemporalPda,
  findSourcingPlanPda,
  findOnlyBWitnessPda,
} from "./pda.js";
import type {
  FeedConfigHeader,
  FeedSnapshotHeader,
  FeedTwapStateHeader,
  LifecycleFeedConfigHeader,
  LifecycleFeedSnapshotSentinel,
  LifecycleFeedTwapSentinel,
  LifecycleSourcingPlanHeader,
  OracleRegistryHeader,
  DammOnlyBAnchorV1,
  DammOnlyBIntervalTailV1,
  CpmmQuietTemporalAnchorV2,
  CpmmQuietTemporalModuleV2,
  SourceConfigHeader,
  SourceObservationRingHeader,
  SourceObservationRingV1Header,
  SourceTemporalModuleV1,
  SourcingPlanHeader,
  MimirMixedBoundedProofV1,
} from "./types.js";
import { projectMimirMixedBoundedV1, mixedBoundedProvenanceV1, selectMimirMixedBoundedProofSubsetV1, MimirMixedBoundedNoProofSubsetError,
  type MimirMixedBoundedProjectionV1, type MimirMixedSupportV1, type MimirMixedNativeOpeningV1 } from "./internal/mixedBoundedCore.js";
import {
  computeRaydiumCpmmNativeTwapObservationFingerprint,
  decodeMimirBrowserSourceRingV1,
  decodeMimirBrowserSourceRingV1Sentinel,
  verifyMimirMonoPoolRefreshCore,
  verifyMimirNativeSourceObservation,
  SOURCE_TEMPORAL_MODULE_V1,
  selectMimirDammTemporalVersion, decodeMimirBrowserDammReserveTemporalModuleV3, decodeMimirBrowserSourceTemporalModuleV1,
  decodeMimirBrowserCpmmQuietTemporalModuleV2,
  verifyCpmmExecutableGeneration,
  verifyDammExecutableGeneration,
  verifyDlmmExecutableGeneration,
  verifyOrcaExecutableGeneration,
  mimirExecutableGenerationPins, mimirOrcaWhirlpoolsConfigAddress, mimirVenueDeploymentUnix, type MimirGenerationCluster,
  mimirOrcaMarkerQuietInterval,
  RAYDIUM_CLMM_NATIVE_TWAP_SELECTION_LOOKBACK_SECS as MIXED_SUPPORT_MIN_AGE_SECS,
  computeMimirCpmmQuietContextHash,
  MimirNativeTwapUnavailableError,
  MimirNativeObservationUnavailableError,
} from "./internal/nativeMonoRefreshCore.js";

const {
  FeedLifecycleState,
  AnchorProvider,
  AnchorStatus,
  CAP_MODEL_HASH_V2,
  FreshnessProfile,
  OFFSETS,
  RiskTier,
  RegistryStatus,
  RouteabilityStatus,
  SnapshotStatus,
  SnapshotSource,
  SourceStatus,
  SPL_TOKEN_PROGRAM_ID: CANONICAL_SPL_TOKEN_PROGRAM_ID,
  SourceAdapterType,
  TWAP_OFFSETS,
  VerifyFlags,
  SYSVAR_CLOCK_ID,
  ObservationKind,
} = freshCanonicalAuthority(PublicKey);

export type MimirLiveRefreshMode =
  | "rings-and-snapshot"
  | "native-adapter";

export type MimirLiveRefreshRevisionBehavior = "advance" | "current";

export interface MimirExpectedRevisionTuple {
  expectedPrevTwapRevision: bigint;
  expectedNewTwapRevision: bigint;
  expectedPrevSnapshotRevision: bigint;
  expectedNewSnapshotRevision: bigint;
}

export interface MimirBridgeTuple {
  acceptedMimirTwapRevision: bigint;
  acceptedMimirSnapshotRevision: bigint;
  acceptedOracleSlot: bigint;
  acceptedOraclePrice: bigint;
  acceptedOraclePublishTime: bigint;
}

export interface MimirResolvedFeedAccounts {
  feedSnapshotPda: PublicKey;
  feedConfigPda: PublicKey;
  oracleRegistryPda: PublicKey;
  sourcingPlanPda: PublicKey;
  feedTwapPda: PublicKey;
  sourceAccounts: readonly {
    sourceIndex: number;
    sourceConfigPda: PublicKey;
    sourceRingPda: PublicKey;
  }[];
  nativeObservationStatePda?: PublicKey;
}

export interface MimirLiveHotState {
  snapshot: FeedSnapshotHeader;
  feedConfig: FeedConfigHeader;
  registry: OracleRegistryHeader;
  sourcingPlan: SourcingPlanHeader;
  twap: FeedTwapStateHeader;
  sourceConfigs: readonly SourceConfigHeader[];
  sourceRings: readonly (SourceObservationRingHeader | SourceObservationRingV1Header)[];
  fetchedSlot: bigint | null;
  clockSlot: bigint;
  clockUnixTs: bigint;
}

export type MimirLivePreRefreshState = Omit<MimirLiveHotState, "twap" | "snapshot"> & Readonly<{
  snapshot: FeedSnapshotHeader | LifecycleFeedSnapshotSentinel;
  twap: FeedTwapStateHeader | LifecycleFeedTwapSentinel;
}>;

export interface MimirLiveRefreshPolicy {
  maxObservationAgeSlots: number;
  maxSnapshotAgeSlots: number;
  minSourceCount: number;
  minVenueCount?: number;
  minCorrelationGroupCount?: number;
  priceExponent: number;
  maxExecutableVsNativeBps?: number;
  maxNativeLastUpdateAgeSecs?: bigint;
  nativeWindowSecs?: bigint;
}

export interface MimirLiveRefreshPlanArgs {
  connection: Pick<
    Connection,
    "getMultipleAccountsInfo" | "getSlot" | "getBlockTime"
  >;
  profile?: MimirProgramProfile;
  programId?: PublicKey;
  payer?: PublicKey;
  feedId: Uint8Array;
  registryVersion: number;
  sourcingPlanId: number;
  sourcingPlanVersion: number;
  twapVersion: number;
  sourceRingVersion?: number;
  mode: MimirLiveRefreshMode;
  revisionBehavior?: MimirLiveRefreshRevisionBehavior;
  policy: MimirLiveRefreshPolicy;
  /** Mixed publications: refuse a plan whose predicted F1 record bit (@186) is not set. */
  requireFrontierRecordEligible?: boolean;
  commitment?: Commitment;
  clock?: { slot: bigint; unixTs: bigint };
  nativeAdapterRefresh?: {
    sourceIndex?: number;
    adapterAccounts: readonly PublicKey[];
    membershipProof: SourceMembershipProofV1;
    conditions?: number;
  };
  readonly initialSourceIndices?: readonly number[];
  /** Mixed feeds only; defaults to "prepared". "execution" lets tag83 select native witnesses at execution. */
  readonly nativeOpeningMode?: "prepared" | "execution";
}

export interface MimirInitialHotState {
  snapshot: LifecycleFeedSnapshotSentinel;
  feedConfig: LifecycleFeedConfigHeader;
  registry: OracleRegistryHeader;
  sourcingPlan: LifecycleSourcingPlanHeader;
  twap: LifecycleFeedTwapSentinel;
  sourceConfigs: readonly SourceConfigHeader[];
  sourceRings: readonly SourceObservationRingHeader[];
  fetchedSlot: null;
  clockSlot: bigint;
  clockUnixTs: bigint;
}

export interface MimirInitialSourceSetRefreshPlan {
  initialization: "initial-source-set";
  profile: MimirProgramProfile;
  feedId: Buffer;
  accounts: MimirResolvedFeedAccounts;
  liveBeforeBuild: MimirInitialHotState;
  expected: {
    expectedPrevTwapRevision: 0n;
    expectedNewTwapRevision: 1n;
    expectedPrevSnapshotRevision: 0n;
    expectedNewSnapshotRevision: 1n;
  };
  instructions: readonly [TransactionInstruction];
  instructionRoles: readonly ["rings-and-snapshot"];
  bridge: null;
  proof: MimirTwapLiveRefreshPlan["proof"];
}

export interface MimirTwapLiveRefreshPlan {
  profile: MimirProgramProfile;
  feedId: Buffer;
  accounts: MimirResolvedFeedAccounts;
  liveBeforeBuild: MimirLivePreRefreshState;
  readonly liveAfterSimulation?: MimirLiveHotState;
  expected: MimirExpectedRevisionTuple;
  instructions: TransactionInstruction[];
  instructionRoles: readonly string[];
  bridge: MimirBridgeTuple;
  proof: {
    mode: MimirLiveRefreshMode | MimirNativeMonoPoolRefreshMode;
    revisionBehavior: MimirLiveRefreshRevisionBehavior;
    mimirRefreshInstructionOffset: number;
    mimirReadInstructionOffset?: number;
    proofDescriptor: string;
    validUntilSlot: bigint;
    sourceActivitySlot: bigint;
    /** Authenticated post-state revisions; `expected` remains the requested instruction intent. */
    readonly actualPostRevisions?: Readonly<{
      twapRevision: bigint;
      snapshotRevision: bigint;
    }>;
  };
}

export interface MimirNativeAdapterSpotRefreshPlan {
  readonly semantics: "spot-snapshot";
  readonly initialization: "initial-snapshot" | "existing-atomic-lite";
  readonly profile: MimirProgramProfile;
  readonly feedId: Buffer;
  readonly accounts: MimirResolvedFeedAccounts;
  readonly liveBeforeBuild: Omit<MimirLiveHotState, "snapshot" | "twap" | "sourceRings"> & Readonly<{
    snapshot: FeedSnapshotHeader | LifecycleFeedSnapshotSentinel;
    twap: FeedTwapStateHeader | LifecycleFeedTwapSentinel;
    sourceRings: readonly (SourceObservationRingHeader | SourceObservationRingV1Header)[];
  }>;
  readonly expected: Readonly<{
    expectedCurrentTwapRevision: bigint;
    expectedPrevSnapshotRevision: bigint;
    expectedNewSnapshotRevision: bigint;
  }>;
  readonly instructions: readonly [TransactionInstruction, TransactionInstruction];
  readonly instructionRoles: readonly [
    "native-raydium-amm-v4" | "native-pumpswap",
    "atomic-lite-spot-snapshot" | "mixed-degraded-snapshot",
  ];
  readonly bridge: null;
  readonly proof: Readonly<{
    mode: "native-adapter";
    observationKind: "spot";
    effectStatus: "planned";
    revisionBehavior: "advance";
    mimirRefreshInstructionOffset: 0;
    mimirSpotSnapshotInstructionOffset: 1;
    proofDescriptor:
      | "native-raydium-amm-v4+atomic-lite-spot-snapshot"
      | "native-pumpswap+atomic-lite-spot-snapshot"
      | "native-raydium-amm-v4+mixed-degraded-snapshot"
      | "native-pumpswap+mixed-degraded-snapshot";
    validUntilSlot: bigint;
    spotObservationSlot: bigint;
  }>;
}

export interface MimirDammOnlyBSpotSnapshotRefreshPlan {
  readonly semantics: "spot-snapshot";
  readonly profile: MimirProgramProfile;
  readonly feedId: Buffer;
  readonly accounts: MimirResolvedFeedAccounts;
  readonly liveBeforeBuild: MimirLivePreRefreshState;
  readonly liveAfterSimulation: Omit<MimirLiveHotState, "twap"> & Readonly<{
    twap: FeedTwapStateHeader | LifecycleFeedTwapSentinel;
  }>;
  readonly expected: Readonly<{
    expectedCurrentTwapRevision: bigint;
    expectedPrevSnapshotRevision: bigint;
    expectedNewSnapshotRevision: bigint;
  }>;
  readonly instructions: readonly [TransactionInstruction, TransactionInstruction] |
    readonly [TransactionInstruction, TransactionInstruction, TransactionInstruction];
  readonly instructionRoles: readonly ["damm-onlyb-interval-v1", "atomic-lite-spot-snapshot"] |
    readonly ["init-onlyb-witness-v1", "damm-onlyb-interval-v1", "atomic-lite-spot-snapshot"];
  /** Strong tag 82 carries module R and witness W; a non-null `witnessInit` is already `instructions[0]`. */
  readonly strongOnlyB?: Readonly<{ witnessInit: TransactionInstruction | null }>;
  readonly bridge: MimirBridgeTuple;
  readonly proof: Readonly<{
    mode: "damm-onlyb-interval-v1";
    observationKind: "spot";
    effectStatus: "simulated";
    revisionBehavior: "advance";
    mimirRefreshInstructionOffset: 0 | 1;
    mimirSpotSnapshotInstructionOffset: 1 | 2;
    proofDescriptor: "damm-onlyb-interval-v1+atomic-lite-spot-snapshot";
    validUntilSlot: bigint;
    spotObservationSlot: bigint;
    actualPostRevisions: Readonly<{ twapRevision: bigint; snapshotRevision: bigint }>;
  }>;
  readonly interval: MimirDammOnlyBIntervalProjectionV1;
}

export interface MimirCpmmQuietIntervalProjectionV2 {
  readonly kind: "cpmm-quiet-interval-v2";
  readonly sourceIndex: number;
  readonly sourcingPlan: PublicKey;
  readonly sourceConfig: PublicKey;
  readonly sourceRing: PublicKey;
  readonly sourceTemporalModule: PublicKey;
  readonly lastModuleRefreshSlot: bigint | null;
  readonly temporalModuleCurrent: boolean;
  readonly contextHash: Uint8Array;
  readonly sourceConfigRevision: bigint;
  readonly sourceSetRevision: bigint;
  readonly selectedPlanHash: Uint8Array;
  readonly anchorA: CpmmQuietTemporalAnchorV2;
  readonly anchorB: CpmmQuietTemporalAnchorV2;
  readonly lowerX64: bigint;
  readonly upperX64: bigint;
  readonly startSlot: bigint;
  readonly startUnixTs: bigint;
  readonly endSlot: bigint;
  readonly endUnixTs: bigint;
  readonly revision: bigint;
  readonly spotSnapshotRevision: bigint;
}

export type MimirCpmmQuietIntervalUnavailableReason = MimirDammOnlyBIntervalUnavailableReason;

export class MimirCpmmQuietIntervalUnavailableError extends Error {
  readonly code = "MimirCpmmQuietIntervalUnavailable";
  readonly feedId: Uint8Array;
  readonly reason: MimirCpmmQuietIntervalUnavailableReason;
  readonly remainingWarmupSeconds: bigint | null;
  readonly refreshOnlyInstructions: readonly TransactionInstruction[];

  constructor(args: { feedId: Uint8Array; reason: MimirCpmmQuietIntervalUnavailableReason;
    remainingWarmupSeconds?: bigint | null; refreshOnlyInstructions?: readonly TransactionInstruction[] }) {
    const remaining = args.remainingWarmupSeconds ?? null;
    const hasRefreshOnly = (args.refreshOnlyInstructions?.length ?? 0) > 0;
    const recovery = args.reason === "warming" && remaining !== null
      ? `Wait ${remaining} chain seconds, then refetch before reuse.`
      : args.reason === "warming" && hasRefreshOnly
        ? "The anchor exists only in this simulation; commit the refresh, then refetch before timing warmup."
        : hasRefreshOnly ? "A normal refresh-only instruction is available; commit it and refetch before reuse."
          : "No refresh-only recovery instruction is available.";
    super(`Mimir CPMM quiet interval unavailable (${args.reason}). ${recovery}`);
    this.name = "MimirCpmmQuietIntervalUnavailableError";
    this.feedId = Uint8Array.from(args.feedId);
    this.reason = args.reason;
    this.remainingWarmupSeconds = remaining;
    this.refreshOnlyInstructions = Object.freeze([...(args.refreshOnlyInstructions ?? [])]);
  }
}

export interface MimirCpmmQuietSpotSnapshotRefreshPlanV2 {
  readonly semantics: "spot-snapshot";
  readonly profile: MimirProgramProfile;
  readonly feedId: Buffer;
  readonly accounts: MimirResolvedFeedAccounts;
  readonly liveBeforeBuild: MimirLivePreRefreshState;
  readonly liveAfterSimulation: Omit<MimirLiveHotState, "twap"> & Readonly<{
    twap: FeedTwapStateHeader | LifecycleFeedTwapSentinel;
  }>;
  readonly expected: Readonly<{
    expectedCurrentTwapRevision: bigint;
    expectedPrevSnapshotRevision: bigint;
    expectedNewSnapshotRevision: bigint;
  }>;
  readonly instructions: readonly [TransactionInstruction, TransactionInstruction];
  readonly instructionRoles: readonly ["cpmm-quiet-interval-v2", "atomic-lite-spot-snapshot"];
  readonly bridge: MimirBridgeTuple;
  readonly proof: Readonly<{
    mode: "cpmm-quiet-interval-v2";
    observationKind: "spot";
    effectStatus: "simulated";
    revisionBehavior: "advance";
    mimirRefreshInstructionOffset: 0;
    mimirSpotSnapshotInstructionOffset: 1;
    proofDescriptor: "cpmm-quiet-interval-v2+atomic-lite-spot-snapshot";
    validUntilSlot: bigint;
    spotObservationSlot: bigint;
    actualPostRevisions: Readonly<{ twapRevision: bigint; snapshotRevision: bigint }>;
  }>;
  readonly interval: MimirCpmmQuietIntervalProjectionV2;
}

export type MimirLiveRefreshPlan = MimirTwapLiveRefreshPlan | MimirNativeAdapterSpotRefreshPlan |
  MimirDammOnlyBSpotSnapshotRefreshPlan | MimirCpmmQuietSpotSnapshotRefreshPlanV2 | MimirMixedBoundedLiveRefreshPlanV1;

/** `[77…, 83]` whose simulated post-image is the exactly predicted DEGRADED snapshot; carries no FRESH bridge or capacity claim. */
export interface MimirMixedDegradedRefreshPlanV1 {
  readonly semantics: "mixedDegraded";
  readonly profile: MimirProgramProfile;
  readonly feedId: Uint8Array;
  readonly instructions: readonly TransactionInstruction[];
  readonly instructionRoles: readonly string[];
  readonly liveBeforeBuild: Readonly<{ clockSlot: bigint; clockUnixTs: bigint; fetchedSlot: bigint }>;
  readonly proof: Readonly<{ mode: "mixedDegraded"; validUntilSlot: bigint; validBeforeUnixTs: null;
    sourceKinds: readonly number[]; postSnapshot: Uint8Array }>;
  readonly degraded: MimirDegradedSnapshot;
  /** Kind-5 warm-up published as NOT_READY: the anchors to wait on. */
  readonly warming: readonly MimirMixedBoundedWarmingError["sources"][number][];
}

export interface MimirMixedBoundedLiveRefreshPlanV1 extends Omit<MimirTwapLiveRefreshPlan, "proof" | "liveAfterSimulation"> {
  readonly semantics: "mixedBounded";
  readonly liveAfterSimulation: Omit<MimirLiveHotState, "twap"> & { readonly twap: MimirLivePreRefreshState["twap"] };
  readonly proof: Readonly<{ mode: "mixedBounded"; revisionBehavior: "advance";
    mimirRefreshInstructionOffset: number; mimirReadInstructionOffset: number;
    proofDescriptor: "complete-source-set+mixed-bounded-v1"; validUntilSlot: bigint;
    validBeforeUnixTs: bigint | null; sourceActivitySlot: 0n;
    actualPostRevisions: Readonly<{ twapRevision: bigint; snapshotRevision: bigint }> }>;
  readonly mixedBounded: MimirMixedBoundedProjectionV1 & Readonly<{
    provenance: Uint8Array; sourceKinds: readonly MimirMixedBoundedProofV1["kind"][];
    /** Consumer source/ring pairs and quiet triples only; never execution samples. */
    preparedTail: readonly MimirNativeCpmmPreloadedAccount[];
    nativeOpeningMode: "prepared" | "execution";
    /** Producer accounts appended after the quiet block, per execution-native source in source order. */
    executionNativeTail: readonly Readonly<{ sourceIndex: number; kind: 1 | 2 | 3; adapterVersion: number;
      accounts: readonly PublicKey[] }>[];
  }>;
}

export { MimirMixedBoundedNoProofSubsetError } from "./internal/mixedBoundedCore.js";
import { decodeMimirSampledTemporalModule, mimirSampledClosureFromRing, projectMimirSampledReadiness, initialMimirSampledReadiness,
  verifyMimirSampledExecutableGeneration, computeMimirSampledIntervalProvenance, mimirSampledSourceAdapters, MIMIR_SAMPLED_INTERVAL_MODEL_HASH,
  mimirSampledQualityLimits, type MimirSampledReadiness } from "./internal/sampledTemporalCore.js";
import { computeMimirCurrentPointProvenance, MIMIR_CURRENT_POINT_MODEL_HASH, MIMIR_CURRENT_POINT_SNAPSHOT_SOURCE_KIND } from "./internal/currentPointCore.js";

/** No simulated anchor grants committed warmup. Submit these ordinary refreshes, then prepare again using chain time. */
export class MimirMixedBoundedWarmingError extends Error {
  readonly code = "MimirMixedBoundedWarming";
  constructor(readonly feedId: Uint8Array, readonly sources: readonly Readonly<{ sourceIndex: number; committedAnchorUnixTs: bigint | null;
    readyAtUnixTs: bigint | null; sampled?: MimirSampledReadiness }>[], readonly refreshOnlyInstructions: readonly TransactionInstruction[], readonly chainUnixTs?: bigint) {
    super("Mimir mixed bounded support is warming; commit the ordinary anchor refresh and wait for chain time before preparing again.");
  }
}

/** Seconds until every warming source is ready at chain time; null when any source has no committed anchor yet. */
export function mimirWarmingRemainingSeconds(error: MimirMixedBoundedWarmingError, chainUnixTs: bigint): bigint | null {
  let readyAt = 0n;
  for (const source of error.sources) {
    if (source.committedAnchorUnixTs === null || source.readyAtUnixTs === null) return null;
    if (source.readyAtUnixTs > readyAt) readyAt = source.readyAtUnixTs;
  }
  return readyAt > chainUnixTs ? readyAt - chainUnixTs : 0n;
}

export interface MimirWarmingRecovery {
  readonly feedId: Uint8Array;
  readonly reason: "warming";
  readonly refreshOnlyInstructions: readonly TransactionInstruction[];
  readonly remainingWarmupSeconds: bigint | null;
}

/** Warming recovery for any Mimir warming error; null for every other error. */
export function getMimirWarmingRecovery(error: unknown): MimirWarmingRecovery | null {
  const plan = error as MimirMixedDegradedRefreshPlanV1 | null;
  if (plan?.semantics === "mixedDegraded" && plan.warming.length) {
    const recovery = new MimirMixedBoundedWarmingError(plan.feedId, plan.warming,
      plan.instructions.slice(0, plan.instructionRoles.indexOf("mixed-degraded-snapshot")), plan.liveBeforeBuild.clockUnixTs);
    return { feedId: plan.feedId, reason: "warming", refreshOnlyInstructions: recovery.refreshOnlyInstructions,
      remainingWarmupSeconds: mimirWarmingRemainingSeconds(recovery, plan.degraded.liveness.publicationUnix) };
  }
  if (error instanceof MimirMixedBoundedWarmingError) {
    return { feedId: error.feedId, reason: "warming", refreshOnlyInstructions: error.refreshOnlyInstructions,
      remainingWarmupSeconds: error.chainUnixTs === undefined ? null : mimirWarmingRemainingSeconds(error, error.chainUnixTs) };
  }
  if (error instanceof MimirCpmmQuietIntervalUnavailableError && (error.reason === "invalid-witness" || error.reason === "stale")) {
    return error.refreshOnlyInstructions.length ? { feedId: error.feedId, reason: "warming",
      refreshOnlyInstructions: error.refreshOnlyInstructions, remainingWarmupSeconds: null } : null;
  }
  if ((error instanceof MimirDammOnlyBIntervalUnavailableError || error instanceof MimirCpmmQuietIntervalUnavailableError) &&
      error.reason === "warming") {
    return { feedId: error.feedId, reason: "warming", refreshOnlyInstructions: error.refreshOnlyInstructions,
      remainingWarmupSeconds: error.remainingWarmupSeconds };
  }
  return null;
}

/** A DLMM or CLMM source's native oracle history cannot yield a TWAP sample the program accepts at this clock. */
export { MimirNativeObservationUnavailableError };
function dammWarming<T>(prepared: Promise<T>): Promise<T> {
  return prepared.catch((error: unknown) => {
    if (!(error instanceof MimirBetaDammOnlyBWarming)) throw error;
    throw new MimirDammOnlyBIntervalUnavailableError({ feedId: error.feedId, reason: "warming",
      remainingWarmupSeconds: error.remainingWarmupSeconds, refreshOnlyInstructions: error.refreshOnlyInstructions.map(instruction =>
        new TransactionInstruction({ programId: new PublicKey(instruction.programAddress), data: Buffer.from(instruction.data),
          keys: instruction.accounts.map(account => ({ pubkey: new PublicKey(account.address), isSigner: account.isSigner,
            isWritable: account.isWritable })) })) });
  });
}

function sampledPin(adapterType: number, cluster: MimirGenerationCluster): readonly [Address, Address, bigint] {
  const adapter = mimirSampledSourceAdapters(cluster)[adapterType as 4 | 6];
  return [adapter.program as Address, adapter.programData as Address, adapter.deploymentSlot];
}
function sampledGeneration(adapterType: number, at: (value: Address) => { address: string; executable: boolean; data: Uint8Array },
  cluster: MimirGenerationCluster) {
  const adapter = adapterType === 4 || adapterType === 6 ? mimirSampledSourceAdapters(cluster)[adapterType] : null;
  return adapter !== null && verifyMimirSampledExecutableGeneration(adapter, at(adapter.program as Address), at(adapter.programData as Address));
}

function idleDlmmSpot(source: { adapterType: number; adapterVersion: number }, error?: unknown) {
  return source.adapterType === 3 && source.adapterVersion === 0 && (error === undefined ||
    error instanceof MimirNativeObservationUnavailableError && error.reason === "stale-oracle");
}

/** The feed id names a composite feed; refresh it with the fused composite (tag-87) builder, not the classic existing-feed envelope. */
export class MimirStrongOnlyBUnsupportedError extends Error {
  readonly feedId: Uint8Array;
  constructor(feedId: Uint8Array) {
    super("MimirStrongOnlyBRequiresSingleDammOnlyBFeed");
    this.name = "MimirStrongOnlyBUnsupportedError";
    this.feedId = Uint8Array.from(feedId);
  }
}

export class MimirExistingFeedIsCompositeError extends Error {
  readonly code = "MimirExistingFeedIsComposite";
  constructor(readonly feedId: Uint8Array, readonly compositeConfig: PublicKey, readonly compositeSnapshot: PublicKey) {
    super("Mimir feed is a composite feed; use the composite refresh builder.");
  }
}

/** A CPMM source's native observation is not in the state the program accepts for an ordinary refresh (its latest entry must equal last_update). */
export class MimirCpmmNativeObservationUnavailableError extends Error {
  readonly code = "MimirCpmmNativeObservationUnavailable";
  constructor(readonly sourceIndex: number, readonly observationState: string,
    readonly lastUpdateTimestamp: bigint, readonly latestEntryTimestamp: bigint) {
    super(`Mimir CPMM source ${sourceIndex} native observation is not refreshable (last update ${lastUpdateTimestamp}, latest entry ${latestEntryTimestamp}); wait for the pool's next observation update.`);
  }
}

export class MimirMixedBoundedPreparationExpiredError extends Error {
  readonly code = "MimirMixedBoundedPreparationExpired";
  constructor(readonly validBeforeUnixTs: bigint) { super("Refresh mixed preparation before requesting a signature."); }
}

export const MIMIR_LIVE_REFRESH_AUTHORITY_VERSION = 1 as const;

export type MimirNativeMonoPoolRefreshMode =
  | "native-raydium-clmm-twap"
  | "native-cpmm-twap"
  | "native-dlmm-twap";

export interface MimirDammOnlyBIntervalProjectionV1 {
  readonly kind: "damm-onlyb-interval-v1";
  readonly sourceIndex: number;
  readonly sourcingPlan: PublicKey;
  readonly sourceConfig: PublicKey;
  readonly sourceRing: PublicKey;
  readonly sourceTemporalModule: PublicKey;
  readonly lastModuleRefreshSlot: bigint | null;
  readonly temporalModuleCurrent: boolean;
  readonly contextHash: Uint8Array;
  readonly sourceConfigRevision: bigint;
  readonly sourceSetRevision: bigint;
  readonly selectedPlanHash: Uint8Array;
  readonly anchor: DammOnlyBAnchorV1;
  readonly lowerX64: bigint;
  readonly upperX64: bigint;
  readonly startSlot: bigint;
  readonly startUnixTs: bigint;
  readonly endSlot: bigint;
  readonly endUnixTs: bigint;
  readonly revision: bigint;
  readonly spotSnapshotRevision: bigint;
}

export type MimirDammOnlyBIntervalUnavailableReason =
  | "warming" | "stale" | "too-wide" | "unsupported" | "invalid-witness" | "unavailable";

export class MimirDammOnlyBIntervalUnavailableError extends Error {
  readonly code = "MimirDammOnlyBIntervalUnavailable";
  readonly feedId: Uint8Array;
  readonly reason: MimirDammOnlyBIntervalUnavailableReason;
  readonly remainingWarmupSeconds: bigint | null;
  readonly refreshOnlyInstructions: readonly TransactionInstruction[];

  constructor(args: { feedId: Uint8Array; reason: MimirDammOnlyBIntervalUnavailableReason;
    remainingWarmupSeconds?: bigint | null; refreshOnlyInstructions?: readonly TransactionInstruction[] }) {
    const remaining = args.remainingWarmupSeconds ?? null;
    const hasRefreshOnly = (args.refreshOnlyInstructions?.length ?? 0) > 0;
    const recovery = args.reason === "warming" && remaining !== null
      ? `Wait ${remaining} chain seconds, then refetch before reuse.`
      : args.reason === "warming" && hasRefreshOnly
        ? "The anchor exists only in this simulation; commit the refresh, then refetch before timing warmup."
        : hasRefreshOnly ? "A normal refresh-only instruction is available; commit it and refetch before reuse."
          : "No refresh-only recovery instruction is available.";
    super(`Mimir DAMM OnlyB interval unavailable (${args.reason}). ${recovery}`);
    this.name = "MimirDammOnlyBIntervalUnavailableError";
    this.feedId = Uint8Array.from(args.feedId);
    this.reason = args.reason;
    this.remainingWarmupSeconds = remaining;
    this.refreshOnlyInstructions = Object.freeze([...(args.refreshOnlyInstructions ?? [])]);
  }
}

export interface MimirNativeMonoPoolRefreshDescriptor {
  readonly adapterType: 1 | 2 | 3;
  readonly sourceIndex: number;
  readonly sourceRing: PublicKey;
  readonly pool: PublicKey;
  readonly observationState: PublicKey;
  readonly baseVault: PublicKey;
  readonly quoteVault: PublicKey;
  readonly ammConfig: PublicKey | null;
  readonly dlmmBinArrays: readonly PublicKey[];
}

export interface BuildMimirNativeMonoPoolLiveRefreshPlanArgs
  extends PrepareMimirBetaMonoPoolRefreshArgs {
  readonly proofRequirement?: "damm-onlyb-interval-v1" | "cpmm-quiet-interval-v2";
}

/** Immutable current account bytes supplied by an owner-owned preloaded cohort. */
export interface MimirNativeCpmmPreloadedAccount {
  readonly address: PublicKey;
  readonly owner: PublicKey;
  readonly executable: boolean;
  readonly data: Uint8Array;
}

export interface InspectMimirDammOnlyBStoredReadV1Args {
  readonly profile: MimirProgramProfile;
  readonly expectedFeedId: Uint8Array;
  readonly contextSlot: bigint;
  readonly clock: MimirNativeCpmmPreloadedAccount;
  readonly registry: MimirNativeCpmmPreloadedAccount;
  readonly feedConfig: MimirNativeCpmmPreloadedAccount;
  readonly sourcingPlan: MimirNativeCpmmPreloadedAccount;
  readonly feedTwap: MimirNativeCpmmPreloadedAccount;
  readonly feedSnapshot: MimirNativeCpmmPreloadedAccount;
  readonly sourceConfig: MimirNativeCpmmPreloadedAccount;
  readonly sourceRing: MimirNativeCpmmPreloadedAccount;
  readonly sourceTemporalModule: MimirNativeCpmmPreloadedAccount;
  readonly sourceProgram: MimirNativeCpmmPreloadedAccount;
  readonly sourceProgramData: MimirNativeCpmmPreloadedAccount;
  readonly pool: MimirNativeCpmmPreloadedAccount;
  readonly baseMint: MimirNativeCpmmPreloadedAccount;
  readonly quoteMint: MimirNativeCpmmPreloadedAccount;
  readonly baseVault: MimirNativeCpmmPreloadedAccount;
  readonly quoteVault: MimirNativeCpmmPreloadedAccount;
}

export interface MimirDammOnlyBStoredReadV1 {
  readonly scope: "mimir-damm-onlyb-stored-read-v1";
  readonly authority: "advisory";
  readonly qualification: "action-preflight-required";
  readonly contextSlot: bigint;
  readonly clockSlot: bigint;
  readonly clockUnixTs: bigint;
  readonly binding: "matched" | "context-mismatch" | "unsupported";
  readonly sourceRing: PublicKey;
  readonly sourceTemporalModule: PublicKey;
  readonly lastModuleRefreshSlot: bigint | null;
  readonly temporalModuleCurrent: boolean;
  readonly executableGenerationSupported: boolean;
  readonly sourceConfigRevision: bigint;
  readonly sourceSetRevision: bigint;
  readonly selectedPlanHash: Uint8Array;
  readonly q: null | Readonly<{
    lowerX64: bigint;
    upperX64: bigint;
    startSlot: bigint;
    startUnixTs: bigint;
    endSlot: bigint;
    endUnixTs: bigint;
    revision: bigint;
    ageSeconds: bigint;
    ageSlots: bigint;
    freshness: "fresh" | "stale";
    contextHash: Uint8Array;
  }>;
  readonly status: "stored-fresh" | "stale" | "warming" | "refresh-required" | "uninitialized" | "too-wide" |
    "unsupported" | "context-mismatch" | "invalid-witness";
  readonly remainingWarmupSeconds: bigint | null;
  readonly spot: null | Readonly<{
    kind: "pool-spot";
    priceX64: bigint;
    observedSlot: bigint;
    observedUnixTs: bigint;
  }>;
  readonly publication: null | Readonly<{
    snapshotRevision: bigint;
    snapshotSlot: bigint;
    snapshotUnixTs: bigint;
    validUntilSlot: bigint;
    priceX64: bigint;
    freshness: "fresh" | "stale" | "requires-refresh";
  }>;
}

export interface MimirNativeCpmmPreloadedCohort {
  readonly feedSnapshot: MimirNativeCpmmPreloadedAccount;
  readonly feedConfig: MimirNativeCpmmPreloadedAccount;
  readonly registry: MimirNativeCpmmPreloadedAccount;
  readonly sourcingPlan: MimirNativeCpmmPreloadedAccount;
  readonly feedTwap: MimirNativeCpmmPreloadedAccount;
  readonly sourceConfig: MimirNativeCpmmPreloadedAccount;
  readonly sourceRing: MimirNativeCpmmPreloadedAccount;
  readonly nativePool: MimirNativeCpmmPreloadedAccount;
  readonly nativeObservationState: MimirNativeCpmmPreloadedAccount;
}

export interface BuildMimirNativeCpmmLiveRefreshPlanFromPreloadedArgs {
  readonly profile: MimirProgramProfile;
  readonly payer: PublicKey;
  readonly expectedCpmmProgramId: PublicKey;
  readonly contextSlot: bigint;
  readonly clock: { readonly slot: bigint; readonly unixTs: bigint };
  readonly maxObservationAgeSlots: number;
  readonly maxTwapAgeSlots: number;
  readonly cohort: MimirNativeCpmmPreloadedCohort;
}

interface BuildMimirNativeMonoPoolLiveRefreshPlanFromEvidenceArgs {
  readonly cohort: MimirBetaMonoPoolPreparationEvidence;
  readonly payer: PublicKey;
  readonly clock: { readonly slot: bigint; readonly unixTs: bigint };
  readonly maxObservationAgeSlots: number;
  readonly maxTwapAgeSlots: number;
  readonly profile: MimirProgramProfile;
}

export interface AuthenticatedMimirTwapLiveRefreshPlanV1 {
  readonly authorityVersion: typeof MIMIR_LIVE_REFRESH_AUTHORITY_VERSION;
  readonly profile: MimirProgramProfile;
  readonly feedId: Buffer;
  readonly builderVersions: Readonly<{
    registryVersion: number;
    sourcingPlanId: number;
    sourcingPlanVersion: number;
    twapVersion: number;
    sourceRingVersion: number;
  }>;
  readonly accounts: MimirResolvedFeedAccounts;
  readonly liveBeforeBuild: MimirLivePreRefreshState;
  readonly liveAfterSimulation?: MimirLiveHotState;
  readonly expected: MimirExpectedRevisionTuple;
  readonly instructions: readonly TransactionInstruction[];
  readonly instructionRoles: readonly string[];
  readonly proof: MimirTwapLiveRefreshPlan["proof"];
  readonly payer: PublicKey | null;
  readonly native: Readonly<MimirNativeMonoPoolRefreshDescriptor> | null;
}

export interface AuthenticatedMimirNativeAdapterSpotRefreshPlanV1
  extends Omit<MimirNativeAdapterSpotRefreshPlan, "bridge"> {
  readonly authorityVersion: typeof MIMIR_LIVE_REFRESH_AUTHORITY_VERSION;
  readonly builderVersions: Readonly<{
    registryVersion: number;
    sourcingPlanId: number;
    sourcingPlanVersion: number;
    twapVersion: number;
    sourceRingVersion: number;
  }>;
  readonly payer: PublicKey;
}

export interface AuthenticatedMimirDammOnlyBSpotSnapshotRefreshPlanV1
  extends Omit<MimirDammOnlyBSpotSnapshotRefreshPlan, "bridge"> {
  readonly authorityVersion: typeof MIMIR_LIVE_REFRESH_AUTHORITY_VERSION;
  readonly builderVersions: Readonly<{
    registryVersion: number;
    sourcingPlanId: number;
    sourcingPlanVersion: number;
    twapVersion: number;
    sourceRingVersion: number;
  }>;
  readonly bridge: MimirBridgeTuple;
  readonly payer: PublicKey;
}

export interface AuthenticatedMimirCpmmQuietSpotSnapshotRefreshPlanV2
  extends Omit<MimirCpmmQuietSpotSnapshotRefreshPlanV2, "bridge"> {
  readonly authorityVersion: typeof MIMIR_LIVE_REFRESH_AUTHORITY_VERSION;
  readonly builderVersions: Readonly<{
    registryVersion: number;
    sourcingPlanId: number;
    sourcingPlanVersion: number;
    twapVersion: number;
    sourceRingVersion: number;
  }>;
  readonly bridge: MimirBridgeTuple;
  readonly payer: PublicKey;
}

export type AuthenticatedMimirLiveRefreshPlanV1 =
  | AuthenticatedMimirTwapLiveRefreshPlanV1
  | AuthenticatedMimirNativeAdapterSpotRefreshPlanV1
  | AuthenticatedMimirDammOnlyBSpotSnapshotRefreshPlanV1
  | AuthenticatedMimirCpmmQuietSpotSnapshotRefreshPlanV2
  | AuthenticatedMimirMixedBoundedLiveRefreshPlanV1;

export type MimirSourceApprovalIdentityV1 = Readonly<{
  sourceIndex: number;
  adapterType: number;
  adapterVersion: number;
  inputs: readonly (readonly [role: string, address: PublicKey, owner: PublicKey, executable: boolean])[];
  temporalPolicies: readonly (readonly [proofFamily: "damm-temporal" | "cpmm-quiet" | "sampled", version: number, modulePda: PublicKey])[];
  generationPolicies: readonly (readonly [program: PublicKey, programData: PublicKey, pinnedDeploymentSlot: bigint,
    pinnedUpgradeAuthorityRule: "canonical-option", pinnedElfDigestOrNull: null,
    observedGeneration: readonly [deploymentSlot: bigint, upgradeAuthorityOrNull: PublicKey | null] | null])[];
}>;

export interface AuthenticatedMimirMixedBoundedLiveRefreshPlanV1 extends MimirMixedBoundedLiveRefreshPlanV1 {
  readonly authorityVersion: typeof MIMIR_LIVE_REFRESH_AUTHORITY_VERSION;
  readonly builderVersions: AuthenticatedMimirTwapLiveRefreshPlanV1["builderVersions"];
  readonly payer: PublicKey;
  readonly sourceApprovalIdentities: readonly MimirSourceApprovalIdentityV1[];
}

type PrivateMimirLiveRefreshAuthorityV1 = AuthenticatedMimirLiveRefreshPlanV1;
const liveRefreshPlanAuthorities = new WeakMap<object, PrivateMimirLiveRefreshAuthorityV1>();

export interface MimirLiveRefreshRetryEvent {
  attempt: number;
  nextAttempt: number;
  error: unknown;
}

export interface MimirLiveRefreshRetryPolicy {
  maxAttempts?: number;
  retryableCodes?: readonly number[];
  retryableMimirHotState?: boolean;
  retryableMatcherCustomCodes?: readonly number[];
  shouldRetry?: (error: unknown) => boolean | Promise<boolean>;
}

export function deriveMimirLiveExpectedRevisions(args: {
  twapRevision: bigint;
  snapshotRevision: bigint;
  behavior?: MimirLiveRefreshRevisionBehavior;
}): MimirExpectedRevisionTuple {
  const behavior = args.behavior ?? "advance";
  if (args.twapRevision <= 0n || args.snapshotRevision <= 0n) {
    throw new Error("MimirLiveRefreshRequiresInitializedRevisions");
  }
  if (behavior === "current") {
    if (args.twapRevision <= 1n || args.snapshotRevision <= 1n) {
      throw new Error("MimirLiveRefreshCurrentRevisionRequiresHistory");
    }
    return {
      expectedPrevTwapRevision: args.twapRevision - 1n,
      expectedNewTwapRevision: args.twapRevision,
      expectedPrevSnapshotRevision: args.snapshotRevision - 1n,
      expectedNewSnapshotRevision: args.snapshotRevision,
    };
  }
  return {
    expectedPrevTwapRevision: args.twapRevision,
    expectedNewTwapRevision: args.twapRevision + 1n,
    expectedPrevSnapshotRevision: args.snapshotRevision,
    expectedNewSnapshotRevision: args.snapshotRevision + 1n,
  };
}

export function deriveMimirOracleSnapshotPriceFromX64(args: {
  priceX64: bigint;
  priceExponent: number;
  expectedPriceExponent?: number;
}): bigint {
  const expectedPriceExponent = args.expectedPriceExponent ?? args.priceExponent;
  if (args.priceExponent !== expectedPriceExponent) {
    throw new Error("MimirPriceExponentMismatch");
  }
  if (args.priceX64 <= 0n) throw new Error("MimirPriceX64MustBePositive");
  if (!Number.isInteger(args.priceExponent) || Math.abs(args.priceExponent) > 18) {
    throw new RangeError("UnsupportedMimirPriceExponent");
  }
  let numerator = args.priceX64;
  let denominator = Q64;
  if (args.priceExponent < 0) {
    numerator *= 10n ** BigInt(-args.priceExponent);
  } else if (args.priceExponent > 0) {
    denominator *= 10n ** BigInt(args.priceExponent);
  }
  const mantissa = numerator / denominator;
  if (mantissa === 0n) throw new Error("MimirPriceX64ConvertsToZero");
  if (mantissa > (1n << 64n) - 1n) throw new Error("MimirPriceX64ExceedsU64");
  return mantissa;
}

export function isRetryableMimirLiveRefreshError(
  error: unknown,
  policy: MimirLiveRefreshRetryPolicy = {},
): boolean {
  if (policy.shouldRetry) {
    throw new Error("Use async shouldRetry through withMimirLiveRefreshRetry");
  }
  const retryableCodes = new Set(policy.retryableCodes ?? [58, 59]);
  if (policy.retryableMimirHotState === true) {
    retryableCodes.add(15);
    retryableCodes.add(50);
    retryableCodes.add(54);
    retryableCodes.add(56);
  }
  const parsed = parseMimirProgramError(error);
  if (parsed && retryableCodes.has(parsed.code)) return true;

  const message = error instanceof Error ? error.message : String(error ?? "");
  const matcherCodes = policy.retryableMatcherCustomCodes ?? [];
  for (const code of matcherCodes) {
    const hex = code.toString(16);
    if (
      new RegExp(`"Custom"\\s*:\\s*${code}\\b`).test(message) ||
      new RegExp(`custom program error: 0x${hex}\\b`, "i").test(message)
    ) {
      return true;
    }
  }
  return false;
}

export async function withMimirLiveRefreshRetry<TPlan, TResult>(args: {
  build: (attempt: number) => Promise<TPlan>;
  send: (plan: TPlan, attempt: number) => Promise<TResult>;
  policy?: MimirLiveRefreshRetryPolicy;
  onRetry?: (event: MimirLiveRefreshRetryEvent) => void | Promise<void>;
}): Promise<TResult> {
  const policy = args.policy ?? {};
  const maxAttempts = Math.max(1, policy.maxAttempts ?? 2);
  let lastError: unknown = null;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const plan = await args.build(attempt);
    try {
      return await args.send(plan, attempt);
    } catch (error) {
      lastError = error;
      const hasNext = attempt + 1 < maxAttempts;
      const retryable = policy.shouldRetry
        ? await policy.shouldRetry(error)
        : isRetryableMimirLiveRefreshError(error, policy);
      if (!hasNext || !retryable) throw error;
      await args.onRetry?.({ attempt, nextAttempt: attempt + 1, error });
    }
  }
  throw lastError ?? new Error("MimirLiveRefreshRetryExhausted");
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

function verifyRefreshSourceRingHeader(
  ring: SourceObservationRingHeader | SourceObservationRingV1Header,
  expectedFeedId: Uint8Array,
  expectedSourceIndex: number,
  expectedRingVersion: number,
  expectedPlanHash: Uint8Array,
  clockSlot: bigint,
  maxObservationAgeSlots: number,
): void {
  if ("completedEndSlot" in ring && ring.adapterType === SOURCE_TEMPORAL_MODULE_V1.adapterType &&
      ring.windowFlags === 1) {
    if (!bytesEqual(ring.feedId, expectedFeedId) || ring.sourceIndex !== expectedSourceIndex ||
        ring.ringVersion !== expectedRingVersion) throw new Error("InvalidSourceRing");
    if (ring.status !== 0) throw new Error("SourceRingNotActive");
    if (!bytesEqual(ring.selectedPlanHash, expectedPlanHash)) throw new Error("InvalidPlan");
    if (ring.newestSlot > clockSlot || ring.completedEndSlot > clockSlot) {
      throw new Error("StaleSourceActivity");
    }
    if (clockSlot - ring.completedEndSlot > BigInt(maxObservationAgeSlots)) {
      throw new Error("StaleSourceActivity");
    }
    return;
  }
  verifySourceObservationRingHeader(ring, expectedFeedId, expectedSourceIndex, expectedRingVersion,
    expectedPlanHash, clockSlot, maxObservationAgeSlots);
}

function sourceIndicesFromMask(mask: bigint): number[] {
  const out: number[] = [];
  for (let index = 0; index < 64; index += 1) {
    if ((mask & (1n << BigInt(index))) !== 0n) out.push(index);
  }
  if (out.length === 0 || out.length > 16) {
    throw new Error("InvalidMimirSourceMask");
  }
  return out;
}

function requireAccount(
  label: string,
  pubkey: PublicKey,
  account: AccountInfo<Buffer> | null,
  owner: PublicKey,
  expectedLength: number | readonly number[],
): AccountInfo<Buffer> {
  if (!account) throw new Error(`${label} account missing: ${pubkey.toBase58()}`);
  if (!account.owner.equals(owner)) throw new Error(`${label} owner mismatch`);
  if (account.executable) throw new Error(`${label} account executable`);
  const expectedLengths = typeof expectedLength === "number" ? [expectedLength] : expectedLength;
  if (!expectedLengths.includes(account.data.length)) throw new Error(`${label} account length mismatch`);
  return {
    data: Buffer.from(account.data),
    executable: false,
    lamports: account.lamports,
    owner: new PublicKey(account.owner.toBytes()),
    rentEpoch: account.rentEpoch,
  };
}

function cloneInstruction(instruction: TransactionInstruction): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(instruction.programId.toBytes()),
    keys: instruction.keys.map((meta) => Object.freeze({
      pubkey: new PublicKey(meta.pubkey.toBytes()),
      isSigner: meta.isSigner,
      isWritable: meta.isWritable,
    })),
    data: Buffer.from(instruction.data),
  });
}

function cloneAuthorityGraph<T>(value: T): T {
  if (Buffer.isBuffer(value)) return Buffer.from(value) as T;
  if (value instanceof Uint8Array) return new Uint8Array(value) as T;
  if (value instanceof PublicKey) return new PublicKey(value.toBytes()) as T;
  if (value instanceof TransactionInstruction) return cloneInstruction(value) as T;
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return Object.freeze(value.map((item) => cloneAuthorityGraph(item))) as T;
  }
  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(value)) {
    out[key] = cloneAuthorityGraph(field);
  }
  return Object.freeze(out) as T;
}

export function captureAuthenticatedMimirLiveRefreshPlan(
  plan: MimirNativeAdapterSpotRefreshPlan,
): AuthenticatedMimirNativeAdapterSpotRefreshPlanV1;
export function captureAuthenticatedMimirLiveRefreshPlan(
  plan: MimirDammOnlyBSpotSnapshotRefreshPlan,
): AuthenticatedMimirDammOnlyBSpotSnapshotRefreshPlanV1;
export function captureAuthenticatedMimirLiveRefreshPlan(
  plan: MimirCpmmQuietSpotSnapshotRefreshPlanV2,
): AuthenticatedMimirCpmmQuietSpotSnapshotRefreshPlanV2;
export function captureAuthenticatedMimirLiveRefreshPlan(
  plan: MimirTwapLiveRefreshPlan,
): AuthenticatedMimirTwapLiveRefreshPlanV1;
export function captureAuthenticatedMimirLiveRefreshPlan(
  plan: MimirMixedBoundedLiveRefreshPlanV1,
): AuthenticatedMimirMixedBoundedLiveRefreshPlanV1;
export function captureAuthenticatedMimirLiveRefreshPlan(
  plan: MimirLiveRefreshPlan,
): AuthenticatedMimirLiveRefreshPlanV1;
export function captureAuthenticatedMimirLiveRefreshPlan(
  plan: MimirLiveRefreshPlan,
): AuthenticatedMimirLiveRefreshPlanV1 {
  const authority =
    plan !== null && typeof plan === "object"
      ? liveRefreshPlanAuthorities.get(plan)
      : undefined;
  if (!authority) throw new Error("UnauthenticatedMimirLiveRefreshPlan");
  return cloneAuthorityGraph(authority);
}

function requireExactAccount(
  label: string,
  pubkey: PublicKey,
  account: AccountInfo<Buffer> | null,
  owner: PublicKey,
  lengths: readonly number[],
): AccountInfo<Buffer> {
  const exact = requireAccount(label, pubkey, account, owner, lengths);
  if (exact.executable || !lengths.includes(exact.data.length)) {
    throw new Error(`${label} is not a canonical program account`);
  }
  return exact;
}

async function loadClock(
  connection: MimirLiveRefreshPlanArgs["connection"],
  clock?: { slot: bigint; unixTs: bigint },
): Promise<{ slot: bigint; unixTs: bigint }> {
  if (clock) return clock;
  const slot = await connection.getSlot("processed");
  let blockTime: number | null = null;
  try {
    blockTime = await connection.getBlockTime(slot);
  } catch {
    blockTime = null;
  }
  return {
    slot: BigInt(slot),
    unixTs: BigInt(blockTime ?? Math.floor(Date.now() / 1_000)),
  };
}

function resolvedProfile(args: MimirLiveRefreshPlanArgs): MimirProgramProfile {
  if (args.profile) return args.profile;
  if (args.programId) return resolveMimirProgramProfile({ programId: args.programId });
  return { ...resolveMimirProgramProfile(), programId: freshPublicKey("MIMIR", PublicKey) };
}

function bridgeFromExpected(args: {
  behavior: MimirLiveRefreshRevisionBehavior;
  expected: MimirExpectedRevisionTuple;
  snapshot: FeedSnapshotHeader;
  clock: { slot: bigint; unixTs: bigint };
  policy: MimirLiveRefreshPolicy;
  acceptedPrice: bigint;
}): MimirBridgeTuple {
  const acceptedTwap = args.expected.expectedNewTwapRevision;
  const acceptedSnapshot = args.expected.expectedNewSnapshotRevision;
  const acceptedSlot =
    args.behavior === "current" ? args.snapshot.snapshotSlot : args.clock.slot;
  const acceptedPublishTime =
    args.behavior === "current" ? args.snapshot.snapshotUnixTs : args.clock.unixTs;
  return {
    acceptedMimirTwapRevision: acceptedTwap,
    acceptedMimirSnapshotRevision: acceptedSnapshot,
    acceptedOracleSlot: acceptedSlot,
    acceptedOraclePrice: args.acceptedPrice,
    acceptedOraclePublishTime: acceptedPublishTime,
  };
}

async function buildMimirInitialSourceSetRefreshPlan(
  args: MimirLiveRefreshPlanArgs & { readonly initialSourceIndices: readonly number[] },
): Promise<MimirInitialSourceSetRefreshPlan> {
  const indices = args.initialSourceIndices;
  if (
    indices.length < 1 ||
    indices.length > MAX_TWAP_AGGREGATION_SOURCES ||
    indices.some((value, index) =>
      !Number.isInteger(value) || value < 0 || value > MAX_SOURCE_INDEX || value !== index
    )
  ) {
    throw new Error("InvalidMimirInitialSourceIndices");
  }
  if (
    args.mode !== "rings-and-snapshot" ||
    (args.revisionBehavior !== undefined && args.revisionBehavior !== "advance")
  ) {
    throw new Error("InvalidMimirInitialRefreshMode");
  }

  const profile = resolvedProfile(args);
  const programId = profile.programId;
  const feedId = Buffer.from(args.feedId);
  const [feedSnapshotPda] = findFeedSnapshotPda(feedId, programId);
  const [feedConfigPda] = findFeedConfigPda(feedId, programId);
  const [oracleRegistryPda] = findOracleRegistryPda(args.registryVersion, programId);
  const [sourcingPlanPda, sourcingPlanBump] = findSourcingPlanPda(
    feedId,
    args.sourcingPlanId,
    args.sourcingPlanVersion,
    programId,
  );
  const [feedTwapPda, feedTwapBump] = findFeedTwapPda(feedId, args.twapVersion, programId);
  const sourceAccounts = indices.map((sourceIndex) => ({
    sourceIndex,
    sourceConfigPda: findSourceConfigPda(feedId, sourceIndex, programId)[0],
    sourceRingPda: findSourceRingPda(
      feedId,
      sourceIndex,
      args.sourceRingVersion ?? PLAN_CANONICAL_RING_VERSION_MERKLE_V1,
      programId,
    )[0],
  }));
  const commitment = args.commitment ?? "confirmed";
  const corePubkeys = [
    feedSnapshotPda,
    feedConfigPda,
    oracleRegistryPda,
    sourcingPlanPda,
    feedTwapPda,
  ];
  const [coreInfos, clock] = await Promise.all([
    args.connection.getMultipleAccountsInfo(corePubkeys, commitment),
    loadClock(args.connection, args.clock),
  ]);
  const [snapshotInfo, configInfo, registryInfo, planInfo, twapInfo] = coreInfos;
  const snapshotAccount = requireExactAccount("FeedSnapshot", feedSnapshotPda, snapshotInfo, programId, [FEED_SNAPSHOT_MIN_HEADER_LEN]);
  const configAccount = requireExactAccount("FeedConfig", feedConfigPda, configInfo, programId, [FEED_CONFIG_V1_HEADER_LEN]);
  const registryAccount = requireExactAccount("OracleRegistry", oracleRegistryPda, registryInfo, programId, [ORACLE_REGISTRY_HEADER_LEN]);
  const planAccount = requireExactAccount("SourcingPlan", sourcingPlanPda, planInfo, programId, [SOURCING_PLAN_HEADER_LEN]);
  const twapAccount = requireExactAccount("FeedTwap", feedTwapPda, twapInfo, programId, [FEED_TWAP_HEADER_LEN]);

  const feedConfig = decodeLifecycleFeedConfigHeader(configAccount.data);
  const registry = decodeOracleRegistryHeader(registryAccount.data);
  const sourcingPlan = decodeLifecycleSourcingPlanHeader(planAccount.data);
  if (
    sourcingPlan.bump !== sourcingPlanBump ||
    !bytesEqual(sourcingPlan.feedId, feedId) ||
    sourcingPlan.planId !== args.sourcingPlanId ||
    sourcingPlan.planVersion !== args.sourcingPlanVersion ||
    !new PublicKey(sourcingPlan.twapState).equals(feedTwapPda) ||
    !bytesEqual(feedConfig.feedId, feedId) ||
    feedConfig.lifecycleState !== FeedLifecycleState.Active ||
    feedConfig.feedConfigRevision !== 1n ||
    !new PublicKey(feedConfig.defaultSourcingPlan).equals(sourcingPlanPda) ||
    registry.registryEpoch < feedConfig.registryEpoch ||
    registry.status !== RegistryStatus.Active ||
    feedConfig.priceExponent !== sourcingPlan.priceExponent ||
    sourcingPlan.priceExponent !== args.policy.priceExponent ||
    !bytesEqual(feedConfig.baseMint, sourcingPlan.baseMint) ||
    !bytesEqual(feedConfig.quoteMint, sourcingPlan.quoteMint) ||
    !bytesEqual(feedConfig.sourceSetHash, sourcingPlan.sourceSetHash) ||
    !bytesEqual(feedConfig.anchorPolicyHash, sourcingPlan.anchorPolicyHash) ||
    feedConfig.minSourceCount !== indices.length ||
    sourcingPlan.minSources !== indices.length ||
    args.policy.minSourceCount !== indices.length ||
    (args.sourceRingVersion !== undefined && args.sourceRingVersion !== sourcingPlan.ringVersion) ||
    (sourcingPlan.adapterMask & registry.supportedAdapterMask) !== sourcingPlan.adapterMask
  ) {
    throw new Error("MimirInitialRefreshAuthorityMismatch");
  }
  verifyRegistryAdapterVersionPolicy(registry);
  const twap = decodeLifecycleFeedTwapSentinel(twapAccount.data, {
    feedId,
    twapVersion: args.twapVersion,
    selectedPlanHash: sourcingPlan.planHash,
    bump: feedTwapBump,
  });
  const snapshot = decodeLifecycleFeedSnapshotSentinel(snapshotAccount.data, {
    feedId,
    feedConfig: feedConfigPda.toBuffer(),
    registryEpoch: feedConfig.registryEpoch,
    riskTier: sourcingPlan.riskTier,
    planProfile: sourcingPlan.profile,
    priceExponent: sourcingPlan.priceExponent,
    sourcingPlanId: sourcingPlan.planId,
    sourcingPlanVersion: sourcingPlan.planVersion,
    sourcingPlanHash: sourcingPlan.planHash,
    anchorPolicyHash: sourcingPlan.anchorPolicyHash,
    nativeExceptionHash: feedConfig.nativeExceptionHash,
  });

  const sourceInfos = await args.connection.getMultipleAccountsInfo(
    sourceAccounts.flatMap((source) => [source.sourceConfigPda, source.sourceRingPda]),
    commitment,
  );
  const sourceConfigs: SourceConfigHeader[] = [];
  const sourceRings: (SourceObservationRingHeader | SourceObservationRingV1Header)[] = [];
  for (let index = 0; index < sourceAccounts.length; index += 1) {
    const source = sourceAccounts[index]!;
    const [expectedConfigPda, configBump] = findSourceConfigPda(feedId, source.sourceIndex, programId);
    const [expectedRingPda, ringBump] = findSourceRingPda(feedId, source.sourceIndex, sourcingPlan.ringVersion, programId);
    if (!source.sourceConfigPda.equals(expectedConfigPda) || !source.sourceRingPda.equals(expectedRingPda)) {
      throw new Error("MimirInitialRefreshSourcePdaMismatch");
    }
    const configInfo = requireExactAccount(`SourceConfig[${index}]`, source.sourceConfigPda, sourceInfos[index * 2] ?? null, programId, [SOURCE_CONFIG_HEADER_LEN]);
    const ringInfo = requireExactAccount(`SourceRing[${index}]`, source.sourceRingPda, sourceInfos[index * 2 + 1] ?? null, programId, [544]);
    const sourceConfig = decodeSourceConfigHeader(configInfo.data);
    const sourceRing = ringInfo.data.length === 544
      ? decodeMimirBrowserSourceRingV1(ringInfo.data)
      : decodeSourceObservationRingHeader(ringInfo.data);
    verifySourceConfigHeader(sourceConfig, feedId, source.sourceIndex);
    verifyRefreshSourceRingHeader(sourceRing, feedId, source.sourceIndex, sourcingPlan.ringVersion, sourcingPlan.planHash, clock.slot, args.policy.maxObservationAgeSlots);
    if (
      sourceConfig.bump !== configBump ||
      sourceRing.bump !== ringBump ||
      sourceConfig.sourceConfigRevision !== 1n ||
      sourceConfig.sourceSetRevision !== 1n ||
      sourceRing.sourceConfigRevision !== sourceConfig.sourceConfigRevision ||
      sourceRing.sourceSetRevision !== sourceConfig.sourceSetRevision ||
      !new PublicKey(sourceRing.sourceConfig).equals(source.sourceConfigPda) ||
      sourceRing.adapterType !== sourceConfig.adapterType ||
      !bytesEqual(sourceRing.poolOrMarket, sourceConfig.poolOrMarket) ||
      sourceRing.sourceWeightBps !== sourceConfig.maxSourceWeightBps ||
      sourceRing.routeCorrelationGroup !== sourceConfig.routeCorrelationGroup ||
      !bytesEqual(sourceConfig.baseMint, sourcingPlan.baseMint) ||
      !bytesEqual(sourceConfig.quoteMint, sourcingPlan.quoteMint) ||
      (sourcingPlan.adapterMask & (1n << BigInt(sourceConfig.adapterType))) === 0n ||
      (registry.supportedAdapterMask & (1n << BigInt(sourceConfig.adapterType))) === 0n ||
      !registrySupportsAdapterVersion(registry, sourceConfig.adapterType, sourceConfig.adapterVersion)
    ) {
      throw new Error("MimirInitialRefreshSourceMismatch");
    }
    sourceConfigs.push(sourceConfig);
    sourceRings.push(sourceRing);
  }
  const sourceSetRoot = computeLifecycleSourceSetRoot(feedId, sourceConfigs);
  if (!bytesEqual(sourceSetRoot, sourcingPlan.sourceSetHash) || !bytesEqual(sourceSetRoot, feedConfig.sourceSetHash)) {
    throw new Error("MimirInitialRefreshSourceSetMismatch");
  }

  const expected = {
    expectedPrevTwapRevision: 0n,
    expectedNewTwapRevision: 1n,
    expectedPrevSnapshotRevision: 0n,
    expectedNewSnapshotRevision: 1n,
  } as const;
  const instruction = createRefreshFeedTwapFromRingsAndSnapshotInstruction({
    snapshot: feedSnapshotPda,
    feedConfig: feedConfigPda,
    registry: oracleRegistryPda,
    sourcingPlan: sourcingPlanPda,
    feedTwap: feedTwapPda,
    sourceConfigs: sourceAccounts.map((source) => source.sourceConfigPda),
    sourceRings: sourceAccounts.map((source) => source.sourceRingPda),
    refresh: {
      twapPolicy: {
        expectedFeedId: feedId,
        twapVersion: args.twapVersion,
        maxObservationAgeSlots: args.policy.maxObservationAgeSlots,
        minSourceCount: args.policy.minSourceCount,
        expectedPrevRevision: 0n,
        expectedNewRevision: 1n,
      },
      maxTwapAgeSlots: args.policy.maxSnapshotAgeSlots,
      expectedPrevSnapshotRevision: 0n,
      expectedNewSnapshotRevision: 1n,
      sourceCount: sourceAccounts.length,
    },
    programId,
  });
  const sourceActivitySlot = sourceRings.reduce(
    (minimum, ring) => {
      const slot = "completedEndSlot" in ring ? ring.completedEndSlot : ring.lastActivitySlot;
      return slot < minimum ? slot : minimum;
    },
    "completedEndSlot" in sourceRings[0]! ? sourceRings[0]!.completedEndSlot : sourceRings[0]!.lastActivitySlot,
  );
  return {
    initialization: "initial-source-set",
    profile,
    feedId,
    accounts: { feedSnapshotPda, feedConfigPda, oracleRegistryPda, sourcingPlanPda, feedTwapPda, sourceAccounts },
    liveBeforeBuild: { snapshot, feedConfig, registry, sourcingPlan, twap, sourceConfigs, sourceRings, fetchedSlot: null, clockSlot: clock.slot, clockUnixTs: clock.unixTs },
    expected,
    instructions: [instruction],
    instructionRoles: ["rings-and-snapshot"],
    bridge: null,
    proof: {
      mode: "rings-and-snapshot",
      revisionBehavior: "advance",
      mimirRefreshInstructionOffset: 0,
      proofDescriptor: "initial-source-set+rings-and-snapshot",
      validUntilSlot: clock.slot + BigInt(Math.max(1, args.policy.maxSnapshotAgeSlots)),
      sourceActivitySlot,
    },
  };
}

async function buildMimirNativeAdapterSpotRefreshPlan(
  args: MimirLiveRefreshPlanArgs,
): Promise<MimirNativeAdapterSpotRefreshPlan> {
  const native = args.nativeAdapterRefresh;
  const sourceIndex = native?.sourceIndex ?? 0;
  if (!native || !args.payer) throw new Error("MimirLiveNativeAdapterRequiresPayerAndClosure");
  if (args.revisionBehavior !== undefined && args.revisionBehavior !== "advance") {
    throw new Error("MimirLiveNativeAdapterSpotRequiresAdvanceRevision");
  }
  if (!Number.isInteger(sourceIndex) || sourceIndex < 0 || sourceIndex > MAX_SOURCE_INDEX) {
    throw new Error("InvalidNativeSourceIndex");
  }
  if (
    args.initialSourceIndices !== undefined &&
    (args.initialSourceIndices.length !== 1 || args.initialSourceIndices[0] !== sourceIndex)
  ) {
    throw new Error("InvalidMimirInitialSourceIndices");
  }
  if (
    (args.sourceRingVersion ?? PLAN_CANONICAL_RING_VERSION_MERKLE_V1) !==
    PLAN_CANONICAL_RING_VERSION_MERKLE_V1
  ) {
    throw new Error("MimirLiveNativeAdapterSpotRequiresCanonicalRingV1");
  }

  const profile = resolvedProfile(args);
  const programId = profile.programId;
  const feedId = Buffer.from(args.feedId);
  const [feedSnapshotPda] = findFeedSnapshotPda(feedId, programId);
  const [feedConfigPda] = findFeedConfigPda(feedId, programId);
  const [oracleRegistryPda] = findOracleRegistryPda(args.registryVersion, programId);
  const [sourcingPlanPda, sourcingPlanBump] = findSourcingPlanPda(
    feedId, args.sourcingPlanId, args.sourcingPlanVersion, programId,
  );
  const [feedTwapPda, feedTwapBump] = findFeedTwapPda(feedId, args.twapVersion, programId);
  const [sourceConfigPda, sourceConfigBump] = findSourceConfigPda(feedId, sourceIndex, programId);
  const [sourceRingPda, sourceRingBump] = findSourceRingPda(
    feedId, sourceIndex, PLAN_CANONICAL_RING_VERSION_MERKLE_V1, programId,
  );
  const pubkeys = [
    feedSnapshotPda, feedConfigPda, oracleRegistryPda, sourcingPlanPda,
    feedTwapPda, sourceConfigPda, sourceRingPda,
  ];
  const [infos, clock] = await Promise.all([
    args.connection.getMultipleAccountsInfo(pubkeys, args.commitment ?? "confirmed"),
    loadClock(args.connection, args.clock),
  ]);
  const snapshotAccount = requireExactAccount("FeedSnapshot", feedSnapshotPda, infos[0] ?? null, programId, [FEED_SNAPSHOT_MIN_HEADER_LEN]);
  const configAccount = requireExactAccount("FeedConfig", feedConfigPda, infos[1] ?? null, programId, [FEED_CONFIG_V1_HEADER_LEN]);
  const registryAccount = requireExactAccount("OracleRegistry", oracleRegistryPda, infos[2] ?? null, programId, [ORACLE_REGISTRY_HEADER_LEN]);
  const planAccount = requireExactAccount("SourcingPlan", sourcingPlanPda, infos[3] ?? null, programId, [SOURCING_PLAN_HEADER_LEN]);
  const twapAccount = requireExactAccount("FeedTwap", feedTwapPda, infos[4] ?? null, programId, [FEED_TWAP_HEADER_LEN]);
  const sourceConfigAccount = requireExactAccount("SourceConfig", sourceConfigPda, infos[5] ?? null, programId, [SOURCE_CONFIG_HEADER_LEN]);
  const sourceRingAccount = requireExactAccount("SourceRing", sourceRingPda, infos[6] ?? null, programId, [544]);

  const feedConfig = decodeLifecycleFeedConfigHeader(configAccount.data);
  const registry = decodeOracleRegistryHeader(registryAccount.data);
  const sourcingPlan = decodeLifecycleSourcingPlanHeader(planAccount.data);
  const sourceConfig = decodeSourceConfigHeader(sourceConfigAccount.data);
  verifySourceConfigHeader(sourceConfig, feedId, sourceIndex);
  verifyRegistryAdapterVersionPolicy(registry);
  if (
    args.registryVersion !== 0 ||
    sourcingPlan.bump !== sourcingPlanBump ||
    !bytesEqual(feedConfig.feedId, feedId) ||
    !bytesEqual(sourcingPlan.feedId, feedId) ||
    sourcingPlan.planId !== args.sourcingPlanId ||
    sourcingPlan.planVersion !== args.sourcingPlanVersion ||
    !new PublicKey(sourcingPlan.twapState).equals(feedTwapPda) ||
    feedConfig.lifecycleState !== FeedLifecycleState.Active ||
    registry.status !== RegistryStatus.Active ||
    sourcingPlan.status !== 0 ||
    registry.registryEpoch < feedConfig.registryEpoch ||
    (!new PublicKey(feedConfig.defaultSourcingPlan).equals(sourcingPlanPda) &&
      !new PublicKey(feedConfig.fallbackSourcingPlan).equals(sourcingPlanPda)) ||
    feedConfig.priceExponent !== args.policy.priceExponent ||
    sourcingPlan.priceExponent !== args.policy.priceExponent ||
    !bytesEqual(feedConfig.baseMint, sourcingPlan.baseMint) ||
    !bytesEqual(feedConfig.quoteMint, sourcingPlan.quoteMint) ||
    !bytesEqual(feedConfig.sourceSetHash, sourcingPlan.sourceSetHash) ||
    !bytesEqual(feedConfig.anchorPolicyHash, sourcingPlan.anchorPolicyHash) ||
    feedConfig.minSourceCount !== 1 || feedConfig.minVenueCount !== 1 ||
    feedConfig.minCorrelationGroupCount !== 1 ||
    sourcingPlan.minSources !== 1 || sourcingPlan.minVenues !== 1 ||
    sourcingPlan.minCorrelationGroups !== 1 ||
    args.policy.minSourceCount !== 1 || (args.policy.minVenueCount ?? 1) !== 1 ||
    (args.policy.minCorrelationGroupCount ?? 1) !== 1 ||
    sourcingPlan.ringVersion !== PLAN_CANONICAL_RING_VERSION_MERKLE_V1 ||
    (sourcingPlan.adapterMask & (1n << BigInt(sourceConfig.adapterType))) === 0n ||
    (registry.supportedAdapterMask & (1n << BigInt(sourceConfig.adapterType))) === 0n ||
    !registrySupportsAdapterVersion(registry, sourceConfig.adapterType, sourceConfig.adapterVersion) ||
    sourceConfig.bump !== sourceConfigBump ||
    !bytesEqual(sourceConfig.baseMint, sourcingPlan.baseMint) ||
    !bytesEqual(sourceConfig.quoteMint, sourcingPlan.quoteMint) ||
    sourceConfig.sourceSetRevision === 0n ||
    (sourceConfig.adapterType !== SourceAdapterType.RaydiumAmmV4 &&
      sourceConfig.adapterType !== SourceAdapterType.PumpSwap)
  ) {
    throw new Error("MimirLiveNativeAdapterSpotAuthorityMismatch");
  }
  if (sourceIndex === 0 && !bytesEqual(computeLifecycleSourceSetRoot(feedId, [sourceConfig]), sourcingPlan.sourceSetHash)) {
    throw new Error("MimirLiveNativeAdapterSpotSourceSetMismatch");
  }
  const strictAge = Math.min(
    args.policy.maxObservationAgeSlots,
    feedConfig.maxSourceActivityAgeSlots,
    sourcingPlan.maxSourceActivityAgeSlots,
  );
  if (!Number.isInteger(strictAge) || strictAge < 1 || strictAge > 0xffff) {
    throw new Error("MimirLiveNativeAdapterSpotInvalidFreshnessBound");
  }

  const snapshotRevision = snapshotAccount.data.readBigUInt64LE(OFFSETS.snapshotRevision);
  const twapRevision = twapAccount.data.readBigUInt64LE(TWAP_OFFSETS.revision);
  const snapshotHeader = snapshotRevision === 0n ? null : decodeFeedSnapshotHeader(snapshotAccount.data);
  const twapHeader = twapRevision === 0n ? null : decodeFeedTwapStateHeader(twapAccount.data);
  const initialization = snapshotRevision === 0n
    ? "initial-snapshot" as const
    : "existing-atomic-lite" as const;
  const snapshot = initialization === "initial-snapshot"
    ? decodeLifecycleFeedSnapshotSentinel(snapshotAccount.data, {
        feedId, feedConfig: feedConfigPda.toBuffer(), registryEpoch: feedConfig.registryEpoch,
        riskTier: sourcingPlan.riskTier, planProfile: sourcingPlan.profile,
        priceExponent: sourcingPlan.priceExponent, sourcingPlanId: sourcingPlan.planId,
        sourcingPlanVersion: sourcingPlan.planVersion, sourcingPlanHash: sourcingPlan.planHash,
        anchorPolicyHash: sourcingPlan.anchorPolicyHash,
        nativeExceptionHash: feedConfig.nativeExceptionHash,
      })
    : snapshotHeader!;
  const twap = twapRevision === 0n
    ? decodeLifecycleFeedTwapSentinel(twapAccount.data, {
        feedId, twapVersion: args.twapVersion,
        selectedPlanHash: sourcingPlan.planHash, bump: feedTwapBump,
      })
    : twapHeader!;
  if (args.initialSourceIndices !== undefined && initialization !== "initial-snapshot") {
    throw new Error("MimirLiveNativeAdapterSpotInitialIndicesRequireSentinel");
  }
  if (args.initialSourceIndices === undefined && initialization === "initial-snapshot") {
    throw new Error("MimirLiveNativeAdapterSpotSentinelRequiresInitialSourceIndices");
  }
  const conditioned = (native.conditions ?? 0) !== 0;
  if (initialization === "existing-atomic-lite" && snapshotHeader!.status === 1) {
    const current = snapshotHeader!;
    if (current.snapshotSource !== SnapshotSource.MixedBounded || current.feedConfigRevision !== feedConfig.feedConfigRevision ||
        current.registryEpoch > registry.registryEpoch || !bytesEqual(current.feedId, feedId) ||
        !new PublicKey(current.feedConfig).equals(feedConfigPda) || current.sourcingPlanId !== sourcingPlan.planId ||
        current.sourcingPlanVersion !== sourcingPlan.planVersion || !bytesEqual(current.sourcingPlanHash, sourcingPlan.planHash) ||
        current.liveness!.sourceCount !== 1 || current.liveness!.publicationSlot > clock.slot) {
      throw new Error("MimirLiveNativeAdapterSpotSnapshotMismatch");
    }
  } else if (initialization === "existing-atomic-lite") {
    const current = snapshotHeader!;
    if (current.snapshotSource !== SnapshotSource.AtomicLite) {
      throw new Error("MimirLiveNativeAdapterSpotWouldReplaceNonAtomicLiteSnapshot");
    }
    if (
      current.status !== 0 || current.quoteStatus !== 0 ||
      current.snapshotSlot > clock.slot || current.spotSlot > clock.slot ||
      current.oldestSourceObservedSlot > clock.slot ||
      current.spotSlot === 0n || current.spotSlot !== current.oldestSourceObservedSlot ||
      current.oldestSourceActivitySlot !== 0n || current.twapShortEndSlot !== 0n ||
      current.twapMediumEndSlot !== 0n || current.twapLongEndSlot !== 0n ||
      current.feedConfigRevision !== feedConfig.feedConfigRevision ||
      current.registryEpoch > registry.registryEpoch ||
      !bytesEqual(current.feedId, feedId) ||
      !new PublicKey(current.feedConfig).equals(feedConfigPda) ||
      current.sourcingPlanId !== sourcingPlan.planId ||
      current.sourcingPlanVersion !== sourcingPlan.planVersion ||
      !bytesEqual(current.sourcingPlanHash, sourcingPlan.planHash) ||
      current.sourceMask !== (1n << BigInt(sourceIndex)) || current.sourceCount !== 1 ||
      current.venueCount !== 1 || current.correlationGroupCount !== 1
    ) throw new Error("MimirLiveNativeAdapterSpotSnapshotMismatch");
  }
  if (twapHeader && (
    twapHeader.status !== 0 || !bytesEqual(twapHeader.feedId, feedId) ||
    twapHeader.twapVersion !== args.twapVersion ||
    !bytesEqual(twapHeader.selectedPlanHash, sourcingPlan.planHash) ||
    !bytesEqual(twapHeader.correlationMaskHash, sourcingPlan.sourceSetHash) ||
    twapHeader.sourceSetRevision !== sourceConfig.sourceSetRevision
  )) throw new Error("MimirLiveNativeAdapterSpotTwapMismatch");

  const decodedRing = decodeMimirBrowserSourceRingV1(sourceRingAccount.data);
  const sourceRing = initialization === "initial-snapshot"
    ? decodeMimirBrowserSourceRingV1Sentinel(sourceRingAccount.data, {
        feedId, sourceIndex, adapterType: sourceConfig.adapterType,
        sourceConfigRevision: sourceConfig.sourceConfigRevision,
        sourceSetRevision: sourceConfig.sourceSetRevision,
        sourceConfig: sourceConfigPda.toBuffer(), poolOrMarket: sourceConfig.poolOrMarket,
        selectedPlanHash: sourcingPlan.planHash, bump: sourceRingBump,
        sourceWeightBps: sourceConfig.maxSourceWeightBps,
        routeCorrelationGroup: sourceConfig.routeCorrelationGroup,
      })
    : decodedRing;
  if (
    sourceRing.bump !== sourceRingBump || sourceRing.ringVersion !== 1 ||
    sourceRing.sourceIndex !== sourceIndex || sourceRing.adapterType !== sourceConfig.adapterType ||
    sourceRing.observationKind !== 0 ||
    !bytesEqual(sourceRing.feedId, feedId) ||
    !new PublicKey(sourceRing.sourceConfig).equals(sourceConfigPda) ||
    !bytesEqual(sourceRing.poolOrMarket, sourceConfig.poolOrMarket) ||
    !bytesEqual(sourceRing.selectedPlanHash, sourcingPlan.planHash) ||
    sourceRing.sourceConfigRevision !== sourceConfig.sourceConfigRevision ||
    sourceRing.sourceSetRevision !== sourceConfig.sourceSetRevision ||
    sourceRing.newestSlot > clock.slot ||
    (initialization === "existing-atomic-lite" &&
      (sourceRing.status !== 0 || sourceRing.sampleCount !== 1 ||
        sourceRing.lastActivitySlot !== 0n))
  ) throw new Error("MimirLiveNativeAdapterSpotRingMismatch");

  const expectedPrevSnapshotRevision = snapshot.snapshotRevision;
  if (expectedPrevSnapshotRevision >= (1n << 64n) - 1n) {
    throw new Error("MimirLiveNativeAdapterSpotSnapshotRevisionOverflow");
  }
  const expected = {
    expectedCurrentTwapRevision: twap.revision,
    expectedPrevSnapshotRevision,
    expectedNewSnapshotRevision: expectedPrevSnapshotRevision + 1n,
  } as const;
  const first = createRefreshSourceRingV1Instruction({
    payer: args.payer, sourceRing: sourceRingPda, sourceConfig: sourceConfigPda,
    feedConfig: feedConfigPda, sourcingPlan: sourcingPlanPda, registry: oracleRegistryPda,
    adapterType: sourceConfig.adapterType, adapterVersion: sourceConfig.adapterVersion, adapterAccounts: native.adapterAccounts,
    refresh: {
      feedId, sourceIndex, ringVersion: 1, minSlotGap: 1,
      expectedSourceConfigRevision: sourceConfig.sourceConfigRevision,
      expectedSourceSetRevision: sourceConfig.sourceSetRevision,
      expectedPrevNewestSlot: sourceRing.newestSlot,
      expectedPlanHash: sourcingPlan.planHash,
    },
    membershipProof: native.membershipProof, programId,
  });
  const snapshotRefresh = {
    snapshot: feedSnapshotPda, feedConfig: feedConfigPda, registry: oracleRegistryPda,
    sourcingPlan: sourcingPlanPda,
    sources: [{ sourceConfig: sourceConfigPda, sourceRing: sourceRingPda }],
    refresh: {
      feedId, maxObservationAgeSlots: strictAge,
      expectedPrevSnapshotRevision: expected.expectedPrevSnapshotRevision,
      expectedNewSnapshotRevision: expected.expectedNewSnapshotRevision,
      sourceCount: 1, expectedSourceSetRevision: sourceConfig.sourceSetRevision,
      expectedPlanHash: sourcingPlan.planHash,
    },
    programId,
  };
  const second = conditioned
    ? createRefreshClassicMixedBoundedSnapshotV1Instruction({ ...snapshotRefresh, refresh: { ...snapshotRefresh.refresh, proofs: [{ kind: 0 }] } })
    : createRefreshClassicAtomicLiteSnapshotV1Instruction(snapshotRefresh);
  const firstRole = sourceConfig.adapterType === SourceAdapterType.RaydiumAmmV4
    ? "native-raydium-amm-v4" as const : "native-pumpswap" as const;
  const secondRole = conditioned ? "mixed-degraded-snapshot" as const : "atomic-lite-spot-snapshot" as const;
  const proofDescriptor = `${firstRole}+${secondRole}` as
    MimirNativeAdapterSpotRefreshPlan["proof"]["proofDescriptor"];
  const publicPlan = cloneAuthorityGraph<MimirNativeAdapterSpotRefreshPlan>({
    semantics: "spot-snapshot", initialization, profile, feedId,
    accounts: {
      feedSnapshotPda, feedConfigPda, oracleRegistryPda, sourcingPlanPda,
      feedTwapPda, sourceAccounts: [{ sourceIndex, sourceConfigPda, sourceRingPda }],
    },
    liveBeforeBuild: {
      snapshot, feedConfig, registry, sourcingPlan, twap,
      sourceConfigs: [sourceConfig], sourceRings: [sourceRing], fetchedSlot: null,
      clockSlot: clock.slot, clockUnixTs: clock.unixTs,
    },
    expected, instructions: [first, second],
    instructionRoles: [firstRole, secondRole], bridge: null,
    proof: {
      mode: "native-adapter", observationKind: "spot", effectStatus: "planned",
      revisionBehavior: "advance", mimirRefreshInstructionOffset: 0,
      mimirSpotSnapshotInstructionOffset: 1, proofDescriptor,
      validUntilSlot: clock.slot + BigInt(strictAge), spotObservationSlot: clock.slot,
    },
  });
  liveRefreshPlanAuthorities.set(publicPlan, cloneAuthorityGraph({
    authorityVersion: MIMIR_LIVE_REFRESH_AUTHORITY_VERSION,
    semantics: publicPlan.semantics, initialization: publicPlan.initialization,
    profile, feedId, builderVersions: {
      registryVersion: args.registryVersion, sourcingPlanId: args.sourcingPlanId,
      sourcingPlanVersion: args.sourcingPlanVersion, twapVersion: args.twapVersion,
      sourceRingVersion: 1,
    },
    accounts: publicPlan.accounts, liveBeforeBuild: publicPlan.liveBeforeBuild,
    expected: publicPlan.expected, instructions: [first, second],
    instructionRoles: publicPlan.instructionRoles, proof: publicPlan.proof,
    payer: args.payer,
  } satisfies AuthenticatedMimirNativeAdapterSpotRefreshPlanV1));
  return publicPlan;
}

export function buildMimirLiveRefreshPlan(
  args: MimirLiveRefreshPlanArgs & { readonly mode: "native-adapter" },
): Promise<MimirNativeAdapterSpotRefreshPlan>;
export function buildMimirLiveRefreshPlan(
  args: MimirLiveRefreshPlanArgs & { readonly initialSourceIndices: readonly number[] },
): Promise<MimirInitialSourceSetRefreshPlan>;
export function buildMimirLiveRefreshPlan(
  args: MimirLiveRefreshPlanArgs & {
    readonly mode: Exclude<MimirLiveRefreshPlanArgs["mode"], "native-adapter">;
    readonly initialSourceIndices?: undefined;
  },
): Promise<MimirTwapLiveRefreshPlan>;
export async function buildMimirLiveRefreshPlan(
  args: MimirLiveRefreshPlanArgs,
): Promise<MimirLiveRefreshPlan | MimirInitialSourceSetRefreshPlan> {
  if (args.nativeOpeningMode === "execution") {
    throw new MimirExecutionOpeningUnsupportedError({ stage: "request", reason: "requires-mixed-bounded-envelope" });
  }
  if (args.nativeOpeningMode !== undefined && args.nativeOpeningMode !== "prepared") {
    throw new MimirExecutionOpeningUnsupportedError({ stage: "request", reason: "unknown-mode" });
  }
  const inputConnection = args.connection;
  const capturedConnection = {
    getMultipleAccountsInfo: inputConnection.getMultipleAccountsInfo.bind(inputConnection),
    getSlot: inputConnection.getSlot.bind(inputConnection),
    getBlockTime: inputConnection.getBlockTime.bind(inputConnection),
  };
  const capturedProfile = resolvedProfile(args);
  const capturedArgs: MimirLiveRefreshPlanArgs = {
    connection: capturedConnection,
    profile: {
      cluster: capturedProfile.cluster,
      name: capturedProfile.name,
      programId: new PublicKey(capturedProfile.programId.toBytes()),
    },
    feedId: Buffer.from(args.feedId),
    registryVersion: args.registryVersion,
    sourcingPlanId: args.sourcingPlanId,
    sourcingPlanVersion: args.sourcingPlanVersion,
    twapVersion: args.twapVersion,
    sourceRingVersion: args.sourceRingVersion,
    mode: args.mode,
    revisionBehavior: args.revisionBehavior,
    policy: { ...args.policy },
    ...(args.payer === undefined ? {} : { payer: new PublicKey(args.payer.toBytes()) }),
    ...(args.commitment === undefined ? {} : { commitment: args.commitment }),
    ...(args.clock === undefined ? {} : { clock: { ...args.clock } }),
    ...(args.nativeAdapterRefresh === undefined ? {} : { nativeAdapterRefresh: cloneAuthorityGraph(args.nativeAdapterRefresh) }),
    ...(args.initialSourceIndices === undefined ? {} : { initialSourceIndices: [...args.initialSourceIndices] }),
  };
  args = capturedArgs;
  if (args.mode === "native-adapter") return buildMimirNativeAdapterSpotRefreshPlan(args);
  if (args.initialSourceIndices !== undefined) {
    return buildMimirInitialSourceSetRefreshPlan(
      args as MimirLiveRefreshPlanArgs & { readonly initialSourceIndices: readonly number[] },
    );
  }
  const profile = resolvedProfile(args);
  const programId = profile.programId;
  const feedId = Buffer.from(args.feedId);
  const [feedSnapshotPda] = findFeedSnapshotPda(feedId, programId);
  const [feedConfigPda] = findFeedConfigPda(feedId, programId);
  const [oracleRegistryPda] = findOracleRegistryPda(args.registryVersion, programId);
  const [sourcingPlanPda] = findSourcingPlanPda(
    feedId,
    args.sourcingPlanId,
    args.sourcingPlanVersion,
    programId,
  );
  const [feedTwapPda, feedTwapBump] = findFeedTwapPda(feedId, args.twapVersion, programId);
  const commitment = args.commitment ?? "confirmed";
  const clockPromise = loadClock(args.connection, args.clock);
  const coreAccountPubkeys = [
    feedSnapshotPda,
    feedConfigPda,
    oracleRegistryPda,
    sourcingPlanPda,
    feedTwapPda,
  ];
  const coreInfosRaw = await args.connection.getMultipleAccountsInfo(
    coreAccountPubkeys,
    commitment,
  );
  const coreLengths = [
    FEED_SNAPSHOT_MIN_HEADER_LEN,
    [FEED_CONFIG_V1_HEADER_LEN],
    ORACLE_REGISTRY_HEADER_LEN,
    SOURCING_PLAN_HEADER_LEN,
    FEED_TWAP_HEADER_LEN,
  ];
  const coreInfos = coreInfosRaw.map((info, index) =>
    requireAccount(`Core[${index}]`, coreAccountPubkeys[index]!, info, programId, coreLengths[index]!),
  );
  const [snapshotInfo, configInfo, registryInfo, planInfo, twapInfo] = coreInfos;
  const snapshotAccount = requireAccount("FeedSnapshot", feedSnapshotPda, snapshotInfo, programId, FEED_SNAPSHOT_MIN_HEADER_LEN);
  const configAccount = requireAccount("FeedConfig", feedConfigPda, configInfo, programId,
    [FEED_CONFIG_V1_HEADER_LEN]);
  const registryAccount = requireAccount("OracleRegistry", oracleRegistryPda, registryInfo, programId, ORACLE_REGISTRY_HEADER_LEN);
  const planAccount = requireAccount("SourcingPlan", sourcingPlanPda, planInfo, programId, SOURCING_PLAN_HEADER_LEN);
  const twapAccount = requireAccount("FeedTwap", feedTwapPda, twapInfo, programId, FEED_TWAP_HEADER_LEN);

  const snapshot = decodeFeedSnapshotHeader(snapshotAccount.data);
  const feedConfig = configAccount.data.length === FEED_CONFIG_V1_HEADER_LEN
    ? decodeLifecycleFeedConfigHeader(configAccount.data)
    : decodeFeedConfigHeader(configAccount.data);
  const registry = decodeOracleRegistryHeader(registryAccount.data);
  const sourcingPlan = decodeSourcingPlanHeader(planAccount.data);
  const twap = twapAccount.data.readBigUInt64LE(TWAP_OFFSETS.revision) === 0n
    ? decodeLifecycleFeedTwapSentinel(twapAccount.data, {
        feedId, twapVersion: args.twapVersion,
        selectedPlanHash: sourcingPlan.planHash, bump: feedTwapBump,
      })
    : decodeFeedTwapStateHeader(twapAccount.data);
  const behavior = args.revisionBehavior ?? "advance";
  if (
    !bytesEqual(snapshot.feedId, feedId) ||
    !bytesEqual(feedConfig.feedId, feedId) ||
    !bytesEqual(sourcingPlan.feedId, feedId) ||
    !bytesEqual(twap.feedId, feedId)
  ) {
    throw new Error("MimirLiveRefreshFeedIdMismatch");
  }
  if (
    snapshot.sourcingPlanId !== args.sourcingPlanId ||
    snapshot.sourcingPlanVersion !== args.sourcingPlanVersion ||
    twap.twapVersion !== args.twapVersion ||
    !new PublicKey(snapshot.feedConfig).equals(feedConfigPda) ||
    !new PublicKey(sourcingPlan.twapState).equals(feedTwapPda) ||
    ("sourceMask" in twap && snapshot.sourceMask !== twap.sourceMask)
  ) {
    throw new Error("MimirLiveRefreshAccountMismatch");
  }
  if (
    snapshot.status !== 0 ||
    snapshot.quoteStatus !== 0 ||
    feedConfig.lifecycleState !== 3 ||
    registry.status !== 0 ||
    sourcingPlan.status !== 0 ||
    twap.status !== 0 ||
    !("sourceMask" in twap)
  ) {
    throw new Error("MimirLiveRefreshInactiveHotState");
  }
  if (
    feedConfig.priceExponent !== args.policy.priceExponent ||
    sourcingPlan.priceExponent !== args.policy.priceExponent
  ) {
    throw new Error("MimirLiveRefreshPriceExponentMismatch");
  }
  if (
    snapshot.sourceCount < args.policy.minSourceCount ||
    snapshot.venueCount < (args.policy.minVenueCount ?? 1) ||
    snapshot.correlationGroupCount < (args.policy.minCorrelationGroupCount ?? 1)
  ) {
    throw new Error("MimirLiveRefreshInsufficientCoverage");
  }

  const sourceIndices = sourceIndicesFromMask(twap.sourceMask);
  const sourceAccounts = sourceIndices.map((sourceIndex) => ({
    sourceIndex,
    sourceConfigPda: findSourceConfigPda(feedId, sourceIndex, programId)[0],
    sourceRingPda: findSourceRingPda(
      feedId,
      sourceIndex,
      args.sourceRingVersion ?? 0,
      programId,
    )[0],
  }));
  const sourceInfosRaw = await args.connection.getMultipleAccountsInfo(
    sourceAccounts.flatMap((source) => [source.sourceConfigPda, source.sourceRingPda]),
    commitment,
  );
  const sourceInfos = sourceInfosRaw.map((info, index) => {
    const source = sourceAccounts[Math.floor(index / 2)]!;
    const isConfig = index % 2 === 0;
    return requireAccount(
      isConfig ? `SourceConfig[${source.sourceIndex}]` : `SourceRing[${source.sourceIndex}]`,
      isConfig ? source.sourceConfigPda : source.sourceRingPda,
      info,
      programId,
      isConfig ? SOURCE_CONFIG_HEADER_LEN : [544],
    );
  });
  const clock = await clockPromise;
  if (
    behavior === "advance" &&
    (
      snapshot.snapshotSlot > clock.slot ||
      snapshot.oldestSourceActivitySlot > clock.slot ||
      snapshot.twapShortEndSlot > clock.slot ||
      snapshot.twapMediumEndSlot > clock.slot ||
      snapshot.twapLongEndSlot > clock.slot ||
      snapshot.snapshotUnixTs > clock.unixTs ||
      twap.shortEndSlot > clock.slot ||
      twap.mediumEndSlot > clock.slot ||
      twap.longEndSlot > clock.slot ||
      twap.sourceActivitySlotMin > clock.slot
    )
  ) {
    throw new Error("MimirLiveRefreshFuturePriorState");
  }
  const sourceConfigs: SourceConfigHeader[] = [];
  const sourceRings: SourceObservationRingHeader[] = [];
  const sourceAuthenticationSlots: bigint[] = [];
  for (let index = 0; index < sourceAccounts.length; index += 1) {
    const source = sourceAccounts[index]!;
    const sourceConfigInfo = requireAccount(
      `SourceConfig[${source.sourceIndex}]`,
      source.sourceConfigPda,
      sourceInfos[index * 2] ?? null,
      programId,
      SOURCE_CONFIG_HEADER_LEN,
    );
    const sourceRingInfo = requireAccount(
      `SourceRing[${source.sourceIndex}]`,
      source.sourceRingPda,
      sourceInfos[index * 2 + 1] ?? null,
      programId,
      [544],
    );
    const sourceConfig = decodeSourceConfigHeader(sourceConfigInfo.data);
    const sourceRingV1 = sourceRingInfo.data.length === 544
      ? decodeMimirBrowserSourceRingV1(sourceRingInfo.data)
      : null;
    const sourceRing = sourceRingV1 ?? decodeSourceObservationRingHeader(sourceRingInfo.data);
    const sourceAuthenticationSlot = sourceRingV1?.completedEndSlot ?? sourceRing.lastActivitySlot;
    if (
      behavior === "advance" &&
      (
        sourceRing.newestSlot > clock.slot ||
        sourceRing.oldestSlot > clock.slot ||
        sourceRing.lastActivitySlot > clock.slot
      )
    ) {
      throw new Error("MimirLiveRefreshFuturePriorState");
    }
    const verifiedSourceConfig = verifySourceConfigAccount({
      sourceConfig: source.sourceConfigPda,
      owner: sourceConfigInfo.owner,
      data: sourceConfigInfo.data,
      expectedFeedId: feedId,
      expectedSourceIndex: source.sourceIndex,
      programId,
    });
    const ringAuthenticationClock = clock.slot;
    const verifiedSourceRing = sourceRingInfo.data.length === 544 ? (() => {
      const expectedBump = findSourceRingPda(feedId, source.sourceIndex,
        args.sourceRingVersion ?? 0, programId)[1];
      verifyRefreshSourceRingHeader(sourceRing, feedId, source.sourceIndex,
        args.sourceRingVersion ?? 0, sourcingPlan.planHash, ringAuthenticationClock,
        args.policy.maxObservationAgeSlots);
      if (sourceRing.bump !== expectedBump || sourceRing.sourceIndex !== source.sourceIndex ||
          sourceRing.ringVersion !== (args.sourceRingVersion ?? 0) || !bytesEqual(sourceRing.feedId, feedId) ||
          !bytesEqual(sourceRing.selectedPlanHash, sourcingPlan.planHash) ||
          !new PublicKey(sourceRing.sourceConfig).equals(source.sourceConfigPda) ||
          !bytesEqual(sourceRing.poolOrMarket, sourceConfig.poolOrMarket) ||
          sourceRing.adapterType !== sourceConfig.adapterType ||
          sourceRing.sourceConfigRevision !== sourceConfig.sourceConfigRevision ||
          sourceRing.sourceSetRevision !== sourceConfig.sourceSetRevision) {
        throw new Error("InvalidSourceRing");
      }
      return sourceRing;
    })() : verifySourceObservationRingAccount({
      sourceRing: source.sourceRingPda, owner: sourceRingInfo.owner, data: sourceRingInfo.data,
      expectedFeedId: feedId, expectedSourceIndex: source.sourceIndex,
      expectedRingVersion: args.sourceRingVersion ?? 0, expectedPlanHash: sourcingPlan.planHash,
      clockSlot: ringAuthenticationClock, maxObservationAgeSlots: args.policy.maxObservationAgeSlots,
      sourceConfig: { pubkey: source.sourceConfigPda, owner: sourceConfigInfo.owner, data: sourceConfigInfo.data }, programId,
    });
    if (
      !bytesEqual(verifiedSourceConfig.feedId, sourceConfig.feedId) ||
      !bytesEqual(verifiedSourceRing.feedId, sourceRing.feedId) ||
      sourceConfig.sourceIndex !== source.sourceIndex ||
      sourceRing.sourceIndex !== source.sourceIndex ||
      !new PublicKey(sourceRing.sourceConfig).equals(source.sourceConfigPda) ||
      !bytesEqual(sourceRing.selectedPlanHash, sourcingPlan.planHash) ||
      sourceConfig.sourceConfigRevision !== sourceRing.sourceConfigRevision ||
      sourceConfig.sourceSetRevision !== sourceRing.sourceSetRevision ||
      sourceConfig.sourceSetRevision !== twap.sourceSetRevision
    ) {
      throw new Error("MimirLiveRefreshSourceMismatch");
    }
    sourceConfigs.push(sourceConfig);
    sourceRings.push(sourceRing);
    sourceAuthenticationSlots.push(sourceAuthenticationSlot);
  }

  const priorAuthenticationClock =
    behavior === "advance" ? snapshot.snapshotSlot : clock.slot;
  const snapshotPolicy = {
    expectedFeedId: feedId,
    expectedPlanHash: sourcingPlan.planHash,
    expectedAnchorPolicyHash: snapshot.anchorPolicyHash,
    expectedNativeExceptionHash: snapshot.nativeExceptionHash,
    expectedPriceExponent: args.policy.priceExponent,
    clockSlot: priorAuthenticationClock,
    maxSnapshotAgeSlots: args.policy.maxSnapshotAgeSlots,
    maxSourceActivityAgeSlots: args.policy.maxObservationAgeSlots,
    minSourceCount: args.policy.minSourceCount,
    minVenueCount: args.policy.minVenueCount ?? 1,
    minCorrelationGroupCount: args.policy.minCorrelationGroupCount ?? 1,
    minCoverageRatioBps: 0,
    maxConfidenceBps: 10_000,
    maxDispersionBps: 10_000,
    notional: 0n,
    expectedSnapshotRevision: snapshot.snapshotRevision,
    expectedTwapRevision: twap.revision,
    expectedRouteabilityStatus: snapshot.routeabilityStatus,
    flags:
      VerifyFlags.AllowDepegQuote |
      VerifyFlags.AllowNativeException |
      VerifyFlags.RequireCanonicalSnapshot |
      VerifyFlags.RequireLiveFeedConfig |
      VerifyFlags.RequireLiveRegistry |
      VerifyFlags.RequireLiveSourcingPlan |
      VerifyFlags.RequireLiveTwapState,
  };
  if (args.registryVersion !== 0) {
    throw new Error("UnsupportedMimirLiveRegistryVersion");
  }
  verifyFeedSnapshotAccount({
    snapshot: feedSnapshotPda,
    owner: snapshotAccount.owner,
    data: snapshotAccount.data,
    policy: snapshotPolicy,
    feedConfig: { pubkey: feedConfigPda, owner: configAccount.owner, data: configAccount.data },
    registry: { pubkey: oracleRegistryPda, owner: registryAccount.owner, data: registryAccount.data },
    sourcingPlan: { pubkey: sourcingPlanPda, owner: planAccount.owner, data: planAccount.data },
    feedTwap: { pubkey: feedTwapPda, owner: twapAccount.owner, data: twapAccount.data },
    programId,
  });
  verifyFeedTwapStateAccount({
    feedTwap: feedTwapPda,
    owner: twapAccount.owner,
    data: twapAccount.data,
    expectedFeedId: feedId,
    expectedTwapVersion: args.twapVersion,
    expectedPlanHash: sourcingPlan.planHash,
    clockSlot: priorAuthenticationClock,
    maxTwapAgeSlots: args.policy.maxSnapshotAgeSlots,
    maxSourceActivityAgeSlots: args.policy.maxObservationAgeSlots,
    programId,
  });
  if (
    !bytesEqual(twap.correlationMaskHash, sourcingPlan.sourceSetHash) ||
    twap.sourceSetRevision === 0n
  ) {
    throw new Error("MimirLiveRefreshTwapPlanMismatch");
  }

  const expected = deriveMimirLiveExpectedRevisions({
    twapRevision: twap.revision,
    snapshotRevision: snapshot.snapshotRevision,
    behavior,
  });
  let acceptedPrice = deriveMimirOracleSnapshotPriceFromX64({
    priceX64: snapshot.priceX64,
    priceExponent: snapshot.priceExponent,
    expectedPriceExponent: args.policy.priceExponent,
  });
  const instructions: TransactionInstruction[] = [];
  const instructionRoles: string[] = [];
  let nativeObservationStatePda: PublicKey | undefined;
  let nativeAuthority: AuthenticatedMimirTwapLiveRefreshPlanV1["native"] = null;
  let proofDescriptor = "rings-and-snapshot";
  let sourceActivitySlot =
    behavior === "current" ? snapshot.oldestSourceActivitySlot : clock.slot;

  instructions.push(
      createRefreshFeedTwapFromRingsAndSnapshotInstruction({
        snapshot: feedSnapshotPda,
        feedConfig: feedConfigPda,
        registry: oracleRegistryPda,
        sourcingPlan: sourcingPlanPda,
        feedTwap: feedTwapPda,
        sourceConfigs: sourceAccounts.map((source) => source.sourceConfigPda),
        sourceRings: sourceAccounts.map((source) => source.sourceRingPda),
        refresh: {
          twapPolicy: {
            expectedFeedId: feedId,
            twapVersion: args.twapVersion,
            maxObservationAgeSlots: args.policy.maxObservationAgeSlots,
            minSourceCount: args.policy.minSourceCount,
            expectedPrevRevision: expected.expectedPrevTwapRevision,
            expectedNewRevision: expected.expectedNewTwapRevision,
          },
          maxTwapAgeSlots: args.policy.maxSnapshotAgeSlots,
          expectedPrevSnapshotRevision: expected.expectedPrevSnapshotRevision,
          expectedNewSnapshotRevision: expected.expectedNewSnapshotRevision,
          sourceCount: sourceAccounts.length,
        },
        programId,
      }),
  );
  instructionRoles.push("rings-and-snapshot");
  proofDescriptor = "rings-and-snapshot";
  sourceActivitySlot = sourceAuthenticationSlots.reduce(
    (minimum, slot) => slot < minimum ? slot : minimum,
    sourceAuthenticationSlots[0]!,
  );

  const bridge = bridgeFromExpected({
    behavior,
    expected,
    snapshot,
    clock,
    policy: args.policy,
    acceptedPrice,
  });
  const validUntilSlot =
    behavior === "current"
      ? snapshot.validUntilSlot
      : clock.slot + BigInt(Math.max(1, args.policy.maxSnapshotAgeSlots));
  const publicPlan = cloneAuthorityGraph<MimirTwapLiveRefreshPlan>({
    profile,
    feedId,
    accounts: {
      feedSnapshotPda,
      feedConfigPda,
      oracleRegistryPda,
      sourcingPlanPda,
      feedTwapPda,
      sourceAccounts,
      nativeObservationStatePda,
    },
    liveBeforeBuild: {
      snapshot,
      feedConfig,
      registry,
      sourcingPlan,
      twap,
      sourceConfigs,
      sourceRings,
      fetchedSlot: null,
      clockSlot: clock.slot,
      clockUnixTs: clock.unixTs,
    },
    expected,
    instructions,
    instructionRoles,
    bridge,
    proof: {
      mode: args.mode,
      revisionBehavior: behavior,
      mimirRefreshInstructionOffset: 0,
      mimirReadInstructionOffset: instructions.length - 1,
      proofDescriptor,
      validUntilSlot,
      sourceActivitySlot,
    },
  });
  const authority = cloneAuthorityGraph<AuthenticatedMimirTwapLiveRefreshPlanV1>({
    authorityVersion: MIMIR_LIVE_REFRESH_AUTHORITY_VERSION,
    profile,
    feedId,
    builderVersions: {
      registryVersion: args.registryVersion,
      sourcingPlanId: args.sourcingPlanId,
      sourcingPlanVersion: args.sourcingPlanVersion,
      twapVersion: args.twapVersion,
      sourceRingVersion: args.sourceRingVersion ?? 0,
    },
    accounts: publicPlan.accounts,
    liveBeforeBuild: publicPlan.liveBeforeBuild,
    expected: publicPlan.expected,
    instructions,
    instructionRoles,
    proof: publicPlan.proof,
    payer: args.payer ?? null,
    native: nativeAuthority,
  });
  liveRefreshPlanAuthorities.set(publicPlan, authority);
  return publicPlan;
}

export async function buildMimirNativeMonoPoolLiveRefreshPlan(
  dependencies: MimirBetaLiveDependencies,
  args: BuildMimirNativeMonoPoolLiveRefreshPlanArgs,
): Promise<MimirLiveRefreshPlan> {
  if (args.proofRequirement !== undefined && args.proofRequirement !== "damm-onlyb-interval-v1" &&
      args.proofRequirement !== "cpmm-quiet-interval-v2") {
    throw new Error("MimirMonoPoolProofRequirementUnsupported");
  }
  if (args.pool.creation.adapterType === SourceAdapterType.MeteoraDammV2 &&
      args.proofRequirement !== "damm-onlyb-interval-v1") {
    throw new Error("MimirDammOnlyBProofRequirementRequired");
  }
  if (args.proofRequirement === "damm-onlyb-interval-v1" && args.pool.creation.adapterType !== SourceAdapterType.MeteoraDammV2) {
    throw new Error("MimirDammOnlyBIntervalRequirementNeedsSingleDammV2Source");
  }
  if (args.proofRequirement === "cpmm-quiet-interval-v2" && args.pool.creation.adapterType !== SourceAdapterType.RaydiumCpmm) {
    throw new Error("MimirCpmmQuietIntervalRequirementNeedsSingleCpmmSource");
  }
  return buildMimirNativeMonoPoolLiveRefreshPlanFromPreparation(
    dependencies, args, await dammWarming(prepareMimirBetaMonoPoolRefreshEvidence(dependencies, args)));
}

async function buildMimirNativeMonoPoolLiveRefreshPlanFromPreparation(
  dependencies: MimirBetaLiveDependencies,
  args: BuildMimirNativeMonoPoolLiveRefreshPlanArgs,
  preparation: MimirBetaMonoPoolPreparationInternal,
): Promise<MimirLiveRefreshPlan> {
  const clockView = new DataView(preparation.evidence.clock.data.buffer,
    preparation.evidence.clock.data.byteOffset, preparation.evidence.clock.data.byteLength);
  if (decodeSourceConfigHeader(preparation.evidence.sourceConfig.data).adapterType === SourceAdapterType.MeteoraDammV2) {
    if (args.proofRequirement !== "damm-onlyb-interval-v1") throw new Error("MimirDammOnlyBProofRequirementRequired");
    return buildMimirSpotIntervalLiveRefreshPlanFromEvidence({
      proofRequirement: "damm-onlyb-interval-v1",
      cohort: preparation.evidence,
      payer: new PublicKey(preparation.evidence.payer),
      clock: { slot: clockView.getBigUint64(0, true), unixTs: clockView.getBigInt64(32, true) },
      maxObservationAgeSlots: args.maxObservationAgeSlots,
      maxTwapAgeSlots: args.maxTwapAgeSlots,
      profile: resolveMimirProgramProfile({
        cluster: dependencies.deployment.cluster === "mainnet-beta" ? "mainnet" : dependencies.deployment.cluster,
        programId: new PublicKey(preparation.evidence.programId),
      }),
    });
  }
  if (args.proofRequirement === "cpmm-quiet-interval-v2") {
    return buildMimirSpotIntervalLiveRefreshPlanFromEvidence({
      proofRequirement: "cpmm-quiet-interval-v2",
      cohort: preparation.evidence,
      payer: new PublicKey(preparation.evidence.payer),
      clock: { slot: clockView.getBigUint64(0, true), unixTs: clockView.getBigInt64(32, true) },
      maxObservationAgeSlots: args.maxObservationAgeSlots,
      maxTwapAgeSlots: args.maxTwapAgeSlots,
      profile: resolveMimirProgramProfile({
        cluster: dependencies.deployment.cluster === "mainnet-beta" ? "mainnet" : dependencies.deployment.cluster,
        programId: new PublicKey(preparation.evidence.programId),
      }),
    });
  }
  if (args.proofRequirement !== undefined) throw new Error("MimirDammOnlyBIntervalRequirementNeedsSingleDammV2Source");
  return buildMimirNativeMonoPoolLiveRefreshPlanFromEvidence({
    cohort: preparation.evidence,
    payer: new PublicKey(preparation.evidence.payer),
    clock: { slot: clockView.getBigUint64(0, true), unixTs: clockView.getBigInt64(32, true) },
    maxObservationAgeSlots: args.maxObservationAgeSlots,
    maxTwapAgeSlots: args.maxTwapAgeSlots,
    profile: resolveMimirProgramProfile({
      cluster: dependencies.deployment.cluster === "mainnet-beta" ? "mainnet" : dependencies.deployment.cluster,
      programId: new PublicKey(preparation.evidence.programId),
    }),
  });
}

/** @internal Authenticated DAMM OnlyB / CPMM quiet plan from an exact mono preparation cohort. */
export function buildMimirSpotIntervalLiveRefreshPlanFromEvidence(args: {
  readonly proofRequirement: "damm-onlyb-interval-v1" | "cpmm-quiet-interval-v2";
  readonly cohort: MimirBetaMonoPoolPreparationEvidence;
  readonly payer: PublicKey;
  readonly clock: { readonly slot: bigint; readonly unixTs: bigint };
  readonly maxObservationAgeSlots: number;
  readonly maxTwapAgeSlots: number;
  readonly profile: MimirProgramProfile;
}): MimirDammOnlyBSpotSnapshotRefreshPlan | MimirCpmmQuietSpotSnapshotRefreshPlanV2 {
  const evidence = args.cohort;
  const programId = new PublicKey(evidence.programId);
  const payer = new PublicKey(evidence.payer);
  const feedId = Buffer.from(evidence.feedId);
  if (!args.profile.programId.equals(programId) || !args.payer.equals(payer) || evidence.instructions.length !== 2 ||
      !Number.isInteger(args.maxObservationAgeSlots) || args.maxObservationAgeSlots <= 0 || args.maxObservationAgeSlots > 0xffff ||
      !Number.isInteger(args.maxTwapAgeSlots) || args.maxTwapAgeSlots <= 0 || args.maxTwapAgeSlots > 0xffff ||
      args.clock.slot !== evidence.simulationContextSlot || args.clock.unixTs < 0n ||
      evidence.clock.address !== SYSVAR_CLOCK_ID.toBase58() || evidence.clock.owner !== "Sysvar1111111111111111111111111111111111111" ||
      evidence.clock.executable || evidence.clock.data.length !== 40) {
    throw new Error("InvalidMimirMonoPoolRefreshReadBundle");
  }
  const clockView = new DataView(evidence.clock.data.buffer, evidence.clock.data.byteOffset, evidence.clock.data.byteLength);
  if (clockView.getBigUint64(0, true) !== args.clock.slot || clockView.getBigInt64(32, true) !== args.clock.unixTs) {
    throw new Error("InvalidMimirMonoPoolRefreshReadBundle");
  }
  const sourcingPlan = decodeSourcingPlanHeader(evidence.sourcingPlan.data);
  const sourceConfig = decodeSourceConfigHeader(evidence.sourceConfig.data);
  const key = (value: string) => new PublicKey(value);
  const portableAddress = (value: PublicKey): Address => value.toBase58() as Address;
  const portablePda = (value: readonly [PublicKey, number]) => [portableAddress(value[0]), value[1]] as const;
  const temporalGeneration = evidence.temporalGeneration;
  if (!temporalGeneration) throw new Error("InvalidMimirMonoPoolRefreshReadBundle");
  const basePdas = {
    snapshot: portablePda(findFeedSnapshotPda(feedId, programId)),
    feed: portablePda(findFeedConfigPda(feedId, programId)),
    registry: portablePda(findOracleRegistryPda(0, programId)),
    twap: portablePda(findFeedTwapPda(feedId, evidence.twapVersion, programId)),
    plan: portablePda(findSourcingPlanPda(feedId, sourcingPlan.planId, sourcingPlan.planVersion, programId)),
    source: portablePda(findSourceConfigPda(feedId, sourceConfig.sourceIndex, programId)),
    ring: portablePda(findSourceRingPda(feedId, sourceConfig.sourceIndex, 1, programId)),
    ...(sourceConfig.adapterType === SourceAdapterType.RaydiumCpmm ? { observation: portablePda(
      findRaydiumCpmmObservationStatePda(new PublicKey(sourceConfig.poolOrMarket), new PublicKey(sourceConfig.programId))) } : {}),
  };
  if (evidence.strongOnlyB) {
    const init = evidence.strongOnlyB.witnessInit;
    const want = createInitOnlyBWitnessV1Instruction({ payer, feedId, programId });
    if ((init === null) !== (evidence.strongOnlyB.previousWitness !== null) || (init !== null && (
      init.programAddress !== want.programId.toBase58() || !Buffer.from(init.data).equals(want.data) ||
      init.accounts.length !== want.keys.length || init.accounts.some((account, index) =>
        account.address !== want.keys[index]!.pubkey.toBase58() || account.isSigner !== want.keys[index]!.isSigner ||
        account.isWritable !== want.keys[index]!.isWritable)))) {
      throw new Error("InvalidMimirMonoPoolRefreshReadBundle");
    }
  }
  const strong = evidence.strongOnlyB ? unwrapMimirStrongOnlyB({ programId: portableAddress(programId), tag82: evidence.instructions[1]!,
    module: portableAddress(findSourceTemporalPda(feedId, sourceConfig.sourceIndex, 1, programId)[0]),
    witnessPda: portablePda(findOnlyBWitnessPda(feedId, programId)), postSnapshot: evidence.post.snapshot,
    feedConfig: evidence.feedConfig.data, sourcingPlan: evidence.sourcingPlan.data, sourceConfig: evidence.sourceConfig.data,
    moduleData: evidence.post.sourceTemporalModule?.data ?? new Uint8Array(), wireAge: args.maxObservationAgeSlots,
    previousWitness: evidence.strongOnlyB.previousWitness, witness: evidence.strongOnlyB.witness }) : null;
  const baseCoreInput = {
    programId: portableAddress(programId), payer: portableAddress(payer), feedId, twapVersion: evidence.twapVersion,
    simulationContextSlot: evidence.simulationContextSlot, cluster: args.profile.cluster,
    tag77: evidence.instructions[0]!, tag82: strong?.tag82 ?? evidence.instructions[1]!,
    expectedSiblings: [...evidence.sourceSetSiblings, ...evidence.accountsSiblings],
    accounts: evidence.accounts,
    temporalGeneration,
    previous: evidence.previous,
    post: strong ? { ...evidence.post, snapshot: strong.postSnapshot } : evidence.post,
    feedConfigAccount: evidence.feedConfig,
    planAccount: evidence.sourcingPlan,
    sourceAccount: evidence.sourceConfig,
    registryAccount: evidence.registry,
    pool: evidence.pool,
    observation: evidence.observation,
    clockData: evidence.clock.data,
    pdas: basePdas,
  };
  const moduleVersion = args.proofRequirement === "cpmm-quiet-interval-v2" ? 2 : 1;
  const verified = args.proofRequirement === "damm-onlyb-interval-v1"
    ? verifyMimirMonoPoolRefreshCore({ ...baseCoreInput, proofMode: "damm-onlyb-interval-v1",
      pdas: { ...basePdas, temporalModule: portablePda(findSourceTemporalPda(feedId, sourceConfig.sourceIndex, 1, programId)) } })
    : verifyMimirMonoPoolRefreshCore({ ...baseCoreInput, proofMode: "cpmm-quiet-interval-v2",
      pdas: { ...basePdas, temporalModule: portablePda(findSourceTemporalPda(feedId, sourceConfig.sourceIndex, moduleVersion, programId)) } });
  if (verified.proofClass !== (args.proofRequirement === "damm-onlyb-interval-v1"
      ? "damm-onlyb-interval" : "cpmm-quiet-interval")) {
    throw new Error("InvalidMimirMonoPoolRefreshReadBundle");
  }
  const isCpmmQuiet = args.proofRequirement === "cpmm-quiet-interval-v2";
  const sourceRingChanged = !bytesEqual(evidence.previous.sourceRing.data, evidence.post.sourceRing.data);
  const toInstruction = (instruction: typeof evidence.instructions[number]) => new TransactionInstruction({
    programId: key(instruction.programAddress), data: Buffer.from(instruction.data),
    keys: instruction.accounts.map(account => ({ pubkey: key(account.address), isSigner: account.isSigner, isWritable: account.isWritable })),
  });
  const refreshOnlyInstructions = [toInstruction(evidence.instructions[0]!)];
  const tail = isCpmmQuiet ? null : verified.proofClass === "damm-onlyb-interval" ? verified.dammOnlyBTail : null;
  const priorTail = isCpmmQuiet ? null : verified.proofClass === "damm-onlyb-interval" ? verified.previousDammOnlyBTail : null;
  const cpmmModule = isCpmmQuiet && verified.proofClass === "cpmm-quiet-interval" ? verified.cpmmQuietModule : null;
  const priorCpmmModule = isCpmmQuiet && verified.proofClass === "cpmm-quiet-interval" ? verified.previousCpmmQuietModule : null;
  const unavailable = (reason: MimirDammOnlyBIntervalUnavailableReason, remainingWarmupSeconds: bigint | null = null,
    withRecovery = true): never => {
    const safeRefresh = withRecovery && sourceRingChanged && (!isCpmmQuiet || verified.temporalModuleCurrent && cpmmModule !== null && !cpmmModule.invalidated);
    const recoveryInstructions = safeRefresh ? refreshOnlyInstructions : [];
    if (isCpmmQuiet) throw new MimirCpmmQuietIntervalUnavailableError({ feedId, reason, remainingWarmupSeconds,
      refreshOnlyInstructions: recoveryInstructions });
    throw new MimirDammOnlyBIntervalUnavailableError({ feedId, reason, remainingWarmupSeconds,
      refreshOnlyInstructions: recoveryInstructions });
  };
  let qualifiedPublication: Readonly<{ lowerX64: bigint; upperX64: bigint; startSlot: bigint; startUnixTs: bigint;
    endSlot: bigint; endUnixTs: bigint; revision: bigint }> | null = null;
  if (isCpmmQuiet) {
    const sameAnchor = (left: CpmmQuietTemporalModuleV2["anchorA"], right: CpmmQuietTemporalModuleV2["anchorA"]) =>
      left.slot === right.slot && left.unixTs === right.unixTs && left.nativeLastUpdate === right.nativeLastUpdate &&
      left.netX === right.netX && left.netY === right.netY && left.lpSupply === right.lpSupply;
    if (!cpmmModule || cpmmModule.invalidated || priorCpmmModule?.invalidated ||
        priorCpmmModule !== null && (!bytesEqual(priorCpmmModule.contextHash, cpmmModule.contextHash) ||
          !sameAnchor(priorCpmmModule.anchorA, cpmmModule.anchorA))) {
      unavailable("invalid-witness");
    }
    if (priorCpmmModule === null) {
      unavailable("warming", null);
    }
    const elapsed = args.clock.unixTs - priorCpmmModule!.anchorA.unixTs;
    if (elapsed < CPMM_QUIET_TEMPORAL_MODULE_V2.requiredSecs) {
      unavailable("warming", CPMM_QUIET_TEMPORAL_MODULE_V2.requiredSecs - elapsed, false);
    }
    if (!verified.temporalModuleCurrent) unavailable("stale");
    const anchorB = cpmmModule!.anchorB;
    if (!anchorB || anchorB.unixTs - cpmmModule!.anchorA.unixTs <
        CPMM_QUIET_TEMPORAL_MODULE_V2.requiredSecs || cpmmModule!.qLowerX64 === 0n || cpmmModule!.qUpperX64 < cpmmModule!.qLowerX64) {
      unavailable("warming", 0n);
    }
    qualifiedPublication = { lowerX64: cpmmModule!.qLowerX64, upperX64: cpmmModule!.qUpperX64,
      startSlot: cpmmModule!.anchorA.slot, startUnixTs: cpmmModule!.anchorA.unixTs,
      endSlot: anchorB!.slot, endUnixTs: anchorB!.unixTs,
      revision: cpmmModule!.ringNewestSlot };
  } else {
    if (tail?.invalidated || priorTail?.invalidated ||
        priorTail !== null && tail !== null && !bytesEqual(priorTail.contextHash, tail.contextHash) ||
        priorTail?.publication !== null && priorTail?.publication !== undefined && tail?.publication == null) {
      unavailable("invalid-witness", null, false);
    }
    qualifiedPublication = tail?.publication ?? null;
    if (qualifiedPublication === null) {
      let committedAnchor: DammOnlyBAnchorV1 | null = null;
      let prospectiveAnchor = false;
      if (priorTail?.pendingAnchor) committedAnchor = priorTail.pendingAnchor;
      else if (tail?.pendingAnchor && priorTail !== null) prospectiveAnchor = true;
      else if (priorTail?.anchor) committedAnchor = priorTail.anchor;
      else if (tail?.anchor) prospectiveAnchor = true;
      if (prospectiveAnchor) unavailable("warming", null);
      if (committedAnchor) {
        const elapsed = args.clock.unixTs - committedAnchor.unixTs;
        if (elapsed < SOURCE_TEMPORAL_MODULE_V1.minimumSpanSeconds) {
          unavailable("warming", SOURCE_TEMPORAL_MODULE_V1.minimumSpanSeconds - elapsed, false);
        }
      }
      unavailable("unavailable", null, false);
    }
  }
  const publication = qualifiedPublication ?? unavailable("unavailable");
  if (args.clock.unixTs < publication.endUnixTs || args.clock.unixTs - publication.endUnixTs > 60n ||
      args.clock.slot < publication.endSlot || args.clock.slot - publication.endSlot > BigInt(args.maxObservationAgeSlots)) {
    unavailable("stale");
  }
  const postSnapshot = decodeFeedSnapshotHeader(evidence.post.snapshot.data);
  const feed = decodeLifecycleFeedConfigHeader(evidence.feedConfig.data);
  const spot = postSnapshot.priceX64;
  if (spot < publication.lowerX64 || spot > publication.upperX64) unavailable("too-wide");
  const deviation = spot - publication.lowerX64 > publication.upperX64 - spot
    ? spot - publication.lowerX64 : publication.upperX64 - spot;
  const widthBps = (deviation * 10_000n + spot - 1n) / spot;
  if (widthBps > BigInt(feed.maxConfidenceBps)) unavailable("too-wide");


  const registry = decodeOracleRegistryHeader(evidence.registry.data);
  const twap = verified.actualTwapRevision === 0n
    ? decodeLifecycleFeedTwapSentinel(evidence.post.twap.data, { feedId, twapVersion: evidence.twapVersion,
      selectedPlanHash: sourcingPlan.planHash, bump: findFeedTwapPda(feedId, evidence.twapVersion, programId)[1] })
    : decodeFeedTwapStateHeader(evidence.post.twap.data);
  const previousRingIsSentinel = evidence.previous.sourceRing.data.length === SOURCE_RING_V1_HEADER_LEN &&
    evidence.previous.sourceRing.data[RING_OFFSETS.status] === SourceStatus.Paused;
  const sourceRing = previousRingIsSentinel
    ? decodeMimirBrowserSourceRingV1Sentinel(evidence.previous.sourceRing.data, {
      feedId, sourceIndex: verified.sourceIndex, adapterType: sourceConfig.adapterType,
      sourceConfigRevision: sourceConfig.sourceConfigRevision, sourceSetRevision: sourceConfig.sourceSetRevision,
      sourceConfig: new PublicKey(evidence.accounts.sourceConfig).toBuffer(),
      poolOrMarket: sourceConfig.poolOrMarket, selectedPlanHash: sourcingPlan.planHash,
      bump: findSourceRingPda(feedId, verified.sourceIndex, 1, programId)[1],
      sourceWeightBps: sourceConfig.maxSourceWeightBps, routeCorrelationGroup: sourceConfig.routeCorrelationGroup,
    }) : decodeMimirBrowserSourceRingV1(evidence.previous.sourceRing.data);
  const postSourceRing = decodeMimirBrowserSourceRingV1(evidence.post.sourceRing.data);
  const previousSnapshot = verified.previousSnapshotRevision === 0n
    ? decodeLifecycleFeedSnapshotSentinel(evidence.previous.snapshot.data, {
    feedId, feedConfig: key(evidence.accounts.feedConfig).toBuffer(), registryEpoch: feed.registryEpoch,
      riskTier: feed.riskTier, planProfile: sourcingPlan.profile, priceExponent: feed.priceExponent,
      sourcingPlanId: sourcingPlan.planId, sourcingPlanVersion: sourcingPlan.planVersion,
      sourcingPlanHash: sourcingPlan.planHash, anchorPolicyHash: feed.anchorPolicyHash,
      nativeExceptionHash: feed.nativeExceptionHash,
    }) : decodeFeedSnapshotHeader(evidence.previous.snapshot.data);
  const previousTwap = verified.previousTwapRevision === 0n
    ? decodeLifecycleFeedTwapSentinel(evidence.previous.twap.data, {
      feedId, twapVersion: evidence.twapVersion, selectedPlanHash: sourcingPlan.planHash,
      bump: findFeedTwapPda(feedId, evidence.twapVersion, programId)[1],
    }) : decodeFeedTwapStateHeader(evidence.previous.twap.data);
  const expected = {
    expectedCurrentTwapRevision: verified.actualTwapRevision,
    expectedPrevSnapshotRevision: verified.previousSnapshotRevision,
    expectedNewSnapshotRevision: verified.nextSnapshotRevision,
  } as const;
  const bridgeExpected: MimirExpectedRevisionTuple = {
    expectedPrevTwapRevision: verified.previousTwapRevision,
    expectedNewTwapRevision: verified.actualTwapRevision,
    expectedPrevSnapshotRevision: verified.previousSnapshotRevision,
    expectedNewSnapshotRevision: verified.actualSnapshotRevision,
  };
  const acceptedPrice = deriveMimirOracleSnapshotPriceFromX64({ priceX64: postSnapshot.priceX64,
    priceExponent: postSnapshot.priceExponent, expectedPriceExponent: sourcingPlan.priceExponent });
  const policy = { maxObservationAgeSlots: args.maxObservationAgeSlots, maxSnapshotAgeSlots: args.maxTwapAgeSlots,
    minSourceCount: 1, priceExponent: sourcingPlan.priceExponent };
  const bridge = bridgeFromExpected({ behavior: "current", expected: bridgeExpected, snapshot: postSnapshot, clock: args.clock,
    policy, acceptedPrice });
  const sourceAccounts = [{ sourceIndex: verified.sourceIndex, sourceConfigPda: key(evidence.accounts.sourceConfig),
    sourceRingPda: key(verified.sourceRing) }];
  const interval: MimirDammOnlyBIntervalProjectionV1 | MimirCpmmQuietIntervalProjectionV2 = isCpmmQuiet
    ? (() => {
      if (verified.proofClass !== "cpmm-quiet-interval" || !cpmmModule?.anchorB) {
        throw new Error("InvalidMimirMonoPoolRefreshReadBundle");
      }
      return { kind: "cpmm-quiet-interval-v2", sourceIndex: verified.sourceIndex,
        sourcingPlan: key(verified.sourcingPlan), sourceConfig: key(verified.sourceConfig), sourceRing: key(verified.sourceRing),
        sourceTemporalModule: key(verified.temporalModule), lastModuleRefreshSlot: cpmmModule.ringNewestSlot,
        temporalModuleCurrent: verified.temporalModuleCurrent, contextHash: Uint8Array.from(cpmmModule.contextHash),
        sourceConfigRevision: verified.sourceConfigRevision, sourceSetRevision: verified.sourceSetRevision,
        selectedPlanHash: Uint8Array.from(verified.selectedPlanHash), anchorA: { ...cpmmModule.anchorA },
        anchorB: { ...cpmmModule.anchorB }, lowerX64: publication.lowerX64, upperX64: publication.upperX64,
        startSlot: publication.startSlot, startUnixTs: publication.startUnixTs, endSlot: publication.endSlot,
        endUnixTs: publication.endUnixTs, revision: publication.revision,
        spotSnapshotRevision: verified.actualSnapshotRevision };
    })()
    : (() => {
      if (verified.proofClass !== "damm-onlyb-interval" || !tail?.publication) {
        throw new Error("InvalidMimirMonoPoolRefreshReadBundle");
      }
      return { kind: "damm-onlyb-interval-v1", sourceIndex: verified.sourceIndex,
        sourcingPlan: key(verified.sourcingPlan), sourceConfig: key(verified.sourceConfig), sourceRing: key(verified.sourceRing),
        sourceTemporalModule: key(verified.temporalModule), lastModuleRefreshSlot: verified.lastModuleRefreshSlot,
        temporalModuleCurrent: verified.temporalModuleCurrent, contextHash: Uint8Array.from(tail.contextHash),
        sourceConfigRevision: verified.sourceConfigRevision, sourceSetRevision: verified.sourceSetRevision,
        selectedPlanHash: Uint8Array.from(verified.selectedPlanHash), anchor: { ...tail.anchor },
        lowerX64: publication.lowerX64, upperX64: publication.upperX64, startSlot: publication.startSlot,
        startUnixTs: publication.startUnixTs, endSlot: publication.endSlot, endUnixTs: publication.endUnixTs,
        revision: publication.revision, spotSnapshotRevision: verified.actualSnapshotRevision };
    })();
  const instructions = [toInstruction(evidence.instructions[0]!), toInstruction(evidence.instructions[1]!)] as const;
  const commonPlan = {
    semantics: "spot-snapshot" as const, profile: args.profile, feedId,
    accounts: { feedSnapshotPda: key(evidence.accounts.feedSnapshot), feedConfigPda: key(evidence.accounts.feedConfig),
      oracleRegistryPda: key(evidence.accounts.registry), sourcingPlanPda: key(evidence.accounts.sourcingPlan),
      feedTwapPda: key(evidence.accounts.feedTwap), sourceAccounts },
    liveBeforeBuild: { snapshot: previousSnapshot, feedConfig: feed, registry, sourcingPlan, twap: previousTwap,
      sourceConfigs: [sourceConfig], sourceRings: [sourceRing], fetchedSlot: evidence.simulationContextSlot,
      clockSlot: args.clock.slot, clockUnixTs: args.clock.unixTs },
    liveAfterSimulation: { snapshot: postSnapshot, feedConfig: feed, registry, sourcingPlan, twap,
      sourceConfigs: [sourceConfig], sourceRings: [postSourceRing], fetchedSlot: evidence.simulationContextSlot,
      clockSlot: args.clock.slot, clockUnixTs: args.clock.unixTs },
    expected, instructions, bridge,
  };
  if (isCpmmQuiet) {
    const cpmmInterval = interval as MimirCpmmQuietIntervalProjectionV2;
    const publicPlan = cloneAuthorityGraph<MimirCpmmQuietSpotSnapshotRefreshPlanV2>({
      ...commonPlan, instructionRoles: ["cpmm-quiet-interval-v2", "atomic-lite-spot-snapshot"],
      proof: { mode: "cpmm-quiet-interval-v2", observationKind: "spot", effectStatus: "simulated",
        revisionBehavior: "advance", mimirRefreshInstructionOffset: 0, mimirSpotSnapshotInstructionOffset: 1,
        proofDescriptor: "cpmm-quiet-interval-v2+atomic-lite-spot-snapshot", validUntilSlot: postSnapshot.validUntilSlot,
        spotObservationSlot: postSnapshot.spotSlot,
        actualPostRevisions: { twapRevision: verified.actualTwapRevision, snapshotRevision: verified.actualSnapshotRevision } },
      interval: cpmmInterval,
    });
    const authority = cloneAuthorityGraph<AuthenticatedMimirCpmmQuietSpotSnapshotRefreshPlanV2>({
      authorityVersion: MIMIR_LIVE_REFRESH_AUTHORITY_VERSION, ...publicPlan, payer, bridge,
      builderVersions: { registryVersion: 0, sourcingPlanId: sourcingPlan.planId,
        sourcingPlanVersion: sourcingPlan.planVersion, twapVersion: evidence.twapVersion, sourceRingVersion: 1 },
    });
    liveRefreshPlanAuthorities.set(publicPlan, authority);
    return publicPlan;
  }
  const dammInterval = interval as MimirDammOnlyBIntervalProjectionV1;
  const witnessInit = evidence.strongOnlyB?.witnessInit ? toInstruction(evidence.strongOnlyB.witnessInit) : null;
  const publicPlan = cloneAuthorityGraph<MimirDammOnlyBSpotSnapshotRefreshPlan>({
    ...commonPlan,
    ...(witnessInit ? {
      instructions: [witnessInit, ...instructions] as const,
      instructionRoles: ["init-onlyb-witness-v1", "damm-onlyb-interval-v1", "atomic-lite-spot-snapshot"] as const,
    } : { instructionRoles: ["damm-onlyb-interval-v1", "atomic-lite-spot-snapshot"] as const }),
    ...(evidence.strongOnlyB ? { strongOnlyB: { witnessInit } } : {}),
    proof: { mode: "damm-onlyb-interval-v1", observationKind: "spot", effectStatus: "simulated",
      revisionBehavior: "advance", mimirRefreshInstructionOffset: witnessInit ? 1 : 0,
      mimirSpotSnapshotInstructionOffset: witnessInit ? 2 : 1,
      proofDescriptor: "damm-onlyb-interval-v1+atomic-lite-spot-snapshot", validUntilSlot: postSnapshot.validUntilSlot,
      spotObservationSlot: postSnapshot.spotSlot,
      actualPostRevisions: { twapRevision: verified.actualTwapRevision, snapshotRevision: verified.actualSnapshotRevision } },
    interval: dammInterval,
  });
  const authority = cloneAuthorityGraph<AuthenticatedMimirDammOnlyBSpotSnapshotRefreshPlanV1>({
    authorityVersion: MIMIR_LIVE_REFRESH_AUTHORITY_VERSION, semantics: "spot-snapshot", profile: args.profile, feedId,
    builderVersions: { registryVersion: 0, sourcingPlanId: sourcingPlan.planId,
      sourcingPlanVersion: sourcingPlan.planVersion, twapVersion: evidence.twapVersion, sourceRingVersion: 1 },
    accounts: publicPlan.accounts, liveBeforeBuild: publicPlan.liveBeforeBuild, liveAfterSimulation: publicPlan.liveAfterSimulation,
    expected, instructions: publicPlan.instructions, instructionRoles: publicPlan.instructionRoles, proof: publicPlan.proof,
    ...(publicPlan.strongOnlyB ? { strongOnlyB: publicPlan.strongOnlyB } : {}),
    payer, bridge, interval: dammInterval,
  });
  liveRefreshPlanAuthorities.set(publicPlan, authority);
  return publicPlan;
}

const DAMM_ONLYB_SUPPORTED_EXECUTABLE_SHA256 = Buffer.from(
  "7c479dd7de729ada87d141e9d422a572d42df79f4cc8947a751b5f15719d94e0", "hex",
);
const DAMM_PROGRAM_ID = new PublicKey("cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG");
const DAMM_PROGRAMDATA_ID = new PublicKey("AUh8bm2XsMfex3KjYGcM3G4uBqUNSDw6HEhWaWMYnyPH");
const UPGRADEABLE_LOADER_ID = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const SYSTEM_ACCOUNT_OWNER = new PublicKey("11111111111111111111111111111111");
const CLOCK_SYSVAR_OWNER = new PublicKey("Sysvar1111111111111111111111111111111111111");

function storedReadU16(value: number): Buffer {
  const out = Buffer.alloc(2); out.writeUInt16LE(value); return out;
}

function storedReadU64(value: bigint): Buffer {
  const out = Buffer.alloc(8); out.writeBigUInt64LE(value); return out;
}

function storedReadU128(value: bigint): Buffer {
  const out = Buffer.alloc(16);
  out.writeBigUInt64LE(value & ((1n << 64n) - 1n), 0);
  out.writeBigUInt64LE(value >> 64n, 8);
  return out;
}

function storedReadBytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  return left.byteLength === right.byteLength && Buffer.compare(Buffer.from(left), Buffer.from(right)) === 0;
}

function storedReadKey(bytes: Uint8Array): PublicKey {
  if (bytes.byteLength !== 32) throw new Error("InvalidMimirDammOnlyBStoredReadV1");
  return new PublicKey(bytes);
}

function storedReadContextHash(args: {
  source: SourceConfigHeader;
  feedConfig: LifecycleFeedConfigHeader;
  selectedPlanHash: Uint8Array;
  sqrtMin: bigint;
  sqrtMax: bigint;
  poolData: Uint8Array;
  moduleVersion?: 1 | 3;
  cluster?: MimirGenerationCluster;
}): Buffer {
  const source = args.source;
  return createHash("sha256").update(Buffer.concat([
    Buffer.from(args.moduleVersion === 3 ? "MIMIR_DAMM_RESERVE_INTERVAL_V3" : "MIMIR_DAMM_ONLYB_INTERVAL_V1", "ascii"),
    DAMM_ONLYB_SUPPORTED_EXECUTABLE_SHA256,
    Buffer.from(source.programId), Buffer.from(source.poolOrMarket), Buffer.from(source.baseMint),
    Buffer.from(source.quoteMint), Buffer.from(source.tokenProgram), storedReadU16(source.adapterVersion),
    Buffer.from([source.direction, args.feedConfig.baseDecimals, args.feedConfig.quoteDecimals]),
    storedReadU128(args.sqrtMin), storedReadU128(args.sqrtMax),
    Buffer.from([args.poolData[484]!, args.poolData[486]!, args.poolData[48]!, args.poolData[50]!]),
    storedReadU64(args.feedConfig.feedConfigRevision), storedReadU64(args.feedConfig.registryEpoch),
    Buffer.from(args.selectedPlanHash), storedReadU64(source.sourceConfigRevision), storedReadU64(source.sourceSetRevision),
    storedReadU64(mimirExecutableGenerationPins(args.cluster).damm[2]), Buffer.from([args.moduleVersion ?? SOURCE_TEMPORAL_POLICY_VERSION]),
    ...(args.moduleVersion === 3 ? [Buffer.from([1]), storedReadU16(0)] : []),
  ])).digest();
}

/** Advisory OnlyB read projection. It never registers an action authority. */
export async function inspectMimirDammOnlyBStoredReadV1(
  args: InspectMimirDammOnlyBStoredReadV1Args,
): Promise<MimirDammOnlyBStoredReadV1> {
  const invalid = (): never => { throw new Error("InvalidMimirDammOnlyBStoredReadV1"); };
  if (!(args.profile?.programId instanceof PublicKey) || !(args.expectedFeedId instanceof Uint8Array) ||
      args.expectedFeedId.byteLength !== 32 || typeof args.contextSlot !== "bigint" || args.contextSlot < 0n) invalid();
  const expectedFeedId = Uint8Array.from(args.expectedFeedId);
  const profile = { cluster: args.profile.cluster, name: args.profile.name,
    programId: new PublicKey(args.profile.programId.toBytes()) };
  let canonicalProfile: MimirProgramProfile;
  try { canonicalProfile = resolveMimirProgramProfile({ cluster: profile.cluster, programId: profile.programId }); }
  catch { return invalid(); }
  if (canonicalProfile.cluster !== profile.cluster || canonicalProfile.name !== profile.name ||
      !canonicalProfile.programId.equals(profile.programId)) invalid();
  const copyShell = (account: MimirNativeCpmmPreloadedAccount): MimirNativeCpmmPreloadedAccount => {
    if (!account || !(account.address instanceof PublicKey) || !(account.owner instanceof PublicKey) ||
        typeof account.executable !== "boolean" || !(account.data instanceof Uint8Array)) invalid();
    return { address: new PublicKey(account.address.toBytes()), owner: new PublicKey(account.owner.toBytes()),
      executable: account.executable, data: Uint8Array.from(account.data) };
  };
  // Copy every caller-owned shell before the first async operation.
  const clock = copyShell(args.clock), registryAccount = copyShell(args.registry);
  const feedConfigAccount = copyShell(args.feedConfig), sourcingPlanAccount = copyShell(args.sourcingPlan);
  const feedTwapAccount = copyShell(args.feedTwap), feedSnapshotAccount = copyShell(args.feedSnapshot);
  const sourceConfigAccount = copyShell(args.sourceConfig), sourceRingAccount = copyShell(args.sourceRing);
  const sourceTemporalModuleAccount = copyShell(args.sourceTemporalModule);
  const sourceProgramAccount = copyShell(args.sourceProgram), sourceProgramDataAccount = copyShell(args.sourceProgramData);
  const pool = copyShell(args.pool), baseMint = copyShell(args.baseMint), quoteMint = copyShell(args.quoteMint);
  const baseVault = copyShell(args.baseVault), quoteVault = copyShell(args.quoteVault);
  const programId = profile.programId;
  if (clock.executable || !clock.address.equals(SYSVAR_CLOCK_ID) || !clock.owner.equals(CLOCK_SYSVAR_OWNER) || clock.data.length !== 40) invalid();
  const clockView = new DataView(clock.data.buffer, clock.data.byteOffset, clock.data.byteLength);
  const clockSlot = clockView.getBigUint64(0, true), clockUnixTs = clockView.getBigInt64(32, true);
  if (clockSlot !== args.contextSlot || clockUnixTs < 0n) invalid();
  const mimirAccounts = [registryAccount, feedConfigAccount, sourcingPlanAccount, feedTwapAccount,
    feedSnapshotAccount, sourceConfigAccount, sourceRingAccount];
  if (mimirAccounts.some((account) => account.executable || !account.owner.equals(programId))) invalid();
  if (registryAccount.data.length !== ORACLE_REGISTRY_HEADER_LEN || feedConfigAccount.data.length !== FEED_CONFIG_V1_HEADER_LEN ||
      sourcingPlanAccount.data.length !== SOURCING_PLAN_HEADER_LEN || feedTwapAccount.data.length !== FEED_TWAP_HEADER_LEN ||
      feedSnapshotAccount.data.length !== FEED_SNAPSHOT_MIN_HEADER_LEN || sourceConfigAccount.data.length !== SOURCE_CONFIG_HEADER_LEN ||
      sourceRingAccount.data.length !== SOURCE_RING_V1_HEADER_LEN) invalid();

  const feedConfig = decodeLifecycleFeedConfigHeader(feedConfigAccount.data);
  const registry = decodeOracleRegistryHeader(registryAccount.data);
  const sourcingPlan = decodeLifecycleSourcingPlanHeader(sourcingPlanAccount.data);
  const sourceConfig = decodeSourceConfigHeader(sourceConfigAccount.data);
  if (!storedReadBytesEqual(feedConfig.feedId, expectedFeedId) || !storedReadBytesEqual(sourcingPlan.feedId, expectedFeedId) ||
      !storedReadBytesEqual(sourceConfig.feedId, expectedFeedId) || feedConfig.lifecycleState !== FeedLifecycleState.Active ||
      registry.status !== RegistryStatus.Active || sourcingPlan.status !== 0 || sourceConfig.status !== SourceStatus.Active ||
      sourceConfig.sourceIndex !== 0 || sourceConfig.adapterType !== SourceAdapterType.MeteoraDammV2 ||
      sourceConfig.direction !== SourceDirection.QuotePerBase || feedConfig.minSourceCount !== 1 || feedConfig.minVenueCount !== 1 ||
      feedConfig.minCorrelationGroupCount !== 1 || sourcingPlan.minSources !== 1 || sourcingPlan.minVenues !== 1 ||
      sourcingPlan.minCorrelationGroups !== 1 || sourcingPlan.hashSchemeVersion !== PLAN_HASH_SCHEME_MERKLE_V1 ||
      sourcingPlan.ringVersion !== 1 || sourcingPlan.adapterMask !== (1n << BigInt(SourceAdapterType.MeteoraDammV2)) ||
      !storedReadBytesEqual(computeLifecycleSourcingPlanHash(sourcingPlan), sourcingPlan.planHash) ||
      !storedReadBytesEqual(feedConfig.baseMint, sourcingPlan.baseMint) || !storedReadBytesEqual(feedConfig.quoteMint, sourcingPlan.quoteMint) ||
      !storedReadBytesEqual(feedConfig.baseMint, sourceConfig.baseMint) || !storedReadBytesEqual(feedConfig.quoteMint, sourceConfig.quoteMint) ||
      !storedReadBytesEqual(feedConfig.sourceSetHash, sourcingPlan.sourceSetHash) ||
      !storedReadBytesEqual(feedConfig.anchorPolicyHash, sourcingPlan.anchorPolicyHash) ||
      feedConfig.priceExponent !== sourcingPlan.priceExponent || feedConfig.registryEpoch !== registry.registryEpoch ||
      feedConfig.feedConfigRevision === 0n || sourceConfig.sourceConfigRevision === 0n || sourceConfig.sourceSetRevision === 0n ||
      sourceConfig.venueGroup === UNKNOWN_CORRELATED_DOMAIN || sourceConfig.routeCorrelationGroup === UNKNOWN_CORRELATED_DOMAIN ||
      sourceConfig.maxSourceWeightBps === 0 || sourceConfig.maxSourceWeightBps > 10_000) invalid();
  verifyRegistryAdapterVersionPolicy(registry);
  if (!registrySupportsAdapterVersion(registry, sourceConfig.adapterType, sourceConfig.adapterVersion)) invalid();
  verifySourceConfigHeader(sourceConfig, expectedFeedId, 0);
  if (!storedReadBytesEqual(computeLifecycleSourceSetRoot(expectedFeedId, [sourceConfig]), sourcingPlan.sourceSetHash)) invalid();

  const [feedConfigPda, feedConfigBump] = findFeedConfigPda(expectedFeedId, programId);
  const [snapshotPda] = findFeedSnapshotPda(expectedFeedId, programId);
  const [registryPda, registryBump] = findOracleRegistryPda(0, programId);
  const [planPda, planBump] = findSourcingPlanPda(expectedFeedId, sourcingPlan.planId, sourcingPlan.planVersion, programId);
  const twapVersion = new DataView(feedTwapAccount.data.buffer, feedTwapAccount.data.byteOffset, feedTwapAccount.data.byteLength)
    .getUint16(TWAP_OFFSETS.twapVersion, true);
  const [twapPda, twapBump] = findFeedTwapPda(expectedFeedId, twapVersion, programId);
  const [sourceConfigPda, sourceConfigBump] = findSourceConfigPda(expectedFeedId, 0, programId);
  const [sourceRingPda, sourceRingBump] = findSourceRingPda(expectedFeedId, 0, 1, programId);
  const [sourceTemporalModulePda] = findSourceTemporalPda(expectedFeedId, 0, 1, programId);
  const moduleUninitialized = !sourceTemporalModuleAccount.executable && sourceTemporalModuleAccount.data.length === 0 &&
    sourceTemporalModuleAccount.owner.equals(SYSTEM_ACCOUNT_OWNER);
  if (!sourceTemporalModuleAccount.address.equals(sourceTemporalModulePda) || sourceTemporalModuleAccount.executable ||
      !(moduleUninitialized || sourceTemporalModuleAccount.owner.equals(programId) &&
        sourceTemporalModuleAccount.data.length === SOURCE_TEMPORAL_MODULE_V1_LEN)) invalid();
  const generationSupported = sourceProgramAccount.address.equals(DAMM_PROGRAM_ID) &&
    sourceProgramDataAccount.address.equals(DAMM_PROGRAMDATA_ID) &&
    sourceProgramAccount.owner.equals(UPGRADEABLE_LOADER_ID) && sourceProgramAccount.executable &&
    sourceProgramAccount.data.length === 36 && new DataView(sourceProgramAccount.data.buffer,
      sourceProgramAccount.data.byteOffset, sourceProgramAccount.data.byteLength).getUint32(0, true) === 2 &&
    storedReadBytesEqual(sourceProgramAccount.data.subarray(4, 36), sourceProgramDataAccount.address.toBytes()) &&
    sourceProgramDataAccount.owner.equals(UPGRADEABLE_LOADER_ID) && !sourceProgramDataAccount.executable &&
    sourceProgramDataAccount.data.length >= 45 &&
    new DataView(sourceProgramDataAccount.data.buffer, sourceProgramDataAccount.data.byteOffset,
      sourceProgramDataAccount.data.byteLength).getUint32(0, true) === 3 &&
    new DataView(sourceProgramDataAccount.data.buffer, sourceProgramDataAccount.data.byteOffset,
      sourceProgramDataAccount.data.byteLength).getBigUint64(4, true) === mimirExecutableGenerationPins(profile.cluster).damm[2] &&
    sourceProgramDataAccount.data[12]! <= 1 &&
    (sourceProgramDataAccount.data[12] !== 0 || sourceProgramDataAccount.data.subarray(13, 45).every((byte) => byte === 0)) &&
    (sourceProgramDataAccount.data[12] !== 1 || sourceProgramDataAccount.data.subarray(13, 45).some(Boolean));
  if (!feedConfigAccount.address.equals(feedConfigPda) || feedConfig.bump !== feedConfigBump ||
      !feedSnapshotAccount.address.equals(snapshotPda) || !registryAccount.address.equals(registryPda) || registry.bump !== registryBump ||
      !sourcingPlanAccount.address.equals(planPda) || sourcingPlan.bump !== planBump ||
      !feedTwapAccount.address.equals(twapPda) || !storedReadBytesEqual(sourcingPlan.twapState, twapPda.toBytes()) ||
      !sourceConfigAccount.address.equals(sourceConfigPda) || sourceConfig.bump !== sourceConfigBump ||
      !sourceRingAccount.address.equals(sourceRingPda) || !storedReadBytesEqual(feedConfig.defaultSourcingPlan, planPda.toBytes())) invalid();

  let sourceRing: SourceObservationRingV1Header | SourceObservationRingHeader;
  let temporalModule: SourceTemporalModuleV1 | null = null;
  let tail: DammOnlyBIntervalTailV1 | null = null;
  const ringIsSentinel = sourceRingAccount.data.length === SOURCE_RING_V1_HEADER_LEN &&
    sourceRingAccount.data[RING_OFFSETS.status] === SourceStatus.Paused;
  if (ringIsSentinel) {
    sourceRing = decodeMimirBrowserSourceRingV1Sentinel(sourceRingAccount.data, {
      feedId: expectedFeedId, sourceIndex: 0, adapterType: sourceConfig.adapterType,
      sourceConfigRevision: sourceConfig.sourceConfigRevision, sourceSetRevision: sourceConfig.sourceSetRevision,
      sourceConfig: sourceConfigPda.toBytes(), poolOrMarket: sourceConfig.poolOrMarket,
      selectedPlanHash: sourcingPlan.planHash, bump: sourceRingBump,
      sourceWeightBps: sourceConfig.maxSourceWeightBps, routeCorrelationGroup: sourceConfig.routeCorrelationGroup,
    });
  } else {
    const decodedRing = decodeSourceObservationRingV1Header(sourceRingAccount.data);
    sourceRing = decodedRing;
    if (decodedRing.bump !== sourceRingBump || decodedRing.status !== SourceStatus.Active ||
        decodedRing.observationKind !== ObservationKind.Spot || (decodedRing.windowFlags & 1) === 0 ||
        (decodedRing.windowFlags & 2) !== 0 || !storedReadBytesEqual(decodedRing.feedId, expectedFeedId) ||
        decodedRing.sourceIndex !== 0 || decodedRing.ringVersion !== 1 || decodedRing.adapterType !== sourceConfig.adapterType ||
        !storedReadBytesEqual(decodedRing.selectedPlanHash, sourcingPlan.planHash) ||
        !storedReadBytesEqual(decodedRing.sourceConfig, sourceConfigPda.toBytes()) ||
        !storedReadBytesEqual(decodedRing.poolOrMarket, sourceConfig.poolOrMarket) ||
        decodedRing.sourceConfigRevision !== sourceConfig.sourceConfigRevision || decodedRing.sourceSetRevision !== sourceConfig.sourceSetRevision ||
        decodedRing.sourceWeightBps !== sourceConfig.maxSourceWeightBps ||
        decodedRing.routeCorrelationGroup !== sourceConfig.routeCorrelationGroup || decodedRing.newestSlot > clockSlot ||
        decodedRing.oldestSlot > clockSlot || decodedRing.lastActivitySlot > clockSlot ||
        decodedRing.completedEndSlot > clockSlot || decodedRing.completedActivitySlot > clockSlot) invalid();
    if (sourceTemporalModuleAccount.data.length === SOURCE_TEMPORAL_MODULE_V1_LEN) {
      temporalModule = decodeSourceTemporalModuleV1(sourceTemporalModuleAccount.data, decodedRing);
      tail = temporalModule.dammOnlyBTail;
    }
  }

  const snapshotView = new DataView(feedSnapshotAccount.data.buffer, feedSnapshotAccount.data.byteOffset,
    feedSnapshotAccount.data.byteLength);
  const snapshotRevision = snapshotView.getBigUint64(OFFSETS.snapshotRevision, true);
  let snapshot: FeedSnapshotHeader | null = null;
  if (snapshotRevision === 0n) {
    decodeLifecycleFeedSnapshotSentinel(feedSnapshotAccount.data, {
      feedId: expectedFeedId, feedConfig: feedConfigPda.toBuffer(), registryEpoch: feedConfig.registryEpoch,
      riskTier: sourcingPlan.riskTier, planProfile: sourcingPlan.profile, priceExponent: feedConfig.priceExponent,
      sourcingPlanId: sourcingPlan.planId, sourcingPlanVersion: sourcingPlan.planVersion,
      sourcingPlanHash: sourcingPlan.planHash, anchorPolicyHash: sourcingPlan.anchorPolicyHash,
      nativeExceptionHash: feedConfig.nativeExceptionHash,
    });
  } else {
    snapshot = decodeFeedSnapshotHeader(feedSnapshotAccount.data);
    if (!storedReadBytesEqual(snapshot.feedId, expectedFeedId) || !storedReadBytesEqual(snapshot.feedConfig, feedConfigPda.toBytes()) ||
        snapshot.snapshotRevision !== snapshotRevision || snapshot.snapshotSlot > clockSlot || snapshot.spotSlot > clockSlot ||
        snapshot.oldestSourceObservedSlot > clockSlot || snapshot.oldestSourceActivitySlot > clockSlot ||
        snapshot.twapShortEndSlot > clockSlot || snapshot.twapMediumEndSlot > clockSlot || snapshot.twapLongEndSlot > clockSlot ||
        snapshot.snapshotUnixTs < 0n || snapshot.snapshotUnixTs > clockUnixTs) invalid();
  }
  const twapRevision = new DataView(feedTwapAccount.data.buffer, feedTwapAccount.data.byteOffset,
    feedTwapAccount.data.byteLength).getBigUint64(TWAP_OFFSETS.revision, true);
  let twap: FeedTwapStateHeader | LifecycleFeedTwapSentinel;
  if (twapRevision === 0n) {
    twap = decodeLifecycleFeedTwapSentinel(feedTwapAccount.data, {
      feedId: expectedFeedId, twapVersion, selectedPlanHash: sourcingPlan.planHash, bump: twapBump,
    });
  } else {
    twap = decodeFeedTwapStateHeader(feedTwapAccount.data);
    if (!storedReadBytesEqual(twap.feedId, expectedFeedId) || twap.twapVersion !== twapVersion ||
        twap.bump !== twapBump || twap.sourceActivitySlotMin > clockSlot || twap.shortEndSlot > clockSlot ||
        twap.mediumEndSlot > clockSlot || twap.longEndSlot > clockSlot) invalid();
  }
  const twapMatchesCurrent = twapRevision === 0n
    ? !("sourceTableCount" in twap) && twap.revision === 0n && twap.status === 2 &&
      storedReadBytesEqual(twap.feedId, expectedFeedId) && twap.twapVersion === twapVersion &&
      storedReadBytesEqual(twap.selectedPlanHash, sourcingPlan.planHash) && snapshot !== null &&
      snapshot.snapshotSource === SnapshotSource.AtomicLite && snapshot.snapshotRevision > 0n &&
      snapshot.spotSlot > 0n && snapshot.oldestSourceObservedSlot === snapshot.spotSlot &&
      snapshot.oldestSourceActivitySlot === 0n && snapshot.twapShortEndSlot === 0n &&
      snapshot.twapMediumEndSlot === 0n && snapshot.twapLongEndSlot === 0n
    : "sourceTableCount" in twap && twap.status === 0 &&
      storedReadBytesEqual(twap.selectedPlanHash, sourcingPlan.planHash) &&
      storedReadBytesEqual(twap.correlationMaskHash, sourcingPlan.sourceSetHash) &&
      twap.sourceSetRevision === sourceConfig.sourceSetRevision && twap.sourceMask === 1n && twap.effectiveSourceCount === 1 &&
      twap.sourceTableCount === 1 && twap.sourceCapEntries.length === 1 && twap.sourceCapEntries[0]?.sourceIndex === 0 &&
      twap.sourceCapEntries[0]?.sourceSetRevision === sourceConfig.sourceSetRevision &&
      twap.sourceCapEntries[0]?.weightBps === sourceConfig.maxSourceWeightBps &&
      twap.sourceCapEntries[0]?.routeCorrelationGroup === sourceConfig.routeCorrelationGroup;
  if (tail && (tail.lastObservationUnixTs > clockUnixTs || tail.anchor.slot > clockSlot || tail.anchor.unixTs > clockUnixTs ||
      (tail.pendingAnchor !== null && (tail.pendingAnchor.slot > clockSlot || tail.pendingAnchor.unixTs > clockUnixTs)) ||
      (tail.publication !== null && (tail.publication.endSlot > clockSlot || tail.publication.endUnixTs > clockUnixTs)))) invalid();

  const descriptors = mimirBetaCaptureScanDescriptors().filter((descriptor) => descriptor.family === "meteora-damm-v2");
  if (descriptors.length !== 1) invalid();
  const descriptor = descriptors[0]!;
  if (!storedReadKey(sourceConfig.programId).equals(new PublicKey(descriptor.programId)) ||
      !storedReadKey(sourceConfig.poolOrMarket).equals(pool.address)) invalid();
  const capturePair = { baseMint: address(storedReadKey(sourceConfig.baseMint).toBase58()),
    quoteMint: address(storedReadKey(sourceConfig.quoteMint).toBase58()) };
  const captureContext = { observedSlot: args.contextSlot, observedUnixTimestamp: clockUnixTs };
  const capturePool = { address: address(pool.address.toBase58()), owner: address(pool.owner.toBase58()),
    executable: pool.executable, data: pool.data };
  const capturePlan = deriveMimirBetaCaptureReadPlan({ descriptor, primary: capturePool, pair: capturePair, context: captureContext });
  if (capturePlan.pool !== pool.address.toBase58() || capturePlan.baseMint !== capturePair.baseMint ||
      capturePlan.quoteMint !== capturePair.quoteMint || capturePlan.baseVault !== storedReadKey(sourceConfig.baseVault).toBase58() ||
      capturePlan.quoteVault !== storedReadKey(sourceConfig.quoteVault).toBase58()) invalid();

  const supportedReadVariant = sourceConfig.adapterVersion === 0 &&
    storedReadKey(sourceConfig.tokenProgram).equals(CANONICAL_SPL_TOKEN_PROGRAM_ID);
  let spot: MimirDammOnlyBStoredReadV1["spot"] = null;
  let currentContextHash: Buffer | null = null;
  if (supportedReadVariant) {
    const captureAccount = (shell: MimirNativeCpmmPreloadedAccount) => ({ address: address(shell.address.toBase58()),
      owner: address(shell.owner.toBase58()), executable: shell.executable, data: shell.data });
    const candidate = await decodeMimirBetaCaptureCandidate({
      descriptor, pair: capturePair, context: captureContext, expectedPlan: capturePlan,
      accounts: [pool, baseMint, quoteMint, baseVault, quoteVault].map(captureAccount),
    });
    if (candidate.family !== "meteora-damm-v2" || candidate.programId !== descriptor.programId ||
        candidate.pool !== pool.address.toBase58() || candidate.baseMint !== capturePair.baseMint ||
        candidate.quoteMint !== capturePair.quoteMint || candidate.baseVault !== capturePlan.baseVault ||
        candidate.quoteVault !== capturePlan.quoteVault || candidate.tokenProgramId !== storedReadKey(sourceConfig.tokenProgram).toBase58() ||
        candidate.vaultAuthority !== storedReadKey(sourceConfig.vaultAuthority).toBase58() ||
        candidate.adapterVersion !== sourceConfig.adapterVersion || baseMint.data.length < 82 || quoteMint.data.length < 82 ||
        baseMint.data[44] !== feedConfig.baseDecimals || quoteMint.data[44] !== feedConfig.quoteDecimals) invalid();
    const baseIsA = storedReadKey(pool.data.subarray(descriptor.mintAOffset, descriptor.mintAOffset + 32))
      .equals(storedReadKey(sourceConfig.baseMint));
    const poolView = new DataView(pool.data.buffer, pool.data.byteOffset, pool.data.byteLength);
    const readU128At = (offset: number) => poolView.getBigUint64(offset, true) | (poolView.getBigUint64(offset + 8, true) << 64n);
    const rawPrice = squareQ64ToX64(readU128At(456));
    const priceX64 = baseIsA
      ? normalizedDirectQ64PriceX64(rawPrice, feedConfig.baseDecimals, feedConfig.quoteDecimals)
      : normalizedInverseQ64PriceX64(rawPrice, feedConfig.baseDecimals, feedConfig.quoteDecimals);
    deriveMimirOracleSnapshotPriceFromX64({ priceX64, priceExponent: feedConfig.priceExponent,
      expectedPriceExponent: sourcingPlan.priceExponent });
    currentContextHash = storedReadContextHash({ source: sourceConfig, feedConfig,
      selectedPlanHash: sourcingPlan.planHash, sqrtMin: readU128At(424), sqrtMax: readU128At(440), poolData: pool.data, cluster: profile.cluster });
    spot = Object.freeze({ kind: "pool-spot", priceX64, observedSlot: clockSlot, observedUnixTs: clockUnixTs });
  }

  const sourceAgeLimit = Math.min(feedConfig.maxSourceActivityAgeSlots, sourcingPlan.maxSourceActivityAgeSlots);
  if (!Number.isInteger(sourceAgeLimit) || sourceAgeLimit < 1) invalid();
  const publication = snapshot === null ? null : (() => {
    const requiresRefresh = snapshot.feedConfigRevision !== feedConfig.feedConfigRevision ||
      snapshot.registryEpoch !== registry.registryEpoch || snapshot.sourcingPlanId !== sourcingPlan.planId ||
      snapshot.sourcingPlanVersion !== sourcingPlan.planVersion || !storedReadBytesEqual(snapshot.sourcingPlanHash, sourcingPlan.planHash) ||
      snapshot.riskTier !== sourcingPlan.riskTier || snapshot.planProfile !== sourcingPlan.profile ||
      snapshot.priceExponent !== feedConfig.priceExponent ||
      !storedReadBytesEqual(snapshot.anchorPolicyHash, sourcingPlan.anchorPolicyHash) ||
      !storedReadBytesEqual(snapshot.nativeExceptionHash, feedConfig.nativeExceptionHash) ||
      snapshot.sourceMask !== 1n || snapshot.sourceCount !== 1 || !twapMatchesCurrent ||
      (!ringIsSentinel && sourceRing.newestSlot > snapshot.spotSlot);
    const fresh = snapshot.status === SnapshotStatus.Fresh &&
      clockSlot - snapshot.snapshotSlot <= BigInt(feedConfig.maxSnapshotAgeSlots) && snapshot.validUntilSlot >= clockSlot;
    return Object.freeze({ snapshotRevision: snapshot.snapshotRevision, snapshotSlot: snapshot.snapshotSlot,
      snapshotUnixTs: snapshot.snapshotUnixTs, validUntilSlot: snapshot.validUntilSlot, priceX64: snapshot.priceX64,
      freshness: requiresRefresh ? "requires-refresh" as const : fresh ? "fresh" as const : "stale" as const });
  })();
  const temporalModuleCurrent = temporalModule !== null && !ringIsSentinel &&
    temporalModule.lastModuleRefreshSlot === sourceRing.newestSlot;
  const qualifiedTail = generationSupported && temporalModuleCurrent ? tail : null;
  const stored = qualifiedTail?.publication ?? null;
  const ageSeconds = stored === null ? null : clockUnixTs - stored.endUnixTs;
  const ageSlots = stored === null ? null : clockSlot - stored.endSlot;
  const qFresh = stored !== null && ageSeconds! <= 60n && ageSlots! <= BigInt(sourceAgeLimit);
  const q: MimirDammOnlyBStoredReadV1["q"] = stored === null || tail === null ? null : Object.freeze({
    lowerX64: stored.lowerX64, upperX64: stored.upperX64, startSlot: stored.startSlot, startUnixTs: stored.startUnixTs,
    endSlot: stored.endSlot, endUnixTs: stored.endUnixTs, revision: stored.revision, ageSeconds: ageSeconds!, ageSlots: ageSlots!,
    freshness: qFresh ? "fresh" : "stale", contextHash: Uint8Array.from(tail.contextHash),
  });
  const contextMismatch = tail !== null && currentContextHash !== null && !storedReadBytesEqual(currentContextHash, tail.contextHash);
  let status: MimirDammOnlyBStoredReadV1["status"];
  if (!supportedReadVariant || !generationSupported) status = "unsupported";
  else if (contextMismatch) status = "context-mismatch";
  else if (tail?.invalidated) status = "invalid-witness";
  else if (temporalModule !== null && !temporalModuleCurrent) status = "refresh-required";
  else if (stored === null) status = tail === null ? "uninitialized" :
    clockUnixTs - tail.anchor.unixTs < SOURCE_TEMPORAL_MODULE_V1.minimumSpanSeconds ? "warming" : "refresh-required";
  else if (!qFresh) status = "stale";
  else if (spot === null || spot.priceX64 < stored.lowerX64 || spot.priceX64 > stored.upperX64) status = "too-wide";
  else {
    const lowerDeviation = spot.priceX64 - stored.lowerX64;
    const upperDeviation = stored.upperX64 - spot.priceX64;
    const deviation = lowerDeviation > upperDeviation ? lowerDeviation : upperDeviation;
    const widthBps = (deviation * 10_000n + spot.priceX64 - 1n) / spot.priceX64;
    status = widthBps > BigInt(feedConfig.maxConfidenceBps) ? "too-wide" : "stored-fresh";
  }
  let remainingWarmupSeconds: bigint | null = null;
  if (tail !== null) {
    const anchor = tail.pendingAnchor ?? tail.anchor;
    const remaining = SOURCE_TEMPORAL_MODULE_V1.minimumSpanSeconds - (clockUnixTs - anchor.unixTs);
    if (stored === null) remainingWarmupSeconds = remaining > 0n ? remaining : 0n;
    else if (tail.pendingAnchor !== null && remaining > 0n) remainingWarmupSeconds = remaining;
  }
  const binding: MimirDammOnlyBStoredReadV1["binding"] = !supportedReadVariant || !generationSupported ? "unsupported" :
    contextMismatch ? "context-mismatch" : "matched";
  return Object.freeze({ scope: "mimir-damm-onlyb-stored-read-v1", authority: "advisory",
    qualification: "action-preflight-required", contextSlot: args.contextSlot, clockSlot, clockUnixTs, binding,
    sourceTemporalModule: new PublicKey(sourceTemporalModulePda.toBytes()),
    lastModuleRefreshSlot: temporalModule?.lastModuleRefreshSlot ?? null, temporalModuleCurrent, executableGenerationSupported: generationSupported,
    sourceRing: new PublicKey(sourceRingPda.toBytes()), sourceConfigRevision: sourceConfig.sourceConfigRevision,
    sourceSetRevision: sourceConfig.sourceSetRevision, selectedPlanHash: Uint8Array.from(sourcingPlan.planHash),
    q, status, remainingWarmupSeconds, spot, publication });
}

/**
 * Builds the authenticated CPMM mono-pool refresh plan from immutable current
 * account bytes. This boundary deliberately has no transport or post-state
 * input: all PDAs, proofs, metas, and revision effects are derived here.
 */
export async function buildMimirNativeCpmmLiveRefreshPlanFromPreloaded(
  args: BuildMimirNativeCpmmLiveRefreshPlanFromPreloadedArgs,
): Promise<MimirTwapLiveRefreshPlan> {
  const invalid = (): never => { throw new Error("InvalidMimirMonoPoolPreloadedCohort"); };
  const { cohort, profile, payer, expectedCpmmProgramId } = args;
  if (!Number.isInteger(args.maxObservationAgeSlots) || args.maxObservationAgeSlots <= 0 || args.maxObservationAgeSlots > 0xffff ||
      !Number.isInteger(args.maxTwapAgeSlots) || args.maxTwapAgeSlots <= 0 || args.maxTwapAgeSlots > 0xffff ||
      typeof args.contextSlot !== "bigint" || args.contextSlot < 0n ||
      typeof args.clock.slot !== "bigint" || args.clock.slot !== args.contextSlot ||
      typeof args.clock.unixTs !== "bigint" || args.clock.unixTs < 0n ||
      !(payer instanceof PublicKey) || !(expectedCpmmProgramId instanceof PublicKey) || !profile ||
      !(profile.programId instanceof PublicKey)) invalid();
  let canonicalProfile!: MimirProgramProfile;
  try {
    canonicalProfile = resolveMimirProgramProfile({ cluster: profile.cluster, programId: profile.programId });
  } catch { invalid(); }
  if (canonicalProfile.cluster !== profile.cluster || canonicalProfile.name !== profile.name ||
      !canonicalProfile.programId.equals(profile.programId)) invalid();
  const programId = profile.programId;
  const requireAccount = (
    account: MimirNativeCpmmPreloadedAccount,
    owner: PublicKey,
    lengths: readonly number[],
  ): MimirNativeCpmmPreloadedAccount => {
    if (!account || !(account.address instanceof PublicKey) || !(account.owner instanceof PublicKey) ||
        account.executable || !account.owner.equals(owner) || !lengths.includes(account.data.length)) invalid();
    return { address: new PublicKey(account.address.toBytes()), owner: new PublicKey(account.owner.toBytes()),
      executable: false, data: Uint8Array.from(account.data) };
  };
  const core = {
    feedSnapshot: requireAccount(cohort.feedSnapshot, programId, [FEED_SNAPSHOT_MIN_HEADER_LEN]),
    feedConfig: requireAccount(cohort.feedConfig, programId, [FEED_CONFIG_V1_HEADER_LEN]),
    registry: requireAccount(cohort.registry, programId, [ORACLE_REGISTRY_HEADER_LEN]),
    sourcingPlan: requireAccount(cohort.sourcingPlan, programId, [SOURCING_PLAN_HEADER_LEN]),
    feedTwap: requireAccount(cohort.feedTwap, programId, [FEED_TWAP_HEADER_LEN]),
    sourceConfig: requireAccount(cohort.sourceConfig, programId, [SOURCE_CONFIG_HEADER_LEN]),
    sourceRing: requireAccount(cohort.sourceRing, programId, [544]),
    nativePool: requireAccount(cohort.nativePool, expectedCpmmProgramId, [RAYDIUM_CPMM_POOL_STATE_LEN]),
    nativeObservationState: requireAccount(cohort.nativeObservationState, expectedCpmmProgramId, [RAYDIUM_CPMM_OBSERVATION_STATE_LEN]),
  } as const;
  let feedConfig!: LifecycleFeedConfigHeader;
  let registry!: OracleRegistryHeader;
  let sourcingPlan!: LifecycleSourcingPlanHeader;
  let sourceConfig!: SourceConfigHeader;
  let sourceRing!: SourceObservationRingV1Header;
  try {
    feedConfig = decodeLifecycleFeedConfigHeader(core.feedConfig.data);
    registry = decodeOracleRegistryHeader(core.registry.data);
    sourcingPlan = decodeLifecycleSourcingPlanHeader(core.sourcingPlan.data);
    sourceConfig = decodeSourceConfigHeader(core.sourceConfig.data);
    sourceRing = decodeMimirBrowserSourceRingV1(core.sourceRing.data);
  } catch { invalid(); }
  if (sourceConfig.adapterType !== SourceAdapterType.RaydiumCpmm || sourceConfig.sourceIndex !== 0 ||
      !expectedCpmmProgramId.equals(new PublicKey(sourceConfig.programId)) ||
      !new PublicKey(sourceConfig.tokenProgram).equals(CANONICAL_SPL_TOKEN_PROGRAM_ID) ||
      !expectedCpmmProgramId.equals(core.nativePool.owner) ||
      !expectedCpmmProgramId.equals(core.nativeObservationState.owner) ||
      feedConfig.minSourceCount !== 1 || feedConfig.minVenueCount !== 1 || feedConfig.minCorrelationGroupCount !== 1 ||
      sourcingPlan.minSources !== 1 || sourcingPlan.minVenues !== 1 || sourcingPlan.minCorrelationGroups !== 1 ||
      sourcingPlan.hashSchemeVersion !== PLAN_HASH_SCHEME_MERKLE_V1 || sourcingPlan.ringVersion !== 1 ||
      sourcingPlan.adapterMask !== (1n << BigInt(SourceAdapterType.RaydiumCpmm)) ||
      (registry.supportedAdapterMask & (1n << BigInt(SourceAdapterType.RaydiumCpmm))) === 0n ||
      registry.status !== RegistryStatus.Active || feedConfig.lifecycleState !== FeedLifecycleState.Active ||
      sourcingPlan.status !== 0 || !registrySupportsAdapterVersion(registry, sourceConfig.adapterType, sourceConfig.adapterVersion)) invalid();
  try { verifyRegistryAdapterVersionPolicy(registry); } catch { invalid(); }
  const feedId = Buffer.from(sourceConfig.feedId);
  try { verifySourceConfigHeader(sourceConfig, feedId, sourceConfig.sourceIndex); } catch { invalid(); }
  const sourcePda = findSourceConfigPda(feedId, sourceConfig.sourceIndex, programId);
  const ringPda = findSourceRingPda(feedId, sourceConfig.sourceIndex, sourcingPlan.ringVersion, programId);
  const feedPda = findFeedConfigPda(feedId, programId);
  const snapshotPda = findFeedSnapshotPda(feedId, programId);
  const registryPda = findOracleRegistryPda(0, programId);
  const planPda = findSourcingPlanPda(feedId, sourcingPlan.planId, sourcingPlan.planVersion, programId);
  const twapVersionView = new DataView(core.feedTwap.data.buffer, core.feedTwap.data.byteOffset, core.feedTwap.data.byteLength);
  const twapVersion = twapVersionView.getUint16(TWAP_OFFSETS.twapVersion, true);
  const twapPda = findFeedTwapPda(feedId, twapVersion, programId);
  const poolPda = new PublicKey(sourceConfig.poolOrMarket);
  const observationPda = findRaydiumCpmmObservationStatePda(poolPda, expectedCpmmProgramId);
  if (!core.feedSnapshot.address.equals(snapshotPda[0]) || !core.feedConfig.address.equals(feedPda[0]) ||
      !core.registry.address.equals(registryPda[0]) || !core.sourcingPlan.address.equals(planPda[0]) ||
      !core.feedTwap.address.equals(twapPda[0]) || !core.sourceConfig.address.equals(sourcePda[0]) ||
      !core.sourceRing.address.equals(ringPda[0]) || !core.nativePool.address.equals(poolPda) ||
      !core.nativeObservationState.address.equals(observationPda[0]) ||
      !new PublicKey(feedConfig.defaultSourcingPlan).equals(planPda[0]) ||
      !new PublicKey(sourcingPlan.twapState).equals(twapPda[0]) ||
      !new PublicKey(sourceRing.sourceConfig).equals(sourcePda[0])) invalid();
  if (!bytesEqual(feedConfig.feedId, feedId) || !bytesEqual(sourcingPlan.feedId, feedId) ||
      !bytesEqual(sourceConfig.feedId, feedId) || !bytesEqual(sourceRing.feedId, feedId) ||
      !bytesEqual(sourceRing.poolOrMarket, sourceConfig.poolOrMarket) ||
      !bytesEqual(sourceRing.selectedPlanHash, sourcingPlan.planHash) ||
      sourceRing.adapterType !== sourceConfig.adapterType || sourceRing.sourceIndex !== sourceConfig.sourceIndex ||
      sourceRing.ringVersion !== sourcingPlan.ringVersion || sourceRing.sourceConfigRevision !== sourceConfig.sourceConfigRevision ||
      sourceRing.sourceSetRevision !== sourceConfig.sourceSetRevision || sourceConfig.sourceSetRevision === 0n ||
      sourceRing.sourceWeightBps !== sourceConfig.maxSourceWeightBps || sourceRing.routeCorrelationGroup !== sourceConfig.routeCorrelationGroup ||
      sourceRing.sourceWeightBps === 0 || sourceRing.sourceWeightBps > 10_000 ||
      sourceConfig.venueGroup === UNKNOWN_CORRELATED_DOMAIN || sourceConfig.routeCorrelationGroup === UNKNOWN_CORRELATED_DOMAIN ||
      !bytesEqual(feedConfig.baseMint, sourcingPlan.baseMint) || !bytesEqual(feedConfig.quoteMint, sourcingPlan.quoteMint) ||
      !bytesEqual(sourceConfig.baseMint, feedConfig.baseMint) || !bytesEqual(sourceConfig.quoteMint, feedConfig.quoteMint) ||
      !bytesEqual(feedConfig.sourceSetHash, sourcingPlan.sourceSetHash) ||
      !bytesEqual(feedConfig.anchorPolicyHash, sourcingPlan.anchorPolicyHash)) invalid();
  const ringBump = ringPda[1];
  if (sourceConfig.bump !== sourcePda[1] || sourceRing.bump !== ringBump || sourceRing.status !== 0 ||
      sourceRing.observationKind !== 0 || sourceRing.newestSlot > args.clock.slot || sourceRing.completedEndSlot > args.clock.slot ||
      sourceRing.completedEndSlot === 0n || sourceRing.completedEndSlot !== sourceRing.newestSlot) invalid();
  const strictObservationAge = Math.min(args.maxObservationAgeSlots, feedConfig.maxSourceActivityAgeSlots, sourcingPlan.maxSourceActivityAgeSlots);
  const strictTwapAge = Math.min(args.maxTwapAgeSlots, feedConfig.maxSnapshotAgeSlots);
  if (strictObservationAge < 1 || strictObservationAge > 0xffff || strictTwapAge < 1 || strictTwapAge > 0xffff ||
      args.clock.slot - sourceRing.completedEndSlot > BigInt(strictObservationAge)) invalid();
  let token0IsBase!: boolean;
  try {
    verifyRefreshSourceRingHeader(sourceRing, feedId, sourceConfig.sourceIndex, sourcingPlan.ringVersion,
      sourcingPlan.planHash, args.clock.slot, strictObservationAge);
    token0IsBase = raydiumCpmmPoolToken0IsBaseForFeed(core.nativePool.data, feedConfig, sourceConfig);
    if (!bytesEqual(readRaydiumCpmmPoolObservationKey(core.nativePool.data), observationPda[0].toBytes())) invalid();
  } catch { invalid(); }
  const snapshotRevision = new DataView(core.feedSnapshot.data.buffer, core.feedSnapshot.data.byteOffset, core.feedSnapshot.data.byteLength)
    .getBigUint64(OFFSETS.snapshotRevision, true);
  const twapRevision = new DataView(core.feedTwap.data.buffer, core.feedTwap.data.byteOffset, core.feedTwap.data.byteLength)
    .getBigUint64(TWAP_OFFSETS.revision, true);
  let snapshot!: FeedSnapshotHeader | LifecycleFeedSnapshotSentinel;
  let twap!: FeedTwapStateHeader | LifecycleFeedTwapSentinel;
  try {
    snapshot = snapshotRevision === 0n
      ? decodeLifecycleFeedSnapshotSentinel(core.feedSnapshot.data, {
        feedId, feedConfig: feedPda[0].toBuffer(), registryEpoch: feedConfig.registryEpoch,
        riskTier: sourcingPlan.riskTier, planProfile: sourcingPlan.profile, priceExponent: sourcingPlan.priceExponent,
        sourcingPlanId: sourcingPlan.planId, sourcingPlanVersion: sourcingPlan.planVersion,
        sourcingPlanHash: sourcingPlan.planHash, anchorPolicyHash: sourcingPlan.anchorPolicyHash,
        nativeExceptionHash: feedConfig.nativeExceptionHash,
      })
      : decodeFeedSnapshotHeader(core.feedSnapshot.data);
    twap = twapRevision === 0n
      ? decodeLifecycleFeedTwapSentinel(core.feedTwap.data, {
        feedId, twapVersion, selectedPlanHash: sourcingPlan.planHash, bump: twapPda[1],
      })
      : decodeFeedTwapStateHeader(core.feedTwap.data);
  } catch { invalid(); }
  if (snapshotRevision === 0n) invalid();
  const currentSnapshot = snapshot as FeedSnapshotHeader;
  const currentTwap = twapRevision === 0n ? null : twap as FeedTwapStateHeader;
  if (!bytesEqual(snapshot.feedId, feedId) || !bytesEqual(twap.feedId, feedId) ||
      snapshot.snapshotRevision !== snapshotRevision || twap.revision !== twapRevision ||
      (currentSnapshot !== null && (!new PublicKey(currentSnapshot.feedConfig).equals(feedPda[0]) || currentSnapshot.sourcingPlanId !== sourcingPlan.planId ||
        currentSnapshot.sourcingPlanVersion !== sourcingPlan.planVersion || !bytesEqual(currentSnapshot.sourcingPlanHash, sourcingPlan.planHash) ||
        currentSnapshot.sourceCount !== 1 || currentSnapshot.sourceMask !== 1n || currentSnapshot.snapshotSlot > args.clock.slot || currentSnapshot.snapshotUnixTs > args.clock.unixTs)) ||
      (currentTwap !== null && (currentTwap.status !== 0 || currentTwap.twapVersion !== twapVersion ||
        !bytesEqual(currentTwap.selectedPlanHash, sourcingPlan.planHash) || !bytesEqual(currentTwap.correlationMaskHash, sourcingPlan.sourceSetHash) ||
        currentTwap.sourceSetRevision !== sourceConfig.sourceSetRevision || currentTwap.sourceActivitySlotMin > args.clock.slot))) invalid();
  const ammConfig = new PublicKey(readRaydiumCpmmPoolAmmConfig(core.nativePool.data));
  const nativeSample = extractRaydiumCpmmNativeTwapObservationSample({
    observationState: core.nativeObservationState.data, observationStateAddress: observationPda[0].toBytes(),
    expectedPoolState: poolPda.toBytes(), windowSecs: 120n, currentTimestamp: args.clock.unixTs,
    maxNativeLastUpdateAgeSecs: 60n,
  });
  const nativePriceX64 = computeRaydiumCpmmNativeTwapPriceX64({
    poolStateData: core.nativePool.data, sourceConfig, feedConfig, sample: nativeSample,
  });
  const useToken0Price = (token0IsBase && sourceConfig.direction === 1) ||
    (!token0IsBase && sourceConfig.direction === 0);
  const nativeFingerprint = computeRaydiumCpmmNativeTwapObservationFingerprint({
    observationState: observationPda[0].toBytes(), oldTimestamp: nativeSample.oldTimestamp,
    newTimestamp: nativeSample.newTimestamp, oldCumulativeToken0PriceX32: nativeSample.oldCumulativeToken0PriceX32,
    newCumulativeToken0PriceX32: nativeSample.newCumulativeToken0PriceX32,
    oldCumulativeToken1PriceX32: nativeSample.oldCumulativeToken1PriceX32,
    newCumulativeToken1PriceX32: nativeSample.newCumulativeToken1PriceX32, useToken0Price,
  });
  if (sourceRing.newestSlot === args.clock.slot && !bytesEqual(nativeFingerprint, sourceRing.lastObservationHash)) invalid();
  if (sourceRing.newestSlot === args.clock.slot && bytesEqual(nativeFingerprint, sourceRing.lastObservationHash) &&
      nativePriceX64 !== sourceRing.completedPriceX64) invalid();
  const acceptedPrice = deriveMimirOracleSnapshotPriceFromX64({
    priceX64: nativePriceX64, priceExponent: feedConfig.priceExponent, expectedPriceExponent: sourcingPlan.priceExponent,
  });
  const sourceAddress = (value: Uint8Array): Address => address(new PublicKey(value).toBase58());
  const pool = {
    eligibility: "eligible", family: "raydium-cpmm", programId: sourceAddress(sourceConfig.programId),
    pool: sourceAddress(sourceConfig.poolOrMarket), descriptorId: "preloaded-cpmm", descriptorHash: "0".repeat(64),
    readPlan: { context: { observedSlot: args.contextSlot, observedUnixTimestamp: args.clock.unixTs }, planHash: "0".repeat(64),
      descriptorId: "preloaded-cpmm", descriptorHash: "0".repeat(64), primary: sourceAddress(sourceConfig.poolOrMarket), auxiliary: [], allAddresses: [] },
    canonicalMint0: sourceAddress(sourceConfig.baseMint), canonicalMint1: sourceAddress(sourceConfig.quoteMint), canonicalPairKey: "preloaded",
    direction: "quote-per-base", baseMint: sourceAddress(sourceConfig.baseMint), quoteMint: sourceAddress(sourceConfig.quoteMint),
    baseVault: sourceAddress(sourceConfig.baseVault), quoteVault: sourceAddress(sourceConfig.quoteVault),
    minLiquidityNative: sourceConfig.minLiquidityNative, minDepthTo50BpsNative: sourceConfig.minDepthTo50BpsNative,
    observedSlot: args.contextSlot, validThroughSlot: args.contextSlot, evidenceHash: "0".repeat(64),
    creation: { adapterType: 2, adapterVersion: sourceConfig.adapterVersion as 0, bindingVariant: "direct",
      tokenProgramId: sourceAddress(sourceConfig.tokenProgram), vaultAuthority: sourceAddress(sourceConfig.vaultAuthority),
      staticAccounts: [
        { role: "base-vault", address: sourceAddress(sourceConfig.baseVault) },
        { role: "quote-vault", address: sourceAddress(sourceConfig.quoteVault) },
        { role: "pool", address: sourceAddress(sourceConfig.poolOrMarket) },
        { role: "amm-config", address: ammConfig.toBase58() },
      ], observationState: observationPda[0].toBase58() as Address,
      operatorGroup: sourceConfig.operatorGroup, liquidityOwnerGroup: sourceConfig.liquidityOwnerGroup,
      quoteAssetGroup: sourceConfig.quoteAssetGroup, bridgeOrWrapperGroup: sourceConfig.bridgeOrWrapperGroup,
      oracleSourceClass: sourceConfig.oracleSourceClass, upgradeAuthorityGroup: sourceConfig.upgradeAuthorityGroup,
    },
  } as unknown as MimirBetaEligiblePool;
  const physicalAccounts: readonly MimirBetaPhysicalAccountFact[] = [
    { address: sourceAddress(sourceConfig.baseVault), owner: sourceAddress(sourceConfig.tokenProgram), executable: false },
    { address: sourceAddress(sourceConfig.quoteVault), owner: sourceAddress(sourceConfig.tokenProgram), executable: false },
    { address: sourceAddress(sourceConfig.poolOrMarket), owner: expectedCpmmProgramId.toBase58() as Address, executable: false },
    { address: ammConfig.toBase58() as Address, owner: expectedCpmmProgramId.toBase58() as Address, executable: false },
  ];
  const authoritativeSource: MimirBetaCompactSourceArgs = {
    feedId: sourceAddress(sourceConfig.feedId), sourceIndex: sourceConfig.sourceIndex, adapterType: 2,
    direction: sourceConfig.direction as 0 | 1, adapterVersion: sourceConfig.adapterVersion as 0,
    venueGroup: sourceConfig.venueGroup, operatorGroup: sourceConfig.operatorGroup,
    liquidityOwnerGroup: sourceConfig.liquidityOwnerGroup, routeCorrelationGroup: sourceConfig.routeCorrelationGroup,
    quoteAssetGroup: sourceConfig.quoteAssetGroup, bridgeOrWrapperGroup: sourceConfig.bridgeOrWrapperGroup,
    oracleSourceClass: sourceConfig.oracleSourceClass, upgradeAuthorityGroup: sourceConfig.upgradeAuthorityGroup,
    maxSourceWeightBps: sourceConfig.maxSourceWeightBps, minLiquidityNative: sourceConfig.minLiquidityNative,
    minDepthTo50BpsNative: sourceConfig.minDepthTo50BpsNative, programId: sourceAddress(sourceConfig.programId),
    poolOrMarket: sourceAddress(sourceConfig.poolOrMarket), baseVault: sourceAddress(sourceConfig.baseVault),
    quoteVault: sourceAddress(sourceConfig.quoteVault), tokenProgram: sourceAddress(sourceConfig.tokenProgram),
    vaultAuthority: sourceAddress(sourceConfig.vaultAuthority), sourceConfigRevision: sourceConfig.sourceConfigRevision,
    sourceSetRevision: sourceConfig.sourceSetRevision,
  };
  const artifacts = await buildMimirBetaClassicSourceArtifacts({
    programId: programId.toBase58() as Address, feedId: sourceAddress(feedId),
    baseMint: sourceAddress(feedConfig.baseMint), quoteMint: sourceAddress(feedConfig.quoteMint),
    pools: [pool], physicalAccounts, authoritativeSources: [authoritativeSource], twapVersion,
  });
  const artifact = artifacts.artifacts[0]!;
  if (!bytesEqual(artifacts.sourceSetRoot, sourcingPlan.sourceSetHash) || !bytesEqual(artifacts.sourceSetRoot, feedConfig.sourceSetHash) ||
      !bytesEqual(artifacts.staticAccountsRoot, sourcingPlan.accountsHash)) invalid();
  const expected: MimirExpectedRevisionTuple = {
    expectedPrevTwapRevision: twapRevision, expectedNewTwapRevision: twapRevision + 1n,
    expectedPrevSnapshotRevision: snapshotRevision, expectedNewSnapshotRevision: snapshotRevision + 1n,
  };
  if (twapRevision >= (1n << 64n) - 1n || snapshotRevision >= (1n << 64n) - 1n) invalid();
  const ringNoop = sourceRing.newestSlot === args.clock.slot && bytesEqual(nativeFingerprint, sourceRing.lastObservationHash) &&
    nativePriceX64 === sourceRing.completedPriceX64;
  const manipulationFloor = sourceRing.completedMinDepthTo50BpsNative < sourceRing.completedMinLiquidityNative
    ? sourceRing.completedMinDepthTo50BpsNative : sourceRing.completedMinLiquidityNative;
  const sourceCap = currentTwap?.sourceCapEntries[0];
  const expectedTwapFreshnessProfile = strictObservationAge <= 1 ? FreshnessProfile.Hot1 :
    strictObservationAge <= 2 ? FreshnessProfile.Fast2 : FreshnessProfile.Safe5;
  const authenticatedDuration = sourcingPlan.hashSchemeVersion === PLAN_HASH_SCHEME_MERKLE_V1 &&
    (sourceRing.windowFlags & 2) !== 0;
  const expectedUnknownActivitySourceMask = authenticatedDuration ? 0n : 1n;
  const expectedTwapSourceActivitySlot = authenticatedDuration ? sourceRing.newestSlot : sourceRing.lastActivitySlot;
  const expectedTwapMaxConfidenceBps = sourceRing.completedMaxConfidenceBps;
  const expectedTwapMaxDispersionBps = 0;
  const expectedSourceWeightBps = 10_000;
  const confidenceDelta = (sourceRing.completedPriceX64 * BigInt(expectedTwapMaxConfidenceBps) + 9_999n) / 10_000n;
  const expectedPriceLowerX64 = sourceRing.completedPriceX64 - confidenceDelta;
  const expectedPriceUpperX64 = sourceRing.completedPriceX64 + confidenceDelta;
  if (expectedPriceLowerX64 <= 0n || expectedPriceUpperX64 > (1n << 128n) - 1n) invalid();
  const twapNoop = currentTwap !== null && ringNoop && sourceCap !== undefined &&
    currentTwap.status === 0 && currentTwap.twapVersion === twapVersion &&
    currentTwap.bump === twapPda[1] &&
    currentTwap.freshnessProfile === expectedTwapFreshnessProfile &&
    currentTwap.unknownActivitySourceMask === expectedUnknownActivitySourceMask &&
    currentTwap.sourceMask === 1n && currentTwap.attackerSourceMask === 1n && currentTwap.coverageRatioBps === 10_000 &&
    currentTwap.shortEndSlot === sourceRing.completedEndSlot && currentTwap.mediumEndSlot === sourceRing.completedEndSlot &&
    currentTwap.longEndSlot === sourceRing.completedEndSlot && currentTwap.twapShortX64 === sourceRing.completedPriceX64 &&
    currentTwap.twapMediumX64 === sourceRing.completedPriceX64 && currentTwap.twapLongX64 === sourceRing.completedPriceX64 &&
    currentTwap.sanityMinDepthTo50BpsWindow === sourceRing.completedMinDepthTo50BpsNative &&
    currentTwap.sanityFeeLossFloorWindow === manipulationFloor && currentTwap.sourceActivitySlotMin === sourceRing.completedEndSlot &&
    currentTwap.attackerSetEconLossFloorWindowNative === sourceRing.completedMinEconLossFloorNative &&
    currentTwap.attackerSetCapitalRequiredFloorWindowNative === sourceRing.completedMinCapitalRequiredFloorNative &&
    currentTwap.sourceActivitySlotMin === expectedTwapSourceActivitySlot &&
    currentTwap.maxConfidenceBps === expectedTwapMaxConfidenceBps && currentTwap.maxDispersionBps === expectedTwapMaxDispersionBps &&
    bytesEqual(currentTwap.selectedPlanHash, sourcingPlan.planHash) &&
    bytesEqual(currentTwap.correlationMaskHash, sourcingPlan.sourceSetHash) &&
    currentTwap.sourceSetRevision === sourceRing.sourceSetRevision &&
    currentTwap.attackerSetWeightBps === expectedSourceWeightBps && currentTwap.attackerSetSourceCount === 1 && currentTwap.effectiveSourceCount === 1 &&
    currentTwap.capModelFlags === sourceRing.completedCapModelFlags && currentTwap.econLossBandBps === sourceRing.econLossBandBps &&
    currentTwap.sourceTableCount === 1 && sourceCap.sourceIndex === sourceConfig.sourceIndex &&
    sourceCap.flags === ((sourceRing.completedCapModelFlags & 0xff) | 1) && sourceCap.weightBps === expectedSourceWeightBps &&
    sourceCap.routeCorrelationGroup === sourceRing.routeCorrelationGroup &&
    sourceCap.econLossFloorNative === sourceRing.completedMinEconLossFloorNative &&
    sourceCap.capitalRequiredFloorNative === sourceRing.completedMinCapitalRequiredFloorNative &&
    sourceCap.sourceSetRevision === sourceRing.sourceSetRevision;
  const expectedRiskTier = Math.min(RiskTier.TierC, feedConfig.riskTier, sourcingPlan.riskTier);
  if (expectedRiskTier < RiskTier.TierC || expectedRiskTier > RiskTier.TierA) invalid();
  const expectedRouteabilityStatus = expectedRiskTier === RiskTier.TierA ? RouteabilityStatus.TierA :
    expectedRiskTier === RiskTier.TierB ? RouteabilityStatus.TierB : RouteabilityStatus.TierC;
  const expectedAnchorProvider = expectedRiskTier === RiskTier.TierA ? AnchorProvider.NativeOnlyException : AnchorProvider.None;
  const expectedAnchorStatus = expectedRiskTier === RiskTier.TierA ? AnchorStatus.Ok : AnchorStatus.Missing;
  const expectedSafetyFactor = expectedRiskTier === RiskTier.TierA ? 6 : expectedRiskTier === RiskTier.TierB ? 8 : 10;
  const bandCapitalNotional = (sourceRing.completedMinCapitalRequiredFloorNative * 10_000n) /
    BigInt(sourceRing.econLossBandBps) / BigInt(expectedSafetyFactor);
  const snapshotNoop = twapNoop && currentSnapshot.status === 0 &&
    currentSnapshot.snapshotSource === SnapshotSource.Deep &&
    currentSnapshot.snapshotSlot <= args.clock.slot &&
    currentSnapshot.snapshotUnixTs <= args.clock.unixTs && currentSnapshot.validUntilSlot >= args.clock.slot &&
    currentSnapshot.feedConfigRevision === feedConfig.feedConfigRevision && currentSnapshot.registryEpoch === feedConfig.registryEpoch &&
    currentSnapshot.routeabilityStatus === expectedRouteabilityStatus && currentSnapshot.riskTier === expectedRiskTier &&
    currentSnapshot.sourceCount === 1 && currentSnapshot.venueCount === 1 && currentSnapshot.correlationGroupCount === 1 &&
    currentSnapshot.sourceMask === 1n && currentSnapshot.attackerSourceMask === 1n && currentSnapshot.coverageRatioBps === 10_000 &&
    currentSnapshot.priceX64 === sourceRing.completedPriceX64 && currentSnapshot.priceLowerX64 === expectedPriceLowerX64 &&
    currentSnapshot.priceUpperX64 === expectedPriceUpperX64 && currentSnapshot.twapShortEndSlot === sourceRing.completedEndSlot &&
    currentSnapshot.twapMediumEndSlot === sourceRing.completedEndSlot && currentSnapshot.twapLongEndSlot === sourceRing.completedEndSlot &&
    currentSnapshot.attackerSetFeeLossFloorMirror === sourceRing.completedMinEconLossFloorNative &&
    currentSnapshot.bandCapitalNotional === bandCapitalNotional && currentSnapshot.capModelVersion === CAP_MODEL_VERSION_V2 &&
    currentSnapshot.capModelFlags === currentTwap!.capModelFlags &&
    bytesEqual(currentSnapshot.capModelHash, CAP_MODEL_HASH_V2) && currentSnapshot.capTierSafetyFactor === expectedSafetyFactor &&
    currentSnapshot.planProfile === sourcingPlan.profile && currentSnapshot.priceExponent === feedConfig.priceExponent &&
    currentSnapshot.freshnessProfile === expectedTwapFreshnessProfile && currentSnapshot.confidenceBps === expectedTwapMaxConfidenceBps &&
    currentSnapshot.dispersionBps === expectedTwapMaxDispersionBps && currentSnapshot.anchorProvider === expectedAnchorProvider &&
    currentSnapshot.anchorStatus === expectedAnchorStatus &&
    currentSnapshot.econLossBandBps === sourceRing.econLossBandBps &&
    currentSnapshot.oldestSourceActivitySlot === expectedTwapSourceActivitySlot &&
    bytesEqual(currentSnapshot.anchorPolicyHash, feedConfig.anchorPolicyHash) &&
    bytesEqual(currentSnapshot.nativeExceptionHash, feedConfig.nativeExceptionHash) &&
    currentSnapshot.econLossBandBps === currentTwap!.econLossBandBps &&
    currentSnapshot.attackerSetWeightBps === currentTwap!.attackerSetWeightBps &&
    currentSnapshot.attackerSetSourceCount === currentTwap!.attackerSetSourceCount &&
    currentSnapshot.effectiveSourceCount === currentTwap!.effectiveSourceCount &&
    currentSnapshot.attackerSetEconLossFloorNative === sourceRing.completedMinEconLossFloorNative &&
    currentSnapshot.attackerSetCapitalRequiredFloorNative === sourceRing.completedMinCapitalRequiredFloorNative &&
    bytesEqual(currentSnapshot.sourcingPlanHash, sourcingPlan.planHash);
  const actualExpected: MimirExpectedRevisionTuple = {
    ...expected,
    expectedNewTwapRevision: twapNoop ? twapRevision : expected.expectedNewTwapRevision,
    expectedNewSnapshotRevision: snapshotNoop ? snapshotRevision : expected.expectedNewSnapshotRevision,
  };
  const first = createRefreshSourceRingV1Instruction({
    payer, sourceRing: core.sourceRing.address, sourceConfig: core.sourceConfig.address,
    feedConfig: core.feedConfig.address, sourcingPlan: core.sourcingPlan.address, registry: core.registry.address,
    adapterType: SourceAdapterType.RaydiumCpmm, adapterVersion: sourceConfig.adapterVersion,
    adapterAccounts: [new PublicKey(sourceConfig.baseVault), new PublicKey(sourceConfig.quoteVault), poolPda, ammConfig, observationPda[0]],
    refresh: { feedId, sourceIndex: sourceConfig.sourceIndex, ringVersion: 1, minSlotGap: 1,
      expectedSourceConfigRevision: sourceConfig.sourceConfigRevision, expectedSourceSetRevision: sourceConfig.sourceSetRevision,
      expectedPrevNewestSlot: sourceRing.newestSlot, expectedPlanHash: sourcingPlan.planHash },
    membershipProof: { sourceSetSiblings: artifact.sourceRootProof, accountsSiblings: artifact.accountRootProof }, programId,
  });
  const second = createRefreshFeedTwapFromRingsAndSnapshotInstruction({
    snapshot: core.feedSnapshot.address, feedConfig: core.feedConfig.address, registry: core.registry.address,
    sourcingPlan: core.sourcingPlan.address, feedTwap: core.feedTwap.address,
    sourceConfigs: [core.sourceConfig.address], sourceRings: [core.sourceRing.address],
    refresh: { twapPolicy: { expectedFeedId: feedId, twapVersion, maxObservationAgeSlots: strictObservationAge,
      minSourceCount: 1, expectedPrevRevision: expected.expectedPrevTwapRevision, expectedNewRevision: expected.expectedNewTwapRevision },
      maxTwapAgeSlots: strictTwapAge, expectedPrevSnapshotRevision: expected.expectedPrevSnapshotRevision,
      expectedNewSnapshotRevision: expected.expectedNewSnapshotRevision, sourceCount: 1 }, programId,
  });
  const policy: MimirLiveRefreshPolicy = { maxObservationAgeSlots: strictObservationAge, maxSnapshotAgeSlots: strictTwapAge,
    minSourceCount: 1, priceExponent: sourcingPlan.priceExponent };
  const bridge = bridgeFromExpected({ behavior: snapshotNoop ? "current" : "advance", expected: actualExpected, snapshot: currentSnapshot,
    clock: args.clock, policy, acceptedPrice });
  const sourceActivitySlot = ringNoop ? sourceRing.completedEndSlot : args.clock.slot;
  const nativeDescriptor: MimirNativeMonoPoolRefreshDescriptor = {
    adapterType: 2, sourceIndex: sourceConfig.sourceIndex, sourceRing: core.sourceRing.address,
    pool: poolPda, observationState: observationPda[0], baseVault: new PublicKey(sourceConfig.baseVault),
    quoteVault: new PublicKey(sourceConfig.quoteVault), ammConfig, dlmmBinArrays: [],
  };
  const publicPlan = cloneAuthorityGraph<MimirTwapLiveRefreshPlan>({
    profile, feedId,
    accounts: { feedSnapshotPda: core.feedSnapshot.address, feedConfigPda: core.feedConfig.address,
      oracleRegistryPda: core.registry.address, sourcingPlanPda: core.sourcingPlan.address, feedTwapPda: core.feedTwap.address,
      sourceAccounts: [{ sourceIndex: sourceConfig.sourceIndex, sourceConfigPda: core.sourceConfig.address, sourceRingPda: core.sourceRing.address }],
      nativeObservationStatePda: observationPda[0] },
    liveBeforeBuild: { snapshot: currentSnapshot, feedConfig, registry, sourcingPlan, twap, sourceConfigs: [sourceConfig], sourceRings: [sourceRing],
      fetchedSlot: args.contextSlot, clockSlot: args.clock.slot, clockUnixTs: args.clock.unixTs },
    expected, instructions: [first, second], instructionRoles: ["native-cpmm-twap", "rings-and-snapshot"], bridge,
    proof: { mode: "native-cpmm-twap", revisionBehavior: "advance", mimirRefreshInstructionOffset: 0,
      mimirReadInstructionOffset: 1, proofDescriptor: "native-cpmm-twap+rings-and-snapshot",
      validUntilSlot: snapshotNoop ? currentSnapshot.validUntilSlot : args.clock.slot + BigInt(feedConfig.maxSnapshotAgeSlots), sourceActivitySlot,
      actualPostRevisions: { twapRevision: actualExpected.expectedNewTwapRevision,
        snapshotRevision: actualExpected.expectedNewSnapshotRevision } },
  });
  const authority = cloneAuthorityGraph<AuthenticatedMimirTwapLiveRefreshPlanV1>({
    authorityVersion: MIMIR_LIVE_REFRESH_AUTHORITY_VERSION, profile, feedId,
    builderVersions: { registryVersion: 0, sourcingPlanId: sourcingPlan.planId, sourcingPlanVersion: sourcingPlan.planVersion,
      twapVersion, sourceRingVersion: 1 }, accounts: publicPlan.accounts, liveBeforeBuild: publicPlan.liveBeforeBuild,
    expected, instructions: [first, second], instructionRoles: publicPlan.instructionRoles, proof: publicPlan.proof,
    payer, native: nativeDescriptor,
  });
  liveRefreshPlanAuthorities.set(publicPlan, authority);
  return publicPlan;
}

function buildMimirNativeMonoPoolLiveRefreshPlanFromEvidence(
  args: BuildMimirNativeMonoPoolLiveRefreshPlanFromEvidenceArgs,
): MimirTwapLiveRefreshPlan {
  const { cohort: evidence } = args;
  if (!Number.isInteger(args.maxObservationAgeSlots) || args.maxObservationAgeSlots <= 0 || args.maxObservationAgeSlots > 0xffff ||
      !Number.isInteger(args.maxTwapAgeSlots) || args.maxTwapAgeSlots <= 0 || args.maxTwapAgeSlots > 0xffff ||
      typeof args.clock.slot !== "bigint" || args.clock.slot < 0n ||
      typeof args.clock.unixTs !== "bigint" || args.clock.unixTs < 0n ||
      !args.payer.equals(new PublicKey(evidence.payer))) {
    throw new Error("InvalidMimirMonoPoolRefreshReadBundle");
  }
  if (evidence.clock.address !== SYSVAR_CLOCK_ID.toBase58() || evidence.clock.executable ||
      evidence.clock.owner !== "Sysvar1111111111111111111111111111111111111" || evidence.clock.data.length !== 40) {
    throw new Error("InvalidMimirMonoPoolRefreshReadBundle");
  }
  const suppliedClock = new DataView(evidence.clock.data.buffer, evidence.clock.data.byteOffset, evidence.clock.data.byteLength);
  if (suppliedClock.getBigUint64(0, true) !== args.clock.slot || suppliedClock.getBigInt64(32, true) !== args.clock.unixTs ||
      args.clock.slot !== evidence.simulationContextSlot) {
    throw new Error("InvalidMimirMonoPoolRefreshReadBundle");
  }
  const key = (value: string) => new PublicKey(value);
  if (evidence.instructions.length !== 2 || args.profile === undefined ||
      !args.profile.programId.equals(key(evidence.programId))) {
    throw new Error("InvalidMimirMonoPoolRefreshReadBundle");
  }
  const instruction = (value: typeof evidence.instructions[number]) => new TransactionInstruction({
    programId: key(value.programAddress), data: Buffer.from(value.data),
    keys: value.accounts.map((account) => ({ pubkey: key(account.address),
      isSigner: account.isSigner, isWritable: account.isWritable })),
  });
  const account = (value: typeof evidence.feedConfig) => ({ owner: key(value.owner), data: Uint8Array.from(value.data) });
  const instructions = evidence.instructions.map(instruction) as [TransactionInstruction, TransactionInstruction];
  const verified = verifyMimirMonoPoolRefreshReadBundle({
    programId: key(evidence.programId), instructions,
    expected: {
      payer: args.payer, feedId: evidence.feedId, twapVersion: evidence.twapVersion,
      simulationContextSlot: evidence.simulationContextSlot,
      sourceSetSiblings: evidence.sourceSetSiblings, accountsSiblings: evidence.accountsSiblings,
      accounts: {
        feedSnapshot: key(evidence.accounts.feedSnapshot), feedConfig: key(evidence.accounts.feedConfig),
        registry: key(evidence.accounts.registry), sourcingPlan: key(evidence.accounts.sourcingPlan),
        feedTwap: key(evidence.accounts.feedTwap), sourceConfig: key(evidence.accounts.sourceConfig),
        sourceRing: key(evidence.accounts.sourceRing), baseVault: key(evidence.accounts.baseVault),
        quoteVault: key(evidence.accounts.quoteVault), poolOrMarket: key(evidence.accounts.poolOrMarket),
        observationState: key(evidence.accounts.observationState!),
        ...(evidence.accounts.ammConfig === undefined ? {} : { ammConfig: key(evidence.accounts.ammConfig) }),
        ...(evidence.accounts.dlmmBinArrays === undefined ? {} : {
          dlmmBinArrays: evidence.accounts.dlmmBinArrays.map(key),
        }),
      },
      previous: { snapshot: account(evidence.previous.snapshot), twap: account(evidence.previous.twap),
        sourceRing: account(evidence.previous.sourceRing) },
      post: { snapshot: account(evidence.post.snapshot), twap: account(evidence.post.twap),
        sourceRing: account(evidence.post.sourceRing) },
      feedConfig: account(evidence.feedConfig), sourcingPlan: account(evidence.sourcingPlan),
      sourceConfig: account(evidence.sourceConfig), registry: account(evidence.registry),
      pool: account(evidence.pool), observation: account(evidence.observation!),
      ...(evidence.token2022MintAccount === undefined ? {} : {
        token2022MintAccount: { ...account(evidence.token2022MintAccount),
          address: key(evidence.token2022MintAccount.address), executable: evidence.token2022MintAccount.executable },
      }),
      ...(evidence.token2022SelectedVaultAccount === undefined ? {} : {
        token2022SelectedVaultAccount: { ...account(evidence.token2022SelectedVaultAccount),
          address: key(evidence.token2022SelectedVaultAccount.address), executable: evidence.token2022SelectedVaultAccount.executable },
      }),
      clock: { data: Uint8Array.from(evidence.clock.data) },
    },
  });

  const feedId = Buffer.from(evidence.feedId);
  const profile = args.profile;
  const snapshot = decodeFeedSnapshotHeader(evidence.previous.snapshot.data);
  const postSnapshot = decodeFeedSnapshotHeader(evidence.post.snapshot.data);
  const feedConfig = decodeLifecycleFeedConfigHeader(evidence.feedConfig.data);
  const registry = decodeOracleRegistryHeader(evidence.registry.data);
  const sourcingPlan = decodeSourcingPlanHeader(evidence.sourcingPlan.data);
  const twap = verified.previousTwapRevision === 0n
    ? decodeLifecycleFeedTwapSentinel(evidence.previous.twap.data, {
      feedId, twapVersion: evidence.twapVersion, selectedPlanHash: sourcingPlan.planHash,
      bump: findFeedTwapPda(feedId, evidence.twapVersion, profile.programId)[1],
    })
    : decodeFeedTwapStateHeader(evidence.previous.twap.data);
  const postTwap = decodeFeedTwapStateHeader(evidence.post.twap.data);
  const sourceConfig = decodeSourceConfigHeader(evidence.sourceConfig.data);
  const sourceRing = decodeMimirBrowserSourceRingV1(evidence.previous.sourceRing.data);
  const postSourceRing = decodeMimirBrowserSourceRingV1(evidence.post.sourceRing.data);
  const adapterType = sourceConfig.adapterType;
  if (adapterType !== SourceAdapterType.RaydiumClmm && adapterType !== SourceAdapterType.RaydiumCpmm &&
      adapterType !== SourceAdapterType.MeteoraDlmm) {
    throw new Error("InvalidMimirMonoPoolRefreshReadBundle");
  }
  const mode: MimirNativeMonoPoolRefreshMode = adapterType === SourceAdapterType.RaydiumClmm
    ? "native-raydium-clmm-twap" : adapterType === SourceAdapterType.RaydiumCpmm
      ? "native-cpmm-twap" : "native-dlmm-twap";
  const ammConfig = evidence.accounts.ammConfig === undefined ? null : key(evidence.accounts.ammConfig);
  const dlmmBinArrays = (evidence.accounts.dlmmBinArrays ?? []).map(key);
  if (((adapterType === SourceAdapterType.RaydiumClmm || adapterType === SourceAdapterType.RaydiumCpmm) &&
       (!ammConfig || dlmmBinArrays.length !== 0)) ||
      (adapterType === SourceAdapterType.MeteoraDlmm && (ammConfig !== null || (dlmmBinArrays.length !== 1 && dlmmBinArrays.length !== 3)))) {
    throw new Error("InvalidMimirMonoPoolRefreshReadBundle");
  }
  const clockState = args.clock;
  if (postSnapshot.snapshotSlot > clockState.slot || postSnapshot.validUntilSlot < clockState.slot ||
      postSnapshot.snapshotUnixTs > clockState.unixTs || postSourceRing.completedEndSlot !== postTwap.sourceActivitySlotMin) {
    throw new Error("InvalidMimirMonoPoolRefreshReadBundle");
  }
  const expected: MimirExpectedRevisionTuple = {
    expectedPrevTwapRevision: verified.previousTwapRevision,
    expectedNewTwapRevision: verified.nextTwapRevision,
    expectedPrevSnapshotRevision: verified.previousSnapshotRevision,
    expectedNewSnapshotRevision: verified.nextSnapshotRevision,
  };
  const sourceAccounts = [{ sourceIndex: verified.sourceIndex, sourceConfigPda: key(evidence.accounts.sourceConfig),
    sourceRingPda: verified.sourceRing }];
  const native: MimirNativeMonoPoolRefreshDescriptor = {
    adapterType, sourceIndex: verified.sourceIndex, sourceRing: verified.sourceRing,
    pool: verified.poolOrMarket, observationState: verified.observationState,
    baseVault: key(evidence.accounts.baseVault), quoteVault: key(evidence.accounts.quoteVault),
    ammConfig, dlmmBinArrays,
  };
  const acceptedPrice = deriveMimirOracleSnapshotPriceFromX64({
    priceX64: postSnapshot.priceX64, priceExponent: postSnapshot.priceExponent,
    expectedPriceExponent: sourcingPlan.priceExponent,
  });
  const actualExpected = { ...expected, expectedNewTwapRevision: verified.actualTwapRevision,
    expectedNewSnapshotRevision: verified.actualSnapshotRevision };
  const policyView = new DataView(instructions[1]!.data.buffer, instructions[1]!.data.byteOffset, instructions[1]!.data.byteLength);
  if (policyView.getUint16(35, true) !== args.maxObservationAgeSlots ||
      policyView.getUint16(54, true) !== args.maxTwapAgeSlots) {
    throw new Error("InvalidMimirMonoPoolRefreshReadBundle");
  }
  const bridge = bridgeFromExpected({ behavior: "current", expected: actualExpected, snapshot: postSnapshot, clock: clockState,
    policy: { maxObservationAgeSlots: args.maxObservationAgeSlots, maxSnapshotAgeSlots: args.maxTwapAgeSlots,
      minSourceCount: 1, priceExponent: sourcingPlan.priceExponent },
    acceptedPrice });
  const publicPlan = cloneAuthorityGraph<MimirTwapLiveRefreshPlan>({
    profile, feedId,
    accounts: { feedSnapshotPda: key(evidence.accounts.feedSnapshot), feedConfigPda: key(evidence.accounts.feedConfig),
      oracleRegistryPda: key(evidence.accounts.registry), sourcingPlanPda: key(evidence.accounts.sourcingPlan),
      feedTwapPda: key(evidence.accounts.feedTwap), sourceAccounts,
      nativeObservationStatePda: verified.observationState },
    liveBeforeBuild: { snapshot, feedConfig, registry, sourcingPlan, twap, sourceConfigs: [sourceConfig],
      sourceRings: [sourceRing], fetchedSlot: evidence.simulationContextSlot, clockSlot: clockState.slot, clockUnixTs: clockState.unixTs },
    liveAfterSimulation: { snapshot: postSnapshot, feedConfig, registry, sourcingPlan, twap: postTwap,
      sourceConfigs: [sourceConfig], sourceRings: [postSourceRing], fetchedSlot: evidence.simulationContextSlot,
      clockSlot: clockState.slot, clockUnixTs: clockState.unixTs },
    expected, instructions, instructionRoles: [mode, "rings-and-snapshot"], bridge,
    proof: { mode, revisionBehavior: "advance", mimirRefreshInstructionOffset: 0, mimirReadInstructionOffset: 1,
      proofDescriptor: `${mode}+rings-and-snapshot`, validUntilSlot: postSnapshot.validUntilSlot,
      sourceActivitySlot: postSourceRing.completedEndSlot,
      actualPostRevisions: { twapRevision: verified.actualTwapRevision,
        snapshotRevision: verified.actualSnapshotRevision } },
  });
  const authority = cloneAuthorityGraph<AuthenticatedMimirTwapLiveRefreshPlanV1>({
    authorityVersion: MIMIR_LIVE_REFRESH_AUTHORITY_VERSION, profile, feedId,
    builderVersions: { registryVersion: 0, sourcingPlanId: sourcingPlan.planId,
      sourcingPlanVersion: sourcingPlan.planVersion, twapVersion: evidence.twapVersion,
      sourceRingVersion: sourceRing.ringVersion },
    accounts: publicPlan.accounts, liveBeforeBuild: publicPlan.liveBeforeBuild,
    liveAfterSimulation: publicPlan.liveAfterSimulation, expected,
    instructions, instructionRoles: publicPlan.instructionRoles, proof: publicPlan.proof,
    payer: args.payer, native,
  });
  liveRefreshPlanAuthorities.set(publicPlan, authority);
  return publicPlan;
}

export interface BuildMimirExistingFeedLiveRefreshEnvelopeArgs extends MimirPlanningReuse {
  readonly connection: Connection;
  readonly profile: MimirProgramProfile;
  readonly payer: PublicKey;
  readonly commitment?: "confirmed" | "finalized";
  readonly feeds: readonly Readonly<{
    feedId: Uint8Array;
    proofRequirement?: "damm-onlyb-interval-v1" | "cpmm-quiet-interval-v2" | "mixed-bounded-v1";
    nativeOpeningMode?: "prepared" | "execution";
    /** Mixed feeds: refuse a plan whose predicted F1 record bit (@186) is not set. */
    requireFrontierRecordEligible?: boolean;
    strongOnlyB?: boolean;
  }>[];
  readonly signal?: AbortSignal;
  readonly onDiagnostics?: (diagnostics: MimirExistingFeedLiveRefreshDiagnostics) => void;
}

export interface MimirExistingFeedLiveRefreshDiagnostics {
  readonly refreshDeadline: Readonly<{ validUntilSlot: bigint; validBeforeUnixTs: bigint | null }>;
  readonly stageMs: Readonly<{ derive: number; discover: number; cohort: number; plans: number; total: number }>;
  readonly rpcCalls: number;
  readonly simulations: number;
  readonly accountsRead: number;
  readonly simulatedPostAccounts: number;
}

export interface MimirExistingFeedLiveRefreshEnvelope<TPlan extends MimirLiveRefreshPlan | MimirMixedDegradedRefreshPlanV1 = MimirLiveRefreshPlan | MimirMixedDegradedRefreshPlanV1> {
  readonly plans: readonly TPlan[];
  readonly clock: Readonly<{
    address: PublicKey;
    owner: PublicKey;
    executable: false;
    data: Uint8Array;
  }>;
}

/** Prepares the [tag 77 refresh + tag 83 kind 9] publish bundle; throws MimirMixedBoundedWarmingError with refresh-only instructions until ready. */
export async function prepareMimirSampledPublish(args: Omit<BuildMimirExistingFeedLiveRefreshEnvelopeArgs, "feeds" | "commitment"> &
  Readonly<{ feedId: Uint8Array }>): Promise<MimirMixedBoundedLiveRefreshPlanV1> {
  const { feedId, ...rest } = args;
  const plan = (await buildMimirExistingFeedLiveRefreshEnvelope({ ...rest, commitment: "confirmed",
    feeds: [{ feedId, proofRequirement: "mixed-bounded-v1" }] })).plans[0] as MimirMixedBoundedLiveRefreshPlanV1;
  if (!("mixedBounded" in plan) || plan.mixedBounded.sampledDepthFloorNative === null ||
      !plan.mixedBounded.sourceKinds.includes(9)) {
    if (!("mixedBounded" in plan) || plan.mixedBounded.pointFloorBudgetNative === null || !plan.mixedBounded.sourceKinds.includes(10)) {
      throw new Error("MimirSampledPublishRequiresReadyKind9");
    }
  }
  return plan;
}

function instrumentEnvelopeConnection(connection: Connection, signal: AbortSignal | undefined) {
  const counts = { rpcCalls: 0, simulations: 0, accountsRead: 0, simulatedPostAccounts: 0 };
  const raw = connection as Connection & { _rpcRequest(method: string, args: readonly unknown[]): Promise<unknown> };
  const instrumented = Object.create(connection) as typeof raw;
  instrumented._rpcRequest = (method, params) => {
    signal?.throwIfAborted();
    counts.rpcCalls += 1;
    if (method === "getMultipleAccounts") counts.accountsRead += (params[0] as readonly unknown[]).length;
    else if (method === "getAccountInfo") counts.accountsRead += 1;
    else if (method === "simulateTransaction") {
      counts.simulations += 1;
      counts.simulatedPostAccounts += (params[1] as { accounts?: { addresses?: readonly unknown[] } } | undefined)?.accounts?.addresses?.length ?? 0;
    }
    return raw._rpcRequest(method, params);
  };
  return { connection: instrumented as Connection, counts };
}

function web3AccountRpcValue(account: AccountInfo<Buffer> | null): unknown {
  return account === null ? null : {
    data: new Uint8Array(account.data.buffer, account.data.byteOffset, account.data.byteLength),
    executable: account.executable,
    lamports: account.lamports,
    owner: account.owner.toBase58(),
    rentEpoch: account.rentEpoch,
  };
}

function safeRpcSlot(value: bigint | undefined): number | undefined {
  if (value === undefined) return undefined;
  const slot = Number(value);
  if (!Number.isSafeInteger(slot) || slot < 0) throw new Error("MimirRpcSlotOutOfRange");
  return slot;
}

function createConnectionPlanningRpc(connection: Connection): MimirBetaPlanningRpc {
  const raw = connection as Connection & {
    _rpcRequest(method: string, args: readonly unknown[]): Promise<Readonly<{ result?: unknown; error?: { message?: string } }>>;
  };
  const rpcResult = async (method: string, args: readonly unknown[]) => {
    if (typeof raw._rpcRequest !== "function") throw new Error("MimirConnectionTransportUnavailable");
    const response = await raw._rpcRequest(method, args);
    if (response.error || response.result === undefined) throw new Error(response.error?.message ?? `${method} failed`);
    return response.result;
  };
  return {
    getAccountInfo(key, config) {
      return { send: async () => {
        const value = config as { commitment?: Commitment; minContextSlot?: bigint };
        const response = await connection.getAccountInfoAndContext(new PublicKey(key), {
          commitment: value.commitment, minContextSlot: safeRpcSlot(value.minContextSlot),
        });
        return { context: { slot: response.context.slot }, value: web3AccountRpcValue(response.value) };
      } };
    },
    getMultipleAccounts(keys, config) {
      return { send: async () => {
        const value = config as { commitment?: Commitment; minContextSlot?: bigint; dataSlice?: { offset: number; length: number } };
        const response = await connection.getMultipleAccountsInfoAndContext(keys.map((key) => new PublicKey(key)), {
          commitment: value.commitment, minContextSlot: safeRpcSlot(value.minContextSlot), dataSlice: value.dataSlice,
        });
        return { context: { slot: response.context.slot }, value: response.value.map(web3AccountRpcValue) };
      } };
    },
    getLatestBlockhash(config) {
      return { send: async () => ({ value: await connection.getLatestBlockhash(config.commitment) }) };
    },
    simulateTransaction(wire, config) {
      return { send: () => rpcResult("simulateTransaction", [wire, {
        ...config,
        ...(config.minContextSlot === undefined ? {} : { minContextSlot: safeRpcSlot(config.minContextSlot) }),
      }]) };
    },
  };
}

async function deriveExistingFeedPlanArgs(
  connection: Connection,
  profile: MimirProgramProfile,
  payer: PublicKey,
  input: BuildMimirExistingFeedLiveRefreshEnvelopeArgs["feeds"][number],
  commitment: "confirmed" | "finalized",
): Promise<Readonly<{ args: MimirLiveRefreshPlanArgs & {
  readonly mode: "rings-and-snapshot";
  readonly initialSourceIndices?: undefined;
}; nativeSource: SourceConfigHeader | null; multiSources: readonly SourceConfigHeader[]; mixed: boolean }>> {
  if (input.proofRequirement !== undefined && input.proofRequirement !== "damm-onlyb-interval-v1" &&
      input.proofRequirement !== "cpmm-quiet-interval-v2" && input.proofRequirement !== "mixed-bounded-v1") {
    throw new Error("MimirMonoPoolProofRequirementUnsupported");
  }
  const feedId = Buffer.from(input.feedId);
  if (feedId.length !== 32) throw new Error("MimirFeedIdMustBe32Bytes");
  const feedKey = findFeedConfigPda(feedId, profile.programId)[0];
  const compositeKey = findCompositeFeedConfigPda(feedId, profile.programId)[0];
  const configuredKeys = Array.from({ length: 5 }, (_, index) => findSourceConfigPda(feedId, index, profile.programId)[0]);
  const [feedInfo, composite, ...configuredInfos] = await connection.getMultipleAccountsInfo([feedKey, compositeKey, ...configuredKeys], commitment);
  if (feedInfo === null) {
    if (composite !== null && composite.owner.equals(profile.programId)) {
      throw new MimirExistingFeedIsCompositeError(Uint8Array.from(feedId), compositeKey,
        findCompositeSnapshotPda(feedId, profile.programId)[0]);
    }
  }
  const feedAccount = requireAccount("FeedConfig", feedKey, feedInfo, profile.programId,
    [FEED_CONFIG_V1_HEADER_LEN]);
  const feed = decodeLifecycleFeedConfigHeader(feedAccount.data);
  const planKey = new PublicKey(feed.defaultSourcingPlan);
  const planAccount = requireAccount("SourcingPlan", planKey,
    await connection.getAccountInfo(planKey, commitment), profile.programId, SOURCING_PLAN_HEADER_LEN);
  const plan = decodeLifecycleSourcingPlanHeader(planAccount.data);
  const twapKey = new PublicKey(plan.twapState);
  const twapAccount = requireAccount("FeedTwap", twapKey,
    await connection.getAccountInfo(twapKey, commitment), profile.programId, FEED_TWAP_HEADER_LEN);
  const twapView = new DataView(twapAccount.data.buffer, twapAccount.data.byteOffset, twapAccount.data.byteLength);
  const twapVersion = twapView.getUint16(TWAP_OFFSETS.twapVersion, true);
  const [canonicalTwapKey, canonicalTwapBump] = findFeedTwapPda(feedId, twapVersion, profile.programId);
  if (!twapKey.equals(canonicalTwapKey)) throw new Error("MimirLiveRefreshTwapPdaMismatch");
  const twap = twapView.getBigUint64(TWAP_OFFSETS.revision, true) === 0n
    ? decodeLifecycleFeedTwapSentinel(twapAccount.data, {
      feedId, twapVersion, selectedPlanHash: plan.planHash, bump: canonicalTwapBump,
    })
    : decodeFeedTwapStateHeader(twapAccount.data);
  let nativeSource: SourceConfigHeader | null = null, mixed = input.proofRequirement === "mixed-bounded-v1";
  const multiSources: SourceConfigHeader[] = [];
  const configured = configuredInfos.flatMap((account, index) => {
    if (account === null) return [];
    const source = decodeSourceConfigHeader(requireExactAccount("SourceConfig", configuredKeys[index]!, account,
      profile.programId, [SOURCE_CONFIG_HEADER_LEN]).data);
    verifySourceConfigHeader(source, feedId, index);
    return [source];
  });
  if (configured.length < plan.minSources || configured.some((source, index) => source.sourceIndex !== index)) {
    throw new Error("MimirExistingFeedConfiguredSourceSetMismatch");
  }
  if (input.proofRequirement === "mixed-bounded-v1") {
    multiSources.push(...configured);
  } else if (configured.length === 1) {
    const sourceKey = findSourceConfigPda(feedId, 0, profile.programId)[0];
    const sourceAccount = requireAccount("SourceConfig", sourceKey,
      await connection.getAccountInfo(sourceKey, commitment), profile.programId, SOURCE_CONFIG_HEADER_LEN);
    const source = decodeSourceConfigHeader(sourceAccount.data);
    if (!Buffer.from(source.feedId).equals(feedId)) throw new Error("MimirLiveRefreshFeedIdMismatch");
    const dammOnlyBRequested = input.proofRequirement === "damm-onlyb-interval-v1";
    const cpmmQuietRequested = input.proofRequirement === "cpmm-quiet-interval-v2";
    if (dammOnlyBRequested && (feed.minSourceCount !== 1 || source.sourceIndex !== 0 ||
        source.adapterType !== SourceAdapterType.MeteoraDammV2)) {
      throw new Error("MimirDammOnlyBIntervalRequirementNeedsSingleDammV2Source");
    }
    if (cpmmQuietRequested && (feed.minSourceCount !== 1 || source.sourceIndex !== 0 ||
        source.adapterType !== SourceAdapterType.RaydiumCpmm || source.adapterVersion !== 0)) {
      throw new Error("MimirCpmmQuietIntervalRequirementNeedsSingleCpmmSource");
    }
    if (dammOnlyBRequested || cpmmQuietRequested) {
      const registryKey = findOracleRegistryPda(0, profile.programId)[0];
      const registryAccount = requireAccount("OracleRegistry", registryKey,
        await connection.getAccountInfo(registryKey, commitment), profile.programId, ORACLE_REGISTRY_HEADER_LEN);
      const registry = decodeOracleRegistryHeader(registryAccount.data);
      if (registry.status !== RegistryStatus.Active || !registrySupportsAdapterVersion(registry, source.adapterType, source.adapterVersion)) {
        if (cpmmQuietRequested) throw new MimirCpmmQuietIntervalUnavailableError({ feedId, reason: "unsupported" });
        throw new MimirDammOnlyBIntervalUnavailableError({ feedId, reason: "unsupported" });
      }
    }
    if (source.adapterType === SourceAdapterType.RaydiumClmm || source.adapterType === SourceAdapterType.RaydiumCpmm ||
        source.adapterType === SourceAdapterType.MeteoraDlmm || dammOnlyBRequested || cpmmQuietRequested) {
      nativeSource = source;
    } else if (twap.revision === 0n) {
      multiSources.push(...configured);
      mixed = true;
    }
  } else if (input.proofRequirement !== undefined) {
    throw new Error(input.proofRequirement === "cpmm-quiet-interval-v2"
      ? "MimirCpmmQuietIntervalRequirementNeedsSingleCpmmSource"
      : "MimirDammOnlyBIntervalRequirementNeedsSingleDammV2Source");
  } else {
    multiSources.push(...configured);
  }
  return { args: {
    connection, profile, payer, feedId, registryVersion: 0,
    sourcingPlanId: plan.planId, sourcingPlanVersion: plan.planVersion,
    twapVersion: twap.twapVersion, sourceRingVersion: plan.ringVersion,
    mode: "rings-and-snapshot", revisionBehavior: "advance",
    policy: {
      maxObservationAgeSlots: plan.maxSourceActivityAgeSlots,
      maxSnapshotAgeSlots: feed.maxSnapshotAgeSlots,
      minSourceCount: feed.minSourceCount,
      minVenueCount: feed.minVenueCount,
      minCorrelationGroupCount: feed.minCorrelationGroupCount,
      priceExponent: feed.priceExponent,
    },
    commitment,
  }, nativeSource, multiSources, mixed };
}

function clockContextOf(clock: AccountInfo<Buffer> | null, contextSlot: number): string {
  if (!clock || clock.executable || !clock.owner.equals(CLOCK_SYSVAR_OWNER) || clock.data.length !== 40) throw new Error("MimirClockAccountInvalid");
  const view = new DataView(clock.data.buffer, clock.data.byteOffset, clock.data.byteLength);
  const slot = view.getBigUint64(0, true); const unixTimestamp = view.getBigInt64(32, true);
  if (slot !== BigInt(contextSlot) || unixTimestamp < 0n) throw new Error("MimirClockAccountInvalid");
  return canonicalJson({ slot, unixTimestamp });
}

async function clockContext(connection: Connection, commitment: "confirmed" | "finalized"): Promise<string> {
  const response = await connection.getAccountInfoAndContext(SYSVAR_CLOCK_ID, { commitment });
  return clockContextOf(response.value, response.context.slot);
}

/** Discovery that only revalidates the exact pools already bound to the feed's sources, index by index. */
function exactExistingPoolDiscovery(discovered: readonly Awaited<ReturnType<typeof discoverExactExistingPool>>[]): MimirBetaPoolDiscovery {
  return {
    listPoolSources: async () => { throw new Error("MimirExistingFeedDiscoveryIsExactOnly"); },
    searchSpotPools: async () => { throw new Error("MimirExistingFeedDiscoveryIsExactOnly"); },
    revalidateSelectedPools: async ({ pools, minContextSlot }) => {
      const results = await Promise.all(pools.map((pool, index) => {
        const entry = discovered[index];
        if (!entry || entry.pool !== pool) throw new Error("MimirExistingPoolAuthorityMismatch");
        return entry.discovery.revalidateSelectedPools(canonicalJson({ pools: [pool], minContextSlot } as never));
      }));
      return { slot: results.reduce((slot, result) => result.slot > slot ? result.slot : slot, 0n), pools, freshPools: results.map((result) => result.freshPools[0]!) };
    },
  };
}

export async function discoverExactExistingPool(
  connection: Connection,
  profile: MimirProgramProfile,
  source: SourceConfigHeader,
  commitment: "confirmed" | "finalized",
  batch?: Readonly<{ accounts: ReadonlyMap<string, AccountInfo<Buffer> | null>; context: string; fresh: () => Promise<string> }>,
): Promise<Readonly<{ pool: MimirBetaEligiblePool; discovery: MimirBetaInjectedPoolDiscovery }>> {
  const family = ({ [SourceAdapterType.OrcaWhirlpool]: "orca-whirlpool", [SourceAdapterType.RaydiumClmm]: "raydium-clmm",
    [SourceAdapterType.RaydiumCpmm]: "raydium-cpmm", [SourceAdapterType.MeteoraDlmm]: "meteora-dlmm",
    [SourceAdapterType.MeteoraDammV2]: "meteora-damm-v2", [SourceAdapterType.RaydiumAmmV4]: "raydium-amm-v4",
    [SourceAdapterType.PumpSwap]: "pumpswap" } as Partial<Record<number, string>>)[source.adapterType];
  if (!family) throw new Error("MimirExistingNativeFeedRequiresOneAuthenticatedSource");
  const pool = new PublicKey(source.poolOrMarket);
  const program = new PublicKey(source.programId);
  const descriptors = mimirBetaCaptureScanDescriptors(profile.cluster === "mainnet" ? "mainnet-beta" : profile.cluster).filter((entry) => entry.family === family);
  if (descriptors.length === 0) throw new Error(`MimirSourceFamilyUnavailableOnCluster:${family}:${profile.cluster}`);
  const serializedLayouts = canonicalJson(descriptors.map(mimirBetaCapturePoolCoreLayout).map((layout) =>
    Object.fromEntries(Object.entries(layout).filter(([, value]) => value !== undefined))) as never);
  const accountAt = async (key: PublicKey) => {
    const account = batch ? batch.accounts.get(key.toBase58()) ?? null : await connection.getAccountInfo(key, commitment);
    if (!account) throw new Error(`MimirExistingPoolAccountMissing:${key.toBase58()}`);
    return account;
  };
  let first = batch?.context;
  const discovery = createInjectedPoolDiscovery({
    cluster: profile.cluster === "mainnet" ? "mainnet-beta" : profile.cluster,
    evidenceTtlSlots: 32n,
    maxScanResultsPerFamily: 1,
    sources: [{
      layouts: serializedLayouts,
      loadProgram: async () => canonicalJson({ executable: (await accountAt(program)).executable }),
      scan: async () => {
        const account = await accountAt(pool);
        return canonicalJson([{ address: address(pool.toBase58()), owner: address(account.owner.toBase58()),
          data: Uint8Array.from(account.data) }] as never);
      },
    }],
    getContext: async () => {
      if (!batch) return clockContext(connection, commitment);
      const context = first ?? await batch.fresh();
      first = undefined;
      return context;
    },
    loadCapturePlanAccounts: async ({ minContextSlot, plans }) => {
      const keys = [...new Set(plans.flatMap((entry) => [...entry.addresses]))];
      const response = await getMultipleAccountsInfoAndContextChunked(connection, keys.map((key) => new PublicKey(key)), {
        commitment, minContextSlot: safeRpcSlot(minContextSlot),
      });
      return canonicalJson({ contextSlot: BigInt(response.context.slot), accounts: response.value.flatMap((account, index) =>
        account ? [{ address: keys[index]!, owner: address(account.owner.toBase58()), executable: account.executable,
          data: Uint8Array.from(account.data) }] : []) } as never);
    },
  });
  const result = await discovery.searchSpotPools(canonicalJson({ baseMint: address(new PublicKey(source.baseMint).toBase58()),
    quoteMint: address(new PublicKey(source.quoteMint).toBase58()), query: pool.toBase58(), maxPools: 1 }));
  const matches = result.recommendedPools.filter((entry) => entry.pool === pool.toBase58());
  if (matches.length !== 1) throw new Error("MimirExistingPoolAuthorityMismatch");
  return Object.freeze({ pool: matches[0]!, discovery });
}

/** Verify the complete canonical 512-byte publication, including zero scalar endpoints and reserved bytes. */
/** @internal */
export function verifyMixedSnapshotBytes(data: Uint8Array, projection: MimirMixedBoundedProjectionV1, input: {
  feedId: Uint8Array; feedConfig: FeedConfigHeader; sourcingPlan: SourcingPlanHeader; feedConfigPda: PublicKey;
  sourceConfigs: readonly SourceConfigHeader[]; postRings: readonly SourceObservationRingV1Header[];
  clock: { slot: bigint; unixTs: bigint }; revision: bigint; maxObservationAgeSlots: number;
  frontier?: (spotSlot: bigint) => { block: Uint8Array; floor: bigint };
}): void {
  const { feedConfig: feed, sourcingPlan: plan, clock } = input;
  const selected = projection.selectedSourceIndices.map(index => ({ source: input.sourceConfigs[index]!, ring: input.postRings[index]! }));
  if (!selected.length) throw new Error("InvalidMimirMixedSnapshot");
  const venueCount = new Set(selected.map(row => row.source.venueGroup).filter(value => value !== 0xffff)).size;
  const correlationGroupCount = new Set(selected.map(row => row.source.routeCorrelationGroup).filter(value => value !== 0xffff)).size;
  const riskTier = Math.min(feed.riskTier, plan.riskTier,
    selected.length >= 4 && venueCount >= 3 && correlationGroupCount >= 3 && projection.confidenceBps <= 100 &&
      projection.dispersionBps <= 100 && feed.nativeExceptionHash.some(Boolean) ? 3 : selected.length >= 3 && venueCount >= 2 && correlationGroupCount >= 2 &&
      projection.confidenceBps <= 250 && projection.dispersionBps <= 250 ? 2 : 1);
  const point = projection.pointFloorBudgetNative !== null;
  const source6 = point || projection.sampledDepthFloorNative !== null;
  if (!source6 && riskTier === 3 && !feed.nativeExceptionHash.some(Boolean)) throw new Error("InvalidMimirMixedAnchorPolicy");
  const safety = riskTier === 3 ? 6 : riskTier === 2 ? 8 : 10;
  const age = Math.min(input.maxObservationAgeSlots, feed.maxSourceActivityAgeSlots, plan.maxSourceActivityAgeSlots);
  const expected = Buffer.alloc(512); expected.set(Buffer.from("MIMIRSNP")); expected.writeUInt16LE(512, OFFSETS.headerLen);
  const bytes = (offset: number, value: Uint8Array) => expected.set(value, offset);
  const u8 = (offset: number, value: number) => { expected[offset] = value; };
  const u16 = (offset: number, value: number) => expected.writeUInt16LE(value, offset);
  const u64 = (offset: number, value: bigint) => expected.writeBigUInt64LE(value, offset);
  const u128 = (offset: number, value: bigint) => { if (value < 0n || value >= 1n << 128n) throw new Error("InvalidMimirMixedSnapshot");
    u64(offset, value & ((1n << 64n) - 1n)); u64(offset + 8, value >> 64n); };
  bytes(OFFSETS.feedId, input.feedId); bytes(OFFSETS.feedConfig, input.feedConfigPda.toBytes());
  u64(OFFSETS.registryEpoch, feed.registryEpoch); u64(OFFSETS.feedConfigRevision, feed.feedConfigRevision);
  u64(OFFSETS.snapshotRevision, input.revision); u8(OFFSETS.routeabilityStatus, source6 ? 4 : riskTier); u8(OFFSETS.riskTier, source6 ? 0 : riskTier);
  u8(OFFSETS.snapshotSource, point ? 7 : source6 ? 6 : 5); u8(OFFSETS.freshnessProfile, age <= 1 ? 1 : age <= 2 ? 2 : 3); u8(OFFSETS.planProfile, plan.profile);
  u64(OFFSETS.snapshotSlot, clock.slot); u64(OFFSETS.validUntilSlot, projection.validUntilSlot);
  expected.writeBigInt64LE(clock.unixTs, OFFSETS.snapshotUnixTs);
  const spotSlot = selected.reduce((slot, row) => row.ring.completedEndSlot < slot ? row.ring.completedEndSlot : slot, selected[0]!.ring.completedEndSlot);
  u64(OFFSETS.spotSlot, spotSlot); u64(OFFSETS.oldestSourceObservedSlot, spotSlot);
  u64(OFFSETS.priceMantissa, deriveMimirOracleSnapshotPriceFromX64({ priceX64: projection.priceX64, priceExponent: feed.priceExponent }));
  expected.writeInt32LE(feed.priceExponent, OFFSETS.priceExponent); u128(OFFSETS.priceX64, projection.priceX64);
  u128(OFFSETS.priceLowerX64, projection.lowerX64); u128(OFFSETS.priceUpperX64, projection.upperX64);
  u16(OFFSETS.confidenceBps, projection.confidenceBps); u16(OFFSETS.dispersionBps, projection.dispersionBps);
  u8(OFFSETS.sourceCount, selected.length); u8(OFFSETS.venueCount, venueCount); u8(OFFSETS.correlationGroupCount, correlationGroupCount);
  u16(OFFSETS.coverageRatioBps, 10000); u16(OFFSETS.sourcingPlanId, plan.planId); u16(OFFSETS.sourcingPlanVersion, plan.planVersion);
  bytes(OFFSETS.sourcingPlanHash, plan.planHash);
  u64(OFFSETS.sourceMask, selected.reduce((mask, row) => mask | 1n << BigInt(row.source.sourceIndex), 0n));
  if (source6) {
    u8(OFFSETS.anchorStatus, 1); bytes(OFFSETS.anchorPolicyHash, feed.anchorPolicyHash); bytes(OFFSETS.nativeExceptionHash, feed.nativeExceptionHash);
    u8(OFFSETS.effectiveSourceCount, projection.effectiveSources.length);
    bytes(OFFSETS.capModelHash, point ? MIMIR_CURRENT_POINT_MODEL_HASH : MIMIR_SAMPLED_INTERVAL_MODEL_HASH);
    if (point) { u16(OFFSETS.capModelVersion, 2); u128(OFFSETS.attackerSetCapitalRequiredFloorNative, projection.pointFloorBudgetNative!); }
    const frontier = point ? null : input.frontier?.(spotSlot);
    const predicted = frontier ? applyFrontierBlock(expected, frontier.block, frontier.floor) : expected;
    if (!bytesEqual(data, predicted)) throw Object.assign(new Error("InvalidMimirMixedSnapshot"), { expected: predicted });
    return;
  }
  u128(OFFSETS.bandCapitalNotional, projection.capitalRequiredFloorNative * 10000n / 50n / BigInt(safety));
  u128(OFFSETS.attackerSetFeeLossFloorMirror, projection.econLossFloorNative); u8(OFFSETS.anchorProvider, riskTier === 3 ? 4 : 0);
  u8(OFFSETS.anchorStatus, riskTier === 3 ? 0 : 1); bytes(OFFSETS.anchorPolicyHash, feed.anchorPolicyHash);
  bytes(OFFSETS.nativeExceptionHash, feed.nativeExceptionHash); u16(OFFSETS.capModelVersion, 2);
  u16(OFFSETS.capModelFlags, projection.effectiveSources.reduce((flags, row) => flags | input.postRings[row.sourceIndex]!.completedCapModelFlags, 0));
  u16(OFFSETS.econLossBandBps, 50); u16(OFFSETS.attackerSetWeightBps, projection.attackerWeightBps);
  u8(OFFSETS.attackerSetSourceCount, projection.capTable.filter(row => row.selected).length);
  u8(OFFSETS.effectiveSourceCount, projection.effectiveSources.length); u16(OFFSETS.capTierSafetyFactor, safety);
  u64(OFFSETS.attackerSourceMask, projection.attackerMask); u128(OFFSETS.attackerSetEconLossFloorNative, projection.econLossFloorNative);
  u128(OFFSETS.attackerSetCapitalRequiredFloorNative, projection.capitalRequiredFloorNative); bytes(OFFSETS.capModelHash, CAP_MODEL_HASH_V2);
  const frontier = input.frontier?.(spotSlot);
  const predicted = frontier ? applyFrontierBlock(expected, frontier.block) : expected;
  if (!bytesEqual(data, predicted)) throw Object.assign(new Error("InvalidMimirMixedSnapshot"), { expected: predicted });
}

/** Call immediately before a wallet prompt; expiry returns retry evidence and never signs. */
export function captureAuthenticatedMimirMixedBoundedPlanForSigning(plan: MimirMixedBoundedLiveRefreshPlanV1,
  currentClock: MimirNativeCpmmPreloadedAccount): AuthenticatedMimirMixedBoundedLiveRefreshPlanV1 {
  const authority = captureAuthenticatedMimirLiveRefreshPlan(plan);
  const identities = authority.sourceApprovalIdentities;
  if (!Array.isArray(identities) || identities.length !== authority.accounts.sourceAccounts.length ||
      identities.some((row, index) => row?.sourceIndex !== authority.accounts.sourceAccounts[index]!.sourceIndex ||
        !Array.isArray(row.inputs) || !Array.isArray(row.temporalPolicies) || !Array.isArray(row.generationPolicies))) {
    throw new Error("MissingMimirSourceApprovalIdentities");
  }
  if (authority.proof.mode !== "mixedBounded" || !currentClock.address.equals(SYSVAR_CLOCK_ID) ||
      !currentClock.owner.equals(CLOCK_SYSVAR_OWNER) || currentClock.executable || currentClock.data.length !== 40) {
    throw new Error("InvalidMimirMixedSigningClock");
  }
  const view = new DataView(currentClock.data.buffer, currentClock.data.byteOffset);
  const slot = view.getBigUint64(0, true), unixTs = view.getBigInt64(32, true);
  if (slot < authority.liveBeforeBuild.clockSlot || unixTs < authority.liveBeforeBuild.clockUnixTs ||
      slot > authority.proof.validUntilSlot || authority.proof.validBeforeUnixTs !== null && unixTs + 5n >= authority.proof.validBeforeUnixTs) {
    throw new MimirMixedBoundedPreparationExpiredError(authority.proof.validBeforeUnixTs ?? unixTs);
  }
  const executionNative = (support: MimirMixedSupportV1) => authority.mixedBounded.nativeOpeningMode === "execution" &&
    support.kind >= 1 && support.kind <= 3;
  if (authority.mixedBounded.supports.some(support => !executionNative(support) &&
      (unixTs < support.endUnixTs || unixTs - support.endUnixTs > 60n))) {
    throw new MimirMixedBoundedPreparationExpiredError(unixTs);
  }
  return authority;
}

/** Spot-form tag 77s for one source of an existing feed (a composite component); no classic publication is built or simulated. */
/** @internal Composite component 77 tail: CPMM spot-only components carry no native observation (no flags 7). */
export function compositeSpotAdapterAccounts(pool: MimirBetaEligiblePool, loaded: readonly Address[], point: boolean): readonly Address[] {
  return point ? loaded : pool.creation.staticAccounts.map((entry) => entry.address);
}

export async function buildMimirExistingSourceSpotRefreshInstructions(args: Readonly<{ connection: Connection; profile: MimirProgramProfile;
  payer: PublicKey; feedId: Uint8Array; sourceIndex: number; commitment?: "confirmed" | "finalized" }>): Promise<readonly MimirBetaInstruction[]> {
  const { connection, profile } = args; const commitment = args.commitment ?? "confirmed";
  const feedId = Buffer.from(args.feedId);
  const keys = Array.from({ length: 5 }, (_, index) => findSourceConfigPda(feedId, index, profile.programId)[0]);
  const infos = await connection.getMultipleAccountsInfo(keys, commitment);
  const sources = infos.flatMap((account, index) => {
    if (account === null) return [];
    const source = decodeSourceConfigHeader(requireExactAccount("SourceConfig", keys[index]!, account, profile.programId, [SOURCE_CONFIG_HEADER_LEN]).data);
    verifySourceConfigHeader(source, feedId, index);
    return [source];
  });
  if (!sources[args.sourceIndex] || sources.some((source, index) => source.sourceIndex !== index)) throw new Error("MimirExistingFeedConfiguredSourceSetMismatch");
  const discovered = await Promise.all(sources.map((source) => discoverExactExistingPool(connection, profile, source, commitment)));
  const discovery = exactExistingPoolDiscovery(discovered);
  const programId = address(profile.programId.toBase58());
  const dependencies = { deployment: { cluster: profile.cluster === "mainnet" ? "mainnet-beta" : profile.cluster,
    mimirProgramId: programId }, rpc: createConnectionPlanningRpc(connection), discovery } as MimirBetaLiveDependencies;
  const pools = discovered.map((entry) => entry.pool), feedAddress = address(new PublicKey(feedId).toBase58());
  const point = sources[args.sourceIndex]!.temporalMode === "current-point";
  if (point || pools[args.sourceIndex]!.creation.adapterType === 2) {
    const loaded = await loadMimirBetaExistingLiveFeed(dependencies, pools, undefined, false, commitment, "mixed-bounded-v1", false, feedAddress);
    const i = args.sourceIndex, artifact = loaded.artifacts.artifacts[i]!, state = loaded.sourceStates[i]!, temporal = loaded.mixedTemporal[i];
    if (point && !temporal) throw new Error("MimirCurrentPointTemporalModuleMissing");
    return [await buildMimirBetaLiveRefreshInstruction({ programId, payer: address(args.payer.toBase58()), sourceRing: artifact.sourceRing,
      sourceConfig: artifact.sourceConfig, feedConfig: loaded.pdas.feed[0], sourcingPlan: loaded.pdas.sourcingPlan[0], registry: loaded.canonical.registry[0],
      adapterType: pools[i]!.creation.adapterType, adapterVersion: pools[i]!.creation.adapterVersion,
      adapterAccounts: compositeSpotAdapterAccounts(pools[i]!, loaded.adapterAccounts[i]!, point), cluster: loaded.generationCluster,
      ...(point ? { sourceTemporalRoles: { module: temporal!.module[0], sourceProgram: temporal!.sourceProgram, sourceProgramData: temporal!.sourceProgramData } } : {}),
      refresh: { feedId, sourceIndex: i, ringVersion: loaded.plan.ringVersion, minSlotGap: point ? 0 : 1,
        expectedSourceConfigRevision: state.source.sourceConfigRevision, expectedSourceSetRevision: state.source.sourceSetRevision,
        expectedPrevNewestSlot: state.ring.newestSlot, expectedPlanHash: loaded.plan.planHash },
      sourceSetSiblings: artifact.sourceRootProof, accountsSiblings: artifact.accountRootProof })];
  }
  const prepared = await prepareMimirBetaLiveRefresh(dependencies,
  { payer: address(args.payer.toBase58()), pools, sourceIndex: args.sourceIndex, minSlotGap: 1, feedId: feedAddress }, commitment);
  return prepared.transaction.instructions.filter((ix) => ix.programAddress === programId && ix.data[0] === 77);
}

async function buildExistingMultiSourcePlan(
  args: MimirLiveRefreshPlanArgs,
  configuredSources: readonly SourceConfigHeader[],
  cohort: MimirBetaMonoSimulationCohort,
  mixed = false,
): Promise<Readonly<{ plan: MimirTwapLiveRefreshPlan | MimirMixedBoundedLiveRefreshPlanV1; clock: MimirExistingFeedLiveRefreshEnvelope["clock"] }>> {
  const profile = resolvedProfile(args), programId = profile.programId;
  const commitment = args.commitment as "confirmed" | "finalized";
  const feedId = Buffer.from(args.feedId);
  const connection = args.connection as Connection;
  const batchKeys = [...new Set(configuredSources.flatMap(source => [new PublicKey(source.programId).toBase58(),
    new PublicKey(source.poolOrMarket).toBase58()]))];
  const batchRead = await connection.getMultipleAccountsInfoAndContext([...batchKeys, SYSVAR_CLOCK_ID.toBase58()].map(value => new PublicKey(value)), { commitment });
  let fresh: Promise<string> | undefined;
  const batch = { accounts: new Map(batchKeys.map((value, index) => [value, batchRead.value[index]!])),
    context: clockContextOf(batchRead.value[batchKeys.length]!, batchRead.context.slot), fresh: () => fresh ??= clockContext(connection, commitment) };
  const discovered = await Promise.all(configuredSources.map(source =>
    discoverExactExistingPool(connection, profile, source, commitment, batch)));
  const rpc = createConnectionPlanningRpc(args.connection as Connection);
  const discovery = exactExistingPoolDiscovery(discovered);
  const dependencies = { deployment: { cluster: profile.cluster === "mainnet" ? "mainnet-beta" : profile.cluster,
    mimirProgramId: address(programId.toBase58()) }, rpc, discovery } as MimirBetaLiveDependencies;
  const loaded = await loadMimirBetaExistingLiveFeed(dependencies, discovered.map(entry => entry.pool),
    undefined, true, commitment, mixed ? "mixed-bounded-v1" : undefined, true, address(new PublicKey(feedId).toBase58()));
  const invalid = (): never => { throw new Error("InvalidMimirMultiSourceRefreshCohort"); };
  if (args.nativeOpeningMode === "execution" && !mixed) {
    throw new MimirExecutionOpeningUnsupportedError({ stage: "request", reason: "not-mixed-bounded", feedId: Uint8Array.from(feedId) });
  }
  let execution = mixed && args.nativeOpeningMode === "execution";
  if (!feedId.equals(Buffer.from(new PublicKey(loaded.feedId).toBytes())) ||
      loaded.plan.planId !== args.sourcingPlanId || loaded.plan.planVersion !== args.sourcingPlanVersion ||
      loaded.plan.ringVersion !== args.sourceRingVersion || args.twapVersion !== 0) invalid();
  const { pdas, canonical, rows, pools, artifacts, sourceStates } = loaded;
  const key = (value: Address) => new PublicKey(value);
  const before = (value: Address) => rows.get(value) ?? invalid();
  const feedConfig = decodeLifecycleFeedConfigHeader(before(pdas.feed[0]).data);
  const registry = decodeOracleRegistryHeader(before(canonical.registry[0]).data);
  const sourcingPlan = decodeLifecycleSourcingPlanHeader(before(pdas.sourcingPlan[0]).data);
  const snapshotData = before(pdas.snapshot[0]).data;
  const snapshotRevision = new DataView(snapshotData.buffer, snapshotData.byteOffset).getBigUint64(OFFSETS.snapshotRevision, true);
  const snapshot = mixed && snapshotRevision === 0n ? decodeLifecycleFeedSnapshotSentinel(snapshotData, {
    feedId, feedConfig: key(pdas.feed[0]).toBytes(), registryEpoch: feedConfig.registryEpoch,
    riskTier: feedConfig.riskTier, planProfile: sourcingPlan.profile, priceExponent: feedConfig.priceExponent,
    sourcingPlanId: sourcingPlan.planId, sourcingPlanVersion: sourcingPlan.planVersion, sourcingPlanHash: sourcingPlan.planHash,
    anchorPolicyHash: feedConfig.anchorPolicyHash, nativeExceptionHash: feedConfig.nativeExceptionHash,
  }) : decodeFeedSnapshotHeader(snapshotData);
  const previousTwapData = before(pdas.twap[0]).data;
  const previousTwapRevision = new DataView(previousTwapData.buffer, previousTwapData.byteOffset).getBigUint64(TWAP_OFFSETS.revision, true);
  const twap = previousTwapRevision === 0n ? decodeLifecycleFeedTwapSentinel(previousTwapData, {
    feedId, twapVersion: args.twapVersion, selectedPlanHash: sourcingPlan.planHash, bump: pdas.twap[1],
  }) : decodeFeedTwapStateHeader(previousTwapData);
  const sourceConfigs = artifacts.artifacts.map(artifact => decodeSourceConfigHeader(before(artifact.sourceConfig).data));
  const sourceRings = artifacts.artifacts.map((artifact, index) => {
    const data = before(artifact.sourceRing).data, source = sourceConfigs[index]!;
    return mixed && data[RING_OFFSETS.status] === SourceStatus.Paused ? decodeMimirBrowserSourceRingV1Sentinel(data, {
      feedId, sourceIndex: index, adapterType: source.adapterType, sourceConfigRevision: source.sourceConfigRevision,
      sourceSetRevision: source.sourceSetRevision, sourceConfig: key(artifact.sourceConfig).toBytes(), poolOrMarket: source.poolOrMarket,
      selectedPlanHash: sourcingPlan.planHash, bump: loaded.sourcePdas[index]!.sourceRing[1],
      sourceWeightBps: source.maxSourceWeightBps, routeCorrelationGroup: source.routeCorrelationGroup,
    }) : decodeMimirBrowserSourceRingV1(data);
  });
  if (!mixed) sourceConfigs.forEach((source, index) => {
    if (source.adapterType !== SourceAdapterType.RaydiumCpmm) return;
    const observation = loaded.adapterAccounts[index]!.at(-1)!, data = before(observation).data;
    const view = new DataView(data.buffer, data.byteOffset);
    if (data.length !== 4_075 || view.getUint16(9, true) >= 100) invalid();
    const lastUpdate = view.getBigUint64(4043, true), latest = view.getBigUint64(43 + view.getUint16(9, true) * 40, true);
    if (lastUpdate === 0n || latest !== lastUpdate) throw new MimirCpmmNativeObservationUnavailableError(index, observation, lastUpdate, latest);
  });
  if (sourceConfigs.some((source, index) => source.sourceIndex !== configuredSources[index]!.sourceIndex ||
      source.sourceConfigRevision !== configuredSources[index]!.sourceConfigRevision ||
      source.sourceSetRevision !== configuredSources[index]!.sourceSetRevision ||
      !bytesEqual(source.poolOrMarket, configuredSources[index]!.poolOrMarket)) ||
      !bytesEqual(snapshot.feedId, feedId) || !bytesEqual(snapshot.feedConfig, key(pdas.feed[0]).toBytes()) ||
      !bytesEqual(snapshot.sourcingPlanHash, sourcingPlan.planHash) || snapshot.feedConfigRevision !== feedConfig.feedConfigRevision ||
      sourceConfigs.length < sourcingPlan.minSources || sourceConfigs.length < feedConfig.minSourceCount) invalid();
  if (twap.revision >= (1n << 64n) - 1n || (!mixed && snapshot.snapshotRevision <= 0n) || snapshot.snapshotRevision >= (1n << 64n) - 1n) invalid();
  let expected: MimirExpectedRevisionTuple = twap.revision === 0n ? {
    expectedPrevTwapRevision: 0n, expectedNewTwapRevision: 1n,
    expectedPrevSnapshotRevision: snapshot.snapshotRevision, expectedNewSnapshotRevision: snapshot.snapshotRevision + 1n,
  } : deriveMimirLiveExpectedRevisions({ twapRevision: twap.revision,
    snapshotRevision: snapshot.snapshotRevision, behavior: "advance" });
  const buildPrefix = (sourceIndex: number, temporalRoles: boolean, spot = false) => {
    const pool = pools[sourceIndex]!, artifact = artifacts.artifacts[sourceIndex]!, state = sourceStates[sourceIndex]!;
    return buildMimirBetaLiveRefreshInstruction({ programId: dependencies.deployment.mimirProgramId,
      payer: address(args.payer!.toBase58()), sourceRing: artifact.sourceRing, sourceConfig: artifact.sourceConfig,
      feedConfig: pdas.feed[0], sourcingPlan: pdas.sourcingPlan[0], registry: canonical.registry[0],
      adapterType: pool.creation.adapterType, adapterVersion: pool.creation.adapterVersion,
      adapterAccounts: spot ? loaded.adapterAccounts[sourceIndex]!.slice(0, -3) : loaded.adapterAccounts[sourceIndex]!, cluster: loaded.generationCluster,
      ...(temporalRoles && loaded.mixedTemporal[sourceIndex] ? { sourceTemporalRoles: {
        module: loaded.mixedTemporal[sourceIndex]!.module[0], sourceProgram: loaded.mixedTemporal[sourceIndex]!.sourceProgram,
        sourceProgramData: loaded.mixedTemporal[sourceIndex]!.sourceProgramData } } : {}),
      refresh: { feedId, sourceIndex, ringVersion: sourcingPlan.ringVersion,
        minSlotGap: sourceConfigs[sourceIndex]!.temporalMode === "current-point" ? 0 : 1,
        expectedSourceConfigRevision: state.source.sourceConfigRevision, expectedSourceSetRevision: state.source.sourceSetRevision,
        expectedPrevNewestSlot: state.ring.newestSlot, expectedPlanHash: sourcingPlan.planHash },
      sourceSetSiblings: artifact.sourceRootProof, accountsSiblings: artifact.accountRootProof });
  };
  const prefixes = await Promise.all(pools.map((_, sourceIndex) => buildPrefix(sourceIndex, true)));
  const nativePrefixes = new Set<number>();
  const sourceAccounts = artifacts.artifacts.map((artifact, sourceIndex) => ({ sourceIndex,
    sourceConfigPda: key(artifact.sourceConfig), sourceRingPda: key(artifact.sourceRing) }));
  function nativeAt(index: number, at: typeof before, unixTs: bigint) {
    const pool = pools[index]!, source = sourceConfigs[index]!, adapterAccounts = loaded.adapterAccounts[index]!;
    const tail = source.adapterType === 3 ? -3 : -1;
    const observation = adapterAccounts.at(tail)!;
    const dynamic = adapterAccounts.slice(pool.creation.staticAccounts.length, tail);
    const poolAccount = at(pool.pool), dataView = new DataView(poolAccount.data.buffer, poolAccount.data.byteOffset);
    const nativeProgram = key(pool.programId);
    const nativePda = (seed: string, value: Buffer) => {
      const [pda, bump] = findProgramAddressCached([Buffer.from(seed), Buffer.from(source.poolOrMarket), value], nativeProgram);
      return [address(pda.toBase58()), bump] as const;
    };
    const clmmTickArrays = source.adapterType === 1 ? (() => {
      const span = dataView.getUint16(235, true) * 60, active = Math.floor(dataView.getInt32(269, true) / span) * span;
      return [active - span, active, active + span].map(start => { const value = Buffer.alloc(4); value.writeInt32BE(start); return nativePda("tick_array", value); });
    })() : undefined;
    const dlmmBinArrays = source.adapterType === 3 ? (() => {
      const active = Math.floor(dataView.getInt32(76, true) / 70);
      return (dynamic.length === 1 ? [active] : [active - 1, active, active + 1]).map(bin => {
        const value = Buffer.alloc(8); value.writeBigInt64LE(BigInt(bin)); return nativePda("bin_array", value);
      });
    })() : undefined;
    const expectedObservation = source.adapterType === 1 ? address(new PublicKey(poolAccount.data.subarray(201, 233)).toBase58()) :
      address(findProgramAddressCached([Buffer.from(source.adapterType === 2 ? "observation" : "oracle"), Buffer.from(source.poolOrMarket)], nativeProgram)[0].toBase58());
    const ammConfig = source.adapterType === 1 ? address(new PublicKey(poolAccount.data.subarray(9, 41)).toBase58()) :
      source.adapterType === 2 ? address(new PublicKey(readRaydiumCpmmPoolAmmConfig(poolAccount.data)).toBase58()) : undefined;
    const mint = source.adapterVersion === 1 ? source.adapterType === 1 ? prefixes[index]!.accounts[10]?.address : prefixes[index]!.accounts[9]?.address : undefined;
    const selectedVault = mint === pool.baseMint ? pool.baseVault : pool.quoteVault;
    const spotPriceX64 = source.adapterType === 2 ? (() => {
      const u64 = (data: Uint8Array, offset: number) => new DataView(data.buffer, data.byteOffset).getBigUint64(offset, true);
      const fees = (token: 0 | 1) => [RAYDIUM_CPMM_POOL_OFFSET_PROTOCOL_FEES_TOKEN_0, RAYDIUM_CPMM_POOL_OFFSET_FUND_FEES_TOKEN_0,
        RAYDIUM_CPMM_POOL_OFFSET_CREATOR_FEES_TOKEN_0].reduce((sum, offset) => sum + u64(poolAccount.data, offset + token * 8), 0n);
      const token0IsBase = raydiumCpmmPoolToken0IsBaseForFeed(poolAccount.data, feedConfig, source);
      const base = at(pool.baseVault).data, quote = at(pool.quoteVault).data;
      if (base.length !== 165 || quote.length !== 165) invalid();
      const baseReserve = u64(base, 64) - fees(token0IsBase ? 0 : 1), quoteReserve = u64(quote, 64) - fees(token0IsBase ? 1 : 0);
      if (baseReserve <= 0n || quoteReserve <= 0n) invalid();
      return normalizedCpmmPriceX64(baseReserve, quoteReserve, feedConfig.baseDecimals, feedConfig.quoteDecimals, source.direction);
    })() : undefined;
    try { return verifyMimirNativeSourceObservation({ tag77: prefixes[index]!, cluster: profile.cluster,
      accounts: { feedSnapshot: pdas.snapshot[0], feedConfig: pdas.feed[0], registry: canonical.registry[0], sourcingPlan: pdas.sourcingPlan[0],
        feedTwap: pdas.twap[0], sourceConfig: artifacts.artifacts[index]!.sourceConfig, sourceRing: artifacts.artifacts[index]!.sourceRing,
        baseVault: pool.baseVault, quoteVault: pool.quoteVault, poolOrMarket: pool.pool, observationState: observation,
        ...(ammConfig === undefined ? {} : { ammConfig }), ...(dlmmBinArrays === undefined ? {} : { dlmmBinArrays: dynamic }) },
      pool: poolAccount, observation: at(observation), pdas: { snapshot: pdas.snapshot, feed: pdas.feed, registry: canonical.registry,
        twap: pdas.twap, plan: pdas.sourcingPlan, source: loaded.sourcePdas[index]!.sourceConfig, ring: loaded.sourcePdas[index]!.sourceRing,
        ...(clmmTickArrays === undefined ? {} : { clmmTickArrays }), ...(dlmmBinArrays === undefined ? {} : { dlmmBinArrays }) },
      ...(mint == null ? {} : { token2022MintAccount: at(mint), token2022SelectedVaultAccount: at(selectedVault) }) },
      { source, feed: feedConfig, planHash: sourcingPlan.planHash, clockUnixTimestamp: unixTs,
        expectedSource: artifacts.artifacts[index]!.sourceConfig,
        expectedObservation, ...(spotPriceX64 === undefined ? {} : { spotPriceX64 }) }); }
    catch (error) {
      if (!(error instanceof MimirNativeTwapUnavailableError)) throw error;
      throw new MimirNativeObservationUnavailableError(Uint8Array.from(feedId), index, error.adapter, error.reason, error.timestamps);
    }
  }
  const toWeb3 = (instruction: MimirBetaInstruction) => new TransactionInstruction({ programId: key(instruction.programAddress),
    data: Buffer.from(instruction.data), keys: instruction.accounts.map(meta => ({ pubkey: key(meta.address), isSigner: meta.isSigner, isWritable: meta.isWritable })) });
  const portableShell = (value: ReturnType<typeof before>): MimirNativeCpmmPreloadedAccount => ({
    address: key(value.address), owner: key(value.owner), executable: value.executable, data: Uint8Array.from(value.data) });
  let validBeforeUnixTs: bigint | null = null;
  const proofs: MimirMixedBoundedProofV1[] = [];
  const warming: MimirMixedBoundedWarmingError["sources"][number][] = [];
  let mixedNow: bigint | undefined;
  let conditioned = 0, notReadySources = 0;
  const notReady = (sourceIndex: number, startUnixTs: bigint, requiredSecs = MIXED_SUPPORT_MIN_AGE_SECS) => {
    warming.push({ sourceIndex, committedAnchorUnixTs: startUnixTs, readyAtUnixTs: startUnixTs + requiredSecs });
    throw new MimirMixedBoundedWarmingError(Uint8Array.from(feedId), Object.freeze(warming), Object.freeze(prefixes.map(toWeb3)), mixedNow);
  };
  if (mixed) {
    const clock = before(address(SYSVAR_CLOCK_ID.toBase58()));
    if (clock.owner !== CLOCK_SYSVAR_OWNER.toBase58() || clock.executable || clock.data.length !== 40) invalid();
    const now = new DataView(clock.data.buffer, clock.data.byteOffset).getBigInt64(32, true);
    mixedNow = now;
    const slot = new DataView(clock.data.buffer, clock.data.byteOffset).getBigUint64(0, true);
    if (now < 0n || slot > loaded.coherentSlot) invalid();
    for (let index = 0; index < pools.length; index++) {
      const source = sourceConfigs[index]!, temporal = loaded.mixedTemporal[index];
      if (temporal && !(temporal.version === 4 ? sampledGeneration(source.adapterType, before, profile.cluster) :
          (source.adapterType === 7 ? verifyDammExecutableGeneration : verifyCpmmExecutableGeneration)(
          before(temporal.sourceProgram), before(temporal.sourceProgramData), profile.cluster))) invalid();
      let proof: MimirMixedBoundedProofV1 = { kind: 0 };
      const configured = (): MimirMixedBoundedProofV1 => (temporal ? { kind: temporal.version === 4
        ? source.temporalMode === "current-point" ? 10 : 9 : source.adapterType === 7 ? temporal.version === 3 ? 6 : 4 : 5 } :
        loaded.mixedMarker[index] ? { kind: 7 } : source.adapterType >= 1 && source.adapterType <= 3
          ? { kind: source.adapterType as 1 | 2 | 3, openingMode: "conditioned", withToken2022: source.adapterType !== 2 && source.adapterVersion === 1 } as
            MimirConditionedNativeProofV1 as unknown as MimirMixedBoundedProofV1 : { kind: 0 });
      const tokens = [pools[index]!.baseMint, pools[index]!.quoteMint, pools[index]!.baseVault, pools[index]!.quoteVault];
      if (tokens.every(value => rows.has(value))) {
        const [baseMint, quoteMint, baseVault, quoteVault] = tokens.map(value => ({ address: value, owner: before(value).owner, data: before(value).data }));
        if (classifyMimirSourceTokenConditions({ baseMint: baseMint!, quoteMint: quoteMint!, baseVault: baseVault!, quoteVault: quoteVault!,
          baseDecimals: feedConfig.baseDecimals, quoteDecimals: feedConfig.quoteDecimals, vaultAuthority: new PublicKey(source.vaultAuthority),
          nowUnix: now }).conditions !== 0) {
          conditioned |= 1 << index;
          let real: MimirMixedBoundedProofV1 | null = null;
          if (source.adapterType >= 1 && source.adapterType <= 3 && !temporal) try { real = nativeAt(index, before, now).mixedOpening; } catch { real = null; }
          proofs.push(real && real.kind === source.adapterType ? real : configured());
          continue;
        }
      }
      const quietNative = source.adapterType === 2 && temporal && (() => {
        const observation = before(loaded.adapterAccounts[index]!.at(-1)!);
        const lastUpdate = new DataView(observation.data.buffer, observation.data.byteOffset).getBigUint64(4043, true);
        if (lastUpdate > now) invalid();
        if (now - lastUpdate > 60n) return true;
        try { nativeAt(index, before, now); return false; }
        catch (error) { if (error instanceof MimirNativeObservationUnavailableError) return true; throw error; }
      })();
      const marker = loaded.mixedMarker[index];
      if (marker && rows.has(marker.sourceProgram) && rows.has(marker.sourceProgramData) &&
          verifyOrcaExecutableGeneration(before(marker.sourceProgram), before(marker.sourceProgramData), profile.cluster)) {
        const whirlpool = before(pools[index]!.pool);
        if (whirlpool.owner !== marker.sourceProgram || whirlpool.executable) invalid();
        const interval = mimirOrcaMarkerQuietInterval(whirlpool.data, new PublicKey(mimirOrcaWhirlpoolsConfigAddress(profile.cluster)).toBytes(), now,
          mimirVenueDeploymentUnix(profile.cluster).orca);
        if (interval.ready && now - interval.startUnixTs >= MIXED_SUPPORT_MIN_AGE_SECS) proof = { kind: 7 };
        else warming.push({ sourceIndex: index, committedAnchorUnixTs: interval.startUnixTs,
          readyAtUnixTs: interval.startUnixTs + MIXED_SUPPORT_MIN_AGE_SECS });
      } else if (source.adapterType >= 1 && source.adapterType <= 3 && !quietNative) {
        let native: ReturnType<typeof nativeAt>;
        try { native = nativeAt(index, before, now); }
        catch (error) {
          if (error instanceof MimirSourceConditionedError) {
            conditioned |= 1 << index;
            proofs.push(configured());
            continue;
          }
          if (!idleDlmmSpot(source, error)) throw error;
          prefixes[index] = await buildPrefix(index, false, true);
          proofs.push(proof);
          continue;
        }
        if (native.mixedOpening.kind === 2 && now - native.mixedOpening.oldTimestamp < MIXED_SUPPORT_MIN_AGE_SECS) {
          warming.push({ sourceIndex: index, committedAnchorUnixTs: native.mixedOpening.oldTimestamp,
            readyAtUnixTs: native.mixedOpening.oldTimestamp + MIXED_SUPPORT_MIN_AGE_SECS });
          proofs.push(proof);
          continue;
        }
        const executed = native.mixedOpening.kind !== 0 && (execution || native.mixedOpening.kind === 2);
        proof = executed ? { kind: native.mixedOpening.kind as 1 | 2 | 3, openingMode: "execution" } : native.mixedOpening;
        if (!executed) for (const expiry of [native.selectionExpiresAtUnixTs, native.multiplierExpiresAtUnixTs]) {
          if (expiry !== null) validBeforeUnixTs = validBeforeUnixTs === null || expiry < validBeforeUnixTs ? expiry : validBeforeUnixTs;
        }
      } else if (temporal && temporal.version === 4 && source.temporalMode === "current-point") {
        proof = { kind: 10 };
      } else if (temporal && temporal.version === 4) {
        const module = rows.get(temporal.module[0]);
        let readiness = initialMimirSampledReadiness(), anchor: bigint | null = null;
        if (module && module.data.length > 0) {
          if (module.owner !== dependencies.deployment.mimirProgramId || module.executable) invalid();
          const state = decodeMimirSampledTemporalModule(module.data,
            mimirSampledClosureFromRing(module.data, before(artifacts.artifacts[index]!.sourceRing).data), { depthFloor: source.minDepthTo50BpsNative,
            ...mimirSampledQualityLimits(feedConfig, sourcingPlan) });
          readiness = projectMimirSampledReadiness(state, now);
          if (readiness.status !== "history-reset-required") anchor = state.records[0]!.unixTs;
        }
        if (readiness.status === "ready") proof = { kind: 9 };
        else {
          const paced = readiness.nextEligibleUnixTs > now ? readiness.nextEligibleUnixTs : now;
          const byCount = readiness.observationsRemaining === 0 ? now : paced + 10n * BigInt(readiness.observationsRemaining - 1);
          const bySpan = anchor === null ? now + readiness.spanSecondsRemaining : anchor + readiness.requiredSpanSeconds;
          warming.push({ sourceIndex: index, committedAnchorUnixTs: anchor, readyAtUnixTs: anchor === null ? null : byCount > bySpan ? byCount : bySpan,
            sampled: readiness });
        }
      } else if (temporal && (source.adapterType === 7 || quietNative)) {
        const module = rows.get(temporal.module[0]);
        const ring = sourceRings[index]!;
        let anchor: bigint | null = null;
        if (module && module.data.length > 0) {
          if (module.owner !== dependencies.deployment.mimirProgramId || module.executable) invalid();
          if (!("windowFlags" in ring)) invalid();
          if (source.adapterType === 7) {
            const decoded = temporal.version === 3 ? decodeMimirBrowserDammReserveTemporalModuleV3(module.data, ring as SourceObservationRingV1Header) :
              decodeMimirBrowserSourceTemporalModuleV1(module.data, ring as SourceObservationRingV1Header);
            const tail = "dammReserveTail" in decoded ? decoded.dammReserveTail : decoded.dammOnlyBTail;
            if (temporal.version === 3 && (tail.lastObservationUnixTs > now || tail.anchor.slot > slot ||
                tail.anchor.unixTs > now || tail.anchor.slot < mimirExecutableGenerationPins(profile.cluster).damm[2])) invalid();
            anchor = tail.anchor.unixTs;
          } else {
            const decoded = decodeMimirBrowserCpmmQuietTemporalModuleV2(module.data, ring as SourceObservationRingV1Header);
            anchor = decoded.anchorA.unixTs;
          }
        }
        const requiredSecs = source.adapterType === 7 ? MIXED_SUPPORT_MIN_AGE_SECS : CPMM_QUIET_TEMPORAL_MODULE_V2.requiredSecs;
        if (anchor !== null && now - anchor >= requiredSecs) proof = { kind: source.adapterType === 7 ? temporal.version === 3 ? 6 : 4 : 5 };
        else warming.push({ sourceIndex: index, committedAnchorUnixTs: anchor, readyAtUnixTs: anchor === null ? null : anchor + requiredSecs });
      }
      proofs.push(proof);
    }
    for (let index = 0; index < pools.length; index++) {
      if (sourceConfigs[index]!.adapterType === 2 && loaded.mixedTemporal[index] && proofs[index]!.kind === 2) {
        prefixes[index] = await buildPrefix(index, false);
        nativePrefixes.add(index);
      }
    }
    if (validBeforeUnixTs !== null && now + 5n >= validBeforeUnixTs) throw new MimirMixedBoundedPreparationExpiredError(validBeforeUnixTs);
    if (!conditioned && warming.length) {
      for (const entry of warming) {
        const temporal = loaded.mixedTemporal[entry.sourceIndex];
        if (entry.committedAnchorUnixTs === null || sourceConfigs[entry.sourceIndex]!.adapterType !== 2 || !temporal || temporal.version === 4) continue;
        (proofs as MimirMixedBoundedProofV1[])[entry.sourceIndex] = { kind: 5 };
        notReadySources |= 1 << entry.sourceIndex;
      }
    }
    if (!conditioned && !notReadySources && warming.length && proofs.every(proof => proof.kind === 0)) {
      throw new MimirMixedBoundedWarmingError(Uint8Array.from(feedId), Object.freeze(warming), Object.freeze(prefixes.map(toWeb3)), mixedNow);
    }
  }
  const isExecutionProof = (proof: MimirMixedBoundedProofV1 | undefined) => proof !== undefined && "openingMode" in proof && proof.openingMode === "execution";
  proofs.splice(0, proofs.length, ...uniformMixedNativeOpening(proofs));
  execution ||= proofs.some(isExecutionProof);
  const executionTail = (index: number) => {
    const source = sourceConfigs[index]!, accounts = prefixes[index]!.accounts;
    const positions = mixedExecutionNativeTag77Positions(proofs[index]!.kind, source.adapterVersion, accounts.length) ??
      (() => { throw new MimirExecutionOpeningUnsupportedError({ stage: "construction", reason: "non-native-tag77-closure",
        feedId: Uint8Array.from(feedId), sourceIndex: index, adapterType: source.adapterType, adapterVersion: source.adapterVersion, programId }); })();
    return positions.map(position => key(accounts[position]!.address));
  };
  const executionClosure = () => new Set(proofs.flatMap((proof, index) => isExecutionProof(proof) ? [
    ...executionTail(index).filter((_, role) => proof.kind !== 3 || (role !== 2 && role !== 3)).map(value => address(value.toBase58())),
    ...(sourceConfigs[index]!.adapterVersion === 1 ? [pools[index]!.baseVault, pools[index]!.quoteVault] : [])] : []));
  const buildMaterialize = () => mixed ? createRefreshClassicMixedBoundedSnapshotV1Instruction({ snapshot: key(pdas.snapshot[0]),
    feedConfig: key(pdas.feed[0]), registry: key(canonical.registry[0]), sourcingPlan: key(pdas.sourcingPlan[0]), programId,
    sources: sourceAccounts.map((entry, index) => ({ sourceConfig: entry.sourceConfigPda, sourceRing: entry.sourceRingPda,
      ...([4, 5, 6, 9, 10].includes(proofs[index]!.kind) ? { quiet: { temporalModule: key(loaded.mixedTemporal[index]!.module[0]),
        sourceProgram: key(loaded.mixedTemporal[index]!.sourceProgram), sourceProgramData: key(loaded.mixedTemporal[index]!.sourceProgramData) } } :
        proofs[index]!.kind === 7 ? { quiet: { temporalModule: key(pools[index]!.pool),
          sourceProgram: key(loaded.mixedMarker[index]!.sourceProgram), sourceProgramData: key(loaded.mixedMarker[index]!.sourceProgramData) } } : {}),
      ...(isExecutionProof(proofs[index]!) ? { executionNative: { adapterVersion: sourceConfigs[index]!.adapterVersion, accounts: executionTail(index) } } : {}) })),
    refresh: { feedId, maxObservationAgeSlots: args.policy.maxObservationAgeSlots,
      expectedPrevSnapshotRevision: snapshot.snapshotRevision, expectedNewSnapshotRevision: snapshot.snapshotRevision + 1n,
      sourceCount: sourceAccounts.length, expectedSourceSetRevision: sourceConfigs[0]!.sourceSetRevision,
      expectedPlanHash: sourcingPlan.planHash, proofs } }) : createRefreshFeedTwapFromRingsAndSnapshotInstruction({ snapshot: key(pdas.snapshot[0]),
    feedConfig: key(pdas.feed[0]), registry: key(canonical.registry[0]), sourcingPlan: key(pdas.sourcingPlan[0]),
    feedTwap: key(pdas.twap[0]), sourceConfigs: sourceAccounts.map(source => source.sourceConfigPda),
    sourceRings: sourceAccounts.map(source => source.sourceRingPda), programId,
    refresh: { twapPolicy: { expectedFeedId: feedId, twapVersion: args.twapVersion,
      maxObservationAgeSlots: args.policy.maxObservationAgeSlots, minSourceCount: args.policy.minSourceCount,
      expectedPrevRevision: expected.expectedPrevTwapRevision, expectedNewRevision: expected.expectedNewTwapRevision },
      maxTwapAgeSlots: args.policy.maxSnapshotAgeSlots, expectedPrevSnapshotRevision: expected.expectedPrevSnapshotRevision,
      expectedNewSnapshotRevision: expected.expectedNewSnapshotRevision, sourceCount: sourceAccounts.length } });
  let materialize = buildMaterialize();
  const tag60Of = (ix: TransactionInstruction): MimirBetaInstruction => ({ programAddress: address(programId.toBase58()), data: Uint8Array.from(ix.data),
    accounts: ix.keys.map(meta => ({ address: address(meta.pubkey.toBase58()), isSigner: meta.isSigner, isWritable: meta.isWritable })) });
  let betaInstructions = [...prefixes, tag60Of(materialize)];
  const clockAddress = address(SYSVAR_CLOCK_ID.toBase58());
  const postAddresses = [...new Set([...rows.keys(),
    ...loaded.mixedTemporal.flatMap((entry, index) => entry && !nativePrefixes.has(index) ? [entry.module[0]] : []), clockAddress])];
  const simulateOwn = async (instructions: MimirBetaInstruction[]) => {
    const lifetime = await cohort.blockhash;
    const transaction = await compileMimirBetaTransactionV1({ feePayer: address(args.payer!.toBase58()),
      recentBlockhash: lifetime.blockhash, lastValidBlockHeight: lifetime.lastValidBlockHeight, instructions });
    return simulateExactPostAccounts(rpc, transaction.serializedTransaction, loaded.coherentSlot,
      dependencies.deployment.mimirProgramId, postAddresses, commitment);
  };
  const executionRefusal = (error: unknown) => {
    if (!execution || !(error instanceof MimirBetaSimulationError) || error.programId !== dependencies.deployment.mimirProgramId) return;
    if (error.customCode === 54) throw error;
    if (error.customCode === 1 && error.instructionIndex === prefixes.length && proofs.some(isExecutionProof)) {
      throw new MimirExecutionOpeningUnsupportedError({ stage: "simulation", reason: "publisher-rejected-execution-encoding",
        feedId: Uint8Array.from(feedId), programId }, { cause: error });
    }
  };
  const failed = (error: unknown): never => {
    executionRefusal(error);
    if (warming.length && error instanceof MimirBetaError && error.code === "SIMULATION_FAILED") {
      throw new MimirMixedBoundedWarmingError(Uint8Array.from(feedId), Object.freeze(warming), Object.freeze(prefixes.map(toWeb3)), mixedNow);
    }
    throw error;
  };
  const drift = (instructions: MimirBetaInstruction[]) => (error: unknown) => (executionRefusal(error), proveMimirBetaPreparationDrift(rpc, rows,
    loaded.coherentSlot, dependencies.deployment.mimirProgramId, commitment, error, instructions).catch(failed));
  const mutable = new Set([pdas.snapshot[0], ...(mixed ? [] : [pdas.twap[0]]), clockAddress,
    ...artifacts.artifacts.map(artifact => artifact.sourceRing), ...loaded.mixedTemporal.flatMap(entry => entry ? [entry.module[0]] : [])]);
  const captureIdentity = async (pool: (typeof pools)[number], plan: (typeof pools)[number]["readPlan"], at: typeof before) => {
    const descriptor = mimirBetaAllCaptureScanDescriptors().find(entry =>
      entry.descriptorId === pool.descriptorId && entry.descriptorHash === pool.descriptorHash) ?? invalid();
    const candidate = await decodeMimirBetaCaptureCandidate({ descriptor, pair: { baseMint: pool.baseMint, quoteMint: pool.quoteMint },
      context: plan.context, expectedPlan: plan, accounts: plan.allAddresses.map(value => at(value)) }).catch(invalid);
    return JSON.stringify([candidate.programId, candidate.pool, candidate.baseMint, candidate.quoteMint, candidate.baseVault,
      candidate.quoteVault, candidate.adapterVersion, candidate.token2022Mint, candidate.token2022PolicyHash, candidate.tokenProgramId,
      candidate.vaultAuthority, candidate.familyConfig, candidate.observationState]);
  };
  const authenticate = async (simulated: Awaited<ReturnType<typeof simulateOwn>>, inside: readonly Address[]) => {
    const postRows = new Map(postAddresses.map((value, index) => [value, simulated.accounts[index]!]));
    const after = (value: Address) => postRows.get(value) ?? invalid();
    const clockAccount = after(clockAddress);
    if (clockAccount.owner !== CLOCK_SYSVAR_OWNER.toBase58() || clockAccount.executable || clockAccount.data.length !== 40) invalid();
    const clockView = new DataView(clockAccount.data.buffer, clockAccount.data.byteOffset);
    const clockState = { slot: clockView.getBigUint64(0, true), unixTs: clockView.getBigInt64(32, true) };
    if (clockState.slot !== simulated.simulation.contextSlot || clockState.unixTs < 0n) invalid();
    if (mixed) mixedNow = clockState.unixTs;
    let moved: Address | null = null;
    const generation = new Set([...rows].filter(([, row]) => row.executable || row.owner === UPGRADEABLE_LOADER_ID.toBase58()).map(([value]) => value));
    const nativeData = new Set(execution ? loaded.adapterAccounts.flat().map(value => address(value.toString())).filter(value =>
      rows.has(value) && !generation.has(value) && rows.get(value)!.owner !== programId.toBase58()) : []);
    const consumed = new Set(prefixes.flatMap(ix => ix.accounts.map(meta => meta.address)));
    const closure = execution ? new Set([...executionClosure(), ...[...nativeData].filter(value => consumed.has(value))]) : new Set<Address>();
    const covered = new Set<Address>();
    const observations = new Set(loaded.adapterAccounts.map((accounts, index) =>
      address(accounts.at(sourceConfigs[index]!.adapterType === 3 ? -3 : -1)!.toString())));
    if (execution) for (const pool of pools) {
      const descriptor = mimirBetaAllCaptureScanDescriptors().find(entry =>
        entry.descriptorId === pool.descriptorId && entry.descriptorHash === pool.descriptorHash) ?? invalid();
      const plan = deriveMimirBetaCaptureReadPlan({ descriptor, primary: after(pool.pool),
        pair: { baseMint: pool.baseMint, quoteMint: pool.quoteMint },
        context: { observedSlot: clockState.slot, observedUnixTimestamp: clockState.unixTs } });
      const identity = (entry: typeof plan) => JSON.stringify([entry.program, entry.pool, entry.baseMint, entry.quoteMint, entry.baseVault,
        entry.quoteVault, entry.allAddresses, entry.auxiliary.map(node => [node.address, node.role, node.index])]);
      if ([0, 1, 3].includes(pool.creation.adapterType) && identity(plan) !== identity(pool.readPlan)) invalid();
      if (await captureIdentity(pool, plan, after) !== await captureIdentity(pool, plan, before)) invalid();
      plan.allAddresses.forEach(value => covered.add(value));
    }
    if ([...nativeData].some(value => !covered.has(value) && !observations.has(value))) invalid();
    if ([...closure].some(value => simulated.outsideSimulation.has(value) || !postRows.has(value))) invalid();
    for (const [value, previous] of rows) {
      const post = after(value);
      const module = loaded.mixedTemporal.some(entry => entry?.module[0] === value);
      if ((post.owner !== previous.owner && !(module && previous.owner === SYSTEM_ACCOUNT_OWNER.toBase58() && previous.data.length === 0 &&
            post.owner === programId.toBase58())) || post.executable !== previous.executable) invalid();
      if (execution && !mutable.has(value) && ((generation.has(value) || previous.owner === programId.toBase58()) &&
          !bytesEqual(post.data, previous.data) || nativeData.has(value) && post.data.length !== previous.data.length)) invalid();
      if (mutable.has(value) || nativeData.has(value) || closure.has(value) || simulated.outsideSimulation.has(value) || bytesEqual(post.data, previous.data)) continue;
      if (previous.owner === programId.toBase58() || post.data.length !== previous.data.length) invalid();
      moved ??= value;
    }
    if (inside.some(value => simulated.outsideSimulation.has(value))) invalid();
    if (moved !== null) {
      const observed = rows.get(clockAddress);
      throw new MimirBetaStalePreparationError({ reason: "source-drift", address: moved, observedSlot: loaded.coherentSlot,
        currentSlot: clockState.slot, currentUnixTimestamp: clockState.unixTs,
        observedUnixTimestamp: observed && observed.data.length === 40
          ? new DataView(observed.data.buffer, observed.data.byteOffset).getBigInt64(32, true) : null });
    }
    return { after, clockAccount, clockState };
  };
  const modulesInside = loaded.mixedTemporal.flatMap((entry, index) => entry && !nativePrefixes.has(index) ? [entry.module[0]] : []);
  let revision: unknown = null;
  const revise = async (full: MimirBetaSimulationError) => {
    try {
      executionRefusal(full);
      if (!mixed || proofs.filter(proof => proof.kind !== 0).length < 2) return null;
      if (full.programId !== dependencies.deployment.mimirProgramId ||
          full.instructionIndex !== prefixes.length || full.rejection === null) return await drift(betaInstructions)(full);
      const partial = await simulateOwn(prefixes).catch(drift(prefixes));
      const { after: at, clockState: prefixClock } = await authenticate(partial, [...artifacts.artifacts.map(artifact => artifact.sourceRing), ...modulesInside]);
      let selection: ReturnType<typeof selectMimirMixedBoundedProofSubsetV1>;
      try {
        selection = selectMimirMixedBoundedProofSubsetV1({ feed: feedConfig, plan: sourcingPlan, programId, clock: prefixClock, cluster: profile.cluster,
          maxObservationAgeSlots: args.policy.maxObservationAgeSlots,
          sources: sourceConfigs.map((config, index) => ({ config, sourceConfig: sourceAccounts[index]!.sourceConfigPda, proof: proofs[index]!,
            ring: decodeMimirBrowserSourceRingV1(at(artifacts.artifacts[index]!.sourceRing).data),
            ...(isExecutionProof(proofs[index]!) ? { executionOpening: nativeAt(index, at, prefixClock.unixTs).mixedOpening } : {}),
            ...([4, 5, 6, 9, 10].includes(proofs[index]!.kind) ? { quiet: { module: portableShell(at(loaded.mixedTemporal[index]!.module[0])),
              sourceProgram: portableShell(at(loaded.mixedTemporal[index]!.sourceProgram)),
              sourceProgramData: portableShell(at(loaded.mixedTemporal[index]!.sourceProgramData)) } } :
              proofs[index]!.kind === 7 ? { quiet: { module: portableShell(at(pools[index]!.pool)),
                sourceProgram: portableShell(at(loaded.mixedMarker[index]!.sourceProgram)),
                sourceProgramData: portableShell(at(loaded.mixedMarker[index]!.sourceProgramData)) } } : {}) })) });
      } catch (cause) { return failed(cause instanceof MimirMixedBoundedNoProofSubsetError && !warming.length ? cause : full); }
      if (selection.proofs.every((proof, index) => proof === proofs[index])) return failed(full);
      selection.proofs.forEach((proof, index) => { if (isExecutionProof(proof) && proof !== proofs[index]) invalid(); });
      proofs.splice(0, proofs.length, ...selection.proofs);
      materialize = buildMaterialize();
      betaInstructions = [...prefixes, tag60Of(materialize)];
      return betaInstructions;
    } catch (error) { throw (revision = error); }
  };
  const simulated = await cohort.simulate({ instructions: betaInstructions, minContextSlot: loaded.coherentSlot,
    expectedProgram: dependencies.deployment.mimirProgramId, addresses: postAddresses, revise })
    .catch(error => error === revision ? Promise.reject(error) : drift(betaInstructions)(error));
  if ([pdas.snapshot[0], ...(mixed ? [] : [pdas.twap[0]])].some(value => simulated.outsideSimulation.has(value))) invalid();
  const { after, clockAccount, clockState } = await authenticate(simulated, [...artifacts.artifacts.map(artifact => artifact.sourceRing), ...modulesInside]);
  if (mixed && after(pdas.snapshot[0]).data[OFFSETS.status] === 1) {
    let cond = 0, mask = 0, stamped = 0;
    artifacts.artifacts.forEach((artifact, index) => { const stamp = readMimirRingStamp(after(artifact.sourceRing).data);
      if (stamp.cond !== 0) { cond |= stamp.cond; mask |= stamp.mask; stamped |= 1 << index; } });
    if ((conditioned & ~stamped) !== 0) invalid();
    if (stamped === 0) {
      proofs.forEach((proof, index) => {
        if (proof.kind !== 5 || (notReadySources >> index) & 1) return;
        const module = decodeMimirBrowserCpmmQuietTemporalModuleV2(after(loaded.mixedTemporal[index]!.module[0]).data,
          decodeMimirBrowserSourceRingV1(after(artifacts.artifacts[index]!.sourceRing).data));
        if (!module.invalidated && module.anchorB !== null && module.qLowerX64 !== 0n) return;
        notReadySources |= 1 << index;
        warming.push({ sourceIndex: index, committedAnchorUnixTs: module.anchorA.unixTs,
          readyAtUnixTs: module.anchorA.unixTs + CPMM_QUIET_TEMPORAL_MODULE_V2.requiredSecs });
      });
      if (notReadySources === 0) invalid();
      cond = MIMIR_COND.NOT_READY; stamped = notReadySources;
    }
    const kinds = proofs.map(proof => proof.kind);
    const predicted = predictMimirDegradedSnapshot(before(pdas.snapshot[0]).data, { newRevision: snapshot.snapshotRevision + 1n,
      minSources: sourcingPlan.minSources, sourceCount: artifacts.artifacts.length, snapshotSource: kinds.includes(10) ? 7 : kinds.includes(9) ? 6 : 5, clock: clockState,
      conditionFlags: cond, powersMask: mask, conditionedSources: stamped });
    if (!bytesEqual(after(pdas.snapshot[0]).data, predicted)) invalid();
    const budget = kinds.includes(10) ? [buildMimirBetaComputeUnitLimitInstruction(mimirCurrentPointComputeUnitLimit(prefixes.length))] : [];
    const degradedPlan: MimirMixedDegradedRefreshPlanV1 = Object.freeze({ semantics: "mixedDegraded", profile, feedId: Uint8Array.from(feedId),
      instructions: Object.freeze([...budget, ...betaInstructions].map(toWeb3)),
      instructionRoles: Object.freeze([...budget.map(() => "compute-unit-limit"), ...prefixes.map(() => "source-ring-refresh"), "mixed-degraded-snapshot"]),
      liveBeforeBuild: Object.freeze({ clockSlot: clockState.slot, clockUnixTs: clockState.unixTs, fetchedSlot: simulated.simulation.contextSlot }),
      proof: Object.freeze({ mode: "mixedDegraded", validUntilSlot: clockState.slot + BigInt(feedConfig.maxSnapshotAgeSlots), validBeforeUnixTs: null,
        sourceKinds: Object.freeze(kinds), postSnapshot: Uint8Array.from(predicted) }),
      degraded: validateDegradedSnapshot(predicted),
      warming: Object.freeze(notReadySources && !(cond & ~MIMIR_COND.NOT_READY) ? warming.filter(entry => (notReadySources >> entry.sourceIndex) & 1) : []) });
    return { plan: degradedPlan as unknown as MimirMixedBoundedLiveRefreshPlanV1, clock: { address: key(clockAddress), owner: key(clockAccount.owner),
      executable: false, data: Uint8Array.from(clockAccount.data) } };
  }
  const postSnapshot = decodeFeedSnapshotHeader(after(pdas.snapshot[0]).data);
  // Mixed never reads the retained account as active scalar authority; byte equality is checked below.
  const postTwap = mixed ? twap as FeedTwapStateHeader : decodeFeedTwapStateHeader(after(pdas.twap[0]).data);
  const postRings = artifacts.artifacts.map(artifact => decodeMimirBrowserSourceRingV1(after(artifact.sourceRing).data));
  const executionOpenings: (MimirMixedNativeOpeningV1 | undefined)[] = [];
  if (!mixed && postRings.some(ring => (ring.windowFlags & 4) !== 0)) invalid();
  for (let index = 0; index < pools.length; index += 1) {
    const pool = pools[index]!, source = sourceConfigs[index]!, ring = postRings[index]!, oldRing = sourceRings[index]!;
    if (ring.sourceIndex !== index || ring.bump !== loaded.sourcePdas[index]!.sourceRing[1] || ring.status !== 0 ||
        !bytesEqual(ring.feedId, feedId) || !bytesEqual(ring.sourceConfig, sourceAccounts[index]!.sourceConfigPda.toBytes()) ||
        !bytesEqual(ring.poolOrMarket, source.poolOrMarket) || !bytesEqual(ring.selectedPlanHash, sourcingPlan.planHash) ||
        ring.adapterType !== source.adapterType || ring.ringVersion !== sourcingPlan.ringVersion ||
        ring.sourceConfigRevision !== source.sourceConfigRevision || ring.sourceSetRevision !== source.sourceSetRevision ||
        ring.sourceWeightBps !== source.maxSourceWeightBps || ring.routeCorrelationGroup !== source.routeCorrelationGroup ||
        ring.newestSlot < oldRing.newestSlot || ring.newestSlot > clockState.slot ||
        ring.completedEndSlot > clockState.slot || ring.completedActivitySlot > clockState.slot) invalid();
    if (mixed && (ring.newestSlot > oldRing.newestSlot ? ring.newestSlot !== clockState.slot :
        !bytesEqual(before(artifacts.artifacts[index]!.sourceRing).data, after(artifacts.artifacts[index]!.sourceRing).data))) invalid();
    if (source.adapterType === SourceAdapterType.OrcaWhirlpool) {
      if (ring.windowFlags !== 1) invalid();
      continue;
    }
    if (mixed && proofs[index]!.kind === 0 && (loaded.mixedTemporal[index] || idleDlmmSpot(source)) && ring.windowFlags === 1) {
      // UNKNOWN carries only the successfully executed normal77 point/cost, never quiet duration.
      continue;
    }
    if (mixed && (proofs[index]!.kind === 9 || proofs[index]!.kind === 10)) {
      if (ring.windowFlags !== 1 || ring.completedEndSlot !== ring.newestSlot || !sampledGeneration(source.adapterType, after, profile.cluster)) invalid();
      continue;
    }
    if (mixed && [4, 5, 6].includes(proofs[index]!.kind)) {
      if (ring.windowFlags !== 1 || ring.completedEndSlot !== ring.newestSlot || ring.completedActivitySlot !== 0n) invalid();
      const temporal = loaded.mixedTemporal[index]!;
      const module = after(temporal.module[0]);
      const generation = { sourceProgram: after(temporal.sourceProgram), sourceProgramData: after(temporal.sourceProgramData) };
      if (!(source.adapterType === 7 ? verifyDammExecutableGeneration : verifyCpmmExecutableGeneration)(generation.sourceProgram, generation.sourceProgramData, profile.cluster)) invalid();
      if (source.adapterType === 7) {
        const data = after(pool.pool).data, v = new DataView(data.buffer, data.byteOffset);
        const u128 = (offset: number) => v.getBigUint64(offset, true) | v.getBigUint64(offset + 8, true) << 64n;
        const context = storedReadContextHash({ source, feedConfig, selectedPlanHash: sourcingPlan.planHash,
          sqrtMin: u128(424), sqrtMax: u128(440), poolData: data, moduleVersion: temporal.version === 3 ? 3 : 1, cluster: profile.cluster });
        if (selectMimirDammTemporalVersion(data) !== temporal.version) invalid();
        const decoded = temporal.version === 3 ? decodeMimirBrowserDammReserveTemporalModuleV3(module.data, ring) :
          decodeMimirBrowserSourceTemporalModuleV1(module.data, ring);
        const tail = "dammReserveTail" in decoded ? decoded.dammReserveTail : decoded.dammOnlyBTail;
        if (!bytesEqual(context, tail.contextHash)) invalid();
        if (clockState.unixTs - tail.anchor.unixTs < MIXED_SUPPORT_MIN_AGE_SECS) notReady(index, tail.anchor.unixTs);
        if ("dammReserveTail" in decoded) {
          // Authenticate the current principal witness; interval enclosure remains producer-owned.
          const liquidity = u128(360), sqrt = u128(456), min = u128(424), max = u128(440), permanent = u128(552);
          const db = (v.getBigUint64(688, true) << 128n) - liquidity * (sqrt - min);
          if (min <= 0n || min >= max || max >= 1n << 96n || sqrt < min || sqrt > max ||
              permanent === 0n || permanent > liquidity || db < 0n || db >= 1n << 192n || data[482] !== 0 || data[483] !== 0 ||
              [decoded.dammReserveTail.anchor, decoded.dammReserveTail.pendingAnchor].some(anchor => anchor !== null &&
                (anchor.sqrtPrice < min || anchor.sqrtPrice > max || anchor.permanentK > permanent || anchor.db > db ||
                  anchor.lpBCumulative > u128(584) || anchor.protocolBCumulative > v.getBigUint64(608, true)))) invalid();
        }
      } else {
        const poolData = after(pool.pool).data;
        const context = computeMimirCpmmQuietContextHash({ sourceConfig: artifacts.artifacts[index]!.sourceConfig, source,
          feed: feedConfig, planHash: sourcingPlan.planHash, ammConfig: address(new PublicKey(readRaydiumCpmmPoolAmmConfig(poolData)).toBase58()),
          oracle: loaded.adapterAccounts[index]!.at(-1)!, sourceProgram: temporal.sourceProgram,
          sourceProgramData: temporal.sourceProgramData, token0IsBase: raydiumCpmmPoolToken0IsBaseForFeed(poolData, feedConfig, source),
          cluster: loaded.generationCluster });
        const decoded = decodeMimirBrowserCpmmQuietTemporalModuleV2(module.data, ring);
        if (!bytesEqual(context, decoded.contextHash)) invalid();
        if (clockState.unixTs - decoded.anchorA.unixTs < CPMM_QUIET_TEMPORAL_MODULE_V2.requiredSecs)
          notReady(index, decoded.anchorA.unixTs, CPMM_QUIET_TEMPORAL_MODULE_V2.requiredSecs);
      }
      continue;
    }
    const verified = nativeAt(index, after, clockState.unixTs);
    if (isExecutionProof(proofs[index]!)) {
      if (verified.mixedOpening.kind !== proofs[index]!.kind) invalid();
      executionOpenings[index] = verified.mixedOpening;
    }
    if (mixed && proofs[index]!.kind === 2 && verified.mixedOpening.kind === 2 && clockState.unixTs - verified.mixedOpening.oldTimestamp < MIXED_SUPPORT_MIN_AGE_SECS) {
      notReady(index, verified.mixedOpening.oldTimestamp);
    }
    if (!bytesEqual(ring.lastObservationHash, verified.selectedFingerprint) ||
        ((ring.windowFlags & 1) !== 0 && (ring.windowFlags !== (source.adapterType === 2 ? 7 : 3) ||
          ring.completedPriceX64 !== verified.nativePrice))) invalid();
  }
  if (mixed) {
    if ((!simulated.outsideSimulation.has(pdas.twap[0]) && !bytesEqual(previousTwapData, after(pdas.twap[0]).data)) ||
        !bytesEqual(computeLifecycleSourcingPlanHash(sourcingPlan), sourcingPlan.planHash) ||
        !bytesEqual(computeLifecycleSourceSetRoot(feedId, sourceConfigs), sourcingPlan.sourceSetHash) ||
        !bytesEqual(feedConfig.anchorPolicyHash, sourcingPlan.anchorPolicyHash) ||
        feedConfig.priceExponent !== sourcingPlan.priceExponent ||
        sourceConfigs.some(source => source.sourceSetRevision !== sourceConfigs[0]!.sourceSetRevision)) invalid();
    if (sourceConfigs.length !== sourcingPlan.minSources || postRings.some(ring => ring.observationKind !== 0 || ring.sampleCount !== 1 ||
        ring.lastActivitySlot !== 0n || ring.completedActivitySlot !== 0n || (ring.windowFlags & 1) === 0 ||
        clockState.slot - ring.completedEndSlot > BigInt(Math.min(args.policy.maxObservationAgeSlots,
          feedConfig.maxSourceActivityAgeSlots, sourcingPlan.maxSourceActivityAgeSlots)))) invalid();
    if (twap.revision > 0n && (!('correlationMaskHash' in twap) || !bytesEqual(twap.correlationMaskHash, sourcingPlan.sourceSetHash) ||
        twap.sourceSetRevision !== sourceConfigs[0]!.sourceSetRevision || twap.status !== 0 ||
        !bytesEqual(twap.feedId, feedId) || !bytesEqual(twap.selectedPlanHash, sourcingPlan.planHash) ||
        twap.twapVersion !== args.twapVersion || twap.bump !== pdas.twap[1])) invalid();
    if (snapshot.snapshotRevision > 0n && snapshot.snapshotSource !== SnapshotSource.AtomicLite &&
        snapshot.snapshotSource !== SnapshotSource.Deep && snapshot.snapshotSource !== SnapshotSource.MixedBounded &&
        snapshot.snapshotSource !== SnapshotSource.Sampled && snapshot.snapshotSource !== MIMIR_CURRENT_POINT_SNAPSHOT_SOURCE_KIND) invalid();
    const wire = decodeRefreshClassicMixedBoundedSnapshotV1Data(materialize.data);
    if (wire.sourceCount !== sourceConfigs.length || !bytesEqual(wire.feedId, feedId) ||
        wire.expectedPrevSnapshotRevision !== snapshot.snapshotRevision || wire.expectedNewSnapshotRevision !== snapshot.snapshotRevision + 1n ||
        wire.expectedSourceSetRevision !== sourceConfigs[0]!.sourceSetRevision || !bytesEqual(wire.expectedPlanHash, sourcingPlan.planHash)) invalid();
    const projected = projectMimirMixedBoundedV1({ feed: feedConfig, plan: sourcingPlan, programId, clock: clockState, cluster: profile.cluster,
      maxObservationAgeSlots: args.policy.maxObservationAgeSlots,
      sources: sourceConfigs.map((config, index) => ({ config, ring: postRings[index]!, sourceConfig: sourceAccounts[index]!.sourceConfigPda,
        proof: wire.proofs[index]!, ...(executionOpenings[index] ? { executionOpening: executionOpenings[index] } : {}), ...([4, 5, 6, 9, 10].includes(wire.proofs[index]!.kind) ? { quiet: {
          module: portableShell(after(loaded.mixedTemporal[index]!.module[0])),
          sourceProgram: portableShell(after(loaded.mixedTemporal[index]!.sourceProgram)),
          sourceProgramData: portableShell(after(loaded.mixedTemporal[index]!.sourceProgramData)) } } :
          wire.proofs[index]!.kind === 7 ? { quiet: { module: portableShell(after(pools[index]!.pool)),
            sourceProgram: portableShell(after(loaded.mixedMarker[index]!.sourceProgram)),
            sourceProgramData: portableShell(after(loaded.mixedMarker[index]!.sourceProgramData)) } } : {}) })) });
    const pointBudget = wire.proofs.some(proof => proof.kind === 10)
      ? [buildMimirBetaComputeUnitLimitInstruction(mimirCurrentPointComputeUnitLimit(prefixes.length))] : [];
    const compiled = [...pointBudget, ...betaInstructions];
    const writable = new Set(compiled.flatMap(ix => ix.accounts.filter(meta => meta.isWritable).map(meta => meta.address)));
    const signers = new Set([args.payer!.toBase58(), ...compiled.flatMap(ix => ix.accounts.filter(meta => meta.isSigner).map(meta => meta.address))]);
    const shape = (ix: MimirBetaInstruction) => ({ data: ix.data, keys: ix.accounts.map(meta => ({ pubkey: { toBase58: () => meta.address },
      isSigner: signers.has(meta.address), isWritable: writable.has(meta.address) })) });
    const kinds = wire.proofs.map(proof => proof.kind);
    let frontierEligible: boolean | null = null;
    verifyMixedSnapshotBytes(after(pdas.snapshot[0]).data, projected, { feedId, feedConfig, sourcingPlan,
      feedConfigPda: key(pdas.feed[0]), sourceConfigs, postRings, clock: clockState, revision: snapshot.snapshotRevision + 1n,
      maxObservationAgeSlots: args.policy.maxObservationAgeSlots, frontier: spotSlot => {
        const supports = new Map(projected.declaredSupports.map(support => [support.sourceIndex, support]));
        const predicted = predictF1Block({ mask: projected.selectedSourceIndices.reduce((mask, index) => mask | 1n << BigInt(sourceConfigs[index]!.sourceIndex), 0n),
          rows: artifacts.artifacts.map((artifact, index) => { const support = supports.get(index);
            return { kind: frontierWireKind(wire.proofs[index]!), sourceConfigData: after(artifact.sourceConfig).data, ringData: after(artifact.sourceRing).data,
              ...([4, 5, 6, 9].includes(kinds[index]!) ? { moduleData: after(loaded.mixedTemporal[index]!.module[0]).data } : {}),
              ...(kinds[index] === 9 ? { programData: after(loaded.mixedTemporal[index]!.sourceProgramData).data } : {}),
              window: support ? [support.startUnixTs, support.endUnixTs] as const : [0n, 0n] as const }; }),
          spotSlot, clockSlot: clockState.slot, now: clockState.unixTs,
          bindTag: frontierBindTag(after(pdas.feed[0]).data, after(pdas.sourcingPlan[0]).data), wireAge: wire.maxObservationAgeSlots,
          sampled: projected.sampledDepthFloorNative !== null,
          grammarOk: prefixes.map((_, index) => frontierPrefixGrammarOk(shape(betaInstructions[index]!), after(artifacts.artifacts[index]!.sourceRing).data,
            sourceConfigs[index]!.adapterType === SourceAdapterType.PumpSwap, kinds[index]!)),
          publisherOk: frontierPublisherOk(shape(betaInstructions.at(-1)!), kinds) });
        frontierEligible = predicted.block[30] === 1;
        return predicted;
      } });
    if (args.requireFrontierRecordEligible && frontierEligible !== true) throw new Error("MimirFrontierRecordIneligible");
    if (validBeforeUnixTs !== null && clockState.unixTs + 5n >= validBeforeUnixTs) throw new MimirMixedBoundedPreparationExpiredError(validBeforeUnixTs);
    const instructions = [...pointBudget, ...betaInstructions].map(toWeb3);
    expected = { ...expected, expectedNewTwapRevision: twap.revision, expectedNewSnapshotRevision: postSnapshot.snapshotRevision };
    const liveBeforeBuild = { snapshot, feedConfig, registry, sourcingPlan, twap, sourceConfigs, sourceRings,
      fetchedSlot: simulated.simulation.contextSlot, clockSlot: clockState.slot, clockUnixTs: clockState.unixTs };
    const liveAfterSimulation = { ...liveBeforeBuild, snapshot: postSnapshot, sourceRings: postRings };
    const consumerWidth = 5 + sourceAccounts.length * 2 + wire.proofs.filter(proof => proof.kind >= 4).length * 3;
    const tail = materialize.keys.slice(5, consumerWidth).map(meta => portableShell(after(address(meta.pubkey.toBase58()))));
    const executionNativeTail = wire.proofs.flatMap((proof, index) => isExecutionProof(proof) ? [{ sourceIndex: index,
      kind: proof.kind as 1 | 2 | 3, adapterVersion: sourceConfigs[index]!.adapterVersion, accounts: executionTail(index) }] : []);
    if (materialize.keys.length !== consumerWidth + executionNativeTail.reduce((sum, row) => sum + row.accounts.length, 0) ||
        executionNativeTail.flatMap(row => row.accounts).some((value, offset) => !value.equals(materialize.keys[consumerWidth + offset]!.pubkey))) invalid();
    const modules = wire.proofs.flatMap((proof, index) => [4, 5, 6].includes(proof.kind) ? [after(loaded.mixedTemporal[index]!.module[0]).data] :
      proof.kind === 7 ? [after(pools[index]!.pool).data] : []);
    const provenance = projected.pointFloorBudgetNative !== null || projected.sampledDepthFloorNative !== null ? (projected.pointFloorBudgetNative !== null
      ? computeMimirCurrentPointProvenance : computeMimirSampledIntervalProvenance)({ tag83Data: materialize.data,
      publisherKeys: materialize.keys.map(meta => meta.pubkey.toBytes()), snapshot: after(pdas.snapshot[0]).data,
      sources: artifacts.artifacts.map((artifact, index) => ({ sourceIndex: index, wireKind: wire.proofs[index]!.kind,
        sourceConfigData: after(artifact.sourceConfig).data, ringData: after(artifact.sourceRing).data })),
      triples: wire.proofs.flatMap((proof, index) => proof.kind >= 4 ? [{ sourceIndex: index, wireKind: proof.kind,
        data: proof.kind === 7 ? after(pools[index]!.pool).data : after(loaded.mixedTemporal[index]!.module[0]).data }] : []) }).hash :
      mixedBoundedProvenanceV1(materialize, after(pdas.snapshot[0]).data,
        artifacts.artifacts.map(artifact => ({ config: after(artifact.sourceConfig).data, ring: after(artifact.sourceRing).data })), modules,
        executionNativeTail.map(row => row.adapterVersion));
    const publicPlan = cloneAuthorityGraph<MimirMixedBoundedLiveRefreshPlanV1>({ semantics: "mixedBounded", profile, feedId,
      accounts: { feedSnapshotPda: key(pdas.snapshot[0]), feedConfigPda: key(pdas.feed[0]), oracleRegistryPda: key(canonical.registry[0]),
        sourcingPlanPda: key(pdas.sourcingPlan[0]), feedTwapPda: key(pdas.twap[0]), sourceAccounts },
      liveBeforeBuild, liveAfterSimulation, expected, instructions,
      instructionRoles: [...pointBudget.map(() => "compute-unit-limit"), ...prefixes.map(() => "source-ring-refresh"), "mixed-bounded-snapshot"],
      bridge: bridgeFromExpected({ behavior: "current", expected, snapshot: postSnapshot, clock: clockState, policy: args.policy,
        acceptedPrice: deriveMimirOracleSnapshotPriceFromX64({ priceX64: projected.priceX64,
          priceExponent: feedConfig.priceExponent, expectedPriceExponent: sourcingPlan.priceExponent }) }),
      proof: { mode: "mixedBounded", revisionBehavior: "advance", mimirRefreshInstructionOffset: pointBudget.length,
        mimirReadInstructionOffset: pointBudget.length + prefixes.length,
        proofDescriptor: "complete-source-set+mixed-bounded-v1", validUntilSlot: projected.validUntilSlot, validBeforeUnixTs,
        sourceActivitySlot: 0n, actualPostRevisions: { twapRevision: twap.revision, snapshotRevision: postSnapshot.snapshotRevision } },
      mixedBounded: { ...projected, provenance, sourceKinds: wire.proofs.map(proof => proof.kind), preparedTail: tail,
        nativeOpeningMode: execution ? "execution" : "prepared", executionNativeTail } });
    const shell = (role: string, value: Address) => { const row = before(value);
      return [role, key(value), key(row.owner), row.executable] as const; };
    const generation = (pin: readonly [Address, Address, bigint], valid: boolean) => {
      const data = valid ? before(pin[1]).data : undefined;
      return [key(pin[0]), key(pin[1]), pin[2], "canonical-option", null, data ? [new DataView(data.buffer, data.byteOffset).getBigUint64(4, true),
        data[12] === 1 ? new PublicKey(data.subarray(13, 45)) : null] as const : null] as const;
    };
    const pins = mimirExecutableGenerationPins(profile.cluster);
    const sourceApprovalIdentities = sourceConfigs.map((source, index) => {
      const pool = pools[index]!, adapter = loaded.adapterAccounts[index]!, temporal = loaded.mixedTemporal[index], marker = loaded.mixedMarker[index];
      const tailRoles = source.adapterType === 3 ? ["observation", "source-program", "source-program-data"] :
        source.adapterType === 1 || source.adapterType === 2 ? ["observation"] : [];
      const tail = tailRoles.length ? adapter.slice(-tailRoles.length) : [];
      const orcaValid = !!marker && rows.has(marker.sourceProgram) && rows.has(marker.sourceProgramData) &&
        verifyOrcaExecutableGeneration(before(marker.sourceProgram), before(marker.sourceProgramData), profile.cluster);
      return { sourceIndex: source.sourceIndex, adapterType: source.adapterType, adapterVersion: source.adapterVersion,
        inputs: [shell("source-config", artifacts.artifacts[index]!.sourceConfig), shell("source-ring", artifacts.artifacts[index]!.sourceRing),
          ...pool.creation.staticAccounts.map(entry => shell(entry.role, entry.address)),
          ...tail.flatMap((value, offset) => rows.has(value) ? [shell(tailRoles[offset]!, value)] : [])],
        temporalPolicies: temporal ? [[temporal.version === 4 ? "sampled" : source.adapterType === 2 ? "cpmm-quiet" : "damm-temporal", temporal.version, key(temporal.module[0])] as const] : [],
        generationPolicies: temporal ? [generation(temporal.version === 4 ? sampledPin(source.adapterType, profile.cluster) :
          pins[source.adapterType === 2 ? "cpmm" : "damm"], true)] :
          marker ? [generation(pins.orca, orcaValid)] :
          source.adapterType === 3 ? [generation(pins.dlmm, verifyDlmmExecutableGeneration(
            before(pins.dlmm[0]), before(pins.dlmm[1]), profile.cluster) || invalid())] : [] };
    });
    liveRefreshPlanAuthorities.set(publicPlan, cloneAuthorityGraph<AuthenticatedMimirMixedBoundedLiveRefreshPlanV1>({ ...publicPlan,
      authorityVersion: MIMIR_LIVE_REFRESH_AUTHORITY_VERSION, payer: args.payer!, sourceApprovalIdentities,
      builderVersions: { registryVersion: args.registryVersion, sourcingPlanId: sourcingPlan.planId,
        sourcingPlanVersion: sourcingPlan.planVersion, twapVersion: args.twapVersion, sourceRingVersion: sourcingPlan.ringVersion } }));
    return { plan: publicPlan, clock: { address: key(clockAddress), owner: key(clockAccount.owner), executable: false,
      data: Uint8Array.from(clockAccount.data) } };
  }
  const cheaper = (a: SourceObservationRingV1Header, b: SourceObservationRingV1Header) =>
    a.completedMinEconLossFloorNative < b.completedMinEconLossFloorNative ||
    (a.completedMinEconLossFloorNative === b.completedMinEconLossFloorNative &&
      (a.completedMinCapitalRequiredFloorNative < b.completedMinCapitalRequiredFloorNative ||
        (a.completedMinCapitalRequiredFloorNative === b.completedMinCapitalRequiredFloorNative && a.sourceIndex < b.sourceIndex)));
  const representatives = (rings: readonly SourceObservationRingV1Header[]) => {
    const groups = new Map<number, SourceObservationRingV1Header>();
    for (const ring of rings) {
      const previous = groups.get(ring.routeCorrelationGroup);
      if (!previous || cheaper(ring, previous)) groups.set(ring.routeCorrelationGroup, ring);
    }
    return [...groups.values()];
  };
  const normalize = (rings: readonly SourceObservationRingV1Header[]) => {
    const effective = representatives(rings);
    const total = effective.reduce((sum, ring) => sum + ring.sourceWeightBps, 0);
    if (total <= 0) invalid();
    const entries = effective.map(ring => ({ ring, weight: Math.floor(ring.sourceWeightBps * 10_000 / total),
      remainder: ring.sourceWeightBps * 10_000 % total }));
    const residual = 10_000 - entries.reduce((sum, entry) => sum + entry.weight, 0);
    const order = [...entries].sort((a, b) => b.remainder - a.remainder || a.ring.sourceIndex - b.ring.sourceIndex);
    if (residual < 0 || residual > order.length) invalid();
    for (let index = 0; index < residual; index++) order[index]!.weight++;
    return entries;
  };
  const priceOrder = (a: { ring: SourceObservationRingV1Header }, b: { ring: SourceObservationRingV1Header }) =>
    a.ring.completedPriceX64 < b.ring.completedPriceX64 ? -1 : a.ring.completedPriceX64 > b.ring.completedPriceX64 ? 1 : a.ring.sourceIndex - b.ring.sourceIndex;
  const preliminaryMedian = (rings: readonly SourceObservationRingV1Header[]) => {
    const entries = normalize(rings).sort(priceOrder);
    let weight = 0;
    for (let index = 0; index < entries.length; index++) {
      weight += entries[index]!.weight;
      if (weight >= 5_000) {
        const price = entries[index]!.ring.completedPriceX64;
        return weight === 5_000 ? price + ((entries[index + 1] ?? invalid()).ring.completedPriceX64 - price) / 2n : price;
      }
    }
    return invalid();
  };
  const dispersion = (price: bigint, reference: bigint) => {
    if (reference <= 0n) invalid();
    const diff = price > reference ? price - reference : reference - price;
    if (diff * 10_000n >= 1n << 128n) invalid();
    return diff * 10_000n / reference;
  };
  const maxAge = BigInt(Math.min(args.policy.maxObservationAgeSlots, sourcingPlan.maxSourceActivityAgeSlots));
  if (args.policy.minSourceCount !== sourcingPlan.minSources) invalid();
  const minRequired = sourcingPlan.minSources;
  const eligible = postRings.filter(ring => (ring.windowFlags & 1) !== 0 &&
    clockState.slot - ring.completedEndSlot <= maxAge &&
    (ring.completedActivitySlot === 0n || clockState.slot - ring.completedActivitySlot <= maxAge));
  if (eligible.length < minRequired) throw new Error("StaleSourceActivity");
  const preliminary = preliminaryMedian(eligible);
  const selectedRings = eligible.filter(ring => dispersion(ring.completedPriceX64, preliminary) <= BigInt(sourcingPlan.maxDispersionBps));
  if (selectedRings.length < minRequired) throw new Error("DispersionTooWide");
  const selectedSources = selectedRings.map(ring => sourceConfigs[ring.sourceIndex]!);
  const mask = selectedRings.reduce((mask, ring) => mask | (1n << BigInt(ring.sourceIndex)), 0n);
  const unknownMask = selectedRings.reduce((mask, ring) => (ring.windowFlags & 2) === 0 ? mask | (1n << BigInt(ring.sourceIndex)) : mask, 0n);
  const twapUnchanged = twap.revision > 0n && postTwap.revision === twap.revision && bytesEqual(previousTwapData, after(pdas.twap[0]).data);
  const snapshotUnchanged = twapUnchanged && postSnapshot.snapshotRevision === snapshot.snapshotRevision &&
    bytesEqual(before(pdas.snapshot[0]).data, after(pdas.snapshot[0]).data);
  if (postTwap.sourceMask !== mask || postTwap.unknownActivitySourceMask !== unknownMask ||
      (!twapUnchanged && postTwap.revision !== expected.expectedNewTwapRevision) || postTwap.bump !== pdas.twap[1] ||
      !bytesEqual(postTwap.feedId, feedId) || !bytesEqual(postTwap.selectedPlanHash, sourcingPlan.planHash) ||
      !bytesEqual(postTwap.correlationMaskHash, sourcingPlan.sourceSetHash) ||
      (!snapshotUnchanged && postSnapshot.snapshotRevision !== expected.expectedNewSnapshotRevision) || postSnapshot.snapshotSource !== SnapshotSource.Deep ||
      !bytesEqual(postSnapshot.feedId, feedId) || !bytesEqual(postSnapshot.feedConfig, key(pdas.feed[0]).toBytes()) ||
      !bytesEqual(postSnapshot.sourcingPlanHash, sourcingPlan.planHash) || postSnapshot.sourceMask !== mask ||
      postSnapshot.sourceCount < feedConfig.minSourceCount || postSnapshot.venueCount < feedConfig.minVenueCount ||
      postSnapshot.correlationGroupCount < feedConfig.minCorrelationGroupCount || postSnapshot.coverageRatioBps < feedConfig.minCoverageRatioBps ||
      postSnapshot.confidenceBps > feedConfig.maxConfidenceBps || postSnapshot.dispersionBps > feedConfig.maxDispersionBps ||
      postSnapshot.snapshotSlot > clockState.slot || postSnapshot.snapshotUnixTs > clockState.unixTs ||
      postSnapshot.validUntilSlot < clockState.slot || postSnapshot.priceX64 !== postTwap.twapShortX64) invalid();
  const effective = representatives(selectedRings);
  if (effective.length !== postTwap.sourceTableCount) invalid();
  const normalized = normalize(selectedRings);
  const capOrder = [...normalized].sort((a, b) => cheaper(a.ring, b.ring) ? -1 : cheaper(b.ring, a.ring) ? 1 : 0);
  let attackerWeight = 0, attackerCount = 0, attackerMask = 0n, loss = 0n, capital = 0n;
  for (let index = 0; index < capOrder.length; index += 1) {
    const entry = capOrder[index]!, cap = postTwap.sourceCapEntries[index] ?? invalid();
    const selected = attackerWeight < 5_000;
    if (cap.sourceIndex !== entry.ring.sourceIndex || cap.weightBps !== entry.weight || cap.flags !== (selected ? 1 : 0)) invalid();
    if (selected) {
      attackerWeight += entry.weight; attackerCount += 1; attackerMask |= 1n << BigInt(entry.ring.sourceIndex);
      loss += entry.ring.completedMinEconLossFloorNative; capital += entry.ring.completedMinCapitalRequiredFloorNative;
    }
  }
  if (postTwap.attackerSourceMask !== attackerMask || postTwap.attackerSetWeightBps !== attackerWeight ||
      postTwap.attackerSetSourceCount !== attackerCount || postTwap.effectiveSourceCount !== effective.length ||
      postTwap.attackerSetEconLossFloorWindowNative !== loss || postTwap.attackerSetCapitalRequiredFloorWindowNative !== capital ||
      postSnapshot.attackerSourceMask !== attackerMask || postSnapshot.attackerSetWeightBps !== attackerWeight ||
      postSnapshot.attackerSetSourceCount !== attackerCount || postSnapshot.effectiveSourceCount !== effective.length ||
      postSnapshot.attackerSetEconLossFloorNative !== loss || postSnapshot.attackerSetCapitalRequiredFloorNative !== capital ||
      postSnapshot.attackerSetFeeLossFloorMirror !== loss) invalid();
  // Authenticate the deciding median against the verified source rings; spot never grants duration.
  const deciding = postTwap.sourceCapEntries.map(cap => ({ cap, ring: postRings[cap.sourceIndex] ?? invalid() }))
    .sort((a, b) => a.ring.completedPriceX64 < b.ring.completedPriceX64 ? -1 : a.ring.completedPriceX64 > b.ring.completedPriceX64 ? 1 : a.cap.sourceIndex - b.cap.sourceIndex);
  let weight = 0, median: bigint | undefined;
  for (let index = 0; index < deciding.length; index += 1) {
    const entry = deciding[index]!;
    if (entry.cap.routeCorrelationGroup !== entry.ring.routeCorrelationGroup || entry.cap.sourceSetRevision !== entry.ring.sourceSetRevision ||
        entry.cap.econLossFloorNative !== entry.ring.completedMinEconLossFloorNative ||
        entry.cap.capitalRequiredFloorNative !== entry.ring.completedMinCapitalRequiredFloorNative) invalid();
    weight += entry.cap.weightBps;
    if (median === undefined && weight >= 5_000) {
      if ((entry.ring.windowFlags & 2) === 0) throw new Error("StaleSourceActivity");
      median = entry.ring.completedPriceX64;
      if (weight === 5_000) {
        const next = deciding[index + 1] ?? invalid();
        if ((next.ring.windowFlags & 2) === 0) throw new Error("StaleSourceActivity");
        median += (next.ring.completedPriceX64 - median) / 2n;
      }
    }
  }
  if (weight !== 10_000 || median !== postTwap.twapShortX64 || loss >= 1n << 128n || capital >= 1n << 128n) invalid();
  const minSlot = selectedRings.reduce((slot, ring) => ring.completedEndSlot < slot ? ring.completedEndSlot : slot, selectedRings[0]!.completedEndSlot);
  const authenticated = selectedRings.filter(ring => (ring.windowFlags & 2) !== 0);
  if (authenticated.length === 0) throw new Error("StaleSourceActivity");
  const activitySlot = authenticated.reduce((slot, ring) => ring.newestSlot < slot ? ring.newestSlot : slot, authenticated[0]!.newestSlot);
  const confidence = Math.max(...selectedRings.map(ring => ring.completedMaxConfidenceBps));
  const delta = (median! * BigInt(confidence) + 9_999n) / 10_000n;
  const venueCount = new Set(selectedSources.map(source => source.venueGroup).filter(group => group !== 0xffff)).size;
  const groupCount = new Set(selectedSources.map(source => source.routeCorrelationGroup).filter(group => group !== 0xffff)).size;
  const maxDispersion = normalized.reduce((value, entry) => {
    const current = dispersion(entry.ring.completedPriceX64, median!); return current > value ? current : value;
  }, 0n);
  const riskTier = Math.min(feedConfig.riskTier, sourcingPlan.riskTier,
    selectedRings.length >= 4 && venueCount >= 3 && groupCount >= 3 && confidence <= 100 && maxDispersion <= 100n &&
      feedConfig.nativeExceptionHash.some(Boolean) ? 3 :
    selectedRings.length >= 3 && venueCount >= 2 && groupCount >= 2 && confidence <= 250 && maxDispersion <= 250n ? 2 : 1);
  const safetyFactor = riskTier === 3 ? 6 : riskTier === 2 ? 8 : 10;
  const minDepth = selectedRings.reduce((value, ring) => ring.completedMinDepthTo50BpsNative < value ? ring.completedMinDepthTo50BpsNative : value, selectedRings[0]!.completedMinDepthTo50BpsNative);
  const minLiquidity = selectedRings.reduce((value, ring) => ring.completedMinLiquidityNative < value ? ring.completedMinLiquidityNative : value, selectedRings[0]!.completedMinLiquidityNative);
  const minRevision = selectedRings.reduce((value, ring) => ring.sourceSetRevision < value ? ring.sourceSetRevision : value, selectedRings[0]!.sourceSetRevision);
  const capFlags = effective.reduce((flags, ring) => flags | ring.completedCapModelFlags, 0);
  const freshnessProfile = maxAge <= 1n ? 1 : maxAge <= 2n ? 2 : 3;
  if (clockState.slot - minSlot > BigInt(args.policy.maxSnapshotAgeSlots) ||
      (!snapshotUnchanged && (postSnapshot.snapshotSlot !== clockState.slot || postSnapshot.snapshotUnixTs !== clockState.unixTs ||
        postSnapshot.validUntilSlot !== clockState.slot + BigInt(feedConfig.maxSnapshotAgeSlots) ||
        postSnapshot.spotSlot !== minSlot || postSnapshot.oldestSourceObservedSlot !== activitySlot ||
        postSnapshot.priceMantissa !== deriveMimirOracleSnapshotPriceFromX64({ priceX64: median!, priceExponent: feedConfig.priceExponent }))) ||
      postSnapshot.capModelVersion !== 2 || !bytesEqual(postSnapshot.capModelHash, CAP_MODEL_HASH_V2) ||
      venueCount < sourcingPlan.minVenues || groupCount < sourcingPlan.minCorrelationGroups ||
      maxDispersion > BigInt(sourcingPlan.maxDispersionBps) || maxDispersion > BigInt(feedConfig.maxDispersionBps) ||
      clockState.slot - activitySlot > BigInt(feedConfig.maxSourceActivityAgeSlots) ||
      clockState.slot - activitySlot > BigInt(sourcingPlan.maxSourceActivityAgeSlots) ||
      postTwap.freshnessProfile !== freshnessProfile || postSnapshot.freshnessProfile !== freshnessProfile ||
      postTwap.sanityMinDepthTo50BpsWindow !== minDepth || postTwap.sanityFeeLossFloorWindow !== (minDepth < minLiquidity ? minDepth : minLiquidity) ||
      postTwap.sourceSetRevision !== minRevision || postTwap.capModelFlags !== capFlags || postSnapshot.capModelFlags !== capFlags ||
      postTwap.econLossBandBps !== 50 || postSnapshot.econLossBandBps !== 50 ||
      postTwap.maxDispersionBps !== Number(maxDispersion) || postSnapshot.dispersionBps !== Number(maxDispersion) ||
      postTwap.coverageRatioBps !== 10_000 || postSnapshot.routeabilityStatus !== riskTier ||
      postSnapshot.anchorProvider !== (riskTier === 3 ? 4 : 0) || postSnapshot.anchorStatus !== (riskTier === 3 ? 0 : 1)) invalid();
  if (postSnapshot.status !== SnapshotStatus.Fresh || postSnapshot.quoteStatus !== 0 || postTwap.status !== 0 ||
      postTwap.twapVersion !== args.twapVersion || postTwap.twapMediumX64 !== median || postTwap.twapLongX64 !== median ||
      postTwap.shortEndSlot !== minSlot || postTwap.mediumEndSlot !== minSlot || postTwap.longEndSlot !== minSlot ||
      postTwap.sourceActivitySlotMin !== activitySlot || postTwap.maxConfidenceBps !== confidence ||
      postSnapshot.feedConfigRevision !== feedConfig.feedConfigRevision || postSnapshot.registryEpoch !== feedConfig.registryEpoch ||
      postSnapshot.sourcingPlanId !== sourcingPlan.planId || postSnapshot.sourcingPlanVersion !== sourcingPlan.planVersion ||
      postSnapshot.priceExponent !== feedConfig.priceExponent || postSnapshot.planProfile !== sourcingPlan.profile ||
      postSnapshot.riskTier !== riskTier ||
      postSnapshot.sourceCount !== selectedRings.length || postSnapshot.venueCount !== venueCount ||
      postSnapshot.correlationGroupCount !== groupCount || postSnapshot.coverageRatioBps !== 10_000 ||
      postSnapshot.oldestSourceActivitySlot !== activitySlot || postSnapshot.confidenceBps !== confidence ||
      postSnapshot.twapShortEndSlot !== minSlot || postSnapshot.twapMediumEndSlot !== minSlot || postSnapshot.twapLongEndSlot !== minSlot ||
      postSnapshot.priceLowerX64 !== median! - delta || postSnapshot.priceUpperX64 !== median! + delta ||
      postSnapshot.capTierSafetyFactor !== safetyFactor || postSnapshot.econLossBandBps === 0 ||
      postSnapshot.bandCapitalNotional !== capital * 10_000n / BigInt(postSnapshot.econLossBandBps) / BigInt(safetyFactor) ||
      !bytesEqual(postSnapshot.anchorPolicyHash, feedConfig.anchorPolicyHash) ||
      !bytesEqual(postSnapshot.nativeExceptionHash, feedConfig.nativeExceptionHash)) invalid();
  expected = { ...expected, expectedNewTwapRevision: postTwap.revision, expectedNewSnapshotRevision: postSnapshot.snapshotRevision };
  const liveBeforeBuild = { snapshot, feedConfig, registry, sourcingPlan, twap, sourceConfigs, sourceRings,
    fetchedSlot: simulated.simulation.contextSlot, clockSlot: clockState.slot, clockUnixTs: clockState.unixTs };
  const liveAfterSimulation = { ...liveBeforeBuild, snapshot: postSnapshot, twap: postTwap, sourceRings: postRings };
  const instructions = betaInstructions.map(instruction => new TransactionInstruction({ programId: key(instruction.programAddress),
    data: Buffer.from(instruction.data), keys: instruction.accounts.map(meta => ({ pubkey: key(meta.address), isSigner: meta.isSigner, isWritable: meta.isWritable })) }));
  const publicPlan = cloneAuthorityGraph<MimirTwapLiveRefreshPlan>({ profile, feedId,
    accounts: { feedSnapshotPda: key(pdas.snapshot[0]), feedConfigPda: key(pdas.feed[0]), oracleRegistryPda: key(canonical.registry[0]),
      sourcingPlanPda: key(pdas.sourcingPlan[0]), feedTwapPda: key(pdas.twap[0]), sourceAccounts },
    liveBeforeBuild, liveAfterSimulation, expected, instructions,
    instructionRoles: [...prefixes.map(() => "source-ring-refresh"), "rings-and-snapshot"],
    bridge: bridgeFromExpected({ behavior: "current", expected, snapshot: postSnapshot, clock: clockState, policy: args.policy,
      acceptedPrice: deriveMimirOracleSnapshotPriceFromX64({ priceX64: postSnapshot.priceX64,
        priceExponent: postSnapshot.priceExponent, expectedPriceExponent: sourcingPlan.priceExponent }) }),
    proof: { mode: "rings-and-snapshot", revisionBehavior: "advance", mimirRefreshInstructionOffset: 0,
      mimirReadInstructionOffset: prefixes.length, proofDescriptor: "complete-source-set+rings-and-snapshot",
      validUntilSlot: postSnapshot.validUntilSlot, sourceActivitySlot: postTwap.sourceActivitySlotMin,
      actualPostRevisions: { twapRevision: postTwap.revision, snapshotRevision: postSnapshot.snapshotRevision } } });
  liveRefreshPlanAuthorities.set(publicPlan, cloneAuthorityGraph<AuthenticatedMimirTwapLiveRefreshPlanV1>({
    authorityVersion: MIMIR_LIVE_REFRESH_AUTHORITY_VERSION, profile, feedId,
    builderVersions: { registryVersion: args.registryVersion, sourcingPlanId: sourcingPlan.planId, sourcingPlanVersion: sourcingPlan.planVersion,
      twapVersion: args.twapVersion, sourceRingVersion: sourcingPlan.ringVersion }, accounts: publicPlan.accounts,
    liveBeforeBuild, liveAfterSimulation, expected, instructions, instructionRoles: publicPlan.instructionRoles,
    proof: publicPlan.proof, payer: args.payer!, native: null }));
  return { plan: publicPlan, clock: { address: key(clockAddress), owner: key(clockAccount.owner), executable: false,
    data: Uint8Array.from(clockAccount.data) } };
}

async function loadExistingEnvelopeClock(connection: Connection, commitment: "confirmed" | "finalized"):
Promise<MimirExistingFeedLiveRefreshEnvelope["clock"]> {
  const clockId = freshPublicKey("SYSVAR_CLOCK", PublicKey);
  const account = await connection.getAccountInfo(clockId, commitment);
  if (!account || account.executable || account.data.length !== 40) throw new Error("MimirClockAccountInvalid");
  return Object.freeze({ address: new PublicKey(clockId.toBytes()), owner: new PublicKey(account.owner), executable: false as const,
    data: Uint8Array.from(account.data) });
}

export function buildMimirExistingFeedLiveRefreshEnvelope(
  args: Omit<BuildMimirExistingFeedLiveRefreshEnvelopeArgs, "feeds"> & {
    readonly feeds: readonly Readonly<{ feedId: Uint8Array;
      proofRequirement?: undefined }>[];
  },
): Promise<MimirExistingFeedLiveRefreshEnvelope<MimirTwapLiveRefreshPlan>>;
export function buildMimirExistingFeedLiveRefreshEnvelope(
  args: BuildMimirExistingFeedLiveRefreshEnvelopeArgs,
): Promise<MimirExistingFeedLiveRefreshEnvelope>;
export async function buildMimirExistingFeedLiveRefreshEnvelope(
  args: BuildMimirExistingFeedLiveRefreshEnvelopeArgs,
): Promise<MimirExistingFeedLiveRefreshEnvelope> {
  const commitment = args.commitment ?? "confirmed";
  if (commitment !== "confirmed" && commitment !== "finalized") throw new Error("MimirCommitmentUnsupported");
  args.signal?.throwIfAborted();
  const started = Date.now();
  const stage = { derive: 0, discover: 0, cohort: 0, plans: 0, total: 0 };
  let mark = started;
  const lap = (name: keyof typeof stage) => {
    const now = Date.now(); stage[name] = now - mark; mark = now;
    args.signal?.throwIfAborted();
  };
  const { connection, counts } = instrumentEnvelopeConnection(mimirPlanSession(args.connection, { programId: args.profile.programId, commitment,
    key: `envelope:${Array.isArray(args.feeds) ? args.feeds.map((feed) => Buffer.from(feed.feedId).toString("hex")).join(",") : ""}`,
    ...(args.recentBlockhash ? { recentBlockhash: args.recentBlockhash } : {}),
    ...(args.prefetchedAccounts ? { prefetchedAccounts: args.prefetchedAccounts } : {}) }), args.signal);
  args = { ...args, connection };
  if (!Array.isArray(args.feeds) || args.feeds.length < 1 || args.feeds.length > 3) {
    throw new Error("MimirExistingFeedEnvelopeRequires1To3Feeds");
  }
  for (const feed of args.feeds) {
    if (feed.nativeOpeningMode !== undefined && feed.nativeOpeningMode !== "prepared" && feed.nativeOpeningMode !== "execution") {
      throw new MimirExecutionOpeningUnsupportedError({ stage: "request", reason: "unknown-mode", feedId: Uint8Array.from(feed.feedId) });
    }
    if (feed.nativeOpeningMode === "execution" && feed.proofRequirement !== "mixed-bounded-v1") {
      throw new MimirExecutionOpeningUnsupportedError({ stage: "request", reason: "not-mixed-bounded", feedId: Uint8Array.from(feed.feedId) });
    }
    if (feed.strongOnlyB && feed.proofRequirement !== "damm-onlyb-interval-v1") throw new MimirStrongOnlyBUnsupportedError(feed.feedId);
  }
  const ids = args.feeds.map((feed) => Buffer.from(feed.feedId).toString("hex"));
  if (new Set(ids).size !== ids.length) throw new Error("MimirExistingFeedEnvelopeRequiresUniqueFeeds");
  const derived = await Promise.all(args.feeds.map((feed) =>
    deriveExistingFeedPlanArgs(args.connection, args.profile, args.payer, feed, commitment)));
  lap("derive");
  const planArgs = derived.map((entry) => entry.args);
  const nativeIndexes = derived.flatMap((entry, index) => entry.nativeSource ? [index] : []);
  const discovered = await Promise.all(nativeIndexes.map((index) =>
    discoverExactExistingPool(args.connection, args.profile, derived[index]!.nativeSource!, commitment)));
  lap("discover");
  const pools = discovered.map((entry) => entry.pool);
  const rpc = createConnectionPlanningRpc(args.connection);
  const discoveries = new Map(discovered.map((entry) => [entry.pool.pool, entry]));
  const discovery: MimirBetaPoolDiscovery = {
    listPoolSources: async () => { throw new Error("MimirExistingFeedDiscoveryIsExactOnly"); },
    searchSpotPools: async () => { throw new Error("MimirExistingFeedDiscoveryIsExactOnly"); },
    revalidateSelectedPools: async ({ pools: selected, minContextSlot }) => {
      const results = await Promise.all(selected.map((pool) => {
        const owner = discoveries.get(pool.pool);
        if (!owner || owner.pool !== pool) throw new Error("MimirExistingPoolAuthorityMismatch");
        return owner.discovery.revalidateSelectedPools(canonicalJson({ pools: [owner.pool], minContextSlot } as never));
      }));
      return { slot: results.reduce((slot, result) => result.slot > slot ? result.slot : slot, 0n),
        pools: selected, freshPools: results.map((result) => result.freshPools[0]!) };
    },
  };
  const dependencies = { deployment: {
    cluster: args.profile.cluster === "mainnet" ? "mainnet-beta" : args.profile.cluster,
    mimirProgramId: address(args.profile.programId.toBase58()),
  }, rpc, discovery } as unknown as MimirBetaLiveDependencies;
  const nativeArgs = pools.map((pool, offset): BuildMimirNativeMonoPoolLiveRefreshPlanArgs => {
    const index = nativeIndexes[offset]!;
    const policy = planArgs[index]!.policy;
    return { payer: address(args.payer.toBase58()), pool, feedId: address(new PublicKey(args.feeds[index]!.feedId).toBase58()),
      maxObservationAgeSlots: policy.maxObservationAgeSlots, maxTwapAgeSlots: policy.maxSnapshotAgeSlots,
      ...(args.feeds[index]!.proofRequirement === undefined ? {} : {
        proofRequirement: args.feeds[index]!.proofRequirement as BuildMimirNativeMonoPoolLiveRefreshPlanArgs["proofRequirement"],
      }), ...(args.feeds[index]!.strongOnlyB ? { strongOnlyB: true } : {}) };
  });
  const nativeOffset = new Map(nativeIndexes.map((index, offset) => [index, offset]));
  const cohortPreparations = derived.flatMap<(cohort: MimirBetaMonoSimulationCohort) => Promise<{
      index: number; mono: MimirBetaMonoPoolPreparationInternal | null;
      multi: Awaited<ReturnType<typeof buildExistingMultiSourcePlan>> | null;
    }>>((entry, index) => {
      const offset = nativeOffset.get(index);
      if (offset !== undefined) return [async (cohort: MimirBetaMonoSimulationCohort) => ({ index,
        mono: await dammWarming(prepareMimirBetaMonoPoolRefreshEvidence(dependencies, nativeArgs[offset]!, cohort, commitment)), multi: null })];
      if (entry.multiSources.length) return [async (cohort: MimirBetaMonoSimulationCohort) => ({ index, mono: null,
        multi: await buildExistingMultiSourcePlan({ ...entry.args,
          ...(args.feeds[index]!.nativeOpeningMode === undefined ? {} : { nativeOpeningMode: args.feeds[index]!.nativeOpeningMode }),
          ...(args.feeds[index]!.requireFrontierRecordEligible ? { requireFrontierRecordEligible: true } : {}) }, entry.multiSources, cohort, entry.mixed) })];
      return [];
    });
  const results = cohortPreparations.length === 0 ? [] : await runMimirBetaRefreshEvidenceCohort(
    dependencies, address(args.payer.toBase58()), cohortPreparations, commitment);
  lap("cohort");
  const preparations = nativeIndexes.map(index => results.find(result => result.index === index)!.mono!);
  const multiPreparations = derived.map((_, index) => results.find(result => result.index === index)?.multi ?? null);
  const multiClock = multiPreparations.find(entry => entry !== null)?.clock;
  const clock = preparations.length === 0 ? multiClock ?? await loadExistingEnvelopeClock(args.connection, commitment) : (() => {
    const value = preparations[0]!.evidence.clock;
    if (preparations.some((entry) => !Buffer.from(entry.evidence.clock.data).equals(Buffer.from(value.data)))) {
      throw new Error("MimirExistingFeedSimulationClockMismatch");
    }
    return Object.freeze({ address: new PublicKey(value.address), owner: new PublicKey(value.owner), executable: false as const,
      data: Uint8Array.from(value.data) });
  })();
  const view = new DataView(clock.data.buffer, clock.data.byteOffset, clock.data.byteLength);
  const clockState = { slot: view.getBigUint64(0, true), unixTs: view.getBigInt64(32, true) };
  const byIndex = new Map<number, MimirLiveRefreshPlan>();
  multiPreparations.forEach((entry, index) => {
    if (entry === null) return;
    if (!bytesEqual(entry.clock.data, clock.data)) throw new Error("MimirExistingFeedSimulationClockMismatch");
    byIndex.set(index, entry.plan);
  });
  await Promise.all(nativeIndexes.map(async (index, offset) => {
    byIndex.set(index, await buildMimirNativeMonoPoolLiveRefreshPlanFromPreparation(
      dependencies, nativeArgs[offset]!, preparations[offset]!,
    ));
  }));
  await Promise.all(planArgs.map(async (entry, index) => {
    if (!byIndex.has(index)) byIndex.set(index, await buildMimirLiveRefreshPlan({ ...entry, clock: clockState }));
  }));
  const plans = args.feeds.map((feed, index) => {
    const plan = byIndex.get(index)!;
    if (!Buffer.from(plan.feedId).equals(Buffer.from(feed.feedId)) || plan.liveBeforeBuild.clockSlot !== clockState.slot ||
        plan.liveBeforeBuild.clockUnixTs !== clockState.unixTs) throw new Error("MimirExistingFeedEnvelopeIdentityMismatch");
    return plan;
  });
  lap("plans");
  stage.total = mark - started;
  const proofs = plans.map(plan => plan.proof as { validUntilSlot: bigint; validBeforeUnixTs?: bigint | null });
  const before = proofs.flatMap(proof => proof.validBeforeUnixTs == null ? [] : [proof.validBeforeUnixTs]);
  const diagnostics = Object.freeze({ ...counts, stageMs: Object.freeze(stage), refreshDeadline: Object.freeze({
    validUntilSlot: proofs.reduce((min, proof) => proof.validUntilSlot < min ? proof.validUntilSlot : min, proofs[0]!.validUntilSlot),
    validBeforeUnixTs: before.length ? before.reduce((min, value) => value < min ? value : min) : null }) });
  args.onDiagnostics?.(diagnostics);
  return Object.freeze({ plans: Object.freeze(plans), clock });
}
