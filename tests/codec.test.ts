import assert from "node:assert/strict";
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign as signMessage,
  } from "node:crypto";
import { decodeMimirBrowserCompositeSnapshotHeader } from "../src/internal/nativeMonoRefreshCore.js";
import { createMimirBetaReconciliationSemanticHash } from "../src/beta/reconciliation.js";
import { bytesAddress } from "../src/beta/bytes.js";
import { sourceAdapterSupportsVersion as betaSourceAdapterSupportsVersion } from "../src/beta/types.js";
import { ObservationKind, sourceAdapterSupportsVersion as sharedSourceAdapterSupportsVersion } from "../src/constants.js";
import { findSourceTemporalPda } from "../src/pda.js";
import { readRaydiumClmmPoolObservationKey } from "../src/codec.js";
import { decodeCpmmQuietTemporalModuleV2, decodeSourceObservationRingDammOnlyBTailV1, decodeSourceObservationRingV1Header, decodeSourceTemporalModuleV1, SOURCE_RING_DAMM_ONLYB_V1 } from "../src/codec.js";
import { decodeMimirBetaLiveRing } from "../src/beta/liveAbi.js";
import { decodeMimirBetaLiveRingDammOnlyBTailV1, decodeMimirBetaLiveSourceTemporalModuleV1 } from "../src/beta/index.js";

{
  const pool = Buffer.alloc(1544), oracle = new Uint8Array(32).fill(7);
  pool.set([247, 237, 227, 245, 215, 195, 222, 70]); pool.set(oracle, 201);
  assert.deepEqual(readRaydiumClmmPoolObservationKey(pool), oracle);
  assert.throws(() => readRaydiumClmmPoolObservationKey(pool.subarray(1)), /InvalidRaydiumClmmPoolState/);
  pool[0] ^= 1;
  assert.throws(() => readRaydiumClmmPoolObservationKey(pool), /InvalidRaydiumClmmPoolState/);
  pool[0] ^= 1; pool.fill(0, 201, 233);
  assert.throws(() => readRaydiumClmmPoolObservationKey(pool), /InvalidRaydiumClmmPoolState/);
}

process.env.MIMIR_ALLOW_UNVERIFIED_TEST_FIXTURES = "1";

import {
  AnchorProvider,
  AnchorStatus,
  MIMIR_MAINNET_PROGRAM_ADDRESS,
  MIMIR_MAINNET_PROGRAM_ID,
  MIMIR_PROGRAM_ID,
  MIMIR_MAINNET_COLA_MINT,
  MIMIR_MAINNET_USDC_MINT,
  MIMIR_MAINNET_USDT_MINT,
  MIMIR_SOL_MINT,
  isRetryableMimirRevisionDrift,
  deriveMimirLiveExpectedRevisions,
  isRetryableMimirLiveRefreshError,
  parseMimirProgramError,
  resolveMimirProgramProfile,
  withMimirLiveRefreshRetry,
  ALL_ATOMIC_NON_CPMM_SOURCE_SETS,
  adapterMaskForSourceFamilies,
  atomicNonCpmmCanonicalSourceSetKey,
  atomicNonCpmmSourceSetKey,
  buildAtomicNonCpmmSourceSetInstruction,
  buildTierAEvidenceBundleReport,
  buildMintFeedReservationHeader,
  buildMintOracleCreationPlan,
  buildMintOracleCreationPlanFromUsdQuoteSelection,
  buildMintOracleRefreshAndReadTransaction,
  buildMintOracleSourceConfigArgs,
  buildMimirV0AltTransaction,
  buildPythProviderAccountEvidence,
  buildPythPriceUpdateV2ProviderAccountEvidence,
  buildBucketKeeperDaemonRun,
  buildBucketKeeperExecutionPlan,
  bucketStartForSlot,
  classifyMimirMintAuthorityPolicy,
  computeMeteoraDlmmNativeTwapPriceX64,
  METEORA_DLMM_NATIVE_TWAP_MIN_WINDOW_SECS,
  METEORA_DLMM_NATIVE_TWAP_MAX_LAST_UPDATE_AGE_SECS,
  computeRaydiumCpmmNativeTwapPriceX64ForFeed,
  extractMeteoraDlmmNativeTwapSample,
  readMeteoraDlmmPoolObservationKey,
  extractRaydiumCpmmNativeTwapObservationSample,
  projectRaydiumCpmmObservationAfterCrank,
  RaydiumCpmmNativeTwapWindowWarmingError,
  evaluateFeedBucketDerivedPolicy,
  evaluateFeedBucketTierAEvidence,
  computeTierAAnchorPolicyHash,
  computeTierAProviderAccountDataHash,
  evaluateTierAAnchorPolicy,
  evaluateTierAProviderAccountEvidence,
  fetchPythProviderAccountEvidence,
  fetchPythPriceUpdateV2ProviderAccountEvidence,
  stringifyAnchorPolicyReport,
  stringifyProviderAccountEvidenceReport,
  parsePythPriceAccountData,
  profileMimirV0AltTransaction,
  parsePythPriceUpdateV2AccountData,
  PYTH_PRICE_UPDATE_V2_ACCOUNT_DISCRIMINATOR,
  PYTH_PRICE_UPDATE_V2_ACCOUNT_LEN,
  PYTH_PRICE_UPDATE_V2_FULL_VERIFICATION_LEVEL,
  buildTierAOracleParityProofMessage,
  computeTierAOracleParityProofHash,
  computeTierAOracleParityReportHash,
  evaluateTierAOracleParityReport,
  stringifyOracleParityReport,
  verifyTierAOracleParityProof,
  buildRouteableDepthEvidenceFromRanges,
  buildRouteableDepthEvidenceFromDecodedLevels,
  computeRouteableDepthAccountDataHash,
  computeRouteableDepthAccountBundleHash,
  computeRouteableDepthAccountBundleSetHash,
  fetchRouteableDepthAccountBundle,
  evaluateNewGovernanceActionHeader,
  evaluateGovernanceActionApproval,
  profileAtomicNonCpmmSourceSet,
  computeRouteableDepthAdapterFixtureHash,
  computeRouteableDepthAdapterFixtureSetHash,
  computeRouteableDepthTraversalHash,
  computeRouteableDepthTraversalSetHash,
  computeRouteableDepthRangeEvidenceHash,
  computeManipulationCostVectorHash,
  evaluateRouteableDepthEvidence,
  evaluateManipulationCostVector,
  collectV0AltLookupAddresses,
  stringifyRouteableDepthRangeEvidenceReport,
  stringifyManipulationCostVectorReport,
  computeTierAEvidenceBundleHash,
  evaluateBucketKeeperHealth,
  CONFIG_OFFSETS,
  computeCpmmSourceAccountsHash,
  computePumpSwapSourceAccountsHash,
  computeFiveCpmmSourcesAccountsHash,
  computeFourCpmmSourcesAccountsHash,
  computeMeteoraDammV2SourceAccountsHash,
  computeMeteoraDlmmRouteableSourceAccountsHash,
  computeMeteoraDlmmSourceAccountsHash,
  computeMintOraclePoolScore,
  discoverMintOraclePoolsForMint,
  discoverMintOracleUsdQuotePoolsForMint,
  defaultProgramIdForSourceFamily,
  verifyMintOraclePoolsWithRpc,
  computeMintOracleAccountsHash,
  computeMintOraclePlanHash,
  computeMintOracleSourceSetHash,
  evaluateMintOracleProgramRiskTier,
  evaluateMintOracleLongTailPools,
  computeMeteoraRaydiumClmmSourcesAccountsHash,
  computeOpenBookRouteableSourceAccountsHash,
  computeOrcaMeteoraDlmmSourcesAccountsHash,
  computeOrcaMeteoraRaydiumClmmSourcesAccountsHash,
  computeOrcaRaydiumClmmSourcesAccountsHash,
  computeOrcaWhirlpoolRouteableSourceAccountsHash,
  computeOrcaWhirlpoolSourceAccountsHash,
  computeRaydiumClmmOpenBookSourcesAccountsHash,
  computeRaydiumClmmRouteableSourceAccountsHash,
  computeRaydiumClmmSourceAccountsHash,
  computeRetainedRingSourcesAccountsHash,
  computeThreeCpmmSourcesAccountsHash,
  computeTwoCpmmSourcesAccountsHash,
  createMintOracleClient,
  createMintOracleClientFromUsdQuoteSelection,
  createClaimRefreshFeesV1Instruction,
  buildCompositeSumOfPricesComponents,
  buildCompositeSumOfPricesConfig,
  createCompositeFeedConfigV1Instruction,
  encodeCompositeFeedConfigHeader,
  encodeRefreshCompositeSnapshotV1Data,
  encodeRefreshFiveCpmmComponentSourceRingsAndCompositeSnapshotV1Data,
  createFeedConfigWithAdminV1Instruction,
  createRefreshFiveCpmmComponentSourceRingsAndCompositeSnapshotV1Instruction,
  createRefreshCompositeSnapshotV1Instruction,
  createRefreshCpmmComponentSourceRingsInstruction,
  createUpsertAdminConfigV1Instruction,
  createFeedCreationCollateralAccountMetas,
  createReserveFeedIdInstruction,
  createRefreshFeedBucketFromSourceBucketsInstruction,
  createRefreshFeedTwapFromBucketsInstruction,
  createVerifyFeedBucketTierAInstruction,
  createVerifyFeedBucketTierAWithOracleAdmissionInstruction,
  createUpsertOracleAdmissionInstruction,
  createRefreshCpmmSourceAndFeedTwapInstruction,
  createRefreshCpmmNativeTwapSourceAndFeedTwapInstruction,
  createRefreshFiveCpmmSourcesAndFeedTwapInstruction,
  createRefreshFourCpmmSourcesAndFeedTwapInstruction,
  createRefreshMeteoraDlmmSourceAndFeedTwapInstruction,
  createRefreshMeteoraRaydiumClmmSourcesAndFeedTwapInstruction,
  createRefreshOrcaMeteoraDlmmSourcesAndFeedTwapInstruction,
  createRefreshOrcaMeteoraRaydiumClmmSourcesAndFeedTwapInstruction,
  createRefreshOrcaRaydiumClmmSourcesAndFeedTwapInstruction,
  createRefreshOrcaWhirlpoolSourceAndFeedTwapInstruction,
  createRefreshRaydiumClmmSourceAndFeedTwapInstruction,
  createRefreshFeedTwapFromRingsAndSnapshotInstruction,
  createRefreshSourceBucketFromRingInstruction,
  createRefreshSourceRingFromMeteoraDlmmRouteableInstruction,
  createRefreshSourceRingFromMeteoraDlmmInstruction,
  createRefreshSourceRingFromMeteoraDammV2Instruction,
  createRefreshSourceRingFromOrcaWhirlpoolInstruction,
  createRefreshSourceRingFromOrcaWhirlpoolRouteableInstruction,
  createRefreshSourceRingFromRaydiumClmmInstruction,
  createRefreshSourceRingFromRaydiumClmmRouteableInstruction,
  createRefreshSourceRingFromCpmmInstruction,
  createRefreshThreeCpmmSourcesAndFeedTwapInstruction,
  createRefreshTwoCpmmSourcesAndFeedTwapInstruction,
  createRefreshFeedTwapFromBucketWindowInstruction,
  createMimirAuditedDirectReadConsumerInstructions,
  createMimirCompositeRefreshReadConsumerInstructions,
  createMimirRefreshReadConsumerInstructions,
  createSyntheticAddressLookupTable,
  createGovernanceActionInstruction,
  createSourcingPlanCompactInstruction,
  upsertGovernancePolicyInstruction,
  createUpsertSourceConfigCompactInstruction,
  compactSourcingPlanArgsFromHeader,
  compactSourceConfigArgsFromHeader,
  cpmmZeroFeeImmediateUnwindBounds,
  meteoraDlmmPriceFromCumulativeBinX64,
  meteoraDlmmPriceFromIdX64,
  normalizedCpmmPriceX64,
  normalizedDirectQ64PriceX64,
  normalizedInverseQ64PriceX64,
  reclaimFeedReservationInstruction,
  upsertRegistryInstruction,
  approveGovernanceActionInstruction,
  computeGovernancePolicyActionHash,
  computeRegistryGovernanceActionHash,
  computeCompositeComponentSnapshotHash,
  computeCompositeComponentSetHash,
  deriveCompositeFeedId,
  deriveMintPairFeedId,
  deriveMintPairFeedIdHex,
  calculateFeedFeeVaultClaims,
  decodeAdminConfigHeader,
  decodeCompositeFeedConfigHeader,
  decodeCompositeSnapshotHeader,
  decodeFeedCollateralLockHeader,
  decodeFeedConfigHeader,
  decodeFeedFeeVaultHeader,
  decodeFeedObservationBucketHeader,
  decodeFeedReservationHeader,
  decodeFeedTwapStateHeader,
  decodeGovernanceActionHeader,
  decodeGovernancePolicyHeader,
  decodeOracleAdmissionHeader,
  decodeOracleRegistryHeader,
  decodeSourceConfigHeader,
  decodeSourceObservationBucketHeader,
  decodeSourceObservationRingHeader,
  decodeSourcingPlanHeader,
  decodeFeedSnapshotHeader,
  ADMIN_CONFIG_HEADER_LEN,
  ADMIN_CONFIG_MAGIC,
  ADMIN_CONFIG_OFFSETS,
  CAP_MODEL_SOURCE_ENTRY_LEN,
  EXECUTABLE_SOURCE_ADAPTER_MASK_V0,
  FEED_COLLATERAL_LOCK_HEADER_LEN,
  FEED_COLLATERAL_LOCK_MAGIC,
  FEED_COLLATERAL_LOCK_OFFSETS,
  FEED_FEE_VAULT_HEADER_LEN,
  FEED_FEE_VAULT_MAGIC,
  FEED_FEE_VAULT_OFFSETS,
  FEED_SNAPSHOT_MIN_HEADER_LEN,
  FEED_TWAP_HEADER_LEN,
  COMPOSITE_COMPONENT_CONFIG_LEN,
  COMPOSITE_COMPONENT_OFFSETS,
  COMPOSITE_CONFIG_OFFSETS,
  COMPOSITE_FEED_CONFIG_HEADER_LEN,
  COMPOSITE_FEED_CONFIG_MAGIC,
  COMPOSITE_SNAPSHOT_COMPONENT_LEN,
  COMPOSITE_SNAPSHOT_COMPONENT_OFFSETS,
  COMPOSITE_SNAPSHOT_HEADER_LEN,
  COMPOSITE_SNAPSHOT_MAGIC,
  COMPOSITE_SNAPSHOT_OFFSETS,
  CREATE_COMPOSITE_FEED_CONFIG_V1_LEN,
  CREATE_COMPOSITE_FEED_CONFIG_V1_TAG,
  FEED_RESERVATION_HEADER_LEN,
  feedBucketPdasForWindow,
  feedBucketWindowStartSlots,
  FeedLifecycleState,
  FreshnessProfile,
  GOVERNANCE_ACTION_OFFSETS,
  GovernanceActionTargetKind,
  GovernanceActionStatus,
  GOVERNANCE_POLICY_OFFSETS,
  isMimirAdmittedFeedCreationCollateralMint,
  isMimirOperatorControlledAuthorityMint,
  ORACLE_ADMISSION_OFFSETS,
  OracleAdmissionStatus,
  OFFSETS,
  METEORA_DLMM_PROGRAM_ID,
  METEORA_DAMM_V2_PROGRAM_ID,
  OPENBOOK_V2_PROGRAM_ID,
  ORCA_WHIRLPOOL_PROGRAM_ID,
  ORCA_WHIRLPOOLS_CONFIG_MAINNET,
  PLAN_OFFSETS,
  PlanStatus,
  QuoteStatus,
  RAYDIUM_CLMM_MAINNET_PROGRAM_ID,
  RAYDIUM_CPMM_MAINNET_PROGRAM_ID,
  RAYDIUM_CPMM_POOL_OBSERVATION_KEY_OFFSET,
  RAYDIUM_CPMM_POOL_OFFSET_AMM_CONFIG,
  RAYDIUM_CPMM_OBSERVATION_STATE_DISCRIMINATOR,
  RAYDIUM_CPMM_OBSERVATION_STATE_INDEX_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_STATE_INITIALIZED_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_STATE_LAST_UPDATE_TIMESTAMP_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_STATE_LEN,
  RAYDIUM_CPMM_OBSERVATION_STATE_OBSERVATION_LEN,
  RAYDIUM_CPMM_OBSERVATION_STATE_OBSERVATIONS_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_STATE_POOL_ID_OFFSET,
  RAYDIUM_CPMM_POOL_OFFSET_MINT_0_DECIMALS,
  RAYDIUM_CPMM_POOL_OFFSET_MINT_1_DECIMALS,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_MINT,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_PROGRAM,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_VAULT,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_MINT,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_PROGRAM,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_VAULT,
  RAYDIUM_CPMM_POOL_STATE_DISCRIMINATOR,
  PROMOTE_FEED_CONFIG_COMPACT_LEN,
  ROUTEABLE_DEPTH_ADAPTER_FIXTURE_HASH_DOMAIN,
  ROUTEABLE_DEPTH_ADAPTER_FIXTURE_SET_HASH_DOMAIN,
  ROUTEABLE_DEPTH_ACCOUNT_BUNDLE_HASH_DOMAIN,
  ROUTEABLE_DEPTH_ACCOUNT_BUNDLE_SET_HASH_DOMAIN,
  ROUTEABLE_DEPTH_ACCOUNT_DATA_HASH_DOMAIN,
  ROUTEABLE_DEPTH_RANGE_EVIDENCE_HASH_DOMAIN,
  ROUTEABLE_DEPTH_TRAVERSAL_HASH_DOMAIN,
  ROUTEABLE_DEPTH_TRAVERSAL_SET_HASH_DOMAIN,
  MANIPULATION_COST_VECTOR_HASH_DOMAIN,
  MINT_ORACLE_MARKET_FLAGS,
  REFRESH_FEED_BUCKET_FROM_SOURCE_BUCKETS_LEN,
  REFRESH_FEED_BUCKET_FROM_SOURCE_BUCKETS_TAG,
  REFRESH_FEED_TWAP_FROM_BUCKETS_LEN,
  REFRESH_FEED_TWAP_FROM_BUCKETS_TAG,
  REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_LEN,
  REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_TAG,
  REFRESH_FEED_TWAP_FROM_RINGS_TAG,
  CLAIM_REFRESH_FEES_V1_LEN,
  CLAIM_REFRESH_FEES_V1_TAG,
  REFRESH_COMPOSITE_SNAPSHOT_V1_LEN,
  REFRESH_COMPOSITE_SNAPSHOT_V1_TAG,
  REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_AND_COMPOSITE_SNAPSHOT_V1_LEN,
  REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_AND_COMPOSITE_SNAPSHOT_V1_TAG,
  REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_LEN,
  REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_TAG,
  REFRESH_THREE_CPMM_COMPONENT_SOURCE_RINGS_TAG,
  VERIFY_FEED_BUCKET_TIER_A_LEN,
  VERIFY_FEED_BUCKET_TIER_A_TAG,
  VERIFY_FEED_BUCKET_TIER_A_WITH_ORACLE_ADMISSION_LEN,
  VERIFY_FEED_BUCKET_TIER_A_WITH_ORACLE_ADMISSION_TAG,
  UPSERT_ADMIN_CONFIG_V1_LEN,
  UPSERT_ADMIN_CONFIG_V1_TAG,
  UPSERT_ORACLE_ADMISSION_LEN,
  UPSERT_ORACLE_ADMISSION_TAG,
  REFRESH_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_TAG,
  REFRESH_ORCA_METEORA_DLMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_ORCA_METEORA_DLMM_SOURCES_AND_FEED_TWAP_TAG,
  REFRESH_ORCA_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_ORCA_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_TAG,
  REFRESH_ORCA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_ORCA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_TAG,
  REFRESH_EXISTING_SNAPSHOT_FROM_TWAP_TAG,
  REFRESH_SOURCE_BUCKET_FROM_RING_LEN,
  REFRESH_SOURCE_BUCKET_FROM_RING_TAG,
  RECLAIM_FEED_RESERVATION_LEN,
  FEED_BUCKET_OFFSETS,
  SOURCE_BUCKET_OFFSETS,
  REFRESH_SOURCE_RING_FROM_METEORA_DLMM_LEN,
  REFRESH_SOURCE_RING_FROM_ORCA_WHIRLPOOL_LEN,
  REFRESH_SOURCE_RING_FROM_ORCA_WHIRLPOOL_TAG,
  REFRESH_SOURCE_RING_FROM_RAYDIUM_CLMM_LEN,
  REFRESH_TWAP_POLICY_LEN,
  RING_OFFSETS,
  REGISTRY_ADAPTER_VERSION_MASK_BYTES,
  REGISTRY_OFFSETS,
  RegistryStatus,
  RESERVATION_OFFSETS,
  RouteabilityStatus,
  RiskTier,
  SnapshotSource,
  SnapshotStatus,
  SOURCE_OFFSETS,
  SOURCE_CAP_ENTRY_OFFSETS,
  SourceAdapterType,
  isKnownSourceAdapterType,
  isSupportedSourceAdapterTypeV0,
  SourceDirection,
  SourceStatus,
  PUMPSWAP_FEE_PROGRAM_ID,
  PUMPSWAP_PROGRAM_ID,
  SPL_TOKEN_2022_PROGRAM_ID,
  SPL_TOKEN_PROGRAM_ID,
  PYTH_PRICE_ACCOUNT_MAGIC,
  PYTH_PRICE_ACCOUNT_MIN_SIZE,
  PYTH_PRICE_ACCOUNT_TYPE,
  PYTH_PRICE_ACCOUNT_VERSION,
  PYTH_PRICE_COMPONENT_SIZE,
  PYTH_PRICE_STATUS_TRADING,
  PYTH_PRICE_TYPE_PRICE,
  TIER_A_EVIDENCE_BUNDLE_HASH_DOMAIN,
  TIER_A_ONCHAIN_ADMISSION_MODEL,
  TIER_A_PROVIDER_ACCOUNT_DATA_HASH_DOMAIN,
  TIER_A_ORACLE_PARITY_PROOF_HASH_DOMAIN,
  TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN,
  TWAP_OFFSETS,
  TwapStatus,
  UNKNOWN_CORRELATED_DOMAIN,
  findAdminConfigPda,
  findCompositeFeedConfigPda,
  findCompositeSnapshotPda,
  findFeedCollateralLockPda,
  findFeedConfigPda,
  findFeedBucketPda,
  findFeedFeeVaultPda,
  findFeedReservationPda,
  findFeedTwapPda,
  findNativeTwapProofPda,
  findGovernanceActionPda,
  findGovernancePolicyPda,
  findOracleAdmissionPda,
  findOracleRegistryPda,
  findSourceConfigPda,
  findSourceBucketPda,
  findSourceRingPda,
  findRaydiumCpmmObservationStatePda,
  findMeteoraDlmmObservationStatePda,
  findSourcingPlanPda,
  findFeedSnapshotPda,
  CREATE_FEED_CONFIG_COMPACT_LEN,
  CREATE_FEED_CONFIG_WITH_ADMIN_V1_LEN,
  CREATE_SOURCING_PLAN_COMPACT_LEN,
  UPSERT_SOURCE_CONFIG_COMPACT_LEN,
  VERIFY_SNAPSHOT_TAG,
  VerifyFlags,
  Q64,
  planBucketKeeperCadence,
  planBucketKeeperWindow,
  squareQ64ToX64,
  sourceBucketPdasForStart,
  selectMintOraclePools,
  MINT_ORACLE_DEFAULT_DISCOVERY_SOURCE_FAMILIES,
  sourceFamilyToAdapterType,
  sourcePriorityForFamily,
  summarizeFeedTwapFromBuckets,
  normalizedRegistryAdapterVersionMask,
  PRODUCTION_PRIORITY_ATOMIC_NON_CPMM_SOURCE_SETS,
  registrySupportsAdapterVersion,
  resolveAtomicNonCpmmSourceSetExecution,
  SUPPORT_ONLY_ATOMIC_NON_CPMM_SOURCE_SETS,
  SUPPORTED_ATOMIC_NON_CPMM_SOURCE_SETS,
  verifyRegistryAdapterVersionPolicy,
  verifyFeedConfigForSnapshot,
  verifyFeedObservationBucketAccount,
  verifyFeedObservationBucketHeader,
  verifyFeedReservationAccount,
  verifyCompositeSnapshotAccount,
  verifyFeedSnapshotAccount,
  verifyFeedTwapStateAccount,
  verifyFeedTwapStateHeader,
  verifyRegistryForSnapshot,
  verifySourceConfigAccount,
  verifySourceConfigHeader,
  verifySourceObservationBucketAccount,
  verifySourceObservationBucketHeader,
  verifySourceObservationRingAccount,
  verifySourceObservationRingHeader,
  verifySourcingPlanForSnapshot,
  verifySnapshotHeader,
  isMimirAdmittedQuoteMint,
  isMimirClassicFeedQuoteMint,
  isMimirStablecoinAuthorityBypassMint,
  type AtomicNonCpmmSourceFamily
} from "../src/index.js";

const OLD_DEVNET_PROGRAM_ID = new PublicKey(
  "GqGbSz8rncAyJRpDgJ1RN7vBvkaAi3dXRF4xNQfFuMVe",
);
const OLD_LEGACY_PROGRAM_ID = new PublicKey(
  "6PCcv1q4pSzqyvyMkyNyBNaXdND8ESdjcPqdQuRsb4xM",
);
const OLD_CUSDC_MINT = new PublicKey(
  "DRStb6fqmiX4zssMU1mEJEXRpoKcDDtsXuENAKeJ1wTQ",
);
const OLD_DEVNET_USDC_MINT = new PublicKey(
  "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
);
const OLD_DEVNET_COLA_MINT = new PublicKey(
  "ADb8dPPZK2LU3BVyuEfwGbQ1FujEAtRDxdhaTreLV9ij",
);
import {
  createRefreshFeedTwapFromRingsInstruction,
  createVerifySnapshotInstruction,
  encodeUpsertSourceConfigCompactData,
} from "../src/instructions.js";
import {
  buildTestCreatedFeedConfigHeader,
  buildTestCpmmSourceConfigHeader,
  buildTestFeedConfigHeader,
  buildTestFeedObservationBucketHeader,
  buildTestMeteoraDlmmSourceConfigHeader,
  buildTestOpenBookSourceConfigHeader,
  buildTestOrcaWhirlpoolSourceConfigHeader,
  buildTestRaydiumClmmSourceConfigHeader,
  buildTestFeedReservationHeader,
  buildTestFeedTwapStateHeader,
  buildTestCompactSourceRingArgs,
  buildTestGovernanceActionHeader,
  buildTestGovernancePolicyHeader,
  buildTestOracleAdmissionHeader,
  buildTestOracleRegistryHeader,
  buildTestSourceConfigHeader,
  buildTestSourceObservationBucketHeader,
  buildTestSourceObservationRingHeader,
  buildTestSourcingPlanHeader,
  buildTestSnapshotHeader,
  defaultTestRefreshTwapPolicy,
  defaultTestSnapshotPolicy,
  TEST_CLOCK_SLOT,
  TEST_ANCHOR_POLICY_HASH,
  TEST_NATIVE_EXCEPTION_HASH,
  TEST_PLAN_HASH,
  TEST_RING_VERSION,
  TEST_SNAPSHOT_SLOT,
  TEST_TWAP_VERSION,
  TEST_FEED_ID,
  TEST_GOVERNANCE_AUTHORITY,
  TEST_GOVERNANCE_SIGNER_1,
  TEST_GOVERNANCE_SIGNER_2,
  TEST_TWAP_PRICE_X64
} from "../src/fixtures.js";
import {
  createLocalnetFixtureUpsertFeedConfigInstruction,
  createLocalnetFixtureUpsertFeedTwapInstruction,
  createLocalnetFixtureUpsertRegistryInstruction,
  createLocalnetFixtureUpsertSnapshotInstruction,
  createLocalnetFixtureUpsertSourceConfigInstruction,
  createLocalnetFixtureUpsertSourceRingCompactInstruction,
  createLocalnetFixtureUpsertSourceRingInstruction,
  createLocalnetFixtureUpsertSourcingPlanInstruction,
} from "../scripts/localnetFixtureInstructions.js";
import {
  type AccountInfo,
  Keypair,
  PublicKey,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  SystemProgram,
  TransactionMessage,
  TransactionInstruction,
} from "@solana/web3.js";

process.env.MIMIR_ALLOW_UNVERIFIED_TEST_FIXTURES = "1";

const TEST_U64_MASK = (1n << 64n) - 1n;
function testPublicKey(seed: number): PublicKey {
  return new PublicKey(Buffer.alloc(32, seed));
}

function buildTestFeedCollateralLockHeader(
  overrides?: (data: Buffer) => void,
): Buffer {
  const data = Buffer.alloc(FEED_COLLATERAL_LOCK_HEADER_LEN);
  FEED_COLLATERAL_LOCK_MAGIC.copy(data, FEED_COLLATERAL_LOCK_OFFSETS.magic);
  data.writeUInt16LE(0, FEED_COLLATERAL_LOCK_OFFSETS.version);
  data.writeUInt16LE(
    FEED_COLLATERAL_LOCK_HEADER_LEN,
    FEED_COLLATERAL_LOCK_OFFSETS.headerLen,
  );
  Buffer.from(TEST_FEED_ID).copy(data, FEED_COLLATERAL_LOCK_OFFSETS.feedId);
  testPublicKey(201).toBuffer().copy(
    data,
    FEED_COLLATERAL_LOCK_OFFSETS.creator,
  );
  testPublicKey(202).toBuffer().copy(
    data,
    FEED_COLLATERAL_LOCK_OFFSETS.collateralMint,
  );
  data.writeBigUInt64LE(50_000n, FEED_COLLATERAL_LOCK_OFFSETS.lockedAmountRaw);
  data.writeBigUInt64LE(123_456n, FEED_COLLATERAL_LOCK_OFFSETS.createdSlot);
  data.writeBigInt64LE(1_765_000_000n, FEED_COLLATERAL_LOCK_OFFSETS.createdUnixTs);
  data.writeBigUInt64LE(
    7n,
    FEED_COLLATERAL_LOCK_OFFSETS.adminConfigRevisionAtCreation,
  );
  data[FEED_COLLATERAL_LOCK_OFFSETS.status] = 1;
  data[FEED_COLLATERAL_LOCK_OFFSETS.bump] = 254;
  overrides?.(data);
  return data;
}

function buildTestFeedFeeVaultHeader(overrides?: (data: Buffer) => void): Buffer {
  const data = Buffer.alloc(FEED_FEE_VAULT_HEADER_LEN);
  FEED_FEE_VAULT_MAGIC.copy(data, FEED_FEE_VAULT_OFFSETS.magic);
  data.writeUInt16LE(1, FEED_FEE_VAULT_OFFSETS.version);
  data.writeUInt16LE(FEED_FEE_VAULT_HEADER_LEN, FEED_FEE_VAULT_OFFSETS.headerLen);
  Buffer.from(TEST_FEED_ID).copy(data, FEED_FEE_VAULT_OFFSETS.feedId);
  testPublicKey(203).toBuffer().copy(data, FEED_FEE_VAULT_OFFSETS.compositeConfig);
  testPublicKey(204).toBuffer().copy(data, FEED_FEE_VAULT_OFFSETS.identityAsset);
  data.writeBigUInt64LE(80_000n, FEED_FEE_VAULT_OFFSETS.ownerGeneratedLamports);
  data.writeBigUInt64LE(100_001n, FEED_FEE_VAULT_OFFSETS.totalRefreshFeesLamports);
  data.writeBigUInt64LE(5_000n, FEED_FEE_VAULT_OFFSETS.ownerClaimedLamports);
  data.writeBigUInt64LE(20_001n, FEED_FEE_VAULT_OFFSETS.treasuryPaidLamports);
  data.writeBigUInt64LE(
    8n,
    FEED_FEE_VAULT_OFFSETS.lastAccrualConfigRevision,
  );
  data[FEED_FEE_VAULT_OFFSETS.status] = 1;
  data[FEED_FEE_VAULT_OFFSETS.bump] = 253;
  overrides?.(data);
  return data;
}

function buildTestAdminConfigHeader(overrides?: (data: Buffer) => void): Buffer {
  const data = Buffer.alloc(ADMIN_CONFIG_HEADER_LEN);
  ADMIN_CONFIG_MAGIC.copy(data, ADMIN_CONFIG_OFFSETS.magic);
  data.writeUInt16LE(1, ADMIN_CONFIG_OFFSETS.version);
  data.writeUInt16LE(ADMIN_CONFIG_HEADER_LEN, ADMIN_CONFIG_OFFSETS.headerLen);
  data[ADMIN_CONFIG_OFFSETS.status] = 1;
  data[ADMIN_CONFIG_OFFSETS.bump] = 252;
  testPublicKey(211).toBuffer().copy(data, ADMIN_CONFIG_OFFSETS.adminAuthority);
  testPublicKey(212).toBuffer().copy(data, ADMIN_CONFIG_OFFSETS.collateralMint);
  data.writeBigUInt64LE(50_000n, ADMIN_CONFIG_OFFSETS.collateralAmountRaw);
  data[ADMIN_CONFIG_OFFSETS.collateralRequired] = 1;
  data.writeUInt16LE(8_000, ADMIN_CONFIG_OFFSETS.compositeOwnerShareBps);
  data.writeBigUInt64LE(1_000n, ADMIN_CONFIG_OFFSETS.compositeRefreshFeeLamports);
  testPublicKey(213).toBuffer().copy(data, ADMIN_CONFIG_OFFSETS.feeTreasury);
  data.writeBigUInt64LE(9n, ADMIN_CONFIG_OFFSETS.configRevision);
  testPublicKey(214).toBuffer().copy(data, ADMIN_CONFIG_OFFSETS.rentRecoveryDestination);
  overrides?.(data);
  return data;
}

const mintOracleBaseMint = testPublicKey(31);
const mintOracleQuoteMint = MIMIR_MAINNET_USDC_MINT;
const mintOracleAuthority = testPublicKey(33);
const [mintOracleRegistry] = findOracleRegistryPda(0, MIMIR_PROGRAM_ID);
const mintOracleClient = createMintOracleClient({
  defaultQuoteMintAddress: mintOracleQuoteMint,
  cluster: "localnet",
  sourceIndices: [0, 1, 2],
});
const mintOracleFeedId = mintOracleClient.deriveFeedId({
  mintAddress: mintOracleBaseMint,
});
const localnetMintOracleFeedId = deriveMintPairFeedId({
  mintAddress: mintOracleBaseMint,
  quoteMintAddress: mintOracleQuoteMint,
  cluster: "localnet",
});
assert.equal(mintOracleFeedId.length, 32);
assert.equal(
  mintOracleClient
    .deriveFeedId({
      mintAddress: mintOracleBaseMint,
      namespace: "runtime-injected",
    })
    .equals(mintOracleFeedId),
  false,
);
assert.equal(
  mintOracleFeedId.toString("hex"),
  deriveMintPairFeedIdHex({
    mintAddress: mintOracleBaseMint,
    quoteMintAddress: mintOracleQuoteMint,
    cluster: "localnet",
  }),
);
assert.deepEqual(
  deriveMintPairFeedId({
    mintAddress: mintOracleBaseMint.toBase58(),
    quoteMintAddress: mintOracleQuoteMint.toBase58(),
    cluster: "localnet",
  }),
  mintOracleFeedId,
);
assert.equal(isMimirAdmittedQuoteMint(MIMIR_MAINNET_USDC_MINT, "mainnet"), true);
assert.equal(isMimirAdmittedQuoteMint(MIMIR_MAINNET_USDT_MINT, "mainnet"), true);
assert.equal(isMimirAdmittedQuoteMint(MIMIR_SOL_MINT, "mainnet"), true);
assert.equal(isMimirAdmittedQuoteMint(MIMIR_MAINNET_USDC_MINT, "localnet"), true);
assert.equal(isMimirAdmittedQuoteMint(MIMIR_MAINNET_USDT_MINT, "localnet"), true);
assert.equal(isMimirAdmittedQuoteMint(MIMIR_SOL_MINT, "localnet"), true);
assert.equal(isMimirAdmittedQuoteMint(OLD_CUSDC_MINT, "mainnet"), false);
assert.equal(isMimirAdmittedQuoteMint(OLD_CUSDC_MINT, "localnet"), false);
assert.equal(isMimirAdmittedQuoteMint(OLD_DEVNET_USDC_MINT, "localnet"), false);
assert.equal(isMimirAdmittedQuoteMint(testPublicKey(99), "localnet"), false);
assert.equal(isMimirClassicFeedQuoteMint(MIMIR_MAINNET_USDC_MINT, "mainnet"), true);
assert.equal(isMimirClassicFeedQuoteMint(MIMIR_MAINNET_USDT_MINT, "mainnet"), false);
assert.equal(isMimirClassicFeedQuoteMint(MIMIR_SOL_MINT, "mainnet"), true);
assert.equal(
  classifyMimirMintAuthorityPolicy(MIMIR_MAINNET_USDC_MINT),
  "stablecoin-allowlist-bypass",
);
assert.equal(
  classifyMimirMintAuthorityPolicy(MIMIR_MAINNET_USDT_MINT),
  "stablecoin-allowlist-bypass",
);
assert.equal(
  classifyMimirMintAuthorityPolicy(MIMIR_MAINNET_COLA_MINT),
  "operator-controlled-strict",
);
assert.equal(classifyMimirMintAuthorityPolicy(OLD_CUSDC_MINT), "unclassified");
assert.equal(classifyMimirMintAuthorityPolicy(OLD_DEVNET_COLA_MINT), "unclassified");
assert.equal(isMimirOperatorControlledAuthorityMint(MIMIR_MAINNET_USDC_MINT), false);
assert.equal(isMimirOperatorControlledAuthorityMint(MIMIR_MAINNET_COLA_MINT), true);
assert.equal(isMimirStablecoinAuthorityBypassMint(MIMIR_MAINNET_USDC_MINT), true);
assert.equal(isMimirStablecoinAuthorityBypassMint(MIMIR_MAINNET_USDT_MINT), true);
assert.equal(isMimirStablecoinAuthorityBypassMint(OLD_CUSDC_MINT), false);
const mainnetMintOracleClient = createMintOracleClient({
  defaultQuoteMintAddress: MIMIR_MAINNET_USDC_MINT,
  cluster: "mainnet",
  sourceIndices: [0, 1, 2],
});
const mainnetMintOracleFeedId = mainnetMintOracleClient.deriveFeedId({
  mintAddress: mintOracleBaseMint,
});
assert.equal(
  defaultProgramIdForSourceFamily("raydium-clmm", "localnet").toBase58(),
  RAYDIUM_CLMM_MAINNET_PROGRAM_ID.toBase58(),
);
assert.equal(
  defaultProgramIdForSourceFamily("raydium-cpmm", "localnet").toBase58(),
  RAYDIUM_CPMM_MAINNET_PROGRAM_ID.toBase58(),
);
assert.equal(
  mainnetMintOracleFeedId.toString("hex"),
  deriveMintPairFeedIdHex({
    mintAddress: mintOracleBaseMint,
    quoteMintAddress: MIMIR_MAINNET_USDC_MINT,
    cluster: "mainnet",
  }),
);
assert.throws(
  () =>
    createMintOracleClient({
      defaultQuoteMintAddress: OLD_DEVNET_USDC_MINT,
      cluster: "mainnet",
    }).deriveFeedId({
      mintAddress: mintOracleBaseMint,
    }),
  /UnsupportedMintOracleQuoteMint/,
);
assert.throws(
  () =>
    createMintOracleClient({
      defaultQuoteMintAddress: MIMIR_MAINNET_USDT_MINT,
      cluster: "mainnet",
    }).deriveFeedId({
      mintAddress: mintOracleBaseMint,
    }),
  /UnsupportedMintOracleQuoteMint/,
);

const mintOracleResolved = mintOracleClient.resolveAccounts({
  mintAddress: mintOracleBaseMint,
  bucketStartSlot: 512n,
  oracleParityReportHash: Buffer.alloc(32, 90),
});
assert.equal(mintOracleResolved.feedIdHex, mintOracleFeedId.toString("hex"));
const mintOracleInjectedResolveAccounts = mintOracleClient.resolveAccounts({
  mintAddress: mintOracleBaseMint,
  feedId: Buffer.alloc(32, 77),
  namespace: "runtime-injected",
  bucketStartSlot: 512n,
  oracleParityReportHash: Buffer.alloc(32, 90),
} as Parameters<typeof mintOracleClient.resolveAccounts>[0] & { feedId: Buffer });
assert.notEqual(
  mintOracleInjectedResolveAccounts.feedIdHex,
  mintOracleFeedId.toString("hex"),
);
assert.equal(mintOracleResolved.sourceAccounts.length, 3);
assert.ok(mintOracleResolved.feedBucket instanceof PublicKey);
assert.ok(mintOracleResolved.oracleAdmission instanceof PublicKey);

const mintOraclePools = [
  {
    family: "openbook" as const,
    poolOrMarket: testPublicKey(40),
    baseVault: testPublicKey(41),
    quoteVault: testPublicKey(42),
    vaultAuthority: testPublicKey(66),
    tvlUsd: 100_000,
    sourceIndex: 3,
  },
  {
    family: "raydium-clmm" as const,
    poolOrMarket: testPublicKey(43),
    baseVault: testPublicKey(44),
    quoteVault: testPublicKey(45),
    vaultAuthority: testPublicKey(67),
    tvlUsd: 15_000,
    sourceIndex: 2,
  },
  {
    family: "orca-whirlpool" as const,
    poolOrMarket: testPublicKey(46),
    baseVault: testPublicKey(47),
    quoteVault: testPublicKey(48),
    whirlpoolsConfig: testPublicKey(76),
    vaultAuthority: testPublicKey(68),
    tvlUsd: 20_000,
    sourceIndex: 0,
  },
  {
    family: "meteora-dlmm" as const,
    poolOrMarket: testPublicKey(49),
    baseVault: testPublicKey(50),
    quoteVault: testPublicKey(51),
    activeBinArray: testPublicKey(77),
    vaultAuthority: testPublicKey(69),
    tvlUsd: 30_000,
    sourceIndex: 1,
  },
];
const selectedMintOraclePools = selectMintOraclePools({
  pools: mintOraclePools,
  minProductionSourceCount: 3,
});
assert.deepEqual(
  selectedMintOraclePools.selectedPools.map((pool) => pool.family),
  ["raydium-clmm", "meteora-dlmm", "orca-whirlpool"],
);
assert.equal(
  computeMintOraclePoolScore({
    family: "raydium-clmm",
    poolOrMarket: testPublicKey(60),
    baseVault: testPublicKey(61),
    quoteVault: testPublicKey(62),
    vaultAuthority: testPublicKey(70),
    tvlUsd: 1_000_000,
    depthTo50BpsUsd: 400_000,
    volume24hUsd: 2_000_000,
  }),
  0,
);
assert.equal(
  computeMintOraclePoolScore({
    family: "orca-whirlpool",
    poolOrMarket: testPublicKey(63),
    baseVault: testPublicKey(64),
    quoteVault: testPublicKey(65),
    vaultAuthority: testPublicKey(71),
    tvlUsd: 100_000,
    depthTo50BpsUsd: 20_000,
    volume24hUsd: 50_000,
    spreadBps: 90,
  }),
  0,
);
assert.equal(selectedMintOraclePools.supportOnlyPools.length, 1);
assert.equal(sourcePriorityForFamily("openbook"), "support-only");
assert.deepEqual(
  MINT_ORACLE_DEFAULT_DISCOVERY_SOURCE_FAMILIES,
  ["raydium-clmm", "meteora-dlmm", "meteora-damm-v2", "orca-whirlpool", "raydium-cpmm"],
);
const selectedMintOraclePoolsWithSupportOnly = selectMintOraclePools({
  pools: mintOraclePools,
  includeSupportOnly: true,
});
assert.deepEqual(
  selectedMintOraclePoolsWithSupportOnly.selectedPools.map((pool) => pool.family),
  ["raydium-clmm", "meteora-dlmm", "orca-whirlpool"],
);
assert.equal(selectedMintOraclePoolsWithSupportOnly.supportOnlyPools.length, 1);
assert.equal(
  selectedMintOraclePoolsWithSupportOnly.warnings.some((warning) =>
    warning.includes("cannot be selected for v0.1 execution"),
  ),
  true,
);
assert.equal(
  sourceFamilyToAdapterType("orca-whirlpool"),
  SourceAdapterType.OrcaWhirlpool,
);
assert.throws(
  () => sourceFamilyToAdapterType("openbook"),
  /SupportOnlyMintOracleSourceNotExecutableV01/,
);
const mintOraclePoolsWithCpmm = [
  ...mintOraclePools,
  {
    family: "raydium-cpmm" as const,
    poolOrMarket: testPublicKey(72),
    baseVault: testPublicKey(73),
    quoteVault: testPublicKey(74),
    vaultAuthority: testPublicKey(75),
    tvlUsd: 200_000,
    sourceIndex: 4,
  },
];
const selectedMintOraclePoolsWithSeparateCpmm = selectMintOraclePools({
  pools: mintOraclePoolsWithCpmm,
  includeAdapterSeparate: true,
  minProductionSourceCount: 3,
});
assert.deepEqual(
  selectedMintOraclePoolsWithSeparateCpmm.selectedPools.map((pool) => pool.family),
  ["raydium-clmm", "meteora-dlmm", "orca-whirlpool"],
);
assert.equal(
  selectedMintOraclePoolsWithSeparateCpmm.warnings.some((warning) =>
    warning.includes("kept on the separate CPMM adapter path"),
  ),
  true,
);
const selectedMintOracleCpmmOnlyPools = selectMintOraclePools({
  pools: [
    {
      family: "raydium-cpmm" as const,
      poolOrMarket: testPublicKey(78),
      baseVault: testPublicKey(79),
      quoteVault: testPublicKey(80),
      vaultAuthority: testPublicKey(81),
      tvlUsd: 100_000,
    },
  ],
  includeAdapterSeparate: true,
});
assert.deepEqual(
  selectedMintOracleCpmmOnlyPools.selectedPools.map((pool) => pool.family),
  ["raydium-cpmm"],
);
const cpmmThreeSameVenueRisk = evaluateMintOracleProgramRiskTier({
  pools: [0, 1, 2].map((index) => ({
    family: "raydium-cpmm" as const,
    poolOrMarket: testPublicKey(82 + index * 3),
    baseVault: testPublicKey(83 + index * 3),
    quoteVault: testPublicKey(84 + index * 3),
    vaultAuthority: testPublicKey(91 + index),
    sourceIndex: index,
  })),
});
assert.equal(cpmmThreeSameVenueRisk.maxRefreshRiskTier, RiskTier.TierC);
assert.equal(cpmmThreeSameVenueRisk.informedRiskTier, RiskTier.TierC);
const cpmmThreeIndependentRisk = evaluateMintOracleProgramRiskTier({
  pools: [0, 1, 2].map((index) => ({
    family: "raydium-cpmm" as const,
    poolOrMarket: testPublicKey(101 + index * 3),
    baseVault: testPublicKey(102 + index * 3),
    quoteVault: testPublicKey(103 + index * 3),
    vaultAuthority: testPublicKey(110 + index),
    venueGroup: index + 1,
    routeCorrelationGroup: index + 1,
    sourceIndex: index,
  })),
  anchorPolicyHash: TEST_ANCHOR_POLICY_HASH,
  nativeTierAExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
});
assert.equal(cpmmThreeIndependentRisk.maxRefreshRiskTier, RiskTier.TierB);
assert.equal(cpmmThreeIndependentRisk.informedRiskTier, RiskTier.TierB);
assert.equal(cpmmThreeIndependentRisk.venueCount, 3);
assert.equal(cpmmThreeIndependentRisk.correlationGroupCount, 3);
assert.equal(
  cpmmThreeIndependentRisk.warnings.some((warning) =>
    warning.includes("same-family CPMM feeds need explicit venue/correlation evidence"),
  ),
  true,
);
const cpmmFourIndependentRisk = evaluateMintOracleProgramRiskTier({
  pools: [0, 1, 2, 3].map((index) => ({
    family: "raydium-cpmm" as const,
    poolOrMarket: testPublicKey(120 + index * 3),
    baseVault: testPublicKey(121 + index * 3),
    quoteVault: testPublicKey(122 + index * 3),
    vaultAuthority: testPublicKey(132 + index),
    venueGroup: index + 1,
    routeCorrelationGroup: index + 1,
    sourceIndex: index,
  })),
  anchorPolicyHash: TEST_ANCHOR_POLICY_HASH,
  nativeTierAExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
});
assert.equal(cpmmFourIndependentRisk.maxRefreshRiskTier, RiskTier.TierA);
assert.equal(cpmmFourIndependentRisk.informedRiskTier, RiskTier.TierA);
const mixedNonCpmmThreeSourceRisk = evaluateMintOracleProgramRiskTier({
  pools: [
    {
      family: "orca-whirlpool" as const,
      poolOrMarket: testPublicKey(150),
      baseVault: testPublicKey(151),
      quoteVault: testPublicKey(152),
      whirlpoolsConfig: testPublicKey(153),
      sourceIndex: 0,
      venueGroup: 1,
      routeCorrelationGroup: 1,
    },
    {
      family: "meteora-dlmm" as const,
      poolOrMarket: testPublicKey(154),
      baseVault: testPublicKey(155),
      quoteVault: testPublicKey(156),
      activeBinArray: testPublicKey(157),
      sourceIndex: 1,
      venueGroup: 2,
      routeCorrelationGroup: 2,
    },
    {
      family: "raydium-clmm" as const,
      poolOrMarket: testPublicKey(158),
      baseVault: testPublicKey(159),
      quoteVault: testPublicKey(160),
      sourceIndex: 2,
      venueGroup: 3,
      routeCorrelationGroup: 3,
    },
  ],
  anchorPolicyHash: TEST_ANCHOR_POLICY_HASH,
  nativeTierAExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
});
assert.equal(mixedNonCpmmThreeSourceRisk.routeableAtomicPath, "orca-meteora-raydium-clmm");
assert.equal(mixedNonCpmmThreeSourceRisk.maxRefreshRiskTier, RiskTier.TierA);
assert.equal(mixedNonCpmmThreeSourceRisk.creationRiskTier, RiskTier.TierA);
assert.equal(mixedNonCpmmThreeSourceRisk.warnings.length, 0);
const mixedNonCpmmTwoSourceRisk = evaluateMintOracleProgramRiskTier({
  pools: [
    {
      family: "orca-whirlpool" as const,
      poolOrMarket: testPublicKey(161),
      baseVault: testPublicKey(162),
      quoteVault: testPublicKey(163),
      whirlpoolsConfig: testPublicKey(164),
      sourceIndex: 0,
      venueGroup: 1,
      routeCorrelationGroup: 1,
    },
    {
      family: "raydium-clmm" as const,
      poolOrMarket: testPublicKey(165),
      baseVault: testPublicKey(166),
      quoteVault: testPublicKey(167),
      sourceIndex: 1,
      venueGroup: 2,
      routeCorrelationGroup: 2,
    },
  ],
  anchorPolicyHash: TEST_ANCHOR_POLICY_HASH,
});
assert.equal(mixedNonCpmmTwoSourceRisk.routeableAtomicPath, "orca-raydium-clmm");
assert.equal(mixedNonCpmmTwoSourceRisk.maxRefreshRiskTier, RiskTier.TierB);
assert.equal(mixedNonCpmmTwoSourceRisk.creationRiskTier, RiskTier.TierB);
const allMeteoraRetainedRingRisk = evaluateMintOracleProgramRiskTier({
  pools: [
    {
      family: "meteora-dlmm" as const,
      poolOrMarket: testPublicKey(168),
      baseVault: testPublicKey(169),
      quoteVault: testPublicKey(170),
      activeBinArray: testPublicKey(171),
      sourceIndex: 0,
    },
    {
      family: "meteora-dlmm" as const,
      poolOrMarket: testPublicKey(172),
      baseVault: testPublicKey(173),
      quoteVault: testPublicKey(174),
      activeBinArray: testPublicKey(175),
      sourceIndex: 1,
    },
    {
      family: "meteora-damm-v2" as const,
      poolOrMarket: testPublicKey(176),
      baseVault: testPublicKey(177),
      quoteVault: testPublicKey(178),
      sourceIndex: 2,
    },
  ],
  anchorPolicyHash: TEST_ANCHOR_POLICY_HASH,
  nativeTierAExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
});
assert.equal(allMeteoraRetainedRingRisk.routeableAtomicPath, "retained-rings");
assert.equal(allMeteoraRetainedRingRisk.maxRefreshRiskTier, RiskTier.TierA);
assert.equal(allMeteoraRetainedRingRisk.creationRiskTier, RiskTier.TierA);
assert.equal(allMeteoraRetainedRingRisk.venueCount, 2);
assert.equal(allMeteoraRetainedRingRisk.correlationGroupCount, 2);
const mintOracleLongTailEvaluation = evaluateMintOracleLongTailPools({
  pools: [
    {
      family: "raydium-clmm" as const,
      poolOrMarket: testPublicKey(72),
      baseVault: testPublicKey(73),
      quoteVault: testPublicKey(74),
      vaultAuthority: testPublicKey(75),
      tvlUsd: 8_000,
      liquidityUsd: 2_500,
      depthTo50BpsUsd: 300,
      liquidityAgeSlots: 12n,
      manipulationCostFloorNative: 90n,
      retainedObservationCount: 2,
      maxSourceWeightBps: 10_000,
      spreadBps: 180,
      confidenceBps: 250,
    },
  ],
  policy: {
    minSourceCount: 2,
    minVenueCount: 2,
    minTvlUsd: 100_000,
    minLiquidityUsd: 50_000,
    minDepthTo50BpsUsd: 10_000,
    minLiquidityAgeSlots: 1_000n,
    minManipulationCostFloorNative: 10_000n,
    minRetainedObservationCount: 16,
    maxDominantSourceWeightBps: 6_000,
    maxSpreadBps: 100,
    maxConfidenceBps: 100,
    requireAnchor: true,
  },
  hasAnchor: false,
});
assert.equal(
  (mintOracleLongTailEvaluation.marketFlags &
    MINT_ORACLE_MARKET_FLAGS.LONG_TAIL) !==
    0,
  true,
);
assert.equal(
  (mintOracleLongTailEvaluation.marketFlags &
    MINT_ORACLE_MARKET_FLAGS.BOOTSTRAP_LIQUIDITY) !==
    0,
  true,
);
assert.equal(
  (mintOracleLongTailEvaluation.marketFlags &
    MINT_ORACLE_MARKET_FLAGS.DOMINANT_SOURCE) !==
    0,
  true,
);
assert.equal(
  (mintOracleLongTailEvaluation.marketFlags &
    MINT_ORACLE_MARKET_FLAGS.MANIPULATION_COST_LOW) !==
    0,
  true,
);
assert.equal(
  (mintOracleLongTailEvaluation.marketFlags &
    MINT_ORACLE_MARKET_FLAGS.ANCHOR_MISSING) !==
    0,
  true,
);
assert.equal(mintOracleLongTailEvaluation.eligibleForStandardAtomicPath, false);
const usdQuoteBaseMint = testPublicKey(130);
const usdQuoteUsdcMint = MIMIR_MAINNET_USDC_MINT;
const usdQuoteUsdtMint = MIMIR_MAINNET_USDT_MINT;
const usdQuoteSolMint = MIMIR_SOL_MINT;
const usdQuoteProviderClusters: string[] = [];
const usdQuoteProvider = {
  async discoverMintOraclePools(args: {
    quoteMintAddress: PublicKey;
    cluster: string;
  }) {
    usdQuoteProviderClusters.push(args.cluster);
    if (args.quoteMintAddress.equals(usdQuoteUsdcMint)) {
      return [
        {
          family: "raydium-clmm" as const,
          poolOrMarket: testPublicKey(134),
          baseVault: testPublicKey(135),
          quoteVault: testPublicKey(136),
          vaultAuthority: testPublicKey(137),
          tvlUsd: 100_000,
        },
      ];
    }
    if (args.quoteMintAddress.equals(usdQuoteUsdtMint)) {
      return [
        {
          family: "raydium-clmm" as const,
          poolOrMarket: testPublicKey(138),
          baseVault: testPublicKey(139),
          quoteVault: testPublicKey(140),
          vaultAuthority: testPublicKey(141),
          tvlUsd: 120_000,
        },
      ];
    }
    if (args.quoteMintAddress.equals(usdQuoteSolMint)) {
      return [
        {
          family: "raydium-clmm" as const,
          poolOrMarket: testPublicKey(142),
          baseVault: testPublicKey(143),
          quoteVault: testPublicKey(144),
          vaultAuthority: testPublicKey(145),
          tvlUsd: 1_000_000,
        },
      ];
    }
    return [];
  },
};
const usdQuoteSelection = await discoverMintOracleUsdQuotePoolsForMint({
  discoveryProvider: usdQuoteProvider,
  cluster: "localnet",
  mintAddress: usdQuoteBaseMint,
  usdcMintAddress: usdQuoteUsdcMint,
  usdtMintAddress: usdQuoteUsdtMint,
  solMintAddress: usdQuoteSolMint,
});
assert.equal(usdQuoteSelection.selected.quoteKind, "stable-usdc");
assert.ok(usdQuoteProviderClusters.every((cluster) => cluster === "mainnet"));
const usdQuoteStableClient = createMintOracleClientFromUsdQuoteSelection({
  usdQuoteSelection,
  cluster: "localnet",
  sourceIndices: [0],
});
assert.equal(
  Buffer.from(
    usdQuoteStableClient.deriveFeedId({
      mintAddress: usdQuoteBaseMint,
    }),
  ).toString("hex"),
  Buffer.from(
    deriveMintPairFeedId({
      mintAddress: usdQuoteBaseMint,
      quoteMintAddress: usdQuoteUsdcMint,
      cluster: "localnet",
    }),
  ).toString("hex"),
);
const mainnetDefaultUsdQuoteRequests: string[] = [];
await discoverMintOracleUsdQuotePoolsForMint({
  discoveryProvider: {
    async discoverMintOraclePools(args: { quoteMintAddress: PublicKey }) {
      mainnetDefaultUsdQuoteRequests.push(args.quoteMintAddress.toBase58());
      if (
        args.quoteMintAddress.equals(MIMIR_MAINNET_USDC_MINT) ||
        args.quoteMintAddress.equals(MIMIR_MAINNET_USDT_MINT)
      ) {
        return [
          {
            family: "raydium-clmm" as const,
            poolOrMarket: testPublicKey(158),
            baseVault: testPublicKey(159),
            quoteVault: testPublicKey(160),
            vaultAuthority: testPublicKey(161),
            tvlUsd: 100_000,
          },
        ];
      }
      return [];
    },
  },
  cluster: "mainnet",
  mintAddress: usdQuoteBaseMint,
  includeSolQuote: false,
});
assert.deepEqual(mainnetDefaultUsdQuoteRequests.sort(), [
  MIMIR_MAINNET_USDC_MINT.toBase58(),
  MIMIR_MAINNET_USDT_MINT.toBase58(),
].sort());
assert.equal(
  mainnetDefaultUsdQuoteRequests.includes(OLD_CUSDC_MINT.toBase58()),
  false,
);
assert.equal(mainnetDefaultUsdQuoteRequests.includes(OLD_DEVNET_USDC_MINT.toBase58()), false);
const localnetDefaultUsdQuoteRequests: string[] = [];
await discoverMintOracleUsdQuotePoolsForMint({
  discoveryProvider: {
    async discoverMintOraclePools(args: {
      quoteMintAddress: PublicKey;
      cluster: string;
    }) {
      assert.equal(args.cluster, "mainnet");
      localnetDefaultUsdQuoteRequests.push(args.quoteMintAddress.toBase58());
      return args.quoteMintAddress.equals(MIMIR_MAINNET_USDC_MINT)
        ? [{
            family: "raydium-clmm" as const,
            poolOrMarket: testPublicKey(158),
            baseVault: testPublicKey(159),
            quoteVault: testPublicKey(160),
            vaultAuthority: testPublicKey(161),
            tvlUsd: 100_000,
          }]
        : [];
    },
  },
  cluster: "localnet",
  mintAddress: usdQuoteBaseMint,
  includeSolQuote: false,
});
assert.deepEqual(localnetDefaultUsdQuoteRequests.sort(), [
  MIMIR_MAINNET_USDC_MINT.toBase58(),
  MIMIR_MAINNET_USDT_MINT.toBase58(),
].sort());
for (const rejectedQuoteMint of [OLD_CUSDC_MINT, OLD_DEVNET_USDC_MINT]) {
  await assert.rejects(
    () => discoverMintOraclePoolsForMint({
      discoveryProvider: {
        async discoverMintOraclePools() {
          return [];
        },
      },
      cluster: "localnet",
      mintAddress: usdQuoteBaseMint,
      quoteMintAddress: rejectedQuoteMint,
    }),
    /UnsupportedMintOracleQuoteMint/,
  );
}
await assert.rejects(
  () =>
    discoverMintOracleUsdQuotePoolsForMint({
      discoveryProvider: usdQuoteProvider,
      cluster: "mainnet",
      mintAddress: usdQuoteBaseMint,
      usdcMintAddress: OLD_DEVNET_USDC_MINT,
      includeSolQuote: false,
    }),
  /UnsupportedMintOracleQuoteMint/,
);
assert.ok(
  computeMintOraclePoolScore({
    family: "raydium-clmm",
    poolOrMarket: testPublicKey(150),
    baseVault: testPublicKey(151),
    quoteVault: testPublicKey(152),
    vaultAuthority: testPublicKey(153),
    tvlUsd: 1,
    spreadBps: -1_000_000,
    confidenceBps: -1_000_000,
  }) < 20,
);
assert.equal(
  computeMintOraclePoolScore({
    family: "raydium-clmm",
    poolOrMarket: testPublicKey(150),
    baseVault: testPublicKey(151),
    quoteVault: testPublicKey(152),
    vaultAuthority: testPublicKey(153),
    tvlUsd: 1,
    retainedObservationCount: 10_000,
  }),
  computeMintOraclePoolScore({
    family: "raydium-clmm",
    poolOrMarket: testPublicKey(150),
    baseVault: testPublicKey(151),
    quoteVault: testPublicKey(152),
    vaultAuthority: testPublicKey(153),
    tvlUsd: 1,
  }),
);
assert.equal(
  usdQuoteSelection.warnings.some((warning) =>
    warning.includes("canonical SOL/quote feed id is required"),
  ),
  true,
);
await assert.rejects(
  () =>
    discoverMintOracleUsdQuotePoolsForMint({
      discoveryProvider: usdQuoteProvider,
      cluster: "localnet",
      mintAddress: usdQuoteBaseMint,
      usdcMintAddress: usdQuoteUsdcMint,
      canonicalSolQuoteFeedId: Buffer.alloc(32, 199),
    }),
  /InvalidCanonicalSolQuoteFeedId/,
);
const canonicalSolQuoteFeedId = deriveMintPairFeedId({
  mintAddress: usdQuoteSolMint,
  quoteMintAddress: usdQuoteUsdcMint,
  cluster: "localnet",
});
const usdQuoteSolOnlySelection = await discoverMintOracleUsdQuotePoolsForMint({
  discoveryProvider: {
    async discoverMintOraclePools(args: { quoteMintAddress: PublicKey }) {
      return args.quoteMintAddress.equals(usdQuoteSolMint)
        ? [
            {
              family: "raydium-clmm" as const,
              poolOrMarket: testPublicKey(146),
              baseVault: testPublicKey(147),
              quoteVault: testPublicKey(148),
              vaultAuthority: testPublicKey(149),
              tvlUsd: 1_000_000,
            },
          ]
        : [];
    },
  },
  cluster: "localnet",
  mintAddress: usdQuoteBaseMint,
  usdcMintAddress: usdQuoteUsdcMint,
  usdtMintAddress: usdQuoteUsdtMint,
  solMintAddress: usdQuoteSolMint,
  canonicalSolQuoteFeedId,
});
assert.equal(usdQuoteSolOnlySelection.selected.quoteKind, "sol-via-canonical-feed");
assert.equal(usdQuoteSolOnlySelection.selected.requiresQuoteConversion, true);
const usdQuoteUsdtOnlySelection = await discoverMintOracleUsdQuotePoolsForMint({
  discoveryProvider: {
    async discoverMintOraclePools(args: { quoteMintAddress: PublicKey }) {
      return args.quoteMintAddress.equals(usdQuoteUsdtMint)
        ? [
            {
              family: "raydium-clmm" as const,
              poolOrMarket: testPublicKey(168),
              baseVault: testPublicKey(169),
              quoteVault: testPublicKey(170),
              vaultAuthority: testPublicKey(171),
              tvlUsd: 1_000_000,
            },
          ]
        : [];
    },
  },
  cluster: "localnet",
  mintAddress: usdQuoteBaseMint,
  usdcMintAddress: usdQuoteUsdcMint,
  usdtMintAddress: usdQuoteUsdtMint,
  includeSolQuote: false,
});
assert.equal(usdQuoteUsdtOnlySelection.selected.quoteKind, "stable-usdt");
assert.equal(usdQuoteUsdtOnlySelection.selected.requiresQuoteConversion, true);
const usdQuoteSelectionCreationPlan = buildMintOracleCreationPlanFromUsdQuoteSelection({
  usdQuoteSelection,
  mintAddress: usdQuoteBaseMint,
  cluster: "localnet",
  payer: testPublicKey(162),
  authority: testPublicKey(163),
  registry: mintOracleRegistry,
  registryEpoch: 1n,
  priceExponent: -6,
  baseDecimals: 9,
  quoteDecimals: 6,
  anchorPolicyHash: Buffer.alloc(32, 91),
  allowUnverifiedPools: "unsafe-unverified-test-fixture",
});
assert.equal(
  usdQuoteSelectionCreationPlan.accounts.feedIdHex,
  Buffer.from(
    deriveMintPairFeedId({
      mintAddress: usdQuoteBaseMint,
      quoteMintAddress: usdQuoteUsdcMint,
      cluster: "localnet",
    }),
  ).toString("hex"),
);
assert.throws(
  () =>
    createMintOracleClientFromUsdQuoteSelection({
      usdQuoteSelection: usdQuoteSolOnlySelection,
      cluster: "localnet",
      sourceIndices: [0],
    }),
  /MintOracleUsdSolRouteRequiresConversionAwareCreation/,
);
assert.throws(
  () =>
    createMintOracleClientFromUsdQuoteSelection({
      usdQuoteSelection: usdQuoteUsdtOnlySelection,
      cluster: "localnet",
      sourceIndices: [0],
    }),
  /MintOracleUsdQuoteRouteRequiresConversionAwareCreation/,
);
assert.throws(
  () =>
    buildMintOracleCreationPlanFromUsdQuoteSelection({
      usdQuoteSelection: usdQuoteUsdtOnlySelection,
      mintAddress: usdQuoteBaseMint,
      cluster: "localnet",
      payer: testPublicKey(172),
      authority: testPublicKey(173),
      registry: testPublicKey(174),
      registryEpoch: 1n,
      priceExponent: -6,
      baseDecimals: 9,
      quoteDecimals: 6,
      anchorPolicyHash: Buffer.alloc(32, 91),
      allowUnverifiedPools: "unsafe-unverified-test-fixture",
    }),
  /MintOracleUsdQuoteRouteRequiresConversionAwareCreation/,
);
assert.throws(
  () =>
    buildMintOracleCreationPlanFromUsdQuoteSelection({
      usdQuoteSelection: usdQuoteSolOnlySelection,
      mintAddress: usdQuoteBaseMint,
      cluster: "localnet",
      payer: testPublicKey(165),
      authority: testPublicKey(166),
      registry: testPublicKey(167),
      registryEpoch: 1n,
      priceExponent: -6,
      baseDecimals: 9,
      quoteDecimals: 9,
      anchorPolicyHash: Buffer.alloc(32, 91),
      allowUnverifiedPools: "unsafe-unverified-test-fixture",
    }),
  /MintOracleUsdSolRouteRequiresConversionAwareCreation/,
);
await assert.rejects(
  () =>
    discoverMintOracleUsdQuotePoolsForMint({
      discoveryProvider: {
        async discoverMintOraclePools(args: { quoteMintAddress: PublicKey }) {
          return args.quoteMintAddress.equals(usdQuoteSolMint)
            ? [
                {
                  family: "raydium-clmm" as const,
                  poolOrMarket: testPublicKey(146),
                  baseVault: testPublicKey(147),
                  quoteVault: testPublicKey(148),
                  vaultAuthority: testPublicKey(149),
                  tvlUsd: 1_000_000,
                },
              ]
            : [];
        },
      },
      cluster: "localnet",
      mintAddress: usdQuoteBaseMint,
      usdcMintAddress: usdQuoteUsdcMint,
      usdtMintAddress: usdQuoteUsdtMint,
      solMintAddress: usdQuoteSolMint,
    }),
  /NoMintOracleUsdQuotePoolsFound/,
);
const usdQuoteCpmmOnlySelection = await discoverMintOracleUsdQuotePoolsForMint({
  discoveryProvider: {
    async discoverMintOraclePools(args: { quoteMintAddress: PublicKey }) {
      return args.quoteMintAddress.equals(usdQuoteUsdcMint)
        ? [
            {
              family: "raydium-cpmm" as const,
              poolOrMarket: testPublicKey(154),
              baseVault: testPublicKey(155),
              quoteVault: testPublicKey(156),
              vaultAuthority: testPublicKey(157),
              tvlUsd: 20_000,
            },
          ]
        : [];
    },
  },
  cluster: "localnet",
  mintAddress: usdQuoteBaseMint,
  usdcMintAddress: usdQuoteUsdcMint,
  includeSolQuote: false,
  includeAdapterSeparate: true,
});
assert.equal(usdQuoteCpmmOnlySelection.selected.sourcePriority, "adapter-separate");
assert.deepEqual(
  usdQuoteCpmmOnlySelection.selected.selectedPools.map((pool) => pool.family),
  ["raydium-cpmm"],
);
const selectedMintOracleLongTailPools = selectMintOraclePools({
  pools: mintOraclePools,
  minProductionSourceCount: 3,
  longTailPolicy: {
    minSourceCount: 3,
    minVenueCount: 3,
    minManipulationCostFloorNative: 1n,
  },
});
assert.ok(selectedMintOracleLongTailPools.longTailEvaluation);

const mintOracleSourceConfigArgs = buildMintOracleSourceConfigArgs({
  feedId: localnetMintOracleFeedId,
  baseMint: mintOracleBaseMint,
  quoteMint: mintOracleQuoteMint,
  pools: selectedMintOraclePools.selectedPools,
  cluster: "localnet",
  allowUnverifiedPools: "unsafe-unverified-test-fixture",
});
assert.equal(mintOracleSourceConfigArgs.length, 3);
assert.equal(
  mintOracleSourceConfigArgs[0].adapterType,
  SourceAdapterType.OrcaWhirlpool,
);
assert.equal(mintOracleSourceConfigArgs[0].minDepthTo50BpsNative, 1n);
assert.equal(mintOracleSourceConfigArgs[2].minDepthTo50BpsNative, 1n);
const mintOracleSelectedOrcaPool = selectedMintOraclePools.selectedPools.find(
  (pool) => pool.family === "orca-whirlpool",
);
const mintOracleSelectedMeteoraPool = selectedMintOraclePools.selectedPools.find(
  (pool) => pool.family === "meteora-dlmm",
);
const mintOracleSelectedRaydiumClmmPool = selectedMintOraclePools.selectedPools.find(
  (pool) => pool.family === "raydium-clmm",
);
assert.ok(mintOracleSelectedOrcaPool);
assert.ok(mintOracleSelectedMeteoraPool);
assert.ok(mintOracleSelectedRaydiumClmmPool);
assert.equal(mintOracleSourceConfigArgs[0].minLiquidityNative, 1n);
assert.equal(mintOracleSourceConfigArgs[1].minLiquidityNative, 1n);
assert.equal(mintOracleSourceConfigArgs[2].minLiquidityNative, 1n);
assert.equal(mintOracleSourceConfigArgs[1].minDepthTo50BpsNative, 1n);
const mintOracleSpotTierCFlooredSourceConfigs = buildMintOracleSourceConfigArgs({
  feedId: localnetMintOracleFeedId,
  baseMint: mintOracleBaseMint,
  quoteMint: mintOracleQuoteMint,
  cluster: "localnet",
  allowUnverifiedPools: "unsafe-unverified-test-fixture",
  pools: [
    {
      family: "orca-whirlpool" as const,
      poolOrMarket: testPublicKey(170),
      baseVault: testPublicKey(171),
      quoteVault: testPublicKey(172),
      whirlpoolsConfig: testPublicKey(173),
      vaultAuthority: testPublicKey(174),
      sourceIndex: 0,
      minDepthTo50BpsNative: 999n,
    },
    {
      family: "meteora-dlmm" as const,
      poolOrMarket: testPublicKey(175),
      baseVault: testPublicKey(176),
      quoteVault: testPublicKey(177),
      activeBinArray: testPublicKey(178),
      vaultAuthority: testPublicKey(179),
      sourceIndex: 1,
      minDepthTo50BpsNative: 777n,
    },
    {
      family: "raydium-clmm" as const,
      poolOrMarket: testPublicKey(180),
      baseVault: testPublicKey(181),
      quoteVault: testPublicKey(182),
      vaultAuthority: testPublicKey(183),
      sourceIndex: 2,
      minDepthTo50BpsNative: 555n,
    },
  ],
});
assert.equal(mintOracleSpotTierCFlooredSourceConfigs[0].minDepthTo50BpsNative, 1n);
assert.equal(
  mintOracleSpotTierCFlooredSourceConfigs[1].minDepthTo50BpsNative,
  699n,
);
assert.equal(mintOracleSpotTierCFlooredSourceConfigs[2].minDepthTo50BpsNative, 1n);
const mintOracleSourceSetHash = computeMintOracleSourceSetHash(
  mintOracleSourceConfigArgs,
);
const mintOracleAccountsHash = computeMintOracleAccountsHash({
  sourceConfigArgs: mintOracleSourceConfigArgs,
  pools: selectedMintOraclePools.selectedPools,
  baseMint: mintOracleBaseMint,
  quoteMint: mintOracleQuoteMint,
  cluster: "localnet",
  allowUnverifiedPools: "unsafe-unverified-test-fixture",
});
const mintOracleAdapterMask = adapterMaskForSourceFamilies(
  selectedMintOraclePools.selectedPools.map((pool) => pool.family),
);
assert.equal(
  mintOracleAdapterMask,
  (1n << BigInt(SourceAdapterType.OrcaWhirlpool)) |
    (1n << BigInt(SourceAdapterType.MeteoraDlmm)) |
    (1n << BigInt(SourceAdapterType.RaydiumClmm)),
);
assert.equal(
  computeMintOraclePlanHash({
    feedId: mintOracleFeedId,
    sourceSetHash: mintOracleSourceSetHash,
    accountsHash: mintOracleAccountsHash,
    planId: 1,
    planVersion: 1,
    adapterMask: mintOracleAdapterMask,
  }).length,
  32,
);
assert.throws(
  () =>
    buildMintOracleSourceConfigArgs({
      feedId: mintOracleFeedId,
      baseMint: mintOracleBaseMint,
      quoteMint: mintOracleQuoteMint,
      pools: [mintOraclePools.find((pool) => pool.family === "openbook")!],
      cluster: "localnet",
    }),
  /SupportOnlyMintOracleSourceNotExecutableV01/,
);
assert.throws(
  () =>
    buildMintOracleSourceConfigArgs({
      feedId: mintOracleFeedId,
      baseMint: mintOracleBaseMint,
      quoteMint: mintOracleQuoteMint,
      pools: selectedMintOraclePools.selectedPools,
      cluster: undefined as never,
    }),
  /MissingMintOracleCluster/,
);
assert.throws(
  () =>
    computeMintOracleAccountsHash({
      sourceConfigArgs: mintOracleSourceConfigArgs,
      pools: [mintOraclePools.find((pool) => pool.family === "openbook")!],
      baseMint: mintOracleBaseMint,
      quoteMint: mintOracleQuoteMint,
    }),
  /SupportOnlyMintOracleSourceNotExecutableV01/,
);

const mintFeedReservationHeader = buildMintFeedReservationHeader({
  feedId: mintOracleFeedId,
  authority: mintOracleAuthority,
  baseMint: mintOracleBaseMint,
  quoteMint: mintOracleQuoteMint,
  registryEpoch: 1n,
  cluster: "localnet",
});
assert.equal(mintFeedReservationHeader.length, FEED_RESERVATION_HEADER_LEN);
assert.equal(
  Buffer.from(decodeFeedReservationHeader(mintFeedReservationHeader).feedId).toString(
    "hex",
  ),
  mintOracleFeedId.toString("hex"),
);
assert.equal(
  decodeFeedReservationHeader(mintFeedReservationHeader).maxRiskTier,
  RiskTier.TierC,
);
const mainnetMintFeedReservationHeader = buildMintFeedReservationHeader({
  feedId: mainnetMintOracleFeedId,
  authority: mintOracleAuthority,
  baseMint: mintOracleBaseMint,
  quoteMint: MIMIR_MAINNET_USDC_MINT,
  registryEpoch: 1n,
  cluster: "mainnet",
});
assert.equal(
  Buffer.from(decodeFeedReservationHeader(mainnetMintFeedReservationHeader).feedId).toString(
    "hex",
  ),
  mainnetMintOracleFeedId.toString("hex"),
);
const mainnetSolMintFeedReservationHeader = buildMintFeedReservationHeader({
  authority: mintOracleAuthority,
  baseMint: mintOracleBaseMint,
  quoteMint: MIMIR_SOL_MINT,
  registryEpoch: 1n,
  cluster: "mainnet",
});
assert.deepEqual(
  decodeFeedReservationHeader(mainnetSolMintFeedReservationHeader).quoteMint,
  MIMIR_SOL_MINT.toBytes(),
);
assert.throws(
  () =>
    buildMintFeedReservationHeader({
      feedId: mainnetMintOracleFeedId,
      authority: mintOracleAuthority,
      baseMint: mintOracleBaseMint,
      quoteMint: MIMIR_MAINNET_USDT_MINT,
      registryEpoch: 1n,
      cluster: "mainnet",
    }),
  /UnsupportedMintOracleQuoteMint/,
);
assert.throws(
  () =>
    buildMintFeedReservationHeader({
      feedId: mintOracleFeedId,
      authority: mintOracleAuthority,
      baseMint: mintOracleBaseMint,
      quoteMint: testPublicKey(32),
      registryEpoch: 1n,
      cluster: "localnet",
    }),
  /UnsupportedMintOracleQuoteMint/,
);

assert.throws(
  () =>
    buildMintOracleCreationPlan({
      mintAddress: mintOracleBaseMint,
      defaultQuoteMintAddress: mintOracleQuoteMint,
      cluster: "localnet",
      payer: testPublicKey(52),
      authority: mintOracleAuthority,
      registry: mintOracleRegistry,
      registryEpoch: 1n,
      pools: selectedMintOraclePools.selectedPools,
      priceExponent: -6,
      baseDecimals: 9,
      quoteDecimals: 6,
      anchorPolicyHash: Buffer.alloc(32, 91),
    }),
  /UnverifiedMintOraclePoolGraph/,
);

const mintOracleCreationArgs = {
  mintAddress: mintOracleBaseMint,
  defaultQuoteMintAddress: mintOracleQuoteMint,
  cluster: "localnet",
  payer: testPublicKey(52),
  authority: mintOracleAuthority,
  registry: mintOracleRegistry,
  registryEpoch: 1n,
  pools: selectedMintOraclePools.selectedPools,
  priceExponent: -6,
  baseDecimals: 9,
  quoteDecimals: 6,
  anchorPolicyHash: Buffer.alloc(32, 91),
  nativeTierAExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
  allowUnverifiedPools: "unsafe-unverified-test-fixture",
} as const;
assert.throws(
  () => buildMintOracleCreationPlan({ ...mintOracleCreationArgs, priceExponent: 20 }),
  /InvalidMintOraclePriceExponent/,
);
const mintOracleCreationPlan = buildMintOracleCreationPlan(mintOracleCreationArgs);
assert.equal(mintOracleCreationPlan.sourcingPlanArgs.minCoverageRatioBps, 9_000);
assert.throws(
  () =>
    buildMintOracleCreationPlan({
      mintAddress: mintOracleBaseMint,
      defaultQuoteMintAddress: MIMIR_MAINNET_USDC_MINT,
      cluster: "mainnet",
      payer: testPublicKey(52),
      authority: mintOracleAuthority,
      registry: mintOracleRegistry,
      registryEpoch: 1n,
      pools: selectedMintOraclePools.selectedPools,
      priceExponent: -6,
      baseDecimals: 9,
      quoteDecimals: 6,
      anchorPolicyHash: Buffer.alloc(32, 91),
      allowUnverifiedPools: "unsafe-unverified-test-fixture",
    }),
  /UnverifiedMintOraclePoolGraph/,
);
const mintOracleInjectedCreationPlan = buildMintOracleCreationPlan({
  mintAddress: mintOracleBaseMint,
  defaultQuoteMintAddress: mintOracleQuoteMint,
  cluster: "localnet",
  namespace: "runtime-injected",
  payer: testPublicKey(52),
  authority: mintOracleAuthority,
  registry: mintOracleRegistry,
  registryEpoch: 1n,
  pools: selectedMintOraclePools.selectedPools,
  priceExponent: -6,
  baseDecimals: 9,
  quoteDecimals: 6,
  anchorPolicyHash: Buffer.alloc(32, 91),
  nativeTierAExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
  allowUnverifiedPools: "unsafe-unverified-test-fixture",
});
const mintOracleNamespacedLocalnetFeedId = deriveMintPairFeedId({
  mintAddress: mintOracleBaseMint,
  quoteMintAddress: mintOracleQuoteMint,
  cluster: "localnet",
  namespace: "runtime-injected",
});
assert.equal(
  mintOracleInjectedCreationPlan.accounts.feedIdHex,
  mintOracleNamespacedLocalnetFeedId.toString("hex"),
);
assert.equal(
  Buffer.from(mintOracleInjectedCreationPlan.feedConfigArgs.feedId).toString("hex"),
  mintOracleNamespacedLocalnetFeedId.toString("hex"),
);
assert.notEqual(
  mintOracleInjectedCreationPlan.accounts.feedIdHex,
  localnetMintOracleFeedId.toString("hex"),
);
const mintOracleRevisionInjectedCreationPlan = buildMintOracleCreationPlan({
  mintAddress: mintOracleBaseMint,
  defaultQuoteMintAddress: mintOracleQuoteMint,
  cluster: "localnet",
  payer: testPublicKey(52),
  authority: mintOracleAuthority,
  registry: mintOracleRegistry,
  registryEpoch: 1n,
  pools: selectedMintOraclePools.selectedPools,
  priceExponent: -6,
  baseDecimals: 9,
  quoteDecimals: 6,
  anchorPolicyHash: Buffer.alloc(32, 91),
  nativeTierAExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
  allowUnverifiedPools: "unsafe-unverified-test-fixture",
  sourceSetRevision: 7n,
});
assert.ok(
  mintOracleRevisionInjectedCreationPlan.sourceConfigArgs.every(
    (source) => source.sourceConfigRevision === 1n && source.sourceSetRevision === 7n,
  ),
);
const sameFamilyCpmmCreationPlan = buildMintOracleCreationPlan({
  mintAddress: mintOracleBaseMint,
  defaultQuoteMintAddress: mintOracleQuoteMint,
  cluster: "localnet",
  payer: testPublicKey(52),
  authority: mintOracleAuthority,
  registry: mintOracleRegistry,
  registryEpoch: 1n,
  pools: [0, 1, 2].map((index) => ({
    family: "raydium-cpmm" as const,
    poolOrMarket: testPublicKey(80 + index * 4),
    baseVault: testPublicKey(81 + index * 4),
    quoteVault: testPublicKey(82 + index * 4),
    vaultAuthority: testPublicKey(83 + index * 4),
    tvlUsd: 10_000 - index,
    sourceIndex: index,
  })),
  priceExponent: -6,
  baseDecimals: 9,
  quoteDecimals: 6,
  anchorPolicyHash: Buffer.alloc(32, 91),
  allowUnverifiedPools: "unsafe-unverified-test-fixture",
});
assert.equal(sameFamilyCpmmCreationPlan.sourcingPlanArgs.minSources, 3);
assert.equal(sameFamilyCpmmCreationPlan.sourcingPlanArgs.minVenues, 1);
assert.equal(sameFamilyCpmmCreationPlan.sourcingPlanArgs.minCorrelationGroups, 1);
assert.throws(
  () =>
    buildMintOracleCreationPlan({
      mintAddress: mintOracleBaseMint,
      defaultQuoteMintAddress: mintOracleQuoteMint,
      cluster: "localnet",
      payer: testPublicKey(52),
      authority: mintOracleAuthority,
      registry: mintOracleRegistry,
      registryEpoch: 1n,
      pools: sameFamilyCpmmCreationPlan.sourceConfigArgs.map((_source, index) => ({
        family: "raydium-cpmm" as const,
        poolOrMarket: testPublicKey(100 + index * 4),
        baseVault: testPublicKey(101 + index * 4),
        quoteVault: testPublicKey(102 + index * 4),
        vaultAuthority: testPublicKey(103 + index * 4),
        sourceIndex: index,
      })),
      priceExponent: -6,
      baseDecimals: 9,
      quoteDecimals: 6,
      minVenues: 3,
      anchorPolicyHash: Buffer.alloc(32, 91),
      allowUnverifiedPools: "unsafe-unverified-test-fixture",
    }),
  /InvalidMintOracleDerivedPlanThreshold/,
);
assert.throws(
  () =>
    buildMintOracleCreationPlan({
      mintAddress: mintOracleBaseMint,
      defaultQuoteMintAddress: mintOracleQuoteMint,
      cluster: "localnet",
      payer: testPublicKey(52),
      authority: mintOracleAuthority,
      registry: testPublicKey(53),
      registryEpoch: 1n,
      pools: selectedMintOraclePools.selectedPools,
      priceExponent: -6,
      baseDecimals: 9,
      quoteDecimals: 6,
      anchorPolicyHash: Buffer.alloc(32, 91),
      nativeTierAExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
      allowUnverifiedPools: "unsafe-unverified-test-fixture",
    }),
  /InvalidMintOracleRegistry/,
);
assert.equal(
  mintOracleCreationPlan.instructions.length,
  selectedMintOraclePools.selectedPools.length + 3,
);
assert.equal(mintOracleCreationPlan.instructions[1]?.data[0], 61);
assert.equal(mintOracleCreationPlan.instructions[1]?.data.length, 1 + CREATE_FEED_CONFIG_WITH_ADMIN_V1_LEN);
const mintOracleCollateralFeedId = deriveMintPairFeedId({
  mintAddress: mintOracleBaseMint,
  quoteMintAddress: mintOracleQuoteMint,
  cluster: "localnet",
});
const [mintOracleFeedCollateralLock] = findFeedCollateralLockPda(
  mintOracleCollateralFeedId,
);
const mintOracleCollateralCreationPlan = buildMintOracleCreationPlan({
  mintAddress: mintOracleBaseMint,
  defaultQuoteMintAddress: mintOracleQuoteMint,
  cluster: "localnet",
  payer: testPublicKey(52),
  authority: mintOracleAuthority,
  registry: mintOracleRegistry,
  registryEpoch: 1n,
  pools: selectedMintOraclePools.selectedPools,
  priceExponent: -6,
  baseDecimals: 9,
  quoteDecimals: 6,
  anchorPolicyHash: Buffer.alloc(32, 91),
  nativeTierAExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
  allowUnverifiedPools: "unsafe-unverified-test-fixture",
  creationCollateral: {
    creatorCollateralTokenAccount: testPublicKey(53),
    collateralMint: MIMIR_MAINNET_COLA_MINT,
  },
});
const mintOracleCollateralCreateIx =
  mintOracleCollateralCreationPlan.instructions[1];
assert.equal(mintOracleCollateralCreateIx?.data[0], 61);
assert.equal(mintOracleCollateralCreateIx?.keys.length, 11);
assert.equal(
  mintOracleCollateralCreateIx?.keys[7]?.pubkey.equals(
    mintOracleCollateralCreationPlan.accounts.feedCollateralLock,
  ),
  true,
);
await assert.rejects(
  () =>
    discoverMintOraclePoolsForMint({
      discoveryProvider: {
        async discoverMintOraclePools() {
          return [];
        },
      },
      cluster: "mainnet",
      mintAddress: mintOracleBaseMint,
      quoteMintAddress: OLD_DEVNET_USDC_MINT,
    }),
  /UnsupportedMintOracleQuoteMint/,
);
assert.equal(mintOracleCreationPlan.sourceConfigArgs.length, 3);
assert.ok(
  mintOracleCreationPlan.sourceConfigArgs.every(
    (source) => source.sourceConfigRevision === 1n && source.sourceSetRevision === 1n,
  ),
);
assert.ok(
  mintOracleCreationPlan.sourceConfigArgs.every(
    (source) => source.maxSourceWeightBps === Math.ceil(10_000 / 3),
  ),
);
assert.equal(mintOracleCreationPlan.sourcingPlanArgs.adapterMask, mintOracleAdapterMask);
assert.equal(mintOracleCreationPlan.feedConfigArgs.riskTier, RiskTier.TierA);
assert.equal(mintOracleCreationPlan.sourcingPlanArgs.riskTier, RiskTier.TierA);
assert.deepEqual(
  Buffer.from(mintOracleCreationPlan.sourcingPlanArgs.nativeExceptionHash),
  Buffer.from(TEST_NATIVE_EXCEPTION_HASH),
);
const mintOracleBucketResolved = mintOracleClient.resolveAccounts({
  mintAddress: mintOracleBaseMint,
  bucketStartSlot: 510n,
});
const mintOracleBucketRefreshTwapInstruction =
  createRefreshFeedTwapFromBucketsInstruction({
    feedTwap: mintOracleBucketResolved.feedTwap,
    sourcingPlan: mintOracleBucketResolved.sourcingPlan,
    feedBuckets: [mintOracleBucketResolved.feedBucket!],
    refresh: {
      feedId: mintOracleFeedId,
      twapVersion: TEST_TWAP_VERSION,
      maxObservationAgeSlots: 5,
      minSourceCount: mintOracleBucketResolved.sourceAccounts.length,
      shortWindowBucketCount: 1,
      mediumWindowBucketCount: 1,
      longWindowBucketCount: 1,
      bucketSpanSlots: 5,
      expectedEndBucketStartSlot: 510n,
      expectedPrevRevision: 1n,
      expectedNewRevision: 2n,
    },
  });
const mintOracleConsumerInstruction = new TransactionInstruction({
  programId: SystemProgram.programId,
  keys: [
    {
      pubkey: mintOracleResolved.feedSnapshot,
      isSigner: false,
      isWritable: false,
    },
  ],
  data: Buffer.alloc(0),
});
const mintOracleRefreshAndReadPlan = mintOracleClient.buildRefreshAndReadPlan({
  mintAddress: mintOracleBaseMint,
  bucketStartSlot: 512n,
  snapshotPolicy: {
    ...defaultTestSnapshotPolicy(),
    expectedFeedId: mintOracleFeedId,
  },
  feePayer: mintOracleAuthority,
  fusedRefresh: {
    maxObservationAgeSlots: 32,
    maxTwapAgeSlots: 5,
    expectedPrevTwapRevision: 1n,
    expectedPrevSnapshotRevision: 0n,
  },
  consumerInstruction: mintOracleConsumerInstruction,
  requireRevisionBinding: false,
});
assert.equal(mintOracleRefreshAndReadPlan.instructionCount, 3);
assert.equal(
  mintOracleRefreshAndReadPlan.instructions[0]?.data[0],
  REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_TAG,
);
assert.equal(mintOracleRefreshAndReadPlan.instructions[1]?.data[0], VERIFY_SNAPSHOT_TAG);
assert.equal(
  mintOracleRefreshAndReadPlan.verifyInstruction,
  mintOracleRefreshAndReadPlan.instructions[1],
);
assert.equal(
  mintOracleRefreshAndReadPlan.instructions[2],
  mintOracleConsumerInstruction,
);
const alternateMintOracleProgramId = testPublicKey(246);
const alternateMintOracleClient = createMintOracleClient({
  defaultQuoteMintAddress: mintOracleQuoteMint,
  cluster: "localnet",
  sourceIndices: [0, 1, 2],
  programId: alternateMintOracleProgramId,
});
const alternateMintOracleResolved = alternateMintOracleClient.resolveAccounts({
  mintAddress: mintOracleBaseMint,
  bucketStartSlot: 512n,
});
const alternateMintOracleAuditedConsumerInstruction = new TransactionInstruction({
  programId: testPublicKey(247),
  keys: [
    {
      pubkey: testPublicKey(248),
      isSigner: false,
      isWritable: true,
    },
    {
      pubkey: alternateMintOracleResolved.feedSnapshot,
      isSigner: false,
      isWritable: false,
    },
    {
      pubkey: alternateMintOracleResolved.feedTwap,
      isSigner: false,
      isWritable: false,
    },
  ],
  data: Buffer.from([21, 22, 23]),
});
const alternateMintOracleAuditedPlan =
  alternateMintOracleClient.buildRefreshAndReadPlan({
    mintAddress: mintOracleBaseMint,
    bucketStartSlot: 512n,
    snapshotPolicy: {
      ...defaultTestSnapshotPolicy(),
      expectedFeedId: mintOracleFeedId,
      expectedSnapshotRevision: 1n,
      expectedTwapRevision: 2n,
    },
    feePayer: mintOracleAuthority,
    fusedRefresh: {
      maxObservationAgeSlots: 32,
      maxTwapAgeSlots: 5,
      expectedPrevTwapRevision: 1n,
      expectedPrevSnapshotRevision: 0n,
    },
    consumerInstruction: alternateMintOracleAuditedConsumerInstruction,
    auditedDirectRead: {
      auditId: "mint-oracle-custom-program-direct-read",
      consumerProgramId: alternateMintOracleAuditedConsumerInstruction.programId,
      requiresTwapRead: true,
    },
    requireRevisionBinding: true,
  });
assert.equal(alternateMintOracleAuditedPlan.instructionCount, 2);
assert.equal(
  alternateMintOracleAuditedPlan.instructions[0]?.programId.equals(
    alternateMintOracleProgramId,
  ),
  true,
);
assert.equal(
  alternateMintOracleAuditedPlan.instructions[1],
  alternateMintOracleAuditedConsumerInstruction,
);
const mintOracleLiveRegistryPlan = mintOracleClient.buildRefreshAndReadPlan({
  mintAddress: mintOracleBaseMint,
  bucketStartSlot: 512n,
  snapshotPolicy: {
    ...defaultTestSnapshotPolicy(),
    expectedFeedId: mintOracleFeedId,
    flags: defaultTestSnapshotPolicy().flags | VerifyFlags.RequireLiveRegistry,
  },
  feePayer: mintOracleAuthority,
  fusedRefresh: {
    maxObservationAgeSlots: 32,
    maxTwapAgeSlots: 5,
    expectedPrevTwapRevision: 1n,
    expectedPrevSnapshotRevision: 0n,
  },
  consumerInstruction: mintOracleConsumerInstruction,
  requireRevisionBinding: false,
});
assert.equal(mintOracleLiveRegistryPlan.instructionCount, 3);
assert.equal(mintOracleLiveRegistryPlan.instructions[1]?.data[0], VERIFY_SNAPSHOT_TAG);
assert.equal(
  mintOracleLiveRegistryPlan.refreshInstructions[0]?.keys[2]?.pubkey.equals(
    mintOracleRegistry,
  ),
  true,
);
const runtimeNamespacedFeedId = mintOracleClient.deriveFeedId({
  mintAddress: mintOracleBaseMint,
  namespace: "runtime-injected",
});
const runtimeNamespacedAccounts = mintOracleClient.resolveAccounts({
  mintAddress: mintOracleBaseMint,
  namespace: "runtime-injected",
  bucketStartSlot: 512n,
  oracleParityReportHash: Buffer.alloc(32, 90),
});
const runtimeNamespacedConsumerInstruction = new TransactionInstruction({
  programId: SystemProgram.programId,
  keys: [
    {
      pubkey: runtimeNamespacedAccounts.feedSnapshot,
      isSigner: false,
      isWritable: false,
    },
  ],
  data: Buffer.alloc(0),
});
const mintOracleInjectedFeedIdPlan = mintOracleClient.buildRefreshAndReadPlan({
  mintAddress: mintOracleBaseMint,
  namespace: "runtime-injected",
  bucketStartSlot: 512n,
  snapshotPolicy: {
    ...defaultTestSnapshotPolicy(),
    expectedFeedId: runtimeNamespacedFeedId,
  },
  feePayer: mintOracleAuthority,
  fusedRefresh: {
    maxObservationAgeSlots: 32,
    maxTwapAgeSlots: 5,
    expectedPrevTwapRevision: 1n,
    expectedPrevSnapshotRevision: 0n,
  },
  consumerInstruction: runtimeNamespacedConsumerInstruction,
  requireRevisionBinding: false,
});
assert.equal(
  mintOracleInjectedFeedIdPlan.accounts.feedIdHex,
  runtimeNamespacedFeedId.toString("hex"),
);
assert.notEqual(
  mintOracleInjectedFeedIdPlan.accounts.feedIdHex,
  mintOracleFeedId.toString("hex"),
);
const mintOracleInjectedRegistryPlan = mintOracleClient.buildRefreshAndReadPlan({
  mintAddress: mintOracleBaseMint,
  bucketStartSlot: 512n,
  snapshotPolicy: {
    ...defaultTestSnapshotPolicy(),
    expectedFeedId: mintOracleFeedId,
  },
  feePayer: mintOracleAuthority,
  fusedRefresh: {
    registry: testPublicKey(232),
    maxObservationAgeSlots: 32,
    maxTwapAgeSlots: 5,
    expectedPrevTwapRevision: 1n,
    expectedPrevSnapshotRevision: 0n,
  },
  consumerInstruction: mintOracleConsumerInstruction,
  requireRevisionBinding: false,
} as Parameters<typeof mintOracleClient.buildRefreshAndReadPlan>[0] & {
  fusedRefresh: Parameters<typeof mintOracleClient.buildRefreshAndReadPlan>[0]["fusedRefresh"] & {
    registry: PublicKey;
  };
});
assert.equal(
  mintOracleInjectedRegistryPlan.refreshInstructions[0]?.keys[2]?.pubkey.equals(
    mintOracleRegistry,
  ),
  true,
);
assert.throws(
  () =>
    mintOracleClient.buildRefreshAndReadPlan({
      mintAddress: mintOracleBaseMint,
      bucketStartSlot: 512n,
      snapshotPolicy: {
        ...defaultTestSnapshotPolicy(),
        expectedFeedId: mintOracleFeedId,
      },
      consumerInstruction: mintOracleConsumerInstruction,
      requireRevisionBinding: false,
    }),
  /MissingMintOracleAtomicRefreshInstruction/,
);
assert.throws(
  () =>
    mintOracleClient.buildRefreshAndReadPlan({
      mintAddress: mintOracleBaseMint,
      bucketStartSlot: 512n,
      snapshotPolicy: {
        ...defaultTestSnapshotPolicy(),
        expectedFeedId: mintOracleFeedId,
      },
      refreshInstructions: [],
      consumerInstruction: mintOracleConsumerInstruction,
      requireRevisionBinding: false,
    }),
  /MissingMintOracleAtomicRefreshInstruction/,
);
const mintOracleFusedRefreshInstruction =
  createRefreshFeedTwapFromRingsAndSnapshotInstruction({
    snapshot: mintOracleResolved.feedSnapshot,
    feedConfig: mintOracleResolved.feedConfig,
    registry: mintOracleRegistry,
    sourcingPlan: mintOracleResolved.sourcingPlan,
    feedTwap: mintOracleResolved.feedTwap,
    sourceConfigs: mintOracleResolved.sourceAccounts.map(
      (source) => source.sourceConfig,
    ),
    sourceRings: mintOracleResolved.sourceAccounts.map(
      (source) => source.sourceRing,
    ),
    refresh: {
      twapPolicy: {
        expectedFeedId: mintOracleFeedId,
        twapVersion: TEST_TWAP_VERSION,
        maxObservationAgeSlots: 32,
        minSourceCount: mintOracleResolved.sourceAccounts.length,
        expectedPrevRevision: 1n,
        expectedNewRevision: 2n,
      },
      maxTwapAgeSlots: 5,
      expectedPrevSnapshotRevision: 0n,
      expectedNewSnapshotRevision: 1n,
      sourceCount: mintOracleResolved.sourceAccounts.length,
    },
  });
const mintOracleRawPoolRefreshInstructions = mintOracleResolved.sourceAccounts.map(
  (source, index) =>
    createRefreshSourceRingFromCpmmInstruction({
      payer: mintOracleAuthority,
      sourceRing: source.sourceRing,
      sourceConfig: source.sourceConfig,
      feedConfig: mintOracleResolved.feedConfig,
      sourcingPlan: mintOracleResolved.sourcingPlan,
      baseVault: testPublicKey(229 + index * 3),
      quoteVault: testPublicKey(230 + index * 3),
      poolOrMarket: testPublicKey(231 + index * 3),
      ammConfig: testPublicKey(328 + index),
      refresh: {
        feedId: mintOracleFeedId,
        sourceIndex: source.sourceIndex,
        ringVersion: TEST_RING_VERSION,
        minSlotGap: 0,
        expectedSourceConfigRevision: 1n,
        expectedSourceSetRevision: 1n,
        expectedPrevNewestSlot: BigInt(index),
        expectedPlanHash: TEST_PLAN_HASH,
      },
    }),
);
const mintOracleRawPoolRefreshAndReadPlan =
  mintOracleClient.buildRefreshAndReadPlan({
    mintAddress: mintOracleBaseMint,
    bucketStartSlot: 512n,
    snapshotPolicy: {
      ...defaultTestSnapshotPolicy(),
      expectedFeedId: mintOracleFeedId,
    },
    refreshInstructions: [
      ...mintOracleRawPoolRefreshInstructions,
      mintOracleFusedRefreshInstruction,
    ],
    consumerInstruction: mintOracleConsumerInstruction,
    requireRevisionBinding: false,
  });
assert.equal(
  mintOracleRawPoolRefreshAndReadPlan.instructions.length,
  mintOracleRawPoolRefreshInstructions.length + 3,
);
assert.deepEqual(
  mintOracleRawPoolRefreshAndReadPlan.instructions.slice(
    0,
    mintOracleRawPoolRefreshInstructions.length,
  ),
  mintOracleRawPoolRefreshInstructions,
);
assert.equal(
  mintOracleRawPoolRefreshAndReadPlan.instructions[
    mintOracleRawPoolRefreshInstructions.length
  ],
  mintOracleFusedRefreshInstruction,
);
assert.equal(
  mintOracleRawPoolRefreshAndReadPlan.instructions[
    mintOracleRawPoolRefreshInstructions.length + 1
  ]?.data[0],
  VERIFY_SNAPSHOT_TAG,
);
assert.throws(
  () =>
    mintOracleClient.buildRefreshAndReadPlan({
      mintAddress: mintOracleBaseMint,
      bucketStartSlot: 512n,
      snapshotPolicy: {
        ...defaultTestSnapshotPolicy(),
        expectedFeedId: mintOracleFeedId,
      },
      refreshInstructions: [
        mintOracleRawPoolRefreshInstructions[0]!,
        mintOracleFusedRefreshInstruction,
      ],
      consumerInstruction: mintOracleConsumerInstruction,
      requireRevisionBinding: false,
    }),
  /InvalidMintOracleRefreshInstruction/,
);
assert.ok(mintOracleRefreshAndReadPlan.accountKeyCount >= 3);
assert.equal(mintOracleRefreshAndReadPlan.transactionEncoding, "v0+alt");
assert.ok(mintOracleRefreshAndReadPlan.v0AltLookupAddresses.length >= 3);
const mintOracleFusedRefreshAndReadPlan =
  mintOracleClient.buildRefreshAndReadPlan({
    mintAddress: mintOracleBaseMint,
    bucketStartSlot: 512n,
    snapshotPolicy: {
      ...defaultTestSnapshotPolicy(),
      expectedFeedId: mintOracleFeedId,
    },
    refreshInstructions: [mintOracleFusedRefreshInstruction],
    consumerInstruction: mintOracleConsumerInstruction,
    requireRevisionBinding: false,
  });
assert.equal(
  mintOracleFusedRefreshAndReadPlan.instructions[0],
  mintOracleFusedRefreshInstruction,
  );
assert.equal(mintOracleFusedRefreshAndReadPlan.transactionEncoding, "v0+alt");
const mintOracleDirectSource = mintOracleResolved.sourceAccounts[0]!;
const mintOracleDirectRefreshInstruction =
  createRefreshCpmmSourceAndFeedTwapInstruction({
    payer: mintOracleAuthority,
    sourceRing: mintOracleDirectSource.sourceRing,
    feedTwap: mintOracleResolved.feedTwap,
    sourceConfig: mintOracleDirectSource.sourceConfig,
    feedConfig: mintOracleResolved.feedConfig,
    sourcingPlan: mintOracleResolved.sourcingPlan,
    baseVault: testPublicKey(226),
    quoteVault: testPublicKey(227),
    poolOrMarket: testPublicKey(228),
    ammConfig: testPublicKey(229),
    refresh: {
      feedId: mintOracleFeedId,
      sourceIndex: mintOracleDirectSource.sourceIndex,
      ringVersion: TEST_RING_VERSION,
      minSlotGap: 1,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 0n,
      expectedPlanHash: TEST_PLAN_HASH,
    },
    policy: {
      ...defaultTestRefreshTwapPolicy(),
      expectedFeedId: mintOracleFeedId,
      expectedPrevRevision: 1n,
      expectedNewRevision: 2n,
    },
  });
assert.throws(
  () =>
    mintOracleClient.buildRefreshAndReadPlan({
      mintAddress: mintOracleBaseMint,
      bucketStartSlot: 512n,
      snapshotPolicy: {
        ...defaultTestSnapshotPolicy(),
        expectedFeedId: mintOracleFeedId,
      },
      refreshInstructions: [mintOracleDirectRefreshInstruction],
      consumerInstruction: mintOracleConsumerInstruction,
      requireRevisionBinding: false,
    }),
  /InvalidMintOracleRefreshInstruction/,
);
assert.throws(
  () =>
    mintOracleClient.buildRefreshAndReadPlan({
      mintAddress: mintOracleBaseMint,
      quoteMintAddress: testPublicKey(244),
      bucketStartSlot: 512n,
      snapshotPolicy: {
        ...defaultTestSnapshotPolicy(),
        expectedFeedId: mintOracleFeedId,
      },
      refreshInstructions: [mintOracleFusedRefreshInstruction],
      consumerInstruction: mintOracleConsumerInstruction,
      requireRevisionBinding: false,
    }),
  /UnsupportedMintOracleQuoteMint/,
);
const mintOracleV0AltLookupPlan = collectV0AltLookupAddresses({
  instructions: mintOracleRefreshAndReadPlan.instructions,
  feePayer: mintOracleAuthority,
});
assert.deepEqual(
  mintOracleRefreshAndReadPlan.v0AltLookupAddresses.map((pubkey) =>
    pubkey.toBase58(),
  ),
  mintOracleV0AltLookupPlan.lookupAddresses.map((pubkey) => pubkey.toBase58()),
);
const mintOracleV0AltLookupTable = createSyntheticAddressLookupTable({
  key: testPublicKey(240),
  authority: mintOracleAuthority,
  addresses: mintOracleRefreshAndReadPlan.v0AltLookupAddresses,
});
const mintOracleV0AltProfile = profileMimirV0AltTransaction({
  feePayer: mintOracleAuthority,
  instructions: mintOracleRefreshAndReadPlan.instructions,
  lookupTables: [mintOracleV0AltLookupTable],
});
const mintOracleV0NoAltProfile = profileMimirV0AltTransaction({
  feePayer: mintOracleAuthority,
  instructions: mintOracleRefreshAndReadPlan.instructions,
  lookupTables: [],
  requireAddressLookupTable: false,
});
assert.equal(mintOracleV0AltProfile.error, null);
assert.equal(mintOracleV0AltProfile.usesAddressLookupTable, true);
assert.equal(mintOracleV0AltProfile.fitsPacketLimit, true);
const mintOracleV0AltTransaction = buildMimirV0AltTransaction({
  feePayer: mintOracleAuthority,
  recentBlockhash: "11111111111111111111111111111111",
  instructions: mintOracleRefreshAndReadPlan.instructions,
  lookupTables: [mintOracleV0AltLookupTable],
});
assert.equal(
  mintOracleV0AltTransaction.profile.serializedBytes,
  mintOracleV0AltProfile.serializedBytes,
);
assert.throws(
  () =>
    buildMimirV0AltTransaction({
      feePayer: mintOracleAuthority,
      recentBlockhash: "11111111111111111111111111111111",
      instructions: mintOracleRefreshAndReadPlan.instructions,
      lookupTables: [],
    }),
  /MissingAddressLookupTable/,
);
const mintOracleRefreshAndReadTx =
  buildMintOracleRefreshAndReadTransaction({
    defaultQuoteMintAddress: mintOracleQuoteMint,
    cluster: "localnet",
    mintAddress: mintOracleBaseMint,
    sourceIndices: [0, 1, 2],
    bucketStartSlot: 512n,
    snapshotPolicy: {
      ...defaultTestSnapshotPolicy(),
      expectedFeedId: mintOracleFeedId,
    },
    fusedRefresh: {
      maxObservationAgeSlots: 32,
      maxTwapAgeSlots: 5,
      expectedPrevTwapRevision: 1n,
      expectedPrevSnapshotRevision: 0n,
    },
    consumerInstruction: mintOracleConsumerInstruction,
    requireRevisionBinding: false,
    feePayer: mintOracleAuthority,
    recentBlockhash: "11111111111111111111111111111111",
    lookupTables: [mintOracleV0AltLookupTable],
  });
assert.equal(
  mintOracleRefreshAndReadTx.transactionEncoding,
  mintOracleV0NoAltProfile.fitsPacketLimit ? "v0" : "v0+alt",
);
assert.equal(
  mintOracleRefreshAndReadTx.profile.usesAddressLookupTable,
  !mintOracleV0NoAltProfile.fitsPacketLimit,
);
assert.equal(
  mintOracleRefreshAndReadTx.profile.serializedBytes,
  mintOracleV0NoAltProfile.fitsPacketLimit
    ? mintOracleV0NoAltProfile.serializedBytes
    : mintOracleV0AltProfile.serializedBytes,
);
assert.throws(
  () =>
    buildMintOracleRefreshAndReadTransaction({
      defaultQuoteMintAddress: mintOracleQuoteMint,
      cluster: "localnet",
      mintAddress: mintOracleBaseMint,
      sourceIndices: [0, 1, 2],
      bucketStartSlot: 512n,
      snapshotPolicy: {
        ...defaultTestSnapshotPolicy(),
        expectedFeedId: mintOracleFeedId,
      },
      consumerInstruction: mintOracleConsumerInstruction,
      requireRevisionBinding: false,
      feePayer: mintOracleAuthority,
      recentBlockhash: "11111111111111111111111111111111",
      lookupTables: [mintOracleV0AltLookupTable],
    }),
  /MissingMintOracleAtomicRefreshInstruction/,
);
if (mintOracleV0NoAltProfile.fitsPacketLimit) {
  const noAltMintOracleRefreshAndReadTx =
    buildMintOracleRefreshAndReadTransaction({
      defaultQuoteMintAddress: mintOracleQuoteMint,
      cluster: "localnet",
      mintAddress: mintOracleBaseMint,
      sourceIndices: [0, 1, 2],
      bucketStartSlot: 512n,
      snapshotPolicy: {
        ...defaultTestSnapshotPolicy(),
        expectedFeedId: mintOracleFeedId,
      },
      fusedRefresh: {
        maxObservationAgeSlots: 32,
        maxTwapAgeSlots: 5,
        expectedPrevTwapRevision: 1n,
        expectedPrevSnapshotRevision: 0n,
      },
      consumerInstruction: mintOracleConsumerInstruction,
      requireRevisionBinding: false,
      feePayer: mintOracleAuthority,
      recentBlockhash: "11111111111111111111111111111111",
      lookupTables: [],
    });
  assert.equal(noAltMintOracleRefreshAndReadTx.transactionEncoding, "v0");
  assert.equal(noAltMintOracleRefreshAndReadTx.profile.usesAddressLookupTable, false);
} else {
  assert.throws(
    () =>
      buildMintOracleRefreshAndReadTransaction({
        defaultQuoteMintAddress: mintOracleQuoteMint,
        cluster: "localnet",
        mintAddress: mintOracleBaseMint,
        sourceIndices: [0, 1, 2],
        bucketStartSlot: 512n,
        snapshotPolicy: {
          ...defaultTestSnapshotPolicy(),
          expectedFeedId: mintOracleFeedId,
        },
        fusedRefresh: {
          maxObservationAgeSlots: 32,
          maxTwapAgeSlots: 5,
          expectedPrevTwapRevision: 1n,
          expectedPrevSnapshotRevision: 0n,
        },
        consumerInstruction: mintOracleConsumerInstruction,
        requireRevisionBinding: false,
        feePayer: mintOracleAuthority,
        recentBlockhash: "11111111111111111111111111111111",
        lookupTables: [],
      }),
    /no address lookup table is available/,
  );
}

function writeTestU64(data: Buffer, offset: number, value: bigint): void {
  data.writeBigUInt64LE(value, offset);
}

function writeTestU128(data: Buffer, offset: number, value: bigint): void {
  data.writeBigUInt64LE(value & TEST_U64_MASK, offset);
  data.writeBigUInt64LE(value >> 64n, offset + 8);
}

function readTestU128(data: Buffer, offset: number): bigint {
  return data.readBigUInt64LE(offset) | (data.readBigUInt64LE(offset + 8) << 64n);
}

function buildTestSplMintAccount(decimals: number): AccountInfo<Buffer> {
  const data = Buffer.alloc(82);
  data[44] = decimals;
  data[45] = 1;
  return {
    data,
    executable: false,
    lamports: 1,
    owner: SPL_TOKEN_PROGRAM_ID,
    rentEpoch: 0,
  };
}

function buildTestPumpSwapMintAccount(
  decimals: number,
  tokenProgram: PublicKey,
  mint: PublicKey,
): AccountInfo<Buffer> {
  const account = buildTestSplMintAccount(decimals);
  account.data.writeBigUInt64LE(1_000_000_000n, 36);
  if (!tokenProgram.equals(SPL_TOKEN_2022_PROGRAM_ID)) {
    return { ...account, owner: tokenProgram };
  }
  const data = Buffer.alloc(414);
  account.data.copy(data);
  data[165] = 1;
  data.writeUInt16LE(18, 166);
  data.writeUInt16LE(64, 168);
  mint.toBuffer().copy(data, 202);
  data.writeUInt16LE(19, 234);
  data.writeUInt16LE(176, 236);
  mint.toBuffer().copy(data, 270);
  let cursor = 302;
  for (const value of [Buffer.from("Pump"), Buffer.from("PUMP"), Buffer.alloc(88, 0x61)]) {
    data.writeUInt32LE(value.length, cursor);
    cursor += 4;
    value.copy(data, cursor);
    cursor += value.length;
  }
  data.writeUInt32LE(0, cursor);
  return { ...account, data, owner: tokenProgram };
}

function buildTestSplVaultAccount(args: {
  mint: PublicKey;
  owner: PublicKey;
  amount: bigint;
}): AccountInfo<Buffer> {
  const data = Buffer.alloc(165);
  args.mint.toBuffer().copy(data, 0);
  args.owner.toBuffer().copy(data, 32);
  data.writeBigUInt64LE(args.amount, 64);
  data[108] = 1;
  return {
    data,
    executable: false,
    lamports: 1,
    owner: SPL_TOKEN_PROGRAM_ID,
    rentEpoch: 0,
  };
}

function buildTestPumpSwapVaultAccount(args: {
  mint: PublicKey;
  owner: PublicKey;
  amount: bigint;
  tokenProgram: PublicKey;
}): AccountInfo<Buffer> {
  const account = buildTestSplVaultAccount(args);
  if (!args.tokenProgram.equals(SPL_TOKEN_2022_PROGRAM_ID)) {
    return { ...account, owner: args.tokenProgram };
  }
  const data = Buffer.alloc(170);
  account.data.copy(data);
  data[165] = 2;
  data.writeUInt16LE(7, 166);
  data.writeUInt16LE(0, 168);
  return { ...account, data, owner: args.tokenProgram };
}

function buildTestPumpSwapPoolAccount(args: {
  baseMint: PublicKey;
  quoteMint: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  bump: number;
  index: number;
  creator: PublicKey;
  lpMint: PublicKey;
  dataLength?: 300 | 301;
}): AccountInfo<Buffer> {
  const data = Buffer.alloc(args.dataLength ?? 300);
  Buffer.from("f19a6d0411b16dbc", "hex").copy(data, 0);
  data[8] = args.bump;
  data.writeUInt16LE(args.index, 9);
  args.creator.toBuffer().copy(data, 11);
  args.baseMint.toBuffer().copy(data, 43);
  args.quoteMint.toBuffer().copy(data, 75);
  args.lpMint.toBuffer().copy(data, 107);
  args.baseVault.toBuffer().copy(data, 139);
  args.quoteVault.toBuffer().copy(data, 171);
  data.writeBigUInt64LE(1n, 203);
  data[243] = 0;
  data[244] = 0;
  return {
    data,
    executable: false,
    lamports: 1,
    owner: PUMPSWAP_PROGRAM_ID,
    rentEpoch: 0,
  };
}

function buildTestRaydiumCpmmPoolAccount(args: {
  baseMint: PublicKey;
  quoteMint: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  observationKey?: PublicKey;
  programId?: PublicKey;
}): AccountInfo<Buffer> {
  const data = Buffer.alloc(637);
  RAYDIUM_CPMM_POOL_STATE_DISCRIMINATOR.copy(data, 0);
  args.baseVault.toBuffer().copy(data, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_VAULT);
  args.quoteVault.toBuffer().copy(data, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_VAULT);
  args.baseMint.toBuffer().copy(data, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_MINT);
  args.quoteMint.toBuffer().copy(data, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_MINT);
  SPL_TOKEN_PROGRAM_ID.toBuffer().copy(
    data,
    RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_PROGRAM,
  );
  SPL_TOKEN_PROGRAM_ID.toBuffer().copy(
    data,
    RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_PROGRAM,
  );
  (args.observationKey ?? testPublicKey(219))
    .toBuffer()
    .copy(data, RAYDIUM_CPMM_POOL_OBSERVATION_KEY_OFFSET);
  data[329] = 0;
  data[RAYDIUM_CPMM_POOL_OFFSET_MINT_0_DECIMALS] = 9;
  data[RAYDIUM_CPMM_POOL_OFFSET_MINT_1_DECIMALS] = 6;
  data.writeBigUInt64LE(0n, 373);
  return {
    data,
    executable: false,
    lamports: 1,
    owner: args.programId ?? RAYDIUM_CPMM_MAINNET_PROGRAM_ID,
    rentEpoch: 0,
  };
}

function buildTestPythPriceAccountData(args?: {
  priceComponent?: bigint;
  confidenceComponent?: bigint;
  status?: number;
  publishSlot?: bigint;
  numComponentPrices?: number;
  numQuoters?: number;
}): Buffer {
  const componentCount = args?.numComponentPrices ?? 5;
  const data = Buffer.alloc(
    PYTH_PRICE_ACCOUNT_MIN_SIZE +
      componentCount * PYTH_PRICE_COMPONENT_SIZE,
  );
  data.writeUInt32LE(PYTH_PRICE_ACCOUNT_MAGIC, 0);
  data.writeUInt32LE(PYTH_PRICE_ACCOUNT_VERSION, 4);
  data.writeUInt32LE(PYTH_PRICE_ACCOUNT_TYPE, 8);
  data.writeUInt32LE(data.length, 12);
  data.writeUInt32LE(PYTH_PRICE_TYPE_PRICE, 16);
  data.writeInt32LE(-6, 20);
  data.writeUInt32LE(componentCount, 24);
  data.writeUInt32LE(args?.numQuoters ?? componentCount, 28);
  data.writeBigUInt64LE(TEST_SNAPSHOT_SLOT, 32);
  data.writeBigUInt64LE(TEST_SNAPSHOT_SLOT + 1n, 40);
  data.writeUInt8(3, 104);
  data.writeInt32LE(7, 108);
  Buffer.alloc(32, 70).copy(data, 112);
  data.writeBigUInt64LE(TEST_SNAPSHOT_SLOT - 1n, 176);
  data.writeBigInt64LE(args?.priceComponent ?? 100_000n, 184);
  data.writeBigUInt64LE(args?.confidenceComponent ?? 80n, 192);
  data.writeBigInt64LE(1_700_000_000n, 200);
  data.writeBigInt64LE(args?.priceComponent ?? 100_000n, 208);
  data.writeBigUInt64LE(args?.confidenceComponent ?? 80n, 216);
  data.writeUInt32LE(args?.status ?? PYTH_PRICE_STATUS_TRADING, 224);
  data.writeUInt32LE(0, 228);
  data.writeBigUInt64LE(args?.publishSlot ?? TEST_SNAPSHOT_SLOT, 232);
  return data;
}

function buildTestPythPriceUpdateV2AccountData(args?: {
  feedId?: Buffer;
  price?: bigint;
  confidence?: bigint;
  exponent?: number;
  publishTime?: bigint;
  previousPublishTime?: bigint;
  emaPrice?: bigint;
  emaConfidence?: bigint;
  postedSlot?: bigint;
  verificationLevel?: { kind: "full" } | { kind: "partial"; numSignatures: number };
}): Buffer {
  const data = Buffer.alloc(PYTH_PRICE_UPDATE_V2_ACCOUNT_LEN);
  PYTH_PRICE_UPDATE_V2_ACCOUNT_DISCRIMINATOR.copy(data, 0);
  Buffer.alloc(32, 71).copy(data, 8);
  const verificationLevel = args?.verificationLevel ?? { kind: "full" };
  let messageOffset: number;
  if (verificationLevel.kind === "full") {
    data.writeUInt8(1, 40);
    messageOffset = 41;
  } else {
    data.writeUInt8(0, 40);
    data.writeUInt8(verificationLevel.numSignatures, 41);
    messageOffset = 42;
  }
  Buffer.from(args?.feedId ?? TEST_FEED_ID).copy(data, messageOffset);
  data.writeBigInt64LE(args?.price ?? 10_000_000_000n, messageOffset + 32);
  data.writeBigUInt64LE(args?.confidence ?? 8_000_000n, messageOffset + 40);
  data.writeInt32LE(args?.exponent ?? -8, messageOffset + 48);
  data.writeBigInt64LE(args?.publishTime ?? 1_700_000_000n, messageOffset + 52);
  data.writeBigInt64LE(
    args?.previousPublishTime ?? 1_699_999_999n,
    messageOffset + 60,
  );
  data.writeBigInt64LE(args?.emaPrice ?? 9_999_000_000n, messageOffset + 68);
  data.writeBigUInt64LE(
    args?.emaConfidence ?? 7_000_000n,
    messageOffset + 76,
  );
  data.writeBigUInt64LE(args?.postedSlot ?? TEST_SNAPSHOT_SLOT, messageOffset + 84);
  return data;
}

assert.equal(UNKNOWN_CORRELATED_DOMAIN, 0xffff);
assert.equal(Q64, 18_446_744_073_709_551_616n);

const cpmmBounds10 = cpmmZeroFeeImmediateUnwindBounds(
  1_000_000_000n,
  1_000_000_000n,
  10,
);
assert.equal(cpmmBounds10.capitalRequiredUpQuote, 499_875n);
assert.equal(cpmmBounds10.capitalRequiredDownQuote, 500_375n);
assert.equal(cpmmBounds10.capitalRequiredFloor, 499_875n);
assert.equal(cpmmBounds10.economicLossFloor, 0n);
const cpmmBounds50 = cpmmZeroFeeImmediateUnwindBounds(
  1_000_000_000n,
  1_000_000_000n,
  50,
);
assert.equal(cpmmBounds50.capitalRequiredUpQuote, 2_496_882n);
assert.equal(cpmmBounds50.capitalRequiredDownQuote, 2_509_414n);
assert.equal(cpmmBounds50.capitalRequiredFloor, 2_496_882n);
const cpmmBounds100 = cpmmZeroFeeImmediateUnwindBounds(
  1_000_000_000n,
  1_000_000_000n,
  100,
);
assert.equal(cpmmBounds100.capitalRequiredUpQuote, 4_987_562n);
assert.equal(cpmmBounds100.capitalRequiredDownQuote, 5_037_815n);
assert.equal(cpmmBounds100.capitalRequiredFloor, 4_987_562n);
assert.throws(
  () => cpmmZeroFeeImmediateUnwindBounds(0n, 1_000_000_000n, 10),
  /InvalidAccountData/,
);
assert.throws(
  () => cpmmZeroFeeImmediateUnwindBounds(1_000_000_000n, 1_000_000_000n, 25),
  /UnsupportedBps/,
);
assert.throws(
  () => cpmmZeroFeeImmediateUnwindBounds(1n, (1n << 128n) - 1n, 10),
  /ArithmeticOverflow/,
);
function testCpmmVerificationFixture(
  cluster: "mainnet" | "localnet",
) {
  const baseMint = testPublicKey(211);
  const quoteMint = MIMIR_MAINNET_USDC_MINT;
  const authority = testPublicKey(213);
  const pool = testPublicKey(214);
  const baseVault = testPublicKey(215);
  const quoteVault = testPublicKey(216);
  const programId = RAYDIUM_CPMM_MAINNET_PROGRAM_ID;
  const accounts = new Map<string, AccountInfo<Buffer>>([
    [baseMint.toBase58(), buildTestSplMintAccount(6)],
    [quoteMint.toBase58(), buildTestSplMintAccount(6)],
    [
      pool.toBase58(),
      buildTestRaydiumCpmmPoolAccount({
        baseMint,
        quoteMint,
        baseVault,
        quoteVault,
        programId,
      }),
    ],
    [
      baseVault.toBase58(),
      buildTestSplVaultAccount({
        mint: baseMint,
        owner: authority,
        amount: 1_000_000_000n,
      }),
    ],
    [
      quoteVault.toBase58(),
      buildTestSplVaultAccount({
        mint: quoteMint,
        owner: authority,
        amount: 1_000_000_000n,
      }),
    ],
  ]);
  const verify = () => verifyMintOraclePoolsWithRpc({
    connection: {
      async getSlot() {
        return 7;
      },
      async getMultipleAccountsInfo(pubkeys: readonly PublicKey[]) {
        return pubkeys.map((pubkey) => accounts.get(pubkey.toBase58()) ?? null);
      },
    } as unknown as Parameters<typeof verifyMintOraclePoolsWithRpc>[0]["connection"],
    cluster,
    mintAddress: baseMint,
    quoteMintAddress: quoteMint,
    currentUnixTimestamp: 1,
    pools: [{
      family: "raydium-cpmm" as const,
      poolOrMarket: pool,
      baseVault,
      quoteVault,
      vaultAuthority: authority,
      baseDecimals: 6,
      quoteDecimals: 6,
      minLiquidityNative: 999n,
      minDepthTo50BpsNative: 777n,
    }],
  });
  return { accounts, baseMint, quoteMint, pool, baseVault, quoteVault, verify };
}

const verifiedCpmmPools = await testCpmmVerificationFixture("mainnet").verify();
assert.equal(verifiedCpmmPools.length, 1);
assert.equal(verifiedCpmmPools[0]?.minLiquidityNative, 1_000_000_000n);
assert.equal(
  verifiedCpmmPools[0]?.minDepthTo50BpsNative,
  cpmmBounds50.capitalRequiredFloor,
);
assert.equal(
  verifiedCpmmPools[0]!.minDepthTo50BpsNative < 1_000_000_000n / 200n,
  true,
);
for (const cluster of ["mainnet", "localnet"] as const) {
  const [verified] = await testCpmmVerificationFixture(cluster).verify();
  assert.equal(verified?.programId?.toString(), RAYDIUM_CPMM_MAINNET_PROGRAM_ID.toString());
  assert.equal(verified?.minLiquidityNative, 1_000_000_000n);
  assert.equal(verified?.minDepthTo50BpsNative, cpmmBounds50.capitalRequiredFloor);
}

async function assertCpmmVerifierRejects(
  mutate: (fixture: ReturnType<typeof testCpmmVerificationFixture>) => void,
): Promise<void> {
  const fixture = testCpmmVerificationFixture("localnet");
  mutate(fixture);
  await assert.rejects(fixture.verify, /UnverifiedMintOraclePoolGraph/);
}

await assertCpmmVerifierRejects((fixture) => {
  const account = fixture.accounts.get(fixture.pool.toBase58())!;
  fixture.accounts.set(fixture.pool.toBase58(), { ...account, owner: SystemProgram.programId });
});
await assertCpmmVerifierRejects((fixture) => {
  testPublicKey(217).toBuffer().copy(
    fixture.accounts.get(fixture.pool.toBase58())!.data,
    RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_MINT,
  );
});
await assertCpmmVerifierRejects((fixture) => {
  testPublicKey(218).toBuffer().copy(
    fixture.accounts.get(fixture.pool.toBase58())!.data,
    RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_VAULT,
  );
});
await assertCpmmVerifierRejects((fixture) => {
  fixture.accounts.get(fixture.pool.toBase58())!.data[329] = 4;
});

function testPumpSwapVerificationFixture(
  baseTokenProgram: PublicKey,
  dataLength: 300 | 301,
) {
  const baseMint = testPublicKey(dataLength === 300 ? 220 : 221);
  const quoteMint = MIMIR_SOL_MINT;
  const creator = testPublicKey(dataLength === 300 ? 222 : 223);
  const index = 0;
  const [pool, bump] = PublicKey.findProgramAddressSync([
    Buffer.from("pool"),
    Buffer.from([index, 0]),
    creator.toBuffer(),
    baseMint.toBuffer(),
    quoteMint.toBuffer(),
  ], PUMPSWAP_PROGRAM_ID);
  const [lpMint] = PublicKey.findProgramAddressSync([
    Buffer.from("pool_lp_mint"),
    pool.toBuffer(),
  ], PUMPSWAP_PROGRAM_ID);
  const baseVault = testPublicKey(dataLength === 300 ? 224 : 225);
  const quoteVault = testPublicKey(dataLength === 300 ? 226 : 227);
  const accounts = new Map<string, AccountInfo<Buffer>>([
    [baseMint.toBase58(), buildTestPumpSwapMintAccount(6, baseTokenProgram, baseMint)],
    [quoteMint.toBase58(), buildTestPumpSwapMintAccount(9, SPL_TOKEN_PROGRAM_ID, quoteMint)],
    [
      pool.toBase58(),
      buildTestPumpSwapPoolAccount({
        baseMint,
        quoteMint,
        baseVault,
        quoteVault,
        bump,
        index,
        creator,
        lpMint,
        dataLength,
      }),
    ],
    [
      baseVault.toBase58(),
      buildTestPumpSwapVaultAccount({
        mint: baseMint,
        owner: pool,
        amount: 2_000_000_000n,
        tokenProgram: baseTokenProgram,
      }),
    ],
    [
      quoteVault.toBase58(),
      buildTestPumpSwapVaultAccount({
        mint: quoteMint,
        owner: pool,
        amount: 3_000_000_000n,
        tokenProgram: SPL_TOKEN_PROGRAM_ID,
      }),
    ],
  ]);
  const verify = (cluster: "mainnet" | "localnet" = "localnet") => verifyMintOraclePoolsWithRpc({
    connection: {
      async getSlot() {
        return 7;
      },
      async getMultipleAccountsInfo(pubkeys: readonly PublicKey[]) {
        return pubkeys.map((pubkey) => accounts.get(pubkey.toBase58()) ?? null);
      },
    } as unknown as Parameters<typeof verifyMintOraclePoolsWithRpc>[0]["connection"],
    cluster,
    mintAddress: baseMint,
    quoteMintAddress: quoteMint,
    currentUnixTimestamp: 1,
    pools: [{
      family: "pumpswap" as const,
      poolOrMarket: pool,
      baseVault,
      quoteVault,
      vaultAuthority: pool,
      sourceIndex: 0,
      baseDecimals: 6,
      quoteDecimals: 9,
    }],
  });
  return { accounts, baseMint, quoteMint, pool, baseVault, quoteVault, verify };
}

const pumpSwapSplFixture = testPumpSwapVerificationFixture(SPL_TOKEN_PROGRAM_ID, 300);
const [verifiedPumpSwapSpl] = await pumpSwapSplFixture.verify();
assert.ok(verifiedPumpSwapSpl);
assert.equal(verifiedPumpSwapSpl.tokenProgram?.toString(), SPL_TOKEN_PROGRAM_ID.toString());
assert.equal(verifiedPumpSwapSpl.vaultAuthority?.toString(), pumpSwapSplFixture.pool.toString());

const pumpSwapToken2022Fixture = testPumpSwapVerificationFixture(
  SPL_TOKEN_2022_PROGRAM_ID,
  301,
);
const [verifiedPumpSwapToken2022] = await pumpSwapToken2022Fixture.verify();
assert.ok(verifiedPumpSwapToken2022);
assert.equal((await pumpSwapToken2022Fixture.verify("mainnet")).length, 1);
assert.equal((await pumpSwapToken2022Fixture.verify("localnet")).length, 1);
assert.equal(
  pumpSwapToken2022Fixture.accounts.get(pumpSwapToken2022Fixture.baseMint.toBase58())!.data.length,
  414,
);
assert.equal(
  pumpSwapToken2022Fixture.accounts.get(pumpSwapToken2022Fixture.baseVault.toBase58())!.data.length,
  170,
);
assert.equal(
  verifiedPumpSwapToken2022.tokenProgram?.toString(),
  SPL_TOKEN_2022_PROGRAM_ID.toString(),
);

const badPumpSwapToken2022Mint = testPumpSwapVerificationFixture(
  SPL_TOKEN_2022_PROGRAM_ID,
  301,
);
badPumpSwapToken2022Mint.accounts.get(
  badPumpSwapToken2022Mint.baseMint.toBase58(),
)!.data[202] ^= 0xff;
await assert.rejects(
  badPumpSwapToken2022Mint.verify,
  /UnverifiedMintOracleMintMetadata/,
);
const badPumpSwapToken2022Vault = testPumpSwapVerificationFixture(
  SPL_TOKEN_2022_PROGRAM_ID,
  301,
);
badPumpSwapToken2022Vault.accounts.get(
  badPumpSwapToken2022Vault.baseVault.toBase58(),
)!.data[166] = 8;
await assert.rejects(
  badPumpSwapToken2022Vault.verify,
  /UnverifiedMintOraclePoolGraph/,
);

async function assertPumpSwapVerifierRejects(
  mutate: (fixture: ReturnType<typeof testPumpSwapVerificationFixture>) => void,
): Promise<void> {
  const fixture = testPumpSwapVerificationFixture(SPL_TOKEN_PROGRAM_ID, 300);
  mutate(fixture);
  await assert.rejects(fixture.verify, /UnverifiedMintOraclePoolGraph/);
}

await assertPumpSwapVerifierRejects((fixture) => {
  const account = fixture.accounts.get(fixture.pool.toBase58())!;
  fixture.accounts.set(fixture.pool.toBase58(), { ...account, owner: SystemProgram.programId });
});
await assertPumpSwapVerifierRejects((fixture) => {
  const account = fixture.accounts.get(fixture.pool.toBase58())!;
  fixture.accounts.set(fixture.pool.toBase58(), { ...account, data: account.data.subarray(0, 299) });
});
await assertPumpSwapVerifierRejects((fixture) => {
  fixture.accounts.get(fixture.pool.toBase58())!.data[0] ^= 0xff;
});
await assertPumpSwapVerifierRejects((fixture) => {
  testPublicKey(228).toBuffer().copy(
    fixture.accounts.get(fixture.pool.toBase58())!.data,
    43,
  );
});
await assertPumpSwapVerifierRejects((fixture) => {
  testPublicKey(229).toBuffer().copy(
    fixture.accounts.get(fixture.baseVault.toBase58())!.data,
    32,
  );
});
await assertPumpSwapVerifierRejects((fixture) => {
  fixture.accounts.get(fixture.baseVault.toBase58())!.data[76] = 1;
});
await assertPumpSwapVerifierRejects((fixture) => {
  fixture.accounts.get(fixture.pool.toBase58())!.data[8] ^= 1;
});
await assertPumpSwapVerifierRejects((fixture) => {
  fixture.accounts.get(fixture.pool.toBase58())!.data[107] ^= 1;
});
await assertPumpSwapVerifierRejects((fixture) => {
  fixture.accounts.get(fixture.pool.toBase58())!.data.fill(0, 203, 211);
});
await assertPumpSwapVerifierRejects((fixture) => {
  fixture.accounts.get(fixture.pool.toBase58())!.data[243] = 1;
});
await assertPumpSwapVerifierRejects((fixture) => {
  fixture.accounts.get(fixture.pool.toBase58())!.data[261] = 1;
});

const pumpSwapFeedId = deriveMintPairFeedId({
  mintAddress: pumpSwapToken2022Fixture.baseMint,
  quoteMintAddress: pumpSwapToken2022Fixture.quoteMint,
  cluster: "localnet",
  allowPoolQuoteMint: true,
});
const [pumpSwapSourceConfig] = buildMintOracleSourceConfigArgs({
  feedId: pumpSwapFeedId,
  baseMint: pumpSwapToken2022Fixture.baseMint,
  quoteMint: pumpSwapToken2022Fixture.quoteMint,
  pools: [verifiedPumpSwapToken2022],
  cluster: "localnet",
});
assert.ok(pumpSwapSourceConfig);
assert.equal(pumpSwapSourceConfig.adapterType, SourceAdapterType.PumpSwap);
assert.equal(
  Buffer.from(pumpSwapSourceConfig.programId).equals(PUMPSWAP_PROGRAM_ID.toBuffer()),
  true,
);
assert.equal(
  Buffer.from(pumpSwapSourceConfig.tokenProgram).equals(
    SPL_TOKEN_2022_PROGRAM_ID.toBuffer(),
  ),
  true,
);
assert.equal(
  Buffer.from(pumpSwapSourceConfig.vaultAuthority).equals(
    pumpSwapToken2022Fixture.pool.toBuffer(),
  ),
  true,
);
assert.equal(adapterMaskForSourceFamilies(["pumpswap"]), 1n << 6n);

const [pumpSwapSourceConfigAddress] = findSourceConfigPda(pumpSwapFeedId, 0);
const pumpSwapHashInput = {
  sourceConfigAddress: pumpSwapSourceConfigAddress,
  sourceConfig: {
    ...pumpSwapSourceConfig,
    baseMint: pumpSwapToken2022Fixture.baseMint.toBuffer(),
    quoteMint: pumpSwapToken2022Fixture.quoteMint.toBuffer(),
  },
};
const pumpSwapHash = computePumpSwapSourceAccountsHash(pumpSwapHashInput);
const [pumpSwapGlobalConfig] = PublicKey.findProgramAddressSync(
  [Buffer.from("global_config")],
  PUMPSWAP_PROGRAM_ID,
);
const [pumpSwapFeeConfig] = PublicKey.findProgramAddressSync(
  [Buffer.from("fee_config"), PUMPSWAP_PROGRAM_ID.toBuffer()],
  PUMPSWAP_FEE_PROGRAM_ID,
);
const independentPumpSwapHash = createHash("sha256")
  .update(Buffer.from("MIMIR_PUMPSWAP_ACCOUNTS_V1"))
  .update(pumpSwapFeedId)
  .update(Buffer.from([0, SourceAdapterType.PumpSwap]))
  .update(Buffer.from([0, 0]))
  .update(Buffer.from([SourceDirection.QuotePerBase]))
  .update(pumpSwapSourceConfigAddress.toBuffer())
  .update(PUMPSWAP_PROGRAM_ID.toBuffer())
  .update(pumpSwapToken2022Fixture.pool.toBuffer())
  .update(pumpSwapToken2022Fixture.baseMint.toBuffer())
  .update(pumpSwapToken2022Fixture.quoteMint.toBuffer())
  .update(pumpSwapToken2022Fixture.baseVault.toBuffer())
  .update(pumpSwapToken2022Fixture.quoteVault.toBuffer())
  .update(pumpSwapGlobalConfig.toBuffer())
  .update(pumpSwapFeeConfig.toBuffer())
  .update(SPL_TOKEN_2022_PROGRAM_ID.toBuffer())
  .update(SPL_TOKEN_PROGRAM_ID.toBuffer())
  .update(pumpSwapToken2022Fixture.pool.toBuffer())
  .digest();
assert.deepEqual(pumpSwapHash, independentPumpSwapHash);
assert.deepEqual(
  computeMintOracleAccountsHash({
    sourceConfigArgs: [pumpSwapSourceConfig],
    pools: [verifiedPumpSwapToken2022],
    baseMint: pumpSwapToken2022Fixture.baseMint,
    quoteMint: pumpSwapToken2022Fixture.quoteMint,
    cluster: "localnet",
  }),
  pumpSwapHash,
);
assert.throws(
  () => buildMintOracleSourceConfigArgs({
    feedId: pumpSwapFeedId,
    baseMint: pumpSwapToken2022Fixture.baseMint,
    quoteMint: pumpSwapToken2022Fixture.quoteMint,
    pools: [verifiedPumpSwapToken2022, verifiedPumpSwapSpl],
    cluster: "localnet",
  }),
  /PumpSwapRequiresSingleSelectedSource/,
);
const pumpSwapCreationPlan = buildMintOracleCreationPlan({
  mintAddress: pumpSwapToken2022Fixture.baseMint,
  defaultQuoteMintAddress: pumpSwapToken2022Fixture.quoteMint,
  cluster: "localnet",
  payer: testPublicKey(230),
  authority: testPublicKey(231),
  registry: findOracleRegistryPda(0)[0],
  registryEpoch: 1n,
  pools: [verifiedPumpSwapToken2022],
  priceExponent: -9,
  baseDecimals: 6,
  quoteDecimals: 9,
  anchorPolicyHash: Buffer.alloc(32, 91),
});
assert.equal(pumpSwapCreationPlan.sourceConfigArgs.length, 1);
assert.equal(
  pumpSwapCreationPlan.sourceConfigArgs[0]!.adapterType,
  SourceAdapterType.PumpSwap,
);
assert.equal(meteoraDlmmPriceFromIdX64(0, 10), Q64);
assert.equal(meteoraDlmmPriceFromIdX64(1, 10), 18_465_190_817_783_261_167n);
assert.equal(meteoraDlmmPriceFromIdX64(-1, 10), 18_428_315_757_951_600_016n);
assert.throws(() => meteoraDlmmPriceFromIdX64(0x80000, 10), /ArithmeticOverflow/);
assert.throws(
  () => meteoraDlmmPriceFromIdX64(-0x8000_0000, 10),
  /ArithmeticOverflow/,
);
assert.throws(
  () => meteoraDlmmPriceFromIdX64(1, 0x1_0000),
  /InvalidMeteoraDlmmPriceInput/,
);
const sqrtFiveX64 = 5n * Q64;
const rawTwentyFiveX64 = squareQ64ToX64(sqrtFiveX64);
assert.equal(rawTwentyFiveX64, 461_168_601_842_738_790_400n);
assert.equal(normalizedDirectQ64PriceX64(rawTwentyFiveX64, 6, 6), rawTwentyFiveX64);
assert.equal(normalizedInverseQ64PriceX64(rawTwentyFiveX64, 6, 6), 737_869_762_948_382_064n);
assert.equal(normalizedDirectQ64PriceX64(Q64, 6, 9), 18_446_744_073_709_551n);
assert.equal(normalizedDirectQ64PriceX64(Q64, 9, 6), 18_446_744_073_709_551_616_000n);
assert.equal(
  normalizedInverseQ64PriceX64(meteoraDlmmPriceFromIdX64(1, 10), 9, 6),
  18_428_315_757_951_600_016_598n,
);
assert.equal(
  normalizedCpmmPriceX64(
    2_000_000n,
    50_000_000n,
    6,
    6,
    SourceDirection.QuotePerBase,
  ),
  rawTwentyFiveX64,
);
assert.equal(
  normalizedCpmmPriceX64(
    2_000_000n,
    50_000_000n,
    6,
    6,
    SourceDirection.BasePerQuote,
  ),
  737_869_762_948_382_064n,
);
assert.throws(() => squareQ64ToX64(1n << 128n), /ArithmeticOverflow/);
assert.throws(() => normalizedDirectQ64PriceX64(0n, 6, 6), /InvalidAccountData/);
assert.throws(() => normalizedDirectQ64PriceX64(Q64, 19, 6), /InvalidExponent/);
assert.throws(
  () => normalizedCpmmPriceX64(1n, 1n, 6, 6, 99),
  /InvalidSourceConfig/,
);
const nativeTwapFeedConfig = decodeFeedConfigHeader(buildTestFeedConfigHeader());
const nativeTwapSourceConfig = decodeSourceConfigHeader(
  buildTestCpmmSourceConfigHeader(),
);
const nativeTwapObservationState = testPublicKey(218);
function buildNativeTwapObservationFixture(params: {
  timestamps: readonly bigint[];
  lastUpdateTimestamp: bigint;
  observationIndex?: number;
}): Buffer {
  const data = Buffer.alloc(RAYDIUM_CPMM_OBSERVATION_STATE_LEN);
  RAYDIUM_CPMM_OBSERVATION_STATE_DISCRIMINATOR.copy(data, 0);
  data[RAYDIUM_CPMM_OBSERVATION_STATE_INITIALIZED_OFFSET] = 1;
  data.writeUInt16LE(
    params.observationIndex ?? params.timestamps.length - 1,
    RAYDIUM_CPMM_OBSERVATION_STATE_INDEX_OFFSET,
  );
  Buffer.from(nativeTwapSourceConfig.poolOrMarket).copy(
    data,
    RAYDIUM_CPMM_OBSERVATION_STATE_POOL_ID_OFFSET,
  );
  params.timestamps.forEach((timestamp, index) => {
    const offset =
      RAYDIUM_CPMM_OBSERVATION_STATE_OBSERVATIONS_OFFSET +
      index * RAYDIUM_CPMM_OBSERVATION_STATE_OBSERVATION_LEN;
    data.writeBigUInt64LE(timestamp, offset);
    data.writeBigUInt64LE(BigInt(index + 1), offset + 8);
    data.writeBigUInt64LE(BigInt(index + 11), offset + 24);
  });
  data.writeBigUInt64LE(
    params.lastUpdateTimestamp,
    RAYDIUM_CPMM_OBSERVATION_STATE_LAST_UPDATE_TIMESTAMP_OFFSET,
  );
  return data;
}

const coldNativeTwapObservation = buildNativeTwapObservationFixture({
  timestamps: [1n, 120n],
  lastUpdateTimestamp: 120n,
});
assert.throws(
  () =>
    extractRaydiumCpmmNativeTwapObservationSample({
      observationState: coldNativeTwapObservation,
      observationStateAddress: nativeTwapObservationState.toBuffer(),
      expectedPoolState: nativeTwapSourceConfig.poolOrMarket,
      windowSecs: 120n,
    }),
  (error: unknown) =>
    error instanceof RaydiumCpmmNativeTwapWindowWarmingError &&
    error.message === "InvalidTwapState" &&
    error.observedSpanSecs === 119n &&
    error.requiredWindowSecs === 120n,
);

assert.throws(
  () =>
    extractRaydiumCpmmNativeTwapObservationSample({
      observationState: coldNativeTwapObservation,
      observationStateAddress: nativeTwapObservationState.toBuffer(),
      expectedPoolState: nativeTwapSourceConfig.poolOrMarket,
      windowSecs: 120n,
      currentTimestamp: 1_000n,
      maxNativeLastUpdateAgeSecs: 60n,
    }),
  (error: unknown) =>
    error instanceof RaydiumCpmmNativeTwapWindowWarmingError &&
    error.message === "InvalidTwapState" &&
    error.observedSpanSecs === 119n &&
    error.requiredWindowSecs === 120n,
  "canonical cold history remains typed even when last update is old",
);

assert.throws(
  () =>
    extractRaydiumCpmmNativeTwapObservationSample({
      observationState: coldNativeTwapObservation,
      observationStateAddress: nativeTwapObservationState.toBuffer(),
      expectedPoolState: nativeTwapSourceConfig.poolOrMarket,
      windowSecs: 120n,
      currentTimestamp: 119n,
      maxNativeLastUpdateAgeSecs: 60n,
    }),
  (error: unknown) =>
    error instanceof Error &&
    !(error instanceof RaydiumCpmmNativeTwapWindowWarmingError) &&
    error.message === "StaleSourceActivity",
  "future last update remains terminal before cold-window classification",
);

for (const invalidCase of [
  {
    label: "non-positive window",
    data: coldNativeTwapObservation,
    windowSecs: 0n,
  },
  {
    label: "future observation",
    data: buildNativeTwapObservationFixture({
      timestamps: [1n, 121n],
      lastUpdateTimestamp: 120n,
    }),
    windowSecs: 120n,
  },
  {
    label: "non-monotonic observations",
    data: buildNativeTwapObservationFixture({
      timestamps: [100n, 90n],
      lastUpdateTimestamp: 120n,
    }),
    windowSecs: 120n,
  },
] as const) {
  assert.throws(
    () =>
      extractRaydiumCpmmNativeTwapObservationSample({
        observationState: invalidCase.data,
        observationStateAddress: nativeTwapObservationState.toBuffer(),
        expectedPoolState: nativeTwapSourceConfig.poolOrMarket,
        windowSecs: invalidCase.windowSecs,
      }),
    (error: unknown) =>
      error instanceof Error &&
      !(error instanceof RaydiumCpmmNativeTwapWindowWarmingError) &&
      error.message === "InvalidTwapState",
    invalidCase.label,
  );
}

const validNativeTwapObservation = buildNativeTwapObservationFixture({
  timestamps: [1n, 121n],
  lastUpdateTimestamp: 121n,
});
const extractedNativeTwapSample = extractRaydiumCpmmNativeTwapObservationSample({
  observationState: validNativeTwapObservation,
  observationStateAddress: nativeTwapObservationState.toBuffer(),
  expectedPoolState: nativeTwapSourceConfig.poolOrMarket,
  windowSecs: 120n,
});
assert.equal(extractedNativeTwapSample.oldTimestamp, 1n);
assert.equal(extractedNativeTwapSample.newTimestamp, 121n);

const projectedNativeTwapObservation = Buffer.from(
  projectRaydiumCpmmObservationAfterCrank({
    observationData: buildNativeTwapObservationFixture({
      timestamps: [100n],
      lastUpdateTimestamp: 100n,
    }),
    currentUnixTs: 115n,
    token0PriceX32: 2n,
    token1PriceX32: 3n,
  }),
);
assert.equal(
  projectedNativeTwapObservation.readUInt16LE(
    RAYDIUM_CPMM_OBSERVATION_STATE_INDEX_OFFSET,
  ),
  1,
);
const projectedObservationOffset =
  RAYDIUM_CPMM_OBSERVATION_STATE_OBSERVATIONS_OFFSET +
  RAYDIUM_CPMM_OBSERVATION_STATE_OBSERVATION_LEN;
assert.equal(
  projectedNativeTwapObservation.readBigUInt64LE(projectedObservationOffset),
  115n,
);
assert.equal(
  projectedNativeTwapObservation.readBigUInt64LE(projectedObservationOffset + 8),
  31n,
);
assert.equal(
  projectedNativeTwapObservation.readBigUInt64LE(projectedObservationOffset + 24),
  56n,
);
assert.equal(
  projectedNativeTwapObservation.readBigUInt64LE(
    RAYDIUM_CPMM_OBSERVATION_STATE_LAST_UPDATE_TIMESTAMP_OFFSET,
  ),
  115n,
);
const nativeTwapPool = buildTestRaydiumCpmmPoolAccount({
  baseMint: new PublicKey(nativeTwapSourceConfig.baseMint),
  quoteMint: new PublicKey(nativeTwapSourceConfig.quoteMint),
  baseVault: new PublicKey(nativeTwapSourceConfig.baseVault),
  quoteVault: new PublicKey(nativeTwapSourceConfig.quoteVault),
  observationKey: nativeTwapObservationState,
}).data;
const nativeTwapSample = {
  observationState: nativeTwapObservationState.toBuffer(),
  oldTimestamp: 1n,
  newTimestamp: 121n,
  lastUpdateTimestamp: 121n,
  oldCumulativeToken0PriceX32: 1n << 32n,
  newCumulativeToken0PriceX32: 121n << 32n,
  oldCumulativeToken1PriceX32: 2n << 32n,
  newCumulativeToken1PriceX32: 122n << 32n,
};
assert.equal(
  computeRaydiumCpmmNativeTwapPriceX64ForFeed({
    poolStateAddress: nativeTwapSourceConfig.poolOrMarket,
    poolStateData: nativeTwapPool,
    sourceConfig: nativeTwapSourceConfig,
    feedConfig: nativeTwapFeedConfig,
    direction: nativeTwapSourceConfig.direction,
    sample: nativeTwapSample,
  }) > 0n,
  true,
);
assert.throws(
  () =>
    computeRaydiumCpmmNativeTwapPriceX64ForFeed({
      poolStateAddress: testPublicKey(250).toBuffer(),
      poolStateData: nativeTwapPool,
      sourceConfig: nativeTwapSourceConfig,
      feedConfig: nativeTwapFeedConfig,
      direction: nativeTwapSourceConfig.direction,
      sample: nativeTwapSample,
    }),
  /InvalidSourceConfig/,
);
assert.throws(
  () =>
    computeRaydiumCpmmNativeTwapPriceX64ForFeed({
      poolStateAddress: nativeTwapSourceConfig.poolOrMarket,
      poolStateData: nativeTwapPool,
      sourceConfig: nativeTwapSourceConfig,
      feedConfig: nativeTwapFeedConfig,
      direction: nativeTwapSourceConfig.direction,
      sample: {
        ...nativeTwapSample,
        observationState: testPublicKey(251).toBuffer(),
      },
    }),
  /InvalidRaydiumCpmmObservationState/,
);

const nativeDlmmFeedConfig = decodeFeedConfigHeader(buildTestFeedConfigHeader());
const nativeDlmmSourceConfig = decodeSourceConfigHeader(buildTestMeteoraDlmmSourceConfigHeader());
const nativeDlmmPoolAddress = new PublicKey(nativeDlmmSourceConfig.poolOrMarket);
const canonicalNativeDlmmObservationStatePda = PublicKey.findProgramAddressSync(
  [Buffer.from("oracle"), nativeDlmmPoolAddress.toBuffer()], METEORA_DLMM_PROGRAM_ID,
);
const nativeDlmmObservationStatePda = findMeteoraDlmmObservationStatePda(nativeDlmmPoolAddress);
assert.deepEqual(
  [nativeDlmmObservationStatePda[0].toBase58(), nativeDlmmObservationStatePda[1]],
  [canonicalNativeDlmmObservationStatePda[0].toBase58(), canonicalNativeDlmmObservationStatePda[1]],
);
const repeatedNativeDlmmObservationStatePda = findMeteoraDlmmObservationStatePda(nativeDlmmPoolAddress);
assert.deepEqual(
  [repeatedNativeDlmmObservationStatePda[0].toBase58(), repeatedNativeDlmmObservationStatePda[1]],
  [nativeDlmmObservationStatePda[0].toBase58(), nativeDlmmObservationStatePda[1]],
);
const nativeDlmmOracleDiscriminator = Uint8Array.of(139, 194, 131, 179, 140, 179, 229, 244);
function buildNativeDlmmOracle(params: {
  oldUpdated?: bigint;
  newUpdated?: bigint;
  oldCumulative?: bigint;
  newCumulative?: bigint;
} = {}): Uint8Array {
  const oldUpdated = params.oldUpdated ?? 1n;
  const newUpdated = params.newUpdated ?? 121n;
  const data = new Uint8Array(96);
  data.set(nativeDlmmOracleDiscriminator);
  const view = new DataView(data.buffer);
  view.setBigUint64(8, 1n, true);
  view.setBigUint64(16, 2n, true);
  view.setBigUint64(24, 2n, true);
  const writeSample = (index: number, cumulative: bigint, timestamp: bigint) => {
    const offset = 32 + index * 32;
    const encoded = cumulative < 0n ? (1n << 128n) + cumulative : cumulative;
    view.setBigUint64(offset, encoded & ((1n << 64n) - 1n), true);
    view.setBigUint64(offset + 8, encoded >> 64n, true);
    view.setBigUint64(offset + 16, timestamp, true);
    view.setBigUint64(offset + 24, timestamp, true);
  };
  writeSample(0, params.oldCumulative ?? 0n, oldUpdated);
  writeSample(1, params.newCumulative ?? 120n, newUpdated);
  return data;
}
function buildNativeDlmmPool(reverse = false): Uint8Array {
  const data = new Uint8Array(904);
  data.set([33, 11, 49, 98, 181, 101, 177, 13]);
  data.set(new Uint8Array(32).fill(73), 552);
  new DataView(data.buffer).setUint16(80, 10, true);
  data.set(reverse ? nativeDlmmSourceConfig.quoteMint : nativeDlmmSourceConfig.baseMint, 88);
  data.set(reverse ? nativeDlmmSourceConfig.baseMint : nativeDlmmSourceConfig.quoteMint, 120);
  data.set(reverse ? nativeDlmmSourceConfig.quoteVault : nativeDlmmSourceConfig.baseVault, 152);
  data.set(reverse ? nativeDlmmSourceConfig.baseVault : nativeDlmmSourceConfig.quoteVault, 184);
  return data;
}
assert.equal(METEORA_DLMM_NATIVE_TWAP_MIN_WINDOW_SECS, 120);
assert.equal(METEORA_DLMM_NATIVE_TWAP_MAX_LAST_UPDATE_AGE_SECS, 60);
const nativeDlmmPool = buildNativeDlmmPool();
const copiedNativeDlmmObservationKey = readMeteoraDlmmPoolObservationKey(nativeDlmmPool);
assert.deepEqual(copiedNativeDlmmObservationKey, new Uint8Array(32).fill(73));
copiedNativeDlmmObservationKey.fill(0);
assert.deepEqual(nativeDlmmPool.subarray(552, 584), new Uint8Array(32).fill(73));
assert.throws(() => readMeteoraDlmmPoolObservationKey(nativeDlmmPool.subarray(0, 903)));
const malformedNativeDlmmPool = Uint8Array.from(nativeDlmmPool);
malformedNativeDlmmPool[0] ^= 1;
assert.throws(() => readMeteoraDlmmPoolObservationKey(malformedNativeDlmmPool));
const nativeDlmmOracle = buildNativeDlmmOracle();
const nativeDlmmSample = extractMeteoraDlmmNativeTwapSample({ oracleData: nativeDlmmOracle });
assert.equal(nativeDlmmSample.oldTimestamp, 1n);
assert.equal(nativeDlmmSample.newTimestamp - nativeDlmmSample.oldTimestamp, 120n);
assert.deepEqual(
  extractMeteoraDlmmNativeTwapSample({ oracleData: nativeDlmmOracle, currentTimestamp: 181n }),
  nativeDlmmSample,
);
assert.throws(() => extractMeteoraDlmmNativeTwapSample({ oracleData: nativeDlmmOracle, currentTimestamp: 182n }));
assert.throws(() => extractMeteoraDlmmNativeTwapSample({ oracleData: nativeDlmmOracle, currentTimestamp: 120n }));
assert.throws(() => extractMeteoraDlmmNativeTwapSample({ oracleData: nativeDlmmOracle, currentTimestamp: -1n }));
assert.throws(() => extractMeteoraDlmmNativeTwapSample({
  oracleData: nativeDlmmOracle, currentTimestamp: 1n << 64n,
}));
const malformedNativeDlmmOracle = Uint8Array.from(nativeDlmmOracle);
malformedNativeDlmmOracle[0] ^= 1;
assert.throws(() => extractMeteoraDlmmNativeTwapSample({ oracleData: malformedNativeDlmmOracle }));
assert.throws(() => extractMeteoraDlmmNativeTwapSample({
  oracleData: buildNativeDlmmOracle({ oldUpdated: 122n }),
}));
assert.throws(() => extractMeteoraDlmmNativeTwapSample({
  oracleData: buildNativeDlmmOracle({ oldUpdated: 2n }),
}));
// This same sample is 61 seconds old at 182; omitting the clock parses structure only.
const structurallyReadStaleDlmmSample = extractMeteoraDlmmNativeTwapSample({ oracleData: nativeDlmmOracle });
assert.equal("currentTimestamp" in structurallyReadStaleDlmmSample, false);

const nativeDlmmWindow = nativeDlmmSample.newTimestamp - nativeDlmmSample.oldTimestamp;
const nativeDlmmDelta = nativeDlmmSample.newCumulativeBin - nativeDlmmSample.oldCumulativeBin;
const nativeDlmmRawPrice = meteoraDlmmPriceFromCumulativeBinX64(nativeDlmmDelta, nativeDlmmWindow, 10);
assert.equal(
  computeMeteoraDlmmNativeTwapPriceX64({
    poolStateData: buildNativeDlmmPool(), sourceConfig: nativeDlmmSourceConfig,
    feedConfig: nativeDlmmFeedConfig, sample: nativeDlmmSample,
  }),
  normalizedDirectQ64PriceX64(nativeDlmmRawPrice, nativeDlmmFeedConfig.baseDecimals, nativeDlmmFeedConfig.quoteDecimals),
);
assert.equal(
  computeMeteoraDlmmNativeTwapPriceX64({
    poolStateData: buildNativeDlmmPool(true), sourceConfig: nativeDlmmSourceConfig,
    feedConfig: nativeDlmmFeedConfig, sample: nativeDlmmSample,
  }),
  normalizedInverseQ64PriceX64(nativeDlmmRawPrice, nativeDlmmFeedConfig.baseDecimals, nativeDlmmFeedConfig.quoteDecimals),
);
const wrongNativeDlmmPairData = buildTestMeteoraDlmmSourceConfigHeader();
wrongNativeDlmmPairData[SOURCE_OFFSETS.baseMint] ^= 1;
assert.throws(() => computeMeteoraDlmmNativeTwapPriceX64({
  poolStateData: buildNativeDlmmPool(), sourceConfig: decodeSourceConfigHeader(wrongNativeDlmmPairData),
  feedConfig: nativeDlmmFeedConfig, sample: nativeDlmmSample,
}));
const wrongNativeDlmmDirectionData = buildTestMeteoraDlmmSourceConfigHeader();
wrongNativeDlmmDirectionData[SOURCE_OFFSETS.direction] = SourceDirection.BasePerQuote;
assert.throws(() => computeMeteoraDlmmNativeTwapPriceX64({
  poolStateData: buildNativeDlmmPool(), sourceConfig: decodeSourceConfigHeader(wrongNativeDlmmDirectionData),
  feedConfig: nativeDlmmFeedConfig, sample: nativeDlmmSample,
}));
assert.throws(() => computeMeteoraDlmmNativeTwapPriceX64({
  poolStateData: buildNativeDlmmPool(), sourceConfig: nativeDlmmSourceConfig,
  feedConfig: nativeDlmmFeedConfig,
  sample: { ...nativeDlmmSample, newCumulativeBin: 443_636n * nativeDlmmWindow + 1n },
}));

const bundleSourceIndex = 0;
const bundleSnapshotData = buildTestSnapshotHeader();
const bundleFeedConfigData = buildTestFeedConfigHeader();
const bundleTwapData = buildTestFeedTwapStateHeader();
const bundlePlanData = buildTestSourcingPlanHeader();
const bundleSourceConfigData = buildTestCpmmSourceConfigHeader(bundleSourceIndex);
const bundleSourceRingData = buildTestSourceObservationRingHeader(
  bundleSourceIndex,
  (data) => {
    data[RING_OFFSETS.adapterType] = SourceAdapterType.RaydiumCpmm;
  },
);
const bundleSnapshotHeader = decodeFeedSnapshotHeader(bundleSnapshotData);
const bundleFeedConfigHeader = decodeFeedConfigHeader(bundleFeedConfigData);
const bundleTwapHeader = decodeFeedTwapStateHeader(bundleTwapData);
const bundlePlanHeader = decodeSourcingPlanHeader(bundlePlanData);
const bundleSourceConfigHeader = decodeSourceConfigHeader(
  bundleSourceConfigData,
);
const bundleSourceRingHeader = decodeSourceObservationRingHeader(
  bundleSourceRingData,
);
const bundleAccounts = {
  feedSnapshot: findFeedSnapshotPda(TEST_FEED_ID)[0],
  feedConfig: findFeedConfigPda(TEST_FEED_ID)[0],
  registry: findOracleRegistryPda(0)[0],
  sourcingPlan: findSourcingPlanPda(
    TEST_FEED_ID,
    bundlePlanHeader.planId,
    bundlePlanHeader.planVersion,
  )[0],
  feedTwap: findFeedTwapPda(TEST_FEED_ID, TEST_TWAP_VERSION)[0],
  sourceConfig: findSourceConfigPda(TEST_FEED_ID, bundleSourceIndex)[0],
  sourceRing: findSourceRingPda(
    TEST_FEED_ID,
    bundleSourceIndex,
    TEST_RING_VERSION,
  )[0],
  baseVault: new PublicKey(bundleSourceConfigHeader.baseVault),
  quoteVault: new PublicKey(bundleSourceConfigHeader.quoteVault),
  poolOrMarket: new PublicKey(bundleSourceConfigHeader.poolOrMarket),
  ammConfig: testPublicKey(217),
  observationState: PublicKey.default,
  nativeTwapProof: PublicKey.default,
};
bundleAccounts.observationState = findRaydiumCpmmObservationStatePda(
  bundleAccounts.poolOrMarket,
  RAYDIUM_CPMM_MAINNET_PROGRAM_ID,
)[0];
bundleAccounts.nativeTwapProof = findNativeTwapProofPda(
  TEST_FEED_ID,
  TEST_TWAP_VERSION,
  bundleSourceIndex,
  bundleAccounts.observationState,
)[0];
const bundlePoolData = buildTestRaydiumCpmmPoolAccount({
  baseMint: new PublicKey(bundleSourceConfigHeader.baseMint),
  quoteMint: new PublicKey(bundleSourceConfigHeader.quoteMint),
  baseVault: bundleAccounts.baseVault,
  quoteVault: bundleAccounts.quoteVault,
  observationKey: bundleAccounts.observationState,
}).data;
bundleAccounts.ammConfig
  .toBuffer()
  .copy(bundlePoolData, RAYDIUM_CPMM_POOL_OFFSET_AMM_CONFIG);
const bundlePayer = testPublicKey(252);
const header = decodeFeedSnapshotHeader(buildTestSnapshotHeader());
const aliasingSnapshotData = buildTestSnapshotHeader();
const aliasingSnapshotHeader = decodeFeedSnapshotHeader(aliasingSnapshotData);
aliasingSnapshotData[OFFSETS.feedId] ^= 0xff;
assert.equal(aliasingSnapshotHeader.feedId[0], TEST_FEED_ID[0]);
assert.equal(
  MIMIR_PROGRAM_ID.toBase58(),
  MIMIR_MAINNET_PROGRAM_ADDRESS,
);
assert.equal(MIMIR_PROGRAM_ID.equals(MIMIR_MAINNET_PROGRAM_ID), true);
for (const profile of [
  resolveMimirProgramProfile(),
  resolveMimirProgramProfile({ cluster: "mainnet" }),
  resolveMimirProgramProfile({ cluster: "localnet" }),
]) {
  assert.equal(profile.name, "mainnet");
  assert.equal(profile.programId.toBase58(), MIMIR_MAINNET_PROGRAM_ADDRESS);
}
assert.equal(
  resolveMimirProgramProfile({ cluster: "localnet", programId: OLD_DEVNET_PROGRAM_ID }).name,
  "custom",
);
assert.equal(
  resolveMimirProgramProfile({ cluster: "localnet", programId: OLD_LEGACY_PROGRAM_ID }).name,
  "custom",
);
assert.throws(() => resolveMimirProgramProfile({ cluster: "devnet" as never }));
for (const oldProgramId of [OLD_DEVNET_PROGRAM_ID, OLD_LEGACY_PROGRAM_ID]) {
  const oldProgramError = Object.assign(new Error("custom program error: 0x3a"), {
    logs: [`Program ${oldProgramId.toBase58()} failed: custom program error: 0x3a`],
  });
  assert.equal(parseMimirProgramError(oldProgramError), null);
  assert.equal(
    parseMimirProgramError(oldProgramError, { programId: oldProgramId })?.code,
    58,
  );
}
const mimirRevisionError = new Error(
  'Transaction failed: {"InstructionError":[1,{"Custom":58}]}',
);
(mimirRevisionError as { logs?: string[] }).logs = [
  `Program ${MIMIR_PROGRAM_ID.toBase58()} invoke [1]`,
  `Program ${MIMIR_PROGRAM_ID.toBase58()} failed: custom program error: 0x3a`,
];
const parsedMimirRevisionError = parseMimirProgramError(mimirRevisionError);
assert.equal(parsedMimirRevisionError?.programId.equals(MIMIR_PROGRAM_ID), true);
assert.equal(parsedMimirRevisionError?.code, 58);
assert.equal(parsedMimirRevisionError?.hex, "0x3a");
assert.equal(parsedMimirRevisionError?.name, "UnexpectedSnapshotRevision");
assert.equal(parsedMimirRevisionError?.instructionIndex, 1);
assert.equal(isRetryableMimirRevisionDrift(mimirRevisionError), true);
assert.deepEqual(
  deriveMimirLiveExpectedRevisions({
    twapRevision: 10n,
    snapshotRevision: 20n,
    behavior: "advance",
  }),
  {
    expectedPrevTwapRevision: 10n,
    expectedNewTwapRevision: 11n,
    expectedPrevSnapshotRevision: 20n,
    expectedNewSnapshotRevision: 21n,
  },
);
assert.deepEqual(
  deriveMimirLiveExpectedRevisions({
    twapRevision: 10n,
    snapshotRevision: 20n,
    behavior: "current",
  }),
  {
    expectedPrevTwapRevision: 9n,
    expectedNewTwapRevision: 10n,
    expectedPrevSnapshotRevision: 19n,
    expectedNewSnapshotRevision: 20n,
  },
);
assert.equal(
  isRetryableMimirLiveRefreshError(mimirRevisionError, {
    retryableCodes: [58, 59],
  }),
  true,
);
assert.equal(
  isRetryableMimirLiveRefreshError(
    new Error('Transaction failed: {"InstructionError":[6,{"Custom":15}]}'),
    { retryableMatcherCustomCodes: [15] },
  ),
  true,
);
assert.equal(
  isRetryableMimirLiveRefreshError(
    Object.assign(
      new Error('Transaction failed: {"InstructionError":[6,{"Custom":56}]}'),
      {
        logs: [
          `Program ${MIMIR_PROGRAM_ID.toBase58()} invoke [1]`,
          `Program ${MIMIR_PROGRAM_ID.toBase58()} failed: custom program error: 0x38`,
        ],
      },
    ),
    { retryableMimirHotState: true },
  ),
  true,
);
{
  let builds = 0;
  const sentPlans: number[] = [];
  const result = await withMimirLiveRefreshRetry({
    build: async () => {
      builds += 1;
      return builds;
    },
    send: async (plan) => {
      sentPlans.push(plan);
      if (plan === 1) throw mimirRevisionError;
      return `ok-${plan}`;
    },
    policy: { maxAttempts: 2, retryableCodes: [58] },
  });
  assert.equal(result, "ok-2");
  assert.equal(builds, 2);
  assert.deepEqual(sentPlans, [1, 2]);
}
{
  let builds = 0;
  await assert.rejects(
    () =>
      withMimirLiveRefreshRetry({
        build: async () => {
          builds += 1;
          return builds;
        },
        send: async () => {
          throw new Error("not retryable");
        },
        policy: { maxAttempts: 3, retryableCodes: [58] },
      }),
    /not retryable/,
  );
  assert.equal(builds, 1);
}
verifySnapshotHeader(header, defaultTestSnapshotPolicy());
assert.throws(
  () =>
    verifySnapshotHeader(header, {
      ...defaultTestSnapshotPolicy(),
      notional: 1_000_000n,
    }),
  /NotionalTooLarge/,
);

const inconsistentEconomicAndCapitalDerivedCap = decodeFeedSnapshotHeader(
  buildTestSnapshotHeader((data) => {
    writeTestU128(
      data,
      OFFSETS.attackerSetCapitalRequiredFloorNative,
      12_000_000n,
    );
  }),
);
assert.throws(
  () =>
    verifySnapshotHeader(inconsistentEconomicAndCapitalDerivedCap, {
      ...defaultTestSnapshotPolicy(),
      notional: 1_000_000n,
    }),
  /InvalidCapModel/,
);

const inconsistentManipulationCostFloor = decodeFeedSnapshotHeader(
  buildTestSnapshotHeader((data) => {
    writeTestU128(data, OFFSETS.manipulationCostFloor, 600_001n);
  }),
);
assert.throws(
  () =>
    verifySnapshotHeader(
      inconsistentManipulationCostFloor,
      defaultTestSnapshotPolicy(),
    ),
  /InvalidCapModel/,
);

const roundedCapitalDerivedCap = decodeFeedSnapshotHeader(
  buildTestSnapshotHeader((data) => {
    writeTestU128(data, OFFSETS.manipulationCostFloor, 600_001n);
    writeTestU128(data, OFFSETS.attackerSetEconLossFloorNative, 600_001n);
    writeTestU128(data, OFFSETS.attackerSetCapitalRequiredFloorNative, 15_001n);
    writeTestU128(data, OFFSETS.maxRecommendedNotional, 500_033n);
  }),
);
assert.equal(
  roundedCapitalDerivedCap.manipulationCostFloor,
  roundedCapitalDerivedCap.attackerSetEconLossFloorNative,
);
verifySnapshotHeader(roundedCapitalDerivedCap, {
  ...defaultTestSnapshotPolicy(),
  notional: 500_033n,
});
assert.throws(
  () =>
    verifySnapshotHeader(
      decodeFeedSnapshotHeader(
        buildTestSnapshotHeader((data) => {
          writeTestU128(
            data,
            OFFSETS.attackerSetCapitalRequiredFloorNative,
            15_001n,
          );
          writeTestU128(data, OFFSETS.maxRecommendedNotional, 500_032n);
        }),
      ),
      defaultTestSnapshotPolicy(),
    ),
  /InvalidCapModel/,
);
const testU128Max = (1n << 128n) - 1n;
const maxNonOverflowCapital = testU128Max / 10_000n;
const maxNonOverflowDerivedNotional =
  (maxNonOverflowCapital * 10_000n) / 50n / 6n;
verifySnapshotHeader(
  decodeFeedSnapshotHeader(
    buildTestSnapshotHeader((data) => {
      writeTestU128(
        data,
        OFFSETS.attackerSetCapitalRequiredFloorNative,
        maxNonOverflowCapital,
      );
      writeTestU128(
        data,
        OFFSETS.maxRecommendedNotional,
        maxNonOverflowDerivedNotional,
      );
    }),
  ),
  defaultTestSnapshotPolicy(),
);
assert.throws(
  () =>
    verifySnapshotHeader(
      decodeFeedSnapshotHeader(
        buildTestSnapshotHeader((data) => {
          writeTestU128(data, OFFSETS.maxRecommendedNotional, 500_001n);
        }),
      ),
      defaultTestSnapshotPolicy(),
    ),
  /InvalidCapModel/,
);
assert.throws(
  () =>
    verifySnapshotHeader(
      decodeFeedSnapshotHeader(
        buildTestSnapshotHeader((data) => {
          writeTestU128(
            data,
            OFFSETS.attackerSetCapitalRequiredFloorNative,
            maxNonOverflowCapital + 1n,
          );
          writeTestU128(
            data,
            OFFSETS.maxRecommendedNotional,
            testU128Max,
          );
        }),
      ),
      defaultTestSnapshotPolicy(),
    ),
  /InvalidCapModel/,
);
assert.throws(
  () =>
    verifySnapshotHeader(
      decodeFeedSnapshotHeader(
        buildTestSnapshotHeader((data) => {
          data.writeUInt16LE(8, OFFSETS.capTierSafetyFactor);
        }),
      ),
      defaultTestSnapshotPolicy(),
    ),
  /InvalidCapModel/,
);
const canonicalSnapshotPolicy = {
  ...defaultTestSnapshotPolicy(),
  flags:
    defaultTestSnapshotPolicy().flags | VerifyFlags.RequireCanonicalSnapshot,
};
assert.throws(
  () => verifySnapshotHeader(header, canonicalSnapshotPolicy),
  /MissingSnapshotAddress/,
);
verifySnapshotHeader(header, canonicalSnapshotPolicy, {
  snapshot: findFeedSnapshotPda(TEST_FEED_ID)[0],
});
assert.throws(
  () =>
    verifySnapshotHeader(header, canonicalSnapshotPolicy, {
      snapshot: Keypair.generate().publicKey,
    }),
  /InvalidSnapshotAddress/,
);
assert.throws(
  () =>
    verifySnapshotHeader(header, {
      ...defaultTestSnapshotPolicy(),
      expectedSnapshotRevision: 9n,
    }),
  /UnexpectedSnapshotRevision/,
);
const feedConfigHeader = decodeFeedConfigHeader(buildTestFeedConfigHeader());
assert.throws(
  () =>
    decodeFeedConfigHeader(
      buildTestFeedConfigHeader((data) => {
        Buffer.alloc(32).copy(data, CONFIG_OFFSETS.baseMint);
      }),
    ),
  /InvalidFeedConfig/,
);
assert.throws(
  () =>
    decodeFeedConfigHeader(
      buildTestFeedConfigHeader((data) => {
        Buffer.from(data.subarray(CONFIG_OFFSETS.baseMint, CONFIG_OFFSETS.baseMint + 32)).copy(
          data,
          CONFIG_OFFSETS.quoteMint,
        );
      }),
    ),
  /InvalidFeedConfig/,
);
verifyFeedConfigForSnapshot(
  feedConfigHeader,
  header,
  defaultTestSnapshotPolicy(),
);
assert.throws(
  () =>
    verifyFeedConfigForSnapshot(
      decodeFeedConfigHeader(
        buildTestFeedConfigHeader((data) => {
          Buffer.alloc(32, 88).copy(data, CONFIG_OFFSETS.anchorPolicyHash);
        }),
      ),
      header,
      defaultTestSnapshotPolicy(),
    ),
  /FeedConfigPolicyMismatch/,
);
assert.throws(
  () =>
    verifyFeedConfigForSnapshot(
      feedConfigHeader,
      decodeFeedSnapshotHeader(
        buildTestSnapshotHeader((data) => {
          data[OFFSETS.riskTier] = RiskTier.TierB;
        }),
      ),
      defaultTestSnapshotPolicy(),
    ),
  /InvalidRouteability/,
);
const registryHeader = decodeOracleRegistryHeader(
  buildTestOracleRegistryHeader(),
);
const adapterVersionPolicyCases = [
  { adapterType: 1, adapterVersion: 0, rawMask: 0, expected: true, registryExpected: true },
  { adapterType: 1, adapterVersion: 1, rawMask: 0, expected: true, registryExpected: false },
  { adapterType: 1, adapterVersion: 0, rawMask: 1, expected: true, registryExpected: true },
  { adapterType: 1, adapterVersion: 1, rawMask: 1, expected: true, registryExpected: false },
  { adapterType: 1, adapterVersion: 0, rawMask: 2, expected: true, registryExpected: false },
  { adapterType: 1, adapterVersion: 1, rawMask: 2, expected: true, registryExpected: false },
  { adapterType: 1, adapterVersion: 0, rawMask: 3, expected: true, registryExpected: true },
  { adapterType: 1, adapterVersion: 1, rawMask: 3, expected: true, registryExpected: true },
  { adapterType: 1, adapterVersion: 1, rawMask: 4, expected: true, registryExpected: false },
  { adapterType: 0, adapterVersion: 1, rawMask: 3, expected: false, registryExpected: false },
  { adapterType: 8, adapterVersion: 0, rawMask: 0, expected: false, registryExpected: false },
  { adapterType: 1, adapterVersion: 2, rawMask: 3, expected: false, registryExpected: false },
] as const;
for (const testCase of adapterVersionPolicyCases) {
  const shared = sharedSourceAdapterSupportsVersion(testCase.adapterType, testCase.adapterVersion);
  const beta = betaSourceAdapterSupportsVersion(testCase.adapterType, testCase.adapterVersion);
  assert.equal(shared, testCase.expected, `shared adapter policy ${JSON.stringify(testCase)}`);
  assert.equal(beta, testCase.expected, `beta adapter policy ${JSON.stringify(testCase)}`);
  assert.equal(shared, beta, `public adapter policy parity ${JSON.stringify(testCase)}`);
  if (testCase.adapterType !== 8) {
    const supportedAdapterMask = 2n;
    const registry = { ...registryHeader, supportedAdapterMask,
      supportedAdapterVersionMasks: [0, testCase.rawMask, 0, 0, 0, 0, 0, 0] };
    assert.equal(registrySupportsAdapterVersion(registry, testCase.adapterType, testCase.adapterVersion), testCase.registryExpected,
      `registry adapter policy ${JSON.stringify(testCase)}`);
  }
}
assert.deepEqual(
  Array.from({ length: 9 }, (_, value) => isKnownSourceAdapterType(value)),
  [true, true, true, true, true, true, true, true, false],
);
assert.deepEqual(
  Array.from({ length: 9 }, (_, value) => isSupportedSourceAdapterTypeV0(value)),
  [true, true, true, true, true, false, true, true, false],
);
verifyRegistryForSnapshot(registryHeader, header, feedConfigHeader);
const additiveRegistry = decodeOracleRegistryHeader(buildTestOracleRegistryHeader((data) => {
  data.writeBigUInt64LE(2n, REGISTRY_OFFSETS.registryEpoch);
}));
assert.doesNotThrow(() => verifyRegistryForSnapshot(additiveRegistry, header, feedConfigHeader));
const regressedRegistry = { ...registryHeader, registryEpoch: 0n };
assert.throws(() => verifyRegistryForSnapshot(regressedRegistry, header, feedConfigHeader), /RegistryEpochMismatch/);
assert.deepEqual(registryHeader.supportedAdapterVersionMasks, [0, 0, 0, 0, 0, 0, 0, 0]);
assert.equal(normalizedRegistryAdapterVersionMask(0), 1);
assert.equal(
  registrySupportsAdapterVersion(
    registryHeader,
    SourceAdapterType.OrcaWhirlpool,
    0,
  ),
  true,
);
assert.equal(
  registrySupportsAdapterVersion(
    registryHeader,
    SourceAdapterType.MeteoraDlmm,
    0,
  ),
  true,
);
assert.equal(
  registrySupportsAdapterVersion(
    registryHeader,
    SourceAdapterType.MeteoraDammV2,
    0,
  ),
  true,
);
assert.equal(
  registrySupportsAdapterVersion(
    registryHeader,
    SourceAdapterType.OrcaWhirlpool,
    1,
  ),
  false,
);
const explicitV0Registry = decodeOracleRegistryHeader(
  buildTestOracleRegistryHeader((data) => {
    data.writeUInt16LE(
      1,
      REGISTRY_OFFSETS.adapterVersionMasks +
        SourceAdapterType.OrcaWhirlpool * REGISTRY_ADAPTER_VERSION_MASK_BYTES,
    );
  }),
);
assert.equal(
  explicitV0Registry.supportedAdapterVersionMasks[
    SourceAdapterType.OrcaWhirlpool
  ],
  1,
);
verifyRegistryAdapterVersionPolicy(explicitV0Registry);
const unsupportedVersionRegistry = decodeOracleRegistryHeader(
  buildTestOracleRegistryHeader((data) => {
    data.writeUInt16LE(
      2,
      REGISTRY_OFFSETS.adapterVersionMasks +
        SourceAdapterType.OrcaWhirlpool * REGISTRY_ADAPTER_VERSION_MASK_BYTES,
    );
  }),
);
assert.throws(
  () => verifyRegistryAdapterVersionPolicy(unsupportedVersionRegistry),
  /InvalidRegistry/,
);
const strayClmmVersionRegistry = decodeOracleRegistryHeader(
  buildTestOracleRegistryHeader((data) => {
    data.writeUInt16LE(
      1,
      REGISTRY_OFFSETS.adapterVersionMasks +
        SourceAdapterType.RaydiumClmm * REGISTRY_ADAPTER_VERSION_MASK_BYTES,
    );
  }),
);
assert.throws(
  () => verifyRegistryAdapterVersionPolicy(strayClmmVersionRegistry),
  /InvalidRegistry/,
);
const fullCapabilityRegistry = decodeOracleRegistryHeader(
  buildTestOracleRegistryHeader((data) => {
    data.writeBigUInt64LE(
      EXECUTABLE_SOURCE_ADAPTER_MASK_V0,
      REGISTRY_OFFSETS.supportedAdapterMask,
    );
  }),
);
verifyRegistryAdapterVersionPolicy(fullCapabilityRegistry);
assert.equal(
  registrySupportsAdapterVersion(fullCapabilityRegistry, SourceAdapterType.RaydiumAmmV4, 0),
  true,
);
assert.equal(
  registrySupportsAdapterVersion(fullCapabilityRegistry, SourceAdapterType.PumpSwap, 0),
  true,
);
const customAdmittedRegistry = decodeOracleRegistryHeader(
  buildTestOracleRegistryHeader((data) => {
    data.writeBigUInt64LE(
      EXECUTABLE_SOURCE_ADAPTER_MASK_V0 |
        (1n << BigInt(SourceAdapterType.Custom)),
      REGISTRY_OFFSETS.supportedAdapterMask,
    );
  }),
);
assert.throws(
  () => verifyRegistryAdapterVersionPolicy(customAdmittedRegistry),
  /InvalidRegistry/,
);
const clmmAdmittedRegistry = decodeOracleRegistryHeader(
  buildTestOracleRegistryHeader((data) => {
    data.writeBigUInt64LE(
      EXECUTABLE_SOURCE_ADAPTER_MASK_V0,
      REGISTRY_OFFSETS.supportedAdapterMask,
    );
  }),
);
verifyRegistryAdapterVersionPolicy(clmmAdmittedRegistry);
for (const adapterType of [SourceAdapterType.RaydiumClmm, SourceAdapterType.PumpSwap]) {
  for (const [rawMask, expectedV0, expectedV1] of [
    [0, true, false],
    [1, true, false],
    [2, false, false],
    [3, true, true],
    [4, false, false],
  ] as const) {
    const matrixRegistry = decodeOracleRegistryHeader(
      buildTestOracleRegistryHeader((data) => {
        data.writeBigUInt64LE(1n << BigInt(adapterType), REGISTRY_OFFSETS.supportedAdapterMask);
        data.writeUInt16LE(
          rawMask,
          REGISTRY_OFFSETS.adapterVersionMasks + adapterType * REGISTRY_ADAPTER_VERSION_MASK_BYTES,
        );
      }),
    );
    assert.equal(registrySupportsAdapterVersion(matrixRegistry, adapterType, 0), expectedV0);
    assert.equal(registrySupportsAdapterVersion(matrixRegistry, adapterType, 1), expectedV1);
    if (rawMask === 2 || rawMask === 4) {
      assert.throws(() => verifyRegistryAdapterVersionPolicy(matrixRegistry), /InvalidRegistry/);
    } else {
      assert.doesNotThrow(() => verifyRegistryAdapterVersionPolicy(matrixRegistry));
    }
  }
}
const nonClmmVersion3Registry = decodeOracleRegistryHeader(
  buildTestOracleRegistryHeader((data) => {
    data.writeUInt16LE(
      3,
      REGISTRY_OFFSETS.adapterVersionMasks + SourceAdapterType.OrcaWhirlpool * REGISTRY_ADAPTER_VERSION_MASK_BYTES,
    );
  }),
);
assert.equal(registrySupportsAdapterVersion(nonClmmVersion3Registry, SourceAdapterType.OrcaWhirlpool, 1), false);
assert.throws(() => verifyRegistryAdapterVersionPolicy(nonClmmVersion3Registry), /InvalidRegistry/);
assert.throws(
  () => verifyRegistryAdapterVersionPolicy(
    decodeOracleRegistryHeader(buildTestOracleRegistryHeader((data) => {
      data.writeBigUInt64LE(0n, REGISTRY_OFFSETS.supportedAdapterMask);
    })),
  ),
  /InvalidRegistry/,
);
const governancePolicy = findGovernancePolicyPda()[0];
const governancePolicyHeader = decodeGovernancePolicyHeader(
  buildTestGovernancePolicyHeader(),
);
assert.equal(
  Buffer.from(governancePolicyHeader.authority).equals(
    TEST_GOVERNANCE_AUTHORITY.toBuffer(),
  ),
  true,
);
assert.equal(
  Buffer.from(governancePolicyHeader.signer1).equals(
    TEST_GOVERNANCE_SIGNER_1.toBuffer(),
  ),
  true,
);
assert.equal(governancePolicyHeader.threshold, 2);
const invalidGovernancePolicy = buildTestGovernancePolicyHeader();
invalidGovernancePolicy.writeBigUInt64LE(0n, GOVERNANCE_POLICY_OFFSETS.minDelaySlots);
assert.throws(
  () => decodeGovernancePolicyHeader(invalidGovernancePolicy),
  /InvalidGovernancePolicy/,
);
const registryRiskRaise = buildTestOracleRegistryHeader((data) => {
  data.writeBigUInt64LE(
    EXECUTABLE_SOURCE_ADAPTER_MASK_V0,
    REGISTRY_OFFSETS.supportedAdapterMask,
  );
  data.writeBigUInt64LE(2n, REGISTRY_OFFSETS.registryEpoch);
});
const governanceActionHash = computeRegistryGovernanceActionHash(
  buildTestOracleRegistryHeader(),
  registryRiskRaise,
);
const governanceAction = findGovernanceActionPda(governanceActionHash)[0];
const governanceActionHeader = decodeGovernanceActionHeader(
  buildTestGovernanceActionHeader(governanceActionHash, 100n),
);
assert.equal(
  Buffer.from(governanceActionHeader.policy).equals(governancePolicy.toBuffer()),
  true,
);
assert.equal(
  Buffer.from(governanceActionHeader.actionHash).equals(governanceActionHash),
  true,
);
assert.equal(governanceActionHeader.approvalMask, 1);
const newGovernanceActionEvaluation = evaluateNewGovernanceActionHeader({
  policy: governancePolicyHeader,
  action: governanceActionHeader,
  policyAddress: governancePolicy.toBuffer(),
  proposer: TEST_GOVERNANCE_AUTHORITY.toBuffer(),
  clockSlot: 100n,
});
assert.equal(newGovernanceActionEvaluation.eligible, true);
assert.equal(newGovernanceActionEvaluation.signerBit, 1);
assert.equal(
  newGovernanceActionEvaluation.expectedStatus,
  GovernanceActionStatus.Pending,
);
const approveGovernanceActionEvaluation = evaluateGovernanceActionApproval({
  policy: governancePolicyHeader,
  action: governanceActionHeader,
  policyAddress: governancePolicy.toBuffer(),
  actionHash: governanceActionHash,
  signer: TEST_GOVERNANCE_SIGNER_1.toBuffer(),
  clockSlot: 101n,
  expectedActionRevision: 1n,
});
assert.equal(approveGovernanceActionEvaluation.eligible, true);
assert.equal(approveGovernanceActionEvaluation.signerBit, 2);
assert.equal(approveGovernanceActionEvaluation.nextApprovalMask, 3);
assert.equal(approveGovernanceActionEvaluation.nextStatus, GovernanceActionStatus.Approved);
assert.equal(approveGovernanceActionEvaluation.nextRevision, 2n);
const duplicateGovernanceApproval = evaluateGovernanceActionApproval({
  policy: governancePolicyHeader,
  action: governanceActionHeader,
  policyAddress: governancePolicy.toBuffer(),
  actionHash: governanceActionHash,
  signer: TEST_GOVERNANCE_AUTHORITY.toBuffer(),
  clockSlot: 101n,
  expectedActionRevision: 1n,
});
assert.deepEqual(duplicateGovernanceApproval.failureCodes, [
  "DuplicateApproval",
]);
const expiredGovernanceApproval = evaluateGovernanceActionApproval({
  policy: governancePolicyHeader,
  action: governanceActionHeader,
  policyAddress: governancePolicy.toBuffer(),
  actionHash: governanceActionHash,
  signer: TEST_GOVERNANCE_SIGNER_1.toBuffer(),
  clockSlot: 123n,
  expectedActionRevision: 1n,
});
assert.deepEqual(expiredGovernanceApproval.failureCodes, ["ActionExpired"]);
const unsupportedTargetGovernanceAction = evaluateNewGovernanceActionHeader({
  policy: governancePolicyHeader,
  action: {
    ...governanceActionHeader,
    targetKind: 99,
  },
  policyAddress: governancePolicy.toBuffer(),
  proposer: TEST_GOVERNANCE_AUTHORITY.toBuffer(),
  clockSlot: 100n,
});
assert.deepEqual(unsupportedTargetGovernanceAction.failureCodes, [
  "UnsupportedTargetKind",
]);
const earlyGovernanceAction = evaluateNewGovernanceActionHeader({
  policy: governancePolicyHeader,
  action: {
    ...governanceActionHeader,
    effectiveSlot: 101n,
    expiresSlot: 121n,
  },
  policyAddress: governancePolicy.toBuffer(),
  proposer: TEST_GOVERNANCE_AUTHORITY.toBuffer(),
  clockSlot: 100n,
});
assert.deepEqual(earlyGovernanceAction.failureCodes, ["EffectiveSlotTooEarly"]);
const thresholdOneGovernancePolicyHeader = decodeGovernancePolicyHeader(
  buildTestGovernancePolicyHeader((data) => {
    data[GOVERNANCE_POLICY_OFFSETS.threshold] = 1;
  }),
);
const thresholdOneGovernanceActionHeader = decodeGovernanceActionHeader(
  buildTestGovernanceActionHeader(governanceActionHash, 100n, (data) => {
    data[GOVERNANCE_ACTION_OFFSETS.status] = GovernanceActionStatus.Approved;
    data[GOVERNANCE_ACTION_OFFSETS.threshold] = 1;
  }),
);
const thresholdOneGovernanceActionEvaluation =
  evaluateNewGovernanceActionHeader({
    policy: thresholdOneGovernancePolicyHeader,
    action: thresholdOneGovernanceActionHeader,
    policyAddress: governancePolicy.toBuffer(),
    proposer: TEST_GOVERNANCE_AUTHORITY.toBuffer(),
    clockSlot: 100n,
  });
assert.equal(thresholdOneGovernanceActionEvaluation.eligible, true);
assert.equal(
  thresholdOneGovernanceActionEvaluation.expectedStatus,
  GovernanceActionStatus.Approved,
);
const thresholdThreeGovernancePolicyHeader = decodeGovernancePolicyHeader(
  buildTestGovernancePolicyHeader((data) => {
    data[GOVERNANCE_POLICY_OFFSETS.threshold] = 3;
  }),
);
const thresholdThreeGovernanceActionHeader = decodeGovernanceActionHeader(
  buildTestGovernanceActionHeader(governanceActionHash, 100n, (data) => {
    data[GOVERNANCE_ACTION_OFFSETS.threshold] = 3;
  }),
);
const thresholdThreeSecondApproval = evaluateGovernanceActionApproval({
  policy: thresholdThreeGovernancePolicyHeader,
  action: thresholdThreeGovernanceActionHeader,
  policyAddress: governancePolicy.toBuffer(),
  actionHash: governanceActionHash,
  signer: TEST_GOVERNANCE_SIGNER_1.toBuffer(),
  clockSlot: 101n,
  expectedActionRevision: 1n,
});
assert.equal(thresholdThreeSecondApproval.eligible, true);
assert.equal(
  thresholdThreeSecondApproval.nextStatus,
  GovernanceActionStatus.Pending,
);
const thresholdThreeThirdApproval = evaluateGovernanceActionApproval({
  policy: thresholdThreeGovernancePolicyHeader,
  action: {
    ...thresholdThreeGovernanceActionHeader,
    approvalMask: thresholdThreeSecondApproval.nextApprovalMask ?? 0,
    revision: thresholdThreeSecondApproval.nextRevision ?? 0n,
    status: GovernanceActionStatus.Pending,
  },
  policyAddress: governancePolicy.toBuffer(),
  actionHash: governanceActionHash,
  signer: TEST_GOVERNANCE_SIGNER_2.toBuffer(),
  clockSlot: 101n,
  expectedActionRevision: 2n,
});
assert.equal(thresholdThreeThirdApproval.eligible, true);
assert.equal(
  thresholdThreeThirdApproval.nextStatus,
  GovernanceActionStatus.Approved,
);
const rotatedPolicyHeader = buildTestGovernancePolicyHeader((data) => {
  data[GOVERNANCE_POLICY_OFFSETS.threshold] = 3;
  data.writeBigUInt64LE(2n, GOVERNANCE_POLICY_OFFSETS.revision);
});
const policyActionHash = computeGovernancePolicyActionHash(
  buildTestGovernancePolicyHeader(),
  rotatedPolicyHeader,
);
assert.equal(policyActionHash.length, 32);
const policyActionHeader = decodeGovernanceActionHeader(
  buildTestGovernanceActionHeader(
    policyActionHash,
    100n,
    GovernanceActionTargetKind.Policy,
  ),
);
assert.equal(policyActionHeader.targetKind, GovernanceActionTargetKind.Policy);
for (const retiredTargetKind of [3, 4, 5, 6, 7, 8, 9]) {
  assert.throws(
    () =>
      decodeGovernanceActionHeader(
        buildTestGovernanceActionHeader(
          governanceActionHash,
          100n,
          retiredTargetKind,
        ),
      ),
    /InvalidGovernanceAction/,
  );
}
const invalidGovernanceAction = buildTestGovernanceActionHeader(
  governanceActionHash,
  100n,
);
invalidGovernanceAction[GOVERNANCE_ACTION_OFFSETS.targetKind] = 0;
assert.throws(
  () => decodeGovernanceActionHeader(invalidGovernanceAction),
  /InvalidGovernanceAction/,
);
const reservationHeader = decodeFeedReservationHeader(
  buildTestFeedReservationHeader(),
);
assert.equal(Buffer.from(reservationHeader.feedId).equals(TEST_FEED_ID), true);
assert.equal(
  Buffer.from(reservationHeader.authority).equals(
    TEST_GOVERNANCE_AUTHORITY.toBuffer(),
  ),
  true,
);
const sourcingPlanHeader = decodeSourcingPlanHeader(
  buildTestSourcingPlanHeader(),
);
assert.throws(
  () =>
    decodeSourcingPlanHeader(
      buildTestSourcingPlanHeader((data) => {
        Buffer.alloc(32).copy(data, PLAN_OFFSETS.quoteMint);
      }),
    ),
  /InvalidPlan/,
);
assert.throws(
  () =>
    decodeSourcingPlanHeader(
      buildTestSourcingPlanHeader((data) => {
        Buffer.from(data.subarray(PLAN_OFFSETS.baseMint, PLAN_OFFSETS.baseMint + 32)).copy(
          data,
          PLAN_OFFSETS.quoteMint,
        );
      }),
    ),
  /InvalidPlan/,
);
verifySourcingPlanForSnapshot(
  sourcingPlanHeader,
  header,
  defaultTestSnapshotPolicy(),
  feedConfigHeader,
  registryHeader,
);
const sourceConfigHeader = decodeSourceConfigHeader(
  buildTestSourceConfigHeader(),
);
verifySourceConfigHeader(sourceConfigHeader, TEST_FEED_ID, 0);
const sourceRingHeader = decodeSourceObservationRingHeader(
  buildTestSourceObservationRingHeader(),
);
verifySourceObservationRingHeader(
  sourceRingHeader,
  TEST_FEED_ID,
  0,
  TEST_RING_VERSION,
  TEST_PLAN_HASH,
  TEST_CLOCK_SLOT,
  5,
);

const setTestU128 = (data: Buffer, offset: number, value: bigint) => {
  data.writeBigUInt64LE(value & ((1n << 64n) - 1n), offset);
  data.writeBigUInt64LE(value >> 64n, offset + 8);
};
const makeDammOnlyBRing = () => {
  const data = Buffer.alloc(544);
  buildTestSourceObservationRingHeader().copy(data);
  data.writeUInt16LE(544, 10);
  data.writeUInt16LE(1, RING_OFFSETS.ringVersion);
  data.writeUInt16LE(300, RING_OFFSETS.capacity);
  data.writeUInt16LE(0, RING_OFFSETS.head);
  data[RING_OFFSETS.adapterType] = SourceAdapterType.MeteoraDammV2;
  data[RING_OFFSETS.observationKind] = ObservationKind.Spot;
  for (const offset of [RING_OFFSETS.activeMinDepthTo50BpsNative, RING_OFFSETS.activeMinLiquidityNative,
    RING_OFFSETS.activeMinEconLossFloorNative, RING_OFFSETS.activeMinCapitalRequiredFloorNative]) setTestU128(data, offset, 1n);
  return data;
};
const makeDammOnlyBModule = (ring: Buffer, withPublication = false, invalidated = false) => {
  const data = Buffer.alloc(256);
  data.set([0x4d, 0x54, 0x50, 0x31]);
  data.writeUInt16LE(1, 4); data.writeUInt16LE(256, 6);
  data.writeBigUInt64LE(ring.readBigUInt64LE(RING_OFFSETS.newestSlot), 8);
  const o = SOURCE_RING_DAMM_ONLYB_V1;
  data.writeUInt16LE(o.proofKind, o.proofKindOffset);
  data.writeUInt16LE(o.presenceA | (withPublication ? o.presenceB | o.presenceQ : 0) | (invalidated ? o.invalidated : 0), o.flagsOffset);
  data.fill(1, o.contextHashOffset, o.contextHashOffset + 32);
  data.writeBigInt64LE(1_200n, o.lastObservationUnixTsOffset);
  const writeAnchor = (offset: number, slot: bigint, unixTs: bigint) => {
    data.writeBigUInt64LE(slot, offset);
    data.writeBigInt64LE(unixTs, offset + 8);
    setTestU128(data, offset + 16, 1n << 64n);
    setTestU128(data, offset + 32, 0n);
    data.writeBigUInt64LE(0n, offset + 48);
    setTestU128(data, offset + 56, 1n);
  };
  writeAnchor(o.anchorOffset, 10n, 1_000n);
  if (withPublication) {
    writeAnchor(o.pendingAnchorOffset, 50n, 1_050n);
    setTestU128(data, o.lowerX64Offset, 1n);
    setTestU128(data, o.upperX64Offset, 2n);
    data.writeBigUInt64LE(100n, o.endSlotOffset);
    data.writeBigInt64LE(1_120n, o.endUnixTsOffset);
  }
  return data;
};
const legacy544 = makeDammOnlyBRing();
const ringHeader = decodeSourceObservationRingV1Header(legacy544);
const validA = makeDammOnlyBModule(legacy544);
const validABQ = makeDammOnlyBModule(legacy544, true);
const invalidatedABQ = makeDammOnlyBModule(legacy544, true, true);
const validBefore = Buffer.from(validABQ);
const legacyScalar = decodeSourceObservationRingV1Header(legacy544);
assert.deepEqual(decodeMimirBetaLiveRing(legacy544), legacyScalar);
assert.equal(decodeSourceObservationRingDammOnlyBTailV1(legacy544), null);
assert.equal(decodeMimirBetaLiveRingDammOnlyBTailV1(legacy544), null);
const rawABQ = decodeSourceTemporalModuleV1(validABQ, ringHeader).dammOnlyBTail;
assert.deepEqual(decodeMimirBetaLiveRingDammOnlyBTailV1(validABQ), rawABQ);
assert.deepEqual(decodeMimirBetaLiveSourceTemporalModuleV1(validABQ, ringHeader).dammOnlyBTail, rawABQ);
assert.equal(rawABQ?.kind, "damm-onlyb-interval-v1");
assert.equal(rawABQ?.publication?.revision, rawABQ?.publication?.endSlot);
assert.equal(rawABQ?.publication?.startSlot, rawABQ?.anchor.slot);
assert.deepEqual(validABQ, validBefore);
assert.equal(decodeSourceObservationRingDammOnlyBTailV1(validA)?.publication, null);
assert.equal(decodeSourceObservationRingDammOnlyBTailV1(invalidatedABQ)?.invalidated, true);

const maxRustDammSqrtPrice = 79226673521066979257578248091n;
for (const [offset, anchorName] of [[SOURCE_RING_DAMM_ONLYB_V1.anchorOffset, "A"], [SOURCE_RING_DAMM_ONLYB_V1.pendingAnchorOffset, "B"]] as const) {
  const atMax = Buffer.from(validABQ);
  setTestU128(atMax, offset + 16, maxRustDammSqrtPrice);
  const maxTail = decodeSourceTemporalModuleV1(atMax, ringHeader).dammOnlyBTail;
  assert.equal(anchorName === "A" ? maxTail?.anchor.sqrtPrice : maxTail?.pendingAnchor?.sqrtPrice, maxRustDammSqrtPrice);
  assert.deepEqual(decodeMimirBetaLiveRingDammOnlyBTailV1(atMax), maxTail);
}

const malformedRings: Uint8Array[] = [
  legacy544.subarray(0, 543),
  (() => { const d = Buffer.alloc(545); legacy544.copy(d); return d; })(),
  (() => { const d = Buffer.alloc(784); legacy544.copy(d); d.writeUInt16LE(784, 10); return d; })(),
  (() => { const d = Buffer.from(legacy544); d[RING_OFFSETS.adapterType] = 0xff; return d; })(),
  (() => { const d = Buffer.from(legacy544); d[RING_OFFSETS.status] = SourceStatus.Paused; return d; })(),
];
for (const malformed of malformedRings) {
  for (const decode of [decodeSourceObservationRingV1Header, decodeMimirBetaLiveRing]) assert.throws(() => decode(malformed));
}

const malformedDammModules: Uint8Array[] = [
  validABQ.subarray(0, 255),
  (() => { const d = Buffer.alloc(257); validABQ.copy(d); return d; })(),
  (() => { const d = Buffer.from(validABQ); d[0] ^= 1; return d; })(),
  (() => { const d = Buffer.from(validABQ); d.writeUInt16LE(0, 4); return d; })(),
  (() => { const d = Buffer.from(validABQ); d.writeUInt16LE(255, 6); return d; })(),
  (() => { const d = Buffer.from(validABQ); d.writeBigUInt64LE(101n, 8); return d; })(),
  (() => { const d = Buffer.from(validABQ); d.writeUInt16LE(2, SOURCE_RING_DAMM_ONLYB_V1.proofKindOffset); return d; })(),
  (() => { const d = Buffer.from(validABQ); d.writeUInt16LE(17, SOURCE_RING_DAMM_ONLYB_V1.flagsOffset); return d; })(),
  (() => { const d = Buffer.from(validABQ); d[SOURCE_RING_DAMM_ONLYB_V1.reservedOffset] = 1; return d; })(),
  (() => { const d = Buffer.from(validABQ); d.fill(0, SOURCE_RING_DAMM_ONLYB_V1.contextHashOffset, SOURCE_RING_DAMM_ONLYB_V1.lastObservationUnixTsOffset); return d; })(),
  (() => { const d = makeDammOnlyBModule(legacy544, true); d.writeUInt16LE(5, SOURCE_RING_DAMM_ONLYB_V1.flagsOffset); return d; })(),
  (() => { const d = makeDammOnlyBModule(legacy544, true); d.fill(0, SOURCE_RING_DAMM_ONLYB_V1.pendingAnchorOffset, SOURCE_RING_DAMM_ONLYB_V1.lowerX64Offset); return d; })(),
  (() => { const d = makeDammOnlyBModule(legacy544, true); d.writeUInt16LE(3, SOURCE_RING_DAMM_ONLYB_V1.flagsOffset); return d; })(),
  (() => { const d = makeDammOnlyBModule(legacy544, true); d.writeBigUInt64LE(101n, SOURCE_RING_DAMM_ONLYB_V1.endSlotOffset); return d; })(),
  (() => { const d = makeDammOnlyBModule(legacy544, true); d.writeBigInt64LE(-1n, SOURCE_RING_DAMM_ONLYB_V1.anchorOffset + 8); return d; })(),
  (() => { const d = Buffer.from(validABQ); setTestU128(d, SOURCE_RING_DAMM_ONLYB_V1.anchorOffset + 16, maxRustDammSqrtPrice + 1n); return d; })(),
  (() => { const d = Buffer.from(validABQ); setTestU128(d, SOURCE_RING_DAMM_ONLYB_V1.pendingAnchorOffset + 16, maxRustDammSqrtPrice + 1n); return d; })(),
  (() => { const d = makeDammOnlyBModule(legacy544); d.writeBigInt64LE(-1n, SOURCE_RING_DAMM_ONLYB_V1.lastObservationUnixTsOffset); return d; })(),
  (() => { const d = makeDammOnlyBModule(legacy544, true); d.writeBigUInt64LE(3n, SOURCE_RING_DAMM_ONLYB_V1.lowerX64Offset); d.writeBigUInt64LE(2n, SOURCE_RING_DAMM_ONLYB_V1.upperX64Offset); return d; })(),
  (() => { const d = makeDammOnlyBModule(legacy544, true); d.writeBigInt64LE(1_201n, SOURCE_RING_DAMM_ONLYB_V1.pendingAnchorOffset + 8); return d; })(),
  (() => { const d = makeDammOnlyBModule(legacy544, true); d.writeBigInt64LE(1_119n, SOURCE_RING_DAMM_ONLYB_V1.endUnixTsOffset); return d; })(),
  (() => { const d = makeDammOnlyBModule(legacy544); d.writeBigUInt64LE(0n, SOURCE_RING_DAMM_ONLYB_V1.anchorOffset + 56); return d; })(),
  (() => { const d = makeDammOnlyBModule(legacy544); d.writeUInt16LE(0, SOURCE_RING_DAMM_ONLYB_V1.flagsOffset); return d; })(),
];
for (const [fixtureIndex, malformed] of malformedDammModules.entries()) {
  for (const [decoderIndex, decode] of [
    (data: Uint8Array) => decodeSourceTemporalModuleV1(data, ringHeader),
    (data: Uint8Array) => decodeMimirBetaLiveSourceTemporalModuleV1(data, ringHeader),
  ].entries()) assert.throws(() => decode(malformed));
}

const makeCpmmQuietModule = (qualified = false) => {
  const data = Buffer.alloc(192);
  data.set(Buffer.from("MTP2"));
  data.writeUInt16LE(2, 4); data.writeUInt16LE(192, 6);
  data.writeBigUInt64LE(ringHeader.newestSlot, 8);
  data.writeUInt16LE(2, 16);
  data.writeUInt16LE(1 | 2 | (qualified ? 4 : 0), 18);
  data.fill(1, 24, 56);
  data.writeBigInt64LE(1_200n, 56);
  const writeAnchor = (offset: number, slot: bigint, unixTs: bigint, netX: bigint, netY: bigint) => {
    data.writeBigUInt64LE(slot, offset);
    data.writeBigInt64LE(unixTs, offset + 8);
    data.writeBigUInt64LE(900n, offset + 16);
    data.writeBigUInt64LE(netX, offset + 24);
    data.writeBigUInt64LE(netY, offset + 32);
    data.writeBigUInt64LE(1_000n, offset + 40);
  };
  writeAnchor(64, 10n, 1_000n, 100n, 200n);
  writeAnchor(112, qualified ? 50n : 20n, qualified ? 1_120n : 1_050n, 110n, 220n);
  if (qualified) {
    setTestU128(data, 160, 1n);
    setTestU128(data, 176, 2n);
  }
  return data;
};
const pendingCpmm = makeCpmmQuietModule();
const qualifiedCpmm = makeCpmmQuietModule(true);
assert.equal(decodeCpmmQuietTemporalModuleV2(pendingCpmm, ringHeader).kind, "cpmm-quiet-interval-v2");
const decodedCpmm = decodeCpmmQuietTemporalModuleV2(qualifiedCpmm, ringHeader);
assert.equal(decodedCpmm.abiVersion, 2);
assert.equal(decodedCpmm.anchorB?.nativeLastUpdate, 900n);
assert.equal(decodedCpmm.anchorB?.unixTs - decodedCpmm.anchorA.unixTs, 120n);
assert.equal(decodedCpmm.qLowerX64, 1n);
assert.equal(decodedCpmm.qUpperX64, 2n);
const behindRingCpmm = Buffer.from(pendingCpmm);
behindRingCpmm.writeBigUInt64LE(ringHeader.newestSlot - 1n, 8);
assert.equal(decodeCpmmQuietTemporalModuleV2(behindRingCpmm, ringHeader).ringNewestSlot, ringHeader.newestSlot - 1n);
const malformedCpmmModules = [
  (() => { const d = Buffer.from(qualifiedCpmm); d.set(Buffer.from("MTP1"), 0); return d; })(),
  (() => { const d = Buffer.from(qualifiedCpmm); d.writeUInt16LE(1, 4); return d; })(),
  (() => { const d = Buffer.from(qualifiedCpmm); d.writeUInt16LE(1, 16); return d; })(),
  (() => { const d = Buffer.from(qualifiedCpmm); d.writeUInt16LE(17, 18); return d; })(),
  (() => { const d = Buffer.from(qualifiedCpmm); d.writeUInt16LE(0, 18); return d; })(),
  (() => { const d = Buffer.from(qualifiedCpmm); d[20] = 1; return d; })(),
  (() => { const d = Buffer.from(qualifiedCpmm); d.fill(0, 24, 56); return d; })(),
  (() => { const d = Buffer.from(qualifiedCpmm); d.writeBigUInt64LE(ringHeader.newestSlot + 1n, 8); return d; })(),
  (() => { const d = Buffer.from(qualifiedCpmm); d.writeUInt16LE(15, 18); return d; })(),
  (() => { const d = Buffer.from(pendingCpmm); d.writeUInt16LE(1, 18); return d; })(),
  (() => { const d = Buffer.from(pendingCpmm); d.writeBigUInt64LE(1n, 160); return d; })(),
  (() => { const d = Buffer.from(qualifiedCpmm); d.writeBigUInt64LE(0n, 112 + 24); return d; })(),
  (() => { const d = Buffer.from(qualifiedCpmm); d.writeBigUInt64LE(99n, 112 + 24); return d; })(),
  (() => { const d = Buffer.from(qualifiedCpmm); d.writeBigUInt64LE(901n, 112 + 16); return d; })(),
  (() => { const d = Buffer.from(qualifiedCpmm); d.writeBigUInt64LE(1_120n, 112 + 16); return d; })(),
  (() => { const d = Buffer.from(qualifiedCpmm); d.writeUInt16LE(3, 18); return d; })(),
  (() => { const d = Buffer.from(qualifiedCpmm); d.writeBigUInt64LE(ringHeader.newestSlot + 1n, 112); return d; })(),
];
for (const malformed of malformedCpmmModules) assert.throws(() => decodeCpmmQuietTemporalModuleV2(malformed, ringHeader));
const temporalFeedId = Buffer.alloc(32, 73);
const [v1Default] = findSourceTemporalPda(temporalFeedId, 2);
const [v1Explicit] = findSourceTemporalPda(temporalFeedId, 2, 1);
const [v2Pda, v2Bump] = findSourceTemporalPda(temporalFeedId, 2, 2);
const [v2Direct, v2DirectBump] = PublicKey.findProgramAddressSync(
  [Buffer.from("source_temporal"), temporalFeedId, Buffer.from([2]), Buffer.from([2, 0])],
  MIMIR_PROGRAM_ID,
);
assert.ok(v1Default.equals(v1Explicit));
assert.ok(v2Pda.equals(v2Direct));
assert.equal(v2Bump, v2DirectBump);
assert.throws(() => findSourceTemporalPda(temporalFeedId, 2, 3), /UnsupportedSourceTemporalModuleVersion/);

const sourceBucketHeader = decodeSourceObservationBucketHeader(
  buildTestSourceObservationBucketHeader(),
);
assert.equal(sourceBucketHeader.updateCount, 2);
assert.equal(sourceBucketHeader.confidenceMaxBps, 17);
verifySourceObservationBucketHeader(
  sourceBucketHeader,
  TEST_FEED_ID,
  0,
  TEST_RING_VERSION,
  5,
  TEST_SNAPSHOT_SLOT,
  findSourceRingPda(TEST_FEED_ID, 0, TEST_RING_VERSION)[0].toBuffer(),
  TEST_PLAN_HASH,
);
const feedBucketHeader = decodeFeedObservationBucketHeader(
  buildTestFeedObservationBucketHeader(),
);
assert.equal(feedBucketHeader.sourceCount, 4);
assert.equal(feedBucketHeader.closePriceX64, TEST_TWAP_PRICE_X64 + 1_500n);
assert.deepEqual(
  feedBucketHeader.sourceCapEntries.map((entry) => entry.flags & 1),
  [1, 1],
);
assert.throws(
  () =>
    decodeFeedObservationBucketHeader(
      buildTestFeedObservationBucketHeader((data) => {
        data[FEED_BUCKET_OFFSETS.sourceTableCount] = 255;
      }),
    ),
  /InvalidAccountData/,
);
verifyFeedObservationBucketHeader(
  feedBucketHeader,
  TEST_FEED_ID,
  TEST_TWAP_VERSION,
  5,
  TEST_SNAPSHOT_SLOT,
  TEST_PLAN_HASH,
  Buffer.alloc(32, 12),
);
const twapHeader = decodeFeedTwapStateHeader(buildTestFeedTwapStateHeader());
assert.equal(twapHeader.maxConfidenceBps, 15);
assert.equal(twapHeader.maxDispersionBps, 8);
assert.deepEqual(
  twapHeader.sourceCapEntries.map((entry) => entry.flags & 1),
  [1, 1],
);
assert.throws(
  () => decodeFeedTwapStateHeader(buildTestFeedTwapStateHeader().subarray(0, 320)),
  /InvalidAccountData/,
);
assert.throws(
  () =>
    decodeFeedTwapStateHeader(
      buildTestFeedTwapStateHeader((data) => {
        data[TWAP_OFFSETS.sourceTableCount] = 255;
      }),
    ),
  /InvalidAccountData/,
);

type CapTableTestLayout = {
  name: string;
  sourceMask: number;
  attackerEcon: number;
  attackerCapital: number;
  attackerWeight: number;
  attackerCount: number;
  effectiveCount: number;
  attackerMask: number;
  tableCount: number;
  table: number;
  invalidError: RegExp;
  build: (overrides?: (data: Buffer) => void) => Buffer;
  decode: (data: Buffer) => unknown;
};

const capTableTestLayouts: readonly CapTableTestLayout[] = [
  {
    name: "feed bucket",
    sourceMask: FEED_BUCKET_OFFSETS.sourceMask,
    attackerEcon: FEED_BUCKET_OFFSETS.attackerSetEconLossFloorNative,
    attackerCapital:
      FEED_BUCKET_OFFSETS.attackerSetCapitalRequiredFloorNative,
    attackerWeight: FEED_BUCKET_OFFSETS.attackerSetWeightBps,
    attackerCount: FEED_BUCKET_OFFSETS.attackerSetSourceCount,
    effectiveCount: FEED_BUCKET_OFFSETS.effectiveSourceCount,
    attackerMask: FEED_BUCKET_OFFSETS.attackerSourceMask,
    tableCount: FEED_BUCKET_OFFSETS.sourceTableCount,
    table: FEED_BUCKET_OFFSETS.sourceTable,
    invalidError: /InvalidFeedBucket/,
    build: buildTestFeedObservationBucketHeader,
    decode: decodeFeedObservationBucketHeader,
  },
  {
    name: "TWAP",
    sourceMask: TWAP_OFFSETS.sourceMask,
    attackerEcon: TWAP_OFFSETS.attackerSetEconLossFloorWindowNative,
    attackerCapital:
      TWAP_OFFSETS.attackerSetCapitalRequiredFloorWindowNative,
    attackerWeight: TWAP_OFFSETS.attackerSetWeightBps,
    attackerCount: TWAP_OFFSETS.attackerSetSourceCount,
    effectiveCount: TWAP_OFFSETS.effectiveSourceCount,
    attackerMask: TWAP_OFFSETS.attackerSourceMask,
    tableCount: TWAP_OFFSETS.sourceTableCount,
    table: TWAP_OFFSETS.sourceTable,
    invalidError: /InvalidTwapState/,
    build: buildTestFeedTwapStateHeader,
    decode: decodeFeedTwapStateHeader,
  },
];

function capTableEntryOffset(
  layout: CapTableTestLayout,
  index: number,
): number {
  return layout.table + index * CAP_MODEL_SOURCE_ENTRY_LEN;
}

function assertCapTableRejected(
  invariant: string,
  mutate: (data: Buffer, layout: CapTableTestLayout) => void,
  expectedError?: RegExp,
): void {
  for (const layout of capTableTestLayouts) {
    assert.throws(
      () => layout.decode(layout.build((data) => mutate(data, layout))),
      expectedError ?? layout.invalidError,
      `${layout.name}: ${invariant}`,
    );
  }
}

function insertUnselectedDuplicate(
  data: Buffer,
  layout: CapTableTestLayout,
  beforeSelected: boolean,
): void {
  const firstOffset = capTableEntryOffset(layout, 0);
  const secondOffset = capTableEntryOffset(layout, 1);
  const thirdOffset = capTableEntryOffset(layout, 2);
  const first = Buffer.from(
    data.subarray(firstOffset, firstOffset + CAP_MODEL_SOURCE_ENTRY_LEN),
  );
  const second = Buffer.from(
    data.subarray(secondOffset, secondOffset + CAP_MODEL_SOURCE_ENTRY_LEN),
  );

  if (beforeSelected) {
    first.copy(data, firstOffset);
    data[firstOffset + SOURCE_CAP_ENTRY_OFFSETS.flags] = 0;
    first.copy(data, secondOffset);
  } else {
    first.copy(data, secondOffset);
    data[secondOffset + SOURCE_CAP_ENTRY_OFFSETS.flags] = 0;
  }
  second.copy(data, thirdOffset);
  data[layout.tableCount] = 3;
}

function assertUnselectedDuplicateAccepted(beforeSelected: boolean): void {
  for (const layout of capTableTestLayouts) {
    const data = layout.build((buffer) =>
      insertUnselectedDuplicate(buffer, layout, beforeSelected),
    );
    assert.equal(data.readUInt16LE(layout.attackerWeight), 5_000);
    assert.equal(readTestU128(data, layout.attackerEcon), 600_000n);
    assert.equal(readTestU128(data, layout.attackerCapital), 15_000n);
    assert.equal(data[layout.attackerCount], 2);
    assert.equal(data.readBigUInt64LE(layout.attackerMask), 3n);
    assert.doesNotThrow(
      () => layout.decode(data),
      `${layout.name}: unselected duplicate ${beforeSelected ? "before" : "after"} selected`,
    );
  }
}

assertUnselectedDuplicateAccepted(true);
assertUnselectedDuplicateAccepted(false);

assertCapTableRejected("selection uses flags bit zero", (data, layout) => {
  data[
    capTableEntryOffset(layout, 1) + SOURCE_CAP_ENTRY_OFFSETS.flags
  ] = 2;
});
assertCapTableRejected("selected entry count is exact", (data, layout) => {
  data[layout.attackerCount] = 1;
});
assertCapTableRejected("selected weight total is exact", (data, layout) => {
  data.writeUInt16LE(5_001, layout.attackerWeight);
});
assertCapTableRejected("selected economic total is exact", (data, layout) => {
  writeTestU128(data, layout.attackerEcon, 600_001n);
});
assertCapTableRejected("selected capital total is exact", (data, layout) => {
  writeTestU128(data, layout.attackerCapital, 15_001n);
});
assertCapTableRejected("selected source mask is exact", (data, layout) => {
  data.writeBigUInt64LE(1n, layout.attackerMask);
});
assertCapTableRejected("selected source indices are unique", (data, layout) => {
  data[
    capTableEntryOffset(layout, 1) + SOURCE_CAP_ENTRY_OFFSETS.sourceIndex
  ] = 0;
  data.writeBigUInt64LE(1n, layout.attackerMask);
});
assertCapTableRejected("source index belongs to source mask", (data, layout) => {
  data[
    capTableEntryOffset(layout, 1) + SOURCE_CAP_ENTRY_OFFSETS.sourceIndex
  ] = 4;
});
assertCapTableRejected("source index is bounded", (data, layout) => {
  data[
    capTableEntryOffset(layout, 1) + SOURCE_CAP_ENTRY_OFFSETS.sourceIndex
  ] = 64;
});
assertCapTableRejected("trailing entries are zero", (data, layout) => {
  data[capTableEntryOffset(layout, 2)] = 2;
}, /InvalidAccountData/);
assertCapTableRejected("entry weight is nonzero", (data, layout) => {
  data.writeUInt16LE(
    0,
    capTableEntryOffset(layout, 1) + SOURCE_CAP_ENTRY_OFFSETS.weightBps,
  );
});
assertCapTableRejected("entry weight is bounded", (data, layout) => {
  data.writeUInt16LE(
    10_001,
    capTableEntryOffset(layout, 1) + SOURCE_CAP_ENTRY_OFFSETS.weightBps,
  );
});
assertCapTableRejected("entry economic floor is nonzero", (data, layout) => {
  writeTestU128(
    data,
    capTableEntryOffset(layout, 1) +
      SOURCE_CAP_ENTRY_OFFSETS.econLossFloorNative,
    0n,
  );
});
assertCapTableRejected("entry capital floor is nonzero", (data, layout) => {
  writeTestU128(
    data,
    capTableEntryOffset(layout, 1) +
      SOURCE_CAP_ENTRY_OFFSETS.capitalRequiredFloorNative,
    0n,
  );
});
assertCapTableRejected("entry revision is nonzero", (data, layout) => {
  data.writeBigUInt64LE(
    0n,
    capTableEntryOffset(layout, 1) +
      SOURCE_CAP_ENTRY_OFFSETS.sourceSetRevision,
  );
});
assertCapTableRejected("selected economic sum does not overflow", (data, layout) => {
  writeTestU128(
    data,
    capTableEntryOffset(layout, 0) +
      SOURCE_CAP_ENTRY_OFFSETS.econLossFloorNative,
    (1n << 128n) - 1n,
  );
  writeTestU128(
    data,
    capTableEntryOffset(layout, 1) +
      SOURCE_CAP_ENTRY_OFFSETS.econLossFloorNative,
    1n,
  );
  writeTestU128(data, layout.attackerEcon, (1n << 128n) - 1n);
});
assertCapTableRejected("selected capital sum does not overflow", (data, layout) => {
  writeTestU128(
    data,
    capTableEntryOffset(layout, 0) +
      SOURCE_CAP_ENTRY_OFFSETS.capitalRequiredFloorNative,
    (1n << 128n) - 1n,
  );
  writeTestU128(
    data,
    capTableEntryOffset(layout, 1) +
      SOURCE_CAP_ENTRY_OFFSETS.capitalRequiredFloorNative,
    1n,
  );
  writeTestU128(data, layout.attackerCapital, (1n << 128n) - 1n);
});
assertCapTableRejected("selected count does not exceed effective count", (data, layout) => {
  data[layout.effectiveCount] = 1;
});
assertCapTableRejected("source table count is nonzero", (data, layout) => {
  data[layout.tableCount] = 0;
});
verifyFeedTwapStateHeader(
  twapHeader,
  TEST_FEED_ID,
  TEST_TWAP_VERSION,
  TEST_PLAN_HASH,
  TEST_CLOCK_SLOT,
  5,
);
assert.throws(
  () =>
    verifyFeedTwapStateHeader(
      decodeFeedTwapStateHeader(
        buildTestFeedTwapStateHeader((data) => {
          data.writeBigUInt64LE(TEST_CLOCK_SLOT - 6n, TWAP_OFFSETS.shortEndSlot);
        }),
      ),
      TEST_FEED_ID,
      TEST_TWAP_VERSION,
      TEST_PLAN_HASH,
      TEST_CLOCK_SLOT,
      5,
    ),
  /StaleSnapshot/,
);
verifyFeedTwapStateHeader(
  decodeFeedTwapStateHeader(
    buildTestFeedTwapStateHeader((data) => {
      data.writeBigUInt64LE(TEST_CLOCK_SLOT - 7n, TWAP_OFFSETS.mediumEndSlot);
      data.writeBigUInt64LE(TEST_CLOCK_SLOT - 8n, TWAP_OFFSETS.longEndSlot);
    }),
  ),
  TEST_FEED_ID,
  TEST_TWAP_VERSION,
  TEST_PLAN_HASH,
  TEST_CLOCK_SLOT,
  5,
);
for (const horizonOffset of [
  TWAP_OFFSETS.shortEndSlot,
  TWAP_OFFSETS.mediumEndSlot,
  TWAP_OFFSETS.longEndSlot,
]) {
  assert.throws(
    () =>
      verifyFeedTwapStateHeader(
        decodeFeedTwapStateHeader(
          buildTestFeedTwapStateHeader((data) => {
            data.writeBigUInt64LE(TEST_CLOCK_SLOT + 1n, horizonOffset);
          }),
        ),
        TEST_FEED_ID,
        TEST_TWAP_VERSION,
        TEST_PLAN_HASH,
        TEST_CLOCK_SLOT,
        5,
      ),
    /StaleSnapshot/,
  );
}
assert.throws(
  () =>
    verifyFeedTwapStateHeader(
      decodeFeedTwapStateHeader(
        buildTestFeedTwapStateHeader((data) => {
          data.writeBigUInt64LE(
            TEST_CLOCK_SLOT - 6n,
            TWAP_OFFSETS.sourceActivitySlotMin,
          );
        }),
      ),
      TEST_FEED_ID,
      TEST_TWAP_VERSION,
      TEST_PLAN_HASH,
      TEST_CLOCK_SLOT,
      5,
    ),
  /StaleSourceActivity/,
);

const depeg = buildTestSnapshotHeader();
depeg[OFFSETS.quoteStatus] = QuoteStatus.Depeg;
assert.throws(
  () =>
    verifySnapshotHeader(
      decodeFeedSnapshotHeader(depeg),
      defaultTestSnapshotPolicy(),
    ),
  /QuoteNotOk/,
);

const safetyOnlyRouteability = buildTestSnapshotHeader((data) => {
  data[OFFSETS.routeabilityStatus] = RouteabilityStatus.SafetyOnly;
});
assert.throws(
  () =>
    verifySnapshotHeader(
      decodeFeedSnapshotHeader(safetyOnlyRouteability),
      defaultTestSnapshotPolicy(),
    ),
  /InvalidRouteability/,
);

const truncated = buildTestSnapshotHeader().subarray(0, FEED_SNAPSHOT_MIN_HEADER_LEN - 1);
assert.throws(() => decodeFeedSnapshotHeader(truncated), /InvalidAccountData/);
assert.throws(
  () => decodeFeedSnapshotHeader(buildTestSnapshotHeader().subarray(0, 420)),
  /InvalidAccountData/,
);

const wrongMagic = buildTestSnapshotHeader();
wrongMagic[OFFSETS.magic] = "X".charCodeAt(0);
assert.throws(() => decodeFeedSnapshotHeader(wrongMagic), /InvalidMagic/);

const wrongVersion = buildTestSnapshotHeader();
wrongVersion.writeUInt16LE(1, OFFSETS.version);
assert.throws(
  () => decodeFeedSnapshotHeader(wrongVersion),
  /UnsupportedVersion/,
);

const wrongHeaderLen = buildTestSnapshotHeader();
wrongHeaderLen.writeUInt16LE(419, OFFSETS.headerLen);
assert.throws(
  () => decodeFeedSnapshotHeader(wrongHeaderLen),
  /InvalidHeaderLength/,
);

const invalidCapTierSafetyFactor = buildTestSnapshotHeader();
invalidCapTierSafetyFactor.writeUInt16LE(7, OFFSETS.capTierSafetyFactor);
assert.throws(
  () => decodeFeedSnapshotHeader(invalidCapTierSafetyFactor),
  /InvalidSnapshot/,
);

const invalidCapModelHash = buildTestSnapshotHeader();
invalidCapModelHash[OFFSETS.capModelHash] ^= 0xff;
assert.throws(
  () => decodeFeedSnapshotHeader(invalidCapModelHash),
  /InvalidSnapshot/,
);

const reservedEnum = buildTestSnapshotHeader();
reservedEnum[OFFSETS.riskTier] = 99;
assert.throws(() => decodeFeedSnapshotHeader(reservedEnum), /InvalidEnum/);

const futureSnapshot = buildTestSnapshotHeader((data) => {
  data.writeBigUInt64LE(200n, OFFSETS.snapshotSlot);
});
assert.throws(
  () =>
    verifySnapshotHeader(
      decodeFeedSnapshotHeader(futureSnapshot),
      defaultTestSnapshotPolicy(),
    ),
  /StaleSnapshot/,
);

const nativeException = buildTestSnapshotHeader((data) => {
  data[OFFSETS.anchorProvider] = AnchorProvider.NativeOnlyException;
  Buffer.from(TEST_NATIVE_EXCEPTION_HASH).copy(
    data,
    OFFSETS.nativeExceptionHash,
  );
});
assert.throws(
  () =>
    verifySnapshotHeader(
      decodeFeedSnapshotHeader(nativeException),
      defaultTestSnapshotPolicy(),
    ),
  /AnchorNotOk/,
);
verifySnapshotHeader(decodeFeedSnapshotHeader(nativeException), {
  ...defaultTestSnapshotPolicy(),
  expectedNativeExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
  flags: defaultTestSnapshotPolicy().flags | VerifyFlags.AllowNativeException,
});

for (const anchorProvider of [
  AnchorProvider.Pyth,
  AnchorProvider.Switchboard,
  AnchorProvider.Custom,
]) {
  verifySnapshotHeader(
    decodeFeedSnapshotHeader(
      buildTestSnapshotHeader((data) => {
        data[OFFSETS.anchorProvider] = anchorProvider;
      }),
    ),
    defaultTestSnapshotPolicy(),
  );
}

const noAnchor = buildTestSnapshotHeader((data) => {
  data[OFFSETS.anchorProvider] = AnchorProvider.None;
});
assert.throws(
  () =>
    verifySnapshotHeader(
      decodeFeedSnapshotHeader(noAnchor),
      defaultTestSnapshotPolicy(),
    ),
  /AnchorNotOk/,
);

for (const anchorStatus of [
  AnchorStatus.Missing,
  AnchorStatus.Stale,
  AnchorStatus.WideConfidence,
  AnchorStatus.Diverged,
  AnchorStatus.InvalidVerification,
]) {
  const weakAnchor = buildTestSnapshotHeader((data) => {
    data[OFFSETS.anchorStatus] = anchorStatus;
  });
  assert.throws(
    () =>
      verifySnapshotHeader(
        decodeFeedSnapshotHeader(weakAnchor),
        defaultTestSnapshotPolicy(),
      ),
    /AnchorNotOk/,
  );
}

const lowSources = buildTestSnapshotHeader((data) => {
  data[OFFSETS.sourceCount] = 3;
});
assert.throws(
  () =>
    verifySnapshotHeader(
      decodeFeedSnapshotHeader(lowSources),
      defaultTestSnapshotPolicy(),
    ),
  /InsufficientSourceCount/,
);

const lowVenues = buildTestSnapshotHeader((data) => {
  data[OFFSETS.venueCount] = 3;
});
assert.throws(
  () =>
    verifySnapshotHeader(
      decodeFeedSnapshotHeader(lowVenues),
      defaultTestSnapshotPolicy(),
    ),
  /InsufficientVenueCount/,
);

const lowCorrelation = buildTestSnapshotHeader((data) => {
  data[OFFSETS.correlationGroupCount] = 2;
});
assert.throws(
  () =>
    verifySnapshotHeader(
      decodeFeedSnapshotHeader(lowCorrelation),
      defaultTestSnapshotPolicy(),
    ),
  /InsufficientCorrelationGroupCount/,
);

const lowCoverage = buildTestSnapshotHeader((data) => {
  data.writeUInt16LE(8_999, OFFSETS.coverageRatioBps);
});
assert.throws(
  () =>
    verifySnapshotHeader(
      decodeFeedSnapshotHeader(lowCoverage),
      defaultTestSnapshotPolicy(),
    ),
  /InsufficientCoverage/,
);

const wideConfidence = buildTestSnapshotHeader((data) => {
  data.writeUInt16LE(51, OFFSETS.confidenceBps);
});
assert.throws(
  () =>
    verifySnapshotHeader(
      decodeFeedSnapshotHeader(wideConfidence),
      defaultTestSnapshotPolicy(),
    ),
  /ConfidenceTooWide/,
);

const wideDispersion = buildTestSnapshotHeader((data) => {
  data.writeUInt16LE(101, OFFSETS.dispersionBps);
});
assert.throws(
  () =>
    verifySnapshotHeader(
      decodeFeedSnapshotHeader(wideDispersion),
      defaultTestSnapshotPolicy(),
    ),
  /DispersionTooWide/,
);

const pausedFeedConfig = buildTestFeedConfigHeader((data) => {
  data[CONFIG_OFFSETS.lifecycleState] = FeedLifecycleState.Paused;
});
assert.throws(
  () =>
    verifyFeedConfigForSnapshot(
      decodeFeedConfigHeader(pausedFeedConfig),
      header,
      defaultTestSnapshotPolicy(),
    ),
  /FeedConfigNotActive/,
);

const pausedRegistry = buildTestOracleRegistryHeader((data) => {
  data[REGISTRY_OFFSETS.status] = RegistryStatus.Paused;
});
assert.throws(
  () =>
    verifyRegistryForSnapshot(
      decodeOracleRegistryHeader(pausedRegistry),
      header,
      feedConfigHeader,
    ),
  /RegistryNotActive/,
);

const pausedPlan = buildTestSourcingPlanHeader((data) => {
  data[PLAN_OFFSETS.status] = PlanStatus.Paused;
});
assert.throws(
  () =>
    verifySourcingPlanForSnapshot(
      decodeSourcingPlanHeader(pausedPlan),
      header,
      defaultTestSnapshotPolicy(),
      feedConfigHeader,
      registryHeader,
  ),
  /SourcingPlanNotActive/,
);
assert.throws(
  () =>
    verifySourcingPlanForSnapshot(
      sourcingPlanHeader,
      decodeFeedSnapshotHeader(
        buildTestSnapshotHeader((data) => {
          data[OFFSETS.riskTier] = RiskTier.TierB;
        }),
      ),
      defaultTestSnapshotPolicy(),
      feedConfigHeader,
      registryHeader,
    ),
  /InvalidRouteability/,
);

const unsupportedRegistry = buildTestOracleRegistryHeader((data) => {
  data.writeBigUInt64LE(0n, REGISTRY_OFFSETS.supportedAdapterMask);
});
assert.throws(
  () =>
    verifySourcingPlanForSnapshot(
      sourcingPlanHeader,
      header,
      defaultTestSnapshotPolicy(),
      feedConfigHeader,
      decodeOracleRegistryHeader(unsupportedRegistry),
    ),
  /InvalidPlan/,
);

const unsupportedAdapterPlan = buildTestSourcingPlanHeader((data) => {
  data.writeBigUInt64LE(2n, PLAN_OFFSETS.adapterMask);
});
assert.throws(
  () =>
    verifySourcingPlanForSnapshot(
      decodeSourcingPlanHeader(unsupportedAdapterPlan),
      header,
      defaultTestSnapshotPolicy(),
      feedConfigHeader,
      registryHeader,
    ),
  /InvalidPlan/,
);

const pausedSourceConfig = buildTestSourceConfigHeader(0, (data) => {
  data[SOURCE_OFFSETS.status] = SourceStatus.Paused;
});
assert.throws(
  () =>
    verifySourceConfigHeader(
      decodeSourceConfigHeader(pausedSourceConfig),
      TEST_FEED_ID,
      0,
    ),
  /SourceConfigNotActive/,
);

const zeroSourceProgram = buildTestSourceConfigHeader(0, (data) => {
  Buffer.alloc(32).copy(data, SOURCE_OFFSETS.programId);
});
assert.throws(
  () => decodeSourceConfigHeader(zeroSourceProgram),
  /InvalidSourceConfig/,
);

const pausedTwap = buildTestFeedTwapStateHeader((data) => {
  data[TWAP_OFFSETS.status] = TwapStatus.Paused;
});
assert.throws(
  () =>
    verifyFeedTwapStateHeader(
      decodeFeedTwapStateHeader(pausedTwap),
      TEST_FEED_ID,
      TEST_TWAP_VERSION,
      TEST_PLAN_HASH,
      TEST_CLOCK_SLOT,
      5,
    ),
  /TwapStateNotActive/,
);

const zeroTwapSourceMask = buildTestFeedTwapStateHeader((data) => {
  data.writeBigUInt64LE(0n, TWAP_OFFSETS.sourceMask);
});
assert.throws(
  () => decodeFeedTwapStateHeader(zeroTwapSourceMask),
  /InvalidTwapState/,
);

const zeroTwapShort = buildTestFeedTwapStateHeader((data) => {
  data.writeBigUInt64LE(0n, TWAP_OFFSETS.twapShortX64);
  data.writeBigUInt64LE(0n, TWAP_OFFSETS.twapShortX64 + 8);
});
assert.throws(
  () => decodeFeedTwapStateHeader(zeroTwapShort),
  /InvalidTwapState/,
);

const zeroTwapActivity = buildTestFeedTwapStateHeader((data) => {
  data.writeBigUInt64LE(0n, TWAP_OFFSETS.sourceActivitySlotMin);
});
assert.throws(
  () => decodeFeedTwapStateHeader(zeroTwapActivity),
  /InvalidTwapState/,
);

const invalidTwapConfidence = buildTestFeedTwapStateHeader((data) => {
  data.writeUInt16LE(10_001, TWAP_OFFSETS.maxConfidenceBps);
});
assert.throws(
  () => decodeFeedTwapStateHeader(invalidTwapConfidence),
  /InvalidTwapState/,
);

const invalidTwapDispersion = buildTestFeedTwapStateHeader((data) => {
  data.writeUInt16LE(10_001, TWAP_OFFSETS.maxDispersionBps);
});
assert.throws(
  () => decodeFeedTwapStateHeader(invalidTwapDispersion),
  /InvalidTwapState/,
);

const pausedSourceRing = buildTestSourceObservationRingHeader(0, (data) => {
  data[RING_OFFSETS.status] = SourceStatus.Paused;
});
assert.throws(
  () =>
    verifySourceObservationRingHeader(
      decodeSourceObservationRingHeader(pausedSourceRing),
      TEST_FEED_ID,
      0,
      TEST_RING_VERSION,
      TEST_PLAN_HASH,
      TEST_CLOCK_SLOT,
      5,
    ),
  /SourceRingNotActive/,
);

const zeroSourceRingSamples = buildTestSourceObservationRingHeader(
  0,
  (data) => {
    data.writeUInt16LE(0, RING_OFFSETS.sampleCount);
  },
);
assert.throws(
  () => decodeSourceObservationRingHeader(zeroSourceRingSamples),
  /InvalidSourceRing/,
);

const zeroSourceRingPrice = buildTestSourceObservationRingHeader(0, (data) => {
  data.writeBigUInt64LE(0n, RING_OFFSETS.lastPriceX64);
  data.writeBigUInt64LE(0n, RING_OFFSETS.lastPriceX64 + 8);
});
assert.throws(
  () => decodeSourceObservationRingHeader(zeroSourceRingPrice),
  /InvalidSourceRing/,
);

const pausedSourceBucket = buildTestSourceObservationBucketHeader(0, (data) => {
  data[SOURCE_BUCKET_OFFSETS.status] = SourceStatus.Paused;
});
assert.throws(
  () =>
    verifySourceObservationBucketHeader(
      decodeSourceObservationBucketHeader(pausedSourceBucket),
      TEST_FEED_ID,
      0,
      TEST_RING_VERSION,
      5,
      TEST_SNAPSHOT_SLOT,
      findSourceRingPda(TEST_FEED_ID, 0, TEST_RING_VERSION)[0].toBuffer(),
      TEST_PLAN_HASH,
    ),
  /SourceBucketNotActive/,
);

const zeroSourceBucketUpdates = buildTestSourceObservationBucketHeader(0, (data) => {
  data.writeUInt16LE(0, SOURCE_BUCKET_OFFSETS.updateCount);
});
assert.throws(
  () => decodeSourceObservationBucketHeader(zeroSourceBucketUpdates),
  /InvalidSourceBucket/,
);

const invalidSourceBucketConfidence = buildTestSourceObservationBucketHeader(0, (data) => {
  data.writeUInt16LE(10_001, SOURCE_BUCKET_OFFSETS.confidenceMaxBps);
});
assert.throws(
  () => decodeSourceObservationBucketHeader(invalidSourceBucketConfidence),
  /InvalidSourceBucket/,
);

const pausedFeedBucket = buildTestFeedObservationBucketHeader((data) => {
  data[FEED_BUCKET_OFFSETS.status] = TwapStatus.Paused;
});
assert.throws(
  () =>
    verifyFeedObservationBucketHeader(
      decodeFeedObservationBucketHeader(pausedFeedBucket),
      TEST_FEED_ID,
      TEST_TWAP_VERSION,
      5,
      TEST_SNAPSHOT_SLOT,
      TEST_PLAN_HASH,
      Buffer.alloc(32, 12),
    ),
  /FeedBucketNotActive/,
);

const zeroFeedBucketSources = buildTestFeedObservationBucketHeader((data) => {
  data[FEED_BUCKET_OFFSETS.sourceCount] = 0;
});
assert.throws(
  () => decodeFeedObservationBucketHeader(zeroFeedBucketSources),
  /InvalidFeedBucket/,
);

const invalidFeedBucketDispersion = buildTestFeedObservationBucketHeader((data) => {
  data.writeUInt16LE(10_001, FEED_BUCKET_OFFSETS.maxDispersionBps);
});
assert.throws(
  () => decodeFeedObservationBucketHeader(invalidFeedBucketDispersion),
  /InvalidFeedBucket/,
);

const futureSourceRing = buildTestSourceObservationRingHeader(0, (data) => {
  data.writeBigUInt64LE(TEST_CLOCK_SLOT + 1n, RING_OFFSETS.newestSlot);
  data.writeBigUInt64LE(TEST_CLOCK_SLOT + 1n, RING_OFFSETS.lastActivitySlot);
});
assert.throws(
  () =>
    verifySourceObservationRingHeader(
      decodeSourceObservationRingHeader(futureSourceRing),
      TEST_FEED_ID,
      0,
      TEST_RING_VERSION,
      TEST_PLAN_HASH,
      TEST_CLOCK_SLOT,
      5,
    ),
  /StaleSourceActivity/,
);

const zeroPlanHash = buildTestSourcingPlanHeader((data) => {
  Buffer.alloc(32).copy(data, PLAN_OFFSETS.planHash);
});
assert.throws(
  () =>
    verifySourcingPlanForSnapshot(
      decodeSourcingPlanHeader(zeroPlanHash),
      header,
      defaultTestSnapshotPolicy(),
      feedConfigHeader,
      registryHeader,
    ),
  /InvalidPlan/,
);

const zeroSourceSetHash = buildTestSourcingPlanHeader((data) => {
  Buffer.alloc(32).copy(data, PLAN_OFFSETS.sourceSetHash);
});
assert.throws(
  () =>
    verifySourcingPlanForSnapshot(
      decodeSourcingPlanHeader(zeroSourceSetHash),
      header,
      defaultTestSnapshotPolicy(),
      feedConfigHeader,
      registryHeader,
    ),
  /InvalidSourcingPlanAccountHash/,
);

const payer = Keypair.generate();
const snapshot = findFeedSnapshotPda(TEST_FEED_ID)[0];
const feedConfig = findFeedConfigPda(TEST_FEED_ID)[0];
const feedReservation = findFeedReservationPda(TEST_FEED_ID)[0];
const feedTwap = findFeedTwapPda(TEST_FEED_ID, TEST_TWAP_VERSION)[0];
const feedBucket = findFeedBucketPda(TEST_FEED_ID, TEST_TWAP_VERSION, 5, TEST_SNAPSHOT_SLOT)[0];
const registry = findOracleRegistryPda()[0];
const sourceConfig = findSourceConfigPda(TEST_FEED_ID, 0)[0];
const sourceRing = findSourceRingPda(TEST_FEED_ID, 0, TEST_RING_VERSION)[0];
const sourceBucket = findSourceBucketPda(TEST_FEED_ID, 0, TEST_RING_VERSION, 5, 100n)[0];
const sourceConfig1 = findSourceConfigPda(TEST_FEED_ID, 1)[0];
const sourceRing1 = findSourceRingPda(TEST_FEED_ID, 1, TEST_RING_VERSION)[0];
const sourceConfig2 = findSourceConfigPda(TEST_FEED_ID, 2)[0];
const sourceRing2 = findSourceRingPda(TEST_FEED_ID, 2, TEST_RING_VERSION)[0];
const sourceConfig3 = findSourceConfigPda(TEST_FEED_ID, 3)[0];
const sourceRing3 = findSourceRingPda(TEST_FEED_ID, 3, TEST_RING_VERSION)[0];
const sourceConfig4 = findSourceConfigPda(TEST_FEED_ID, 4)[0];
const sourceRing4 = findSourceRingPda(TEST_FEED_ID, 4, TEST_RING_VERSION)[0];
const sourcingPlan = findSourcingPlanPda(
  TEST_FEED_ID,
  header.sourcingPlanId,
  header.sourcingPlanVersion,
)[0];
function cpmmRefreshArgs(sourceIndex: number, expectedPrevNewestSlot: bigint) {
  return {
    feedId: TEST_FEED_ID,
    sourceIndex,
    ringVersion: TEST_RING_VERSION,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedPrevNewestSlot,
    expectedPlanHash: TEST_PLAN_HASH,
  };
}
const accountHeader = verifyFeedSnapshotAccount({
  snapshot,
  owner: MIMIR_PROGRAM_ID,
  data: buildTestSnapshotHeader(),
  policy: canonicalSnapshotPolicy,
});
assert.equal(Buffer.from(accountHeader.feedId).equals(TEST_FEED_ID), true);
assert.throws(
  () =>
    verifyFeedSnapshotAccount({
      snapshot: Keypair.generate().publicKey,
      owner: MIMIR_PROGRAM_ID,
      data: buildTestSnapshotHeader(),
      policy: canonicalSnapshotPolicy,
    }),
  /InvalidSnapshotAddress/,
);
assert.throws(
  () =>
    verifyFeedSnapshotAccount({
      snapshot,
      owner: PublicKey.default,
      data: buildTestSnapshotHeader(),
      policy: defaultTestSnapshotPolicy(),
    }),
  /InvalidAccountOwner/,
);
assert.throws(
  () =>
    verifyFeedSnapshotAccount({
      snapshot,
      owner: MIMIR_PROGRAM_ID,
      data: buildTestSnapshotHeader((data) =>
        Buffer.alloc(32, 9).copy(data, OFFSETS.feedConfig),
      ),
      policy: defaultTestSnapshotPolicy(),
    }),
  /InvalidFeedConfigAddress/,
);
const reservationAccountHeader = verifyFeedReservationAccount({
  feedReservation,
  owner: MIMIR_PROGRAM_ID,
  data: buildTestFeedReservationHeader(),
  expectedFeedId: TEST_FEED_ID,
  expectedAuthority: TEST_GOVERNANCE_AUTHORITY,
});
assert.equal(reservationAccountHeader.maxRiskTier, RiskTier.TierA);
assert.throws(
  () =>
    verifyFeedReservationAccount({
      feedReservation: Keypair.generate().publicKey,
      owner: MIMIR_PROGRAM_ID,
      data: buildTestFeedReservationHeader(),
      expectedFeedId: TEST_FEED_ID,
    }),
  /InvalidFeedReservationAddress/,
);
assert.throws(
  () =>
    decodeFeedReservationHeader(
      buildTestFeedReservationHeader(TEST_GOVERNANCE_AUTHORITY, (data) => {
        data.writeUInt32LE(1, RESERVATION_OFFSETS.flags);
      }),
    ),
  /InvalidFeedReservation/,
);
assert.throws(
  () =>
    decodeFeedReservationHeader(
      buildTestFeedReservationHeader(TEST_GOVERNANCE_AUTHORITY, (data) => {
        data[RESERVATION_OFFSETS.maxRiskTier] = RiskTier.Unrated;
      }),
    ),
  /InvalidFeedReservation/,
);

const livePolicy = {
  ...defaultTestSnapshotPolicy(),
  flags: defaultTestSnapshotPolicy().flags | VerifyFlags.RequireLiveFeedConfig,
};
verifyFeedSnapshotAccount({
  snapshot,
  owner: MIMIR_PROGRAM_ID,
  data: buildTestSnapshotHeader(),
  policy: livePolicy,
  feedConfig: {
    pubkey: feedConfig,
    owner: MIMIR_PROGRAM_ID,
    data: buildTestFeedConfigHeader(),
  },
});
const registryPolicy = {
  ...livePolicy,
  flags: livePolicy.flags | VerifyFlags.RequireLiveRegistry,
};
verifyFeedSnapshotAccount({
  snapshot,
  owner: MIMIR_PROGRAM_ID,
  data: buildTestSnapshotHeader(),
  policy: registryPolicy,
  feedConfig: {
    pubkey: feedConfig,
    owner: MIMIR_PROGRAM_ID,
    data: buildTestFeedConfigHeader(),
  },
  registry: {
    pubkey: registry,
    owner: MIMIR_PROGRAM_ID,
    data: buildTestOracleRegistryHeader(),
  },
});
const planPolicy = {
  ...registryPolicy,
  flags: registryPolicy.flags | VerifyFlags.RequireLiveSourcingPlan,
};
verifyFeedSnapshotAccount({
  snapshot,
  owner: MIMIR_PROGRAM_ID,
  data: buildTestSnapshotHeader(),
  policy: planPolicy,
  feedConfig: {
    pubkey: feedConfig,
    owner: MIMIR_PROGRAM_ID,
    data: buildTestFeedConfigHeader(),
  },
  registry: {
    pubkey: registry,
    owner: MIMIR_PROGRAM_ID,
    data: buildTestOracleRegistryHeader(),
  },
  sourcingPlan: {
    pubkey: sourcingPlan,
    owner: MIMIR_PROGRAM_ID,
    data: buildTestSourcingPlanHeader(),
  },
});
assert.throws(
  () =>
    verifyFeedSnapshotAccount({
      snapshot,
      owner: MIMIR_PROGRAM_ID,
      data: buildTestSnapshotHeader(),
      policy: planPolicy,
      feedConfig: {
        pubkey: feedConfig,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestFeedConfigHeader(),
      },
      registry: {
        pubkey: registry,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestOracleRegistryHeader((data) => {
          data.writeBigUInt64LE(0n, REGISTRY_OFFSETS.supportedAdapterMask);
        }),
      },
      sourcingPlan: {
        pubkey: sourcingPlan,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestSourcingPlanHeader(),
      },
    }),
  /InvalidRegistry/,
);
const twapPolicy = {
  ...planPolicy,
  expectedTwapRevision: 1n,
  flags: planPolicy.flags | VerifyFlags.RequireLiveTwapState,
};
const buildTestProducerBoundSnapshotHeader = (overrides?: (data: Buffer) => void) => {
  const data = buildTestSnapshotHeader();
  const delta = (TEST_TWAP_PRICE_X64 * 15n + 9_999n) / 10_000n;
  writeTestU128(data, OFFSETS.priceLowerX64, TEST_TWAP_PRICE_X64 - delta);
  writeTestU128(data, OFFSETS.priceUpperX64, TEST_TWAP_PRICE_X64 + delta);
  overrides?.(data);
  return data;
};
verifyFeedSnapshotAccount({
  snapshot,
  owner: MIMIR_PROGRAM_ID,
  data: buildTestProducerBoundSnapshotHeader(),
  policy: twapPolicy,
  feedConfig: {
    pubkey: feedConfig,
    owner: MIMIR_PROGRAM_ID,
    data: buildTestFeedConfigHeader(),
  },
  registry: {
    pubkey: registry,
    owner: MIMIR_PROGRAM_ID,
    data: buildTestOracleRegistryHeader(),
  },
  sourcingPlan: {
    pubkey: sourcingPlan,
    owner: MIMIR_PROGRAM_ID,
    data: buildTestSourcingPlanHeader(),
  },
  feedTwap: {
    pubkey: feedTwap,
    owner: MIMIR_PROGRAM_ID,
    data: buildTestFeedTwapStateHeader(),
  },
});
const verifyTestConfidenceBounds = (
  priceX64: bigint,
  confidenceBps: number,
  priceLowerX64: bigint,
  priceUpperX64: bigint,
) => verifyFeedSnapshotAccount({
  snapshot,
  owner: MIMIR_PROGRAM_ID,
  data: buildTestProducerBoundSnapshotHeader((data) => {
    writeTestU128(data, OFFSETS.priceX64, priceX64);
    writeTestU128(data, OFFSETS.priceLowerX64, priceLowerX64);
    writeTestU128(data, OFFSETS.priceUpperX64, priceUpperX64);
    data.writeUInt16LE(confidenceBps, OFFSETS.confidenceBps);
  }),
  policy: twapPolicy,
  feedConfig: { pubkey: feedConfig, owner: MIMIR_PROGRAM_ID, data: buildTestFeedConfigHeader() },
  registry: { pubkey: registry, owner: MIMIR_PROGRAM_ID, data: buildTestOracleRegistryHeader() },
  sourcingPlan: { pubkey: sourcingPlan, owner: MIMIR_PROGRAM_ID, data: buildTestSourcingPlanHeader() },
  feedTwap: { pubkey: feedTwap, owner: MIMIR_PROGRAM_ID, data: buildTestFeedTwapStateHeader((data) => {
    writeTestU128(data, TWAP_OFFSETS.twapShortX64, priceX64);
    data.writeUInt16LE(confidenceBps, TWAP_OFFSETS.maxConfidenceBps);
  }) },
});
verifyTestConfidenceBounds(10_001n, 0, 10_001n, 10_001n);
verifyTestConfidenceBounds(10_001n, 1, 9_999n, 10_003n);
assert.throws(() => verifyTestConfidenceBounds(1n, 1, 0n, 2n), /Invalid/);
const u128Max = (1n << 128n) - 1n;
assert.throws(() => verifyTestConfidenceBounds(u128Max, 1, u128Max - 1n, u128Max), /InvalidTwapState/);
assert.throws(() => verifyTestConfidenceBounds(10_001n, 1, 10_000n, 10_003n), /InvalidTwapState/);
assert.throws(() => verifyTestConfidenceBounds(10_001n, 1, 9_999n, 10_002n), /InvalidTwapState/);
assert.throws(
  () =>
    verifyFeedSnapshotAccount({
      snapshot,
      owner: MIMIR_PROGRAM_ID,
      data: buildTestProducerBoundSnapshotHeader((data) => {
        data.writeBigUInt64LE(0b0111n, OFFSETS.sourceMask);
      }),
      policy: twapPolicy,
      feedConfig: {
        pubkey: feedConfig,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestFeedConfigHeader(),
      },
      registry: {
        pubkey: registry,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestOracleRegistryHeader(),
      },
      sourcingPlan: {
        pubkey: sourcingPlan,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestSourcingPlanHeader(),
      },
      feedTwap: {
        pubkey: feedTwap,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestFeedTwapStateHeader(),
      },
    }),
  /InvalidSnapshot/,
);
assert.throws(
  () =>
    verifyFeedSnapshotAccount({
      snapshot,
      owner: MIMIR_PROGRAM_ID,
      data: buildTestProducerBoundSnapshotHeader((data) => {
        data[OFFSETS.sourceCount] = 5;
      }),
      policy: twapPolicy,
      feedConfig: {
        pubkey: feedConfig,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestFeedConfigHeader(),
      },
      registry: {
        pubkey: registry,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestOracleRegistryHeader(),
      },
      sourcingPlan: {
        pubkey: sourcingPlan,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestSourcingPlanHeader(),
      },
      feedTwap: {
        pubkey: feedTwap,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestFeedTwapStateHeader(),
      },
    }),
  /InvalidSnapshot/,
);
const sourceAccountHeader = verifySourceConfigAccount({
  sourceConfig,
  owner: MIMIR_PROGRAM_ID,
  data: buildTestSourceConfigHeader(),
  expectedFeedId: TEST_FEED_ID,
  expectedSourceIndex: 0,
});
assert.equal(sourceAccountHeader.sourceIndex, 0);
const twapAccountHeader = verifyFeedTwapStateAccount({
  feedTwap,
  owner: MIMIR_PROGRAM_ID,
  data: buildTestFeedTwapStateHeader(),
  expectedFeedId: TEST_FEED_ID,
  expectedTwapVersion: TEST_TWAP_VERSION,
  expectedPlanHash: TEST_PLAN_HASH,
  clockSlot: TEST_CLOCK_SLOT,
  maxTwapAgeSlots: 5,
});
assert.equal(twapAccountHeader.twapVersion, TEST_TWAP_VERSION);
const sourceRingAccountHeader = verifySourceObservationRingAccount({
  sourceRing,
  owner: MIMIR_PROGRAM_ID,
  data: buildTestSourceObservationRingHeader(),
  expectedFeedId: TEST_FEED_ID,
  expectedSourceIndex: 0,
  expectedRingVersion: TEST_RING_VERSION,
  expectedPlanHash: TEST_PLAN_HASH,
  clockSlot: TEST_CLOCK_SLOT,
  maxObservationAgeSlots: 5,
  sourceConfig: {
    pubkey: sourceConfig,
    owner: MIMIR_PROGRAM_ID,
    data: buildTestSourceConfigHeader(),
  },
});
assert.equal(sourceRingAccountHeader.ringVersion, TEST_RING_VERSION);
const sourceBucketAccountHeader = verifySourceObservationBucketAccount({
  sourceBucket,
  owner: MIMIR_PROGRAM_ID,
  data: buildTestSourceObservationBucketHeader(),
  expectedFeedId: TEST_FEED_ID,
  expectedSourceIndex: 0,
  expectedRingVersion: TEST_RING_VERSION,
  expectedBucketSpanSlots: 5,
  expectedBucketStartSlot: TEST_SNAPSHOT_SLOT,
  expectedSourceRing: sourceRing,
  expectedPlanHash: TEST_PLAN_HASH,
});
assert.equal(sourceBucketAccountHeader.updateCount, 2);
const feedBucketAccountHeader = verifyFeedObservationBucketAccount({
  feedBucket,
  owner: MIMIR_PROGRAM_ID,
  data: buildTestFeedObservationBucketHeader(),
  expectedFeedId: TEST_FEED_ID,
  expectedTwapVersion: TEST_TWAP_VERSION,
  expectedBucketSpanSlots: 5,
  expectedBucketStartSlot: TEST_SNAPSHOT_SLOT,
  expectedPlanHash: TEST_PLAN_HASH,
  expectedCorrelationMaskHash: Buffer.alloc(32, 12),
});
assert.equal(feedBucketAccountHeader.sourceBucketUpdateCountSum, 8n);
assert.throws(
  () =>
    verifySourceConfigAccount({
      sourceConfig: Keypair.generate().publicKey,
      owner: MIMIR_PROGRAM_ID,
      data: buildTestSourceConfigHeader(),
      expectedFeedId: TEST_FEED_ID,
      expectedSourceIndex: 0,
    }),
  /InvalidSourceConfigAddress/,
);
assert.throws(
  () =>
    verifySourceObservationRingAccount({
      sourceRing: Keypair.generate().publicKey,
      owner: MIMIR_PROGRAM_ID,
      data: buildTestSourceObservationRingHeader(),
      expectedFeedId: TEST_FEED_ID,
      expectedSourceIndex: 0,
      expectedRingVersion: TEST_RING_VERSION,
      expectedPlanHash: TEST_PLAN_HASH,
      clockSlot: TEST_CLOCK_SLOT,
      maxObservationAgeSlots: 5,
    }),
  /InvalidSourceRingAddress/,
);
assert.throws(
  () =>
    verifySourceObservationBucketAccount({
      sourceBucket: Keypair.generate().publicKey,
      owner: MIMIR_PROGRAM_ID,
      data: buildTestSourceObservationBucketHeader(),
      expectedFeedId: TEST_FEED_ID,
      expectedSourceIndex: 0,
      expectedRingVersion: TEST_RING_VERSION,
      expectedBucketSpanSlots: 5,
      expectedBucketStartSlot: TEST_SNAPSHOT_SLOT,
      expectedSourceRing: sourceRing,
      expectedPlanHash: TEST_PLAN_HASH,
    }),
  /InvalidSourceBucketAddress/,
);
assert.throws(
  () =>
    verifyFeedObservationBucketAccount({
      feedBucket: Keypair.generate().publicKey,
      owner: MIMIR_PROGRAM_ID,
      data: buildTestFeedObservationBucketHeader(),
      expectedFeedId: TEST_FEED_ID,
      expectedTwapVersion: TEST_TWAP_VERSION,
      expectedBucketSpanSlots: 5,
      expectedBucketStartSlot: TEST_SNAPSHOT_SLOT,
      expectedPlanHash: TEST_PLAN_HASH,
      expectedCorrelationMaskHash: Buffer.alloc(32, 12),
    }),
  /InvalidFeedBucketAddress/,
);
assert.throws(
  () =>
    verifyFeedSnapshotAccount({
      snapshot,
      owner: MIMIR_PROGRAM_ID,
      data: buildTestProducerBoundSnapshotHeader(),
      policy: livePolicy,
    }),
  /MissingFeedConfig/,
);
assert.throws(
  () =>
    verifyFeedSnapshotAccount({
      snapshot,
      owner: MIMIR_PROGRAM_ID,
      data: buildTestSnapshotHeader(),
      policy: registryPolicy,
      feedConfig: {
        pubkey: feedConfig,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestFeedConfigHeader(),
      },
    }),
  /MissingRegistry/,
);
assert.throws(
  () =>
    verifyFeedSnapshotAccount({
      snapshot,
      owner: MIMIR_PROGRAM_ID,
      data: buildTestSnapshotHeader(),
      policy: planPolicy,
      feedConfig: {
        pubkey: feedConfig,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestFeedConfigHeader(),
      },
      registry: {
        pubkey: registry,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestOracleRegistryHeader(),
      },
    }),
  /MissingSourcingPlan/,
);
assert.throws(
  () =>
    verifyFeedSnapshotAccount({
      snapshot,
      owner: MIMIR_PROGRAM_ID,
      data: buildTestSnapshotHeader(),
      policy: twapPolicy,
      feedConfig: {
        pubkey: feedConfig,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestFeedConfigHeader(),
      },
      registry: {
        pubkey: registry,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestOracleRegistryHeader(),
      },
      sourcingPlan: {
        pubkey: sourcingPlan,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestSourcingPlanHeader(),
      },
    }),
  /MissingFeedTwap/,
);

const verifyWithTwap = createVerifySnapshotInstruction({
  snapshot,
  feedConfig,
  registry,
  sourcingPlan,
  feedTwap,
  policy: {
    ...twapPolicy,
    expectedSnapshotRevision: 1n,
    expectedTwapRevision: 1n,
  },
});
assert.equal(verifyWithTwap.data.length, 188);
assert.equal(verifyWithTwap.keys.length, 5);
assert.equal(verifyWithTwap.keys[4].pubkey.equals(feedTwap), true);
assert.throws(
  () =>
    createVerifySnapshotInstruction({
      snapshot,
      policy: {
        ...defaultTestSnapshotPolicy(),
        expectedTwapRevision: 1n,
      },
    }),
  /InvalidSnapshotPolicy/,
);
assert.throws(
  () =>
    verifyFeedSnapshotAccount({
      snapshot,
      owner: MIMIR_PROGRAM_ID,
      data: buildTestSnapshotHeader(),
      policy: {
        ...twapPolicy,
        expectedTwapRevision: 9n,
      },
      feedConfig: {
        pubkey: feedConfig,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestFeedConfigHeader(),
      },
      registry: {
        pubkey: registry,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestOracleRegistryHeader(),
      },
      sourcingPlan: {
        pubkey: sourcingPlan,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestSourcingPlanHeader(),
      },
      feedTwap: {
        pubkey: feedTwap,
        owner: MIMIR_PROGRAM_ID,
        data: buildTestFeedTwapStateHeader(),
      },
    }),
  /UnexpectedTwapRevision/,
);
assert.throws(
  () =>
    createVerifySnapshotInstruction({
      snapshot,
      feedConfig,
      registry,
      sourcingPlan,
      policy: twapPolicy,
    }),
  /MissingFeedTwap/,
);

const refreshTwap = createRefreshFeedTwapFromRingsInstruction({
  feedTwap,
  sourcingPlan,
  sourceRings: [sourceRing],
  policy: defaultTestRefreshTwapPolicy(),
});
assert.equal(refreshTwap.data.length, 54);
assert.equal(refreshTwap.keys.length, 3);
assert.equal(refreshTwap.keys[0].pubkey.equals(feedTwap), true);
assert.equal(refreshTwap.keys[0].isWritable, true);
assert.equal(refreshTwap.keys[1].pubkey.equals(sourcingPlan), true);
assert.equal(refreshTwap.keys[1].isWritable, false);
assert.equal(refreshTwap.keys[2].pubkey.equals(sourceRing), true);
assert.equal(refreshTwap.keys[2].isWritable, false);
assert.throws(
  () =>
    createRefreshFeedTwapFromRingsInstruction({
      feedTwap,
      sourcingPlan,
      sourceRings: [sourceRing],
      policy: {
        ...defaultTestRefreshTwapPolicy(),
        expectedPrevRevision: 2n,
        expectedNewRevision: 2n,
      },
    }),
  /InvalidRefreshTwapPolicy/,
);

const fusedRingsSnapshot = createRefreshFeedTwapFromRingsAndSnapshotInstruction({
  snapshot,
  feedConfig,
  registry,
  sourcingPlan,
  feedTwap,
  sourceConfigs: [sourceConfig, sourceConfig1, sourceConfig2, sourceConfig3],
  sourceRings: [sourceRing, sourceRing1, sourceRing2, sourceRing3],
  refresh: {
    twapPolicy: {
      ...defaultTestRefreshTwapPolicy(),
      expectedPrevRevision: 1n,
      expectedNewRevision: 2n,
    },
    maxTwapAgeSlots: 5,
    expectedPrevSnapshotRevision: 1n,
    expectedNewSnapshotRevision: 2n,
    sourceCount: 4,
  },
});
const fusedRingsSnapshotInitial = createRefreshFeedTwapFromRingsAndSnapshotInstruction({
  snapshot,
  feedConfig,
  registry,
  sourcingPlan,
  feedTwap,
  sourceConfigs: [sourceConfig, sourceConfig1, sourceConfig2, sourceConfig3],
  sourceRings: [sourceRing, sourceRing1, sourceRing2, sourceRing3],
  refresh: {
    twapPolicy: {
      ...defaultTestRefreshTwapPolicy(),
      expectedPrevRevision: 0n,
      expectedNewRevision: 1n,
    },
    maxTwapAgeSlots: 5,
    expectedPrevSnapshotRevision: 0n,
    expectedNewSnapshotRevision: 1n,
    sourceCount: 4,
  },
});
assert.equal(fusedRingsSnapshotInitial.data[0], REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_TAG);
assert.equal(fusedRingsSnapshotInitial.data.readBigUInt64LE(38), 0n);
assert.equal(fusedRingsSnapshotInitial.data.readBigUInt64LE(46), 1n);
assert.equal(fusedRingsSnapshot.data.readBigUInt64LE(38), 1n);
assert.equal(fusedRingsSnapshot.data.readBigUInt64LE(46), 2n);
const fusedRingsSnapshotInitialWithExistingSnapshot =
  createRefreshFeedTwapFromRingsAndSnapshotInstruction({
    snapshot,
    feedConfig,
    registry,
    sourcingPlan,
    feedTwap,
    sourceConfigs: [sourceConfig],
    sourceRings: [sourceRing],
    refresh: {
      twapPolicy: {
        ...defaultTestRefreshTwapPolicy(),
        expectedPrevRevision: 0n,
        expectedNewRevision: 1n,
      },
      maxTwapAgeSlots: 5,
      expectedPrevSnapshotRevision: 1n,
      expectedNewSnapshotRevision: 2n,
      sourceCount: 1,
    },
  });
assert.equal(fusedRingsSnapshotInitialWithExistingSnapshot.data[0], 60);
assert.equal(fusedRingsSnapshotInitialWithExistingSnapshot.data.length, 73);
assert.equal(
  fusedRingsSnapshotInitialWithExistingSnapshot.data.readBigUInt64LE(38),
  0n,
);
assert.equal(
  fusedRingsSnapshotInitialWithExistingSnapshot.data.readBigUInt64LE(46),
  1n,
);
assert.equal(
  fusedRingsSnapshotInitialWithExistingSnapshot.data.readBigUInt64LE(56),
  1n,
);
assert.equal(
  fusedRingsSnapshotInitialWithExistingSnapshot.data.readBigUInt64LE(64),
  2n,
);
assert.equal(fusedRingsSnapshotInitialWithExistingSnapshot.data[72], 1);
for (const [expectedPrevRevision, expectedNewRevision] of [[0n, 2n], [1n, 1n]]) {
  assert.throws(
    () => createRefreshFeedTwapFromRingsAndSnapshotInstruction({
      snapshot,
      feedConfig,
      registry,
      sourcingPlan,
      feedTwap,
      sourceConfigs: [sourceConfig],
      sourceRings: [sourceRing],
      refresh: {
        twapPolicy: {
          ...defaultTestRefreshTwapPolicy(),
          expectedPrevRevision,
          expectedNewRevision,
        },
        maxTwapAgeSlots: 5,
        expectedPrevSnapshotRevision: 0n,
        expectedNewSnapshotRevision: 1n,
        sourceCount: 1,
      },
    }),
  );
}
assert.equal(
  fusedRingsSnapshot.data.length,
  1 + REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_LEN,
);
assert.equal(fusedRingsSnapshot.data[0], REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_TAG);
assert.equal(fusedRingsSnapshot.keys.length, 13);
assert.equal(fusedRingsSnapshot.keys[0].pubkey.equals(snapshot), true);
assert.equal(fusedRingsSnapshot.keys[0].isWritable, true);
assert.equal(fusedRingsSnapshot.keys[4].pubkey.equals(feedTwap), true);
assert.equal(fusedRingsSnapshot.keys[4].isWritable, true);
assert.equal(fusedRingsSnapshot.keys[5].pubkey.equals(sourceConfig), true);
assert.equal(fusedRingsSnapshot.keys[9].pubkey.equals(sourceRing), true);
assert.throws(
  () =>
    createRefreshFeedTwapFromRingsAndSnapshotInstruction({
      snapshot,
      feedConfig,
      registry,
      sourcingPlan,
      feedTwap,
      sourceConfigs: [sourceConfig],
      sourceRings: [sourceRing, sourceRing1],
      refresh: {
        twapPolicy: defaultTestRefreshTwapPolicy(),
        maxTwapAgeSlots: 5,
        expectedPrevSnapshotRevision: 1n,
        expectedNewSnapshotRevision: 2n,
        sourceCount: 1,
      },
    }),
  /InvalidRefreshFeedTwapFromRingsAndSnapshotAccounts/,
);
assert.throws(
  () =>
    createRefreshFeedTwapFromRingsAndSnapshotInstruction({
      snapshot,
      feedConfig,
      registry,
      sourcingPlan,
      feedTwap,
      sourceConfigs: Array.from({ length: 17 }, () => sourceConfig),
      sourceRings: Array.from({ length: 17 }, () => sourceRing),
      refresh: {
        twapPolicy: defaultTestRefreshTwapPolicy(),
        maxTwapAgeSlots: 5,
        expectedPrevSnapshotRevision: 1n,
        expectedNewSnapshotRevision: 2n,
        sourceCount: 17,
      },
    }),
  /InvalidRefreshFeedTwapFromRingsAndSnapshotAccounts|InvalidRefreshFeedTwapFromRingsAndSnapshotArgs/,
);

const refreshSourceBucket = createRefreshSourceBucketFromRingInstruction({
  payer: payer.publicKey,
  sourceBucket,
  sourceRing,
  refresh: {
    feedId: TEST_FEED_ID,
    sourceIndex: 0,
    ringVersion: TEST_RING_VERSION,
    bucketSpanSlots: 5,
    expectedBucketStartSlot: TEST_SNAPSHOT_SLOT,
    expectedPrevUpdateCount: 0,
  },
});
assert.equal(
  refreshSourceBucket.data.length,
  1 + REFRESH_SOURCE_BUCKET_FROM_RING_LEN,
);
assert.equal(refreshSourceBucket.data[0], REFRESH_SOURCE_BUCKET_FROM_RING_TAG);
assert.equal(refreshSourceBucket.keys.length, 4);
assert.equal(refreshSourceBucket.keys[0].pubkey.equals(payer.publicKey), true);
assert.equal(refreshSourceBucket.keys[0].isSigner, true);
assert.equal(refreshSourceBucket.keys[0].isWritable, true);
assert.equal(refreshSourceBucket.keys[1].pubkey.equals(sourceBucket), true);
assert.equal(refreshSourceBucket.keys[1].isWritable, true);
assert.equal(refreshSourceBucket.keys[2].pubkey.equals(sourceRing), true);
assert.equal(refreshSourceBucket.keys[2].isWritable, false);
assert.equal(refreshSourceBucket.keys[3].pubkey.equals(SystemProgram.programId), true);
assert.throws(
  () =>
    createRefreshSourceBucketFromRingInstruction({
      payer: payer.publicKey,
      sourceBucket,
      sourceRing,
      refresh: {
        feedId: TEST_FEED_ID,
        sourceIndex: 0,
        ringVersion: TEST_RING_VERSION,
        bucketSpanSlots: 0,
        expectedBucketStartSlot: TEST_SNAPSHOT_SLOT,
        expectedPrevUpdateCount: 0,
      },
    }),
  /InvalidRefreshSourceBucketArgs/,
);
assert.throws(
  () => findSourceConfigPda(TEST_FEED_ID, 64),
  /InvalidSourceIndex/,
);
assert.throws(
  () =>
    createRefreshSourceBucketFromRingInstruction({
      payer: payer.publicKey,
      sourceBucket,
      sourceRing,
      refresh: {
        feedId: TEST_FEED_ID,
        sourceIndex: 64,
        ringVersion: TEST_RING_VERSION,
        bucketSpanSlots: 5,
        expectedBucketStartSlot: TEST_SNAPSHOT_SLOT,
        expectedPrevUpdateCount: 0,
      },
    }),
  /InvalidRefreshSourceBucketArgs/,
);

const [feedCollateralLock] = findFeedCollateralLockPda(TEST_FEED_ID);
const [adminConfig, adminConfigBump] = findAdminConfigPda(1);
assert.equal(findAdminConfigPda()[0].equals(adminConfig), true);
assert.throws(() => findAdminConfigPda(0), /UnsupportedAdminConfigVersion/);
assert.throws(() => findAdminConfigPda(2), /UnsupportedAdminConfigVersion/);
assert.equal(
  adminConfig.equals(
    PublicKey.findProgramAddressSync(
      [Buffer.from("admin_config"), Buffer.from([1, 0])],
      MIMIR_PROGRAM_ID,
    )[0],
  ),
  true,
);
assert.equal(
  feedCollateralLock.equals(
    PublicKey.findProgramAddressSync(
      [Buffer.from("feed_collateral_lock"), Buffer.from(TEST_FEED_ID)],
      MIMIR_PROGRAM_ID,
    )[0],
  ),
  true,
);
const [feedFeeVault] = findFeedFeeVaultPda(TEST_FEED_ID);
assert.equal(
  feedFeeVault.equals(
    PublicKey.findProgramAddressSync(
      [Buffer.from("feed_fee_vault"), Buffer.from(TEST_FEED_ID)],
      MIMIR_PROGRAM_ID,
    )[0],
  ),
  true,
);
assert.throws(() => findFeedCollateralLockPda(Buffer.alloc(32)), /InvalidFeedId/);
assert.throws(() => findFeedFeeVaultPda(Buffer.alloc(32)), /InvalidFeedId/);

const adminConfigHeader = decodeAdminConfigHeader(buildTestAdminConfigHeader());
assert.equal(adminConfigHeader.feedCreationCollateralAmountRaw, 50_000n);
assert.equal(adminConfigHeader.feedCreationCollateralRequired, 1);
assert.equal(adminConfigHeader.compositeOwnerShareBps, 8_000);
assert.equal(adminConfigHeader.compositeRefreshFeeLamports, 1_000n);
assert.equal(adminConfigHeader.configRevision, 9n);
assert.equal(adminConfigHeader.status, 1);
assert.equal(adminConfigHeader.bump, 252);
assert.equal(
  isMimirAdmittedFeedCreationCollateralMint(MIMIR_MAINNET_COLA_MINT, "localnet"),
  true,
);
assert.equal(
  isMimirAdmittedFeedCreationCollateralMint(OLD_DEVNET_COLA_MINT, "localnet"),
  false,
);
assert.equal(
  isMimirAdmittedFeedCreationCollateralMint(OLD_CUSDC_MINT, "mainnet"),
  false,
);
assert.equal(
  isMimirAdmittedFeedCreationCollateralMint(MIMIR_MAINNET_COLA_MINT, "mainnet"),
  true,
);
assert.equal(
  isMimirAdmittedFeedCreationCollateralMint(MIMIR_MAINNET_USDC_MINT, "mainnet"),
  false,
);
assert.equal(
  isMimirAdmittedFeedCreationCollateralMint(MIMIR_MAINNET_USDT_MINT, "mainnet"),
  false,
);
assert.throws(
  () =>
    decodeAdminConfigHeader(
      buildTestAdminConfigHeader((data) => {
        data.writeUInt16LE(10_001, ADMIN_CONFIG_OFFSETS.compositeOwnerShareBps);
      }),
    ),
  /InvalidAdminConfig/,
);
assert.throws(
  () =>
    decodeAdminConfigHeader(
      buildTestAdminConfigHeader((data) => {
        data[ADMIN_CONFIG_OFFSETS.reserved1] = 1;
      }),
    ),
  /InvalidAdminConfig/,
);
assert.throws(
  () =>
    decodeAdminConfigHeader(
      buildTestAdminConfigHeader((data) => {
        data.fill(0, ADMIN_CONFIG_OFFSETS.rentRecoveryDestination, ADMIN_CONFIG_OFFSETS.rentRecoveryDestination + 32);
      }),
    ),
  /InvalidAdminConfig/,
);
assert.throws(
  () =>
    decodeAdminConfigHeader(
      buildTestAdminConfigHeader((data) => {
        data[ADMIN_CONFIG_OFFSETS.status] = 2;
      }),
    ),
  /InvalidAdminConfig/,
);
const bypassAdminConfigHeader = decodeAdminConfigHeader(
  buildTestAdminConfigHeader((data) => {
    data[ADMIN_CONFIG_OFFSETS.collateralRequired] = 0;
    data
      .subarray(
        ADMIN_CONFIG_OFFSETS.collateralMint,
        ADMIN_CONFIG_OFFSETS.collateralMint + 32,
      )
      .fill(0);
    data.writeBigUInt64LE(0n, ADMIN_CONFIG_OFFSETS.collateralAmountRaw);
  }),
);
assert.equal(bypassAdminConfigHeader.feedCreationCollateralRequired, 0);
assert.equal(bypassAdminConfigHeader.feedCreationCollateralAmountRaw, 0n);

const collateralLockHeader = decodeFeedCollateralLockHeader(
  buildTestFeedCollateralLockHeader(),
);
assert.equal(Buffer.from(collateralLockHeader.feedId).equals(Buffer.from(TEST_FEED_ID)), true);
assert.equal(collateralLockHeader.lockedAmountRaw, 50_000n);
assert.equal(collateralLockHeader.createdSlot, 123_456n);
assert.equal(collateralLockHeader.createdUnixTs, 1_765_000_000n);
assert.equal(collateralLockHeader.adminConfigRevisionAtCreation, 7n);
assert.equal(collateralLockHeader.status, 1);
assert.equal(collateralLockHeader.bump, 254);
assert.throws(
  () =>
    decodeFeedCollateralLockHeader(
      buildTestFeedCollateralLockHeader((data) => {
        data.writeBigUInt64LE(
          0n,
          FEED_COLLATERAL_LOCK_OFFSETS.lockedAmountRaw,
        );
      }),
    ),
  /InvalidFeedCollateralLock/,
);
assert.throws(
  () =>
    decodeFeedCollateralLockHeader(
      buildTestFeedCollateralLockHeader((data) => {
        data[FEED_COLLATERAL_LOCK_OFFSETS.reservedTail] = 1;
      }),
    ),
  /InvalidFeedCollateralLock/,
);
assert.throws(
  () =>
    decodeFeedCollateralLockHeader(
      buildTestFeedCollateralLockHeader((data) => {
        data[FEED_COLLATERAL_LOCK_OFFSETS.status] = 0;
      }),
    ),
  /InvalidFeedCollateralLock/,
);

const feeVaultHeader = decodeFeedFeeVaultHeader(buildTestFeedFeeVaultHeader());
assert.equal(Buffer.from(feeVaultHeader.feedId).equals(Buffer.from(TEST_FEED_ID)), true);
assert.equal(feeVaultHeader.ownerGeneratedLamports, 80_000n);
assert.equal(feeVaultHeader.totalRefreshFeesLamports, 100_001n);
assert.equal(feeVaultHeader.ownerClaimedLamports, 5_000n);
assert.equal(feeVaultHeader.lastAccrualConfigRevision, 8n);
assert.equal(feeVaultHeader.status, 1);
const feeClaims = calculateFeedFeeVaultClaims(feeVaultHeader);
assert.equal(feeClaims.eligible, true);
assert.equal(feeClaims.ownerGeneratedLamports, 80_000n);
assert.equal(feeClaims.ownerClaimedLamports, 5_000n);
assert.equal(feeClaims.ownerClaimableLamports, 75_000n);
const thresholdMetFeeClaims = calculateFeedFeeVaultClaims(
  decodeFeedFeeVaultHeader(
    buildTestFeedFeeVaultHeader((data) => {
      data.writeBigUInt64LE(0n, FEED_FEE_VAULT_OFFSETS.ownerClaimedLamports);
    }),
  ),
);
assert.equal(thresholdMetFeeClaims.eligible, true);
assert.equal(thresholdMetFeeClaims.ownerClaimableLamports, 80_000n);
const dustGatedFeeClaims = calculateFeedFeeVaultClaims(
  decodeFeedFeeVaultHeader(
    buildTestFeedFeeVaultHeader((data) => {
      data.writeBigUInt64LE(
        99_999n,
        FEED_FEE_VAULT_OFFSETS.ownerGeneratedLamports,
      );
      data.writeBigUInt64LE(119_999n, FEED_FEE_VAULT_OFFSETS.totalRefreshFeesLamports);
      data.writeBigUInt64LE(20_000n, FEED_FEE_VAULT_OFFSETS.treasuryPaidLamports);
      data.writeBigUInt64LE(0n, FEED_FEE_VAULT_OFFSETS.ownerClaimedLamports);
    }),
  ),
);
assert.equal(dustGatedFeeClaims.eligible, true);
assert.equal(dustGatedFeeClaims.ownerClaimableLamports, 99_999n);
assert.throws(
  () =>
    decodeFeedFeeVaultHeader(
      buildTestFeedFeeVaultHeader((data) => {
        data.writeBigUInt64LE(80_001n, FEED_FEE_VAULT_OFFSETS.ownerClaimedLamports);
      }),
    ),
  /InvalidFeedFeeVault/,
);
assert.throws(
  () =>
    decodeFeedFeeVaultHeader(
      buildTestFeedFeeVaultHeader((data) => {
        data[FEED_FEE_VAULT_OFFSETS.status] = 0;
      }),
    ),
  /InvalidFeedFeeVault/,
);


const collateralMetas = createFeedCreationCollateralAccountMetas({
  feedCollateralLock,
  creatorCollateralTokenAccount: testPublicKey(206),
  collateralMint: testPublicKey(208),
});
assert.equal(collateralMetas.length, 4);
assert.equal(collateralMetas[0].pubkey.equals(feedCollateralLock), true);
assert.equal(collateralMetas[0].isSigner, false);
assert.equal(collateralMetas[0].isWritable, true);
assert.equal(collateralMetas[1].isWritable, true);
assert.equal(collateralMetas[2].pubkey.equals(testPublicKey(208)), true);
assert.equal(collateralMetas[2].isWritable, true);
assert.equal(collateralMetas[3].pubkey.equals(SPL_TOKEN_PROGRAM_ID), true);
assert.equal(collateralMetas[3].isWritable, false);

const refreshFeedBucket = createRefreshFeedBucketFromSourceBucketsInstruction({
  payer: payer.publicKey,
  feedBucket,
  sourcingPlan,
  sourceBuckets: [0, 1, 2, 3].map(
    (sourceIndex) =>
      findSourceBucketPda(TEST_FEED_ID, sourceIndex, TEST_RING_VERSION, 5, TEST_SNAPSHOT_SLOT)[0],
  ),
  refresh: {
    feedId: TEST_FEED_ID,
    twapVersion: TEST_TWAP_VERSION,
    bucketSpanSlots: 5,
    expectedBucketStartSlot: TEST_SNAPSHOT_SLOT,
    minSourceCount: 4,
    expectedPrevRevision: 0n,
    expectedNewRevision: 1n,
  },
});
assert.equal(
  refreshFeedBucket.data.length,
  1 + REFRESH_FEED_BUCKET_FROM_SOURCE_BUCKETS_LEN,
);
assert.equal(refreshFeedBucket.data[0], REFRESH_FEED_BUCKET_FROM_SOURCE_BUCKETS_TAG);
assert.equal(refreshFeedBucket.keys.length, 8);
assert.equal(refreshFeedBucket.keys[0].pubkey.equals(payer.publicKey), true);
assert.equal(refreshFeedBucket.keys[0].isSigner, true);
assert.equal(refreshFeedBucket.keys[0].isWritable, true);
assert.equal(refreshFeedBucket.keys[1].pubkey.equals(feedBucket), true);
assert.equal(refreshFeedBucket.keys[1].isWritable, true);
assert.equal(refreshFeedBucket.keys[2].pubkey.equals(sourcingPlan), true);
assert.equal(refreshFeedBucket.keys[2].isWritable, false);
assert.equal(refreshFeedBucket.keys[3].pubkey.equals(SystemProgram.programId), true);
assert.equal(refreshFeedBucket.keys[4].pubkey.equals(sourceBucket), true);
assert.equal(refreshFeedBucket.keys[4].isWritable, false);
assert.throws(
  () =>
    createRefreshFeedBucketFromSourceBucketsInstruction({
      payer: payer.publicKey,
      feedBucket,
      sourcingPlan,
      sourceBuckets: [sourceBucket],
      refresh: {
        feedId: TEST_FEED_ID,
        twapVersion: TEST_TWAP_VERSION,
        bucketSpanSlots: 5,
        expectedBucketStartSlot: TEST_SNAPSHOT_SLOT,
        minSourceCount: 1,
        expectedPrevRevision: 2n,
        expectedNewRevision: 2n,
      },
    }),
  /InvalidRefreshFeedBucketArgs/,
);

const refreshFeedTwapFromBuckets = createRefreshFeedTwapFromBucketsInstruction({
  feedTwap,
  sourcingPlan,
  feedBuckets: [
    findFeedBucketPda(TEST_FEED_ID, TEST_TWAP_VERSION, 5, TEST_SNAPSHOT_SLOT - 10n)[0],
    findFeedBucketPda(TEST_FEED_ID, TEST_TWAP_VERSION, 5, TEST_SNAPSHOT_SLOT - 5n)[0],
    feedBucket,
  ],
  refresh: {
    feedId: TEST_FEED_ID,
    twapVersion: TEST_TWAP_VERSION,
    maxObservationAgeSlots: 5,
    minSourceCount: 4,
    shortWindowBucketCount: 1,
    mediumWindowBucketCount: 2,
    longWindowBucketCount: 3,
    bucketSpanSlots: 5,
    expectedEndBucketStartSlot: TEST_SNAPSHOT_SLOT,
    expectedPrevRevision: 1n,
    expectedNewRevision: 2n,
  },
});
assert.equal(
  refreshFeedTwapFromBuckets.data.length,
  1 + REFRESH_FEED_TWAP_FROM_BUCKETS_LEN,
);
assert.equal(refreshFeedTwapFromBuckets.data[0], REFRESH_FEED_TWAP_FROM_BUCKETS_TAG);
assert.equal(refreshFeedTwapFromBuckets.keys.length, 5);
assert.equal(refreshFeedTwapFromBuckets.keys[0].pubkey.equals(feedTwap), true);
assert.equal(refreshFeedTwapFromBuckets.keys[0].isWritable, true);
assert.equal(refreshFeedTwapFromBuckets.keys[1].pubkey.equals(sourcingPlan), true);
assert.equal(refreshFeedTwapFromBuckets.keys[1].isWritable, false);
assert.equal(refreshFeedTwapFromBuckets.keys[4].pubkey.equals(feedBucket), true);
assert.equal(refreshFeedTwapFromBuckets.keys[4].isWritable, false);
assert.throws(
  () =>
    createRefreshFeedTwapFromBucketsInstruction({
      feedTwap,
      sourcingPlan,
      feedBuckets: [feedBucket],
      refresh: {
        feedId: TEST_FEED_ID,
        twapVersion: TEST_TWAP_VERSION,
        maxObservationAgeSlots: 5,
        minSourceCount: 1,
        shortWindowBucketCount: 2,
        mediumWindowBucketCount: 1,
        longWindowBucketCount: 1,
        bucketSpanSlots: 5,
        expectedEndBucketStartSlot: TEST_SNAPSHOT_SLOT,
        expectedPrevRevision: 1n,
        expectedNewRevision: 2n,
      },
    }),
  /InvalidRefreshFeedTwapFromBucketsArgs/,
);
assert.throws(
  () =>
    createRefreshFeedTwapFromBucketsInstruction({
      feedTwap,
      sourcingPlan,
      feedBuckets: [feedBucket],
      refresh: {
        feedId: TEST_FEED_ID,
        twapVersion: TEST_TWAP_VERSION,
        maxObservationAgeSlots: 5,
        minSourceCount: 1,
        shortWindowBucketCount: 1,
        mediumWindowBucketCount: 1,
        longWindowBucketCount: 2,
        bucketSpanSlots: 5,
        expectedEndBucketStartSlot: TEST_SNAPSHOT_SLOT,
        expectedPrevRevision: 1n,
        expectedNewRevision: 2n,
      },
    }),
  /InvalidRefreshFeedTwapFromBucketsAccounts/,
);

const verifyFeedBucketTierA = createVerifyFeedBucketTierAInstruction({
  feedBucket,
  feedConfig,
  sourcingPlan,
  verify: {
    feedId: TEST_FEED_ID,
    twapVersion: TEST_TWAP_VERSION,
    bucketSpanSlots: 5,
    expectedBucketStartSlot: TEST_SNAPSHOT_SLOT,
    clockSlot: TEST_CLOCK_SLOT,
    maxBucketAgeSlots: 5,
    minSourceCount: 4,
    minCoverageRatioBps: 9_000,
    maxConfidenceBps: 50,
    maxDispersionBps: 100,
    minDepthTo50BpsWindow: 10_000n,
    minManipulationCostFloorWindow: 10_000n,
    expectedFeedConfigRevision: 1n,
    expectedFeedBucketRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedSourcingPlanHash: TEST_PLAN_HASH,
    expectedCorrelationMaskHash: Buffer.alloc(32, 12),
    expectedAnchorPolicyHash: TEST_ANCHOR_POLICY_HASH,
    expectedNativeExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
    flags: VerifyFlags.AllowNativeException,
  },
});
assert.equal(
  verifyFeedBucketTierA.data.length,
  1 + VERIFY_FEED_BUCKET_TIER_A_LEN,
);
assert.equal(verifyFeedBucketTierA.data[0], VERIFY_FEED_BUCKET_TIER_A_TAG);
assert.equal(verifyFeedBucketTierA.keys.length, 3);
assert.equal(verifyFeedBucketTierA.keys[0].pubkey.equals(feedBucket), true);
assert.equal(verifyFeedBucketTierA.keys[0].isWritable, false);
assert.equal(verifyFeedBucketTierA.keys[1].pubkey.equals(feedConfig), true);
assert.equal(verifyFeedBucketTierA.keys[1].isWritable, false);
assert.equal(verifyFeedBucketTierA.keys[2].pubkey.equals(sourcingPlan), true);
assert.equal(verifyFeedBucketTierA.keys[2].isWritable, false);
assert.equal(verifyFeedBucketTierA.data.readBigUInt64LE(1 + 32 + 2 + 2), TEST_SNAPSHOT_SLOT);
assert.equal(
  verifyFeedBucketTierA.data[verifyFeedBucketTierA.data.length - 1],
  VerifyFlags.AllowNativeException,
);
const oracleParityReportHashForAdmission = Buffer.alloc(32, 90);
const oracleParityProofHashForAdmission = Buffer.alloc(32, 91);
const tierAEvidenceBundleHashForAdmission = Buffer.alloc(32, 92);
const oracleAdmission = findOracleAdmissionPda(
  TEST_FEED_ID,
  oracleParityReportHashForAdmission,
)[0];
const oracleAdmissionHeader = decodeOracleAdmissionHeader(
  buildTestOracleAdmissionHeader({
    oracleParityReportHash: oracleParityReportHashForAdmission,
    oracleParityProofHash: oracleParityProofHashForAdmission,
    tierAEvidenceBundleHash: tierAEvidenceBundleHashForAdmission,
  }),
);
assert.equal(ORACLE_ADMISSION_OFFSETS.oracleParityReportHash, 144);
assert.equal(ORACLE_ADMISSION_OFFSETS.tierAEvidenceBundleHash, 264);
assert.equal(oracleAdmissionHeader.status, OracleAdmissionStatus.Active);
assert.equal(oracleAdmissionHeader.revision, 1n);
assert.equal(
  Buffer.from(oracleAdmissionHeader.oracleParityReportHash).equals(
    oracleParityReportHashForAdmission,
  ),
  true,
);
assert.equal(
  Buffer.from(oracleAdmissionHeader.tierAEvidenceBundleHash).equals(
    tierAEvidenceBundleHashForAdmission,
  ),
  true,
);
assert.throws(
  () =>
    decodeOracleAdmissionHeader(
      buildTestOracleAdmissionHeader({
        oracleParityReportHash: oracleParityReportHashForAdmission,
        oracleParityProofHash: oracleParityProofHashForAdmission,
        tierAEvidenceBundleHash: tierAEvidenceBundleHashForAdmission,
        overrides: (data) => {
          data[ORACLE_ADMISSION_OFFSETS.reserved0] = 1;
        },
      }),
    ),
  /InvalidAccountData/,
);
const oracleAdmissionSignerHash = Buffer.alloc(32, 77);
const oracleAdmissionAuthority = Keypair.generate().publicKey;
const upsertOracleAdmission = createUpsertOracleAdmissionInstruction({
  payer: payer.publicKey,
  authority: oracleAdmissionAuthority,
  registry,
  feedConfig,
  sourcingPlan,
  oracleAdmission,
  upsert: {
    feedId: TEST_FEED_ID,
    expectedRegistryEpoch: 1n,
    expectedFeedConfigRevision: 2n,
    expectedSourcingPlanHash: TEST_PLAN_HASH,
    oracleParityReportHash: oracleParityReportHashForAdmission,
    oracleParityProofHash: oracleParityProofHashForAdmission,
    tierAEvidenceBundleHash: tierAEvidenceBundleHashForAdmission,
    signerPubkeyHash: oracleAdmissionSignerHash,
    reportSlot: TEST_SNAPSHOT_SLOT,
    validUntilSlot: TEST_CLOCK_SLOT + 5n,
    expectedPrevRevision: 0n,
    expectedNewRevision: 1n,
    status: OracleAdmissionStatus.Active,
  },
});
assert.equal(upsertOracleAdmission.data.length, 1 + UPSERT_ORACLE_ADMISSION_LEN);
assert.equal(upsertOracleAdmission.data[0], UPSERT_ORACLE_ADMISSION_TAG);
assert.equal(upsertOracleAdmission.keys.length, 7);
assert.equal(upsertOracleAdmission.keys[0].pubkey.equals(payer.publicKey), true);
assert.equal(upsertOracleAdmission.keys[0].isSigner, true);
assert.equal(upsertOracleAdmission.keys[0].isWritable, true);
assert.equal(
  upsertOracleAdmission.keys[1].pubkey.equals(oracleAdmissionAuthority),
  true,
);
assert.equal(upsertOracleAdmission.keys[1].isSigner, true);
assert.equal(upsertOracleAdmission.keys[1].isWritable, false);
assert.equal(upsertOracleAdmission.keys[5].pubkey.equals(oracleAdmission), true);
assert.equal(upsertOracleAdmission.keys[5].isWritable, true);
assert.equal(
  upsertOracleAdmission.keys[6].pubkey.equals(SystemProgram.programId),
  true,
);
assert.equal(upsertOracleAdmission.data.readBigUInt64LE(1 + 32), 1n);
assert.equal(upsertOracleAdmission.data.readBigUInt64LE(1 + 32 + 8), 2n);
assert.equal(
  upsertOracleAdmission.data
    .subarray(1 + 32 + 8 + 8 + 32, 1 + 32 + 8 + 8 + 32 + 32)
    .equals(oracleParityReportHashForAdmission),
  true,
);
assert.equal(
  upsertOracleAdmission.data[upsertOracleAdmission.data.length - 1],
  OracleAdmissionStatus.Active,
);
assert.throws(
  () =>
    createUpsertOracleAdmissionInstruction({
      payer: payer.publicKey,
      authority: oracleAdmissionAuthority,
      registry,
      feedConfig,
      sourcingPlan,
      oracleAdmission,
      upsert: {
        feedId: TEST_FEED_ID,
        expectedRegistryEpoch: 1n,
        expectedFeedConfigRevision: 2n,
        expectedSourcingPlanHash: TEST_PLAN_HASH,
        oracleParityReportHash: oracleParityReportHashForAdmission,
        oracleParityProofHash: oracleParityProofHashForAdmission,
        tierAEvidenceBundleHash: tierAEvidenceBundleHashForAdmission,
        signerPubkeyHash: Buffer.alloc(32),
        reportSlot: TEST_SNAPSHOT_SLOT,
        validUntilSlot: TEST_CLOCK_SLOT + 5n,
        expectedPrevRevision: 0n,
        expectedNewRevision: 1n,
        status: OracleAdmissionStatus.Active,
      },
    }),
  /InvalidUpsertOracleAdmissionArgs/,
);
assert.throws(
  () =>
    createUpsertOracleAdmissionInstruction({
      payer: payer.publicKey,
      authority: oracleAdmissionAuthority,
      registry,
      feedConfig,
      sourcingPlan,
      oracleAdmission,
      upsert: {
        feedId: TEST_FEED_ID,
        expectedRegistryEpoch: 1n,
        expectedFeedConfigRevision: 2n,
        expectedSourcingPlanHash: TEST_PLAN_HASH,
        oracleParityReportHash: oracleParityReportHashForAdmission,
        oracleParityProofHash: oracleParityProofHashForAdmission,
        tierAEvidenceBundleHash: tierAEvidenceBundleHashForAdmission,
        signerPubkeyHash: oracleAdmissionSignerHash,
        reportSlot: TEST_SNAPSHOT_SLOT,
        validUntilSlot: TEST_CLOCK_SLOT + 5n,
        expectedPrevRevision: 1n,
        expectedNewRevision: 3n,
        status: OracleAdmissionStatus.Active,
      },
    }),
  /InvalidUpsertOracleAdmissionArgs/,
);
const verifyFeedBucketTierAWithAdmission =
  createVerifyFeedBucketTierAWithOracleAdmissionInstruction({
    feedBucket,
    feedConfig,
    sourcingPlan,
    oracleAdmission,
    verify: {
      tierA: {
        feedId: TEST_FEED_ID,
        twapVersion: TEST_TWAP_VERSION,
        bucketSpanSlots: 5,
        expectedBucketStartSlot: TEST_SNAPSHOT_SLOT,
        clockSlot: TEST_CLOCK_SLOT,
        maxBucketAgeSlots: 5,
        minSourceCount: 4,
        minCoverageRatioBps: 9_000,
        maxConfidenceBps: 50,
        maxDispersionBps: 100,
        minDepthTo50BpsWindow: 10_000n,
        minManipulationCostFloorWindow: 10_000n,
        expectedFeedConfigRevision: 1n,
        expectedFeedBucketRevision: 1n,
        expectedSourceSetRevision: 1n,
        expectedSourcingPlanHash: TEST_PLAN_HASH,
        expectedCorrelationMaskHash: Buffer.alloc(32, 12),
        expectedAnchorPolicyHash: TEST_ANCHOR_POLICY_HASH,
        expectedNativeExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
        flags: VerifyFlags.AllowNativeException,
      },
      expectedOracleParityReportHash: oracleParityReportHashForAdmission,
      expectedOracleParityProofHash: oracleParityProofHashForAdmission,
      expectedTierAEvidenceBundleHash: tierAEvidenceBundleHashForAdmission,
      expectedOracleAdmissionRevision: 1n,
    },
  });
assert.equal(
  verifyFeedBucketTierAWithAdmission.data.length,
  1 + VERIFY_FEED_BUCKET_TIER_A_WITH_ORACLE_ADMISSION_LEN,
);
assert.equal(
  verifyFeedBucketTierAWithAdmission.data[0],
  VERIFY_FEED_BUCKET_TIER_A_WITH_ORACLE_ADMISSION_TAG,
);
assert.equal(verifyFeedBucketTierAWithAdmission.keys.length, 4);
assert.equal(
  verifyFeedBucketTierAWithAdmission.keys[3].pubkey.equals(oracleAdmission),
  true,
);
assert.equal(verifyFeedBucketTierAWithAdmission.keys[3].isWritable, false);
assert.equal(
  verifyFeedBucketTierAWithAdmission.data
    .subarray(
      1 + VERIFY_FEED_BUCKET_TIER_A_LEN,
      1 + VERIFY_FEED_BUCKET_TIER_A_LEN + 32,
    )
    .equals(oracleParityReportHashForAdmission),
  true,
);
assert.equal(
  verifyFeedBucketTierAWithAdmission.data
    .subarray(
      1 + VERIFY_FEED_BUCKET_TIER_A_LEN + 64,
      1 + VERIFY_FEED_BUCKET_TIER_A_LEN + 96,
    )
    .equals(tierAEvidenceBundleHashForAdmission),
  true,
);
assert.throws(
  () =>
    createVerifyFeedBucketTierAWithOracleAdmissionInstruction({
      feedBucket,
      feedConfig,
      sourcingPlan,
      oracleAdmission,
      verify: {
        tierA: {
          feedId: TEST_FEED_ID,
          twapVersion: TEST_TWAP_VERSION,
          bucketSpanSlots: 5,
          expectedBucketStartSlot: TEST_SNAPSHOT_SLOT,
          clockSlot: TEST_CLOCK_SLOT,
          maxBucketAgeSlots: 5,
          minSourceCount: 4,
          minCoverageRatioBps: 9_000,
          maxConfidenceBps: 50,
          maxDispersionBps: 100,
          minDepthTo50BpsWindow: 10_000n,
          minManipulationCostFloorWindow: 10_000n,
          expectedFeedConfigRevision: 1n,
          expectedFeedBucketRevision: 1n,
          expectedSourceSetRevision: 1n,
          expectedSourcingPlanHash: TEST_PLAN_HASH,
          expectedCorrelationMaskHash: Buffer.alloc(32, 12),
          expectedAnchorPolicyHash: TEST_ANCHOR_POLICY_HASH,
          expectedNativeExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
          flags: VerifyFlags.AllowNativeException,
        },
        expectedOracleParityReportHash: Buffer.alloc(32),
        expectedOracleParityProofHash: oracleParityProofHashForAdmission,
        expectedTierAEvidenceBundleHash: tierAEvidenceBundleHashForAdmission,
        expectedOracleAdmissionRevision: 1n,
      },
    }),
  /InvalidVerifyFeedBucketTierAWithOracleAdmissionArgs/,
);
assert.throws(
  () =>
    createVerifyFeedBucketTierAInstruction({
      feedBucket,
      feedConfig,
      sourcingPlan,
      verify: {
        feedId: TEST_FEED_ID,
        twapVersion: TEST_TWAP_VERSION,
        bucketSpanSlots: 5,
        expectedBucketStartSlot: TEST_SNAPSHOT_SLOT,
        clockSlot: TEST_CLOCK_SLOT,
        maxBucketAgeSlots: 5,
        minSourceCount: 4,
        minCoverageRatioBps: 9_000,
        maxConfidenceBps: 50,
        maxDispersionBps: 100,
        minDepthTo50BpsWindow: 10_000n,
        minManipulationCostFloorWindow: 10_000n,
        expectedFeedConfigRevision: 1n,
        expectedFeedBucketRevision: 1n,
        expectedSourceSetRevision: 1n,
        expectedSourcingPlanHash: TEST_PLAN_HASH,
        expectedCorrelationMaskHash: Buffer.alloc(32, 12),
        expectedAnchorPolicyHash: TEST_ANCHOR_POLICY_HASH,
        expectedNativeExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
      },
    }),
  /InvalidVerifyFeedBucketTierAArgs/,
);
assert.throws(
  () =>
    createVerifyFeedBucketTierAInstruction({
      feedBucket,
      feedConfig,
      sourcingPlan,
      verify: {
        feedId: TEST_FEED_ID,
        twapVersion: TEST_TWAP_VERSION,
        bucketSpanSlots: 5,
        expectedBucketStartSlot: TEST_SNAPSHOT_SLOT,
        clockSlot: TEST_CLOCK_SLOT,
        maxBucketAgeSlots: 5,
        minSourceCount: 4,
        minCoverageRatioBps: 9_000,
        maxConfidenceBps: 50,
        maxDispersionBps: 100,
        minDepthTo50BpsWindow: 10_000n,
        minManipulationCostFloorWindow: 10_000n,
        expectedFeedConfigRevision: 1n,
        expectedFeedBucketRevision: 1n,
        expectedSourceSetRevision: 1n,
        expectedSourcingPlanHash: TEST_PLAN_HASH,
        expectedCorrelationMaskHash: Buffer.alloc(32, 12),
        expectedAnchorPolicyHash: TEST_ANCHOR_POLICY_HASH,
        expectedNativeExceptionHash: Buffer.alloc(32),
        flags: VerifyFlags.AllowNativeException,
      },
    }),
  /InvalidVerifyFeedBucketTierAArgs/,
);
assert.throws(
  () =>
    createVerifyFeedBucketTierAInstruction({
      feedBucket,
      feedConfig,
      sourcingPlan,
      verify: {
        feedId: TEST_FEED_ID,
        twapVersion: TEST_TWAP_VERSION,
        bucketSpanSlots: 5,
        expectedBucketStartSlot: TEST_SNAPSHOT_SLOT,
        clockSlot: TEST_CLOCK_SLOT,
        maxBucketAgeSlots: 5,
        minSourceCount: 4,
        minCoverageRatioBps: 9_000,
        maxConfidenceBps: 50,
        maxDispersionBps: 100,
        minDepthTo50BpsWindow: 0n,
        minManipulationCostFloorWindow: 10_000n,
        expectedFeedConfigRevision: 1n,
        expectedFeedBucketRevision: 1n,
        expectedSourceSetRevision: 1n,
        expectedSourcingPlanHash: TEST_PLAN_HASH,
        expectedCorrelationMaskHash: Buffer.alloc(32, 12),
        expectedAnchorPolicyHash: TEST_ANCHOR_POLICY_HASH,
        expectedNativeExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
        flags: VerifyFlags.AllowNativeException,
      },
    }),
  /InvalidVerifyFeedBucketTierAArgs/,
);

assert.equal(
  bucketStartForSlot({
    slot: TEST_SNAPSHOT_SLOT + 4n,
    bucketSpanSlots: 5,
  }),
  TEST_SNAPSHOT_SLOT,
);
assert.deepEqual(
  feedBucketWindowStartSlots({
    endBucketStartSlot: TEST_SNAPSHOT_SLOT,
    bucketSpanSlots: 5,
    bucketCount: 3,
  }).map((slot) => slot.toString()),
  ["90", "95", "100"],
);
assert.throws(
  () =>
    feedBucketWindowStartSlots({
      endBucketStartSlot: TEST_SNAPSHOT_SLOT + 1n,
      bucketSpanSlots: 5,
      bucketCount: 3,
    }),
  /InvalidBucketWindow/,
);
const retainedFeedBuckets = feedBucketPdasForWindow({
  feedId: TEST_FEED_ID,
  twapVersion: TEST_TWAP_VERSION,
  endBucketStartSlot: TEST_SNAPSHOT_SLOT,
  bucketSpanSlots: 5,
  bucketCount: 3,
});
assert.equal(
  retainedFeedBuckets[0].equals(
    findFeedBucketPda(TEST_FEED_ID, TEST_TWAP_VERSION, 5, TEST_SNAPSHOT_SLOT - 10n)[0],
  ),
  true,
);
assert.equal(retainedFeedBuckets[2].equals(feedBucket), true);
const plannedSourceBuckets = sourceBucketPdasForStart({
  feedId: TEST_FEED_ID,
  sourceIndices: [0, 2, 4],
  ringVersion: TEST_RING_VERSION,
  bucketSpanSlots: 5,
  bucketStartSlot: TEST_SNAPSHOT_SLOT,
});
assert.deepEqual(
  plannedSourceBuckets.map((entry) => entry.sourceIndex),
  [0, 2, 4],
);
assert.equal(
  plannedSourceBuckets[1].sourceBucket.equals(
    findSourceBucketPda(TEST_FEED_ID, 2, TEST_RING_VERSION, 5, TEST_SNAPSHOT_SLOT)[0],
  ),
  true,
);
const bucketKeeperPlan = planBucketKeeperWindow({
  feedId: TEST_FEED_ID,
  sourceIndices: [0, 2, 4],
  ringVersion: TEST_RING_VERSION,
  twapVersion: TEST_TWAP_VERSION,
  bucketSpanSlots: 5,
  currentSlot: TEST_SNAPSHOT_SLOT + 4n,
  longWindowBucketCount: 4,
});
assert.equal(bucketKeeperPlan.currentBucketStartSlot, TEST_SNAPSHOT_SLOT);
assert.deepEqual(
  bucketKeeperPlan.retainedFeedBucketStartSlots.map((slot) => slot.toString()),
  ["85", "90", "95", "100"],
);
assert.equal(bucketKeeperPlan.staleBeforeBucketStartSlot?.toString(), "85");
assert.equal(bucketKeeperPlan.feedBucketToRefresh.equals(feedBucket), true);
assert.equal(bucketKeeperPlan.sourceBucketsToRefresh.length, 3);
assert.equal(bucketKeeperPlan.refreshFeedTwapFeedBuckets.length, 4);
const cadenceCatchUpPlan = planBucketKeeperCadence({
  feedId: TEST_FEED_ID,
  sourceIndices: [0, 2, 4],
  ringVersion: TEST_RING_VERSION,
  twapVersion: TEST_TWAP_VERSION,
  bucketSpanSlots: 5,
  currentSlot: TEST_SNAPSHOT_SLOT + 4n,
  longWindowBucketCount: 4,
  lastContiguousFeedBucketStartSlot: TEST_SNAPSHOT_SLOT - 10n,
  lastTwapEndBucketStartSlot: TEST_SNAPSHOT_SLOT - 10n,
  maxFeedBucketsPerRun: 2,
});
assert.deepEqual(
  cadenceCatchUpPlan.missingFeedBucketStartSlots.map((slot) => slot.toString()),
  ["95", "100"],
);
assert.deepEqual(
  cadenceCatchUpPlan.plannedFeedBucketStartSlots.map((slot) => slot.toString()),
  ["95", "100"],
);
assert.equal(cadenceCatchUpPlan.backfillCompleteAfterPlan, true);
assert.equal(cadenceCatchUpPlan.shouldRefreshFeedTwap, true);
assert.equal(cadenceCatchUpPlan.nextBucketStartSlot.toString(), "105");
assert.equal(cadenceCatchUpPlan.nextWakeSlot.toString(), "105");
assert.equal(cadenceCatchUpPlan.feedBucketsToRefresh.length, 2);
assert.equal(
  cadenceCatchUpPlan.feedBucketsToRefresh[0].feedBucketToRefresh.equals(
    findFeedBucketPda(TEST_FEED_ID, TEST_TWAP_VERSION, 5, TEST_SNAPSHOT_SLOT - 5n)[0],
  ),
  true,
);
assert.equal(
  cadenceCatchUpPlan.feedBucketsToRefresh[0].sourceBucketsToRefresh[1].sourceBucket.equals(
    findSourceBucketPda(TEST_FEED_ID, 2, TEST_RING_VERSION, 5, TEST_SNAPSHOT_SLOT - 5n)[0],
  ),
  true,
);
const cadenceLimitedPlan = planBucketKeeperCadence({
  feedId: TEST_FEED_ID,
  sourceIndices: [0, 2, 4],
  ringVersion: TEST_RING_VERSION,
  twapVersion: TEST_TWAP_VERSION,
  bucketSpanSlots: 5,
  currentSlot: TEST_SNAPSHOT_SLOT + 4n,
  longWindowBucketCount: 4,
  lastContiguousFeedBucketStartSlot: TEST_SNAPSHOT_SLOT - 15n,
  lastTwapEndBucketStartSlot: TEST_SNAPSHOT_SLOT - 15n,
});
assert.deepEqual(
  cadenceLimitedPlan.missingFeedBucketStartSlots.map((slot) => slot.toString()),
  ["90", "95", "100"],
);
assert.deepEqual(
  cadenceLimitedPlan.plannedFeedBucketStartSlots.map((slot) => slot.toString()),
  ["90"],
);
assert.equal(cadenceLimitedPlan.backfillCompleteAfterPlan, false);
assert.equal(cadenceLimitedPlan.shouldRefreshFeedTwap, false);
assert.equal(cadenceLimitedPlan.nextWakeSlot.toString(), (TEST_SNAPSHOT_SLOT + 4n).toString());
const cadenceAlreadyCurrentPlan = planBucketKeeperCadence({
  feedId: TEST_FEED_ID,
  sourceIndices: [0, 2, 4],
  ringVersion: TEST_RING_VERSION,
  twapVersion: TEST_TWAP_VERSION,
  bucketSpanSlots: 5,
  currentSlot: TEST_SNAPSHOT_SLOT + 4n,
  longWindowBucketCount: 4,
  lastContiguousFeedBucketStartSlot: TEST_SNAPSHOT_SLOT,
  lastTwapEndBucketStartSlot: TEST_SNAPSHOT_SLOT,
});
assert.equal(cadenceAlreadyCurrentPlan.missingFeedBucketStartSlots.length, 0);
assert.equal(cadenceAlreadyCurrentPlan.shouldRefreshFeedTwap, false);
assert.equal(cadenceAlreadyCurrentPlan.nextWakeSlot.toString(), "105");
const daemonRun = buildBucketKeeperDaemonRun({
  feedId: TEST_FEED_ID,
  sourceIndices: [0, 2, 4],
  ringVersion: TEST_RING_VERSION,
  twapVersion: TEST_TWAP_VERSION,
  bucketSpanSlots: 5,
  currentSlot: TEST_SNAPSHOT_SLOT + 4n,
  longWindowBucketCount: 4,
  lastContiguousFeedBucketStartSlot: TEST_SNAPSHOT_SLOT - 10n,
  lastTwapEndBucketStartSlot: TEST_SNAPSHOT_SLOT - 10n,
  maxFeedBucketsPerRun: 2,
  payer: payer.publicKey,
  sourcingPlan,
  feedTwap,
  sourceRings: [
    { sourceIndex: 0, sourceRing },
    { sourceIndex: 2, sourceRing: sourceRing2 },
    { sourceIndex: 4, sourceRing: sourceRing4 },
  ],
  minSourceCount: 3,
  maxObservationAgeSlots: 5,
  shortWindowBucketCount: 1,
  mediumWindowBucketCount: 2,
  sourceBucketPreviousUpdateCounts: [
    {
      bucketStartSlot: TEST_SNAPSHOT_SLOT - 5n,
      sourceIndex: 2,
      expectedPrevUpdateCount: 7,
    },
  ],
  feedBucketPreviousRevisions: [
    {
      bucketStartSlot: TEST_SNAPSHOT_SLOT - 5n,
      expectedPrevRevision: 1n,
    },
  ],
  expectedTwapRevision: 3n,
});
assert.equal(daemonRun.bucketBatches.length, 2);
assert.equal(daemonRun.bucketBatches[0].bucketStartSlot.toString(), "95");
assert.equal(daemonRun.bucketBatches[0].sourceBucketInstructions.length, 3);
assert.equal(daemonRun.bucketBatches[0].instructions.length, 4);
assert.equal(
  daemonRun.bucketBatches[0].sourceBucketInstructions[1].keys[2].pubkey.equals(sourceRing2),
  true,
);
assert.equal(
  daemonRun.bucketBatches[0].sourceBucketInstructions[1].data[
    daemonRun.bucketBatches[0].sourceBucketInstructions[1].data.length - 2
  ],
  7,
);
assert.equal(
  daemonRun.bucketBatches[0].feedBucketInstruction.keys.length,
  7,
);
assert.equal(daemonRun.refreshFeedTwapInstruction?.data[0], REFRESH_FEED_TWAP_FROM_BUCKETS_TAG);
assert.equal(daemonRun.refreshFeedTwapInstruction?.keys.length, 6);
assert.equal(daemonRun.telemetry.missingFeedBucketCount, 2);
assert.equal(daemonRun.telemetry.plannedFeedBucketCount, 2);
assert.equal(daemonRun.telemetry.sourceBucketInstructionCount, 6);
assert.equal(daemonRun.telemetry.feedBucketInstructionCount, 2);
assert.equal(daemonRun.telemetry.plannedInstructionCount, 9);
assert.equal(daemonRun.telemetry.backfillCompleteAfterPlan, true);
assert.equal(daemonRun.telemetry.shouldRefreshFeedTwap, true);
assert.equal(daemonRun.telemetry.twapRefreshInstructionBuilt, true);
assert.equal(daemonRun.telemetry.twapRefreshBlockedReason, null);
const customKeeperProgramId = Keypair.generate().publicKey;
const customProgramDaemonRun = buildBucketKeeperDaemonRun({
  feedId: TEST_FEED_ID,
  sourceIndices: [0, 2, 4],
  ringVersion: TEST_RING_VERSION,
  twapVersion: TEST_TWAP_VERSION,
  programId: customKeeperProgramId,
  bucketSpanSlots: 5,
  currentSlot: TEST_SNAPSHOT_SLOT + 4n,
  longWindowBucketCount: 4,
  lastContiguousFeedBucketStartSlot: TEST_SNAPSHOT_SLOT - 10n,
  lastTwapEndBucketStartSlot: TEST_SNAPSHOT_SLOT - 10n,
  maxFeedBucketsPerRun: 2,
  payer: payer.publicKey,
  sourcingPlan,
  feedTwap,
  sourceRings: [
    { sourceIndex: 0, sourceRing },
    { sourceIndex: 2, sourceRing: sourceRing2 },
    { sourceIndex: 4, sourceRing: sourceRing4 },
  ],
  minSourceCount: 3,
  maxObservationAgeSlots: 5,
  shortWindowBucketCount: 1,
  mediumWindowBucketCount: 2,
  expectedTwapRevision: 3n,
});
assert.equal(
  customProgramDaemonRun.instructions.every((instruction) =>
    instruction.programId.equals(customKeeperProgramId),
  ),
  true,
);
const daemonRunMissingTwapRevision = buildBucketKeeperDaemonRun({
  feedId: TEST_FEED_ID,
  sourceIndices: [0, 2, 4],
  ringVersion: TEST_RING_VERSION,
  twapVersion: TEST_TWAP_VERSION,
  bucketSpanSlots: 5,
  currentSlot: TEST_SNAPSHOT_SLOT + 4n,
  longWindowBucketCount: 4,
  lastContiguousFeedBucketStartSlot: TEST_SNAPSHOT_SLOT - 10n,
  lastTwapEndBucketStartSlot: TEST_SNAPSHOT_SLOT - 10n,
  maxFeedBucketsPerRun: 2,
  payer: payer.publicKey,
  sourcingPlan,
  feedTwap,
  sourceRings: [
    { sourceIndex: 0, sourceRing },
    { sourceIndex: 2, sourceRing: sourceRing2 },
    { sourceIndex: 4, sourceRing: sourceRing4 },
  ],
  minSourceCount: 3,
  maxObservationAgeSlots: 5,
  shortWindowBucketCount: 1,
  mediumWindowBucketCount: 2,
});
assert.equal(daemonRunMissingTwapRevision.refreshFeedTwapInstruction, null);
assert.equal(
  daemonRunMissingTwapRevision.telemetry.twapRefreshBlockedReason,
  "MissingExpectedTwapRevision",
);
const healthyKeeperReport = evaluateBucketKeeperHealth({
  run: daemonRun,
  observedSlot: TEST_SNAPSHOT_SLOT + 4n,
  maxWakeDelaySlots: 2,
  warnBackfillLagBuckets: 1,
  criticalBackfillLagBuckets: 2,
});
assert.equal(healthyKeeperReport.severity, "ok");
assert.equal(healthyKeeperReport.slotLag, 0n);
assert.equal(healthyKeeperReport.remainingFeedBucketCount, 0);
assert.equal(healthyKeeperReport.alerts.length, 0);
const keeperExecutionPlan = buildBucketKeeperExecutionPlan({
  run: daemonRun,
  health: healthyKeeperReport,
});
assert.equal(keeperExecutionPlan.mode, "plan");
assert.equal(keeperExecutionPlan.canExecute, true);
assert.equal(keeperExecutionPlan.canSend, false);
assert.equal(keeperExecutionPlan.blockedReason, null);
assert.equal(keeperExecutionPlan.stepCount, 3);
assert.equal(keeperExecutionPlan.instructionCount, 9);
assert.equal(keeperExecutionPlan.instructionDataBytes, 479);
assert.equal(keeperExecutionPlan.accountMetaCount, 44);
assert.equal(keeperExecutionPlan.signerCount, 1);
assert.equal(keeperExecutionPlan.steps[0].label, "bucket-batch/95");
assert.equal(keeperExecutionPlan.steps[0].instructionCount, 4);
assert.equal(keeperExecutionPlan.steps[0].requiresSimulationBeforeSend, true);
assert.equal(keeperExecutionPlan.steps[2].kind, "feed-twap-refresh");
const keeperSendBlockedPlan = buildBucketKeeperExecutionPlan({
  run: daemonRun,
  health: healthyKeeperReport,
  mode: "send",
});
assert.equal(keeperSendBlockedPlan.canExecute, false);
assert.equal(keeperSendBlockedPlan.canSend, false);
assert.equal(keeperSendBlockedPlan.blockedReason, "SendNotApproved");
const keeperSendApprovedPlan = buildBucketKeeperExecutionPlan({
  run: daemonRun,
  health: healthyKeeperReport,
  mode: "send",
  sendApproved: true,
});
assert.equal(keeperSendApprovedPlan.canExecute, true);
assert.equal(keeperSendApprovedPlan.canSend, true);
assert.equal(keeperSendApprovedPlan.requiresSimulationBeforeSend, true);
const missingTwapRevisionHealth = evaluateBucketKeeperHealth({
  run: daemonRunMissingTwapRevision,
  observedSlot: TEST_SNAPSHOT_SLOT + 4n,
  maxWakeDelaySlots: 2,
});
assert.equal(missingTwapRevisionHealth.severity, "critical");
assert.deepEqual(
  missingTwapRevisionHealth.alerts.map((alert) => alert.code),
  ["MissingExpectedTwapRevision"],
);
const keeperCriticalHealthPlan = buildBucketKeeperExecutionPlan({
  run: daemonRunMissingTwapRevision,
  health: missingTwapRevisionHealth,
  mode: "simulate",
});
assert.equal(keeperCriticalHealthPlan.canExecute, false);
assert.equal(keeperCriticalHealthPlan.blockedReason, "CriticalKeeperHealth");
const overdueKeeperReport = evaluateBucketKeeperHealth({
  run: daemonRun,
  observedSlot: TEST_SNAPSHOT_SLOT + 8n,
  maxWakeDelaySlots: 2,
});
assert.equal(overdueKeeperReport.severity, "critical");
assert.equal(overdueKeeperReport.slotLag, 3n);
assert.equal(
  overdueKeeperReport.alerts.some(
    (alert) => alert.code === "KeeperWakeOverdue",
  ),
  true,
);
const limitedDaemonRun = buildBucketKeeperDaemonRun({
  feedId: TEST_FEED_ID,
  sourceIndices: [0, 2, 4],
  ringVersion: TEST_RING_VERSION,
  twapVersion: TEST_TWAP_VERSION,
  bucketSpanSlots: 5,
  currentSlot: TEST_SNAPSHOT_SLOT + 4n,
  longWindowBucketCount: 4,
  lastContiguousFeedBucketStartSlot: TEST_SNAPSHOT_SLOT - 15n,
  lastTwapEndBucketStartSlot: TEST_SNAPSHOT_SLOT - 15n,
  payer: payer.publicKey,
  sourcingPlan,
  feedTwap,
  sourceRings: [
    { sourceIndex: 0, sourceRing },
    { sourceIndex: 2, sourceRing: sourceRing2 },
    { sourceIndex: 4, sourceRing: sourceRing4 },
  ],
  minSourceCount: 3,
  maxObservationAgeSlots: 5,
  shortWindowBucketCount: 1,
  mediumWindowBucketCount: 2,
});
const limitedKeeperReport = evaluateBucketKeeperHealth({
  run: limitedDaemonRun,
  observedSlot: TEST_SNAPSHOT_SLOT + 4n,
  warnBackfillLagBuckets: 1,
  criticalBackfillLagBuckets: 3,
});
assert.equal(limitedKeeperReport.severity, "warn");
assert.equal(limitedKeeperReport.remainingFeedBucketCount, 2);
assert.deepEqual(
  limitedKeeperReport.alerts.map((alert) => alert.code),
  ["BackfillLag", "BackfillBatchSaturated"],
);
const criticalBackfillKeeperReport = evaluateBucketKeeperHealth({
  run: limitedDaemonRun,
  observedSlot: TEST_SNAPSHOT_SLOT + 4n,
  warnBackfillLagBuckets: 1,
  criticalBackfillLagBuckets: 2,
});
assert.equal(criticalBackfillKeeperReport.severity, "critical");
assert.equal(
  criticalBackfillKeeperReport.alerts.find(
    (alert) => alert.code === "BackfillLag",
  )?.severity,
  "critical",
);
const alreadyCurrentDaemonRun = buildBucketKeeperDaemonRun({
  feedId: TEST_FEED_ID,
  sourceIndices: [0, 2, 4],
  ringVersion: TEST_RING_VERSION,
  twapVersion: TEST_TWAP_VERSION,
  bucketSpanSlots: 5,
  currentSlot: TEST_SNAPSHOT_SLOT + 4n,
  longWindowBucketCount: 4,
  lastContiguousFeedBucketStartSlot: TEST_SNAPSHOT_SLOT,
  lastTwapEndBucketStartSlot: TEST_SNAPSHOT_SLOT,
  payer: payer.publicKey,
  sourcingPlan,
  feedTwap,
  sourceRings: [
    { sourceIndex: 0, sourceRing },
    { sourceIndex: 2, sourceRing: sourceRing2 },
    { sourceIndex: 4, sourceRing: sourceRing4 },
  ],
  minSourceCount: 3,
  maxObservationAgeSlots: 5,
  shortWindowBucketCount: 1,
  mediumWindowBucketCount: 2,
});
const noInstructionDueKeeperReport = evaluateBucketKeeperHealth({
  run: alreadyCurrentDaemonRun,
  observedSlot: TEST_SNAPSHOT_SLOT + 5n,
});
assert.equal(noInstructionDueKeeperReport.severity, "warn");
assert.deepEqual(
  noInstructionDueKeeperReport.alerts.map((alert) => alert.code),
  ["NoKeeperInstructions"],
);
const buildFeedBucketForDerivedSummary = (
  bucketStartSlot: bigint,
  sumPriceX64: bigint,
  depthTo50BpsMin: bigint,
  liquidityMin: bigint,
  confidenceMaxBps: number,
  maxDispersionBps: number,
  overrides: {
    coverageRatioBps?: number;
    sourceMask?: bigint;
    sourceCount?: number;
  } = {},
) =>
  decodeFeedObservationBucketHeader(
    buildTestFeedObservationBucketHeader((data) => {
      data.writeUInt16LE(
        overrides.coverageRatioBps ?? 10_000,
        FEED_BUCKET_OFFSETS.coverageRatioBps,
      );
      data[FEED_BUCKET_OFFSETS.sourceCount] = overrides.sourceCount ?? 4;
      writeTestU64(data, FEED_BUCKET_OFFSETS.bucketStartSlot, bucketStartSlot);
      writeTestU64(data, FEED_BUCKET_OFFSETS.firstObservationSlot, bucketStartSlot);
      writeTestU64(
        data,
        FEED_BUCKET_OFFSETS.newestObservationSlot,
        bucketStartSlot + 4n,
      );
      writeTestU64(
        data,
        FEED_BUCKET_OFFSETS.sourceActivitySlotMin,
        bucketStartSlot + 4n,
      );
      const twapPriceX64 = sumPriceX64 / 8n;
      writeTestU128(data, FEED_BUCKET_OFFSETS.openPriceX64, twapPriceX64);
      writeTestU128(data, FEED_BUCKET_OFFSETS.closePriceX64, twapPriceX64);
      writeTestU128(data, FEED_BUCKET_OFFSETS.twapPriceX64, twapPriceX64);
      writeTestU128(data, FEED_BUCKET_OFFSETS.minPriceX64, twapPriceX64);
      writeTestU128(data, FEED_BUCKET_OFFSETS.maxPriceX64, twapPriceX64);
      writeTestU128(data, FEED_BUCKET_OFFSETS.sumPriceX64, sumPriceX64);
      writeTestU128(data, FEED_BUCKET_OFFSETS.sumWeight, 8n);
      writeTestU128(
        data,
        FEED_BUCKET_OFFSETS.depthTo50BpsMin,
        depthTo50BpsMin,
      );
      writeTestU128(data, FEED_BUCKET_OFFSETS.liquidityMin, liquidityMin);
      data.writeUInt16LE(confidenceMaxBps, FEED_BUCKET_OFFSETS.confidenceMaxBps);
      data.writeUInt16LE(maxDispersionBps, FEED_BUCKET_OFFSETS.maxDispersionBps);
      writeTestU64(data, FEED_BUCKET_OFFSETS.sourceSetRevision, 3n);
      writeTestU64(
        data,
        FEED_BUCKET_OFFSETS.sourceMask,
        overrides.sourceMask ?? 0b1111n,
      );
    }),
  );
const bucketDerivedSummary = summarizeFeedTwapFromBuckets({
  feedId: TEST_FEED_ID,
  twapVersion: TEST_TWAP_VERSION,
  bucketSpanSlots: 5,
  expectedEndBucketStartSlot: TEST_SNAPSHOT_SLOT,
  clockSlot: TEST_SNAPSHOT_SLOT + 4n,
  maxObservationAgeSlots: 5,
  minSourceCount: 4,
  shortWindowBucketCount: 1,
  mediumWindowBucketCount: 2,
  longWindowBucketCount: 3,
  selectedPlanHash: TEST_PLAN_HASH,
  correlationMaskHash: Buffer.alloc(32, 12),
  maxDispersionBps: 20,
  feedBuckets: [
    buildFeedBucketForDerivedSummary(
      TEST_SNAPSHOT_SLOT - 10n,
      8_400_000n,
      700_000n,
      900_000n,
      11,
      5,
    ),
    buildFeedBucketForDerivedSummary(
      TEST_SNAPSHOT_SLOT - 5n,
      8_600_000n,
      600_000n,
      800_000n,
      13,
      10,
    ),
    buildFeedBucketForDerivedSummary(
      TEST_SNAPSHOT_SLOT,
      8_800_000n,
      500_000n,
      400_000n,
      17,
      15,
    ),
  ],
});
assert.equal(bucketDerivedSummary.freshnessProfile, FreshnessProfile.Safe5);
assert.equal(bucketDerivedSummary.short.twapPriceX64, 1_100_000n);
assert.equal(bucketDerivedSummary.medium.twapPriceX64, 1_075_000n);
assert.equal(bucketDerivedSummary.long.twapPriceX64, 1_050_000n);
assert.equal(bucketDerivedSummary.short.endSlot, TEST_SNAPSHOT_SLOT + 4n);
assert.equal(bucketDerivedSummary.medium.endSlot, TEST_SNAPSHOT_SLOT - 1n);
assert.equal(bucketDerivedSummary.long.endSlot, TEST_SNAPSHOT_SLOT - 6n);
assert.equal(bucketDerivedSummary.short.endSlot > bucketDerivedSummary.medium.endSlot, true);
assert.equal(bucketDerivedSummary.medium.endSlot > bucketDerivedSummary.long.endSlot, true);
assert.equal(bucketDerivedSummary.medium.bucketStartSlot, TEST_SNAPSHOT_SLOT - 5n);
assert.equal(bucketDerivedSummary.long.bucketStartSlot, TEST_SNAPSHOT_SLOT - 10n);
assert.equal(bucketDerivedSummary.sourceActivitySlotMin, TEST_SNAPSHOT_SLOT + 4n);
assert.equal(bucketDerivedSummary.sourceMask, 0b1111n);
assert.equal(bucketDerivedSummary.sourceCount, 4);
assert.equal(bucketDerivedSummary.minBucketSourceCount, 4);
assert.equal(bucketDerivedSummary.coverageRatioBps, 10_000);
assert.equal(bucketDerivedSummary.unknownActivitySourceMask, 0n);
assert.equal(bucketDerivedSummary.minDepthTo50BpsWindow, 500_000n);
assert.equal(bucketDerivedSummary.manipulationCostFloorWindow, 400_000n);
assert.equal(bucketDerivedSummary.sourceSetRevision, 3n);
assert.equal(bucketDerivedSummary.maxConfidenceBps, 17);
assert.equal(bucketDerivedSummary.maxDispersionBps, 15);
const passingBucketDerivedPolicy = evaluateFeedBucketDerivedPolicy({
  summary: bucketDerivedSummary,
  minSourceCount: 4,
  maxConfidenceBps: 20,
  maxDispersionBps: 20,
  minDepthTo50BpsWindow: 400_000n,
  minManipulationCostFloorWindow: 300_000n,
});
assert.equal(passingBucketDerivedPolicy.eligible, true);
assert.equal(passingBucketDerivedPolicy.failures.length, 0);
const failingBucketDerivedPolicy = evaluateFeedBucketDerivedPolicy({
  summary: bucketDerivedSummary,
  minSourceCount: 5,
  maxConfidenceBps: 16,
  maxDispersionBps: 14,
  minDepthTo50BpsWindow: 600_000n,
  minManipulationCostFloorWindow: 500_000n,
});
assert.equal(failingBucketDerivedPolicy.eligible, false);
assert.deepEqual(
  failingBucketDerivedPolicy.failures.map((failure) => failure.code),
  [
    "SourceCountTooLow",
    "ConfidenceTooWide",
    "DispersionTooWide",
    "DepthTooLow",
    "ManipulationCostTooLow",
  ],
);
const partialCoverageBucketSummary = summarizeFeedTwapFromBuckets({
  feedId: TEST_FEED_ID,
  twapVersion: TEST_TWAP_VERSION,
  bucketSpanSlots: 5,
  expectedEndBucketStartSlot: TEST_SNAPSHOT_SLOT,
  clockSlot: TEST_SNAPSHOT_SLOT + 4n,
  maxObservationAgeSlots: 5,
  minSourceCount: 4,
  shortWindowBucketCount: 1,
  mediumWindowBucketCount: 2,
  longWindowBucketCount: 3,
  selectedPlanHash: TEST_PLAN_HASH,
  correlationMaskHash: Buffer.alloc(32, 12),
  maxDispersionBps: 20,
  feedBuckets: [
    buildFeedBucketForDerivedSummary(
      TEST_SNAPSHOT_SLOT - 10n,
      8_000_000n,
      700_000n,
      900_000n,
      11,
      5,
      { coverageRatioBps: 8_000 },
    ),
    buildFeedBucketForDerivedSummary(
      TEST_SNAPSHOT_SLOT - 5n,
      8_400_000n,
      600_000n,
      800_000n,
      13,
      10,
      { coverageRatioBps: 9_000 },
    ),
    buildFeedBucketForDerivedSummary(
      TEST_SNAPSHOT_SLOT,
      8_800_000n,
      500_000n,
      400_000n,
      17,
      15,
      { coverageRatioBps: 10_000 },
    ),
  ],
});
assert.equal(partialCoverageBucketSummary.coverageRatioBps, 8_000);
assert.equal(partialCoverageBucketSummary.unknownActivitySourceMask, 0n);
assert.throws(
  () =>
    summarizeFeedTwapFromBuckets({
      feedId: TEST_FEED_ID,
      twapVersion: TEST_TWAP_VERSION,
      bucketSpanSlots: 5,
      expectedEndBucketStartSlot: TEST_SNAPSHOT_SLOT,
      clockSlot: TEST_SNAPSHOT_SLOT + 4n,
      maxObservationAgeSlots: 5,
      minSourceCount: 3,
      shortWindowBucketCount: 1,
      mediumWindowBucketCount: 2,
      longWindowBucketCount: 3,
      selectedPlanHash: TEST_PLAN_HASH,
      correlationMaskHash: Buffer.alloc(32, 12),
      maxDispersionBps: 20,
      feedBuckets: [
        buildFeedBucketForDerivedSummary(
          TEST_SNAPSHOT_SLOT - 10n,
          8_000_000n,
          700_000n,
          900_000n,
          11,
          5,
          { sourceMask: 0b1111n },
        ),
        buildFeedBucketForDerivedSummary(
          TEST_SNAPSHOT_SLOT - 5n,
          8_400_000n,
          600_000n,
          800_000n,
          13,
          10,
          { sourceMask: 0b0111n, sourceCount: 3 },
        ),
        buildFeedBucketForDerivedSummary(
          TEST_SNAPSHOT_SLOT,
          8_800_000n,
          500_000n,
          400_000n,
          17,
          15,
          { sourceMask: 0b1111n },
        ),
      ],
    }),
  /InvalidFeedBucket/,
);
const tierAAnchorPolicyHash = Buffer.alloc(32, 41);
const tierAParityReportHash = Buffer.alloc(32, 42);
const tierAStructuredAnchorPolicy = {
  feedId: TEST_FEED_ID,
  anchorProvider: AnchorProvider.Pyth,
  providerProgramId: Buffer.alloc(32, 47),
  providerFeedHash: Buffer.alloc(32, 48),
  verificationLevel: 1,
  minPublisherCount: 5,
  maxConfidenceBps: 10,
  maxPublishAgeSlots: 8,
  maxDivergenceBps: 25,
};
const tierAStructuredAnchorPolicyHash = computeTierAAnchorPolicyHash(
  tierAStructuredAnchorPolicy,
);
const tierAOracleParityReport = {
  feedId: TEST_FEED_ID,
  reportSlot: TEST_SNAPSHOT_SLOT + 4n,
  mimirPriceX64: bucketDerivedSummary.long.twapPriceX64,
  referencePriceX64: bucketDerivedSummary.long.twapPriceX64 + 1_000n,
  anchorProvider: AnchorProvider.Pyth,
  anchorStatus: AnchorStatus.Ok,
  anchorPolicyHash: tierAStructuredAnchorPolicyHash,
  referenceFeedHash: Buffer.alloc(32, 46),
  anchorConfidenceBps: 8,
  maxAnchorConfidenceBps: 10,
  maxAnchorDivergenceBps: 25,
  sourceCount: 4,
  venueGroupCount: 4,
  correlationGroupCount: 4,
};
const tierAOracleParityReportHash = computeTierAOracleParityReportHash(
  tierAOracleParityReport,
);
const tierARouteableDepthEvidence = {
  targetBps: 50,
  sides: [
    {
      side: "up" as const,
      targetBps: 50,
      covered: true,
      rangeCount: 3,
      missingRangeCount: 0,
      capitalRequiredFloor: 120_000n,
      economicLossFloor: 110_000n,
      liquidityAgeSlotsMin: 128,
    },
    {
      side: "down" as const,
      targetBps: 50,
      covered: true,
      rangeCount: 4,
      capitalRequiredFloor: 130_000n,
      economicLossFloor: 115_000n,
      liquidityAgeSlotsMin: 96,
    },
  ],
};
const tierARouteableDepthRangeEvidenceHash =
  computeRouteableDepthRangeEvidenceHash(tierARouteableDepthEvidence);
const tierARouteableDepthAdapterFixtureSetHash = Buffer.alloc(32, 60).toString(
  "hex",
);
const tierAManipulationCostVectorHash = Buffer.alloc(32, 65).toString("hex");
const manipulationCostVectorSources = [
  {
    sourceId: "orca-whirlpool-tick-array-v1",
    adapterType: SourceAdapterType.OrcaWhirlpool,
    fixtureHash: Buffer.alloc(32, 61).toString("hex"),
    venueGroup: 1,
    correlationGroup: 1,
    weightBps: 2_500,
    capitalRequiredFloor: 120_000n,
    economicLossFloor: 120_000n,
    executableOnchainAdapter: true,
    productionPriorityEligible: true,
    productionPriorityBlockingReasons: [],
  },
  {
    sourceId: "raydium-clmm-tick-array-v1",
    adapterType: SourceAdapterType.RaydiumClmm,
    fixtureHash: Buffer.alloc(32, 62).toString("hex"),
    venueGroup: 2,
    correlationGroup: 2,
    weightBps: 2_500,
    capitalRequiredFloor: 130_000n,
    economicLossFloor: 130_000n,
    executableOnchainAdapter: true,
    productionPriorityEligible: true,
    productionPriorityBlockingReasons: [],
  },
  {
    sourceId: "meteora-dlmm-three-bin-array-v1",
    adapterType: SourceAdapterType.MeteoraDlmm,
    fixtureHash: Buffer.alloc(32, 63).toString("hex"),
    venueGroup: 3,
    correlationGroup: 3,
    weightBps: 2_500,
    capitalRequiredFloor: 140_000n,
    economicLossFloor: 140_000n,
    executableOnchainAdapter: true,
    productionPriorityEligible: true,
    productionPriorityBlockingReasons: [],
  },
  {
    sourceId: "openbook-l2-book-v1",
    adapterType: 4,
    fixtureHash: Buffer.alloc(32, 64).toString("hex"),
    venueGroup: 4,
    correlationGroup: 4,
    weightBps: 2_500,
    capitalRequiredFloor: 150_000n,
    economicLossFloor: 150_000n,
    executableOnchainAdapter: true,
    productionPriorityEligible: false,
    productionPriorityBlockingReasons: [
      "openbook-live-trade-flow-proof-missing",
      "openbook-two-sided-depth-proof-missing",
      "openbook-liquidity-age-calibration-missing",
      "openbook-manipulation-cost-calibration-missing",
    ],
  },
];
const passingManipulationCostVector = evaluateManipulationCostVector({
  sources: manipulationCostVectorSources,
  acceptedNotional: 10_000n,
  manipulationSafetyFactor: 10,
  minSourceCount: 4,
  minVenueGroupCount: 4,
  minCorrelationGroupCount: 4,
  maxSingleSourceWeightBps: 2_500,
  maxCorrelationGroupWeightBps: 2_500,
});
assert.equal(
  MANIPULATION_COST_VECTOR_HASH_DOMAIN,
  "MIMIR_MANIPULATION_COST_VECTOR_V1",
);
assert.equal(passingManipulationCostVector.eligible, true);
assert.equal(passingManipulationCostVector.failures.length, 0);
assert.equal(passingManipulationCostVector.sourceCount, 4);
assert.equal(passingManipulationCostVector.totalWeightBps, 10_000);
assert.equal(passingManipulationCostVector.venueGroupCount, 4);
assert.equal(passingManipulationCostVector.correlationGroupCount, 4);
assert.equal(passingManipulationCostVector.capitalRequiredFloorMin, 120_000n);
assert.equal(passingManipulationCostVector.economicLossFloorMin, 120_000n);
assert.equal(passingManipulationCostVector.weightedEconomicLossFloor, 135_000n);
assert.equal(passingManipulationCostVector.requiredEconomicLossFloor, 100_000n);
assert.deepEqual(
  passingManipulationCostVector.correlationGroups.map((group) => [
    group.group,
    group.weightBps,
    group.weightedEconomicLossFloor,
  ]),
  [
    [1, 2_500, 30_000n],
    [2, 2_500, 32_500n],
    [3, 2_500, 35_000n],
    [4, 2_500, 37_500n],
  ],
);
const manipulationCostVectorHash = computeManipulationCostVectorHash({
  sources: manipulationCostVectorSources,
  acceptedNotional: 10_000n,
  evaluation: passingManipulationCostVector,
});
const manipulationCostVectorReportRoundTripPayload = {
  sources: manipulationCostVectorSources,
  acceptedNotional: 10_000n,
  evaluation: passingManipulationCostVector,
};
const parsedManipulationCostVectorReport = JSON.parse(
  stringifyManipulationCostVectorReport({
    vectorHash: computeManipulationCostVectorHash(
      manipulationCostVectorReportRoundTripPayload,
    ),
    payload: manipulationCostVectorReportRoundTripPayload,
  }),
) as {
  vectorHash: string;
  payload: unknown;
};
assert.match(manipulationCostVectorHash, /^[0-9a-f]{64}$/);
assert.equal(
  manipulationCostVectorHash,
  computeManipulationCostVectorHash({
    evaluation: passingManipulationCostVector,
    acceptedNotional: 10_000n,
    sources: manipulationCostVectorSources,
  }),
);
assert.equal(
  parsedManipulationCostVectorReport.vectorHash,
  computeManipulationCostVectorHash(parsedManipulationCostVectorReport.payload),
);
const sourceOverweightManipulationCostVector = evaluateManipulationCostVector({
  sources: manipulationCostVectorSources.map((source, index) => ({
    ...source,
    weightBps: index === 0 ? 4_000 : 2_000,
  })),
  acceptedNotional: 10_000n,
  maxSingleSourceWeightBps: 2_500,
  maxCorrelationGroupWeightBps: 5_000,
});
assert.equal(sourceOverweightManipulationCostVector.eligible, false);
assert.deepEqual(
  sourceOverweightManipulationCostVector.failures.map(
    (failure) => failure.code,
  ),
  ["SourceWeightTooHigh"],
);
const correlatedManipulationCostVector = evaluateManipulationCostVector({
  sources: manipulationCostVectorSources.map((source, index) => ({
    ...source,
    correlationGroup: index <= 1 ? 1 : index + 1,
  })),
  acceptedNotional: 10_000n,
  minCorrelationGroupCount: 3,
  maxCorrelationGroupWeightBps: 2_500,
});
assert.equal(correlatedManipulationCostVector.eligible, false);
assert.deepEqual(
  correlatedManipulationCostVector.failures.map((failure) => failure.code),
  ["CorrelationGroupWeightTooHigh"],
);
const lowLossManipulationCostVector = evaluateManipulationCostVector({
  sources: manipulationCostVectorSources.map((source) => ({
    ...source,
    economicLossFloor: 10_000n,
  })),
  acceptedNotional: 10_000n,
  manipulationSafetyFactor: 10,
});
assert.equal(lowLossManipulationCostVector.eligible, false);
assert.deepEqual(
  lowLossManipulationCostVector.failures.map((failure) => failure.code),
  ["WeightedEconomicLossTooLow"],
);
const missingExecutableManipulationCostVector = evaluateManipulationCostVector({
  sources: manipulationCostVectorSources.map((source, index) => ({
    ...source,
    executableOnchainAdapter:
      index === manipulationCostVectorSources.length - 1
        ? false
        : source.executableOnchainAdapter,
  })),
  acceptedNotional: 10_000n,
  requireExecutableOnchainAdapters: true,
});
assert.deepEqual(
  missingExecutableManipulationCostVector.failures.map(
    (failure) => failure.code,
  ),
  ["AdapterNotExecutable"],
);
const supportOnlyManipulationCostVector = evaluateManipulationCostVector({
  sources: manipulationCostVectorSources,
  acceptedNotional: 10_000n,
  requireProductionPrioritySources: true,
});
assert.deepEqual(
  supportOnlyManipulationCostVector.failures.map((failure) => failure.code),
  ["SourceNotProductionPriority"],
);
const duplicateFixtureManipulationCostVector = evaluateManipulationCostVector({
  sources: manipulationCostVectorSources.map((source, index) => ({
    ...source,
    fixtureHash:
      index === 1
        ? manipulationCostVectorSources[0].fixtureHash
        : source.fixtureHash,
  })),
  acceptedNotional: 10_000n,
});
assert.equal(duplicateFixtureManipulationCostVector.eligible, false);
assert.deepEqual(
  duplicateFixtureManipulationCostVector.failures.map((failure) => failure.code),
  ["DuplicateFixtureHash"],
);
assert.throws(
  () =>
    evaluateManipulationCostVector({
      sources: [
        manipulationCostVectorSources[0],
        manipulationCostVectorSources[0],
        manipulationCostVectorSources[1],
        manipulationCostVectorSources[2],
      ],
      acceptedNotional: 10_000n,
    }),
  /InvalidManipulationCostVector/,
);
const tierAHighNotionalRouteableDepthEvidence = {
  targetBps: 50,
  sides: [
    {
      side: "up" as const,
      targetBps: 50,
      covered: true,
      rangeCount: 8,
      missingRangeCount: 0,
      capitalRequiredFloor: 650_000n,
      economicLossFloor: 600_000n,
      liquidityAgeSlotsMin: 128,
    },
    {
      side: "down" as const,
      targetBps: 50,
      covered: true,
      rangeCount: 8,
      capitalRequiredFloor: 700_000n,
      economicLossFloor: 625_000n,
      liquidityAgeSlotsMin: 96,
    },
  ],
};
const passingBucketTierAEvidence = evaluateFeedBucketTierAEvidence({
  summary: bucketDerivedSummary,
  sourceWeightsBps: [2_500, 2_500, 2_500, 2_500],
  venueGroupCount: 4,
  correlationGroupWeightsBps: [2_500, 2_500, 2_500, 2_500],
  acceptedNotional: 10_000n,
  manipulationSafetyFactor: 10,
  maxTwapDivergenceBps: 500,
  minLiquidityAgeSlots: 64,
  liquidityAgeSlotsMin: 128,
  parityReportHash: tierAParityReportHash,
  expectedParityReportHash: tierAParityReportHash,
  routeableDepth: tierARouteableDepthEvidence,
  anchor: {
    anchorProvider: AnchorProvider.Pyth,
    anchorStatus: AnchorStatus.Ok,
    anchorPolicyHash: tierAAnchorPolicyHash,
    expectedAnchorPolicyHash: tierAAnchorPolicyHash,
    anchorConfidenceBps: 8,
    maxAnchorConfidenceBps: 10,
    anchorDivergenceBps: 12,
    maxAnchorDivergenceBps: 25,
  },
});
assert.equal(passingBucketTierAEvidence.eligible, true);
assert.equal(passingBucketTierAEvidence.requiredManipulationCostFloor, 100_000n);
assert.equal(passingBucketTierAEvidence.routeableDepth?.eligible, true);
assert.equal(passingBucketTierAEvidence.failures.length, 0);
const passingAnchorPolicy = evaluateTierAAnchorPolicy({
  policy: tierAStructuredAnchorPolicy,
  expectedFeedId: TEST_FEED_ID,
});
assert.equal(passingAnchorPolicy.eligible, true);
assert.equal(
  passingAnchorPolicy.anchorPolicyHash.equals(tierAStructuredAnchorPolicyHash),
  true,
);
const parsedAnchorPolicyReport = JSON.parse(
  stringifyAnchorPolicyReport({
    schema: "mimir-anchor-policy-report-v1",
    anchorPolicyHash: passingAnchorPolicy.anchorPolicyHash,
    anchorPolicy: tierAStructuredAnchorPolicy,
    evaluation: passingAnchorPolicy,
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
    },
  }),
) as {
  anchorPolicyHash: string;
  anchorPolicy: {
    feedId: string;
    providerProgramId: string;
    providerFeedHash: string;
  } & Omit<
    typeof tierAStructuredAnchorPolicy,
    "feedId" | "providerProgramId" | "providerFeedHash"
  >;
  evaluation: {
    anchorPolicyHash: string;
    eligible: boolean;
  };
};
const parsedAnchorPolicy = {
  ...parsedAnchorPolicyReport.anchorPolicy,
  feedId: Buffer.from(parsedAnchorPolicyReport.anchorPolicy.feedId, "hex"),
  providerProgramId: Buffer.from(
    parsedAnchorPolicyReport.anchorPolicy.providerProgramId,
    "hex",
  ),
  providerFeedHash: Buffer.from(
    parsedAnchorPolicyReport.anchorPolicy.providerFeedHash,
    "hex",
  ),
};
assert.equal(
  parsedAnchorPolicyReport.anchorPolicyHash,
  computeTierAAnchorPolicyHash(parsedAnchorPolicy).toString("hex"),
);
assert.equal(
  parsedAnchorPolicyReport.evaluation.anchorPolicyHash,
  parsedAnchorPolicyReport.anchorPolicyHash,
);
assert.equal(parsedAnchorPolicyReport.evaluation.eligible, true);
const failingAnchorPolicy = evaluateTierAAnchorPolicy({
  policy: {
    ...tierAStructuredAnchorPolicy,
    providerProgramId: Buffer.alloc(32),
    providerFeedHash: Buffer.alloc(32),
    minPublisherCount: 0,
  },
  expectedFeedId: TEST_FEED_ID,
});
assert.equal(failingAnchorPolicy.eligible, false);
assert.deepEqual(
  failingAnchorPolicy.failures.map((failure) => failure.code),
  [
    "ProviderProgramMissing",
    "ProviderFeedMissing",
    "PublisherCountTooLow",
  ],
);
const providerAccountDataHash = computeTierAProviderAccountDataHash(
  Buffer.from("pyth-fixture-account-data", "ascii"),
);
const tierAProviderAccountPolicy = {
  ...tierAStructuredAnchorPolicy,
  providerFeedHash: providerAccountDataHash,
};
const passingProviderAccountEvidence = evaluateTierAProviderAccountEvidence({
  policy: tierAProviderAccountPolicy,
  clockSlot: TEST_SNAPSHOT_SLOT + 5n,
  evidence: {
    feedId: TEST_FEED_ID,
    anchorProvider: AnchorProvider.Pyth,
    providerProgramId: tierAProviderAccountPolicy.providerProgramId,
    providerFeedHash: providerAccountDataHash,
    accountOwnerProgramId: tierAProviderAccountPolicy.providerProgramId,
    accountDataHash: providerAccountDataHash,
    verificationLevel: 1,
    publisherCount: 5,
    publishSlot: TEST_SNAPSHOT_SLOT,
    confidenceBps: 8,
    divergenceBps: 12,
  },
});
assert.equal(
  TIER_A_PROVIDER_ACCOUNT_DATA_HASH_DOMAIN,
  "MIMIR_PROVIDER_ACCOUNT_DATA_V1",
);
assert.equal(passingProviderAccountEvidence.eligible, true);
assert.equal(
  passingProviderAccountEvidence.anchorPolicyHash.equals(
    computeTierAAnchorPolicyHash(tierAProviderAccountPolicy),
  ),
  true,
);
const mismatchedPolicyFeedProviderAccountEvidence =
  evaluateTierAProviderAccountEvidence({
    policy: {
      ...tierAProviderAccountPolicy,
      feedId: Buffer.alloc(32, 61),
    },
    expectedFeedId: TEST_FEED_ID,
    clockSlot: TEST_SNAPSHOT_SLOT + 5n,
    evidence: {
      feedId: TEST_FEED_ID,
      anchorProvider: AnchorProvider.Pyth,
      providerProgramId: tierAProviderAccountPolicy.providerProgramId,
      providerFeedHash: providerAccountDataHash,
      accountOwnerProgramId: tierAProviderAccountPolicy.providerProgramId,
      accountDataHash: providerAccountDataHash,
      verificationLevel: 1,
      publisherCount: 5,
      publishSlot: TEST_SNAPSHOT_SLOT,
      confidenceBps: 8,
      divergenceBps: 12,
    },
  });
assert.equal(mismatchedPolicyFeedProviderAccountEvidence.eligible, false);
assert.deepEqual(
  mismatchedPolicyFeedProviderAccountEvidence.failures.map(
    (failure) => failure.code,
  ),
  ["FeedMismatch"],
);
const failingProviderAccountEvidence = evaluateTierAProviderAccountEvidence({
  policy: tierAProviderAccountPolicy,
  clockSlot: TEST_SNAPSHOT_SLOT + 50n,
  evidence: {
    feedId: TEST_FEED_ID,
    anchorProvider: AnchorProvider.Pyth,
    providerProgramId: tierAProviderAccountPolicy.providerProgramId,
    providerFeedHash: Buffer.alloc(32, 50),
    accountOwnerProgramId: Buffer.alloc(32, 51),
    accountDataHash: Buffer.alloc(32, 52),
    verificationLevel: 0,
    publisherCount: 0,
    publishSlot: TEST_SNAPSHOT_SLOT,
    confidenceBps: 20,
    divergenceBps: 40,
  },
});
assert.deepEqual(
  failingProviderAccountEvidence.failures.map((failure) => failure.code),
  [
    "AccountOwnerMismatch",
    "ProviderFeedHashMismatch",
    "AccountDataHashMismatch",
    "VerificationLevelTooLow",
    "PublisherCountTooLow",
    "PublishSlotStale",
    "ConfidenceTooWide",
    "DivergenceTooWide",
  ],
);
const pythPriceAccountData = buildTestPythPriceAccountData();
const parsedPythPriceAccount = parsePythPriceAccountData(pythPriceAccountData);
assert.equal(parsedPythPriceAccount.magic, PYTH_PRICE_ACCOUNT_MAGIC);
assert.equal(parsedPythPriceAccount.version, PYTH_PRICE_ACCOUNT_VERSION);
assert.equal(parsedPythPriceAccount.accountType, PYTH_PRICE_ACCOUNT_TYPE);
assert.equal(parsedPythPriceAccount.priceType, PYTH_PRICE_TYPE_PRICE);
assert.equal(parsedPythPriceAccount.numQuoters, 5);
assert.equal(parsedPythPriceAccount.aggregate.status, PYTH_PRICE_STATUS_TRADING);
assert.equal(parsedPythPriceAccount.aggregate.publishSlot, TEST_SNAPSHOT_SLOT);
assert.equal(parsedPythPriceAccount.confidenceBps, 8);
const pythProviderAccountEvidence = buildPythProviderAccountEvidence({
  feedId: TEST_FEED_ID,
  providerProgramId: tierAProviderAccountPolicy.providerProgramId,
  accountOwnerProgramId: tierAProviderAccountPolicy.providerProgramId,
  accountData: pythPriceAccountData,
  divergenceBps: 12,
});
const pythProviderAccountPolicy = {
  ...tierAStructuredAnchorPolicy,
  providerFeedHash: pythProviderAccountEvidence.providerFeedHash,
};
assert.equal(pythProviderAccountEvidence.anchorProvider, AnchorProvider.Pyth);
assert.equal(pythProviderAccountEvidence.publisherCount, 5);
assert.equal(pythProviderAccountEvidence.publishSlot, TEST_SNAPSHOT_SLOT);
assert.equal(pythProviderAccountEvidence.confidenceBps, 8);
assert.equal(
  Buffer.from(pythProviderAccountEvidence.accountDataHash ?? []).equals(
    pythProviderAccountEvidence.providerFeedHash,
  ),
  true,
);
const passingPythProviderAccountEvidence =
  evaluateTierAProviderAccountEvidence({
    policy: pythProviderAccountPolicy,
    clockSlot: TEST_SNAPSHOT_SLOT + 5n,
    evidence: pythProviderAccountEvidence,
  });
assert.equal(passingPythProviderAccountEvidence.eligible, true);
const parsedProviderAccountEvidenceReport = JSON.parse(
  stringifyProviderAccountEvidenceReport({
    schema: "mimir-provider-account-evidence-report-v1",
    hashDomain: TIER_A_PROVIDER_ACCOUNT_DATA_HASH_DOMAIN,
    accountDataEncoding: "hex",
    accountData: Buffer.from(pythPriceAccountData).toString("hex"),
    providerAccountDataHash: pythProviderAccountEvidence.accountDataHash,
    providerAccountEvidence: pythProviderAccountEvidence,
    anchorPolicy: pythProviderAccountPolicy,
    evaluation: passingPythProviderAccountEvidence,
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
    },
  }),
) as {
  accountData: string;
  providerAccountDataHash: string;
  providerAccountEvidence: {
    accountDataHash: string;
    providerFeedHash: string;
  };
  evaluation: {
    anchorPolicyHash: string;
    eligible: boolean;
  };
};
assert.equal(
  parsedProviderAccountEvidenceReport.providerAccountDataHash,
  computeTierAProviderAccountDataHash(
    Buffer.from(parsedProviderAccountEvidenceReport.accountData, "hex"),
  ).toString("hex"),
);
assert.equal(
  parsedProviderAccountEvidenceReport.providerAccountEvidence.accountDataHash,
  parsedProviderAccountEvidenceReport.providerAccountEvidence.providerFeedHash,
);
assert.equal(
  parsedProviderAccountEvidenceReport.evaluation.anchorPolicyHash,
  computeTierAAnchorPolicyHash(pythProviderAccountPolicy).toString("hex"),
);
assert.equal(parsedProviderAccountEvidenceReport.evaluation.eligible, true);
const pythProviderProgramKey = new PublicKey(
  tierAProviderAccountPolicy.providerProgramId,
);
const pythProviderAccountKey = Keypair.generate().publicKey;
const fetchedPythProviderAccountEvidence =
  await fetchPythProviderAccountEvidence({
    connection: {
      async getAccountInfo(publicKey, commitment) {
        assert.equal(publicKey.equals(pythProviderAccountKey), true);
        assert.equal(commitment, "confirmed");
        return {
          data: pythPriceAccountData,
          owner: pythProviderProgramKey,
          executable: false,
        };
      },
    },
    providerAccount: pythProviderAccountKey,
    feedId: TEST_FEED_ID,
    providerProgramId: pythProviderProgramKey,
    divergenceBps: 12,
    commitment: "confirmed",
  });
assert.equal(
  fetchedPythProviderAccountEvidence.providerAccount.equals(
    pythProviderAccountKey,
  ),
  true,
);
assert.equal(fetchedPythProviderAccountEvidence.parsed.numQuoters, 5);
assert.equal(
  fetchedPythProviderAccountEvidence.evidence.providerFeedHash.length,
  32,
);
assert.equal(
  fetchedPythProviderAccountEvidence.accountDataHash.equals(
    pythProviderAccountEvidence.providerFeedHash,
  ),
  true,
);
const pythPriceUpdateV2AccountData = buildTestPythPriceUpdateV2AccountData();
const parsedPythPriceUpdateV2 = parsePythPriceUpdateV2AccountData(
  pythPriceUpdateV2AccountData,
);
assert.equal(parsedPythPriceUpdateV2.verificationLevel.kind, "full");
assert.equal(parsedPythPriceUpdateV2.feedId.equals(Buffer.from(TEST_FEED_ID)), true);
assert.equal(parsedPythPriceUpdateV2.postedSlot, TEST_SNAPSHOT_SLOT);
assert.equal(parsedPythPriceUpdateV2.publishTime, 1_700_000_000n);
assert.equal(parsedPythPriceUpdateV2.confidenceBps, 8);
const pythPriceUpdateV2ProviderEvidence =
  buildPythPriceUpdateV2ProviderAccountEvidence({
    feedId: TEST_FEED_ID,
    providerProgramId: tierAProviderAccountPolicy.providerProgramId,
    accountOwnerProgramId: tierAProviderAccountPolicy.providerProgramId,
    accountData: pythPriceUpdateV2AccountData,
    divergenceBps: 12,
  });
const pythPriceUpdateV2Policy = {
  ...tierAStructuredAnchorPolicy,
  providerFeedHash: pythPriceUpdateV2ProviderEvidence.providerFeedHash,
  verificationLevel: PYTH_PRICE_UPDATE_V2_FULL_VERIFICATION_LEVEL,
  minPublisherCount: PYTH_PRICE_UPDATE_V2_FULL_VERIFICATION_LEVEL,
};
assert.equal(
  pythPriceUpdateV2ProviderEvidence.verificationLevel,
  PYTH_PRICE_UPDATE_V2_FULL_VERIFICATION_LEVEL,
);
assert.equal(
  pythPriceUpdateV2ProviderEvidence.publisherCount,
  PYTH_PRICE_UPDATE_V2_FULL_VERIFICATION_LEVEL,
);
assert.equal(pythPriceUpdateV2ProviderEvidence.publishSlot, 0n);
assert.equal(pythPriceUpdateV2ProviderEvidence.publishTime, 1_700_000_000n);
assert.equal(pythPriceUpdateV2ProviderEvidence.postedSlot, TEST_SNAPSHOT_SLOT);
assert.equal(
  evaluateTierAProviderAccountEvidence({
    policy: pythPriceUpdateV2Policy,
    clockSlot: TEST_SNAPSHOT_SLOT + 5n,
    clockUnixTimestamp: 1_700_000_005n,
    maxPublishAgeSeconds: 8n,
    evidence: pythPriceUpdateV2ProviderEvidence,
  }).eligible,
  true,
);
assert.deepEqual(
  evaluateTierAProviderAccountEvidence({
    policy: pythPriceUpdateV2Policy,
    clockSlot: TEST_SNAPSHOT_SLOT + 5n,
    evidence: pythPriceUpdateV2ProviderEvidence,
  }).failures.map((failure) => failure.code),
  ["PublishTimeStale"],
);
assert.deepEqual(
  evaluateTierAProviderAccountEvidence({
    policy: pythPriceUpdateV2Policy,
    clockSlot: TEST_SNAPSHOT_SLOT + 5n,
    clockUnixTimestamp: 1_700_000_050n,
    maxPublishAgeSeconds: 8n,
    evidence: pythPriceUpdateV2ProviderEvidence,
  }).failures.map((failure) => failure.code),
  ["PublishTimeStale"],
);
const fetchedPythPriceUpdateV2ProviderEvidence =
  await fetchPythPriceUpdateV2ProviderAccountEvidence({
    connection: {
      async getAccountInfo(publicKey, commitment) {
        assert.equal(publicKey.equals(pythProviderAccountKey), true);
        assert.equal(commitment, "confirmed");
        return {
          data: pythPriceUpdateV2AccountData,
          owner: pythProviderProgramKey,
          executable: false,
        };
      },
    },
    providerAccount: pythProviderAccountKey,
    feedId: TEST_FEED_ID,
    providerProgramId: pythProviderProgramKey,
    divergenceBps: 12,
    commitment: "confirmed",
  });
assert.equal(
  fetchedPythPriceUpdateV2ProviderEvidence.accountDataHash.equals(
    pythPriceUpdateV2ProviderEvidence.providerFeedHash,
  ),
  true,
);
const partialPythPriceUpdateV2AccountData =
  buildTestPythPriceUpdateV2AccountData({
    verificationLevel: { kind: "partial", numSignatures: 7 },
  });
assert.equal(
  parsePythPriceUpdateV2AccountData(partialPythPriceUpdateV2AccountData)
    .verificationLevel.kind,
  "partial",
);
assert.equal(
  buildPythPriceUpdateV2ProviderAccountEvidence({
    feedId: TEST_FEED_ID,
    providerProgramId: tierAProviderAccountPolicy.providerProgramId,
    accountOwnerProgramId: tierAProviderAccountPolicy.providerProgramId,
    accountData: partialPythPriceUpdateV2AccountData,
    divergenceBps: 12,
  }).verificationLevel,
  7,
);
await assert.rejects(
  () =>
    fetchPythProviderAccountEvidence({
      connection: {
        async getAccountInfo() {
          return {
            data: pythPriceAccountData,
            owner: Keypair.generate().publicKey,
            executable: false,
          };
        },
      },
      providerAccount: pythProviderAccountKey,
      feedId: TEST_FEED_ID,
      providerProgramId: pythProviderProgramKey,
      divergenceBps: 12,
    }),
  /InvalidPythProviderAccount/,
);
const haltedPythPriceAccountData = buildTestPythPriceAccountData({
  status: 2,
});
assert.throws(
  () =>
    buildPythProviderAccountEvidence({
      feedId: TEST_FEED_ID,
      providerProgramId: tierAProviderAccountPolicy.providerProgramId,
      accountOwnerProgramId: tierAProviderAccountPolicy.providerProgramId,
      accountData: haltedPythPriceAccountData,
      divergenceBps: 12,
    }),
  /InvalidPythPriceAccountData/,
);
const malformedPythPriceAccountData = Buffer.from(pythPriceAccountData);
malformedPythPriceAccountData.writeUInt32LE(0, 0);
assert.throws(
  () => parsePythPriceAccountData(malformedPythPriceAccountData),
  /InvalidPythPriceAccountData/,
);
const malformedPythPriceUpdateV2AccountData = Buffer.from(
  pythPriceUpdateV2AccountData,
);
malformedPythPriceUpdateV2AccountData[0] ^= 0xff;
assert.throws(
  () => parsePythPriceUpdateV2AccountData(malformedPythPriceUpdateV2AccountData),
  /InvalidPythPriceAccountData/,
);
const passingOracleParityReport = evaluateTierAOracleParityReport({
  report: tierAOracleParityReport,
  anchorPolicy: tierAStructuredAnchorPolicy,
  expectedFeedId: TEST_FEED_ID,
  expectedAnchorPolicyHash: tierAStructuredAnchorPolicyHash,
  clockSlot: TEST_SNAPSHOT_SLOT + 5n,
  maxReportAgeSlots: 8,
});
assert.equal(passingOracleParityReport.eligible, true);
assert.equal(passingOracleParityReport.anchorPolicy?.eligible, true);
assert.equal(passingOracleParityReport.divergenceBps, 10);
assert.equal(
  passingOracleParityReport.reportHash.equals(tierAOracleParityReportHash),
  true,
);
const looseSelfDeclaredParityReport = evaluateTierAOracleParityReport({
  report: {
    ...tierAOracleParityReport,
    anchorConfidenceBps: tierAStructuredAnchorPolicy.maxConfidenceBps + 1,
    maxAnchorConfidenceBps: 10_000,
    maxAnchorDivergenceBps: 10_000,
  },
  anchorPolicy: tierAStructuredAnchorPolicy,
  expectedFeedId: TEST_FEED_ID,
  expectedAnchorPolicyHash: tierAStructuredAnchorPolicyHash,
  clockSlot: TEST_SNAPSHOT_SLOT + 5n,
  maxReportAgeSlots: 8,
});
assert.equal(looseSelfDeclaredParityReport.eligible, false);
assert.deepEqual(
  looseSelfDeclaredParityReport.failures.map((failure) => failure.code),
  ["AnchorConfidenceTooWide"],
);
const mismatchedPolicyFeedParityReport = evaluateTierAOracleParityReport({
  report: tierAOracleParityReport,
  anchorPolicy: {
    ...tierAStructuredAnchorPolicy,
    feedId: Buffer.alloc(32, 62),
  },
  expectedAnchorPolicyHash: tierAStructuredAnchorPolicyHash,
  clockSlot: TEST_SNAPSHOT_SLOT + 5n,
  maxReportAgeSlots: 8,
});
assert.equal(mismatchedPolicyFeedParityReport.eligible, false);
assert.deepEqual(
  mismatchedPolicyFeedParityReport.failures.map((failure) => failure.code),
  ["AnchorPolicyFailed", "AnchorPolicyMismatch"],
);
const fixtureEd25519PrivateKey = createPrivateKey({
  key: Buffer.concat([
    Buffer.from("302e020100300506032b657004220420", "hex"),
    Buffer.from(
      "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f",
      "hex",
    ),
  ]),
  format: "der",
  type: "pkcs8",
});
const fixtureSignerPublicKeyDer = createPublicKey(
  fixtureEd25519PrivateKey,
).export({ format: "der", type: "spki" });
const oracleParityProofMessage = buildTierAOracleParityProofMessage({
  reportHash: tierAOracleParityReportHash,
  feedId: TEST_FEED_ID,
  reportSlot: tierAOracleParityReport.reportSlot,
});
const tierAOracleParityProof = {
  reportHash: tierAOracleParityReportHash,
  feedId: TEST_FEED_ID,
  reportSlot: tierAOracleParityReport.reportSlot,
  signerPublicKeyDer: fixtureSignerPublicKeyDer,
  signature: signMessage(
    null,
    oracleParityProofMessage,
    fixtureEd25519PrivateKey,
  ),
  signatureAlgorithm: "ed25519" as const,
  messageDomain: TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN,
};
const tierAOracleParityProofHash = computeTierAOracleParityProofHash(
  tierAOracleParityProof,
);
const passingOracleParityProof = verifyTierAOracleParityProof({
  proof: tierAOracleParityProof,
  expectedReportHash: tierAOracleParityReportHash,
  expectedFeedId: TEST_FEED_ID,
  expectedSignerPublicKeyDer: fixtureSignerPublicKeyDer,
  clockSlot: TEST_SNAPSHOT_SLOT + 5n,
  maxProofAgeSlots: 8,
});
assert.equal(
  TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN,
  "MIMIR_ORACLE_PARITY_PROOF_MESSAGE_V1",
);
assert.equal(
  TIER_A_ORACLE_PARITY_PROOF_HASH_DOMAIN,
  "MIMIR_ORACLE_PARITY_PROOF_V1",
);
assert.equal(passingOracleParityProof.verified, true);
assert.equal(passingOracleParityProof.failures.length, 0);
assert.equal(
  passingOracleParityProof.proofHash.equals(tierAOracleParityProofHash),
  true,
);
const missingTrustedSignerOracleParityProof = verifyTierAOracleParityProof({
  proof: tierAOracleParityProof,
  expectedReportHash: tierAOracleParityReportHash,
  expectedFeedId: TEST_FEED_ID,
  clockSlot: TEST_SNAPSHOT_SLOT + 5n,
  maxProofAgeSlots: 8,
});
assert.equal(missingTrustedSignerOracleParityProof.verified, false);
assert.deepEqual(
  missingTrustedSignerOracleParityProof.failures.map((failure) => failure.code),
  ["SignerMismatch"],
);
const parsedOracleParityReport = JSON.parse(
  stringifyOracleParityReport({
    schema: "mimir-oracle-parity-report-v1",
    reportHash: tierAOracleParityReportHash,
    report: tierAOracleParityReport,
    evaluation: passingOracleParityReport,
    proofHash: tierAOracleParityProofHash,
    proof: tierAOracleParityProof,
    proofEvaluation: passingOracleParityProof,
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
    },
  }),
) as {
  reportHash: string;
  proofHash: string;
  proof: {
    reportHash: string;
    feedId: string;
    reportSlot: string;
    signerPublicKeyDer: string;
    signature: string;
    signatureAlgorithm: "ed25519";
    messageDomain: typeof TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN;
  };
  report: {
    anchorPolicyHash: string;
    feedId: string;
    referenceFeedHash: string;
    reportSlot: string;
    mimirPriceX64: string;
    referencePriceX64: string;
  } & Omit<
    typeof tierAOracleParityReport,
    | "anchorPolicyHash"
    | "feedId"
    | "referenceFeedHash"
    | "reportSlot"
    | "mimirPriceX64"
    | "referencePriceX64"
  >;
  evaluation: {
    eligible: boolean;
    reportHash: string;
  };
  proofEvaluation: {
    verified: boolean;
    proofHash: string;
    signerPublicKeyDerHash: string;
  };
};
const parsedOracleParityPayload = {
  ...parsedOracleParityReport.report,
  feedId: Buffer.from(parsedOracleParityReport.report.feedId, "hex"),
  reportSlot: BigInt(parsedOracleParityReport.report.reportSlot),
  mimirPriceX64: BigInt(parsedOracleParityReport.report.mimirPriceX64),
  referencePriceX64: BigInt(
    parsedOracleParityReport.report.referencePriceX64,
  ),
  anchorPolicyHash: Buffer.from(
    parsedOracleParityReport.report.anchorPolicyHash,
    "hex",
  ),
  referenceFeedHash: Buffer.from(
    parsedOracleParityReport.report.referenceFeedHash,
    "hex",
  ),
};
assert.equal(
  parsedOracleParityReport.reportHash,
  computeTierAOracleParityReportHash(parsedOracleParityPayload).toString("hex"),
);
assert.equal(
  parsedOracleParityReport.evaluation.reportHash,
  parsedOracleParityReport.reportHash,
);
assert.equal(parsedOracleParityReport.evaluation.eligible, true);
assert.equal(
  parsedOracleParityReport.proofHash,
  computeTierAOracleParityProofHash({
    ...parsedOracleParityReport.proof,
    reportHash: Buffer.from(parsedOracleParityReport.proof.reportHash, "hex"),
    feedId: Buffer.from(parsedOracleParityReport.proof.feedId, "hex"),
    reportSlot: BigInt(parsedOracleParityReport.proof.reportSlot),
    signerPublicKeyDer: Buffer.from(
      parsedOracleParityReport.proof.signerPublicKeyDer,
      "hex",
    ),
    signature: Buffer.from(parsedOracleParityReport.proof.signature, "hex"),
  }).toString("hex"),
);
assert.equal(
  parsedOracleParityReport.proofEvaluation.proofHash,
  parsedOracleParityReport.proofHash,
);
assert.equal(parsedOracleParityReport.proofEvaluation.verified, true);
const mismatchedExpectedOracleParityProof = verifyTierAOracleParityProof({
  proof: tierAOracleParityProof,
  expectedReportHash: Buffer.alloc(32, 7),
  expectedFeedId: TEST_FEED_ID,
  expectedSignerPublicKeyDer: fixtureSignerPublicKeyDer,
  clockSlot: TEST_SNAPSHOT_SLOT + 5n,
  maxProofAgeSlots: 8,
});
assert.deepEqual(
  mismatchedExpectedOracleParityProof.failures.map((failure) => failure.code),
  ["ReportHashMismatch"],
);
const alternateEd25519PrivateKey = createPrivateKey({
  key: Buffer.concat([
    Buffer.from("302e020100300506032b657004220420", "hex"),
    Buffer.alloc(32, 9),
  ]),
  format: "der",
  type: "pkcs8",
});
const mismatchedSignerOracleParityProof = verifyTierAOracleParityProof({
  proof: tierAOracleParityProof,
  expectedReportHash: tierAOracleParityReportHash,
  expectedFeedId: TEST_FEED_ID,
  expectedSignerPublicKeyDer: createPublicKey(alternateEd25519PrivateKey).export(
    {
      format: "der",
      type: "spki",
    },
  ),
});
assert.deepEqual(
  mismatchedSignerOracleParityProof.failures.map((failure) => failure.code),
  ["SignerMismatch"],
);
const staleOracleParityProof = verifyTierAOracleParityProof({
  proof: tierAOracleParityProof,
  expectedReportHash: tierAOracleParityReportHash,
  expectedFeedId: TEST_FEED_ID,
  expectedSignerPublicKeyDer: fixtureSignerPublicKeyDer,
  clockSlot: TEST_SNAPSHOT_SLOT + 50n,
  maxProofAgeSlots: 8,
});
assert.deepEqual(
  staleOracleParityProof.failures.map((failure) => failure.code),
  ["ProofStale"],
);
const tamperedSignature = Buffer.from(tierAOracleParityProof.signature);
tamperedSignature[0] ^= 0xff;
const tamperedOracleParityProof = verifyTierAOracleParityProof({
  proof: {
    ...tierAOracleParityProof,
    signature: tamperedSignature,
  },
  expectedReportHash: tierAOracleParityReportHash,
  expectedFeedId: TEST_FEED_ID,
  expectedSignerPublicKeyDer: fixtureSignerPublicKeyDer,
});
assert.deepEqual(
  tamperedOracleParityProof.failures.map((failure) => failure.code),
  ["SignatureInvalid"],
);
const mismatchedAnchorPolicyOracleParityReport = evaluateTierAOracleParityReport({
  report: tierAOracleParityReport,
  anchorPolicy: {
    ...tierAStructuredAnchorPolicy,
    providerFeedHash: Buffer.alloc(32, 49),
  },
  expectedFeedId: TEST_FEED_ID,
  expectedAnchorPolicyHash: tierAStructuredAnchorPolicyHash,
  clockSlot: TEST_SNAPSHOT_SLOT + 5n,
  maxReportAgeSlots: 8,
});
assert.equal(mismatchedAnchorPolicyOracleParityReport.eligible, false);
assert.deepEqual(
  mismatchedAnchorPolicyOracleParityReport.failures.map(
    (failure) => failure.code,
  ),
  ["AnchorPolicyMismatch"],
);
const structuredParityBucketTierAEvidence = evaluateFeedBucketTierAEvidence({
  summary: bucketDerivedSummary,
  sourceWeightsBps: [2_500, 2_500, 2_500, 2_500],
  venueGroupCount: 4,
  correlationGroupWeightsBps: [2_500, 2_500, 2_500, 2_500],
  acceptedNotional: 10_000n,
  manipulationSafetyFactor: 10,
  maxTwapDivergenceBps: 500,
  minLiquidityAgeSlots: 64,
  liquidityAgeSlotsMin: 128,
  expectedParityReportHash: tierAOracleParityReportHash,
  parityReport: {
    report: tierAOracleParityReport,
    clockSlot: TEST_SNAPSHOT_SLOT + 5n,
    maxReportAgeSlots: 8,
  },
  routeableDepth: tierARouteableDepthEvidence,
  anchor: {
    anchorProvider: AnchorProvider.Pyth,
    anchorStatus: AnchorStatus.Ok,
    anchorPolicyHash: tierAStructuredAnchorPolicyHash,
    expectedAnchorPolicyHash: tierAStructuredAnchorPolicyHash,
    anchorConfidenceBps: 8,
    maxAnchorConfidenceBps: 10,
    anchorDivergenceBps: 12,
    maxAnchorDivergenceBps: 25,
  },
});
assert.equal(structuredParityBucketTierAEvidence.eligible, true);
assert.equal(structuredParityBucketTierAEvidence.parityReport?.eligible, true);
const tierAOnchainOracleBoundary = {
  verified: true,
  reportHash: Buffer.alloc(32, 53).toString("hex"),
  deniedMarkers: ["pyth", "switchboard", "lazer"],
  scannedFileCount: 13,
  onchainExternalOracleDependency: false,
  providerAdaptersLinkedOnchain: false,
  admissionModel: TIER_A_ONCHAIN_ADMISSION_MODEL,
} as const;
const tierAEvidenceBundleReport = buildTierAEvidenceBundleReport({
  summary: bucketDerivedSummary,
  sourceWeightsBps: [2_500, 2_500, 2_500, 2_500],
  venueGroupCount: 4,
  correlationGroupWeightsBps: [2_500, 2_500, 2_500, 2_500],
  acceptedNotional: 10_000n,
  manipulationSafetyFactor: 10,
  minCoverageRatioBps: 10_000,
  minSourceCount: 4,
  minVenueGroupCount: 3,
  minCorrelationGroupCount: 3,
  maxConfidenceBps: 25,
  maxDispersionBps: 25,
  minDepthTo50BpsWindow: 100_000n,
  minManipulationCostFloorWindow: 100_000n,
  maxTwapDivergenceBps: 500,
  minLiquidityAgeSlots: 64,
  liquidityAgeSlotsMin: 128,
  routeableDepth: tierARouteableDepthEvidence,
  routeableDepthRangeEvidenceHash: tierARouteableDepthRangeEvidenceHash,
  routeableDepthAdapterFixtureSetHash:
    tierARouteableDepthAdapterFixtureSetHash,
  requireRouteableDepthRangeEvidenceHash: true,
  requireRouteableDepthAdapterFixtureSetHash: true,
  manipulationCostVectorHash: tierAManipulationCostVectorHash,
  requireManipulationCostVectorHash: true,
  anchorPolicy: pythProviderAccountPolicy,
  providerAccountEvidence: pythProviderAccountEvidence,
  requireProviderAccountEvidence: true,
  oracleParityReport: {
    ...tierAOracleParityReport,
    anchorPolicyHash: computeTierAAnchorPolicyHash(pythProviderAccountPolicy),
  },
  clockSlot: TEST_SNAPSHOT_SLOT + 5n,
  maxReportAgeSlots: 8,
  onchainOracleBoundary: tierAOnchainOracleBoundary,
  requireOnchainOracleBoundary: true,
});
assert.equal(
  tierAEvidenceBundleReport.bundleHashDomain,
  TIER_A_EVIDENCE_BUNDLE_HASH_DOMAIN,
);
assert.equal(tierAEvidenceBundleReport.safety.usesRpc, false);
assert.equal(tierAEvidenceBundleReport.payload.eligible, true);
assert.equal(
  tierAEvidenceBundleReport.payload.evaluations.providerAccount?.eligible,
  true,
);
const liveStyleProviderAccountEvidence = {
  ...pythProviderAccountEvidence,
  publishSlot: 500_000n,
};
const liveClockProviderBundleReport = buildTierAEvidenceBundleReport({
  summary: bucketDerivedSummary,
  sourceWeightsBps: [2_500, 2_500, 2_500, 2_500],
  venueGroupCount: 4,
  correlationGroupWeightsBps: [2_500, 2_500, 2_500, 2_500],
  acceptedNotional: 10_000n,
  manipulationSafetyFactor: 10,
  minCoverageRatioBps: 10_000,
  minSourceCount: 4,
  minVenueGroupCount: 3,
  minCorrelationGroupCount: 3,
  maxConfidenceBps: 25,
  maxDispersionBps: 25,
  minDepthTo50BpsWindow: 100_000n,
  minManipulationCostFloorWindow: 100_000n,
  maxTwapDivergenceBps: 500,
  minLiquidityAgeSlots: 64,
  liquidityAgeSlotsMin: 128,
  routeableDepth: tierARouteableDepthEvidence,
  routeableDepthRangeEvidenceHash: tierARouteableDepthRangeEvidenceHash,
  routeableDepthAdapterFixtureSetHash:
    tierARouteableDepthAdapterFixtureSetHash,
  requireRouteableDepthRangeEvidenceHash: true,
  requireRouteableDepthAdapterFixtureSetHash: true,
  manipulationCostVectorHash: tierAManipulationCostVectorHash,
  requireManipulationCostVectorHash: true,
  anchorPolicy: pythProviderAccountPolicy,
  providerAccountEvidence: liveStyleProviderAccountEvidence,
  requireProviderAccountEvidence: true,
  oracleParityReport: {
    ...tierAOracleParityReport,
    anchorPolicyHash: computeTierAAnchorPolicyHash(pythProviderAccountPolicy),
  },
  clockSlot: TEST_SNAPSHOT_SLOT + 5n,
  providerAccountClockSlot: 500_004n,
  maxReportAgeSlots: 8,
  onchainOracleBoundary: tierAOnchainOracleBoundary,
  requireOnchainOracleBoundary: true,
});
assert.equal(
  liveClockProviderBundleReport.payload.evaluations.providerAccount?.eligible,
  true,
);
assert.equal(
  liveClockProviderBundleReport.payload.providerAccountClockSlot,
  500_004n,
);
const staleLiveProviderBundleReport = buildTierAEvidenceBundleReport({
  summary: bucketDerivedSummary,
  sourceWeightsBps: [2_500, 2_500, 2_500, 2_500],
  venueGroupCount: 4,
  correlationGroupWeightsBps: [2_500, 2_500, 2_500, 2_500],
  acceptedNotional: 10_000n,
  manipulationSafetyFactor: 10,
  minCoverageRatioBps: 10_000,
  minSourceCount: 4,
  minVenueGroupCount: 3,
  minCorrelationGroupCount: 3,
  maxConfidenceBps: 25,
  maxDispersionBps: 25,
  minDepthTo50BpsWindow: 100_000n,
  minManipulationCostFloorWindow: 100_000n,
  maxTwapDivergenceBps: 500,
  minLiquidityAgeSlots: 64,
  liquidityAgeSlotsMin: 128,
  routeableDepth: tierARouteableDepthEvidence,
  routeableDepthRangeEvidenceHash: tierARouteableDepthRangeEvidenceHash,
  routeableDepthAdapterFixtureSetHash:
    tierARouteableDepthAdapterFixtureSetHash,
  requireRouteableDepthRangeEvidenceHash: true,
  requireRouteableDepthAdapterFixtureSetHash: true,
  manipulationCostVectorHash: tierAManipulationCostVectorHash,
  requireManipulationCostVectorHash: true,
  anchorPolicy: pythProviderAccountPolicy,
  providerAccountEvidence: liveStyleProviderAccountEvidence,
  requireProviderAccountEvidence: true,
  oracleParityReport: {
    ...tierAOracleParityReport,
    anchorPolicyHash: computeTierAAnchorPolicyHash(pythProviderAccountPolicy),
  },
  clockSlot: TEST_SNAPSHOT_SLOT + 5n,
  maxReportAgeSlots: 8,
  onchainOracleBoundary: tierAOnchainOracleBoundary,
  requireOnchainOracleBoundary: true,
});
assert.equal(
  staleLiveProviderBundleReport.payload.evaluations.providerAccount?.eligible,
  false,
);
assert.equal(
  staleLiveProviderBundleReport.payload.failures.includes(
    "ProviderAccountEvidenceFailed",
  ),
  true,
);
assert.deepEqual(tierAEvidenceBundleReport.payload.requirements, {
  routeableDepthRangeEvidenceHash: true,
  routeableDepthAdapterFixtureSetHash: true,
  manipulationCostVectorHash: true,
  providerAccountEvidence: true,
  onchainOracleBoundary: true,
});
assert.equal(
  tierAEvidenceBundleReport.payload.hashes.routeableDepthRangeEvidenceHash,
  tierARouteableDepthRangeEvidenceHash,
);
assert.equal(
  tierAEvidenceBundleReport.payload.hashes
    .routeableDepthAdapterFixtureSetHash,
  tierARouteableDepthAdapterFixtureSetHash,
);
assert.equal(
  tierAEvidenceBundleReport.payload.hashes.manipulationCostVectorHash,
  tierAManipulationCostVectorHash,
);
assert.equal(
  tierAEvidenceBundleReport.payload.hashes.onchainOracleBoundaryReportHash,
  tierAOnchainOracleBoundary.reportHash,
);
assert.deepEqual(
  tierAEvidenceBundleReport.payload.onchainOracleBoundary,
  tierAOnchainOracleBoundary,
);
assert.equal(tierAEvidenceBundleReport.payload.evaluations.tierA.eligible, true);
assert.equal(
  tierAEvidenceBundleReport.bundleHash,
  computeTierAEvidenceBundleHash(tierAEvidenceBundleReport.payload),
);
assert.equal(tierAEvidenceBundleReport.bundleHash.length, 64);
const missingProviderBundleReport = buildTierAEvidenceBundleReport({
  summary: bucketDerivedSummary,
  sourceWeightsBps: [2_500, 2_500, 2_500, 2_500],
  venueGroupCount: 4,
  correlationGroupWeightsBps: [2_500, 2_500, 2_500, 2_500],
  acceptedNotional: 10_000n,
  maxTwapDivergenceBps: 500,
  minLiquidityAgeSlots: 64,
  liquidityAgeSlotsMin: 128,
  routeableDepth: tierARouteableDepthEvidence,
  anchorPolicy: tierAStructuredAnchorPolicy,
  requireProviderAccountEvidence: true,
  oracleParityReport: tierAOracleParityReport,
  clockSlot: TEST_SNAPSHOT_SLOT + 5n,
  maxReportAgeSlots: 8,
});
assert.equal(missingProviderBundleReport.payload.eligible, false);
assert.deepEqual(missingProviderBundleReport.payload.failures, [
  "ProviderAccountEvidenceMissing",
]);
const missingRouteableHashBundleReport = buildTierAEvidenceBundleReport({
  summary: bucketDerivedSummary,
  sourceWeightsBps: [2_500, 2_500, 2_500, 2_500],
  venueGroupCount: 4,
  correlationGroupWeightsBps: [2_500, 2_500, 2_500, 2_500],
  acceptedNotional: 10_000n,
  maxTwapDivergenceBps: 500,
  minLiquidityAgeSlots: 64,
  liquidityAgeSlotsMin: 128,
  routeableDepth: tierARouteableDepthEvidence,
  requireRouteableDepthRangeEvidenceHash: true,
  requireRouteableDepthAdapterFixtureSetHash: true,
  anchorPolicy: pythProviderAccountPolicy,
  providerAccountEvidence: pythProviderAccountEvidence,
  oracleParityReport: {
    ...tierAOracleParityReport,
    anchorPolicyHash: computeTierAAnchorPolicyHash(pythProviderAccountPolicy),
  },
  clockSlot: TEST_SNAPSHOT_SLOT + 5n,
  maxReportAgeSlots: 8,
});
assert.equal(missingRouteableHashBundleReport.payload.eligible, false);
assert.deepEqual(missingRouteableHashBundleReport.payload.failures, [
  "RouteableDepthRangeEvidenceHashMissing",
  "RouteableDepthAdapterFixtureSetHashMissing",
]);
const missingManipulationCostVectorBundleReport = buildTierAEvidenceBundleReport({
  summary: bucketDerivedSummary,
  sourceWeightsBps: [2_500, 2_500, 2_500, 2_500],
  venueGroupCount: 4,
  correlationGroupWeightsBps: [2_500, 2_500, 2_500, 2_500],
  acceptedNotional: 10_000n,
  maxTwapDivergenceBps: 500,
  minLiquidityAgeSlots: 64,
  liquidityAgeSlotsMin: 128,
  routeableDepth: tierARouteableDepthEvidence,
  anchorPolicy: pythProviderAccountPolicy,
  providerAccountEvidence: pythProviderAccountEvidence,
  requireManipulationCostVectorHash: true,
  oracleParityReport: {
    ...tierAOracleParityReport,
    anchorPolicyHash: computeTierAAnchorPolicyHash(pythProviderAccountPolicy),
  },
  clockSlot: TEST_SNAPSHOT_SLOT + 5n,
  maxReportAgeSlots: 8,
});
assert.equal(missingManipulationCostVectorBundleReport.payload.eligible, false);
assert.deepEqual(missingManipulationCostVectorBundleReport.payload.failures, [
  "ManipulationCostVectorHashMissing",
]);
const missingOnchainBoundaryBundleReport = buildTierAEvidenceBundleReport({
  summary: bucketDerivedSummary,
  sourceWeightsBps: [2_500, 2_500, 2_500, 2_500],
  venueGroupCount: 4,
  correlationGroupWeightsBps: [2_500, 2_500, 2_500, 2_500],
  acceptedNotional: 10_000n,
  maxTwapDivergenceBps: 500,
  minLiquidityAgeSlots: 64,
  liquidityAgeSlotsMin: 128,
  routeableDepth: tierARouteableDepthEvidence,
  anchorPolicy: pythProviderAccountPolicy,
  providerAccountEvidence: pythProviderAccountEvidence,
  oracleParityReport: {
    ...tierAOracleParityReport,
    anchorPolicyHash: computeTierAAnchorPolicyHash(pythProviderAccountPolicy),
  },
  clockSlot: TEST_SNAPSHOT_SLOT + 5n,
  maxReportAgeSlots: 8,
  requireOnchainOracleBoundary: true,
});
assert.equal(missingOnchainBoundaryBundleReport.payload.eligible, false);
assert.deepEqual(missingOnchainBoundaryBundleReport.payload.failures, [
  "OnchainOracleBoundaryMissing",
]);
const failedOnchainBoundaryBundleReport = buildTierAEvidenceBundleReport({
  summary: bucketDerivedSummary,
  sourceWeightsBps: [2_500, 2_500, 2_500, 2_500],
  venueGroupCount: 4,
  correlationGroupWeightsBps: [2_500, 2_500, 2_500, 2_500],
  acceptedNotional: 10_000n,
  maxTwapDivergenceBps: 500,
  minLiquidityAgeSlots: 64,
  liquidityAgeSlotsMin: 128,
  routeableDepth: tierARouteableDepthEvidence,
  anchorPolicy: pythProviderAccountPolicy,
  providerAccountEvidence: pythProviderAccountEvidence,
  oracleParityReport: {
    ...tierAOracleParityReport,
    anchorPolicyHash: computeTierAAnchorPolicyHash(pythProviderAccountPolicy),
  },
  clockSlot: TEST_SNAPSHOT_SLOT + 5n,
  maxReportAgeSlots: 8,
  onchainOracleBoundary: {
    ...tierAOnchainOracleBoundary,
    onchainExternalOracleDependency: true,
  },
  requireOnchainOracleBoundary: true,
});
assert.equal(failedOnchainBoundaryBundleReport.payload.eligible, false);
assert.deepEqual(failedOnchainBoundaryBundleReport.payload.failures, [
  "OnchainOracleBoundaryFailed",
]);
assert.throws(
  () =>
    buildTierAEvidenceBundleReport({
      summary: bucketDerivedSummary,
      sourceWeightsBps: [2_500, 2_500, 2_500, 2_500],
      venueGroupCount: 4,
      correlationGroupWeightsBps: [2_500, 2_500, 2_500, 2_500],
      acceptedNotional: 10_000n,
      maxTwapDivergenceBps: 500,
      minLiquidityAgeSlots: 64,
      liquidityAgeSlotsMin: 128,
      routeableDepth: tierARouteableDepthEvidence,
      manipulationCostVectorHash: "not-a-hash",
      anchorPolicy: tierAStructuredAnchorPolicy,
      oracleParityReport: tierAOracleParityReport,
      clockSlot: TEST_SNAPSHOT_SLOT + 5n,
      maxReportAgeSlots: 8,
    }),
  /InvalidTierAEvidenceBundleHash/,
);
const failingOracleParityReport = evaluateTierAOracleParityReport({
  report: {
    ...tierAOracleParityReport,
    referencePriceX64: bucketDerivedSummary.long.twapPriceX64 * 2n,
    anchorStatus: AnchorStatus.Diverged,
    referenceFeedHash: Buffer.alloc(32),
    anchorConfidenceBps: 20,
    sourceCount: 1,
    venueGroupCount: 1,
    correlationGroupCount: 1,
  },
  expectedFeedId: TEST_FEED_ID,
  expectedAnchorPolicyHash: tierAStructuredAnchorPolicyHash,
  clockSlot: TEST_SNAPSHOT_SLOT + 50n,
  maxReportAgeSlots: 8,
});
assert.equal(failingOracleParityReport.eligible, false);
assert.deepEqual(
  failingOracleParityReport.failures.map((failure) => failure.code),
  [
    "ReferenceFeedMissing",
    "ReportStale",
    "SourceCountTooLow",
    "VenueGroupCountTooLow",
    "CorrelationGroupCountTooLow",
    "AnchorNotOk",
    "AnchorConfidenceTooWide",
    "AnchorDivergenceTooWide",
  ],
);
const failingParityBucketTierAEvidence = evaluateFeedBucketTierAEvidence({
  summary: bucketDerivedSummary,
  sourceWeightsBps: [2_500, 2_500, 2_500, 2_500],
  venueGroupCount: 4,
  correlationGroupWeightsBps: [2_500, 2_500, 2_500, 2_500],
  acceptedNotional: 10_000n,
  manipulationSafetyFactor: 10,
  maxTwapDivergenceBps: 500,
  minLiquidityAgeSlots: 64,
  liquidityAgeSlotsMin: 128,
  parityReport: {
    report: {
      ...tierAOracleParityReport,
      referenceFeedHash: Buffer.alloc(32),
    },
    clockSlot: TEST_SNAPSHOT_SLOT + 5n,
    maxReportAgeSlots: 8,
  },
  routeableDepth: tierARouteableDepthEvidence,
  anchor: {
    anchorProvider: AnchorProvider.Pyth,
    anchorStatus: AnchorStatus.Ok,
    anchorPolicyHash: tierAAnchorPolicyHash,
    expectedAnchorPolicyHash: tierAAnchorPolicyHash,
  },
});
assert.deepEqual(
  failingParityBucketTierAEvidence.failures.map((failure) => failure.code),
  ["ParityReportFailed"],
);
const failingBucketTierAEvidence = evaluateFeedBucketTierAEvidence({
  summary: bucketDerivedSummary,
  sourceWeightsBps: [4_000, 2_000, 2_000, 2_000],
  venueGroupCount: 2,
  correlationGroupWeightsBps: [5_000, 3_000, 2_000],
  acceptedNotional: 50_000n,
  minLiquidityAgeSlots: 64,
  liquidityAgeSlotsMin: 10,
  parityReportHash: tierAParityReportHash,
  expectedParityReportHash: Buffer.alloc(32, 43),
  routeableDepth: tierAHighNotionalRouteableDepthEvidence,
  anchor: {
    anchorProvider: AnchorProvider.Pyth,
    anchorStatus: AnchorStatus.Diverged,
    anchorPolicyHash: tierAAnchorPolicyHash,
    expectedAnchorPolicyHash: Buffer.alloc(32, 44),
    anchorConfidenceBps: 12,
    maxAnchorConfidenceBps: 10,
    anchorDivergenceBps: 40,
    maxAnchorDivergenceBps: 25,
  },
});
assert.equal(failingBucketTierAEvidence.eligible, false);
assert.deepEqual(
  failingBucketTierAEvidence.failures.map((failure) => failure.code),
  [
    "VenueGroupCountTooLow",
    "SourceWeightTooHigh",
    "CorrelationGroupWeightTooHigh",
    "TwapDivergenceTooWide",
    "ManipulationCostTooLow",
    "LiquidityAgeTooYoung",
    "ParityReportMismatch",
    "AnchorNotOk",
    "AnchorPolicyMismatch",
    "AnchorConfidenceTooWide",
    "AnchorDivergenceTooWide",
  ],
);
const nativeOnlyTierAEvidence = evaluateFeedBucketTierAEvidence({
  summary: bucketDerivedSummary,
  sourceWeightsBps: [2_500, 2_500, 2_500, 2_500],
  venueGroupCount: 4,
  correlationGroupWeightsBps: [2_500, 2_500, 2_500, 2_500],
  acceptedNotional: 10_000n,
  maxTwapDivergenceBps: 500,
  minLiquidityAgeSlots: 64,
  liquidityAgeSlotsMin: 128,
  parityReportHash: tierAParityReportHash,
  expectedParityReportHash: tierAParityReportHash,
  routeableDepth: tierARouteableDepthEvidence,
  anchor: {
    anchorProvider: AnchorProvider.NativeOnlyException,
    anchorStatus: AnchorStatus.Ok,
    anchorPolicyHash: tierAAnchorPolicyHash,
    expectedAnchorPolicyHash: tierAAnchorPolicyHash,
    nativeExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
    expectedNativeExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
    allowNativeOnlyException: true,
  },
});
assert.equal(nativeOnlyTierAEvidence.eligible, true);
const missingNativeOnlyException = evaluateFeedBucketTierAEvidence({
  summary: bucketDerivedSummary,
  sourceWeightsBps: [2_500, 2_500, 2_500, 2_500],
  venueGroupCount: 4,
  correlationGroupWeightsBps: [2_500, 2_500, 2_500, 2_500],
  acceptedNotional: 10_000n,
  maxTwapDivergenceBps: 500,
  minLiquidityAgeSlots: 64,
  liquidityAgeSlotsMin: 128,
  parityReportHash: tierAParityReportHash,
  expectedParityReportHash: tierAParityReportHash,
  routeableDepth: tierARouteableDepthEvidence,
  anchor: {
    anchorProvider: AnchorProvider.NativeOnlyException,
    anchorStatus: AnchorStatus.Ok,
    anchorPolicyHash: tierAAnchorPolicyHash,
    expectedAnchorPolicyHash: tierAAnchorPolicyHash,
    nativeExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
    expectedNativeExceptionHash: Buffer.alloc(32, 45),
  },
});
assert.deepEqual(
  missingNativeOnlyException.failures.map((failure) => failure.code),
  ["NativeExceptionNotAllowed", "NativeExceptionMismatch"],
);
const missingRouteableDepthTierAEvidence = evaluateFeedBucketTierAEvidence({
  summary: bucketDerivedSummary,
  sourceWeightsBps: [2_500, 2_500, 2_500, 2_500],
  venueGroupCount: 4,
  correlationGroupWeightsBps: [2_500, 2_500, 2_500, 2_500],
  acceptedNotional: 10_000n,
  maxTwapDivergenceBps: 500,
  minLiquidityAgeSlots: 64,
  liquidityAgeSlotsMin: 128,
  parityReportHash: tierAParityReportHash,
  expectedParityReportHash: tierAParityReportHash,
  anchor: {
    anchorProvider: AnchorProvider.Pyth,
    anchorStatus: AnchorStatus.Ok,
    anchorPolicyHash: tierAAnchorPolicyHash,
    expectedAnchorPolicyHash: tierAAnchorPolicyHash,
  },
});
assert.deepEqual(
  missingRouteableDepthTierAEvidence.failures.map((failure) => failure.code),
  ["RouteableDepthMissing"],
);
const failingRouteableDepthTierAEvidence = evaluateFeedBucketTierAEvidence({
  summary: bucketDerivedSummary,
  sourceWeightsBps: [2_500, 2_500, 2_500, 2_500],
  venueGroupCount: 4,
  correlationGroupWeightsBps: [2_500, 2_500, 2_500, 2_500],
  acceptedNotional: 10_000n,
  maxTwapDivergenceBps: 500,
  minLiquidityAgeSlots: 64,
  liquidityAgeSlotsMin: 128,
  parityReportHash: tierAParityReportHash,
  expectedParityReportHash: tierAParityReportHash,
  routeableDepth: {
    targetBps: 50,
    sides: [
      {
        side: "up",
        targetBps: 50,
        covered: true,
        rangeCount: 3,
        capitalRequiredFloor: 120_000n,
        economicLossFloor: 110_000n,
        liquidityAgeSlotsMin: 128,
      },
      {
        side: "down",
        targetBps: 50,
        covered: false,
        rangeCount: 0,
        missingRangeCount: 2,
        capitalRequiredFloor: 9_000n,
        economicLossFloor: 90_000n,
        liquidityAgeSlotsMin: 12,
      },
    ],
  },
  anchor: {
    anchorProvider: AnchorProvider.Pyth,
    anchorStatus: AnchorStatus.Ok,
    anchorPolicyHash: tierAAnchorPolicyHash,
    expectedAnchorPolicyHash: tierAAnchorPolicyHash,
  },
});
assert.equal(failingRouteableDepthTierAEvidence.eligible, false);
assert.deepEqual(
  failingRouteableDepthTierAEvidence.failures.map((failure) => failure.code),
  ["RouteableDepthFailed"],
);
assert.deepEqual(
  failingRouteableDepthTierAEvidence.routeableDepth?.failures.map(
    (failure) => failure.code,
  ),
  [
    "CoverageIncomplete",
    "RangeCountTooLow",
    "MissingRange",
    "CapitalFloorTooLow",
    "EconomicLossTooLow",
    "LiquidityAgeTooYoung",
  ],
);
const passingRouteableDepthEvidence = evaluateRouteableDepthEvidence({
  targetBps: 50,
  acceptedNotional: 10_000n,
  minLiquidityAgeSlots: 64,
  sides: [
    {
      side: "up",
      targetBps: 50,
      covered: true,
      rangeCount: 3,
      missingRangeCount: 0,
      capitalRequiredFloor: 120_000n,
      economicLossFloor: 110_000n,
      liquidityAgeSlotsMin: 128,
    },
    {
      side: "down",
      targetBps: 50,
      covered: true,
      rangeCount: 4,
      capitalRequiredFloor: 130_000n,
      economicLossFloor: 115_000n,
      liquidityAgeSlotsMin: 96,
    },
  ],
});
assert.equal(passingRouteableDepthEvidence.eligible, true);
assert.equal(passingRouteableDepthEvidence.requiredCapitalFloor, 10_000n);
assert.equal(passingRouteableDepthEvidence.requiredEconomicLossFloor, 100_000n);
assert.equal(passingRouteableDepthEvidence.capitalRequiredFloor, 120_000n);
assert.equal(passingRouteableDepthEvidence.economicLossFloor, 110_000n);
assert.equal(passingRouteableDepthEvidence.minLiquidityAgeSlotsObserved, 96n);
const builtRouteableDepthEvidence = buildRouteableDepthEvidenceFromRanges({
  targetBps: 50,
  sides: [
    {
      side: "up",
      ranges: [
        {
          lowerBps: 0,
          upperBps: 15,
          capitalRequired: 30_000n,
          economicLoss: 30_000n,
          liquidityAgeSlots: 128n,
        },
        {
          lowerBps: 15,
          upperBps: 35,
          capitalRequired: 40_000n,
          economicLoss: 35_000n,
          liquidityAgeSlots: 110n,
        },
        {
          lowerBps: 35,
          upperBps: 50,
          capitalRequired: 50_000n,
          economicLoss: 45_000n,
          liquidityAgeSlots: 96n,
        },
      ],
    },
    {
      side: "down",
      ranges: [
        {
          lowerBps: 0,
          upperBps: 20,
          capitalRequired: 45_000n,
          economicLoss: 40_000n,
          liquidityAgeSlots: 144n,
        },
        {
          lowerBps: 20,
          upperBps: 50,
          capitalRequired: 85_000n,
          economicLoss: 75_000n,
          liquidityAgeSlots: 120n,
        },
      ],
    },
  ],
});
assert.equal(
  ROUTEABLE_DEPTH_RANGE_EVIDENCE_HASH_DOMAIN,
  "MIMIR_ROUTEABLE_DEPTH_RANGES_V1",
);
assert.equal(builtRouteableDepthEvidence.sides[0]?.capitalRequiredFloor, 120_000n);
assert.equal(builtRouteableDepthEvidence.sides[0]?.economicLossFloor, 110_000n);
assert.equal(builtRouteableDepthEvidence.sides[0]?.liquidityAgeSlotsMin, 96n);
assert.equal(builtRouteableDepthEvidence.rangeSummaries[1]?.coverageEndBps, 50);
const builtRouteableDepthHash = computeRouteableDepthRangeEvidenceHash(
  builtRouteableDepthEvidence,
);
assert.equal(builtRouteableDepthHash.length, 64);
assert.equal(
  builtRouteableDepthHash,
  computeRouteableDepthRangeEvidenceHash(builtRouteableDepthEvidence),
);
const parsedRouteableDepthRangeReport = JSON.parse(
  stringifyRouteableDepthRangeEvidenceReport({
    schema: "mimir-routeable-depth-range-evidence-report-v1",
    hashDomain: ROUTEABLE_DEPTH_RANGE_EVIDENCE_HASH_DOMAIN,
    evidenceHash: builtRouteableDepthHash,
    rangeEvidence: builtRouteableDepthEvidence,
    evaluation: {
      eligible: true,
    },
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
    },
  }),
) as {
  evidenceHash: string;
  rangeEvidence: typeof builtRouteableDepthEvidence;
};
assert.equal(
  parsedRouteableDepthRangeReport.evidenceHash,
  computeRouteableDepthRangeEvidenceHash(
    parsedRouteableDepthRangeReport.rangeEvidence,
  ),
);
const passingBuiltRouteableDepthEvidence = evaluateRouteableDepthEvidence({
  ...builtRouteableDepthEvidence,
  acceptedNotional: 10_000n,
  minLiquidityAgeSlots: 64,
});
assert.equal(passingBuiltRouteableDepthEvidence.eligible, true);
assert.equal(
  ROUTEABLE_DEPTH_TRAVERSAL_HASH_DOMAIN,
  "MIMIR_ROUTEABLE_DEPTH_TRAVERSAL_V1",
);
assert.equal(
  ROUTEABLE_DEPTH_TRAVERSAL_SET_HASH_DOMAIN,
  "MIMIR_ROUTEABLE_DEPTH_TRAVERSAL_SET_V1",
);
const decodedTraversal = buildRouteableDepthEvidenceFromDecodedLevels({
  targetBps: 50,
  currentSlot: 1_000n,
  sides: [
    {
      side: "up",
      levels: [
        {
          lowerBps: 0,
          upperBps: 25,
          capitalRequired: 60_000n,
          economicLoss: 55_000n,
          observedSlot: 900n,
        },
        {
          lowerBps: 25,
          upperBps: 50,
          capitalRequired: 70_000n,
          economicLoss: 65_000n,
          observedSlot: 880n,
        },
      ],
    },
    {
      side: "down",
      levels: [
        {
          lowerBps: 0,
          upperBps: 50,
          capitalRequired: 135_000n,
          economicLoss: 120_000n,
          observedSlot: 904n,
        },
      ],
    },
  ],
});
assert.equal(decodedTraversal.currentSlot, 1_000n);
assert.equal(decodedTraversal.rangeEvidence.sides[0]?.liquidityAgeSlotsMin, 100n);
assert.equal(decodedTraversal.traversalSummaries[0]?.inputLevelCount, 2);
assert.equal(decodedTraversal.traversalSummaries[0]?.coverageEndBps, 50);
const decodedTraversalEvaluation = evaluateRouteableDepthEvidence({
  ...decodedTraversal.rangeEvidence,
  acceptedNotional: 10_000n,
  minLiquidityAgeSlots: 64,
});
assert.equal(decodedTraversalEvaluation.eligible, true);
const decodedTraversalHash = computeRouteableDepthTraversalHash({
  fixtureId: "decoded-depth-fixture",
  traversal: decodedTraversal,
});
const decodedTraversalSetHash = computeRouteableDepthTraversalSetHash([
  {
    fixtureId: "decoded-depth-fixture",
    traversalHash: decodedTraversalHash,
  },
]);
assert.equal(decodedTraversalHash.length, 64);
assert.equal(decodedTraversalSetHash.length, 64);
assert.throws(
  () =>
    buildRouteableDepthEvidenceFromDecodedLevels({
      currentSlot: 10n,
      sides: [
        {
          side: "up",
          levels: [
            {
              lowerBps: 0,
              upperBps: 50,
              capitalRequired: 1n,
              economicLoss: 1n,
              observedSlot: 11n,
            },
          ],
        },
      ],
    }),
  /InvalidRouteableDepthTraversal/,
);
assert.throws(
  () =>
    computeRouteableDepthTraversalSetHash([
      {
        fixtureId: "decoded-depth-fixture",
        traversalHash: decodedTraversalHash,
      },
      {
        fixtureId: "decoded-depth-fixture",
        traversalHash: decodedTraversalHash,
      },
    ]),
  /InvalidRouteableDepthTraversal/,
);
assert.equal(
  ROUTEABLE_DEPTH_ACCOUNT_DATA_HASH_DOMAIN,
  "MIMIR_ROUTEABLE_DEPTH_ACCOUNT_DATA_V1",
);
assert.equal(
  ROUTEABLE_DEPTH_ACCOUNT_BUNDLE_HASH_DOMAIN,
  "MIMIR_ROUTEABLE_DEPTH_ACCOUNT_BUNDLE_V1",
);
assert.equal(
  ROUTEABLE_DEPTH_ACCOUNT_BUNDLE_SET_HASH_DOMAIN,
  "MIMIR_ROUTEABLE_DEPTH_ACCOUNT_BUNDLE_SET_V1",
);
const routeableDepthMarketAccount = Keypair.generate().publicKey;
const routeableDepthVaultAccount = Keypair.generate().publicKey;
const routeableDepthMarketOwner = Keypair.generate().publicKey;
const routeableDepthVaultOwner = SPL_TOKEN_PROGRAM_ID;
const routeableDepthMarketData = Buffer.alloc(512, 7);
const routeableDepthVaultData = Buffer.alloc(165, 8);
const routeableDepthAccountBundle = await fetchRouteableDepthAccountBundle({
  fixtureId: "decoded-depth-fixture",
  commitment: "confirmed",
  requests: [
    {
      role: "market",
      publicKey: routeableDepthMarketAccount,
      expectedOwnerProgramId: routeableDepthMarketOwner,
      minDataLength: 512,
      maxDataLength: 512,
    },
    {
      role: "base-vault",
      publicKey: routeableDepthVaultAccount,
      expectedOwnerProgramId: routeableDepthVaultOwner,
      minDataLength: 165,
      maxDataLength: 165,
    },
  ],
  connection: {
    async getMultipleAccountsInfo(publicKeys, commitment) {
      assert.equal(commitment, "confirmed");
      assert.equal(publicKeys[0]?.equals(routeableDepthMarketAccount), true);
      assert.equal(publicKeys[1]?.equals(routeableDepthVaultAccount), true);
      return [
        {
          data: routeableDepthMarketData,
          owner: routeableDepthMarketOwner,
          executable: false,
        },
        {
          data: routeableDepthVaultData,
          owner: routeableDepthVaultOwner,
          executable: false,
        },
      ];
    },
  },
});
assert.equal(routeableDepthAccountBundle.accountCount, 2);
assert.equal(routeableDepthAccountBundle.records[0]?.dataLength, 512);
assert.equal(
  routeableDepthAccountBundle.records[0]?.dataHash,
  computeRouteableDepthAccountDataHash(routeableDepthMarketData),
);
assert.equal(
  routeableDepthAccountBundle.bundleHash,
  computeRouteableDepthAccountBundleHash({
    fixtureId: routeableDepthAccountBundle.fixtureId,
    commitment: routeableDepthAccountBundle.commitment,
    accountCount: routeableDepthAccountBundle.accountCount,
    records: routeableDepthAccountBundle.records,
  }),
);
const routeableDepthAccountBundleSetHash =
  computeRouteableDepthAccountBundleSetHash([
    {
      fixtureId: routeableDepthAccountBundle.fixtureId,
      bundleHash: routeableDepthAccountBundle.bundleHash,
    },
  ]);
assert.equal(routeableDepthAccountBundleSetHash.length, 64);
await assert.rejects(
  () =>
    fetchRouteableDepthAccountBundle({
      fixtureId: "owner-mismatch",
      requests: [
        {
          role: "market",
          publicKey: routeableDepthMarketAccount,
          expectedOwnerProgramId: routeableDepthMarketOwner,
          minDataLength: 512,
        },
      ],
      connection: {
        async getMultipleAccountsInfo() {
          return [
            {
              data: routeableDepthMarketData,
              owner: Keypair.generate().publicKey,
              executable: false,
            },
          ];
        },
      },
    }),
  /RouteableDepthAccountOwnerMismatch/,
);
await assert.rejects(
  () =>
    fetchRouteableDepthAccountBundle({
      fixtureId: "executable-account",
      requests: [
        {
          role: "market",
          publicKey: routeableDepthMarketAccount,
          minDataLength: 512,
        },
      ],
      connection: {
        async getMultipleAccountsInfo() {
          return [
            {
              data: routeableDepthMarketData,
              owner: routeableDepthMarketOwner,
              executable: true,
            },
          ];
        },
      },
    }),
  /ExecutableRouteableDepthAccount/,
);
assert.equal(
  ROUTEABLE_DEPTH_ADAPTER_FIXTURE_HASH_DOMAIN,
  "MIMIR_ROUTEABLE_DEPTH_ADAPTER_FIXTURE_V1",
);
assert.equal(
  ROUTEABLE_DEPTH_ADAPTER_FIXTURE_SET_HASH_DOMAIN,
  "MIMIR_ROUTEABLE_DEPTH_ADAPTER_FIXTURE_SET_V1",
);
const routeableDepthAdapterFixture = {
  fixtureId: "meteora-dlmm-three-bin-array-v1",
  adapterName: "Meteora DLMM",
  adapterType: SourceAdapterType.MeteoraDlmm,
  sourceLayout: "meteora-dlmm-lower-active-upper-bin-arrays-v1",
  executableOnchainAdapter: true,
  productionPriorityEligible: true,
  productionPriorityBlockingReasons: [],
  accountGraphHash: Buffer.alloc(32, 54),
  rangeEvidence: builtRouteableDepthEvidence,
  evaluation: passingBuiltRouteableDepthEvidence,
  notes: ["offline fixture hash"],
};
const routeableDepthAdapterFixtureHash =
  computeRouteableDepthAdapterFixtureHash(routeableDepthAdapterFixture);
const routeableDepthAdapterFixtureSetHash =
  computeRouteableDepthAdapterFixtureSetHash([routeableDepthAdapterFixture]);
const parsedRouteableDepthAdapterFixtureReport = JSON.parse(
  stringifyRouteableDepthRangeEvidenceReport({
    fixtureSetHash: routeableDepthAdapterFixtureSetHash,
    fixtureHashes: [
      {
        fixtureId: routeableDepthAdapterFixture.fixtureId,
        fixtureHash: routeableDepthAdapterFixtureHash,
        eligible: routeableDepthAdapterFixture.evaluation.eligible,
      },
    ],
    fixtures: [routeableDepthAdapterFixture],
  }),
) as {
  fixtureSetHash: string;
  fixtureHashes: Array<{
    eligible: boolean;
    fixtureHash: string;
    fixtureId: string;
  }>;
  fixtures: typeof routeableDepthAdapterFixture[];
};
assert.equal(routeableDepthAdapterFixtureHash.length, 64);
assert.equal(routeableDepthAdapterFixtureSetHash.length, 64);
assert.equal(
  routeableDepthAdapterFixtureHash,
  computeRouteableDepthAdapterFixtureHash(routeableDepthAdapterFixture),
);
assert.equal(
  parsedRouteableDepthAdapterFixtureReport.fixtureHashes[0]?.fixtureHash,
  computeRouteableDepthAdapterFixtureHash(
    parsedRouteableDepthAdapterFixtureReport.fixtures[0],
  ),
);
assert.equal(
  parsedRouteableDepthAdapterFixtureReport.fixtureSetHash,
  computeRouteableDepthAdapterFixtureSetHash(
    parsedRouteableDepthAdapterFixtureReport.fixtures,
  ),
);
assert.throws(
  () =>
    computeRouteableDepthAdapterFixtureSetHash([
      routeableDepthAdapterFixture,
      routeableDepthAdapterFixture,
    ]),
  /InvalidRouteableDepthAdapterFixture/,
);
assert.throws(
  () =>
    computeRouteableDepthAdapterFixtureSetHash([
      routeableDepthAdapterFixture,
      {
        ...routeableDepthAdapterFixture,
        fixtureId: "same-account-graph-different-fixture",
      },
    ]),
  /InvalidRouteableDepthAdapterFixture/,
);
const gappedBuiltRouteableDepthEvidence = buildRouteableDepthEvidenceFromRanges({
  targetBps: 50,
  sides: [
    {
      side: "up",
      ranges: [
        {
          lowerBps: 0,
          upperBps: 20,
          capitalRequired: 30_000n,
          economicLoss: 40_000n,
          liquidityAgeSlots: 90n,
        },
        {
          lowerBps: 30,
          upperBps: 50,
          capitalRequired: 30_000n,
          economicLoss: 40_000n,
          liquidityAgeSlots: 90n,
        },
      ],
    },
    {
      side: "down",
      ranges: [
        {
          lowerBps: 0,
          upperBps: 50,
          covered: false,
          capitalRequired: 0n,
          economicLoss: 0n,
          liquidityAgeSlots: null,
        },
      ],
    },
  ],
});
assert.equal(gappedBuiltRouteableDepthEvidence.sides[0]?.covered, false);
assert.equal(gappedBuiltRouteableDepthEvidence.sides[0]?.missingRangeCount, 1);
assert.equal(gappedBuiltRouteableDepthEvidence.sides[1]?.missingRangeCount, 2);
const failingBuiltRouteableDepthEvidence = evaluateRouteableDepthEvidence({
  ...gappedBuiltRouteableDepthEvidence,
  acceptedNotional: 10_000n,
  minLiquidityAgeSlots: 64,
});
assert.equal(failingBuiltRouteableDepthEvidence.eligible, false);
assert.deepEqual(
  failingBuiltRouteableDepthEvidence.failures.map((failure) => failure.code),
  [
    "CoverageIncomplete",
    "MissingRange",
    "EconomicLossTooLow",
    "CoverageIncomplete",
    "RangeCountTooLow",
    "MissingRange",
    "CapitalFloorTooLow",
    "EconomicLossTooLow",
    "LiquidityAgeMissing",
  ],
);
const youngBuiltRouteableDepthEvidence = buildRouteableDepthEvidenceFromRanges({
  targetBps: 50,
  sides: [
    {
      side: "up",
      ranges: [
        {
          lowerBps: 0,
          upperBps: 50,
          capitalRequired: 120_000n,
          economicLoss: 110_000n,
          liquidityAgeSlots: 63n,
        },
      ],
    },
    {
      side: "down",
      ranges: [
        {
          lowerBps: 0,
          upperBps: 50,
          capitalRequired: 130_000n,
          economicLoss: 115_000n,
          liquidityAgeSlots: 96n,
        },
      ],
    },
  ],
});
const youngRouteableDepthEvaluation = evaluateRouteableDepthEvidence({
  ...youngBuiltRouteableDepthEvidence,
  acceptedNotional: 10_000n,
  minLiquidityAgeSlots: 64,
});
assert.deepEqual(
  youngRouteableDepthEvaluation.failures.map((failure) => failure.code),
  ["LiquidityAgeTooYoung"],
);
assert.throws(
  () =>
    buildRouteableDepthEvidenceFromRanges({
      targetBps: 50,
      sides: [
        {
          side: "up",
          ranges: [
            {
              lowerBps: 25,
              upperBps: 25,
              capitalRequired: 1n,
              economicLoss: 1n,
              liquidityAgeSlots: 1n,
            },
          ],
        },
      ],
    }),
  /InvalidRouteableDepthEvidence/,
);
const missingSideRouteableDepthEvidence = evaluateRouteableDepthEvidence({
  targetBps: 50,
  acceptedNotional: 10_000n,
  minLiquidityAgeSlots: 64,
  sides: [
    {
      side: "up",
      targetBps: 50,
      covered: true,
      rangeCount: 3,
      capitalRequiredFloor: 120_000n,
      economicLossFloor: 110_000n,
      liquidityAgeSlotsMin: 128,
    },
  ],
});
assert.equal(missingSideRouteableDepthEvidence.eligible, false);
assert.deepEqual(
  missingSideRouteableDepthEvidence.failures.map((failure) => failure.code),
  ["MissingSide"],
);
const failingRouteableDepthEvidence = evaluateRouteableDepthEvidence({
  targetBps: 50,
  acceptedNotional: 10_000n,
  minLiquidityAgeSlots: 64,
  sides: [
    {
      side: "up",
      targetBps: 50,
      covered: true,
      rangeCount: 3,
      capitalRequiredFloor: 120_000n,
      economicLossFloor: 110_000n,
      liquidityAgeSlotsMin: 128,
    },
    {
      side: "down",
      targetBps: 50,
      covered: false,
      rangeCount: 0,
      missingRangeCount: 2,
      capitalRequiredFloor: 9_000n,
      economicLossFloor: 90_000n,
      liquidityAgeSlotsMin: 12,
    },
  ],
});
assert.equal(failingRouteableDepthEvidence.eligible, false);
assert.deepEqual(
  failingRouteableDepthEvidence.failures.map((failure) => failure.code),
  [
    "CoverageIncomplete",
    "RangeCountTooLow",
    "MissingRange",
    "CapitalFloorTooLow",
    "EconomicLossTooLow",
    "LiquidityAgeTooYoung",
  ],
);
assert.throws(
  () =>
    evaluateRouteableDepthEvidence({
      targetBps: 0,
      acceptedNotional: 10_000n,
      sides: [],
    }),
  /InvalidRouteableDepthEvidence/,
);
assert.throws(
  () =>
    summarizeFeedTwapFromBuckets({
      feedId: TEST_FEED_ID,
      twapVersion: TEST_TWAP_VERSION,
      bucketSpanSlots: 5,
      expectedEndBucketStartSlot: TEST_SNAPSHOT_SLOT,
      clockSlot: TEST_SNAPSHOT_SLOT + 4n,
      maxObservationAgeSlots: 5,
      minSourceCount: 4,
      shortWindowBucketCount: 1,
      mediumWindowBucketCount: 2,
      longWindowBucketCount: 3,
      selectedPlanHash: TEST_PLAN_HASH,
      correlationMaskHash: Buffer.alloc(32, 12),
      maxDispersionBps: 14,
      feedBuckets: [
        buildFeedBucketForDerivedSummary(
          TEST_SNAPSHOT_SLOT - 10n,
          8_000_000n,
          700_000n,
          900_000n,
          11,
          5,
        ),
        buildFeedBucketForDerivedSummary(
          TEST_SNAPSHOT_SLOT - 5n,
          8_400_000n,
          600_000n,
          800_000n,
          13,
          10,
        ),
        buildFeedBucketForDerivedSummary(
          TEST_SNAPSHOT_SLOT,
          8_800_000n,
          500_000n,
          400_000n,
          17,
          15,
        ),
      ],
    }),
  /DispersionTooWide/,
);
assert.throws(
  () =>
    summarizeFeedTwapFromBuckets({
      feedId: TEST_FEED_ID,
      twapVersion: TEST_TWAP_VERSION,
      bucketSpanSlots: 5,
      expectedEndBucketStartSlot: TEST_SNAPSHOT_SLOT,
      clockSlot: TEST_SNAPSHOT_SLOT + 10n,
      maxObservationAgeSlots: 5,
      minSourceCount: 4,
      shortWindowBucketCount: 1,
      mediumWindowBucketCount: 2,
      longWindowBucketCount: 3,
      selectedPlanHash: TEST_PLAN_HASH,
      correlationMaskHash: Buffer.alloc(32, 12),
      maxDispersionBps: 20,
      feedBuckets: [
        buildFeedBucketForDerivedSummary(
          TEST_SNAPSHOT_SLOT - 10n,
          8_000_000n,
          700_000n,
          900_000n,
          11,
          5,
        ),
        buildFeedBucketForDerivedSummary(
          TEST_SNAPSHOT_SLOT - 5n,
          8_400_000n,
          600_000n,
          800_000n,
          13,
          10,
        ),
        buildFeedBucketForDerivedSummary(
          TEST_SNAPSHOT_SLOT,
          8_800_000n,
          500_000n,
          400_000n,
          17,
          15,
        ),
      ],
    }),
  /StaleSourceActivity/,
);
assert.throws(
  () =>
    buildBucketKeeperDaemonRun({
      feedId: TEST_FEED_ID,
      sourceIndices: [0, 2, 4],
      ringVersion: TEST_RING_VERSION,
      twapVersion: TEST_TWAP_VERSION,
      bucketSpanSlots: 5,
      currentSlot: TEST_SNAPSHOT_SLOT + 4n,
      longWindowBucketCount: 4,
      payer: payer.publicKey,
      sourcingPlan,
      feedTwap,
      sourceRings: [
        { sourceIndex: 0, sourceRing },
        { sourceIndex: 2, sourceRing: sourceRing2 },
      ],
      minSourceCount: 3,
      maxObservationAgeSlots: 5,
      shortWindowBucketCount: 1,
      mediumWindowBucketCount: 2,
    }),
  /MissingSourceRingForBucketKeeper/,
);
assert.throws(
  () =>
    planBucketKeeperCadence({
      feedId: TEST_FEED_ID,
      sourceIndices: [0, 2, 4],
      ringVersion: TEST_RING_VERSION,
      twapVersion: TEST_TWAP_VERSION,
      bucketSpanSlots: 5,
      currentSlot: TEST_SNAPSHOT_SLOT,
      longWindowBucketCount: 3,
      lastContiguousFeedBucketStartSlot: TEST_SNAPSHOT_SLOT + 5n,
    }),
  /InvalidBucketKeeperCursor/,
);
assert.throws(
  () =>
    planBucketKeeperCadence({
      feedId: TEST_FEED_ID,
      sourceIndices: [0, 2, 4],
      ringVersion: TEST_RING_VERSION,
      twapVersion: TEST_TWAP_VERSION,
      bucketSpanSlots: 5,
      currentSlot: TEST_SNAPSHOT_SLOT,
      longWindowBucketCount: 3,
      maxFeedBucketsPerRun: 0,
    }),
  /InvalidBucketKeeperCadence/,
);
assert.throws(
  () =>
    planBucketKeeperWindow({
      feedId: TEST_FEED_ID,
      sourceIndices: [1, 1],
      ringVersion: TEST_RING_VERSION,
      twapVersion: TEST_TWAP_VERSION,
      bucketSpanSlots: 5,
      currentSlot: TEST_SNAPSHOT_SLOT,
      longWindowBucketCount: 3,
    }),
  /InvalidSourceIndexOrder/,
);
const derivedRefreshFeedTwapFromBuckets =
  createRefreshFeedTwapFromBucketWindowInstruction({
    feedTwap,
    sourcingPlan,
    refresh: {
      feedId: TEST_FEED_ID,
      twapVersion: TEST_TWAP_VERSION,
      maxObservationAgeSlots: 5,
      minSourceCount: 4,
      shortWindowBucketCount: 1,
      mediumWindowBucketCount: 2,
      longWindowBucketCount: 3,
      bucketSpanSlots: 5,
      expectedEndBucketStartSlot: TEST_SNAPSHOT_SLOT,
      expectedPrevRevision: 1n,
      expectedNewRevision: 2n,
    },
  });
assert.equal(
  derivedRefreshFeedTwapFromBuckets.data.equals(refreshFeedTwapFromBuckets.data),
  true,
);
assert.deepEqual(
  derivedRefreshFeedTwapFromBuckets.keys.map((key) => key.pubkey.toBase58()),
  refreshFeedTwapFromBuckets.keys.map((key) => key.pubkey.toBase58()),
);

const consumerProgram = new PublicKey(new Uint8Array(32).fill(201));
const consumerState = new PublicKey(new Uint8Array(32).fill(202));
const consumerInstruction = new TransactionInstruction({
  programId: consumerProgram,
  keys: [
    { pubkey: consumerState, isSigner: false, isWritable: true },
    { pubkey: snapshot, isSigner: false, isWritable: false },
  ],
  data: Buffer.from([7, 8, 9]),
});
const refreshReadConsumerInstructions = createMimirRefreshReadConsumerInstructions({
  preReadInstructions: [fusedRingsSnapshot],
  snapshot,
  feedConfig,
  registry,
  sourcingPlan,
  feedTwap,
  policy: {
    ...twapPolicy,
    expectedSnapshotRevision: 1n,
    expectedTwapRevision: 1n,
  },
  consumerInstruction,
});
assert.equal(refreshReadConsumerInstructions.length, 3);
assert.equal(refreshReadConsumerInstructions[0], fusedRingsSnapshot);
assert.equal(refreshReadConsumerInstructions[1]?.data[0], VERIFY_SNAPSHOT_TAG);
assert.equal(refreshReadConsumerInstructions[2], consumerInstruction);
const directReadConsumerInstruction = new TransactionInstruction({
  programId: consumerProgram,
  keys: [
    { pubkey: consumerState, isSigner: false, isWritable: true },
    { pubkey: snapshot, isSigner: false, isWritable: false },
    { pubkey: feedTwap, isSigner: false, isWritable: false },
  ],
  data: Buffer.from([10, 11, 12]),
});
const directReadInstructions = createMimirAuditedDirectReadConsumerInstructions({
  preReadInstructions: [fusedRingsSnapshot],
  snapshot,
  feedConfig,
  registry,
  sourcingPlan,
  feedTwap,
  policy: {
    ...twapPolicy,
    expectedSnapshotRevision: 2n,
    expectedTwapRevision: 2n,
  },
  consumerInstruction: directReadConsumerInstruction,
  auditedConsumer: {
    auditId: "mimir-consumer-fixture/full-live-v0",
    consumerProgramId: consumerProgram,
    requiresTwapRead: true,
  },
});
assert.equal(directReadInstructions.length, 2);
assert.equal(directReadInstructions[0], fusedRingsSnapshot);
assert.equal(directReadInstructions[1], directReadConsumerInstruction);
const alternateConsumerProgramId = testPublicKey(245);
const alternateSnapshot = findFeedSnapshotPda(
  TEST_FEED_ID,
  alternateConsumerProgramId,
)[0];
const alternateFeedConfig = findFeedConfigPda(
  TEST_FEED_ID,
  alternateConsumerProgramId,
)[0];
const alternateFeedTwap = findFeedTwapPda(
  TEST_FEED_ID,
  TEST_TWAP_VERSION,
  alternateConsumerProgramId,
)[0];
const alternateRegistry = findOracleRegistryPda(0, alternateConsumerProgramId)[0];
const alternateSourcingPlan = findSourcingPlanPda(
  TEST_FEED_ID,
  header.sourcingPlanId,
  header.sourcingPlanVersion,
  alternateConsumerProgramId,
)[0];
const alternateFusedRingsSnapshot =
  createRefreshFeedTwapFromRingsAndSnapshotInstruction({
    snapshot: alternateSnapshot,
    feedConfig: alternateFeedConfig,
    registry: alternateRegistry,
    sourcingPlan: alternateSourcingPlan,
    feedTwap: alternateFeedTwap,
    sourceConfigs: [sourceConfig, sourceConfig2, sourceConfig3, sourceConfig4],
    sourceRings: [sourceRing, sourceRing2, sourceRing3, sourceRing4],
    refresh: {
      twapPolicy: {
        expectedFeedId: TEST_FEED_ID,
        twapVersion: TEST_TWAP_VERSION,
        maxObservationAgeSlots: 64,
        minSourceCount: 4,
        expectedPrevRevision: 1n,
        expectedNewRevision: 2n,
      },
      maxTwapAgeSlots: 64,
      expectedPrevSnapshotRevision: 1n,
      expectedNewSnapshotRevision: 2n,
      sourceCount: 4,
    },
    programId: alternateConsumerProgramId,
  });
const alternateDirectReadConsumerInstruction = new TransactionInstruction({
  programId: consumerProgram,
  keys: [
    { pubkey: consumerState, isSigner: false, isWritable: true },
    { pubkey: alternateSnapshot, isSigner: false, isWritable: false },
    { pubkey: alternateFeedTwap, isSigner: false, isWritable: false },
  ],
  data: Buffer.from([13, 14, 15]),
});
assert.throws(
  () =>
    createMimirAuditedDirectReadConsumerInstructions({
      preReadInstructions: [alternateFusedRingsSnapshot],
      snapshot: alternateSnapshot,
      feedConfig: alternateFeedConfig,
      registry: alternateRegistry,
      sourcingPlan: alternateSourcingPlan,
      feedTwap: alternateFeedTwap,
      policy: {
        ...twapPolicy,
        expectedSnapshotRevision: 2n,
        expectedTwapRevision: 2n,
      },
      consumerInstruction: alternateDirectReadConsumerInstruction,
      auditedConsumer: {
        auditId: "mimir-consumer-fixture/full-live-v0",
        consumerProgramId: consumerProgram,
        requiresTwapRead: true,
      },
    }),
  /InvalidMimirAtomicRefreshInstruction/,
);
const alternateDirectReadInstructions =
  createMimirAuditedDirectReadConsumerInstructions({
    preReadInstructions: [alternateFusedRingsSnapshot],
    snapshot: alternateSnapshot,
    feedConfig: alternateFeedConfig,
    registry: alternateRegistry,
    sourcingPlan: alternateSourcingPlan,
    feedTwap: alternateFeedTwap,
    policy: {
      ...twapPolicy,
      expectedSnapshotRevision: 2n,
      expectedTwapRevision: 2n,
    },
    consumerInstruction: alternateDirectReadConsumerInstruction,
    auditedConsumer: {
      auditId: "mimir-consumer-fixture/full-live-v0",
      consumerProgramId: consumerProgram,
      requiresTwapRead: true,
    },
    programId: alternateConsumerProgramId,
  });
assert.equal(alternateDirectReadInstructions.length, 2);
assert.equal(alternateDirectReadInstructions[0], alternateFusedRingsSnapshot);
assert.equal(
  alternateDirectReadInstructions[1],
  alternateDirectReadConsumerInstruction,
);
assert.throws(
  () =>
    createMimirAuditedDirectReadConsumerInstructions({
      preReadInstructions: [fusedRingsSnapshot],
      snapshot,
      feedTwap,
      policy: {
        ...twapPolicy,
        expectedSnapshotRevision: 2n,
        expectedTwapRevision: 2n,
      },
      consumerInstruction,
      auditedConsumer: {
        auditId: "missing-twap-read",
        consumerProgramId: consumerProgram,
        requiresTwapRead: true,
      },
    }),
  /ConsumerMissingTwapRead/,
);
assert.throws(
  () =>
    createMimirRefreshReadConsumerInstructions({
      snapshot,
      policy: {
        ...defaultTestSnapshotPolicy(),
        expectedSnapshotRevision: 0n,
      },
      consumerInstruction,
      preReadInstructions: [fusedRingsSnapshot],
    }),
  /MissingSnapshotRevisionBinding/,
);
assert.throws(
  () =>
    createMimirRefreshReadConsumerInstructions({
      snapshot,
      feedConfig,
      registry,
      sourcingPlan,
      feedTwap,
      policy: {
        ...twapPolicy,
        expectedSnapshotRevision: 1n,
        expectedTwapRevision: 0n,
      },
      consumerInstruction,
      preReadInstructions: [fusedRingsSnapshot],
    }),
  /MissingTwapRevisionBinding/,
);
assert.throws(
  () =>
    createMimirRefreshReadConsumerInstructions({
      snapshot,
      policy: {
        ...defaultTestSnapshotPolicy(),
        expectedSnapshotRevision: 1n,
      },
      preReadInstructions: [fusedRingsSnapshot],
      consumerInstruction: new TransactionInstruction({
        programId: consumerProgram,
        keys: [{ pubkey: consumerState, isSigner: false, isWritable: true }],
        data: Buffer.alloc(0),
      }),
    }),
  /ConsumerMissingSnapshotRead/,
);
assert.throws(
  () =>
    createMimirRefreshReadConsumerInstructions({
      snapshot,
      policy: {
        ...defaultTestSnapshotPolicy(),
        expectedSnapshotRevision: 1n,
      },
      preReadInstructions: [fusedRingsSnapshot],
      consumerInstruction: new TransactionInstruction({
        programId: consumerProgram,
        keys: [{ pubkey: snapshot, isSigner: true, isWritable: false }],
        data: Buffer.alloc(0),
      }),
    }),
  /ConsumerRequiresSnapshotSigner/,
);
assert.throws(
  () =>
    createMimirRefreshReadConsumerInstructions({
      snapshot,
      policy: {
        ...defaultTestSnapshotPolicy(),
        expectedSnapshotRevision: 1n,
      },
      preReadInstructions: [fusedRingsSnapshot],
      consumerInstruction: new TransactionInstruction({
        programId: consumerProgram,
        keys: [{ pubkey: snapshot, isSigner: false, isWritable: true }],
        data: Buffer.alloc(0),
      }),
    }),
  /ConsumerWritesVerifiedOracleAccount/,
);
assert.throws(
  () =>
    createMimirRefreshReadConsumerInstructions({
      snapshot,
      policy: {
        ...defaultTestSnapshotPolicy(),
        expectedSnapshotRevision: 1n,
      },
      preReadInstructions: [fusedRingsSnapshot],
      consumerInstruction: createVerifySnapshotInstruction({
        snapshot,
        policy: {
          ...defaultTestSnapshotPolicy(),
          expectedSnapshotRevision: 1n,
        },
      }),
    }),
  /InvalidConsumerProgram/,
);
assert.throws(
  () =>
    createMimirRefreshReadConsumerInstructions({
      snapshot,
      feedConfig,
      registry,
      sourcingPlan,
      feedTwap,
      policy: {
        ...twapPolicy,
        expectedSnapshotRevision: 2n,
        expectedTwapRevision: 2n,
      },
      consumerInstruction,
      preReadInstructions: [],
    }),
  /MissingMimirAtomicRefreshInstruction/,
);
assert.throws(
  () =>
    createMimirAuditedDirectReadConsumerInstructions({
      snapshot,
      feedConfig,
      registry,
      sourcingPlan,
      feedTwap,
      policy: {
        ...twapPolicy,
        expectedSnapshotRevision: 2n,
        expectedTwapRevision: 2n,
      },
      consumerInstruction: directReadConsumerInstruction,
      auditedConsumer: {
        auditId: "mimir-consumer-fixture/full-live-v0",
        consumerProgramId: consumerProgram,
        requiresTwapRead: true,
      },
      preReadInstructions: [],
    }),
  /MissingMimirAtomicRefreshInstruction/,
);
assert.throws(
  () =>
    createMimirRefreshReadConsumerInstructions({
      snapshot,
      feedConfig,
      registry,
      sourcingPlan,
      feedTwap,
      policy: {
        ...twapPolicy,
        expectedSnapshotRevision: 2n,
        expectedTwapRevision: 2n,
      },
      consumerInstruction,
      preReadInstructions: [refreshTwap],
    }),
  /InvalidMimirAtomicRefreshInstruction/,
);
assert.throws(
  () =>
    createMimirRefreshReadConsumerInstructions({
      snapshot,
      feedConfig,
      registry,
      sourcingPlan,
      feedTwap,
      policy: {
        ...twapPolicy,
        expectedSnapshotRevision: 2n,
        expectedTwapRevision: 2n,
      },
      consumerInstruction,
      preReadInstructions: [new TransactionInstruction({
        programId: consumerProgram,
        keys: [],
        data: Buffer.from([1]),
      })],
    }),
  /InvalidMimirAtomicRefreshInstruction/,
);

const refreshCpmmRing = createRefreshSourceRingFromCpmmInstruction({
  payer: payer.publicKey,
  sourceRing,
  sourceConfig,
  feedConfig,
  sourcingPlan,
  baseVault: new PublicKey(new Uint8Array(32).fill(22)),
  quoteVault: new PublicKey(new Uint8Array(32).fill(23)),
  poolOrMarket: new PublicKey(new Uint8Array(32).fill(21)),
  ammConfig: new PublicKey(new Uint8Array(32).fill(24)),
  refresh: {
    feedId: TEST_FEED_ID,
    sourceIndex: 0,
    ringVersion: TEST_RING_VERSION,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedPrevNewestSlot: 0n,
    expectedPlanHash: TEST_PLAN_HASH,
  },
});
assert.equal(refreshCpmmRing.data.length, 94);
assert.equal(refreshCpmmRing.data[0], 23);
assert.equal(refreshCpmmRing.data[33], 0);
assert.equal(refreshCpmmRing.data.readUInt16LE(34), TEST_RING_VERSION);
assert.equal(refreshCpmmRing.data.readBigUInt64LE(38), 1n);
assert.equal(refreshCpmmRing.data.readBigUInt64LE(46), 1n);
assert.equal(refreshCpmmRing.keys.length, 10);
assert.equal(refreshCpmmRing.keys[0].isSigner, true);
assert.equal(refreshCpmmRing.keys[0].isWritable, true);
assert.equal(refreshCpmmRing.keys[1].isWritable, true);
assert.equal(refreshCpmmRing.keys[4].pubkey.equals(sourcingPlan), true);
assert.equal(refreshCpmmRing.keys[4].isWritable, false);
const rawPoolRefreshReadConsumerInstructions =
  createMimirRefreshReadConsumerInstructions({
    preReadInstructions: [refreshCpmmRing, fusedRingsSnapshot],
    snapshot,
    feedConfig,
    registry,
    sourcingPlan,
    feedTwap,
    policy: {
      ...twapPolicy,
      expectedSnapshotRevision: 2n,
      expectedTwapRevision: 2n,
    },
    consumerInstruction,
  });
assert.equal(rawPoolRefreshReadConsumerInstructions.length, 4);
assert.equal(rawPoolRefreshReadConsumerInstructions[0], refreshCpmmRing);
assert.equal(rawPoolRefreshReadConsumerInstructions[1], fusedRingsSnapshot);
assert.equal(rawPoolRefreshReadConsumerInstructions[2]?.data[0], VERIFY_SNAPSHOT_TAG);
assert.equal(rawPoolRefreshReadConsumerInstructions[3], consumerInstruction);
assert.throws(
  () =>
    createRefreshSourceRingFromCpmmInstruction({
      payer: payer.publicKey,
      sourceRing,
      sourceConfig,
      feedConfig,
      sourcingPlan,
      baseVault: new PublicKey(new Uint8Array(32).fill(22)),
      quoteVault: new PublicKey(new Uint8Array(32).fill(23)),
      poolOrMarket: new PublicKey(new Uint8Array(32).fill(21)),
      ammConfig: new PublicKey(new Uint8Array(32).fill(24)),
      refresh: {
        feedId: TEST_FEED_ID,
        sourceIndex: 64,
        ringVersion: TEST_RING_VERSION,
        minSlotGap: 0,
        expectedSourceConfigRevision: 1n,
        expectedSourceSetRevision: 1n,
        expectedPrevNewestSlot: 0n,
        expectedPlanHash: TEST_PLAN_HASH,
      },
    }),
  /InvalidRefreshSourceRingFromCpmmArgs/,
);

const refreshOrcaRing = createRefreshSourceRingFromOrcaWhirlpoolInstruction({
  payer: payer.publicKey,
  sourceRing,
  sourceConfig,
  feedConfig,
  sourcingPlan,
  baseVault: new PublicKey(new Uint8Array(32).fill(42)),
  quoteVault: new PublicKey(new Uint8Array(32).fill(43)),
  whirlpool: new PublicKey(new Uint8Array(32).fill(41)),
  whirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
  refresh: {
    feedId: TEST_FEED_ID,
    sourceIndex: 0,
    ringVersion: TEST_RING_VERSION,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedPrevNewestSlot: 0n,
    expectedPlanHash: TEST_PLAN_HASH,
  },
});
assert.equal(refreshOrcaRing.data.length, 94);
assert.equal(refreshOrcaRing.data[0], 35);
assert.equal(refreshOrcaRing.data[33], 0);
assert.equal(refreshOrcaRing.data.readUInt16LE(34), TEST_RING_VERSION);
assert.equal(refreshOrcaRing.keys.length, 10);
assert.equal(refreshOrcaRing.keys[0].isSigner, true);
assert.equal(refreshOrcaRing.keys[1].isWritable, true);
assert.equal(
  refreshOrcaRing.keys[7].pubkey.equals(new PublicKey(new Uint8Array(32).fill(41))),
  true,
);
assert.equal(refreshOrcaRing.keys[8].pubkey.equals(ORCA_WHIRLPOOLS_CONFIG_MAINNET), true);

const refreshOrcaRouteableRing =
  createRefreshSourceRingFromOrcaWhirlpoolRouteableInstruction({
    payer: payer.publicKey,
    sourceRing,
    sourceConfig,
    feedConfig,
    sourcingPlan,
    baseVault: new PublicKey(new Uint8Array(32).fill(42)),
    quoteVault: new PublicKey(new Uint8Array(32).fill(43)),
    whirlpool: new PublicKey(new Uint8Array(32).fill(41)),
    whirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
    lowerTickArray: new PublicKey(new Uint8Array(32).fill(44)),
    activeTickArray: new PublicKey(new Uint8Array(32).fill(45)),
    upperTickArray: new PublicKey(new Uint8Array(32).fill(46)),
    refresh: {
      feedId: TEST_FEED_ID,
      sourceIndex: 0,
      ringVersion: TEST_RING_VERSION,
      minSlotGap: 0,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 0n,
      expectedPlanHash: TEST_PLAN_HASH,
    },
  });
assert.equal(refreshOrcaRouteableRing.data.length, 94);
assert.equal(refreshOrcaRouteableRing.data[0], 35);
assert.equal(refreshOrcaRouteableRing.keys.length, 13);
assert.equal(refreshOrcaRouteableRing.keys[8].pubkey.equals(ORCA_WHIRLPOOLS_CONFIG_MAINNET), true);
assert.equal(
  refreshOrcaRouteableRing.keys[9].pubkey.equals(
    new PublicKey(new Uint8Array(32).fill(44)),
  ),
  true,
);
assert.equal(refreshOrcaRouteableRing.keys[12].pubkey.equals(SystemProgram.programId), true);

const refreshMeteoraRing = createRefreshSourceRingFromMeteoraDlmmInstruction({
  payer: payer.publicKey,
  sourceRing,
  sourceConfig,
  feedConfig,
  sourcingPlan,
  baseVault: new PublicKey(new Uint8Array(32).fill(52)),
  quoteVault: new PublicKey(new Uint8Array(32).fill(53)),
  lbPair: new PublicKey(new Uint8Array(32).fill(51)),
  activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
  refresh: {
    feedId: TEST_FEED_ID,
    sourceIndex: 0,
    ringVersion: TEST_RING_VERSION,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedPrevNewestSlot: 0n,
    expectedPlanHash: TEST_PLAN_HASH,
  },
});
assert.equal(refreshMeteoraRing.data.length, 94);
assert.equal(refreshMeteoraRing.data[0], 36);
assert.equal(refreshMeteoraRing.data[33], 0);
assert.equal(refreshMeteoraRing.data.readUInt16LE(34), TEST_RING_VERSION);
assert.equal(refreshMeteoraRing.keys.length, 10);
assert.equal(refreshMeteoraRing.keys[0].isSigner, true);
assert.equal(refreshMeteoraRing.keys[1].isWritable, true);
assert.equal(
  refreshMeteoraRing.keys[7].pubkey.equals(
    new PublicKey(new Uint8Array(32).fill(51)),
  ),
  true,
);
assert.equal(
  refreshMeteoraRing.keys[8].pubkey.equals(
    new PublicKey(new Uint8Array(32).fill(54)),
  ),
  true,
);
assert.equal(refreshMeteoraRing.keys[8].isWritable, false);
const dlmmV1SelectedMint = new PublicKey(new Uint8Array(32).fill(201));
const refreshMeteoraV1Ring = createRefreshSourceRingFromMeteoraDlmmInstruction({
  payer: payer.publicKey,
  sourceRing,
  sourceConfig,
  feedConfig,
  sourcingPlan,
  baseVault: new PublicKey(new Uint8Array(32).fill(52)),
  quoteVault: new PublicKey(new Uint8Array(32).fill(53)),
  lbPair: new PublicKey(new Uint8Array(32).fill(51)),
  adapterVersion: 1,
  token2022Mint: dlmmV1SelectedMint,
  activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
  refresh: {
    feedId: TEST_FEED_ID,
    sourceIndex: 0,
    ringVersion: TEST_RING_VERSION,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedPrevNewestSlot: 0n,
    expectedPlanHash: TEST_PLAN_HASH,
  },
});
assert.equal(refreshMeteoraV1Ring.keys.length, 11);
assert.equal(refreshMeteoraV1Ring.keys[7].pubkey.equals(new PublicKey(new Uint8Array(32).fill(51))), true);
assert.equal(refreshMeteoraV1Ring.keys[8].pubkey.equals(dlmmV1SelectedMint), true);
assert.equal(refreshMeteoraV1Ring.keys[9].pubkey.equals(new PublicKey(new Uint8Array(32).fill(54))), true);
assert.equal(refreshMeteoraV1Ring.keys[10].pubkey.equals(SystemProgram.programId), true);
assert.throws(() => createRefreshSourceRingFromMeteoraDlmmInstruction({
  payer: payer.publicKey,
  sourceRing,
  sourceConfig,
  feedConfig,
  sourcingPlan,
  baseVault: new PublicKey(new Uint8Array(32).fill(52)),
  quoteVault: new PublicKey(new Uint8Array(32).fill(53)),
  lbPair: new PublicKey(new Uint8Array(32).fill(51)),
  adapterVersion: 1,
  activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
  refresh: {
    feedId: TEST_FEED_ID,
    sourceIndex: 0,
    ringVersion: TEST_RING_VERSION,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedPrevNewestSlot: 0n,
    expectedPlanHash: TEST_PLAN_HASH,
  },
}), /MissingToken2022Mint/);

const refreshMeteoraDammV2Ring =
  createRefreshSourceRingFromMeteoraDammV2Instruction({
    payer: payer.publicKey,
    sourceRing,
    sourceConfig,
    feedConfig,
    sourcingPlan,
    baseVault: new PublicKey(new Uint8Array(32).fill(58)),
    quoteVault: new PublicKey(new Uint8Array(32).fill(59)),
    pool: new PublicKey(new Uint8Array(32).fill(57)),
    refresh: {
      feedId: TEST_FEED_ID,
      sourceIndex: 0,
      ringVersion: TEST_RING_VERSION,
      minSlotGap: 0,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 0n,
      expectedPlanHash: TEST_PLAN_HASH,
    },
  });
assert.equal(refreshMeteoraDammV2Ring.data.length, 94);
assert.equal(refreshMeteoraDammV2Ring.data[0], 55);
assert.equal(refreshMeteoraDammV2Ring.keys.length, 9);
assert.equal(refreshMeteoraDammV2Ring.keys[0].isSigner, true);
assert.equal(refreshMeteoraDammV2Ring.keys[1].isWritable, true);
assert.equal(
  refreshMeteoraDammV2Ring.keys[7].pubkey.equals(
    new PublicKey(new Uint8Array(32).fill(57)),
  ),
  true,
);
assert.equal(refreshMeteoraDammV2Ring.keys[8].pubkey.equals(SystemProgram.programId), true);

const refreshMeteoraRouteableRing =
  createRefreshSourceRingFromMeteoraDlmmRouteableInstruction({
    payer: payer.publicKey,
    sourceRing,
    sourceConfig,
    feedConfig,
    sourcingPlan,
    baseVault: new PublicKey(new Uint8Array(32).fill(52)),
    quoteVault: new PublicKey(new Uint8Array(32).fill(53)),
    lbPair: new PublicKey(new Uint8Array(32).fill(51)),
    lowerBinArray: new PublicKey(new Uint8Array(32).fill(55)),
    activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
    upperBinArray: new PublicKey(new Uint8Array(32).fill(56)),
    refresh: {
      feedId: TEST_FEED_ID,
      sourceIndex: 0,
      ringVersion: TEST_RING_VERSION,
      minSlotGap: 0,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 0n,
      expectedPlanHash: TEST_PLAN_HASH,
    },
  });
assert.equal(refreshMeteoraRouteableRing.data.length, 94);
assert.equal(refreshMeteoraRouteableRing.data[0], 36);
assert.equal(refreshMeteoraRouteableRing.keys.length, 12);
assert.equal(
  refreshMeteoraRouteableRing.keys[8].pubkey.equals(
    new PublicKey(new Uint8Array(32).fill(55)),
  ),
  true,
);
assert.equal(
  refreshMeteoraRouteableRing.keys[9].pubkey.equals(
    new PublicKey(new Uint8Array(32).fill(54)),
  ),
  true,
);
assert.equal(
  refreshMeteoraRouteableRing.keys[10].pubkey.equals(
    new PublicKey(new Uint8Array(32).fill(56)),
  ),
  true,
);
assert.equal(refreshMeteoraRouteableRing.keys[10].isWritable, false);
const refreshMeteoraV1RouteableRing = createRefreshSourceRingFromMeteoraDlmmRouteableInstruction({
  payer: payer.publicKey,
  sourceRing,
  sourceConfig,
  feedConfig,
  sourcingPlan,
  baseVault: new PublicKey(new Uint8Array(32).fill(52)),
  quoteVault: new PublicKey(new Uint8Array(32).fill(53)),
  lbPair: new PublicKey(new Uint8Array(32).fill(51)),
  adapterVersion: 1,
  token2022Mint: dlmmV1SelectedMint,
  lowerBinArray: new PublicKey(new Uint8Array(32).fill(55)),
  activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
  upperBinArray: new PublicKey(new Uint8Array(32).fill(56)),
  refresh: {
    feedId: TEST_FEED_ID,
    sourceIndex: 0,
    ringVersion: TEST_RING_VERSION,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedPrevNewestSlot: 0n,
    expectedPlanHash: TEST_PLAN_HASH,
  },
});
assert.equal(refreshMeteoraV1RouteableRing.keys.length, 13);
assert.equal(refreshMeteoraV1RouteableRing.keys[7].pubkey.equals(new PublicKey(new Uint8Array(32).fill(51))), true);
assert.equal(refreshMeteoraV1RouteableRing.keys[8].pubkey.equals(dlmmV1SelectedMint), true);
assert.equal(refreshMeteoraV1RouteableRing.keys[9].pubkey.equals(new PublicKey(new Uint8Array(32).fill(55))), true);
assert.equal(refreshMeteoraV1RouteableRing.keys[10].pubkey.equals(new PublicKey(new Uint8Array(32).fill(54))), true);
assert.equal(refreshMeteoraV1RouteableRing.keys[11].pubkey.equals(new PublicKey(new Uint8Array(32).fill(56))), true);
assert.equal(refreshMeteoraV1RouteableRing.keys[12].pubkey.equals(SystemProgram.programId), true);

const refreshRaydiumClmmRing = createRefreshSourceRingFromRaydiumClmmInstruction({
  payer: payer.publicKey,
  sourceRing,
  sourceConfig,
  feedConfig,
  sourcingPlan,
  baseVault: new PublicKey(new Uint8Array(32).fill(62)),
  quoteVault: new PublicKey(new Uint8Array(32).fill(63)),
  pool: new PublicKey(new Uint8Array(32).fill(61)),
  ammConfig: new PublicKey(new Uint8Array(32).fill(67)),
  refresh: {
    feedId: TEST_FEED_ID,
    sourceIndex: 0,
    ringVersion: TEST_RING_VERSION,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedPrevNewestSlot: 0n,
    expectedPlanHash: TEST_PLAN_HASH,
  },
});
assert.equal(refreshRaydiumClmmRing.data.length, 94);
assert.equal(refreshRaydiumClmmRing.data[0], 37);
assert.equal(refreshRaydiumClmmRing.data[33], 0);
assert.equal(refreshRaydiumClmmRing.data.readUInt16LE(34), TEST_RING_VERSION);
assert.equal(refreshRaydiumClmmRing.keys.length, 10);
assert.equal(refreshRaydiumClmmRing.keys[0].isSigner, true);
assert.equal(refreshRaydiumClmmRing.keys[1].isWritable, true);
assert.equal(
  refreshRaydiumClmmRing.keys[7].pubkey.equals(
    new PublicKey(new Uint8Array(32).fill(61)),
  ),
  true,
);
assert.equal(refreshRaydiumClmmRing.keys[7].isWritable, false);
assert.equal(
  refreshRaydiumClmmRing.keys[8].pubkey.equals(
    new PublicKey(new Uint8Array(32).fill(67)),
  ),
  true,
);
assert.equal(refreshRaydiumClmmRing.keys[8].isWritable, false);

const refreshRaydiumClmmRouteableRing =
  createRefreshSourceRingFromRaydiumClmmRouteableInstruction({
    payer: payer.publicKey,
    sourceRing,
    sourceConfig,
    feedConfig,
    sourcingPlan,
    baseVault: new PublicKey(new Uint8Array(32).fill(62)),
    quoteVault: new PublicKey(new Uint8Array(32).fill(63)),
    pool: new PublicKey(new Uint8Array(32).fill(61)),
    ammConfig: new PublicKey(new Uint8Array(32).fill(67)),
    lowerTickArray: new PublicKey(new Uint8Array(32).fill(64)),
    activeTickArray: new PublicKey(new Uint8Array(32).fill(65)),
    upperTickArray: new PublicKey(new Uint8Array(32).fill(66)),
    refresh: {
      feedId: TEST_FEED_ID,
      sourceIndex: 0,
      ringVersion: TEST_RING_VERSION,
      minSlotGap: 0,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 0n,
      expectedPlanHash: TEST_PLAN_HASH,
    },
  });
assert.equal(refreshRaydiumClmmRouteableRing.data.length, 94);
assert.equal(refreshRaydiumClmmRouteableRing.data[0], 37);
assert.equal(refreshRaydiumClmmRouteableRing.keys.length, 13);
assert.equal(
  refreshRaydiumClmmRouteableRing.keys[8].pubkey.equals(
    new PublicKey(new Uint8Array(32).fill(67)),
  ),
  true,
);
assert.equal(
  refreshRaydiumClmmRouteableRing.keys[9].pubkey.equals(
    new PublicKey(new Uint8Array(32).fill(64)),
  ),
  true,
);
assert.equal(
  refreshRaydiumClmmRouteableRing.keys[10].pubkey.equals(
    new PublicKey(new Uint8Array(32).fill(65)),
  ),
  true,
);
assert.equal(
  refreshRaydiumClmmRouteableRing.keys[11].pubkey.equals(
    new PublicKey(new Uint8Array(32).fill(66)),
  ),
  true,
);
assert.equal(refreshRaydiumClmmRouteableRing.keys[12].pubkey.equals(SystemProgram.programId), true);

const refreshCpmmAndTwap = createRefreshCpmmSourceAndFeedTwapInstruction({
  payer: payer.publicKey,
  sourceRing,
  feedTwap,
  sourceConfig,
  feedConfig,
  sourcingPlan,
  baseVault: new PublicKey(new Uint8Array(32).fill(22)),
  quoteVault: new PublicKey(new Uint8Array(32).fill(23)),
  poolOrMarket: new PublicKey(new Uint8Array(32).fill(21)),
  ammConfig: new PublicKey(new Uint8Array(32).fill(24)),
  refresh: {
    feedId: TEST_FEED_ID,
    sourceIndex: 0,
    ringVersion: TEST_RING_VERSION,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedPrevNewestSlot: 99n,
    expectedPlanHash: TEST_PLAN_HASH,
  },
  policy: defaultTestRefreshTwapPolicy(),
});
assert.equal(refreshCpmmAndTwap.data.length, 147);
assert.equal(refreshCpmmAndTwap.data[0], 24);
assert.equal(refreshCpmmAndTwap.data[33], 0);
assert.equal(refreshCpmmAndTwap.data.readBigUInt64LE(54), 99n);
assert.equal(refreshCpmmAndTwap.data.readUInt16LE(126), TEST_TWAP_VERSION);
assert.equal(refreshCpmmAndTwap.keys.length, 11);
assert.equal(refreshCpmmAndTwap.keys[0].isSigner, true);
assert.equal(refreshCpmmAndTwap.keys[1].pubkey.equals(sourceRing), true);
assert.equal(refreshCpmmAndTwap.keys[1].isWritable, true);
assert.equal(refreshCpmmAndTwap.keys[2].pubkey.equals(feedTwap), true);
assert.equal(refreshCpmmAndTwap.keys[2].isWritable, true);
assert.equal(refreshCpmmAndTwap.keys[5].pubkey.equals(sourcingPlan), true);
assert.equal(refreshCpmmAndTwap.keys[5].isWritable, false);
assert.equal(refreshCpmmAndTwap.keys[9].pubkey.equals(new PublicKey(new Uint8Array(32).fill(24))), true);
assert.equal(refreshCpmmAndTwap.keys[9].isWritable, false);

const refreshOrcaAndTwap = createRefreshOrcaWhirlpoolSourceAndFeedTwapInstruction({
  payer: payer.publicKey,
  sourceRing,
  feedTwap,
  sourceConfig,
  feedConfig,
  sourcingPlan,
  baseVault: new PublicKey(new Uint8Array(32).fill(42)),
  quoteVault: new PublicKey(new Uint8Array(32).fill(43)),
  whirlpool: new PublicKey(new Uint8Array(32).fill(41)),
  whirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
  refresh: {
    feedId: TEST_FEED_ID,
    sourceIndex: 0,
    ringVersion: TEST_RING_VERSION,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedPrevNewestSlot: 99n,
    expectedPlanHash: TEST_PLAN_HASH,
  },
  policy: defaultTestRefreshTwapPolicy(),
});
assert.equal(refreshOrcaAndTwap.data.length, 147);
assert.equal(refreshOrcaAndTwap.data[0], 38);
assert.equal(refreshOrcaAndTwap.data.readUInt16LE(126), TEST_TWAP_VERSION);
assert.equal(refreshOrcaAndTwap.keys.length, 11);
assert.equal(refreshOrcaAndTwap.keys[2].pubkey.equals(feedTwap), true);
assert.equal(refreshOrcaAndTwap.keys[2].isWritable, true);
assert.equal(refreshOrcaAndTwap.keys[9].pubkey.equals(ORCA_WHIRLPOOLS_CONFIG_MAINNET), true);
assert.equal(refreshOrcaAndTwap.keys[9].isWritable, false);

const refreshMeteoraAndTwap = createRefreshMeteoraDlmmSourceAndFeedTwapInstruction({
  payer: payer.publicKey,
  sourceRing,
  feedTwap,
  sourceConfig,
  feedConfig,
  sourcingPlan,
  baseVault: new PublicKey(new Uint8Array(32).fill(52)),
  quoteVault: new PublicKey(new Uint8Array(32).fill(53)),
  lbPair: new PublicKey(new Uint8Array(32).fill(51)),
  activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
  refresh: {
    feedId: TEST_FEED_ID,
    sourceIndex: 0,
    ringVersion: TEST_RING_VERSION,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedPrevNewestSlot: 99n,
    expectedPlanHash: TEST_PLAN_HASH,
  },
  policy: defaultTestRefreshTwapPolicy(),
});
assert.equal(refreshMeteoraAndTwap.data.length, 147);
assert.equal(refreshMeteoraAndTwap.data[0], 39);
assert.equal(refreshMeteoraAndTwap.data.readUInt16LE(126), TEST_TWAP_VERSION);
assert.equal(refreshMeteoraAndTwap.keys.length, 11);
assert.equal(refreshMeteoraAndTwap.keys[8].pubkey.equals(new PublicKey(new Uint8Array(32).fill(51))), true);
assert.equal(refreshMeteoraAndTwap.keys[9].pubkey.equals(new PublicKey(new Uint8Array(32).fill(54))), true);
assert.equal(refreshMeteoraAndTwap.keys[9].isWritable, false);
const refreshMeteoraV1AndTwap = createRefreshMeteoraDlmmSourceAndFeedTwapInstruction({
  payer: payer.publicKey,
  sourceRing,
  feedTwap,
  sourceConfig,
  feedConfig,
  sourcingPlan,
  baseVault: new PublicKey(new Uint8Array(32).fill(52)),
  quoteVault: new PublicKey(new Uint8Array(32).fill(53)),
  lbPair: new PublicKey(new Uint8Array(32).fill(51)),
  adapterVersion: 1,
  token2022Mint: dlmmV1SelectedMint,
  activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
  refresh: {
    feedId: TEST_FEED_ID,
    sourceIndex: 0,
    ringVersion: TEST_RING_VERSION,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedPrevNewestSlot: 99n,
    expectedPlanHash: TEST_PLAN_HASH,
  },
  policy: defaultTestRefreshTwapPolicy(),
});
assert.equal(refreshMeteoraV1AndTwap.data[0], 39);
assert.equal(refreshMeteoraV1AndTwap.keys.length, 12);
assert.equal(refreshMeteoraV1AndTwap.keys[9].pubkey.equals(dlmmV1SelectedMint), true);
assert.equal(refreshMeteoraV1AndTwap.keys[10].pubkey.equals(new PublicKey(new Uint8Array(32).fill(54))), true);
assert.equal(refreshMeteoraV1AndTwap.keys[11].pubkey.equals(SystemProgram.programId), true);

const refreshRaydiumClmmAndTwap = createRefreshRaydiumClmmSourceAndFeedTwapInstruction({
  payer: payer.publicKey,
  sourceRing,
  feedTwap,
  sourceConfig,
  feedConfig,
  sourcingPlan,
  baseVault: new PublicKey(new Uint8Array(32).fill(62)),
  quoteVault: new PublicKey(new Uint8Array(32).fill(63)),
  pool: new PublicKey(new Uint8Array(32).fill(61)),
  ammConfig: new PublicKey(new Uint8Array(32).fill(67)),
  refresh: {
    feedId: TEST_FEED_ID,
    sourceIndex: 0,
    ringVersion: TEST_RING_VERSION,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedPrevNewestSlot: 99n,
    expectedPlanHash: TEST_PLAN_HASH,
  },
  policy: defaultTestRefreshTwapPolicy(),
});
assert.equal(refreshRaydiumClmmAndTwap.data.length, 147);
assert.equal(refreshRaydiumClmmAndTwap.data[0], 40);
assert.equal(refreshRaydiumClmmAndTwap.data.readUInt16LE(126), TEST_TWAP_VERSION);
assert.equal(refreshRaydiumClmmAndTwap.keys.length, 11);
assert.equal(refreshRaydiumClmmAndTwap.keys[8].pubkey.equals(new PublicKey(new Uint8Array(32).fill(61))), true);
assert.equal(refreshRaydiumClmmAndTwap.keys[8].isWritable, false);
assert.equal(refreshRaydiumClmmAndTwap.keys[9].pubkey.equals(new PublicKey(new Uint8Array(32).fill(67))), true);
assert.equal(refreshRaydiumClmmAndTwap.keys[9].isWritable, false);
const orcaBaseVault = new PublicKey(new Uint8Array(32).fill(42));
const orcaQuoteVault = new PublicKey(new Uint8Array(32).fill(43));
const orcaWhirlpool = new PublicKey(new Uint8Array(32).fill(41));
const raydiumClmmBaseVault = new PublicKey(new Uint8Array(32).fill(62));
const raydiumClmmQuoteVault = new PublicKey(new Uint8Array(32).fill(63));
const raydiumClmmPool = new PublicKey(new Uint8Array(32).fill(61));
const raydiumClmmAmmConfig = new PublicKey(new Uint8Array(32).fill(67));
const refreshOrcaRaydiumClmmAndTwap =
  createRefreshOrcaRaydiumClmmSourcesAndFeedTwapInstruction({
    payer: payer.publicKey,
    feedTwap,
    feedConfig,
    sourcingPlan,
    orcaSourceRing: sourceRing,
    orcaSourceConfig: sourceConfig,
    orcaBaseVault,
    orcaQuoteVault,
    orcaWhirlpool,
    orcaWhirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
    raydiumClmmSourceRing: sourceRing1,
    raydiumClmmSourceConfig: sourceConfig1,
    raydiumClmmBaseVault,
    raydiumClmmQuoteVault,
    raydiumClmmPool,
    raydiumClmmAmmConfig,
    refreshes: [cpmmRefreshArgs(0, 99n), cpmmRefreshArgs(1, 98n)],
    policy: defaultTestRefreshTwapPolicy(),
  });
assert.equal(
  REFRESH_ORCA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_SOURCE_RING_FROM_ORCA_WHIRLPOOL_LEN +
    REFRESH_SOURCE_RING_FROM_RAYDIUM_CLMM_LEN +
    REFRESH_TWAP_POLICY_LEN,
);
assert.equal(refreshOrcaRaydiumClmmAndTwap.data.length, 240);
assert.equal(
  refreshOrcaRaydiumClmmAndTwap.data.length,
  1 + REFRESH_ORCA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN,
);
assert.equal(refreshOrcaRaydiumClmmAndTwap.data[0], 41);
assert.equal(
  refreshOrcaRaydiumClmmAndTwap.data[0],
  REFRESH_ORCA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_TAG,
);
assert.equal(refreshOrcaRaydiumClmmAndTwap.data[33], 0);
assert.equal(refreshOrcaRaydiumClmmAndTwap.data[126], 1);
assert.equal(refreshOrcaRaydiumClmmAndTwap.data.readBigUInt64LE(54), 99n);
assert.equal(refreshOrcaRaydiumClmmAndTwap.data.readBigUInt64LE(147), 98n);
assert.equal(refreshOrcaRaydiumClmmAndTwap.data.readUInt16LE(219), TEST_TWAP_VERSION);
const expectedOrcaRaydiumClmmKeys: Array<{
  pubkey: PublicKey;
  isSigner: boolean;
  isWritable: boolean;
}> = [
  { pubkey: payer.publicKey, isSigner: true, isWritable: true },
  { pubkey: feedTwap, isSigner: false, isWritable: true },
  { pubkey: feedConfig, isSigner: false, isWritable: false },
  { pubkey: sourcingPlan, isSigner: false, isWritable: false },
  { pubkey: sourceRing, isSigner: false, isWritable: true },
  { pubkey: sourceConfig, isSigner: false, isWritable: false },
  { pubkey: orcaBaseVault, isSigner: false, isWritable: false },
  { pubkey: orcaQuoteVault, isSigner: false, isWritable: false },
  { pubkey: orcaWhirlpool, isSigner: false, isWritable: false },
  {
    pubkey: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
    isSigner: false,
    isWritable: false,
  },
  { pubkey: sourceRing1, isSigner: false, isWritable: true },
  { pubkey: sourceConfig1, isSigner: false, isWritable: false },
  { pubkey: raydiumClmmBaseVault, isSigner: false, isWritable: false },
  { pubkey: raydiumClmmQuoteVault, isSigner: false, isWritable: false },
  { pubkey: raydiumClmmPool, isSigner: false, isWritable: false },
  { pubkey: raydiumClmmAmmConfig, isSigner: false, isWritable: false },
  { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
];
assert.equal(
  refreshOrcaRaydiumClmmAndTwap.keys.length,
  expectedOrcaRaydiumClmmKeys.length,
);
for (const [index, expected] of expectedOrcaRaydiumClmmKeys.entries()) {
  assert.equal(
    refreshOrcaRaydiumClmmAndTwap.keys[index].pubkey.equals(expected.pubkey),
    true,
  );
  assert.equal(refreshOrcaRaydiumClmmAndTwap.keys[index].isSigner, expected.isSigner);
  assert.equal(
    refreshOrcaRaydiumClmmAndTwap.keys[index].isWritable,
    expected.isWritable,
  );
}

const meteoraBaseVault = new PublicKey(new Uint8Array(32).fill(52));
const meteoraQuoteVault = new PublicKey(new Uint8Array(32).fill(53));
const meteoraLbPair = new PublicKey(new Uint8Array(32).fill(51));
const meteoraActiveBinArray = new PublicKey(new Uint8Array(32).fill(54));
const refreshMeteoraRaydiumClmmAndTwap =
  createRefreshMeteoraRaydiumClmmSourcesAndFeedTwapInstruction({
    payer: payer.publicKey,
    feedTwap,
    feedConfig,
    sourcingPlan,
    meteoraSourceRing: sourceRing,
    meteoraSourceConfig: sourceConfig,
    meteoraBaseVault,
    meteoraQuoteVault,
    meteoraLbPair,
    meteoraActiveBinArray,
    raydiumClmmSourceRing: sourceRing1,
    raydiumClmmSourceConfig: sourceConfig1,
    raydiumClmmBaseVault,
    raydiumClmmQuoteVault,
    raydiumClmmPool,
    raydiumClmmAmmConfig,
    refreshes: [cpmmRefreshArgs(0, 99n), cpmmRefreshArgs(1, 98n)],
    policy: defaultTestRefreshTwapPolicy(),
  });
assert.equal(
  REFRESH_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_SOURCE_RING_FROM_METEORA_DLMM_LEN +
    REFRESH_SOURCE_RING_FROM_RAYDIUM_CLMM_LEN +
    REFRESH_TWAP_POLICY_LEN,
);
assert.equal(refreshMeteoraRaydiumClmmAndTwap.data.length, 240);
assert.equal(
  refreshMeteoraRaydiumClmmAndTwap.data.length,
  1 + REFRESH_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN,
);
assert.equal(refreshMeteoraRaydiumClmmAndTwap.data[0], 44);
assert.equal(
  refreshMeteoraRaydiumClmmAndTwap.data[0],
  REFRESH_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_TAG,
);
assert.equal(refreshMeteoraRaydiumClmmAndTwap.data[33], 0);
assert.equal(refreshMeteoraRaydiumClmmAndTwap.data[126], 1);
assert.equal(refreshMeteoraRaydiumClmmAndTwap.data.readBigUInt64LE(54), 99n);
assert.equal(refreshMeteoraRaydiumClmmAndTwap.data.readBigUInt64LE(147), 98n);
assert.equal(
  refreshMeteoraRaydiumClmmAndTwap.data.readUInt16LE(219),
  TEST_TWAP_VERSION,
);
const expectedMeteoraRaydiumClmmKeys: Array<{
  pubkey: PublicKey;
  isSigner: boolean;
  isWritable: boolean;
}> = [
  { pubkey: payer.publicKey, isSigner: true, isWritable: true },
  { pubkey: feedTwap, isSigner: false, isWritable: true },
  { pubkey: feedConfig, isSigner: false, isWritable: false },
  { pubkey: sourcingPlan, isSigner: false, isWritable: false },
  { pubkey: sourceRing, isSigner: false, isWritable: true },
  { pubkey: sourceConfig, isSigner: false, isWritable: false },
  { pubkey: meteoraBaseVault, isSigner: false, isWritable: false },
  { pubkey: meteoraQuoteVault, isSigner: false, isWritable: false },
  { pubkey: meteoraLbPair, isSigner: false, isWritable: false },
  { pubkey: meteoraActiveBinArray, isSigner: false, isWritable: false },
  { pubkey: sourceRing1, isSigner: false, isWritable: true },
  { pubkey: sourceConfig1, isSigner: false, isWritable: false },
  { pubkey: raydiumClmmBaseVault, isSigner: false, isWritable: false },
  { pubkey: raydiumClmmQuoteVault, isSigner: false, isWritable: false },
  { pubkey: raydiumClmmPool, isSigner: false, isWritable: false },
  { pubkey: raydiumClmmAmmConfig, isSigner: false, isWritable: false },
  { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
];
assert.equal(
  refreshMeteoraRaydiumClmmAndTwap.keys.length,
  expectedMeteoraRaydiumClmmKeys.length,
);
for (const [index, expected] of expectedMeteoraRaydiumClmmKeys.entries()) {
  assert.equal(
    refreshMeteoraRaydiumClmmAndTwap.keys[index].pubkey.equals(expected.pubkey),
    true,
  );
  assert.equal(
    refreshMeteoraRaydiumClmmAndTwap.keys[index].isSigner,
    expected.isSigner,
  );
  assert.equal(
    refreshMeteoraRaydiumClmmAndTwap.keys[index].isWritable,
    expected.isWritable,
  );
}
assert.throws(
  () =>
    createRefreshMeteoraRaydiumClmmSourcesAndFeedTwapInstruction({
      payer: payer.publicKey,
      feedTwap,
      feedConfig,
      sourcingPlan,
      meteoraSourceRing: sourceRing1,
      meteoraSourceConfig: sourceConfig1,
      meteoraBaseVault,
      meteoraQuoteVault,
      meteoraLbPair,
      meteoraActiveBinArray,
      raydiumClmmSourceRing: sourceRing,
      raydiumClmmSourceConfig: sourceConfig,
      raydiumClmmBaseVault,
      raydiumClmmQuoteVault,
      raydiumClmmPool,
      raydiumClmmAmmConfig,
      refreshes: [cpmmRefreshArgs(1, 99n), cpmmRefreshArgs(0, 98n)],
      policy: defaultTestRefreshTwapPolicy(),
    }),
  /InvalidRefreshMeteoraRaydiumClmmSourcesOrder/,
);

const refreshOrcaMeteoraDlmmAndTwap =
  createRefreshOrcaMeteoraDlmmSourcesAndFeedTwapInstruction({
    payer: payer.publicKey,
    feedTwap,
    feedConfig,
    sourcingPlan,
    orcaSourceRing: sourceRing,
    orcaSourceConfig: sourceConfig,
    orcaBaseVault,
    orcaQuoteVault,
    orcaWhirlpool,
    orcaWhirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
    meteoraSourceRing: sourceRing1,
    meteoraSourceConfig: sourceConfig1,
    meteoraBaseVault,
    meteoraQuoteVault,
    meteoraLbPair,
    meteoraActiveBinArray,
    refreshes: [cpmmRefreshArgs(0, 99n), cpmmRefreshArgs(1, 98n)],
    policy: defaultTestRefreshTwapPolicy(),
  });
assert.equal(
  REFRESH_ORCA_METEORA_DLMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_SOURCE_RING_FROM_ORCA_WHIRLPOOL_LEN +
    REFRESH_SOURCE_RING_FROM_METEORA_DLMM_LEN +
    REFRESH_TWAP_POLICY_LEN,
);
assert.equal(refreshOrcaMeteoraDlmmAndTwap.data.length, 240);
assert.equal(
  refreshOrcaMeteoraDlmmAndTwap.data.length,
  1 + REFRESH_ORCA_METEORA_DLMM_SOURCES_AND_FEED_TWAP_LEN,
);
assert.equal(refreshOrcaMeteoraDlmmAndTwap.data[0], 45);
assert.equal(
  refreshOrcaMeteoraDlmmAndTwap.data[0],
  REFRESH_ORCA_METEORA_DLMM_SOURCES_AND_FEED_TWAP_TAG,
);
assert.equal(refreshOrcaMeteoraDlmmAndTwap.data[33], 0);
assert.equal(refreshOrcaMeteoraDlmmAndTwap.data[126], 1);
assert.equal(refreshOrcaMeteoraDlmmAndTwap.data.readBigUInt64LE(54), 99n);
assert.equal(refreshOrcaMeteoraDlmmAndTwap.data.readBigUInt64LE(147), 98n);
assert.equal(
  refreshOrcaMeteoraDlmmAndTwap.data.readUInt16LE(219),
  TEST_TWAP_VERSION,
);
const expectedOrcaMeteoraDlmmKeys: Array<{
  pubkey: PublicKey;
  isSigner: boolean;
  isWritable: boolean;
}> = [
  { pubkey: payer.publicKey, isSigner: true, isWritable: true },
  { pubkey: feedTwap, isSigner: false, isWritable: true },
  { pubkey: feedConfig, isSigner: false, isWritable: false },
  { pubkey: sourcingPlan, isSigner: false, isWritable: false },
  { pubkey: sourceRing, isSigner: false, isWritable: true },
  { pubkey: sourceConfig, isSigner: false, isWritable: false },
  { pubkey: orcaBaseVault, isSigner: false, isWritable: false },
  { pubkey: orcaQuoteVault, isSigner: false, isWritable: false },
  { pubkey: orcaWhirlpool, isSigner: false, isWritable: false },
  {
    pubkey: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
    isSigner: false,
    isWritable: false,
  },
  { pubkey: sourceRing1, isSigner: false, isWritable: true },
  { pubkey: sourceConfig1, isSigner: false, isWritable: false },
  { pubkey: meteoraBaseVault, isSigner: false, isWritable: false },
  { pubkey: meteoraQuoteVault, isSigner: false, isWritable: false },
  { pubkey: meteoraLbPair, isSigner: false, isWritable: false },
  { pubkey: meteoraActiveBinArray, isSigner: false, isWritable: false },
  { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
];
assert.equal(
  refreshOrcaMeteoraDlmmAndTwap.keys.length,
  expectedOrcaMeteoraDlmmKeys.length,
);
for (const [index, expected] of expectedOrcaMeteoraDlmmKeys.entries()) {
  assert.equal(
    refreshOrcaMeteoraDlmmAndTwap.keys[index].pubkey.equals(expected.pubkey),
    true,
  );
  assert.equal(
    refreshOrcaMeteoraDlmmAndTwap.keys[index].isSigner,
    expected.isSigner,
  );
  assert.equal(
    refreshOrcaMeteoraDlmmAndTwap.keys[index].isWritable,
    expected.isWritable,
  );
}
assert.throws(
  () =>
    createRefreshOrcaMeteoraDlmmSourcesAndFeedTwapInstruction({
      payer: payer.publicKey,
      feedTwap,
      feedConfig,
      sourcingPlan,
      orcaSourceRing: sourceRing1,
      orcaSourceConfig: sourceConfig1,
      orcaBaseVault,
      orcaQuoteVault,
      orcaWhirlpool,
      orcaWhirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
      meteoraSourceRing: sourceRing,
      meteoraSourceConfig: sourceConfig,
      meteoraBaseVault,
      meteoraQuoteVault,
      meteoraLbPair,
      meteoraActiveBinArray,
      refreshes: [cpmmRefreshArgs(1, 99n), cpmmRefreshArgs(0, 98n)],
      policy: defaultTestRefreshTwapPolicy(),
    }),
  /InvalidRefreshOrcaMeteoraDlmmSourcesOrder/,
);
const refreshOrcaMeteoraRaydiumClmmAndTwap =
  createRefreshOrcaMeteoraRaydiumClmmSourcesAndFeedTwapInstruction({
    payer: payer.publicKey,
    feedTwap,
    feedConfig,
    sourcingPlan,
    orcaSourceRing: sourceRing,
    orcaSourceConfig: sourceConfig,
    orcaBaseVault,
    orcaQuoteVault,
    orcaWhirlpool,
    orcaWhirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
    meteoraSourceRing: sourceRing1,
    meteoraSourceConfig: sourceConfig1,
    meteoraBaseVault,
    meteoraQuoteVault,
    meteoraLbPair,
    meteoraActiveBinArray,
    raydiumClmmSourceRing: sourceRing2,
    raydiumClmmSourceConfig: sourceConfig2,
    raydiumClmmBaseVault,
    raydiumClmmQuoteVault,
    raydiumClmmPool,
    raydiumClmmAmmConfig,
    refreshes: [
      cpmmRefreshArgs(0, 99n),
      cpmmRefreshArgs(1, 98n),
      cpmmRefreshArgs(2, 97n),
    ],
    policy: defaultTestRefreshTwapPolicy(),
  });
assert.equal(
  REFRESH_ORCA_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN,
  REFRESH_SOURCE_RING_FROM_ORCA_WHIRLPOOL_LEN +
    REFRESH_SOURCE_RING_FROM_METEORA_DLMM_LEN +
    REFRESH_SOURCE_RING_FROM_RAYDIUM_CLMM_LEN +
    REFRESH_TWAP_POLICY_LEN,
);
assert.equal(refreshOrcaMeteoraRaydiumClmmAndTwap.data.length, 333);
assert.equal(
  refreshOrcaMeteoraRaydiumClmmAndTwap.data.length,
  1 + REFRESH_ORCA_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_LEN,
);
assert.equal(refreshOrcaMeteoraRaydiumClmmAndTwap.data[0], 42);
assert.equal(
  refreshOrcaMeteoraRaydiumClmmAndTwap.data[0],
  REFRESH_ORCA_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_TAG,
);
assert.equal(refreshOrcaMeteoraRaydiumClmmAndTwap.data[33], 0);
assert.equal(refreshOrcaMeteoraRaydiumClmmAndTwap.data[126], 1);
assert.equal(refreshOrcaMeteoraRaydiumClmmAndTwap.data[219], 2);
assert.equal(refreshOrcaMeteoraRaydiumClmmAndTwap.data.readBigUInt64LE(54), 99n);
assert.equal(refreshOrcaMeteoraRaydiumClmmAndTwap.data.readBigUInt64LE(147), 98n);
assert.equal(refreshOrcaMeteoraRaydiumClmmAndTwap.data.readBigUInt64LE(240), 97n);
assert.equal(
  refreshOrcaMeteoraRaydiumClmmAndTwap.data.readUInt16LE(312),
  TEST_TWAP_VERSION,
);
const expectedOrcaMeteoraRaydiumClmmKeys: Array<{
  pubkey: PublicKey;
  isSigner: boolean;
  isWritable: boolean;
}> = [
  { pubkey: payer.publicKey, isSigner: true, isWritable: true },
  { pubkey: feedTwap, isSigner: false, isWritable: true },
  { pubkey: feedConfig, isSigner: false, isWritable: false },
  { pubkey: sourcingPlan, isSigner: false, isWritable: false },
  { pubkey: sourceRing, isSigner: false, isWritable: true },
  { pubkey: sourceConfig, isSigner: false, isWritable: false },
  { pubkey: orcaBaseVault, isSigner: false, isWritable: false },
  { pubkey: orcaQuoteVault, isSigner: false, isWritable: false },
  { pubkey: orcaWhirlpool, isSigner: false, isWritable: false },
  {
    pubkey: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
    isSigner: false,
    isWritable: false,
  },
  { pubkey: sourceRing1, isSigner: false, isWritable: true },
  { pubkey: sourceConfig1, isSigner: false, isWritable: false },
  { pubkey: meteoraBaseVault, isSigner: false, isWritable: false },
  { pubkey: meteoraQuoteVault, isSigner: false, isWritable: false },
  { pubkey: meteoraLbPair, isSigner: false, isWritable: false },
  { pubkey: meteoraActiveBinArray, isSigner: false, isWritable: false },
  { pubkey: sourceRing2, isSigner: false, isWritable: true },
  { pubkey: sourceConfig2, isSigner: false, isWritable: false },
  { pubkey: raydiumClmmBaseVault, isSigner: false, isWritable: false },
  { pubkey: raydiumClmmQuoteVault, isSigner: false, isWritable: false },
  { pubkey: raydiumClmmPool, isSigner: false, isWritable: false },
  { pubkey: raydiumClmmAmmConfig, isSigner: false, isWritable: false },
  { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
];
assert.equal(
  refreshOrcaMeteoraRaydiumClmmAndTwap.keys.length,
  expectedOrcaMeteoraRaydiumClmmKeys.length,
);
for (const [index, expected] of expectedOrcaMeteoraRaydiumClmmKeys.entries()) {
  assert.equal(
    refreshOrcaMeteoraRaydiumClmmAndTwap.keys[index].pubkey.equals(
      expected.pubkey,
    ),
    true,
  );
  assert.equal(
    refreshOrcaMeteoraRaydiumClmmAndTwap.keys[index].isSigner,
    expected.isSigner,
  );
  assert.equal(
    refreshOrcaMeteoraRaydiumClmmAndTwap.keys[index].isWritable,
    expected.isWritable,
  );
}
const initOrcaMeteoraRaydiumClmmAndTwap =
  createRefreshOrcaMeteoraRaydiumClmmSourcesAndFeedTwapInstruction({
    payer: payer.publicKey,
    feedTwap,
    feedConfig,
    sourcingPlan,
    orcaSourceRing: sourceRing,
    orcaSourceConfig: sourceConfig,
    orcaBaseVault,
    orcaQuoteVault,
    orcaWhirlpool,
    orcaWhirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
    meteoraSourceRing: sourceRing1,
    meteoraSourceConfig: sourceConfig1,
    meteoraBaseVault,
    meteoraQuoteVault,
    meteoraLbPair,
    meteoraActiveBinArray,
    raydiumClmmSourceRing: sourceRing2,
    raydiumClmmSourceConfig: sourceConfig2,
    raydiumClmmBaseVault,
    raydiumClmmQuoteVault,
    raydiumClmmPool,
    raydiumClmmAmmConfig,
    refreshes: [
      cpmmRefreshArgs(0, 99n),
      cpmmRefreshArgs(1, 98n),
      cpmmRefreshArgs(2, 97n),
    ],
    policy: {
      ...defaultTestRefreshTwapPolicy(),
      expectedPrevRevision: 0n,
      expectedNewRevision: 1n,
    },
  });
assert.equal(initOrcaMeteoraRaydiumClmmAndTwap.data.length, 333);
assert.equal(initOrcaMeteoraRaydiumClmmAndTwap.data.readBigUInt64LE(317), 0n);
assert.equal(initOrcaMeteoraRaydiumClmmAndTwap.data.readBigUInt64LE(325), 1n);
assert.throws(
  () =>
    createRefreshOrcaMeteoraRaydiumClmmSourcesAndFeedTwapInstruction({
      payer: payer.publicKey,
      feedTwap,
      feedConfig,
      sourcingPlan,
      orcaSourceRing: sourceRing1,
      orcaSourceConfig: sourceConfig1,
      orcaBaseVault,
      orcaQuoteVault,
      orcaWhirlpool,
      orcaWhirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
      meteoraSourceRing: sourceRing,
      meteoraSourceConfig: sourceConfig,
      meteoraBaseVault,
      meteoraQuoteVault,
      meteoraLbPair,
      meteoraActiveBinArray,
      raydiumClmmSourceRing: sourceRing2,
      raydiumClmmSourceConfig: sourceConfig2,
      raydiumClmmBaseVault,
      raydiumClmmQuoteVault,
      raydiumClmmPool,
      raydiumClmmAmmConfig,
      refreshes: [
        cpmmRefreshArgs(1, 99n),
        cpmmRefreshArgs(0, 98n),
        cpmmRefreshArgs(2, 97n),
      ],
      policy: defaultTestRefreshTwapPolicy(),
    }),
  /InvalidRefreshOrcaMeteoraRaydiumClmmSourcesOrder/,
);

const atomicNonCpmmSources = {
  orcaWhirlpool: {
    sourceRing,
    sourceConfig,
    baseVault: orcaBaseVault,
    quoteVault: orcaQuoteVault,
    whirlpool: orcaWhirlpool,
    whirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
  },
  meteoraDlmm: {
    sourceRing: sourceRing1,
    sourceConfig: sourceConfig1,
    baseVault: meteoraBaseVault,
    quoteVault: meteoraQuoteVault,
    lbPair: meteoraLbPair,
    activeBinArray: meteoraActiveBinArray,
  },
  raydiumClmm: {
    sourceRing: sourceRing2,
    sourceConfig: sourceConfig2,
    baseVault: raydiumClmmBaseVault,
    quoteVault: raydiumClmmQuoteVault,
    pool: raydiumClmmPool,
    ammConfig: raydiumClmmAmmConfig,
  },
  openBook: {
    sourceRing: sourceRing3,
    sourceConfig: sourceConfig3,
    market: new PublicKey(new Uint8Array(32).fill(91)),
    bids: new PublicKey(new Uint8Array(32).fill(92)),
    asks: new PublicKey(new Uint8Array(32).fill(93)),
    eventHeap: new PublicKey(new Uint8Array(32).fill(94)),
  },
};
const atomicNonCpmmRefreshes = {
  "orca-whirlpool": cpmmRefreshArgs(0, 99n),
  "meteora-dlmm": cpmmRefreshArgs(1, 98n),
  "raydium-clmm": cpmmRefreshArgs(2, 97n),
};
assert.equal(
  atomicNonCpmmSourceSetKey(["raydium-clmm", "orca-whirlpool"]),
  "orca-whirlpool+raydium-clmm",
);
assert.throws(
  () => atomicNonCpmmSourceSetKey(["openbook" as never]),
  /UnsupportedAtomicNonCpmmSourceFamily/,
);
assert.throws(
  () => atomicNonCpmmSourceSetKey(["orca-whirlpool", "orca-whirlpool"]),
  /DuplicateAtomicNonCpmmSourceFamily/,
);
assert.throws(
  () => atomicNonCpmmCanonicalSourceSetKey(["openbook" as never, "orca-whirlpool"]),
  /UnsupportedAtomicNonCpmmSourceFamily/,
);
assert.equal(ALL_ATOMIC_NON_CPMM_SOURCE_SETS.length, 7);
assert.deepEqual(PRODUCTION_PRIORITY_ATOMIC_NON_CPMM_SOURCE_SETS, [
  "orca-whirlpool",
  "meteora-dlmm",
  "raydium-clmm",
  "orca-whirlpool+raydium-clmm",
  "meteora-dlmm+raydium-clmm",
  "orca-whirlpool+meteora-dlmm",
  "orca-whirlpool+meteora-dlmm+raydium-clmm",
]);
assert.deepEqual(SUPPORT_ONLY_ATOMIC_NON_CPMM_SOURCE_SETS, []);
const productionPriorityAtomicNonCpmmResolutions =
  PRODUCTION_PRIORITY_ATOMIC_NON_CPMM_SOURCE_SETS.map((sourceSetKey) =>
    resolveAtomicNonCpmmSourceSetExecution(
      sourceSetKey.split("+") as AtomicNonCpmmSourceFamily[],
    ),
  );
assert.equal(
  productionPriorityAtomicNonCpmmResolutions.every(
    (resolution) =>
      resolution.supported &&
      resolution.productionPriority &&
      !resolution.supportOnly &&
      resolution.sourcePriority === "production-priority",
  ),
  true,
);
const builtAtomicNonCpmmTriple = buildAtomicNonCpmmSourceSetInstruction({
  sourceFamilies: ["raydium-clmm", "orca-whirlpool", "meteora-dlmm"],
  payer: payer.publicKey,
  feedTwap,
  feedConfig,
  sourcingPlan,
  sources: atomicNonCpmmSources,
  refreshes: atomicNonCpmmRefreshes,
  policy: defaultTestRefreshTwapPolicy(),
});
assert.equal(
  builtAtomicNonCpmmTriple.sourceSetKey,
  "orca-whirlpool+meteora-dlmm+raydium-clmm",
);
assert.equal(
  builtAtomicNonCpmmTriple.instruction.data[0],
  REFRESH_ORCA_METEORA_RAYDIUM_CLMM_SOURCES_AND_FEED_TWAP_TAG,
);
assert.equal(builtAtomicNonCpmmTriple.instruction.keys.length, 23);
const atomicNonCpmmConsumerInstruction = new TransactionInstruction({
  programId: new PublicKey(new Uint8Array(32).fill(250)),
  keys: Array.from({ length: 8 }, (_, index) => ({
    pubkey: new PublicKey(new Uint8Array(32).fill(160 + index)),
    isSigner: false,
    isWritable: index < 2,
  })),
  data: Buffer.alloc(16, 7),
});
const atomicNonCpmmProfiles = SUPPORTED_ATOMIC_NON_CPMM_SOURCE_SETS.map(
  (sourceSetKey, index) =>
    profileAtomicNonCpmmSourceSet({
      sourceFamilies: sourceSetKey.split("+") as AtomicNonCpmmSourceFamily[],
      payer: payer.publicKey,
      feedTwap,
      feedConfig,
      sourcingPlan,
      sources: atomicNonCpmmSources,
      refreshes: atomicNonCpmmRefreshes,
      policy: defaultTestRefreshTwapPolicy(),
      consumerInstruction: atomicNonCpmmConsumerInstruction,
      lookupTableKey: new PublicKey(new Uint8Array(32).fill(230 + index * 2)),
      lookupTableAuthority: new PublicKey(
        new Uint8Array(32).fill(231 + index * 2),
      ),
    }),
);
assert.equal(atomicNonCpmmProfiles.length, 7);
assert.deepEqual(
  atomicNonCpmmProfiles.map((profile) => profile.sourceSetKey),
  [...SUPPORTED_ATOMIC_NON_CPMM_SOURCE_SETS],
);
for (const profile of atomicNonCpmmProfiles) {
  assert.equal(profile.instructionSummaries.length, 2);
  assert.equal(profile.v0WithAlt.fits, true);
  assert.equal(profile.v0WithAlt.error, null);
  assert.notEqual(profile.v0WithAlt.bytes, null);
  assert.equal(profile.v0WithAlt.lookupTableCount, 1);
  assert.equal(profile.v0WithAlt.loadedAddressCount! > 0, true);
  assert.equal(profile.altAddressCount > 0, true);
}
const atomicNonCpmmTripleProfile = atomicNonCpmmProfiles.find(
  (profile) =>
    profile.sourceSetKey === "orca-whirlpool+meteora-dlmm+raydium-clmm",
);
assert.notEqual(atomicNonCpmmTripleProfile, undefined);
assert.equal(atomicNonCpmmTripleProfile!.instructionSummaries[0].dataBytes, 333);
assert.equal(atomicNonCpmmTripleProfile!.v0WithAlt.fits, true);
const refreshTwoCpmmAndTwap = createRefreshTwoCpmmSourcesAndFeedTwapInstruction({
  payer: payer.publicKey,
  feedTwap,
  feedConfig,
  sourcingPlan,
  sourceRing0: sourceRing,
  sourceConfig0: sourceConfig,
  baseVault0: new PublicKey(new Uint8Array(32).fill(22)),
  quoteVault0: new PublicKey(new Uint8Array(32).fill(23)),
  poolOrMarket0: new PublicKey(new Uint8Array(32).fill(21)),
  ammConfig0: new PublicKey(new Uint8Array(32).fill(24)),
  sourceRing1,
  sourceConfig1,
  baseVault1: new PublicKey(new Uint8Array(32).fill(32)),
  quoteVault1: new PublicKey(new Uint8Array(32).fill(33)),
  poolOrMarket1: new PublicKey(new Uint8Array(32).fill(31)),
  ammConfig1: new PublicKey(new Uint8Array(32).fill(34)),
  refreshes: [
    {
      feedId: TEST_FEED_ID,
      sourceIndex: 0,
      ringVersion: TEST_RING_VERSION,
      minSlotGap: 0,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 99n,
      expectedPlanHash: TEST_PLAN_HASH,
    },
    {
      feedId: TEST_FEED_ID,
      sourceIndex: 1,
      ringVersion: TEST_RING_VERSION,
      minSlotGap: 0,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 98n,
      expectedPlanHash: TEST_PLAN_HASH,
    },
  ],
  policy: defaultTestRefreshTwapPolicy(),
});
assert.equal(refreshTwoCpmmAndTwap.data.length, 240);
assert.equal(refreshTwoCpmmAndTwap.data[0], 25);
assert.equal(refreshTwoCpmmAndTwap.data[33], 0);
assert.equal(refreshTwoCpmmAndTwap.data[126], 1);
assert.equal(refreshTwoCpmmAndTwap.data.readBigUInt64LE(54), 99n);
assert.equal(refreshTwoCpmmAndTwap.data.readBigUInt64LE(147), 98n);
assert.equal(refreshTwoCpmmAndTwap.data.readUInt16LE(219), TEST_TWAP_VERSION);
assert.equal(refreshTwoCpmmAndTwap.keys.length, 17);
assert.equal(refreshTwoCpmmAndTwap.keys[0].isSigner, true);
assert.equal(refreshTwoCpmmAndTwap.keys[0].isWritable, true);
assert.equal(refreshTwoCpmmAndTwap.keys[1].pubkey.equals(feedTwap), true);
assert.equal(refreshTwoCpmmAndTwap.keys[1].isWritable, true);
assert.equal(refreshTwoCpmmAndTwap.keys[4].pubkey.equals(sourceRing), true);
assert.equal(refreshTwoCpmmAndTwap.keys[4].isWritable, true);
assert.equal(refreshTwoCpmmAndTwap.keys[9].pubkey.equals(new PublicKey(new Uint8Array(32).fill(24))), true);
assert.equal(refreshTwoCpmmAndTwap.keys[9].isWritable, false);
assert.equal(refreshTwoCpmmAndTwap.keys[10].pubkey.equals(sourceRing1), true);
assert.equal(refreshTwoCpmmAndTwap.keys[10].isWritable, true);
assert.equal(refreshTwoCpmmAndTwap.keys[15].pubkey.equals(new PublicKey(new Uint8Array(32).fill(34))), true);
assert.equal(refreshTwoCpmmAndTwap.keys[15].isWritable, false);
assert.equal(refreshTwoCpmmAndTwap.keys[16].pubkey.equals(SystemProgram.programId), true);
assert.throws(
  () =>
    createRefreshTwoCpmmSourcesAndFeedTwapInstruction({
      payer: payer.publicKey,
      feedTwap,
      feedConfig,
      sourcingPlan,
      sourceRing0: sourceRing1,
      sourceConfig0: sourceConfig1,
      baseVault0: new PublicKey(new Uint8Array(32).fill(32)),
      quoteVault0: new PublicKey(new Uint8Array(32).fill(33)),
      poolOrMarket0: new PublicKey(new Uint8Array(32).fill(31)),
      ammConfig0: new PublicKey(new Uint8Array(32).fill(34)),
      sourceRing1: sourceRing,
      sourceConfig1: sourceConfig,
      baseVault1: new PublicKey(new Uint8Array(32).fill(22)),
      quoteVault1: new PublicKey(new Uint8Array(32).fill(23)),
      poolOrMarket1: new PublicKey(new Uint8Array(32).fill(21)),
      ammConfig1: new PublicKey(new Uint8Array(32).fill(24)),
      refreshes: [
        {
          feedId: TEST_FEED_ID,
          sourceIndex: 1,
          ringVersion: TEST_RING_VERSION,
          minSlotGap: 0,
          expectedSourceConfigRevision: 1n,
          expectedSourceSetRevision: 1n,
          expectedPrevNewestSlot: 98n,
          expectedPlanHash: TEST_PLAN_HASH,
        },
        {
          feedId: TEST_FEED_ID,
          sourceIndex: 0,
          ringVersion: TEST_RING_VERSION,
          minSlotGap: 0,
          expectedSourceConfigRevision: 1n,
          expectedSourceSetRevision: 1n,
          expectedPrevNewestSlot: 99n,
          expectedPlanHash: TEST_PLAN_HASH,
        },
      ],
      policy: defaultTestRefreshTwapPolicy(),
    }),
  /InvalidRefreshTwoCpmmSourcesOrder/,
);

const refreshThreeCpmmAndTwap = createRefreshThreeCpmmSourcesAndFeedTwapInstruction({
  payer: payer.publicKey,
  feedTwap,
  feedConfig,
  sourcingPlan,
  sourceRing0: sourceRing,
  sourceConfig0: sourceConfig,
  baseVault0: new PublicKey(new Uint8Array(32).fill(22)),
  quoteVault0: new PublicKey(new Uint8Array(32).fill(23)),
  poolOrMarket0: new PublicKey(new Uint8Array(32).fill(21)),
  ammConfig0: new PublicKey(new Uint8Array(32).fill(24)),
  sourceRing1,
  sourceConfig1,
  baseVault1: new PublicKey(new Uint8Array(32).fill(32)),
  quoteVault1: new PublicKey(new Uint8Array(32).fill(33)),
  poolOrMarket1: new PublicKey(new Uint8Array(32).fill(31)),
  ammConfig1: new PublicKey(new Uint8Array(32).fill(34)),
  sourceRing2,
  sourceConfig2,
  baseVault2: new PublicKey(new Uint8Array(32).fill(42)),
  quoteVault2: new PublicKey(new Uint8Array(32).fill(43)),
  poolOrMarket2: new PublicKey(new Uint8Array(32).fill(41)),
  ammConfig2: new PublicKey(new Uint8Array(32).fill(44)),
  refreshes: [
    {
      feedId: TEST_FEED_ID,
      sourceIndex: 0,
      ringVersion: TEST_RING_VERSION,
      minSlotGap: 0,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 99n,
      expectedPlanHash: TEST_PLAN_HASH,
    },
    {
      feedId: TEST_FEED_ID,
      sourceIndex: 1,
      ringVersion: TEST_RING_VERSION,
      minSlotGap: 0,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 98n,
      expectedPlanHash: TEST_PLAN_HASH,
    },
    {
      feedId: TEST_FEED_ID,
      sourceIndex: 2,
      ringVersion: TEST_RING_VERSION,
      minSlotGap: 0,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 97n,
      expectedPlanHash: TEST_PLAN_HASH,
    },
  ],
  policy: defaultTestRefreshTwapPolicy(),
});
assert.equal(refreshThreeCpmmAndTwap.data.length, 333);
assert.equal(refreshThreeCpmmAndTwap.data[0], 29);
assert.equal(refreshThreeCpmmAndTwap.data[33], 0);
assert.equal(refreshThreeCpmmAndTwap.data[126], 1);
assert.equal(refreshThreeCpmmAndTwap.data[219], 2);
assert.equal(refreshThreeCpmmAndTwap.data.readBigUInt64LE(54), 99n);
assert.equal(refreshThreeCpmmAndTwap.data.readBigUInt64LE(147), 98n);
assert.equal(refreshThreeCpmmAndTwap.data.readBigUInt64LE(240), 97n);
assert.equal(refreshThreeCpmmAndTwap.data.readUInt16LE(312), TEST_TWAP_VERSION);
assert.equal(refreshThreeCpmmAndTwap.keys.length, 23);
assert.equal(refreshThreeCpmmAndTwap.keys[0].isSigner, true);
assert.equal(refreshThreeCpmmAndTwap.keys[0].isWritable, true);
assert.equal(refreshThreeCpmmAndTwap.keys[1].pubkey.equals(feedTwap), true);
assert.equal(refreshThreeCpmmAndTwap.keys[1].isWritable, true);
assert.equal(refreshThreeCpmmAndTwap.keys[4].pubkey.equals(sourceRing), true);
assert.equal(refreshThreeCpmmAndTwap.keys[4].isWritable, true);
assert.equal(refreshThreeCpmmAndTwap.keys[10].pubkey.equals(sourceRing1), true);
assert.equal(refreshThreeCpmmAndTwap.keys[10].isWritable, true);
assert.equal(refreshThreeCpmmAndTwap.keys[16].pubkey.equals(sourceRing2), true);
assert.equal(refreshThreeCpmmAndTwap.keys[16].isWritable, true);
assert.equal(refreshThreeCpmmAndTwap.keys[22].pubkey.equals(SystemProgram.programId), true);
assert.throws(
  () =>
    createRefreshThreeCpmmSourcesAndFeedTwapInstruction({
      payer: payer.publicKey,
      feedTwap,
      feedConfig,
      sourcingPlan,
      sourceRing0: sourceRing,
      sourceConfig0: sourceConfig,
      baseVault0: new PublicKey(new Uint8Array(32).fill(22)),
      quoteVault0: new PublicKey(new Uint8Array(32).fill(23)),
      poolOrMarket0: new PublicKey(new Uint8Array(32).fill(21)),
      ammConfig0: new PublicKey(new Uint8Array(32).fill(24)),
      sourceRing1: sourceRing2,
      sourceConfig1: sourceConfig2,
      baseVault1: new PublicKey(new Uint8Array(32).fill(42)),
      quoteVault1: new PublicKey(new Uint8Array(32).fill(43)),
      poolOrMarket1: new PublicKey(new Uint8Array(32).fill(41)),
      ammConfig1: new PublicKey(new Uint8Array(32).fill(44)),
      sourceRing2: sourceRing1,
      sourceConfig2: sourceConfig1,
      baseVault2: new PublicKey(new Uint8Array(32).fill(32)),
      quoteVault2: new PublicKey(new Uint8Array(32).fill(33)),
      poolOrMarket2: new PublicKey(new Uint8Array(32).fill(31)),
      ammConfig2: new PublicKey(new Uint8Array(32).fill(34)),
      refreshes: [
        {
          feedId: TEST_FEED_ID,
          sourceIndex: 0,
          ringVersion: TEST_RING_VERSION,
          minSlotGap: 0,
          expectedSourceConfigRevision: 1n,
          expectedSourceSetRevision: 1n,
          expectedPrevNewestSlot: 99n,
          expectedPlanHash: TEST_PLAN_HASH,
        },
        {
          feedId: TEST_FEED_ID,
          sourceIndex: 2,
          ringVersion: TEST_RING_VERSION,
          minSlotGap: 0,
          expectedSourceConfigRevision: 1n,
          expectedSourceSetRevision: 1n,
          expectedPrevNewestSlot: 97n,
          expectedPlanHash: TEST_PLAN_HASH,
        },
        {
          feedId: TEST_FEED_ID,
          sourceIndex: 1,
          ringVersion: TEST_RING_VERSION,
          minSlotGap: 0,
          expectedSourceConfigRevision: 1n,
          expectedSourceSetRevision: 1n,
          expectedPrevNewestSlot: 98n,
          expectedPlanHash: TEST_PLAN_HASH,
        },
      ],
      policy: defaultTestRefreshTwapPolicy(),
    }),
  /InvalidRefreshThreeCpmmSourcesOrder/,
);

const refreshFourCpmmAndTwap = createRefreshFourCpmmSourcesAndFeedTwapInstruction({
  payer: payer.publicKey,
  feedTwap,
  feedConfig,
  sourcingPlan,
  sourceRing0: sourceRing,
  sourceConfig0: sourceConfig,
  baseVault0: new PublicKey(new Uint8Array(32).fill(22)),
  quoteVault0: new PublicKey(new Uint8Array(32).fill(23)),
  poolOrMarket0: new PublicKey(new Uint8Array(32).fill(21)),
  ammConfig0: new PublicKey(new Uint8Array(32).fill(24)),
  sourceRing1,
  sourceConfig1,
  baseVault1: new PublicKey(new Uint8Array(32).fill(32)),
  quoteVault1: new PublicKey(new Uint8Array(32).fill(33)),
  poolOrMarket1: new PublicKey(new Uint8Array(32).fill(31)),
  ammConfig1: new PublicKey(new Uint8Array(32).fill(34)),
  sourceRing2,
  sourceConfig2,
  baseVault2: new PublicKey(new Uint8Array(32).fill(42)),
  quoteVault2: new PublicKey(new Uint8Array(32).fill(43)),
  poolOrMarket2: new PublicKey(new Uint8Array(32).fill(41)),
  ammConfig2: new PublicKey(new Uint8Array(32).fill(44)),
  sourceRing3,
  sourceConfig3,
  baseVault3: new PublicKey(new Uint8Array(32).fill(52)),
  quoteVault3: new PublicKey(new Uint8Array(32).fill(53)),
  poolOrMarket3: new PublicKey(new Uint8Array(32).fill(51)),
  ammConfig3: new PublicKey(new Uint8Array(32).fill(54)),
  refreshes: [
    {
      feedId: TEST_FEED_ID,
      sourceIndex: 0,
      ringVersion: TEST_RING_VERSION,
      minSlotGap: 0,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 99n,
      expectedPlanHash: TEST_PLAN_HASH,
    },
    {
      feedId: TEST_FEED_ID,
      sourceIndex: 1,
      ringVersion: TEST_RING_VERSION,
      minSlotGap: 0,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 98n,
      expectedPlanHash: TEST_PLAN_HASH,
    },
    {
      feedId: TEST_FEED_ID,
      sourceIndex: 2,
      ringVersion: TEST_RING_VERSION,
      minSlotGap: 0,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 97n,
      expectedPlanHash: TEST_PLAN_HASH,
    },
    {
      feedId: TEST_FEED_ID,
      sourceIndex: 3,
      ringVersion: TEST_RING_VERSION,
      minSlotGap: 0,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 96n,
      expectedPlanHash: TEST_PLAN_HASH,
    },
  ],
  policy: defaultTestRefreshTwapPolicy(),
});
assert.equal(refreshFourCpmmAndTwap.data.length, 426);
assert.equal(refreshFourCpmmAndTwap.data[0], 30);
assert.equal(refreshFourCpmmAndTwap.data[33], 0);
assert.equal(refreshFourCpmmAndTwap.data[126], 1);
assert.equal(refreshFourCpmmAndTwap.data[219], 2);
assert.equal(refreshFourCpmmAndTwap.data[312], 3);
assert.equal(refreshFourCpmmAndTwap.data.readBigUInt64LE(54), 99n);
assert.equal(refreshFourCpmmAndTwap.data.readBigUInt64LE(147), 98n);
assert.equal(refreshFourCpmmAndTwap.data.readBigUInt64LE(240), 97n);
assert.equal(refreshFourCpmmAndTwap.data.readBigUInt64LE(333), 96n);
assert.equal(refreshFourCpmmAndTwap.data.readUInt16LE(405), TEST_TWAP_VERSION);
assert.equal(refreshFourCpmmAndTwap.keys.length, 29);
assert.equal(refreshFourCpmmAndTwap.keys[0].isSigner, true);
assert.equal(refreshFourCpmmAndTwap.keys[0].isWritable, true);
assert.equal(refreshFourCpmmAndTwap.keys[1].pubkey.equals(feedTwap), true);
assert.equal(refreshFourCpmmAndTwap.keys[1].isWritable, true);
assert.equal(refreshFourCpmmAndTwap.keys[4].pubkey.equals(sourceRing), true);
assert.equal(refreshFourCpmmAndTwap.keys[4].isWritable, true);
assert.equal(refreshFourCpmmAndTwap.keys[10].pubkey.equals(sourceRing1), true);
assert.equal(refreshFourCpmmAndTwap.keys[10].isWritable, true);
assert.equal(refreshFourCpmmAndTwap.keys[16].pubkey.equals(sourceRing2), true);
assert.equal(refreshFourCpmmAndTwap.keys[16].isWritable, true);
assert.equal(refreshFourCpmmAndTwap.keys[22].pubkey.equals(sourceRing3), true);
assert.equal(refreshFourCpmmAndTwap.keys[22].isWritable, true);
assert.equal(refreshFourCpmmAndTwap.keys[28].pubkey.equals(SystemProgram.programId), true);
assert.throws(
  () =>
    createRefreshFourCpmmSourcesAndFeedTwapInstruction({
      payer: payer.publicKey,
      feedTwap,
      feedConfig,
      sourcingPlan,
      sourceRing0: sourceRing,
      sourceConfig0: sourceConfig,
      baseVault0: new PublicKey(new Uint8Array(32).fill(22)),
      quoteVault0: new PublicKey(new Uint8Array(32).fill(23)),
      poolOrMarket0: new PublicKey(new Uint8Array(32).fill(21)),
      ammConfig0: new PublicKey(new Uint8Array(32).fill(24)),
      sourceRing1,
      sourceConfig1,
      baseVault1: new PublicKey(new Uint8Array(32).fill(32)),
      quoteVault1: new PublicKey(new Uint8Array(32).fill(33)),
      poolOrMarket1: new PublicKey(new Uint8Array(32).fill(31)),
      ammConfig1: new PublicKey(new Uint8Array(32).fill(34)),
      sourceRing2: sourceRing3,
      sourceConfig2: sourceConfig3,
      baseVault2: new PublicKey(new Uint8Array(32).fill(52)),
      quoteVault2: new PublicKey(new Uint8Array(32).fill(53)),
      poolOrMarket2: new PublicKey(new Uint8Array(32).fill(51)),
      ammConfig2: new PublicKey(new Uint8Array(32).fill(54)),
      sourceRing3: sourceRing2,
      sourceConfig3: sourceConfig2,
      baseVault3: new PublicKey(new Uint8Array(32).fill(42)),
      quoteVault3: new PublicKey(new Uint8Array(32).fill(43)),
      poolOrMarket3: new PublicKey(new Uint8Array(32).fill(41)),
      ammConfig3: new PublicKey(new Uint8Array(32).fill(44)),
      refreshes: [
        {
          feedId: TEST_FEED_ID,
          sourceIndex: 0,
          ringVersion: TEST_RING_VERSION,
          minSlotGap: 0,
          expectedSourceConfigRevision: 1n,
          expectedSourceSetRevision: 1n,
          expectedPrevNewestSlot: 99n,
          expectedPlanHash: TEST_PLAN_HASH,
        },
        {
          feedId: TEST_FEED_ID,
          sourceIndex: 1,
          ringVersion: TEST_RING_VERSION,
          minSlotGap: 0,
          expectedSourceConfigRevision: 1n,
          expectedSourceSetRevision: 1n,
          expectedPrevNewestSlot: 98n,
          expectedPlanHash: TEST_PLAN_HASH,
        },
        {
          feedId: TEST_FEED_ID,
          sourceIndex: 3,
          ringVersion: TEST_RING_VERSION,
          minSlotGap: 0,
          expectedSourceConfigRevision: 1n,
          expectedSourceSetRevision: 1n,
          expectedPrevNewestSlot: 96n,
          expectedPlanHash: TEST_PLAN_HASH,
        },
        {
          feedId: TEST_FEED_ID,
          sourceIndex: 2,
          ringVersion: TEST_RING_VERSION,
          minSlotGap: 0,
          expectedSourceConfigRevision: 1n,
          expectedSourceSetRevision: 1n,
          expectedPrevNewestSlot: 97n,
          expectedPlanHash: TEST_PLAN_HASH,
        },
      ],
      policy: defaultTestRefreshTwapPolicy(),
    }),
  /InvalidRefreshFourCpmmSourcesOrder/,
);

const refreshFiveCpmmAndTwap = createRefreshFiveCpmmSourcesAndFeedTwapInstruction({
  payer: payer.publicKey,
  feedTwap,
  feedConfig,
  sourcingPlan,
  sourceRing0: sourceRing,
  sourceConfig0: sourceConfig,
  baseVault0: new PublicKey(new Uint8Array(32).fill(22)),
  quoteVault0: new PublicKey(new Uint8Array(32).fill(23)),
  poolOrMarket0: new PublicKey(new Uint8Array(32).fill(21)),
  ammConfig0: new PublicKey(new Uint8Array(32).fill(24)),
  sourceRing1,
  sourceConfig1,
  baseVault1: new PublicKey(new Uint8Array(32).fill(32)),
  quoteVault1: new PublicKey(new Uint8Array(32).fill(33)),
  poolOrMarket1: new PublicKey(new Uint8Array(32).fill(31)),
  ammConfig1: new PublicKey(new Uint8Array(32).fill(34)),
  sourceRing2,
  sourceConfig2,
  baseVault2: new PublicKey(new Uint8Array(32).fill(42)),
  quoteVault2: new PublicKey(new Uint8Array(32).fill(43)),
  poolOrMarket2: new PublicKey(new Uint8Array(32).fill(41)),
  ammConfig2: new PublicKey(new Uint8Array(32).fill(44)),
  sourceRing3,
  sourceConfig3,
  baseVault3: new PublicKey(new Uint8Array(32).fill(52)),
  quoteVault3: new PublicKey(new Uint8Array(32).fill(53)),
  poolOrMarket3: new PublicKey(new Uint8Array(32).fill(51)),
  ammConfig3: new PublicKey(new Uint8Array(32).fill(54)),
  sourceRing4,
  sourceConfig4,
  baseVault4: new PublicKey(new Uint8Array(32).fill(62)),
  quoteVault4: new PublicKey(new Uint8Array(32).fill(63)),
  poolOrMarket4: new PublicKey(new Uint8Array(32).fill(61)),
  ammConfig4: new PublicKey(new Uint8Array(32).fill(64)),
  refreshes: [
    cpmmRefreshArgs(0, 99n),
    cpmmRefreshArgs(1, 98n),
    cpmmRefreshArgs(2, 97n),
    cpmmRefreshArgs(3, 96n),
    cpmmRefreshArgs(4, 95n),
  ],
  policy: defaultTestRefreshTwapPolicy(),
});
assert.equal(refreshFiveCpmmAndTwap.data.length, 519);
assert.equal(refreshFiveCpmmAndTwap.data[0], 31);
assert.equal(refreshFiveCpmmAndTwap.data[33], 0);
assert.equal(refreshFiveCpmmAndTwap.data[126], 1);
assert.equal(refreshFiveCpmmAndTwap.data[219], 2);
assert.equal(refreshFiveCpmmAndTwap.data[312], 3);
assert.equal(refreshFiveCpmmAndTwap.data[405], 4);
assert.equal(refreshFiveCpmmAndTwap.data.readBigUInt64LE(54), 99n);
assert.equal(refreshFiveCpmmAndTwap.data.readBigUInt64LE(147), 98n);
assert.equal(refreshFiveCpmmAndTwap.data.readBigUInt64LE(240), 97n);
assert.equal(refreshFiveCpmmAndTwap.data.readBigUInt64LE(333), 96n);
assert.equal(refreshFiveCpmmAndTwap.data.readBigUInt64LE(426), 95n);
assert.equal(refreshFiveCpmmAndTwap.data.readUInt16LE(498), TEST_TWAP_VERSION);
assert.equal(refreshFiveCpmmAndTwap.keys.length, 35);
assert.equal(refreshFiveCpmmAndTwap.keys[0].isSigner, true);
assert.equal(refreshFiveCpmmAndTwap.keys[0].isWritable, true);
assert.equal(refreshFiveCpmmAndTwap.keys[1].pubkey.equals(feedTwap), true);
assert.equal(refreshFiveCpmmAndTwap.keys[1].isWritable, true);
assert.equal(refreshFiveCpmmAndTwap.keys[4].pubkey.equals(sourceRing), true);
assert.equal(refreshFiveCpmmAndTwap.keys[4].isWritable, true);
assert.equal(refreshFiveCpmmAndTwap.keys[10].pubkey.equals(sourceRing1), true);
assert.equal(refreshFiveCpmmAndTwap.keys[10].isWritable, true);
assert.equal(refreshFiveCpmmAndTwap.keys[16].pubkey.equals(sourceRing2), true);
assert.equal(refreshFiveCpmmAndTwap.keys[16].isWritable, true);
assert.equal(refreshFiveCpmmAndTwap.keys[22].pubkey.equals(sourceRing3), true);
assert.equal(refreshFiveCpmmAndTwap.keys[22].isWritable, true);
assert.equal(refreshFiveCpmmAndTwap.keys[28].pubkey.equals(sourceRing4), true);
assert.equal(refreshFiveCpmmAndTwap.keys[28].isWritable, true);
assert.equal(refreshFiveCpmmAndTwap.keys[34].pubkey.equals(SystemProgram.programId), true);
assert.throws(
  () =>
    createRefreshFiveCpmmSourcesAndFeedTwapInstruction({
      payer: payer.publicKey,
      feedTwap,
      feedConfig,
      sourcingPlan,
      sourceRing0: sourceRing,
      sourceConfig0: sourceConfig,
      baseVault0: new PublicKey(new Uint8Array(32).fill(22)),
      quoteVault0: new PublicKey(new Uint8Array(32).fill(23)),
      poolOrMarket0: new PublicKey(new Uint8Array(32).fill(21)),
      ammConfig0: new PublicKey(new Uint8Array(32).fill(24)),
      sourceRing1,
      sourceConfig1,
      baseVault1: new PublicKey(new Uint8Array(32).fill(32)),
      quoteVault1: new PublicKey(new Uint8Array(32).fill(33)),
      poolOrMarket1: new PublicKey(new Uint8Array(32).fill(31)),
      ammConfig1: new PublicKey(new Uint8Array(32).fill(34)),
      sourceRing2,
      sourceConfig2,
      baseVault2: new PublicKey(new Uint8Array(32).fill(42)),
      quoteVault2: new PublicKey(new Uint8Array(32).fill(43)),
      poolOrMarket2: new PublicKey(new Uint8Array(32).fill(41)),
      ammConfig2: new PublicKey(new Uint8Array(32).fill(44)),
      sourceRing3: sourceRing4,
      sourceConfig3: sourceConfig4,
      baseVault3: new PublicKey(new Uint8Array(32).fill(62)),
      quoteVault3: new PublicKey(new Uint8Array(32).fill(63)),
      poolOrMarket3: new PublicKey(new Uint8Array(32).fill(61)),
      ammConfig3: new PublicKey(new Uint8Array(32).fill(64)),
      sourceRing4: sourceRing3,
      sourceConfig4: sourceConfig3,
      baseVault4: new PublicKey(new Uint8Array(32).fill(52)),
      quoteVault4: new PublicKey(new Uint8Array(32).fill(53)),
      poolOrMarket4: new PublicKey(new Uint8Array(32).fill(51)),
      ammConfig4: new PublicKey(new Uint8Array(32).fill(54)),
      refreshes: [
        cpmmRefreshArgs(0, 99n),
        cpmmRefreshArgs(1, 98n),
        cpmmRefreshArgs(2, 97n),
        cpmmRefreshArgs(4, 95n),
        cpmmRefreshArgs(3, 96n),
      ],
      policy: defaultTestRefreshTwapPolicy(),
    }),
  /InvalidRefreshFiveCpmmSourcesOrder/,
);

const cpmmComponentRingSources = [
  {
    sourceRing,
    sourceConfig,
    feedConfig,
    sourcingPlan,
    baseVault: new PublicKey(new Uint8Array(32).fill(22)),
    quoteVault: new PublicKey(new Uint8Array(32).fill(23)),
    poolOrMarket: new PublicKey(new Uint8Array(32).fill(21)),
    refresh: cpmmRefreshArgs(0, 99n),
  },
  {
    sourceRing: sourceRing1,
    sourceConfig: sourceConfig1,
    feedConfig,
    sourcingPlan,
    baseVault: new PublicKey(new Uint8Array(32).fill(32)),
    quoteVault: new PublicKey(new Uint8Array(32).fill(33)),
    poolOrMarket: new PublicKey(new Uint8Array(32).fill(31)),
    refresh: cpmmRefreshArgs(1, 98n),
  },
  {
    sourceRing: sourceRing2,
    sourceConfig: sourceConfig2,
    feedConfig,
    sourcingPlan,
    baseVault: new PublicKey(new Uint8Array(32).fill(42)),
    quoteVault: new PublicKey(new Uint8Array(32).fill(43)),
    poolOrMarket: new PublicKey(new Uint8Array(32).fill(41)),
    refresh: cpmmRefreshArgs(2, 97n),
  },
  {
    sourceRing: sourceRing3,
    sourceConfig: sourceConfig3,
    feedConfig,
    sourcingPlan,
    baseVault: new PublicKey(new Uint8Array(32).fill(52)),
    quoteVault: new PublicKey(new Uint8Array(32).fill(53)),
    poolOrMarket: new PublicKey(new Uint8Array(32).fill(51)),
    refresh: cpmmRefreshArgs(3, 96n),
  },
  {
    sourceRing: sourceRing4,
    sourceConfig: sourceConfig4,
    feedConfig,
    sourcingPlan,
    baseVault: new PublicKey(new Uint8Array(32).fill(62)),
    quoteVault: new PublicKey(new Uint8Array(32).fill(63)),
    poolOrMarket: new PublicKey(new Uint8Array(32).fill(61)),
    refresh: cpmmRefreshArgs(4, 95n),
  },
] as const;

const refreshFiveCpmmComponentRings = createRefreshCpmmComponentSourceRingsInstruction({
  payer: payer.publicKey,
  sources: cpmmComponentRingSources,
});
assert.equal(
  refreshFiveCpmmComponentRings.data.length,
  1 + REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_LEN,
);
assert.equal(
  refreshFiveCpmmComponentRings.data[0],
  REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_TAG,
);
assert.equal(refreshFiveCpmmComponentRings.keys.length, 37);
assert.equal(refreshFiveCpmmComponentRings.keys[0].isSigner, true);
assert.equal(refreshFiveCpmmComponentRings.keys[0].isWritable, true);
assert.equal(refreshFiveCpmmComponentRings.keys[1].pubkey.equals(sourceRing), true);
assert.equal(refreshFiveCpmmComponentRings.keys[1].isWritable, true);
assert.equal(refreshFiveCpmmComponentRings.keys[8].pubkey.equals(sourceRing1), true);
assert.equal(refreshFiveCpmmComponentRings.keys[15].pubkey.equals(sourceRing2), true);
assert.equal(refreshFiveCpmmComponentRings.keys[22].pubkey.equals(sourceRing3), true);
assert.equal(refreshFiveCpmmComponentRings.keys[29].pubkey.equals(sourceRing4), true);
assert.equal(
  refreshFiveCpmmComponentRings.keys[36].pubkey.equals(SystemProgram.programId),
  true,
);
const fusedCpmmComponentRingSources = cpmmComponentRingSources.map((source, index) => ({
  ...source,
  refresh: {
    ...source.refresh,
    feedId: Uint8Array.from({ length: 32 }, () => 90 + index),
  },
}));
const fiveCompositeConfigForFusedRefresh = buildCompositeSumOfPricesConfig({
  creator: TEST_GOVERNANCE_AUTHORITY.toBytes(),
  quoteMint: MIMIR_MAINNET_USDC_MINT.toBytes(),
  cluster: "localnet",
  priceExponent: -6,
  maxSnapshotAgeSlots: 8,
  maxComponentSnapshotAgeSlots: 8,
  maxComponentConfidenceBps: 100,
  maxComponentDispersionBps: 150,
  registryEpoch: 1n,
  configRevision: 1n,
  adminConfigRevisionAtCreation: 9n,
  refreshFeeLamports: 1_000n,
  components: fusedCpmmComponentRingSources.map((source) => ({
    feedId: source.refresh.feedId,
    sourceConfig: source.sourceConfig.toBytes(),
  })),
});
const fiveCompositeFeedIdForFusedRefresh = deriveCompositeFeedId(
  fiveCompositeConfigForFusedRefresh,
);
const decodedFiveCompositeConfigForFusedRefresh = decodeCompositeFeedConfigHeader(
  encodeCompositeFeedConfigHeader(fiveCompositeConfigForFusedRefresh),
);
const [fiveCompositeSnapshotForFusedRefresh] = findCompositeSnapshotPda(
  fiveCompositeFeedIdForFusedRefresh,
);
const [fiveCompositeFeedConfigForFusedRefresh] = findCompositeFeedConfigPda(
  fiveCompositeFeedIdForFusedRefresh,
);
const [fiveCompositeFeeVaultForFusedRefresh] = findFeedFeeVaultPda(
  fiveCompositeFeedIdForFusedRefresh,
);
const refreshFiveCpmmComponentRingsAndComposite =
  createRefreshFiveCpmmComponentSourceRingsAndCompositeSnapshotV1Instruction({
    payer: payer.publicKey,
    config: decodedFiveCompositeConfigForFusedRefresh,
    refresh: {
      compositeFeedId: fiveCompositeFeedIdForFusedRefresh,
      expectedConfigRevision: 1n,
      expectedPrevSnapshotRevision: 0n,
      expectedNewSnapshotRevision: 1n,
      componentCount: 5,
      expectedComponentSourceConfigRevisions: [1n, 1n, 1n, 1n, 1n],
      maxRefreshFeeLamports: 1_000n,
    },
    sources: fusedCpmmComponentRingSources as [
      (typeof fusedCpmmComponentRingSources)[number],
      (typeof fusedCpmmComponentRingSources)[number],
      (typeof fusedCpmmComponentRingSources)[number],
      (typeof fusedCpmmComponentRingSources)[number],
      (typeof fusedCpmmComponentRingSources)[number],
    ],
  });
assert.equal(
  refreshFiveCpmmComponentRingsAndComposite.data.length,
  1 + REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_AND_COMPOSITE_SNAPSHOT_V1_LEN,
);
assert.equal(
  refreshFiveCpmmComponentRingsAndComposite.data[0],
  REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_AND_COMPOSITE_SNAPSHOT_V1_TAG,
);
assert.equal(refreshFiveCpmmComponentRingsAndComposite.keys.length, 40);
assert.equal(
  refreshFiveCpmmComponentRingsAndComposite.keys[1].pubkey.equals(
    fiveCompositeSnapshotForFusedRefresh,
  ),
  true,
);
assert.equal(
  refreshFiveCpmmComponentRingsAndComposite.keys[2].pubkey.equals(
    fiveCompositeFeedConfigForFusedRefresh,
  ),
  true,
);
assert.equal(
  refreshFiveCpmmComponentRingsAndComposite.keys[3].pubkey.equals(
    fiveCompositeFeeVaultForFusedRefresh,
  ),
  true,
);
assert.equal(
  refreshFiveCpmmComponentRingsAndComposite.keys[4].pubkey.equals(
    SystemProgram.programId,
  ),
  true,
);
assert.equal(
  refreshFiveCpmmComponentRingsAndComposite.keys[5].pubkey.equals(sourceRing),
  true,
);
assert.equal(
  refreshFiveCpmmComponentRingsAndComposite.keys[39].pubkey.equals(
    cpmmComponentRingSources[4].poolOrMarket,
  ),
  true,
);
const fusedFiveCompositeRefreshData =
  encodeRefreshFiveCpmmComponentSourceRingsAndCompositeSnapshotV1Data({
    sources: fusedCpmmComponentRingSources as [
      (typeof fusedCpmmComponentRingSources)[number],
      (typeof fusedCpmmComponentRingSources)[number],
      (typeof fusedCpmmComponentRingSources)[number],
      (typeof fusedCpmmComponentRingSources)[number],
      (typeof fusedCpmmComponentRingSources)[number],
    ],
    refresh: {
      compositeFeedId: fiveCompositeFeedIdForFusedRefresh,
      expectedConfigRevision: 1n,
      expectedPrevSnapshotRevision: 0n,
      expectedNewSnapshotRevision: 1n,
      componentCount: 5,
      expectedComponentSourceConfigRevisions: [1n, 1n, 1n, 1n, 1n],
      maxRefreshFeeLamports: 1_000n,
    },
  });
assert.equal(
  Buffer.from(fusedFiveCompositeRefreshData).equals(
    refreshFiveCpmmComponentRingsAndComposite.data,
  ),
  true,
);
assert.throws(
  () =>
    createRefreshFiveCpmmComponentSourceRingsAndCompositeSnapshotV1Instruction({
      payer: payer.publicKey,
      config: decodedFiveCompositeConfigForFusedRefresh,
      refresh: {
        compositeFeedId: fiveCompositeFeedIdForFusedRefresh,
        expectedConfigRevision: 1n,
        expectedPrevSnapshotRevision: 0n,
        expectedNewSnapshotRevision: 1n,
        componentCount: 5,
        expectedComponentSourceConfigRevisions: [1n, 1n, 1n, 1n, 1n],
        maxRefreshFeeLamports: 1_000n,
      },
      sources: [
        fusedCpmmComponentRingSources[1],
        fusedCpmmComponentRingSources[0],
        fusedCpmmComponentRingSources[2],
        fusedCpmmComponentRingSources[3],
        fusedCpmmComponentRingSources[4],
      ],
    }),
  /InvalidCompositeComponent/,
);

const refreshThreeCpmmComponentRings = createRefreshCpmmComponentSourceRingsInstruction({
  payer: payer.publicKey,
  sources: cpmmComponentRingSources.slice(0, 3),
});
assert.equal(refreshThreeCpmmComponentRings.data[0], REFRESH_THREE_CPMM_COMPONENT_SOURCE_RINGS_TAG);

assert.throws(
  () =>
    createRefreshCpmmComponentSourceRingsInstruction({
      payer: payer.publicKey,
      sources: cpmmComponentRingSources.slice(0, 1),
    }),
  /InvalidCpmmComponentSourceRingRefreshCount/,
);
assert.throws(
  () =>
    createRefreshCpmmComponentSourceRingsInstruction({
      payer: payer.publicKey,
      sources: [
        cpmmComponentRingSources[0],
        {
          ...cpmmComponentRingSources[1],
          sourceRing: cpmmComponentRingSources[0].sourceRing,
        },
      ],
    }),
  /InvalidCpmmComponentSourceRingDuplicateRing/,
);
assert.throws(
  () =>
    createRefreshCpmmComponentSourceRingsInstruction({
      payer: payer.publicKey,
      sources: [
        cpmmComponentRingSources[0],
        {
          ...cpmmComponentRingSources[1],
          sourceConfig: cpmmComponentRingSources[0].sourceConfig,
        },
      ],
    }),
  /InvalidCpmmComponentSourceRingDuplicateSource/,
);

const cpmmSourceConfigHeader = buildTestCpmmSourceConfigHeader();
const cpmmSourceConfig = decodeSourceConfigHeader(cpmmSourceConfigHeader);
const [cpmmSourceConfigAddress] = findSourceConfigPda(
  TEST_FEED_ID,
  cpmmSourceConfig.sourceIndex,
);
const cpmmSourceConfigHeader1 = buildTestCpmmSourceConfigHeader(1);
const cpmmSourceConfigForSource1 = decodeSourceConfigHeader(cpmmSourceConfigHeader1);
const [cpmmSourceConfigAddress1] = findSourceConfigPda(
  TEST_FEED_ID,
  cpmmSourceConfigForSource1.sourceIndex,
);
const cpmmSourceConfigHeader2 = buildTestCpmmSourceConfigHeader(2);
const cpmmSourceConfigForSource2 = decodeSourceConfigHeader(cpmmSourceConfigHeader2);
const [cpmmSourceConfigAddress2] = findSourceConfigPda(
  TEST_FEED_ID,
  cpmmSourceConfigForSource2.sourceIndex,
);
const cpmmSourceConfigHeader3 = buildTestCpmmSourceConfigHeader(3);
const cpmmSourceConfigForSource3 = decodeSourceConfigHeader(cpmmSourceConfigHeader3);
const [cpmmSourceConfigAddress3] = findSourceConfigPda(
  TEST_FEED_ID,
  cpmmSourceConfigForSource3.sourceIndex,
);
const cpmmSourceConfigHeader4 = buildTestCpmmSourceConfigHeader(4);
const cpmmSourceConfigForSource4 = decodeSourceConfigHeader(cpmmSourceConfigHeader4);
const [cpmmSourceConfigAddress4] = findSourceConfigPda(
  TEST_FEED_ID,
  cpmmSourceConfigForSource4.sourceIndex,
);
const orcaSourceConfigHeader = buildTestOrcaWhirlpoolSourceConfigHeader();
const orcaSourceConfig = decodeSourceConfigHeader(orcaSourceConfigHeader);
const [orcaSourceConfigAddress] = findSourceConfigPda(
  TEST_FEED_ID,
  orcaSourceConfig.sourceIndex,
);
const meteoraSourceConfigHeader = buildTestMeteoraDlmmSourceConfigHeader();
const meteoraSourceConfig = decodeSourceConfigHeader(meteoraSourceConfigHeader);
const [meteoraSourceConfigAddress] = findSourceConfigPda(
  TEST_FEED_ID,
  meteoraSourceConfig.sourceIndex,
);
const meteoraV1BaseMint = new PublicKey(new Uint8Array(32).fill(202));
const meteoraV1QuoteMint = new PublicKey(new Uint8Array(32).fill(203));
const meteoraV1SourceConfig = decodeSourceConfigHeader(
  buildTestMeteoraDlmmSourceConfigHeader(0, (data) => {
    data.writeUInt16LE(1, SOURCE_OFFSETS.adapterVersion);
    SPL_TOKEN_2022_PROGRAM_ID.toBuffer().copy(data, SOURCE_OFFSETS.tokenProgram);
    meteoraV1BaseMint.toBuffer().copy(data, SOURCE_OFFSETS.baseMint);
    meteoraV1QuoteMint.toBuffer().copy(data, SOURCE_OFFSETS.quoteMint);
  }),
);
const meteoraSourceConfigHeader1 = buildTestMeteoraDlmmSourceConfigHeader(1);
const meteoraSourceConfigForSource1 = decodeSourceConfigHeader(
  meteoraSourceConfigHeader1,
);
const [meteoraSourceConfigAddress1] = findSourceConfigPda(
  TEST_FEED_ID,
  meteoraSourceConfigForSource1.sourceIndex,
);
const meteoraDammV2SourceConfigHeader = buildTestMeteoraDlmmSourceConfigHeader(2, (data) => {
  data[SOURCE_OFFSETS.adapterType] = SourceAdapterType.MeteoraDammV2;
  METEORA_DAMM_V2_PROGRAM_ID.toBuffer().copy(data, SOURCE_OFFSETS.programId);
  Buffer.alloc(32, 57).copy(data, SOURCE_OFFSETS.poolOrMarket);
  Buffer.alloc(32, 58).copy(data, SOURCE_OFFSETS.baseVault);
  Buffer.alloc(32, 59).copy(data, SOURCE_OFFSETS.quoteVault);
  Buffer.alloc(32, 57).copy(data, SOURCE_OFFSETS.vaultAuthority);
});
const meteoraDammV2SourceConfig = decodeSourceConfigHeader(
  meteoraDammV2SourceConfigHeader,
);
const [meteoraDammV2SourceConfigAddress] = findSourceConfigPda(
  TEST_FEED_ID,
  meteoraDammV2SourceConfig.sourceIndex,
);
const raydiumClmmSourceConfigHeader = buildTestRaydiumClmmSourceConfigHeader();
const raydiumClmmSourceConfig = decodeSourceConfigHeader(raydiumClmmSourceConfigHeader);
const [raydiumClmmSourceConfigAddress] = findSourceConfigPda(
  TEST_FEED_ID,
  raydiumClmmSourceConfig.sourceIndex,
);
const raydiumClmmSourceConfigHeader1 = buildTestRaydiumClmmSourceConfigHeader(1);
const raydiumClmmSourceConfigForSource1 = decodeSourceConfigHeader(
  raydiumClmmSourceConfigHeader1,
);
const [raydiumClmmSourceConfigAddress1] = findSourceConfigPda(
  TEST_FEED_ID,
  raydiumClmmSourceConfigForSource1.sourceIndex,
);
const raydiumClmmSourceConfigHeader2 = buildTestRaydiumClmmSourceConfigHeader(2);
const raydiumClmmSourceConfigForSource2 = decodeSourceConfigHeader(
  raydiumClmmSourceConfigHeader2,
);
const [raydiumClmmSourceConfigAddress2] = findSourceConfigPda(
  TEST_FEED_ID,
  raydiumClmmSourceConfigForSource2.sourceIndex,
);
const openBookSourceConfigHeader = buildTestOpenBookSourceConfigHeader();
const openBookSourceConfig = decodeSourceConfigHeader(openBookSourceConfigHeader);
const [openBookSourceConfigAddress] = findSourceConfigPda(
  TEST_FEED_ID,
  openBookSourceConfig.sourceIndex,
);
const openBookSourceConfigHeader3 = buildTestOpenBookSourceConfigHeader(3);
const openBookSourceConfigForSource3 = decodeSourceConfigHeader(
  openBookSourceConfigHeader3,
);
const [openBookSourceConfigAddress3] = findSourceConfigPda(
  TEST_FEED_ID,
  openBookSourceConfigForSource3.sourceIndex,
);
const cpmmAccountsHash = computeCpmmSourceAccountsHash({
  sourceConfigAddress: cpmmSourceConfigAddress,
  sourceConfig: cpmmSourceConfig,
});
const orcaAccountsHash = computeOrcaWhirlpoolSourceAccountsHash({
  sourceConfigAddress: orcaSourceConfigAddress,
  sourceConfig: orcaSourceConfig,
  whirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
});
const orcaRouteableAccountsHash = computeOrcaWhirlpoolRouteableSourceAccountsHash({
  sourceConfigAddress: orcaSourceConfigAddress,
  sourceConfig: orcaSourceConfig,
  whirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
  lowerTickArray: new PublicKey(new Uint8Array(32).fill(44)),
  activeTickArray: new PublicKey(new Uint8Array(32).fill(45)),
  upperTickArray: new PublicKey(new Uint8Array(32).fill(46)),
});
const meteoraAccountsHash = computeMeteoraDlmmSourceAccountsHash({
  sourceConfigAddress: meteoraSourceConfigAddress,
  sourceConfig: meteoraSourceConfig,
  activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
});
const meteoraRouteableAccountsHash = computeMeteoraDlmmRouteableSourceAccountsHash({
  sourceConfigAddress: meteoraSourceConfigAddress,
  sourceConfig: meteoraSourceConfig,
  lowerBinArray: new PublicKey(new Uint8Array(32).fill(55)),
  activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
  upperBinArray: new PublicKey(new Uint8Array(32).fill(56)),
});
const meteoraV1AccountsHash = computeMeteoraDlmmSourceAccountsHash({
  sourceConfigAddress: meteoraSourceConfigAddress,
  sourceConfig: meteoraV1SourceConfig,
  token2022Mint: meteoraV1BaseMint,
  activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
});
const meteoraV1RouteableAccountsHash = computeMeteoraDlmmRouteableSourceAccountsHash({
  sourceConfigAddress: meteoraSourceConfigAddress,
  sourceConfig: meteoraV1SourceConfig,
  token2022Mint: meteoraV1BaseMint,
  lowerBinArray: new PublicKey(new Uint8Array(32).fill(55)),
  activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
  upperBinArray: new PublicKey(new Uint8Array(32).fill(56)),
});
assert.equal(meteoraV1AccountsHash.length, 32);
assert.equal(meteoraV1RouteableAccountsHash.length, 32);
assert.notDeepEqual(meteoraV1AccountsHash, meteoraAccountsHash);
assert.throws(() => computeMeteoraDlmmSourceAccountsHash({
  sourceConfigAddress: meteoraSourceConfigAddress,
  sourceConfig: meteoraV1SourceConfig,
  activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
}), /MissingToken2022Mint/);
assert.throws(() => computeMeteoraDlmmSourceAccountsHash({
  sourceConfigAddress: meteoraSourceConfigAddress,
  sourceConfig: meteoraV1SourceConfig,
  token2022Mint: new PublicKey(new Uint8Array(32).fill(204)),
  activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
}), /InvalidToken2022Mint/);
const meteoraDammV2AccountsHash = computeMeteoraDammV2SourceAccountsHash({
  sourceConfigAddress: meteoraDammV2SourceConfigAddress,
  sourceConfig: meteoraDammV2SourceConfig,
});
const allMeteoraRetainedRingAccountsHash = computeRetainedRingSourcesAccountsHash([
  {
    sourceConfigAddress: meteoraSourceConfigAddress,
    sourceConfig: meteoraSourceConfig,
    activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
  },
  {
    sourceConfigAddress: meteoraSourceConfigAddress1,
    sourceConfig: meteoraSourceConfigForSource1,
    activeBinArray: new PublicKey(new Uint8Array(32).fill(55)),
  },
  {
    sourceConfigAddress: meteoraDammV2SourceConfigAddress,
    sourceConfig: meteoraDammV2SourceConfig,
  },
]);
const raydiumClmmAccountsHash = computeRaydiumClmmSourceAccountsHash({
  sourceConfigAddress: raydiumClmmSourceConfigAddress,
  sourceConfig: raydiumClmmSourceConfig,
});
const raydiumClmmRouteableAccountsHash =
  computeRaydiumClmmRouteableSourceAccountsHash({
    sourceConfigAddress: raydiumClmmSourceConfigAddress,
    sourceConfig: raydiumClmmSourceConfig,
    poolOrMarket: new PublicKey(new Uint8Array(32).fill(61)),
    baseVault: new PublicKey(new Uint8Array(32).fill(62)),
    quoteVault: new PublicKey(new Uint8Array(32).fill(63)),
    lowerTickArray: new PublicKey(new Uint8Array(32).fill(64)),
    activeTickArray: new PublicKey(new Uint8Array(32).fill(65)),
    upperTickArray: new PublicKey(new Uint8Array(32).fill(66)),
  });
const openBookRouteableAccountsHash = computeOpenBookRouteableSourceAccountsHash({
  sourceConfigAddress: openBookSourceConfigAddress,
  sourceConfig: openBookSourceConfig,
  market: new PublicKey(new Uint8Array(32).fill(91)),
  bids: new PublicKey(new Uint8Array(32).fill(92)),
  asks: new PublicKey(new Uint8Array(32).fill(93)),
  eventHeap: new PublicKey(new Uint8Array(32).fill(94)),
});
const raydiumClmmOpenBookAccountsHash =
  computeRaydiumClmmOpenBookSourcesAccountsHash([
    {
      sourceConfigAddress: raydiumClmmSourceConfigAddress2,
      sourceConfig: raydiumClmmSourceConfigForSource2,
    },
    {
      sourceConfigAddress: openBookSourceConfigAddress3,
      sourceConfig: openBookSourceConfigForSource3,
      market: new PublicKey(new Uint8Array(32).fill(91)),
      bids: new PublicKey(new Uint8Array(32).fill(92)),
      asks: new PublicKey(new Uint8Array(32).fill(93)),
      eventHeap: new PublicKey(new Uint8Array(32).fill(94)),
    },
  ]);
const orcaRaydiumClmmAccountsHash = computeOrcaRaydiumClmmSourcesAccountsHash([
  {
    sourceConfigAddress: orcaSourceConfigAddress,
    sourceConfig: orcaSourceConfig,
    whirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
  },
  {
    sourceConfigAddress: raydiumClmmSourceConfigAddress1,
    sourceConfig: raydiumClmmSourceConfigForSource1,
  },
]);
const meteoraRaydiumClmmAccountsHash =
  computeMeteoraRaydiumClmmSourcesAccountsHash([
    {
      sourceConfigAddress: meteoraSourceConfigAddress,
      sourceConfig: meteoraSourceConfig,
      activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
    },
    {
      sourceConfigAddress: raydiumClmmSourceConfigAddress1,
      sourceConfig: raydiumClmmSourceConfigForSource1,
    },
  ]);
const orcaMeteoraDlmmAccountsHash = computeOrcaMeteoraDlmmSourcesAccountsHash([
  {
    sourceConfigAddress: orcaSourceConfigAddress,
    sourceConfig: orcaSourceConfig,
    whirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
  },
  {
    sourceConfigAddress: meteoraSourceConfigAddress1,
    sourceConfig: meteoraSourceConfigForSource1,
    activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
  },
]);
const orcaMeteoraRaydiumClmmAccountsHash =
  computeOrcaMeteoraRaydiumClmmSourcesAccountsHash([
    {
      sourceConfigAddress: orcaSourceConfigAddress,
      sourceConfig: orcaSourceConfig,
      whirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
    },
    {
      sourceConfigAddress: meteoraSourceConfigAddress1,
      sourceConfig: meteoraSourceConfigForSource1,
      activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
    },
    {
      sourceConfigAddress: raydiumClmmSourceConfigAddress2,
      sourceConfig: raydiumClmmSourceConfigForSource2,
    },
  ]);
const twoCpmmAccountsHash = computeTwoCpmmSourcesAccountsHash([
  {
    sourceConfigAddress: cpmmSourceConfigAddress,
    sourceConfig: cpmmSourceConfig,
  },
  {
    sourceConfigAddress: cpmmSourceConfigAddress1,
    sourceConfig: cpmmSourceConfigForSource1,
  },
]);
const threeCpmmAccountsHash = computeThreeCpmmSourcesAccountsHash([
  {
    sourceConfigAddress: cpmmSourceConfigAddress,
    sourceConfig: cpmmSourceConfig,
  },
  {
    sourceConfigAddress: cpmmSourceConfigAddress1,
    sourceConfig: cpmmSourceConfigForSource1,
  },
  {
    sourceConfigAddress: cpmmSourceConfigAddress2,
    sourceConfig: cpmmSourceConfigForSource2,
  },
]);
const fourCpmmAccountsHash = computeFourCpmmSourcesAccountsHash([
  {
    sourceConfigAddress: cpmmSourceConfigAddress,
    sourceConfig: cpmmSourceConfig,
  },
  {
    sourceConfigAddress: cpmmSourceConfigAddress1,
    sourceConfig: cpmmSourceConfigForSource1,
  },
  {
    sourceConfigAddress: cpmmSourceConfigAddress2,
    sourceConfig: cpmmSourceConfigForSource2,
  },
  {
    sourceConfigAddress: cpmmSourceConfigAddress3,
    sourceConfig: cpmmSourceConfigForSource3,
  },
]);
const fiveCpmmAccountsHash = computeFiveCpmmSourcesAccountsHash([
  {
    sourceConfigAddress: cpmmSourceConfigAddress,
    sourceConfig: cpmmSourceConfig,
  },
  {
    sourceConfigAddress: cpmmSourceConfigAddress1,
    sourceConfig: cpmmSourceConfigForSource1,
  },
  {
    sourceConfigAddress: cpmmSourceConfigAddress2,
    sourceConfig: cpmmSourceConfigForSource2,
  },
  {
    sourceConfigAddress: cpmmSourceConfigAddress3,
    sourceConfig: cpmmSourceConfigForSource3,
  },
  {
    sourceConfigAddress: cpmmSourceConfigAddress4,
    sourceConfig: cpmmSourceConfigForSource4,
  },
]);
assert.equal(cpmmSourceConfig.adapterType, SourceAdapterType.RaydiumCpmm);
assert.equal(
  Buffer.from(cpmmSourceConfig.programId).equals(RAYDIUM_CPMM_MAINNET_PROGRAM_ID.toBuffer()),
  true,
);
assert.equal(
  Buffer.from(cpmmSourceConfig.tokenProgram).equals(SPL_TOKEN_PROGRAM_ID.toBuffer()),
  true,
);
assert.equal(
  Buffer.from(cpmmSourceConfig.tokenProgram).equals(SPL_TOKEN_2022_PROGRAM_ID.toBuffer()),
  false,
);
assert.equal(orcaSourceConfig.adapterType, SourceAdapterType.OrcaWhirlpool);
assert.equal(
  Buffer.from(orcaSourceConfig.programId).equals(ORCA_WHIRLPOOL_PROGRAM_ID.toBuffer()),
  true,
);
assert.equal(
  Buffer.from(orcaSourceConfig.tokenProgram).equals(SPL_TOKEN_PROGRAM_ID.toBuffer()),
  true,
);
assert.equal(orcaAccountsHash.length, 32);
assert.notEqual(orcaAccountsHash.toString("hex"), cpmmAccountsHash.toString("hex"));
assert.equal(
  orcaAccountsHash.toString("hex"),
  "1be28a21ced48a7a6c6f73955f24bd8f1921abe2711f56841317843287571a43",
);
assert.equal(orcaRouteableAccountsHash.length, 32);
assert.notEqual(
  orcaRouteableAccountsHash.toString("hex"),
  orcaAccountsHash.toString("hex"),
);
assert.equal(meteoraSourceConfig.adapterType, SourceAdapterType.MeteoraDlmm);
assert.equal(meteoraSourceConfig.direction, SourceDirection.QuotePerBase);
assert.equal(
  Buffer.from(meteoraSourceConfig.programId).equals(METEORA_DLMM_PROGRAM_ID.toBuffer()),
  true,
);
assert.equal(
  Buffer.from(meteoraSourceConfig.tokenProgram).equals(SPL_TOKEN_PROGRAM_ID.toBuffer()),
  true,
);
assert.equal(
  Buffer.from(meteoraSourceConfig.vaultAuthority).equals(
    new PublicKey(new Uint8Array(32).fill(51)).toBuffer(),
  ),
  true,
);
assert.equal(meteoraAccountsHash.length, 32);
assert.notEqual(meteoraAccountsHash.toString("hex"), cpmmAccountsHash.toString("hex"));
assert.notEqual(meteoraAccountsHash.toString("hex"), orcaAccountsHash.toString("hex"));
assert.equal(
  meteoraAccountsHash.toString("hex"),
  "1a9251527c8f23eddb2b75050271822b5b962c3c4610ae90c3000875862e9e70",
);
assert.equal(meteoraRouteableAccountsHash.length, 32);
assert.notEqual(
  meteoraRouteableAccountsHash.toString("hex"),
  meteoraAccountsHash.toString("hex"),
);
assert.equal(meteoraDammV2SourceConfig.adapterType, SourceAdapterType.MeteoraDammV2);
assert.equal(meteoraDammV2SourceConfig.direction, SourceDirection.QuotePerBase);
assert.equal(
  Buffer.from(meteoraDammV2SourceConfig.programId).equals(
    METEORA_DAMM_V2_PROGRAM_ID.toBuffer(),
  ),
  true,
);
assert.equal(meteoraDammV2AccountsHash.length, 32);
assert.notEqual(meteoraDammV2AccountsHash.toString("hex"), meteoraAccountsHash.toString("hex"));
assert.notEqual(
  meteoraDammV2AccountsHash.toString("hex"),
  meteoraRouteableAccountsHash.toString("hex"),
);
assert.equal(allMeteoraRetainedRingAccountsHash.length, 32);
assert.notEqual(
  allMeteoraRetainedRingAccountsHash.toString("hex"),
  meteoraAccountsHash.toString("hex"),
);
assert.notEqual(
  allMeteoraRetainedRingAccountsHash.toString("hex"),
  meteoraDammV2AccountsHash.toString("hex"),
);
assert.equal(raydiumClmmSourceConfig.adapterType, SourceAdapterType.RaydiumClmm);
assert.equal(raydiumClmmSourceConfig.direction, SourceDirection.QuotePerBase);
assert.equal(
  Buffer.from(raydiumClmmSourceConfig.programId).equals(
    RAYDIUM_CLMM_MAINNET_PROGRAM_ID.toBuffer(),
  ),
  true,
);
assert.equal(
  Buffer.from(raydiumClmmSourceConfig.tokenProgram).equals(SPL_TOKEN_PROGRAM_ID.toBuffer()),
  true,
);
assert.equal(
  Buffer.from(raydiumClmmSourceConfig.vaultAuthority).equals(
    new PublicKey(new Uint8Array(32).fill(61)).toBuffer(),
  ),
  true,
);
assert.equal(raydiumClmmAccountsHash.length, 32);
assert.notEqual(raydiumClmmAccountsHash.toString("hex"), cpmmAccountsHash.toString("hex"));
assert.notEqual(raydiumClmmAccountsHash.toString("hex"), orcaAccountsHash.toString("hex"));
assert.notEqual(raydiumClmmAccountsHash.toString("hex"), meteoraAccountsHash.toString("hex"));
assert.equal(
  raydiumClmmAccountsHash.toString("hex"),
  "6eaec6ea3234ce8cd24909b8be23015cef52364ee0eb57ed55c205f6bb97e4b4",
);
assert.equal(raydiumClmmRouteableAccountsHash.length, 32);
assert.notEqual(
  raydiumClmmRouteableAccountsHash.toString("hex"),
  raydiumClmmAccountsHash.toString("hex"),
);
assert.notEqual(
  raydiumClmmRouteableAccountsHash.toString("hex"),
  orcaRouteableAccountsHash.toString("hex"),
);
assert.equal(openBookSourceConfig.adapterType, 4);
assert.equal(openBookSourceConfig.direction, SourceDirection.QuotePerBase);
assert.equal(
  Buffer.from(openBookSourceConfig.programId).equals(OPENBOOK_V2_PROGRAM_ID.toBuffer()),
  true,
);
assert.equal(
  Buffer.from(openBookSourceConfig.tokenProgram).equals(SPL_TOKEN_PROGRAM_ID.toBuffer()),
  true,
);
assert.equal(
  Buffer.from(openBookSourceConfig.vaultAuthority).equals(
    new PublicKey(new Uint8Array(32).fill(94)).toBuffer(),
  ),
  true,
);
assert.equal(openBookRouteableAccountsHash.length, 32);
assert.throws(
  () =>
    computeOpenBookRouteableSourceAccountsHash({
      sourceConfigAddress: openBookSourceConfigAddress,
      sourceConfig: openBookSourceConfig,
      market: new PublicKey(new Uint8Array(32).fill(99)),
      bids: new PublicKey(new Uint8Array(32).fill(92)),
      asks: new PublicKey(new Uint8Array(32).fill(93)),
      eventHeap: new PublicKey(new Uint8Array(32).fill(94)),
    }),
  /InvalidOpenBookMarket/,
);
assert.notEqual(openBookRouteableAccountsHash.toString("hex"), cpmmAccountsHash.toString("hex"));
assert.notEqual(
  openBookRouteableAccountsHash.toString("hex"),
  raydiumClmmRouteableAccountsHash.toString("hex"),
);
assert.equal(raydiumClmmOpenBookAccountsHash.length, 32);
assert.notEqual(
  raydiumClmmOpenBookAccountsHash.toString("hex"),
  raydiumClmmAccountsHash.toString("hex"),
);
assert.notEqual(
  raydiumClmmOpenBookAccountsHash.toString("hex"),
  openBookRouteableAccountsHash.toString("hex"),
);
assert.equal(orcaRaydiumClmmAccountsHash.length, 32);
assert.notEqual(
  orcaRaydiumClmmAccountsHash.toString("hex"),
  orcaAccountsHash.toString("hex"),
);
assert.notEqual(
  orcaRaydiumClmmAccountsHash.toString("hex"),
  raydiumClmmAccountsHash.toString("hex"),
);
assert.equal(meteoraRaydiumClmmAccountsHash.length, 32);
assert.notEqual(
  meteoraRaydiumClmmAccountsHash.toString("hex"),
  meteoraAccountsHash.toString("hex"),
);
assert.notEqual(
  meteoraRaydiumClmmAccountsHash.toString("hex"),
  raydiumClmmAccountsHash.toString("hex"),
);
assert.notEqual(
  meteoraRaydiumClmmAccountsHash.toString("hex"),
  orcaRaydiumClmmAccountsHash.toString("hex"),
);
assert.equal(orcaMeteoraDlmmAccountsHash.length, 32);
assert.notEqual(
  orcaMeteoraDlmmAccountsHash.toString("hex"),
  orcaAccountsHash.toString("hex"),
);
assert.notEqual(
  orcaMeteoraDlmmAccountsHash.toString("hex"),
  meteoraAccountsHash.toString("hex"),
);
assert.notEqual(
  orcaMeteoraDlmmAccountsHash.toString("hex"),
  orcaRaydiumClmmAccountsHash.toString("hex"),
);
assert.notEqual(
  orcaMeteoraDlmmAccountsHash.toString("hex"),
  meteoraRaydiumClmmAccountsHash.toString("hex"),
);
assert.equal(orcaMeteoraRaydiumClmmAccountsHash.length, 32);
assert.notEqual(
  orcaMeteoraRaydiumClmmAccountsHash.toString("hex"),
  orcaRaydiumClmmAccountsHash.toString("hex"),
);
assert.notEqual(
  orcaMeteoraRaydiumClmmAccountsHash.toString("hex"),
  meteoraAccountsHash.toString("hex"),
);
assert.equal(
  orcaMeteoraRaydiumClmmAccountsHash.toString("hex"),
  "880323f7736816acb6703a3aa4164d6764fabf3dfda00042a0d32ee4ed7b73be",
);
assert.equal(
  cpmmAccountsHash.toString("hex"),
  "04671c08c3be0a8f524c02bf92e75c345bcf3b23ace1977e7ed19b696fecdd8a",
);
assert.equal(twoCpmmAccountsHash.length, 32);
assert.equal(threeCpmmAccountsHash.length, 32);
assert.equal(fourCpmmAccountsHash.length, 32);
assert.equal(fiveCpmmAccountsHash.length, 32);
assert.notEqual(twoCpmmAccountsHash.toString("hex"), cpmmAccountsHash.toString("hex"));
assert.notEqual(threeCpmmAccountsHash.toString("hex"), twoCpmmAccountsHash.toString("hex"));
assert.notEqual(fourCpmmAccountsHash.toString("hex"), threeCpmmAccountsHash.toString("hex"));
assert.notEqual(fiveCpmmAccountsHash.toString("hex"), fourCpmmAccountsHash.toString("hex"));
assert.notEqual(
  computeCpmmSourceAccountsHash({
    sourceConfigAddress: cpmmSourceConfigAddress,
    sourceConfig: cpmmSourceConfig,
    poolOrMarket: new PublicKey(new Uint8Array(32).fill(99)),
  }).toString("hex"),
  cpmmAccountsHash.toString("hex"),
);
assert.throws(
  () =>
    computeCpmmSourceAccountsHash({
      sourceConfigAddress: new Uint8Array(31),
      sourceConfig: cpmmSourceConfig,
    }),
  /SourceConfigAddressExpected32Bytes/,
);
assert.equal(
  computeTwoCpmmSourcesAccountsHash([
    {
      sourceConfigAddress: cpmmSourceConfigAddress1,
      sourceConfig: cpmmSourceConfigForSource1,
    },
    {
      sourceConfigAddress: cpmmSourceConfigAddress,
      sourceConfig: cpmmSourceConfig,
    },
  ]).toString("hex"),
  twoCpmmAccountsHash.toString("hex"),
);
assert.equal(
  computeThreeCpmmSourcesAccountsHash([
    {
      sourceConfigAddress: cpmmSourceConfigAddress,
      sourceConfig: cpmmSourceConfig,
    },
    {
      sourceConfigAddress: cpmmSourceConfigAddress2,
      sourceConfig: cpmmSourceConfigForSource2,
    },
    {
      sourceConfigAddress: cpmmSourceConfigAddress1,
      sourceConfig: cpmmSourceConfigForSource1,
    },
  ]).toString("hex"),
  threeCpmmAccountsHash.toString("hex"),
);
assert.equal(
  computeFourCpmmSourcesAccountsHash([
    {
      sourceConfigAddress: cpmmSourceConfigAddress,
      sourceConfig: cpmmSourceConfig,
    },
    {
      sourceConfigAddress: cpmmSourceConfigAddress1,
      sourceConfig: cpmmSourceConfigForSource1,
    },
    {
      sourceConfigAddress: cpmmSourceConfigAddress3,
      sourceConfig: cpmmSourceConfigForSource3,
    },
    {
      sourceConfigAddress: cpmmSourceConfigAddress2,
      sourceConfig: cpmmSourceConfigForSource2,
    },
  ]).toString("hex"),
  fourCpmmAccountsHash.toString("hex"),
);
assert.equal(
  computeFiveCpmmSourcesAccountsHash([
    {
      sourceConfigAddress: cpmmSourceConfigAddress,
      sourceConfig: cpmmSourceConfig,
    },
    {
      sourceConfigAddress: cpmmSourceConfigAddress1,
      sourceConfig: cpmmSourceConfigForSource1,
    },
    {
      sourceConfigAddress: cpmmSourceConfigAddress2,
      sourceConfig: cpmmSourceConfigForSource2,
    },
    {
      sourceConfigAddress: cpmmSourceConfigAddress4,
      sourceConfig: cpmmSourceConfigForSource4,
    },
    {
      sourceConfigAddress: cpmmSourceConfigAddress3,
      sourceConfig: cpmmSourceConfigForSource3,
    },
  ]).toString("hex"),
  fiveCpmmAccountsHash.toString("hex"),
);
const mismatchedRaydiumClmmSourceConfig = decodeSourceConfigHeader(
  buildTestRaydiumClmmSourceConfigHeader(1, (data) => {
    Buffer.alloc(32, 88).copy(data, SOURCE_OFFSETS.feedId);
  }),
);
assert.throws(
  () =>
    computeOrcaRaydiumClmmSourcesAccountsHash([
      {
        sourceConfigAddress: orcaSourceConfigAddress,
        sourceConfig: orcaSourceConfig,
        whirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
      },
      {
        sourceConfigAddress: raydiumClmmSourceConfigAddress1,
        sourceConfig: mismatchedRaydiumClmmSourceConfig,
      },
    ]),
  /MismatchedOrcaRaydiumClmmFeedId/,
);
assert.throws(
  () =>
    computeOrcaRaydiumClmmSourcesAccountsHash([
      {
        sourceConfigAddress: orcaSourceConfigAddress,
        sourceConfig: orcaSourceConfig,
        whirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
      },
      {
        sourceConfigAddress: raydiumClmmSourceConfigAddress,
        sourceConfig: raydiumClmmSourceConfig,
      },
    ]),
  /InvalidOrcaRaydiumClmmSourceOrder/,
);
const mismatchedMeteoraSourceConfig = decodeSourceConfigHeader(
  buildTestMeteoraDlmmSourceConfigHeader(1, (data) => {
    Buffer.alloc(32, 89).copy(data, SOURCE_OFFSETS.feedId);
  }),
);
assert.throws(
  () =>
    computeMeteoraRaydiumClmmSourcesAccountsHash([
      {
        sourceConfigAddress: meteoraSourceConfigAddress1,
        sourceConfig: mismatchedMeteoraSourceConfig,
        activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
      },
      {
        sourceConfigAddress: raydiumClmmSourceConfigAddress2,
        sourceConfig: raydiumClmmSourceConfigForSource2,
      },
    ]),
  /MismatchedMeteoraRaydiumClmmFeedId/,
);
assert.throws(
  () =>
    computeMeteoraRaydiumClmmSourcesAccountsHash([
      {
        sourceConfigAddress: meteoraSourceConfigAddress1,
        sourceConfig: meteoraSourceConfigForSource1,
        activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
      },
      {
        sourceConfigAddress: raydiumClmmSourceConfigAddress,
        sourceConfig: raydiumClmmSourceConfig,
      },
    ]),
  /InvalidMeteoraRaydiumClmmSourceOrder/,
);
assert.throws(
  () =>
    computeOrcaMeteoraDlmmSourcesAccountsHash([
      {
        sourceConfigAddress: orcaSourceConfigAddress,
        sourceConfig: orcaSourceConfig,
        whirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
      },
      {
        sourceConfigAddress: meteoraSourceConfigAddress1,
        sourceConfig: mismatchedMeteoraSourceConfig,
        activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
      },
    ]),
  /MismatchedOrcaMeteoraDlmmFeedId/,
);
assert.throws(
  () =>
    computeOrcaMeteoraDlmmSourcesAccountsHash([
      {
        sourceConfigAddress: orcaSourceConfigAddress,
        sourceConfig: orcaSourceConfig,
        whirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
      },
      {
        sourceConfigAddress: meteoraSourceConfigAddress,
        sourceConfig: meteoraSourceConfig,
        activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
      },
    ]),
  /InvalidOrcaMeteoraDlmmSourceOrder/,
);
assert.throws(
  () =>
    computeOrcaMeteoraRaydiumClmmSourcesAccountsHash([
      {
        sourceConfigAddress: orcaSourceConfigAddress,
        sourceConfig: orcaSourceConfig,
        whirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
      },
      {
        sourceConfigAddress: meteoraSourceConfigAddress1,
        sourceConfig: mismatchedMeteoraSourceConfig,
        activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
      },
      {
        sourceConfigAddress: raydiumClmmSourceConfigAddress2,
        sourceConfig: raydiumClmmSourceConfigForSource2,
      },
    ]),
  /MismatchedOrcaMeteoraRaydiumClmmFeedId/,
);
assert.throws(
  () =>
    computeOrcaMeteoraRaydiumClmmSourcesAccountsHash([
      {
        sourceConfigAddress: orcaSourceConfigAddress,
        sourceConfig: orcaSourceConfig,
        whirlpoolsConfig: ORCA_WHIRLPOOLS_CONFIG_MAINNET,
      },
      {
        sourceConfigAddress: meteoraSourceConfigAddress,
        sourceConfig: meteoraSourceConfig,
        activeBinArray: new PublicKey(new Uint8Array(32).fill(54)),
      },
      {
        sourceConfigAddress: raydiumClmmSourceConfigAddress1,
        sourceConfig: raydiumClmmSourceConfigForSource1,
      },
    ]),
  /InvalidOrcaMeteoraRaydiumClmmSourceOrder/,
);

const upsert = createLocalnetFixtureUpsertSnapshotInstruction({
  payer: payer.publicKey,
  snapshot,
  snapshotHeader: buildTestSnapshotHeader(),
  cluster: "localnet",
});
assert.equal(upsert.data.length, 1 + FEED_SNAPSHOT_MIN_HEADER_LEN);
assert.equal(upsert.keys.length, 3);
assert.equal(upsert.keys[0].isSigner, true);
assert.equal(upsert.keys[1].isWritable, true);

const upsertConfig = createLocalnetFixtureUpsertFeedConfigInstruction({
  payer: payer.publicKey,
  feedConfig,
  feedConfigHeader: buildTestFeedConfigHeader(),
  cluster: "localnet",
});
assert.equal(upsertConfig.data.length, 321);
assert.equal(upsertConfig.keys.length, 3);
assert.equal(upsertConfig.keys[0].isSigner, true);
assert.equal(upsertConfig.keys[1].isWritable, true);
const fixtureEnv = process.env.MIMIR_ALLOW_UNVERIFIED_TEST_FIXTURES;
delete process.env.MIMIR_ALLOW_UNVERIFIED_TEST_FIXTURES;
assert.throws(
  () =>
    createLocalnetFixtureUpsertSnapshotInstruction({
      payer: payer.publicKey,
      snapshot,
      snapshotHeader: buildTestSnapshotHeader(),
      cluster: "localnet",
    }),
  /UnsafeFixtureRequiresLocalnetEnv/,
);
process.env.MIMIR_ALLOW_UNVERIFIED_TEST_FIXTURES = fixtureEnv;
assert.throws(
  () =>
    createLocalnetFixtureUpsertSnapshotInstruction({
      payer: payer.publicKey,
      snapshot,
      snapshotHeader: buildTestSnapshotHeader(),
      cluster: "devnet" as "localnet",
    }),
  /UnsafeFixtureRequiresLocalnetEnv/,
);


const createdConfigHeader = buildTestCreatedFeedConfigHeader();
const decodedCreatedConfig = decodeFeedConfigHeader(createdConfigHeader);
assert.equal(decodedCreatedConfig.riskTier, RiskTier.TierA);
assert.equal(decodedCreatedConfig.lifecycleState, FeedLifecycleState.Created);
assert.equal(decodedCreatedConfig.feedConfigRevision, 1n);
assert.equal(decodedCreatedConfig.registryEpoch, 1n);
assert.equal(
  Buffer.from(decodedCreatedConfig.sourceSetHash).equals(Buffer.alloc(32)),
  true,
);
const upsertAdminConfig = createUpsertAdminConfigV1Instruction({
  payer: payer.publicKey,
  authority: TEST_GOVERNANCE_AUTHORITY,
  adminConfig,
  adminConfigHeader: buildTestAdminConfigHeader((data) => {
    TEST_GOVERNANCE_AUTHORITY.toBuffer().copy(
      data,
      ADMIN_CONFIG_OFFSETS.adminAuthority,
    );
    data[ADMIN_CONFIG_OFFSETS.bump] = adminConfigBump;
  }),
});
assert.equal(upsertAdminConfig.data.length, 1 + UPSERT_ADMIN_CONFIG_V1_LEN);
assert.equal(upsertAdminConfig.data[0], UPSERT_ADMIN_CONFIG_V1_TAG);
assert.equal(upsertAdminConfig.keys.length, 4);
assert.equal(upsertAdminConfig.keys[0].isSigner, true);
assert.equal(upsertAdminConfig.keys[0].isWritable, true);
assert.equal(upsertAdminConfig.keys[1].isSigner, true);
assert.equal(upsertAdminConfig.keys[1].isWritable, false);
assert.equal(upsertAdminConfig.keys[2].pubkey.equals(adminConfig), true);
assert.equal(upsertAdminConfig.keys[2].isWritable, true);
assert.equal(upsertAdminConfig.keys[3].pubkey.equals(SystemProgram.programId), true);
assert.throws(
  () =>
    createUpsertAdminConfigV1Instruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      adminConfig,
      adminConfigHeader: Buffer.alloc(ADMIN_CONFIG_HEADER_LEN - 1),
    }),
  /InvalidAdminConfigHeaderLength/,
);
assert.throws(
  () =>
    createUpsertAdminConfigV1Instruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      adminConfig,
      adminConfigHeader: buildTestAdminConfigHeader((data) => {
        data.writeUInt16LE(10_001, ADMIN_CONFIG_OFFSETS.compositeOwnerShareBps);
      }),
    }),
  /InvalidAdminConfig/,
);
assert.throws(
  () =>
    createUpsertAdminConfigV1Instruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      adminConfig: testPublicKey(99),
      adminConfigHeader: buildTestAdminConfigHeader((data) => {
        TEST_GOVERNANCE_AUTHORITY.toBuffer().copy(
          data,
          ADMIN_CONFIG_OFFSETS.adminAuthority,
        );
        data[ADMIN_CONFIG_OFFSETS.bump] = adminConfigBump;
      }),
    }),
  /InvalidAdminConfigAddress/,
);
assert.throws(
  () =>
    createUpsertAdminConfigV1Instruction({
      payer: payer.publicKey,
      authority: testPublicKey(100),
      adminConfig,
      adminConfigHeader: buildTestAdminConfigHeader(),
    }),
  /InvalidGovernanceAuthority/,
);
assert.throws(
  () =>
    createUpsertAdminConfigV1Instruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      adminConfig,
      adminConfigHeader: buildTestAdminConfigHeader((data) => {
        TEST_GOVERNANCE_AUTHORITY.toBuffer().copy(
          data,
          ADMIN_CONFIG_OFFSETS.adminAuthority,
        );
        data[ADMIN_CONFIG_OFFSETS.bump] = 1;
      }),
    }),
  /InvalidAdminConfigAddress/,
);
const createConfigWithAdmin = createFeedConfigWithAdminV1Instruction({
  payer: payer.publicKey,
  authority: TEST_GOVERNANCE_AUTHORITY,
  registry,
  feedReservation,
  feedConfig,
  adminConfig,
  config: {
    config: {
      feedId: TEST_FEED_ID,
      priceExponent: -6,
      riskTier: RiskTier.TierA,
      baseDecimals: 9,
      quoteDecimals: 6,
    },
    expectedAdminConfigRevision: 9n,
  },
  collateral: {
    feedCollateralLock,
    creatorCollateralTokenAccount: testPublicKey(220),
    collateralMint: MIMIR_MAINNET_COLA_MINT,
    cluster: "localnet",
  },
});
const createConfigWithMainnetColaCollateral = createFeedConfigWithAdminV1Instruction({
  payer: payer.publicKey,
  authority: TEST_GOVERNANCE_AUTHORITY,
  registry,
  feedReservation,
  feedConfig,
  adminConfig,
  config: {
    config: {
      feedId: TEST_FEED_ID,
      priceExponent: -6,
      riskTier: RiskTier.TierA,
      baseDecimals: 9,
      quoteDecimals: 6,
    },
    expectedAdminConfigRevision: 9n,
  },
  collateral: {
    feedCollateralLock,
    creatorCollateralTokenAccount: testPublicKey(320),
    collateralMint: MIMIR_MAINNET_COLA_MINT,
    cluster: "mainnet",
  },
});
assert.equal(
  createConfigWithAdmin.data.length,
  1 + CREATE_FEED_CONFIG_WITH_ADMIN_V1_LEN,
);
assert.equal(createConfigWithAdmin.data[0], 61);
assert.equal(
  createConfigWithAdmin.data.readBigUInt64LE(1 + CREATE_FEED_CONFIG_COMPACT_LEN),
  9n,
);
assert.equal(createConfigWithAdmin.keys.length, 11);
assert.equal(createConfigWithAdmin.keys[5].pubkey.equals(adminConfig), true);
assert.equal(createConfigWithAdmin.keys[5].isWritable, false);
assert.equal(createConfigWithAdmin.keys[6].pubkey.equals(SystemProgram.programId), true);
assert.equal(createConfigWithAdmin.keys[7].pubkey.equals(feedCollateralLock), true);
assert.equal(createConfigWithAdmin.keys[9].pubkey.equals(MIMIR_MAINNET_COLA_MINT), true);
assert.equal(createConfigWithAdmin.keys[9].isWritable, true);
assert.equal(createConfigWithAdmin.keys[10].pubkey.equals(SPL_TOKEN_PROGRAM_ID), true);
assert.equal(createConfigWithMainnetColaCollateral.keys.length, 11);
assert.equal(
  createConfigWithMainnetColaCollateral.keys[9].pubkey.equals(
    MIMIR_MAINNET_COLA_MINT,
  ),
  true,
);
assert.equal(
  createConfigWithMainnetColaCollateral.keys[10].pubkey.equals(
    SPL_TOKEN_PROGRAM_ID,
  ),
  true,
);
assert.throws(
  () =>
    createFeedConfigWithAdminV1Instruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry: testPublicKey(217),
      feedReservation,
      feedConfig,
      adminConfig,
      config: {
        config: {
          feedId: TEST_FEED_ID,
          priceExponent: -6,
          riskTier: RiskTier.TierA,
          baseDecimals: 9,
          quoteDecimals: 6,
        },
        expectedAdminConfigRevision: 9n,
      },
    }),
  /InvalidRegistryAddress/,
);
assert.throws(
  () =>
    createFeedConfigWithAdminV1Instruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry,
      feedReservation,
      feedConfig,
      adminConfig: testPublicKey(218),
      config: {
        config: {
          feedId: TEST_FEED_ID,
          priceExponent: -6,
          riskTier: RiskTier.TierA,
          baseDecimals: 9,
          quoteDecimals: 6,
        },
        expectedAdminConfigRevision: 9n,
      },
    }),
  /InvalidAdminConfigAddress/,
);
assert.throws(
  () =>
    createFeedConfigWithAdminV1Instruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry,
      feedReservation,
      feedConfig,
      adminConfig,
      config: {
        config: {
          feedId: TEST_FEED_ID,
          priceExponent: -6,
          riskTier: RiskTier.TierA,
          baseDecimals: 9,
          quoteDecimals: 6,
        },
        expectedAdminConfigRevision: 9n,
      },
      collateral: {
        feedCollateralLock,
        creatorCollateralTokenAccount: testPublicKey(220),
        collateralMint: testPublicKey(221),
        cluster: "localnet",
      },
    }),
  /UnsupportedFeedCreationCollateralMint/,
);
assert.throws(
  () =>
    createFeedConfigWithAdminV1Instruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry,
      feedReservation,
      feedConfig,
      adminConfig,
      config: {
        config: {
          feedId: TEST_FEED_ID,
          priceExponent: -6,
          riskTier: RiskTier.TierA,
          baseDecimals: 9,
          quoteDecimals: 6,
        },
        expectedAdminConfigRevision: 9n,
      },
      collateral: {
        feedCollateralLock,
        creatorCollateralTokenAccount: testPublicKey(220),
        collateralMint: testPublicKey(221),
      },
    } as unknown as Parameters<typeof createFeedConfigWithAdminV1Instruction>[0]),
  /InvalidMimirCluster|UnsupportedFeedCreationCollateralMint/,
);
assert.throws(
  () =>
    createFeedConfigWithAdminV1Instruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry,
      feedReservation,
      feedConfig,
      adminConfig,
      config: {
        config: {
          feedId: TEST_FEED_ID,
          priceExponent: -6,
          riskTier: RiskTier.TierA,
          baseDecimals: 9,
          quoteDecimals: 6,
        },
        expectedAdminConfigRevision: 9n,
      },
        collateral: {
          feedCollateralLock,
          creatorCollateralTokenAccount: testPublicKey(220),
          collateralMint: MIMIR_MAINNET_COLA_MINT,
          tokenProgram: SPL_TOKEN_2022_PROGRAM_ID,
          cluster: "localnet",
        },
    }),
  /InvalidFeedCollateralTokenProgram/,
);
assert.throws(
  () =>
    createFeedConfigWithAdminV1Instruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry,
      feedReservation,
      feedConfig,
      adminConfig,
      config: {
        config: {
          feedId: TEST_FEED_ID,
          priceExponent: -6,
          riskTier: RiskTier.TierA,
          baseDecimals: 9,
          quoteDecimals: 6,
        },
        expectedAdminConfigRevision: 0n,
      },
    }),
  /InvalidCreateFeedConfigWithAdminV1Args/,
);
const compactPlanArgs = compactSourcingPlanArgsFromHeader(buildTestSourcingPlanHeader());
const createCompactPlan = createSourcingPlanCompactInstruction({
  payer: payer.publicKey,
  authority: TEST_GOVERNANCE_AUTHORITY,
  registry,
  feedConfig,
  feedTwap,
  sourcingPlan,
  sourceConfigs: [sourceConfig],
  sourcingPlanArgs: {
    ...compactPlanArgs,
    nativeExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
  },
});
assert.equal(createCompactPlan.data.length, 1 + CREATE_SOURCING_PLAN_COMPACT_LEN);
assert.equal(createCompactPlan.data.length, 220);
assert.equal(createCompactPlan.data[0], 28);
assert.equal(createCompactPlan.data.readUInt16LE(33), compactPlanArgs.planId);
assert.equal(createCompactPlan.data.readUInt16LE(35), compactPlanArgs.planVersion);
assert.equal(createCompactPlan.data[37], compactPlanArgs.profile);
assert.equal(createCompactPlan.data[38], compactPlanArgs.riskTier);
assert.equal(createCompactPlan.data[39], compactPlanArgs.minSources);
assert.equal(createCompactPlan.data.readUInt16LE(42), compactPlanArgs.maxDispersionBps);
assert.equal(
  createCompactPlan.data.readBigUInt64LE(212),
  compactPlanArgs.adapterMask,
);
assert.equal(createCompactPlan.keys.length, 9);
assert.equal(createCompactPlan.keys[0].isSigner, true);
assert.equal(createCompactPlan.keys[0].isWritable, true);
assert.equal(createCompactPlan.keys[1].isSigner, true);
assert.equal(createCompactPlan.keys[1].isWritable, false);
assert.equal(createCompactPlan.keys[2].pubkey.equals(registry), true);
assert.equal(createCompactPlan.keys[2].isWritable, false);
assert.equal(createCompactPlan.keys[3].pubkey.equals(feedConfig), true);
assert.equal(createCompactPlan.keys[3].isWritable, true);
assert.equal(createCompactPlan.keys[4].pubkey.equals(feedTwap), true);
assert.equal(createCompactPlan.keys[4].isWritable, false);
assert.equal(createCompactPlan.keys[5].pubkey.equals(sourcingPlan), true);
assert.equal(createCompactPlan.keys[5].isWritable, true);
assert.equal(createCompactPlan.keys[7].pubkey.equals(feedReservation), true);
assert.equal(createCompactPlan.keys[7].isWritable, false);
assert.equal(createCompactPlan.keys[8].pubkey.equals(sourceConfig), true);
assert.equal(createCompactPlan.keys[8].isWritable, false);
assert.throws(
  () =>
    createSourcingPlanCompactInstruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry,
      feedConfig,
      feedTwap,
      sourcingPlan,
      sourceConfigs: [sourceConfig],
      sourcingPlanArgs: {
        ...compactPlanArgs,
        nativeExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
        adapterMask: 0n,
      },
    }),
  /InvalidCompactSourcingPlanArgs/,
);
assert.throws(
  () =>
    createSourcingPlanCompactInstruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry,
      feedConfig,
      feedTwap,
      sourcingPlan,
      sourceConfigs: [sourceConfig],
      sourcingPlanArgs: compactPlanArgs,
    }),
  /InvalidCompactSourcingPlanArgs/,
);
assert.throws(
  () => compactSourcingPlanArgsFromHeader(buildTestSourcingPlanHeader().subarray(0, 319)),
  /InvalidSourcingPlanHeaderLength/,
);
const reserveFeedId = createReserveFeedIdInstruction({
  payer: payer.publicKey,
  authority: TEST_GOVERNANCE_AUTHORITY,
  registry,
  feedReservation,
  feedReservationHeader: buildTestFeedReservationHeader(),
});
assert.equal(reserveFeedId.data.length, 177);
assert.equal(reserveFeedId.data[0], 10);
assert.equal(reserveFeedId.keys.length, 5);
assert.equal(reserveFeedId.keys[0].isSigner, true);
assert.equal(reserveFeedId.keys[0].isWritable, true);
assert.equal(reserveFeedId.keys[1].isSigner, true);
assert.equal(reserveFeedId.keys[1].isWritable, false);
assert.equal(reserveFeedId.keys[2].pubkey.equals(registry), true);
assert.equal(reserveFeedId.keys[2].isWritable, false);
assert.equal(reserveFeedId.keys[3].pubkey.equals(feedReservation), true);
assert.equal(reserveFeedId.keys[3].isWritable, true);
assert.throws(
  () =>
    createReserveFeedIdInstruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry,
      feedReservation,
      feedReservationHeader: buildTestFeedReservationHeader().subarray(0, 175),
    }),
  /InvalidFeedReservationHeaderLength/,
);

const reclaimReservation = reclaimFeedReservationInstruction({
  authority: TEST_GOVERNANCE_AUTHORITY,
  registry,
  feedReservation,
  feedConfig,
  feedId: TEST_FEED_ID,
});
assert.equal(reclaimReservation.data.length, 1 + RECLAIM_FEED_RESERVATION_LEN);
assert.equal(reclaimReservation.data[0], 14);
assert.equal(reclaimReservation.keys.length, 4);
assert.equal(
  reclaimReservation.keys[0].pubkey.equals(TEST_GOVERNANCE_AUTHORITY),
  true,
);
assert.equal(reclaimReservation.keys[0].isSigner, true);
assert.equal(reclaimReservation.keys[0].isWritable, true);
assert.equal(reclaimReservation.keys[1].pubkey.equals(registry), true);
assert.equal(reclaimReservation.keys[1].isWritable, false);
assert.equal(reclaimReservation.keys[2].pubkey.equals(feedReservation), true);
assert.equal(reclaimReservation.keys[2].isWritable, true);
assert.equal(reclaimReservation.keys[3].pubkey.equals(feedConfig), true);
assert.equal(reclaimReservation.keys[3].isWritable, false);
assert.throws(
  () =>
    reclaimFeedReservationInstruction({
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry,
      feedReservation,
      feedConfig,
      feedId: TEST_FEED_ID.subarray(0, 31),
    }),
  /Expected32Bytes/,
);

const claimCoreAsset = testPublicKey(223);
const [claimCompositeConfig] = findCompositeFeedConfigPda(TEST_FEED_ID);
const claimRefreshFees = createClaimRefreshFeesV1Instruction({
  feedFeeVault,
  currentOwner: TEST_GOVERNANCE_AUTHORITY,
  coreAsset: claimCoreAsset,
  claim: { feedId: TEST_FEED_ID, expectedOwnerClaimedLamports: 5_000n, claimAmountLamports: 75_000n },
});
assert.equal(claimRefreshFees.data.length, 1 + CLAIM_REFRESH_FEES_V1_LEN);
assert.equal(claimRefreshFees.data[0], CLAIM_REFRESH_FEES_V1_TAG);
assert.equal(claimRefreshFees.keys.length, 4);
assert.equal(claimRefreshFees.keys[0].pubkey.equals(TEST_GOVERNANCE_AUTHORITY), true);
assert.equal(claimRefreshFees.keys[0].isSigner, true);
assert.equal(claimRefreshFees.keys[0].isWritable, true);
assert.equal(claimRefreshFees.keys[1].pubkey.equals(claimCompositeConfig), true);
assert.equal(claimRefreshFees.keys[1].isSigner, false);
assert.equal(claimRefreshFees.keys[1].isWritable, false);
assert.equal(claimRefreshFees.keys[2].pubkey.equals(feedFeeVault), true);
assert.equal(claimRefreshFees.keys[2].isSigner, false);
assert.equal(claimRefreshFees.keys[2].isWritable, true);
assert.equal(claimRefreshFees.keys[3].pubkey.equals(claimCoreAsset), true);
assert.equal(claimRefreshFees.data.readBigUInt64LE(33), 5_000n);
assert.equal(claimRefreshFees.data.readBigUInt64LE(41), 75_000n);
assert.throws(
  () =>
    createClaimRefreshFeesV1Instruction({
      feedFeeVault,
      currentOwner: TEST_GOVERNANCE_AUTHORITY,
      coreAsset: claimCoreAsset,
      claim: { feedId: TEST_FEED_ID.subarray(0, 31), expectedOwnerClaimedLamports: 0n, claimAmountLamports: 1n },
    }),
  /Expected32Bytes/,
);
assert.throws(
  () =>
    createClaimRefreshFeesV1Instruction({
      feedFeeVault: testPublicKey(224),
      currentOwner: TEST_GOVERNANCE_AUTHORITY,
      coreAsset: claimCoreAsset,
      claim: { feedId: TEST_FEED_ID, expectedOwnerClaimedLamports: 0n, claimAmountLamports: 1n },
    }),
  /InvalidFeedFeeVault/,
);

const compositeComponentFeedIdA = Buffer.alloc(32, 11);
const compositeComponentFeedIdB = Buffer.alloc(32, 12);
const [compositeComponentSourceConfigA] = findSourceConfigPda(
  compositeComponentFeedIdA,
  0,
);
const [compositeComponentSourceConfigB] = findSourceConfigPda(
  compositeComponentFeedIdB,
  0,
);
const compositeComponents = [
  {
    feedId: compositeComponentFeedIdA,
    sourceConfig: compositeComponentSourceConfigA.toBytes(),
    quantityX64: Q64,
  },
  {
    feedId: compositeComponentFeedIdB,
    sourceConfig: compositeComponentSourceConfigB.toBytes(),
    quantityX64: Q64 * 2n,
  },
];
const compositeConfigArgs = {
  creator: TEST_GOVERNANCE_AUTHORITY.toBytes(),
  quoteMint: MIMIR_MAINNET_USDC_MINT.toBytes(),
  cluster: "localnet" as const,
  priceExponent: -6,
  maxSnapshotAgeSlots: 8,
  maxComponentSnapshotAgeSlots: 8,
  maxComponentConfidenceBps: 100,
  maxComponentDispersionBps: 150,
  registryEpoch: 1n,
  configRevision: 1n,
  adminConfigRevisionAtCreation: 9n,
  refreshFeeLamports: 1_000n,
  components: compositeComponents,
};
const oneComponentCompositeConfigArgs = {
  ...compositeConfigArgs,
  components: [compositeComponents[0]],
};
const oneComponentCompositeFeedId = deriveCompositeFeedId(
  oneComponentCompositeConfigArgs,
);
const compositeSumOfPricesComponents = buildCompositeSumOfPricesComponents([
  {
    feedId: compositeComponentFeedIdB,
    sourceConfig: compositeComponentSourceConfigB.toBytes(),
  },
  {
    feedId: compositeComponentFeedIdA,
    sourceConfig: compositeComponentSourceConfigA.toBytes(),
    quantityX64: Q64 * 2n,
  },
]);
assert.equal(compositeSumOfPricesComponents.length, 2);
assert.equal(
  Buffer.from(compositeSumOfPricesComponents[0].feedId).equals(compositeComponentFeedIdA),
  true,
);
assert.equal(compositeSumOfPricesComponents[0].quantityX64, Q64 * 2n);
assert.equal(
  Buffer.from(compositeSumOfPricesComponents[1].feedId).equals(compositeComponentFeedIdB),
  true,
);
assert.equal(compositeSumOfPricesComponents[1].quantityX64, Q64);
assert.throws(
  () =>
    buildCompositeSumOfPricesComponents([
      {
        feedId: compositeComponentFeedIdA,
        sourceConfig: compositeComponentSourceConfigA.toBytes(),
        quantityX64: 0n,
      },
      {
        feedId: compositeComponentFeedIdB,
        sourceConfig: compositeComponentSourceConfigB.toBytes(),
      },
    ]),
  /InvalidCompositeQuantity/,
);
const compositeSumOfPricesConfig = buildCompositeSumOfPricesConfig({
  ...compositeConfigArgs,
  components: [
    {
      feedId: compositeComponentFeedIdB,
      sourceConfig: compositeComponentSourceConfigB.toBytes(),
    },
    {
      feedId: compositeComponentFeedIdA,
      sourceConfig: compositeComponentSourceConfigA.toBytes(),
      quantityX64: Q64 * 2n,
    },
  ],
});
assert.equal(compositeSumOfPricesConfig.components.length, 2);
assert.equal(
  Buffer.from(compositeSumOfPricesConfig.components[0].feedId).equals(
    compositeComponentFeedIdA,
  ),
  true,
);
assert.equal(compositeSumOfPricesConfig.components[0].quantityX64, Q64 * 2n);
assert.equal(
  Buffer.from(compositeSumOfPricesConfig.components[1].feedId).equals(
    compositeComponentFeedIdB,
  ),
  true,
);
assert.equal(compositeSumOfPricesConfig.components[1].quantityX64, Q64);
const compositeComponentSetHash =
  computeCompositeComponentSetHash(compositeConfigArgs);
const compositeFeedId = deriveCompositeFeedId(compositeConfigArgs);
assert.equal(compositeComponentSetHash.length, 32);
assert.equal(compositeFeedId.length, 32);
assert.equal(
  Buffer.from(deriveCompositeFeedId(compositeConfigArgs)).equals(compositeFeedId),
  true,
);
assert.equal(
  Buffer.from(
    deriveCompositeFeedId({
      ...compositeConfigArgs,
      components: [
        compositeComponents[0],
        { ...compositeComponents[1], quantityX64: Q64 * 3n },
      ],
    }),
  ).equals(compositeFeedId),
  false,
);
assert.equal(
  Buffer.from(
    deriveCompositeFeedId({
      ...compositeConfigArgs,
      creator: testPublicKey(239).toBytes(),
    }),
  ).equals(compositeFeedId),
  false,
);
assert.throws(
  () =>
    deriveCompositeFeedId({
      ...compositeConfigArgs,
      components: [],
    }),
  /InvalidCompositeComponentCount/,
);
assert.throws(
  () =>
    deriveCompositeFeedId({
      ...compositeConfigArgs,
      components: [compositeComponents[0], compositeComponents[0]],
    }),
  /DuplicateCompositeComponent/,
);
assert.throws(
  () =>
    deriveCompositeFeedId({
      ...compositeConfigArgs,
      components: [
        compositeComponents[0],
        { ...compositeComponents[1], quantityX64: 0n },
      ],
    }),
  /InvalidCompositeQuantity/,
);
const compositeHeader = encodeCompositeFeedConfigHeader(compositeConfigArgs);
assert.equal(compositeHeader.length, COMPOSITE_FEED_CONFIG_HEADER_LEN);
assert.equal(
  compositeHeader
    .subarray(COMPOSITE_CONFIG_OFFSETS.magic, COMPOSITE_CONFIG_OFFSETS.magic + 8)
    .equals(COMPOSITE_FEED_CONFIG_MAGIC),
  true,
);
const decodedCompositeConfig =
  decodeCompositeFeedConfigHeader(compositeHeader);
assert.equal(
  Buffer.from(decodedCompositeConfig.compositeFeedId).equals(compositeFeedId),
  true,
);
assert.equal(decodedCompositeConfig.componentCount, 2);
assert.equal(decodedCompositeConfig.components[1].quantityX64, Q64 * 2n);
assert.equal(decodedCompositeConfig.routeabilityCap, RouteabilityStatus.SafetyOnly);
assert.equal(decodedCompositeConfig.riskTier, RiskTier.Unrated);
const oneComponentCompositeHeader = encodeCompositeFeedConfigHeader(
  oneComponentCompositeConfigArgs,
);
const decodedOneComponentCompositeConfig = decodeCompositeFeedConfigHeader(
  oneComponentCompositeHeader,
);
assert.equal(decodedOneComponentCompositeConfig.componentCount, 1);
assert.equal(
  Buffer.from(decodedOneComponentCompositeConfig.components[0].feedId).equals(
    compositeComponentFeedIdA,
  ),
  true,
);
assert.throws(
  () => {
    const invalid = Buffer.from(compositeHeader);
    invalid[COMPOSITE_CONFIG_OFFSETS.routeabilityCap] = RouteabilityStatus.Disabled;
    decodeCompositeFeedConfigHeader(invalid);
  },
  /InvalidCompositeFeed/,
);

const [compositeFeedConfig] = findCompositeFeedConfigPda(compositeFeedId);
const [compositeSnapshot] = findCompositeSnapshotPda(compositeFeedId);
const [compositeFeeVault] = findFeedFeeVaultPda(compositeFeedId);
const [compositeFeedCollateralLock] = findFeedCollateralLockPda(compositeFeedId);
const createComposite = createCompositeFeedConfigV1Instruction({
  payer: payer.publicKey,
  authority: TEST_GOVERNANCE_AUTHORITY,
  registry,
  adminConfig,
  config: compositeConfigArgs,
});
const [oneComponentCompositeFeedConfig] = findCompositeFeedConfigPda(
  oneComponentCompositeFeedId,
);
const createOneComponentComposite = createCompositeFeedConfigV1Instruction({
  payer: payer.publicKey,
  authority: TEST_GOVERNANCE_AUTHORITY,
  registry,
  adminConfig,
  config: oneComponentCompositeConfigArgs,
});
const createCompositeWithCollateral = createCompositeFeedConfigV1Instruction({
  payer: payer.publicKey,
  authority: TEST_GOVERNANCE_AUTHORITY,
  registry,
  adminConfig,
  config: compositeConfigArgs,
  collateral: {
    feedCollateralLock: compositeFeedCollateralLock,
    creatorCollateralTokenAccount: testPublicKey(242),
    collateralMint: MIMIR_MAINNET_COLA_MINT,
    cluster: "localnet",
  },
});
const createCompositeWithMainnetColaCollateral =
  createCompositeFeedConfigV1Instruction({
    payer: payer.publicKey,
    authority: TEST_GOVERNANCE_AUTHORITY,
    registry,
    adminConfig,
    config: compositeConfigArgs,
    collateral: {
      feedCollateralLock: compositeFeedCollateralLock,
      creatorCollateralTokenAccount: testPublicKey(342),
      collateralMint: MIMIR_MAINNET_COLA_MINT,
      cluster: "mainnet",
    },
  });
const createCompositeFromReversedInput = createCompositeFeedConfigV1Instruction({
  payer: payer.publicKey,
  authority: TEST_GOVERNANCE_AUTHORITY,
  registry,
  adminConfig,
  config: {
    ...compositeConfigArgs,
    components: [compositeComponents[1], compositeComponents[0]],
  },
});
assert.equal(
  createComposite.data.length,
  1 + CREATE_COMPOSITE_FEED_CONFIG_V1_LEN,
);
assert.equal(createComposite.data[0], CREATE_COMPOSITE_FEED_CONFIG_V1_TAG);
assert.equal(
  createComposite.data.readBigUInt64LE(1 + COMPOSITE_FEED_CONFIG_HEADER_LEN),
  1_000n,
);
assert.equal(createComposite.keys.length, 9);
assert.equal(createComposite.keys[1].pubkey.equals(TEST_GOVERNANCE_AUTHORITY), true);
assert.equal(createComposite.keys[3].pubkey.equals(compositeFeedConfig), true);
assert.equal(createComposite.keys[5].pubkey.equals(compositeFeeVault), true);
assert.equal(createComposite.keys[7].pubkey.equals(compositeComponentSourceConfigA), true);
assert.equal(createComposite.keys[8].pubkey.equals(compositeComponentSourceConfigB), true);
assert.equal(createOneComponentComposite.keys.length, 8);
assert.equal(
  createOneComponentComposite.keys[3].pubkey.equals(oneComponentCompositeFeedConfig),
  true,
);
assert.equal(
  createOneComponentComposite.keys[7].pubkey.equals(compositeComponentSourceConfigA),
  true,
);
assert.equal(createCompositeWithCollateral.keys.length, 13);
assert.equal(
  createCompositeWithCollateral.keys[9].pubkey.equals(compositeFeedCollateralLock),
  true,
);
assert.equal(
  createCompositeWithCollateral.keys[11].pubkey.equals(MIMIR_MAINNET_COLA_MINT),
  true,
);
assert.equal(createCompositeWithCollateral.keys[11].isWritable, true);
assert.equal(createCompositeWithMainnetColaCollateral.keys.length, 13);
assert.equal(
  createCompositeWithMainnetColaCollateral.keys[11].pubkey.equals(
    MIMIR_MAINNET_COLA_MINT,
  ),
  true,
);
assert.equal(
  createCompositeWithMainnetColaCollateral.keys[12].pubkey.equals(
    SPL_TOKEN_PROGRAM_ID,
  ),
  true,
);
assert.throws(
  () =>
    createCompositeFeedConfigV1Instruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry: testPublicKey(246),
      adminConfig,
      config: compositeConfigArgs,
    }),
  /InvalidRegistryAddress/,
);
assert.throws(
  () =>
    createCompositeFeedConfigV1Instruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry,
      adminConfig: testPublicKey(247),
      config: compositeConfigArgs,
    }),
  /InvalidAdminConfigAddress/,
);
assert.equal(
  createCompositeFromReversedInput.keys[7].pubkey.equals(compositeComponentSourceConfigA),
  true,
);
assert.throws(
  () =>
    createCompositeFeedConfigV1Instruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry,
      adminConfig,
      config: compositeConfigArgs,
      collateral: {
        feedCollateralLock: compositeFeedCollateralLock,
        creatorCollateralTokenAccount: testPublicKey(242),
        collateralMint: MIMIR_MAINNET_COLA_MINT,
        tokenProgram: SPL_TOKEN_2022_PROGRAM_ID,
        cluster: "localnet",
      },
    }),
  /InvalidFeedCollateralTokenProgram/,
);
assert.equal(
  createCompositeFromReversedInput.keys[8].pubkey.equals(compositeComponentSourceConfigB),
  true,
);
assert.throws(
  () =>
    createCompositeFeedConfigV1Instruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry,
      adminConfig,
      config: { ...compositeConfigArgs, refreshFeeLamports: 0n },
    }),
  /InvalidRefreshFee/,
);
assert.throws(
  () =>
    createCompositeFeedConfigV1Instruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry,
      adminConfig,
      config: compositeConfigArgs,
      collateral: {
        feedCollateralLock: compositeFeedCollateralLock,
        creatorCollateralTokenAccount: testPublicKey(242),
        collateralMint: testPublicKey(243),
        cluster: "localnet",
      },
    }),
  /UnsupportedFeedCreationCollateralMint/,
);
assert.throws(
  () =>
    createCompositeFeedConfigV1Instruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry,
      adminConfig,
      config: {
        ...compositeConfigArgs,
        cluster: "localnet",
        quoteMint: testPublicKey(245).toBuffer(),
      },
    }),
  /InvalidCompositeQuoteMint/,
);
assert.throws(
  () =>
    createCompositeFeedConfigV1Instruction({
      payer: payer.publicKey,
      authority: testPublicKey(240),
      registry,
      adminConfig,
      config: compositeConfigArgs,
    }),
  /InvalidCompositeCreator/,
);

const compositeRefreshArgs = {
  compositeFeedId,
  expectedConfigRevision: 1n,
  expectedPrevSnapshotRevision: 0n,
  expectedNewSnapshotRevision: 1n,
  componentCount: 2,
  expectedComponentSourceConfigRevisions: [1n, 1n],
  maxRefreshFeeLamports: 1_000n,
};
const compositeRefreshData =
  encodeRefreshCompositeSnapshotV1Data(compositeRefreshArgs);
assert.equal(
  compositeRefreshData.length,
  1 + REFRESH_COMPOSITE_SNAPSHOT_V1_LEN,
);
assert.equal(compositeRefreshData[0], REFRESH_COMPOSITE_SNAPSHOT_V1_TAG);
assert.equal(
  compositeRefreshData.readBigUInt64LE(1 + 32 + 8 + 8 + 8 + 1 + 16),
  0n,
);
const compositeNoopRefreshData = encodeRefreshCompositeSnapshotV1Data({
  ...compositeRefreshArgs,
  expectedPrevSnapshotRevision: 7n,
  expectedNewSnapshotRevision: 7n,
});
assert.equal(
  compositeNoopRefreshData.readBigUInt64LE(1 + 32 + 8),
  7n,
);
assert.equal(
  compositeNoopRefreshData.readBigUInt64LE(1 + 32 + 8 + 8),
  7n,
);
assert.throws(
  () =>
    encodeRefreshCompositeSnapshotV1Data({
      ...compositeRefreshArgs,
      expectedComponentSourceConfigRevisions: [2n, 1n],
    }),
  /InvalidComponentSourceConfigRevision/,
);
assert.throws(
  () =>
    encodeRefreshCompositeSnapshotV1Data({
      ...compositeRefreshArgs,
      expectedPrevSnapshotRevision: 7n,
      expectedNewSnapshotRevision: 9n,
    }),
  /InvalidRefreshCompositeSnapshotArgs/,
);
const [componentSourceRingA] = findSourceRingPda(compositeComponents[0].feedId, 0, 1);
const [componentSourceRingB] = findSourceRingPda(compositeComponents[1].feedId, 0, 1);
const refreshComposite = createRefreshCompositeSnapshotV1Instruction({
  payer: payer.publicKey,
  registry,
  adminConfig,
  treasury: testPublicKey(270),
  config: decodedCompositeConfig,
  refresh: compositeRefreshArgs,
  componentSourceRings: [componentSourceRingA, componentSourceRingB],
});
assert.equal(refreshComposite.keys.length, 12);
assert.equal(refreshComposite.keys[1].pubkey.equals(compositeSnapshot), true);
assert.equal(refreshComposite.keys[2].pubkey.equals(compositeFeedConfig), true);
assert.equal(refreshComposite.keys[3].pubkey.equals(registry), true);
assert.equal(refreshComposite.keys[4].pubkey.equals(adminConfig), true);
assert.equal(refreshComposite.keys[5].pubkey.equals(compositeFeeVault), true);
assert.equal(refreshComposite.keys[6].pubkey.equals(testPublicKey(270)), true);
assert.equal(refreshComposite.keys[8].pubkey.equals(componentSourceRingA), true);
assert.equal(refreshComposite.keys[9].pubkey.equals(compositeComponentSourceConfigA), true);
assert.equal(refreshComposite.keys[10].pubkey.equals(componentSourceRingB), true);
assert.equal(refreshComposite.keys[11].pubkey.equals(compositeComponentSourceConfigB), true);
assert.throws(
  () =>
    createRefreshCompositeSnapshotV1Instruction({
      payer: payer.publicKey,
      registry,
      adminConfig,
      treasury: testPublicKey(270),
      compositeFeedConfig: testPublicKey(241),
      config: decodedCompositeConfig,
      refresh: compositeRefreshArgs,
      componentSourceRings: [componentSourceRingA, componentSourceRingB],
    }),
  /InvalidCompositeFeedConfig/,
);
assert.throws(
  () =>
    createRefreshCompositeSnapshotV1Instruction({
      payer: payer.publicKey,
      registry,
      adminConfig,
      treasury: testPublicKey(270),
      config: decodedCompositeConfig,
      refresh: { ...compositeRefreshArgs, componentCount: 1 },
      componentSourceRings: [componentSourceRingA],
    }),
  /InvalidCompositeComponentCount/,
);
const [oneComponentCompositeSnapshot] = findCompositeSnapshotPda(
  oneComponentCompositeFeedId,
);
const oneComponentCompositeRefresh = createRefreshCompositeSnapshotV1Instruction({
  payer: payer.publicKey,
  registry,
  adminConfig,
  treasury: testPublicKey(270),
  config: decodedOneComponentCompositeConfig,
  refresh: {
    ...compositeRefreshArgs,
    compositeFeedId: oneComponentCompositeFeedId,
    componentCount: 1,
    expectedComponentSourceConfigRevisions: [1n],
  },
  componentSourceRings: [componentSourceRingA],
});
assert.equal(oneComponentCompositeRefresh.keys.length, 10);
assert.equal(
  oneComponentCompositeRefresh.keys[1].pubkey.equals(oneComponentCompositeSnapshot),
  true,
);
assert.equal(
  oneComponentCompositeRefresh.keys[9].pubkey.equals(compositeComponentSourceConfigA),
  true,
);
const compositeConsumerInstruction = new TransactionInstruction({
  programId: testPublicKey(242),
  keys: [
    {
      pubkey: compositeSnapshot,
      isSigner: false,
      isWritable: false,
    },
    {
      pubkey: compositeFeedConfig,
      isSigner: false,
      isWritable: false,
    },
  ],
  data: Buffer.from([7]),
});
const fusedCompositeConsumerInstruction = new TransactionInstruction({
  programId: testPublicKey(243),
  keys: [
    {
      pubkey: fiveCompositeSnapshotForFusedRefresh,
      isSigner: false,
      isWritable: false,
    },
    {
      pubkey: fiveCompositeFeedConfigForFusedRefresh,
      isSigner: false,
      isWritable: false,
    },
  ],
  data: Buffer.from([8]),
});
const compositeRefreshReadInstructions =
  createMimirCompositeRefreshReadConsumerInstructions({
    compositeSnapshot,
    compositeConfig: compositeFeedConfig,
    consumerInstruction: compositeConsumerInstruction,
    preReadInstructions: [refreshComposite],
  });
assert.equal(compositeRefreshReadInstructions.length, 2);
assert.equal(compositeRefreshReadInstructions[0], refreshComposite);
assert.equal(compositeRefreshReadInstructions[1], compositeConsumerInstruction);
const fusedCompositeRefreshReadInstructions =
  createMimirCompositeRefreshReadConsumerInstructions({
    compositeSnapshot: fiveCompositeSnapshotForFusedRefresh,
    compositeConfig: fiveCompositeFeedConfigForFusedRefresh,
    consumerInstruction: fusedCompositeConsumerInstruction,
    preReadInstructions: [refreshFiveCpmmComponentRingsAndComposite],
  });
assert.equal(fusedCompositeRefreshReadInstructions.length, 2);
assert.equal(
  fusedCompositeRefreshReadInstructions[0],
  refreshFiveCpmmComponentRingsAndComposite,
);
assert.equal(
  fusedCompositeRefreshReadInstructions[1],
  fusedCompositeConsumerInstruction,
);
const componentRingRefreshA = createRefreshSourceRingFromCpmmInstruction({
  payer: payer.publicKey,
  sourceRing: componentSourceRingA,
  sourceConfig: compositeComponentSourceConfigA,
  feedConfig: testPublicKey(245),
  sourcingPlan: testPublicKey(246),
  baseVault: testPublicKey(247),
  quoteVault: testPublicKey(248),
  poolOrMarket: testPublicKey(249),
  ammConfig: testPublicKey(257),
  refresh: {
    feedId: compositeComponents[0].feedId,
    sourceIndex: 0,
    ringVersion: 1,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedPrevNewestSlot: 5n,
    expectedPlanHash: TEST_PLAN_HASH,
  },
});
const componentRingRefreshB = createRefreshSourceRingFromCpmmInstruction({
  payer: payer.publicKey,
  sourceRing: componentSourceRingB,
  sourceConfig: compositeComponentSourceConfigB,
  feedConfig: testPublicKey(250),
  sourcingPlan: testPublicKey(251),
  baseVault: testPublicKey(252),
  quoteVault: testPublicKey(253),
  poolOrMarket: testPublicKey(254),
  ammConfig: testPublicKey(258),
  refresh: {
    feedId: compositeComponents[1].feedId,
    sourceIndex: 0,
    ringVersion: 1,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedPrevNewestSlot: 6n,
    expectedPlanHash: TEST_PLAN_HASH,
  },
});
assert.throws(() => createMimirCompositeRefreshReadConsumerInstructions({
  compositeSnapshot,
  compositeConfig: compositeFeedConfig,
  consumerInstruction: compositeConsumerInstruction,
  preReadInstructions: [componentRingRefreshA, componentRingRefreshB, refreshComposite],
}), /InvalidMimirAtomicRefreshInstruction/);
const compositeCpmmBatchRefresh =
  createRefreshCpmmComponentSourceRingsInstruction({
    payer: payer.publicKey,
    sources: [
      {
        sourceRing: componentSourceRingA,
        sourceConfig: compositeComponentSourceConfigA,
        feedConfig: testPublicKey(255),
        sourcingPlan: testPublicKey(1),
        baseVault: testPublicKey(2),
        quoteVault: testPublicKey(3),
        poolOrMarket: testPublicKey(4),
        refresh: {
          feedId: compositeComponents[0].feedId,
          sourceIndex: 0,
          ringVersion: 1,
          minSlotGap: 0,
          expectedSourceConfigRevision: 1n,
          expectedSourceSetRevision: 1n,
          expectedPrevNewestSlot: 5n,
          expectedPlanHash: TEST_PLAN_HASH,
        },
      },
      {
        sourceRing: componentSourceRingB,
        sourceConfig: compositeComponentSourceConfigB,
        feedConfig: testPublicKey(5),
        sourcingPlan: testPublicKey(6),
        baseVault: testPublicKey(7),
        quoteVault: testPublicKey(8),
        poolOrMarket: testPublicKey(9),
        refresh: {
          feedId: compositeComponents[1].feedId,
          sourceIndex: 0,
          ringVersion: 1,
          minSlotGap: 0,
          expectedSourceConfigRevision: 1n,
          expectedSourceSetRevision: 1n,
          expectedPrevNewestSlot: 6n,
          expectedPlanHash: TEST_PLAN_HASH,
        },
      },
    ],
  });
assert.throws(
  () => createMimirCompositeRefreshReadConsumerInstructions({
    compositeSnapshot,
    compositeConfig: compositeFeedConfig,
    consumerInstruction: compositeConsumerInstruction,
    preReadInstructions: [compositeCpmmBatchRefresh, refreshComposite],
  }),
  /InvalidMimirAtomicRefreshInstruction/,
);
const canonicalCompositeSolQuoteFeedId = deriveMintPairFeedId({
  mintAddress: MIMIR_SOL_MINT,
  quoteMintAddress: MIMIR_MAINNET_USDC_MINT,
  cluster: "localnet",
});
const [canonicalCompositeSolSourceConfig] = findSourceConfigPda(
  canonicalCompositeSolQuoteFeedId,
  0,
);
const [canonicalCompositeSolSourceRing] = findSourceRingPda(
  canonicalCompositeSolQuoteFeedId,
  0,
  1,
);
const canonicalCompositeSolSnapshot = findFeedSnapshotPda(
  canonicalCompositeSolQuoteFeedId,
)[0];
const canonicalCompositeSolFeedTwap = findFeedTwapPda(
  canonicalCompositeSolQuoteFeedId,
  0,
)[0];
const decodedCompositeConfigWithSolConversion = decodeCompositeFeedConfigHeader(
  encodeCompositeFeedConfigHeader({
    ...compositeConfigArgs,
    solConversionSourceConfig: canonicalCompositeSolSourceConfig.toBytes(),
  }),
);
const compositeFeedIdWithSolConversion = Buffer.from(
  decodedCompositeConfigWithSolConversion.compositeFeedId,
);
const [compositeFeedConfigWithSolConversion] = findCompositeFeedConfigPda(
  compositeFeedIdWithSolConversion,
);
const [compositeSnapshotWithSolConversion] = findCompositeSnapshotPda(
  compositeFeedIdWithSolConversion,
);
const refreshCompositeWithSolConversion = createRefreshCompositeSnapshotV1Instruction({
  payer: payer.publicKey,
  registry,
  adminConfig,
  treasury: testPublicKey(270),
  config: decodedCompositeConfigWithSolConversion,
  refresh: {
    ...compositeRefreshArgs,
    compositeFeedId: compositeFeedIdWithSolConversion,
  },
  componentSourceRings: [componentSourceRingA, componentSourceRingB],
  solUsdConversion: {
    sourceConfig: canonicalCompositeSolSourceConfig,
    snapshot: canonicalCompositeSolSnapshot,
  },
});
const compositeConsumerInstructionWithSolConversion = new TransactionInstruction({
  programId: testPublicKey(242),
  keys: [
    {
      pubkey: compositeSnapshotWithSolConversion,
      isSigner: false,
      isWritable: false,
    },
    {
      pubkey: compositeFeedConfigWithSolConversion,
      isSigner: false,
      isWritable: false,
    },
  ],
  data: Buffer.from([9]),
});
const fusedSolConversionRefresh =
  createRefreshFeedTwapFromRingsAndSnapshotInstruction({
    snapshot: canonicalCompositeSolSnapshot,
    feedConfig: testPublicKey(16),
    registry: testPublicKey(17),
    sourcingPlan: testPublicKey(18),
    feedTwap: canonicalCompositeSolFeedTwap,
    sourceConfigs: [canonicalCompositeSolSourceConfig],
    sourceRings: [canonicalCompositeSolSourceRing],
    refresh: {
      twapPolicy: {
        expectedFeedId: canonicalCompositeSolQuoteFeedId,
        twapVersion: 0,
        maxObservationAgeSlots: 5,
        minSourceCount: 1,
        expectedPrevRevision: 1n,
        expectedNewRevision: 2n,
      },
      maxTwapAgeSlots: 5,
      expectedPrevSnapshotRevision: 1n,
      expectedNewSnapshotRevision: 2n,
      sourceCount: 1,
    },
  });
const canonicalCompositeSolRingRefresh = createRefreshSourceRingFromCpmmInstruction({
  payer: payer.publicKey,
  sourceRing: canonicalCompositeSolSourceRing,
  sourceConfig: canonicalCompositeSolSourceConfig,
  feedConfig: testPublicKey(20),
  sourcingPlan: testPublicKey(21),
  baseVault: testPublicKey(22),
  quoteVault: testPublicKey(23),
  poolOrMarket: testPublicKey(24),
  ammConfig: testPublicKey(26),
  refresh: {
    feedId: canonicalCompositeSolQuoteFeedId,
    sourceIndex: 0,
    ringVersion: 1,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedPrevNewestSlot: 7n,
    expectedPlanHash: TEST_PLAN_HASH,
  },
});
const splitSolConversionTwapRefresh = createRefreshFeedTwapFromRingsInstruction({
  feedTwap: canonicalCompositeSolFeedTwap,
  sourcingPlan: testPublicKey(25),
  sourceRings: [canonicalCompositeSolSourceRing],
  policy: {
    expectedFeedId: canonicalCompositeSolQuoteFeedId,
    twapVersion: 0,
    maxObservationAgeSlots: 5,
    minSourceCount: 1,
    expectedPrevRevision: 1n,
    expectedNewRevision: 2n,
  },
});
assert.throws(
  () => createMimirCompositeRefreshReadConsumerInstructions({
    compositeSnapshot: compositeSnapshotWithSolConversion,
    compositeConfig: compositeFeedConfigWithSolConversion,
    consumerInstruction: compositeConsumerInstructionWithSolConversion,
    preReadInstructions: [
      fusedSolConversionRefresh,
      componentRingRefreshA,
      componentRingRefreshB,
      refreshCompositeWithSolConversion,
    ],
  }),
  /InvalidMimirAtomicRefreshInstruction/,
);
assert.throws(
  () => createMimirCompositeRefreshReadConsumerInstructions({
    compositeSnapshot: compositeSnapshotWithSolConversion,
    compositeConfig: compositeFeedConfigWithSolConversion,
    consumerInstruction: compositeConsumerInstructionWithSolConversion,
    preReadInstructions: [
      canonicalCompositeSolRingRefresh,
      fusedSolConversionRefresh,
      componentRingRefreshA,
      componentRingRefreshB,
      refreshCompositeWithSolConversion,
    ],
  }),
  /InvalidMimirAtomicRefreshInstruction/,
);
const fusedWrongSolConversionRefresh =
  createRefreshFeedTwapFromRingsAndSnapshotInstruction({
    snapshot: testPublicKey(19),
    feedConfig: testPublicKey(16),
    registry: testPublicKey(17),
    sourcingPlan: testPublicKey(18),
    feedTwap: canonicalCompositeSolFeedTwap,
    sourceConfigs: [canonicalCompositeSolSourceConfig],
    sourceRings: [canonicalCompositeSolSourceRing],
    refresh: {
      twapPolicy: {
        expectedFeedId: canonicalCompositeSolQuoteFeedId,
        twapVersion: 0,
        maxObservationAgeSlots: 5,
        minSourceCount: 1,
        expectedPrevRevision: 1n,
        expectedNewRevision: 2n,
      },
      maxTwapAgeSlots: 5,
      expectedPrevSnapshotRevision: 1n,
      expectedNewSnapshotRevision: 2n,
      sourceCount: 1,
    },
  });
assert.throws(
  () =>
    createMimirCompositeRefreshReadConsumerInstructions({
      compositeSnapshot: compositeSnapshotWithSolConversion,
      compositeConfig: compositeFeedConfigWithSolConversion,
      consumerInstruction: compositeConsumerInstructionWithSolConversion,
      preReadInstructions: [
        fusedWrongSolConversionRefresh,
        componentRingRefreshA,
        componentRingRefreshB,
        refreshCompositeWithSolConversion,
      ],
    }),
  /InvalidMimirAtomicRefreshInstruction/,
);
assert.throws(
  () =>
    createMimirCompositeRefreshReadConsumerInstructions({
      compositeSnapshot: compositeSnapshotWithSolConversion,
      compositeConfig: compositeFeedConfigWithSolConversion,
      consumerInstruction: compositeConsumerInstructionWithSolConversion,
      preReadInstructions: [
        canonicalCompositeSolRingRefresh,
        splitSolConversionTwapRefresh,
        componentRingRefreshA,
        componentRingRefreshB,
        refreshCompositeWithSolConversion,
      ],
    }),
  /InvalidMimirAtomicRefreshInstruction/,
);
const alternateCompositeProgramId = testPublicKey(243);
const [alternateCompositeSnapshot] = findCompositeSnapshotPda(
  compositeFeedId,
  alternateCompositeProgramId,
);
const [alternateCompositeFeedConfig] = findCompositeFeedConfigPda(
  compositeFeedId,
  alternateCompositeProgramId,
);
const [alternateCompositeRegistry] = findOracleRegistryPda(0, alternateCompositeProgramId);
const [alternateAdmin] = findAdminConfigPda(1, alternateCompositeProgramId);
const alternateRefreshComposite = createRefreshCompositeSnapshotV1Instruction({
  payer: payer.publicKey,
  registry: alternateCompositeRegistry,
  adminConfig: alternateAdmin,
  treasury: testPublicKey(270),
  programId: alternateCompositeProgramId,
  compositeSnapshot: alternateCompositeSnapshot,
  compositeFeedConfig: alternateCompositeFeedConfig,
  config: decodedCompositeConfig,
  refresh: compositeRefreshArgs,
  componentSourceRings: [componentSourceRingA, componentSourceRingB],
});
const alternateCompositeConsumerInstruction = new TransactionInstruction({
  programId: testPublicKey(244),
  keys: [
    {
      pubkey: alternateCompositeSnapshot,
      isSigner: false,
      isWritable: false,
    },
    {
      pubkey: alternateCompositeFeedConfig,
      isSigner: false,
      isWritable: false,
    },
  ],
  data: Buffer.from([8]),
});
assert.throws(
  () =>
    createMimirCompositeRefreshReadConsumerInstructions({
      compositeSnapshot: alternateCompositeSnapshot,
      compositeConfig: alternateCompositeFeedConfig,
      consumerInstruction: alternateCompositeConsumerInstruction,
      preReadInstructions: [alternateRefreshComposite],
    }),
  /InvalidMimirAtomicRefreshInstruction/,
);
const alternateCompositeRefreshReadInstructions =
  createMimirCompositeRefreshReadConsumerInstructions({
    compositeSnapshot: alternateCompositeSnapshot,
    compositeConfig: alternateCompositeFeedConfig,
    consumerInstruction: alternateCompositeConsumerInstruction,
    preReadInstructions: [alternateRefreshComposite],
    programId: alternateCompositeProgramId,
  });
assert.equal(alternateCompositeRefreshReadInstructions.length, 2);
assert.equal(
  alternateCompositeRefreshReadInstructions[0],
  alternateRefreshComposite,
);
assert.equal(
  alternateCompositeRefreshReadInstructions[1],
  alternateCompositeConsumerInstruction,
);
assert.throws(
  () =>
    createMimirCompositeRefreshReadConsumerInstructions({
      compositeSnapshot,
      compositeConfig: compositeFeedConfig,
      preReadInstructions: [refreshComposite],
      consumerInstruction: new TransactionInstruction({
        programId: testPublicKey(242),
        keys: [
          {
            pubkey: compositeFeedConfig,
            isSigner: false,
            isWritable: false,
          },
        ],
        data: Buffer.from([7]),
      }),
    }),
  /ConsumerMissingSnapshotRead/,
);
assert.throws(
  () =>
    createMimirCompositeRefreshReadConsumerInstructions({
      compositeSnapshot,
      compositeConfig: compositeFeedConfig,
      consumerInstruction: compositeConsumerInstruction,
      preReadInstructions: [
        createRefreshSourceRingFromCpmmInstruction({
          payer: payer.publicKey,
          sourceRing: testPublicKey(10),
          sourceConfig: compositeComponentSourceConfigA,
          feedConfig: testPublicKey(11),
          sourcingPlan: testPublicKey(12),
          baseVault: testPublicKey(13),
          quoteVault: testPublicKey(14),
          poolOrMarket: testPublicKey(15),
          ammConfig: testPublicKey(16),
          refresh: {
            feedId: compositeComponents[0].feedId,
            sourceIndex: 0,
            ringVersion: 1,
            minSlotGap: 0,
            expectedSourceConfigRevision: 1n,
            expectedSourceSetRevision: 1n,
            expectedPrevNewestSlot: 5n,
            expectedPlanHash: TEST_PLAN_HASH,
          },
        }),
        refreshComposite,
      ],
    }),
  /InvalidMimirAtomicRefreshInstruction/,
);
assert.throws(
  () =>
    createMimirCompositeRefreshReadConsumerInstructions({
      compositeSnapshot,
      compositeConfig: compositeFeedConfig,
      preReadInstructions: [refreshComposite],
      consumerInstruction: new TransactionInstruction({
        programId: testPublicKey(242),
        keys: [
          {
            pubkey: compositeSnapshot,
            isSigner: false,
            isWritable: true,
          },
        ],
        data: Buffer.from([7]),
      }),
    }),
  /ConsumerWritesVerifiedOracleAccount/,
);
assert.throws(
  () =>
    createMimirCompositeRefreshReadConsumerInstructions({
      compositeSnapshot,
      compositeConfig: compositeFeedConfig,
      consumerInstruction: compositeConsumerInstruction,
      preReadInstructions: [],
    }),
  /MissingMimirAtomicRefreshInstruction/,
);
assert.throws(
  () =>
    createMimirCompositeRefreshReadConsumerInstructions({
      compositeSnapshot,
      compositeConfig: compositeFeedConfig,
      consumerInstruction: compositeConsumerInstruction,
      preReadInstructions: [fusedRingsSnapshot],
    }),
  /InvalidMimirAtomicRefreshInstruction/,
);

const compositeSnapshotHeader = Buffer.alloc(COMPOSITE_SNAPSHOT_HEADER_LEN);
COMPOSITE_SNAPSHOT_MAGIC.copy(
  compositeSnapshotHeader,
  COMPOSITE_SNAPSHOT_OFFSETS.magic,
);
compositeSnapshotHeader.writeUInt16LE(0, COMPOSITE_SNAPSHOT_OFFSETS.version);
compositeSnapshotHeader.writeUInt16LE(
  COMPOSITE_SNAPSHOT_HEADER_LEN,
  COMPOSITE_SNAPSHOT_OFFSETS.headerLen,
);
Buffer.from(compositeFeedId).copy(
  compositeSnapshotHeader,
  COMPOSITE_SNAPSHOT_OFFSETS.feedId,
);
compositeFeedConfig.toBuffer().copy(
  compositeSnapshotHeader,
  COMPOSITE_SNAPSHOT_OFFSETS.compositeConfig,
);
compositeSnapshotHeader.writeBigUInt64LE(1n, COMPOSITE_SNAPSHOT_OFFSETS.registryEpoch);
compositeSnapshotHeader.writeBigUInt64LE(1n, COMPOSITE_SNAPSHOT_OFFSETS.configRevision);
compositeSnapshotHeader.writeBigUInt64LE(1n, COMPOSITE_SNAPSHOT_OFFSETS.snapshotRevision);
compositeSnapshotHeader[COMPOSITE_SNAPSHOT_OFFSETS.status] = SnapshotStatus.Fresh;
compositeSnapshotHeader[COMPOSITE_SNAPSHOT_OFFSETS.routeabilityStatus] =
  RouteabilityStatus.SafetyOnly;
compositeSnapshotHeader[COMPOSITE_SNAPSHOT_OFFSETS.riskTier] = RiskTier.Unrated;
compositeSnapshotHeader[COMPOSITE_SNAPSHOT_OFFSETS.snapshotSource] =
  SnapshotSource.Composite;
compositeSnapshotHeader[COMPOSITE_SNAPSHOT_OFFSETS.freshnessProfile] =
  FreshnessProfile.Hot0;
compositeSnapshotHeader[COMPOSITE_SNAPSHOT_OFFSETS.componentCount] = 2;
compositeSnapshotHeader[COMPOSITE_SNAPSHOT_OFFSETS.quoteStatus] = QuoteStatus.Ok;
compositeSnapshotHeader.writeBigUInt64LE(100n, COMPOSITE_SNAPSHOT_OFFSETS.snapshotSlot);
compositeSnapshotHeader.writeBigUInt64LE(108n, COMPOSITE_SNAPSHOT_OFFSETS.validUntilSlot);
compositeSnapshotHeader.writeBigInt64LE(
  1_765_000_000n,
  COMPOSITE_SNAPSHOT_OFFSETS.snapshotUnixTs,
);
compositeSnapshotHeader.writeBigUInt64LE(
  99n,
  COMPOSITE_SNAPSHOT_OFFSETS.oldestComponentSnapshotSlot,
);
compositeSnapshotHeader.writeBigUInt64LE(
  98n,
  COMPOSITE_SNAPSHOT_OFFSETS.oldestComponentActivitySlot,
);
compositeSnapshotHeader.writeBigUInt64LE(3_000_000n, COMPOSITE_SNAPSHOT_OFFSETS.priceMantissa);
compositeSnapshotHeader.writeInt32LE(-6, COMPOSITE_SNAPSHOT_OFFSETS.priceExponent);
compositeSnapshotHeader.writeUInt16LE(100, COMPOSITE_SNAPSHOT_OFFSETS.confidenceBps);
compositeSnapshotHeader.writeUInt16LE(150, COMPOSITE_SNAPSHOT_OFFSETS.dispersionBps);
writeTestU128(compositeSnapshotHeader, COMPOSITE_SNAPSHOT_OFFSETS.priceX64, Q64 * 3n);
writeTestU128(compositeSnapshotHeader, COMPOSITE_SNAPSHOT_OFFSETS.priceLowerX64, Q64 * 2n);
writeTestU128(compositeSnapshotHeader, COMPOSITE_SNAPSHOT_OFFSETS.priceUpperX64, Q64 * 4n);
writeTestU128(compositeSnapshotHeader, COMPOSITE_SNAPSHOT_OFFSETS.maxRecommendedNotional, 1_000n);
writeTestU128(compositeSnapshotHeader, COMPOSITE_SNAPSHOT_OFFSETS.manipulationCostFloor, 2_000n);
compositeComponentSetHash.copy(
  compositeSnapshotHeader,
  COMPOSITE_SNAPSHOT_OFFSETS.componentSetHash,
);
compositeSnapshotHeader[COMPOSITE_SNAPSHOT_OFFSETS.anchorProvider] =
  AnchorProvider.None;
compositeSnapshotHeader[COMPOSITE_SNAPSHOT_OFFSETS.anchorStatus] =
  AnchorStatus.Missing;
const compositeSnapshotComponents = compositeComponents.map((component, index) => ({
  feedId: component.feedId,
  snapshotRevision: BigInt(index + 2),
  snapshotSlot: BigInt(99 + index),
  priceX64: Q64,
  contributionX64: component.quantityX64,
}));
for (let index = 0; index < compositeComponents.length; index += 1) {
  const offset =
    COMPOSITE_SNAPSHOT_OFFSETS.components +
    index * COMPOSITE_SNAPSHOT_COMPONENT_LEN;
  Buffer.from(compositeSnapshotComponents[index].feedId).copy(
    compositeSnapshotHeader,
    offset + COMPOSITE_SNAPSHOT_COMPONENT_OFFSETS.feedId,
  );
  compositeSnapshotHeader.writeBigUInt64LE(
    compositeSnapshotComponents[index].snapshotRevision,
    offset + COMPOSITE_SNAPSHOT_COMPONENT_OFFSETS.snapshotRevision,
  );
  compositeSnapshotHeader.writeBigUInt64LE(
    compositeSnapshotComponents[index].snapshotSlot,
    offset + COMPOSITE_SNAPSHOT_COMPONENT_OFFSETS.snapshotSlot,
  );
  writeTestU128(
    compositeSnapshotHeader,
    offset + COMPOSITE_SNAPSHOT_COMPONENT_OFFSETS.priceX64,
    compositeSnapshotComponents[index].priceX64,
  );
  writeTestU128(
    compositeSnapshotHeader,
    offset + COMPOSITE_SNAPSHOT_COMPONENT_OFFSETS.contributionX64,
    compositeSnapshotComponents[index].contributionX64,
  );
}
const compositeComponentSnapshotHash = computeCompositeComponentSnapshotHash({
  componentCount: 2,
  components: compositeSnapshotComponents,
});
compositeComponentSnapshotHash.copy(
  compositeSnapshotHeader,
  COMPOSITE_SNAPSHOT_OFFSETS.componentSnapshotHash,
);
const decodedCompositeSnapshot =
  decodeCompositeSnapshotHeader(compositeSnapshotHeader);
assert.deepEqual(
  decodeMimirBrowserCompositeSnapshotHeader(compositeSnapshotHeader),
  decodedCompositeSnapshot,
);
assert.equal(decodedCompositeSnapshot.componentCount, 2);
assert.equal(decodedCompositeSnapshot.snapshotSource, SnapshotSource.Composite);
assert.equal(decodedCompositeSnapshot.priceX64, Q64 * 3n);
assert.equal(decodedCompositeSnapshot.components[1].contributionX64, Q64 * 2n);
const compositeSnapshotAddress = bytesAddress(compositeSnapshot.toBytes());
const compositeSnapshotOwner = bytesAddress(MIMIR_PROGRAM_ID.toBytes());
const compositeSnapshotAccount = {
  address: compositeSnapshotAddress,
  owner: compositeSnapshotOwner,
  executable: false,
  lamports: 1n,
  data: compositeSnapshotHeader,
};
const compositeSnapshotBeforeHash = Buffer.from(compositeSnapshotHeader);
const compositeSemanticHash = await createMimirBetaReconciliationSemanticHash({
  codec: "composite-snapshot-v1",
  address: compositeSnapshotAddress,
  account: compositeSnapshotAccount,
  transactionSlot: 100n,
  blockTime: null,
});
assert.equal(typeof compositeSemanticHash, "string");
assert.deepEqual(compositeSnapshotHeader, compositeSnapshotBeforeHash, "Composite semantic hashing must not mutate Buffer input");
assert.equal(compositeSemanticHash, await createMimirBetaReconciliationSemanticHash({
  codec: "composite-snapshot-v1", address: compositeSnapshotAddress,
  account: { ...compositeSnapshotAccount, data: Uint8Array.from(compositeSnapshotHeader) }, transactionSlot: 100n, blockTime: null,
}), "Composite Buffer and Uint8Array semantic hashes must match");
assert.equal(compositeSemanticHash, await createMimirBetaReconciliationSemanticHash({
  codec: "composite-snapshot-v1", address: compositeSnapshotAddress,
  account: compositeSnapshotAccount, transactionSlot: 100n, blockTime: null,
}), "Composite repeat hash must be stable");
const compositeBacking = Buffer.alloc(compositeSnapshotHeader.length + 8, 0xa5);
compositeSnapshotHeader.copy(compositeBacking, 4); const compositeOffsetView = compositeBacking.subarray(4, -4);
const compositeBackingBeforeHash = Buffer.from(compositeBacking);
assert.equal(compositeSemanticHash, await createMimirBetaReconciliationSemanticHash({
  codec: "composite-snapshot-v1", address: compositeSnapshotAddress,
  account: { ...compositeSnapshotAccount, data: compositeOffsetView }, transactionSlot: 100n, blockTime: null,
}), "Composite offset Buffer view hash must match");
assert.deepEqual(compositeBacking, compositeBackingBeforeHash, "Composite hashing must not mutate offset Buffer backing bytes");
await assert.rejects(
  createMimirBetaReconciliationSemanticHash({
    codec: "composite-snapshot-v1",
    address: compositeSnapshotAddress,
    account: { ...compositeSnapshotAccount, data: Uint8Array.from(compositeSnapshotHeader, (value, index) =>
      index === COMPOSITE_SNAPSHOT_OFFSETS.compositeConfig ? value ^ 1 : value) },
    transactionSlot: 100n,
    blockTime: null,
  }),
  /config PDA is invalid/,
);
const verifiedCompositeSnapshot = verifyCompositeSnapshotAccount({
  snapshot: compositeSnapshot,
  owner: MIMIR_PROGRAM_ID,
  data: compositeSnapshotHeader,
  clockSlot: 104n,
  expectedCompositeFeedId: compositeFeedId,
  config: {
    pubkey: compositeFeedConfig,
    owner: MIMIR_PROGRAM_ID,
    data: compositeHeader,
  },
});
assert.equal(verifiedCompositeSnapshot.snapshotRevision, 1n);
assert.throws(
  () => {
    const invalid = Buffer.from(compositeSnapshotHeader);
    invalid[COMPOSITE_SNAPSHOT_OFFSETS.componentSnapshotHash] ^= 1;
    verifyCompositeSnapshotAccount({
      snapshot: compositeSnapshot,
      owner: MIMIR_PROGRAM_ID,
      data: invalid,
      clockSlot: 104n,
    });
  },
  /InvalidCompositeSnapshot/,
);
assert.throws(
  () => {
    const invalid = Buffer.from(compositeSnapshotHeader);
    invalid.writeBigUInt64LE(105n, COMPOSITE_SNAPSHOT_OFFSETS.oldestComponentActivitySlot);
    verifyCompositeSnapshotAccount({
      snapshot: compositeSnapshot,
      owner: MIMIR_PROGRAM_ID,
      data: invalid,
      clockSlot: 104n,
      config: {
        pubkey: compositeFeedConfig,
        owner: MIMIR_PROGRAM_ID,
        data: compositeHeader,
      },
    });
  },
  /InvalidCompositeSnapshot/,
);
assert.throws(
  () => {
    const invalid = Buffer.from(compositeSnapshotHeader);
    writeTestU128(
      invalid,
      COMPOSITE_SNAPSHOT_OFFSETS.components +
        COMPOSITE_SNAPSHOT_COMPONENT_LEN +
        COMPOSITE_SNAPSHOT_COMPONENT_OFFSETS.contributionX64,
      Q64 * 3n,
    );
    computeCompositeComponentSnapshotHash({
      componentCount: 2,
      components: [
        compositeSnapshotComponents[0],
        {
          ...compositeSnapshotComponents[1],
          contributionX64: Q64 * 3n,
        },
      ],
    }).copy(invalid, COMPOSITE_SNAPSHOT_OFFSETS.componentSnapshotHash);
    verifyCompositeSnapshotAccount({
      snapshot: compositeSnapshot,
      owner: MIMIR_PROGRAM_ID,
      data: invalid,
      clockSlot: 104n,
      config: {
        pubkey: compositeFeedConfig,
        owner: MIMIR_PROGRAM_ID,
        data: compositeHeader,
      },
    });
  },
  /InvalidCompositeSnapshot/,
);
assert.throws(
  () => {
    const invalid = Buffer.from(compositeSnapshotHeader);
    writeTestU128(
      invalid,
      COMPOSITE_SNAPSHOT_OFFSETS.components +
        COMPOSITE_SNAPSHOT_COMPONENT_OFFSETS.contributionX64,
      Q64 * 2n,
    );
    writeTestU128(
      invalid,
      COMPOSITE_SNAPSHOT_OFFSETS.components +
        COMPOSITE_SNAPSHOT_COMPONENT_LEN +
        COMPOSITE_SNAPSHOT_COMPONENT_OFFSETS.contributionX64,
      Q64,
    );
    computeCompositeComponentSnapshotHash({
      componentCount: 2,
      components: [
        {
          ...compositeSnapshotComponents[0],
          contributionX64: Q64 * 2n,
        },
        {
          ...compositeSnapshotComponents[1],
          contributionX64: Q64,
        },
      ],
    }).copy(invalid, COMPOSITE_SNAPSHOT_OFFSETS.componentSnapshotHash);
    verifyCompositeSnapshotAccount({
      snapshot: compositeSnapshot,
      owner: MIMIR_PROGRAM_ID,
      data: invalid,
      clockSlot: 104n,
      config: {
        pubkey: compositeFeedConfig,
        owner: MIMIR_PROGRAM_ID,
        data: compositeHeader,
      },
    });
  },
  /InvalidCompositeSnapshot/,
);
assert.throws(
  () =>
    verifyCompositeSnapshotAccount({
      snapshot: compositeSnapshot,
      owner: MIMIR_PROGRAM_ID,
      data: compositeSnapshotHeader,
      clockSlot: 109n,
    }),
  /StaleCompositeSnapshot/,
);
assert.throws(
  () => {
    const invalid = Buffer.from(compositeSnapshotHeader);
    invalid[COMPOSITE_SNAPSHOT_OFFSETS.snapshotSource] = SnapshotSource.Deep;
    decodeCompositeSnapshotHeader(invalid);
  },
  /InvalidCompositeSnapshot/,
);
assert.throws(
  () => {
    const invalid = Buffer.from(compositeSnapshotHeader);
    invalid[COMPOSITE_SNAPSHOT_OFFSETS.riskTier] = RiskTier.TierC;
    decodeCompositeSnapshotHeader(invalid);
  },
  /InvalidCompositeSnapshot/,
);
assert.throws(
  () => {
    const invalid = Buffer.from(compositeSnapshotHeader);
    invalid[COMPOSITE_SNAPSHOT_OFFSETS.routeabilityStatus] =
      RouteabilityStatus.TierB;
    decodeCompositeSnapshotHeader(invalid);
  },
  /InvalidCompositeSnapshot/,
);

const governedRegistry = upsertRegistryInstruction({
  payer: payer.publicKey,
  authority: TEST_GOVERNANCE_AUTHORITY,
  registry,
  registryHeader: buildTestOracleRegistryHeader(),
});
assert.equal(governedRegistry.data.length, 129);
assert.equal(governedRegistry.data[0], 19);
assert.equal(governedRegistry.keys.length, 4);
assert.equal(governedRegistry.keys[0].isSigner, true);
assert.equal(governedRegistry.keys[0].isWritable, true);
assert.equal(governedRegistry.keys[1].isSigner, true);
assert.equal(governedRegistry.keys[1].isWritable, false);
assert.equal(governedRegistry.keys[2].pubkey.equals(registry), true);
assert.equal(governedRegistry.keys[2].isWritable, true);
const riskRaiseRegistry = upsertRegistryInstruction({
  payer: payer.publicKey,
  authority: TEST_GOVERNANCE_AUTHORITY,
  registry,
  registryHeader: registryRiskRaise,
  governancePolicy,
  governanceAction,
});
assert.equal(riskRaiseRegistry.keys.length, 6);
assert.equal(riskRaiseRegistry.keys[4].pubkey.equals(governancePolicy), true);
assert.equal(riskRaiseRegistry.keys[4].isWritable, false);
assert.equal(riskRaiseRegistry.keys[5].pubkey.equals(governanceAction), true);
assert.equal(riskRaiseRegistry.keys[5].isWritable, false);
assert.throws(
  () =>
    upsertRegistryInstruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry,
      registryHeader: buildTestOracleRegistryHeader().subarray(0, 127),
    }),
  /InvalidRegistryHeaderLength/,
);
assert.throws(
  () =>
    upsertRegistryInstruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry,
      registryHeader: buildTestOracleRegistryHeader(),
      governancePolicy,
    }),
  /IncompleteGovernanceAction/,
);

const upsertPolicy = upsertGovernancePolicyInstruction({
  payer: payer.publicKey,
  authority: TEST_GOVERNANCE_AUTHORITY,
  policy: governancePolicy,
  policyHeader: buildTestGovernancePolicyHeader(),
});
assert.equal(upsertPolicy.data.length, 225);
assert.equal(upsertPolicy.data[0], 32);
assert.equal(upsertPolicy.keys.length, 4);
assert.equal(upsertPolicy.keys[2].pubkey.equals(governancePolicy), true);
assert.equal(upsertPolicy.keys[2].isWritable, true);
const governedUpsertPolicy = upsertGovernancePolicyInstruction({
  payer: payer.publicKey,
  authority: TEST_GOVERNANCE_AUTHORITY,
  policy: governancePolicy,
  policyHeader: rotatedPolicyHeader,
  governanceAction,
});
assert.equal(governedUpsertPolicy.keys.length, 5);
assert.equal(governedUpsertPolicy.keys[4].pubkey.equals(governanceAction), true);
assert.equal(governedUpsertPolicy.keys[4].isWritable, false);

const createAction = createGovernanceActionInstruction({
  payer: payer.publicKey,
  proposer: TEST_GOVERNANCE_AUTHORITY,
  policy: governancePolicy,
  action: governanceAction,
  actionHeader: buildTestGovernanceActionHeader(governanceActionHash, 100n),
});
assert.equal(createAction.data.length, 193);
assert.equal(createAction.data[0], 33);
assert.equal(createAction.keys.length, 5);
assert.equal(createAction.keys[2].pubkey.equals(governancePolicy), true);
assert.equal(createAction.keys[2].isWritable, false);
assert.equal(createAction.keys[3].pubkey.equals(governanceAction), true);
assert.equal(createAction.keys[3].isWritable, true);

const approveAction = approveGovernanceActionInstruction({
  signer: TEST_GOVERNANCE_SIGNER_1,
  policy: governancePolicy,
  action: governanceAction,
  actionHash: governanceActionHash,
  expectedActionRevision: 1n,
});
assert.equal(approveAction.data.length, 41);
assert.equal(approveAction.data[0], 34);
assert.equal(approveAction.keys.length, 3);
assert.equal(approveAction.keys[2].isWritable, true);

const upsertTwap = createLocalnetFixtureUpsertFeedTwapInstruction({
  payer: payer.publicKey,
  feedTwap,
  feedTwapHeader: buildTestFeedTwapStateHeader(),
  cluster: "localnet",
});
assert.equal(upsertTwap.data.length, 1 + FEED_TWAP_HEADER_LEN);
assert.equal(upsertTwap.keys.length, 3);
assert.equal(upsertTwap.keys[0].isSigner, true);
assert.equal(upsertTwap.keys[1].isWritable, true);

const upsertRegistry = createLocalnetFixtureUpsertRegistryInstruction({
  payer: payer.publicKey,
  registry,
  registryHeader: buildTestOracleRegistryHeader(),
  cluster: "localnet",
});
assert.equal(upsertRegistry.data.length, 129);
assert.equal(upsertRegistry.keys.length, 3);
assert.equal(upsertRegistry.keys[0].isSigner, true);
assert.equal(upsertRegistry.keys[1].isWritable, true);

const upsertPlan = createLocalnetFixtureUpsertSourcingPlanInstruction({
  payer: payer.publicKey,
  sourcingPlan,
  sourcingPlanHeader: buildTestSourcingPlanHeader(),
  cluster: "localnet",
});
assert.equal(upsertPlan.data.length, 321);
assert.equal(upsertPlan.keys.length, 3);
assert.equal(upsertPlan.keys[0].isSigner, true);
assert.equal(upsertPlan.keys[1].isWritable, true);

const upsertSourceConfig = createLocalnetFixtureUpsertSourceConfigInstruction({
  payer: payer.publicKey,
  sourceConfig,
  sourceConfigHeader: buildTestSourceConfigHeader(),
  cluster: "localnet",
});
assert.equal(upsertSourceConfig.data.length, 385);
assert.equal(upsertSourceConfig.keys.length, 3);
assert.equal(upsertSourceConfig.keys[0].isSigner, true);
assert.equal(upsertSourceConfig.keys[1].isWritable, true);

const compactRouteableSourceConfig = createUpsertSourceConfigCompactInstruction({
  payer: payer.publicKey,
  authority: TEST_GOVERNANCE_AUTHORITY,
  registry,
  feedConfig,
  sourceConfig,
  sourceConfigArgs: compactSourceConfigArgsFromHeader(
    buildTestSourceConfigHeader(),
  ),
});
assert.equal(
  compactRouteableSourceConfig.data.length,
  1 + UPSERT_SOURCE_CONFIG_COMPACT_LEN,
);
assert.equal(compactRouteableSourceConfig.data[0], 26);
assert.equal(compactRouteableSourceConfig.keys.length, 7);
assert.equal(compactRouteableSourceConfig.keys[0].isSigner, true);
assert.equal(compactRouteableSourceConfig.keys[0].isWritable, true);
assert.equal(compactRouteableSourceConfig.keys[1].isSigner, true);
assert.equal(compactRouteableSourceConfig.keys[1].isWritable, false);
assert.equal(compactRouteableSourceConfig.keys[4].isWritable, true);
assert.equal(compactRouteableSourceConfig.keys[6].pubkey.equals(feedReservation), true);
assert.equal(compactRouteableSourceConfig.keys[6].isWritable, false);
assert.throws(
  () =>
    createUpsertSourceConfigCompactInstruction({
      payer: payer.publicKey,
      authority: TEST_GOVERNANCE_AUTHORITY,
      registry,
      feedConfig,
      sourceConfig,
      sourceConfigArgs: {
        ...compactSourceConfigArgsFromHeader(buildTestSourceConfigHeader()),
        maxSourceWeightBps: 0,
      },
    }),
  /InvalidCompactSourceConfigArgs/,
);
const compactSourceArgs = compactSourceConfigArgsFromHeader(
  buildTestSourceConfigHeader(),
);
for (const adapterType of [0, 1, 2, 3, 4, 6, 7]) {
  assert.equal(
    encodeUpsertSourceConfigCompactData({ ...compactSourceArgs, adapterType })[34],
    adapterType,
  );
}
for (const adapterType of [5, 8, 255]) {
  assert.throws(
    () => encodeUpsertSourceConfigCompactData({ ...compactSourceArgs, adapterType }),
    /InvalidCompactSourceConfigArgs/,
  );
}

const upsertSourceRing = createLocalnetFixtureUpsertSourceRingInstruction({
  payer: payer.publicKey,
  sourceRing,
  sourceConfig,
  sourceRingHeader: buildTestSourceObservationRingHeader(),
  cluster: "localnet",
});
assert.equal(upsertSourceRing.data.length, 385);
assert.equal(upsertSourceRing.keys.length, 4);
assert.equal(upsertSourceRing.keys[0].isSigner, true);
assert.equal(upsertSourceRing.keys[1].isWritable, true);
assert.equal(upsertSourceRing.keys[2].isWritable, false);
const upsertSourceRingCompact = createLocalnetFixtureUpsertSourceRingCompactInstruction({
  payer: payer.publicKey,
  sourceRing,
  sourceConfig,
  ring: buildTestCompactSourceRingArgs(),
  cluster: "localnet",
});
assert.equal(upsertSourceRingCompact.data.length, 176);
assert.equal(upsertSourceRingCompact.data[0], 16);
assert.equal(upsertSourceRingCompact.keys.length, 4);
assert.equal(upsertSourceRingCompact.keys[0].isSigner, true);
assert.equal(upsertSourceRingCompact.keys[1].isWritable, true);
assert.equal(upsertSourceRingCompact.keys[2].isWritable, false);
assert.throws(
  () =>
    createLocalnetFixtureUpsertSourceRingCompactInstruction({
      payer: payer.publicKey,
      sourceRing,
      sourceConfig,
      ring: buildTestCompactSourceRingArgs(0, (args) => {
        args.sampleCount = 0;
      }),
      cluster: "localnet",
    }),
  /InvalidCompactSourceRingArgs/,
);
