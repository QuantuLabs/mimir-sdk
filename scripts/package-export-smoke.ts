import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";

const packageManifest = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
) as { files?: unknown };
if (
  !Array.isArray(packageManifest.files) ||
  !packageManifest.files.includes("dist/cjs/src") ||
  !packageManifest.files.includes("docs/BETA_QUICKSTART.md") ||
  packageManifest.files.includes("docs")
) {
  throw new Error("Package files must include CJS and the single beta quickstart while excluding the historical docs tree");
}

const betaQuickstart = await readFile(new URL("../docs/BETA_QUICKSTART.md", import.meta.url), "utf8");
if (
  !betaQuickstart.includes("Classic/simple N=1..5 and Composite N=2..5") ||
  betaQuickstart.includes("simple and composite N=1..5")
) {
  throw new Error("Beta quickstart must document Classic/simple N=1..5 and Composite N=2..5");
}

const sdk = (await import("@quantulabs/mimir-sdk")) as Record<string, unknown>;
const cjsSdk = createRequire(import.meta.url)("@quantulabs/mimir-sdk") as Record<
  string,
  unknown
>;
const internalInstructions = (await import(
  "@quantulabs/mimir-sdk/internal/instructions"
)) as Record<string, unknown>;
const beta = (await import("@quantulabs/mimir-sdk/beta")) as Record<string, unknown>;
const cjsBeta = createRequire(import.meta.url)("@quantulabs/mimir-sdk/beta") as Record<string, unknown>;

for (const [format, betaSdk] of [["ESM", beta], ["CJS", cjsBeta]] as const) {
  for (const exportName of [
    "validateMimirBetaDeployment",
    "createMimir8004IdentityAdapter",
    "inspectMimirFeedOwnership",
    "revalidateMimirBetaCapture",
    "decodeMimirBetaCoreAsset",
    "decodeMimirBetaCoreCollection",
    "buildMimirBetaCoreTransferV1",
    "createMimirBetaClient",
    "parseMimirBetaIntegerQuantityX64",
    "observeMimirBetaReceipt",
    "verifyMimirBetaFinalizedReceiptEvidence",
    "parseToken2022PumpSwapMetadataMint",
    "parseToken2022PumpSwapVault",
  ]) {
    if (typeof betaSdk[exportName] !== "function") throw new Error(`Missing ${format} beta export: ${exportName}`);
  }
  if ("MimirBetaCoreAccountCodec" in betaSdk || "coreCodec" in betaSdk) {
    throw new Error(`${format} beta facade exposes the removed injected Core codec`);
  }
}

const requiredFunctionExports = [
  "createUpsertOracleAdmissionInstruction",
  "createRefreshSourceRingFromCpmmInstruction",
  "createRefreshSourceRingFromOrcaWhirlpoolInstruction",
  "createRefreshSourceRingFromMeteoraDlmmInstruction",
  "createRefreshSourceRingFromPumpSwapInstruction",
  "encodeRefreshSourceRingFromPumpSwapData",
  "createRefreshSourceRingFromRaydiumClmmInstruction",
  "createRefreshFeedTwapFromBucketWindowInstruction",
  "planBucketKeeperWindow",
  "planBucketKeeperCadence",
  "buildBucketKeeperDaemonRun",
  "buildBucketKeeperExecutionPlan",
  "evaluateBucketKeeperHealth",
  "summarizeFeedTwapFromBuckets",
  "evaluateFeedBucketDerivedPolicy",
  "evaluateFeedBucketTierAEvidence",
  "buildTierAEvidenceBundleReport",
  "computeTierAEvidenceBundleHash",
  "computeTierAProviderAccountDataHash",
  "evaluateTierAProviderAccountEvidence",
  "stringifyProviderAccountEvidenceReport",
  "parsePythPriceAccountData",
  "buildPythProviderAccountEvidence",
  "fetchPythProviderAccountEvidence",
  "evaluateRouteableDepthEvidence",
  "fetchRouteableDepthAccountBundle",
  "computeRouteableDepthAccountDataHash",
  "computeRouteableDepthAccountBundleHash",
  "computeRouteableDepthAccountBundleSetHash",
  "buildRouteableDepthEvidenceFromRanges",
  "buildRouteableDepthEvidenceFromDecodedLevels",
  "computeRouteableDepthRangeEvidenceHash",
  "computeRouteableDepthAdapterFixtureHash",
  "computeRouteableDepthAdapterFixtureSetHash",
  "computeRouteableDepthTraversalHash",
  "computeRouteableDepthTraversalSetHash",
  "evaluateManipulationCostVector",
  "computeManipulationCostVectorHash",
  "computeTierAAnchorPolicyHash",
  "evaluateTierAAnchorPolicy",
  "stringifyAnchorPolicyReport",
  "computeTierAOracleParityReportHash",
  "evaluateTierAOracleParityReport",
  "stringifyOracleParityReport",
  "buildTierAOracleParityProofMessage",
  "computeTierAOracleParityProofHash",
  "verifyTierAOracleParityProof",
  "findSourceBucketPda",
  "findFeedBucketPda",
  "findOracleAdmissionPda",
  "decodeOracleAdmissionHeader",
  "decodeSourceObservationBucketHeader",
  "decodeFeedObservationBucketHeader",
  "verifySourceObservationBucketAccount",
  "verifyFeedObservationBucketAccount",
  "cpmmZeroFeeImmediateUnwindBounds",
  "inspectCpmmSourceFloorProof",
  "meteoraDlmmPriceFromIdX64",
  "squareQ64ToX64",
  "normalizedDirectQ64PriceX64",
  "normalizedInverseQ64PriceX64",
  "normalizedCpmmPriceX64",
  "atomicNonCpmmCanonicalSourceSetKey",
  "atomicNonCpmmSourceSetKey",
  "resolveAtomicNonCpmmSourceSetExecution",
  "buildAtomicNonCpmmSourceSetInstruction",
  "profileAtomicNonCpmmSourceSet",
  "computeMeteoraDlmmRouteableSourceAccountsHash",
  "deriveMintPairFeedId",
  "deriveMintPairFeedIdHex",
  "resolveMintOracleAccounts",
  "sourcePriorityForFamily",
  "sourceFamilyToAdapterType",
  "defaultProgramIdForSourceFamily",
  "adapterMaskForSourceFamilies",
  "selectMintOraclePools",
  "discoverMintOraclePoolsForMint",
  "computeMintOraclePoolScore",
  "buildMintOracleSourceConfigArgs",
  "computeMintOracleSourceSetHash",
  "computeMintOracleAccountsHash",
  "computeMintOraclePlanHash",
  "buildMintOracleCreationPlan",
  "evaluateMintOracleLongTailPools",
  "buildMintOracleRefreshAndReadPlan",
  "buildMintOracleRefreshAndReadTransaction",
  "createMintOracleClient",
  "buildMimirLiveRefreshPlan",
  "withMimirLiveRefreshRetry",
  "collectV0AltLookupAddresses",
  "createSyntheticAddressLookupTable",
  "profileMimirV0AltTransaction",
  "buildMimirV0AltTransaction",
  "buildSizeAwareV0Transaction",
  "buildSizeAwareV0TransactionWithResolver",
  "chunkSizeAwareV0InstructionsByPacket",
  "projectRaydiumCpmmObservationAfterCrank",
  "RaydiumCpmmNativeTwapWindowWarmingError",
  "decodeMimirCollateralOutputConfigV1",
  "decodeMimirCollateralOutputSnapshotV1",
  "findMimirCollateralOutputConfigV1Pda",
  "findMimirCollateralOutputSnapshotV1Pda",
  "createCollateralOutputConfigV1Instruction",
  "createCollateralOutputSnapshotV1Instruction",
  "createValidateCollateralPriceV1Instruction",
] as const;

for (const exportName of requiredFunctionExports) {
  if (typeof sdk[exportName] !== "function") {
    throw new Error(`Missing package export: ${exportName}`);
  }
}

const forbiddenFunctionExports = [
  "buildTestSnapshotHeader",
  "buildTestFeedConfigHeader",
  "buildTestCreatedFeedConfigHeader",
  "buildTestExperimentalFeedConfigHeader",
  "buildTestOracleRegistryHeader",
  "buildTestGovernancePolicyHeader",
  "buildTestGovernanceActionHeader",
  "buildTestOracleAdmissionHeader",
  "buildTestFeedReservationHeader",
  "buildTestSourcingPlanHeader",
  "buildTestSourceConfigHeader",
  "buildTestCpmmSourceConfigHeader",
  "buildTestOrcaWhirlpoolSourceConfigHeader",
  "buildTestMeteoraDlmmSourceConfigHeader",
  "buildTestRaydiumClmmSourceConfigHeader",
  "buildTestOpenBookSourceConfigHeader",
  "buildTestFeedTwapStateHeader",
  "buildTestSourceObservationRingHeader",
  "buildTestSourceObservationBucketHeader",
  "buildTestFeedObservationBucketHeader",
  "buildTestCompactSourceRingArgs",
  "defaultTestSnapshotPolicy",
  "defaultTestRefreshTwapPolicy",
  "encodeCreateFeedConfigWithAdminV1Data",
  "createFeedConfigWithAdminV1Instruction",
  "encodeCreateSourcingPlanCompactData",
  "createSourcingPlanCompactInstruction",
  "encodeCreateFeedConfigCompactData",
  "createFeedConfigCompactInstruction",
  "encodeCreateFeedConfigData",
  "createFeedConfigInstruction",
  "encodePromoteFeedConfigData",
  "promoteFeedConfigInstruction",
  "encodeCreateSourcingPlanData",
  "createSourcingPlanInstruction",
  "encodeUpsertSourceConfigData",
  "createUpsertSourceConfigInstruction",
  "encodeCreateExperimentalFeedConfigData",
  "createExperimentalFeedConfigInstruction",
  "encodeMigrateExperimentalFeedConfigData",
  "migrateExperimentalFeedConfigInstruction",
  "findExperimentalFeedConfigPda",
  "createLocalnetFixtureUpsertFeedConfigInstruction",
  "createLocalnetFixtureUpsertFeedTwapInstruction",
  "createLocalnetFixtureUpsertRegistryInstruction",
  "createLocalnetFixtureUpsertSnapshotInstruction",
  "createLocalnetFixtureUpsertSourceConfigInstruction",
  "createLocalnetFixtureUpsertSourceRingCompactInstruction",
  "createLocalnetFixtureUpsertSourceRingInstruction",
  "createLocalnetFixtureUpsertSourcingPlanInstruction",
  "createFeedCreationCollateralAccountMetas",
  "encodeVerifySnapshotData",
  "createVerifySnapshotInstruction",
  "encodeRefreshFeedTwapFromRingsData",
  "createRefreshFeedTwapFromRingsInstruction",
  "encodePromoteFeedConfigCompactData",
  "freezeFeedInstruction",
  "setFeedConfigLifecycleInstruction",
  "setSourcingPlanStatusInstruction",
  "createVerifyFeedBucketTierAInstruction",
  "createVerifyFeedBucketTierAWithOracleAdmissionInstruction",
  "createRefreshSourceBucketFromRingInstruction",
  "createRefreshFeedBucketFromSourceBucketsInstruction",
  "createRefreshFeedTwapFromBucketsInstruction",
  "createInitFeedTwapFromRingsInstruction",
  "encodeInitFeedTwapFromRingsData",
  "createRefreshSnapshotFromTwapInstruction",
  "encodeRefreshSnapshotFromTwapData",
  "decodeRefreshSnapshotFromTwapData",
  "verifyMimirNativeCpmmRefreshReadBundle",
  "buildAtomicNonCpmmSourceSetExecutionPlan",
  "profileAtomicNonCpmmExecutionPlan",
  "buildDeepRefreshPlan",
  "createRefreshMeteoraRaydiumClmmSourcesAndFeedTwapInstruction",
  "createRefreshOrcaMeteoraDlmmSourcesAndFeedTwapInstruction",
  "createRefreshOrcaMeteoraRaydiumClmmSourcesAndFeedTwapInstruction",
  "createRefreshSourceRingFromMeteoraDlmmRouteableInstruction",
  "buildMintFeedReservationHeader",
  "updateFeedConfigAndSourcingPlanInstruction",
  "updateFeedConfigInstruction",
  "updateSourcingPlanInstruction",
  "compactSourcingPlanArgsFromHeader",
  "createRefresh" + "OpenBookSourceAndFeedTwapInstruction",
  "createRefreshRaydiumClmm" + "OpenBookSourcesAndFeedTwapInstruction",
  "createRefreshSourceRingFrom" + "OpenBookInstruction",
] as const;

for (const exportName of forbiddenFunctionExports) {
  if (typeof sdk[exportName] === "function") {
    throw new Error(`Unexpected package export: ${exportName}`);
  }
}

for (const [format, rootSdk] of [["ESM", sdk], ["CJS", cjsSdk]] as const) {
  for (const exportName of [
    "encodeCreateCompositeFeedConfigV1Data",
    "createCompositeFeedConfigV1Instruction",
    "INIT_FEED_TWAP_FROM_RINGS_TAG",
    "REFRESH_SNAPSHOT_FROM_TWAP_TAG",
    "REFRESH_SNAPSHOT_FROM_TWAP_LEN",
    "RefreshSnapshotFromTwapArgs",
    "BuildDeepRefreshPlanArgs",
    "DeepRefreshSnapshotBlockedReason",
    "DeepRefreshTelemetry",
    "DeepRefreshExecutionStepKind",
    "DeepRefreshExecutionBlockReason",
    "DeepRefreshExecutionStep",
    "DeepRefreshExecutionPlan",
    "DeepRefreshPlan",
    "AtomicNonCpmmExecutionPlan",
    "ProfileAtomicNonCpmmExecutionPlanArgs",
    "createInitFeedTwapFromRingsInstruction",
    "encodeInitFeedTwapFromRingsData",
    "createRefreshSnapshotFromTwapInstruction",
    "encodeRefreshSnapshotFromTwapData",
    "decodeRefreshSnapshotFromTwapData",
    "verifyMimirNativeCpmmRefreshReadBundle",
    "buildAtomicNonCpmmSourceSetExecutionPlan",
    "profileAtomicNonCpmmExecutionPlan",
    "buildDeepRefreshPlan",
  ] as const) {
    if (exportName in rootSdk) throw new Error(`Unexpected ${format} root export: ${exportName}`);
  }
}

for (const exportName of [
  "encodeCreateCompositeFeedConfigV1Data",
  "createCompositeFeedConfigV1Instruction",
] as const) {
  if (typeof internalInstructions[exportName] !== "function") {
    throw new Error(`Missing internal instruction export: ${exportName}`);
  }
}

for (const exportName of [
  "createInitFeedTwapFromRingsInstruction",
  "encodeInitFeedTwapFromRingsData",
  "createRefreshSnapshotFromTwapInstruction",
  "encodeRefreshSnapshotFromTwapData",
  "decodeRefreshSnapshotFromTwapData",
  "verifyMimirNativeCpmmRefreshReadBundle",
  "buildAtomicNonCpmmSourceSetExecutionPlan",
  "profileAtomicNonCpmmExecutionPlan",
  "buildDeepRefreshPlan",
] as const) {
  if (exportName in internalInstructions) {
    throw new Error(`Unexpected internal instruction export: ${exportName}`);
  }
}

const forbiddenValueExports = [
  "TEST_FEED_ID",
  "TEST_PLAN_HASH",
  "TEST_ANCHOR_POLICY_HASH",
  "TEST_NATIVE_EXCEPTION_HASH",
  "TEST_FEED_CONFIG",
  "TEST_GOVERNANCE_AUTHORITY",
  "TEST_GOVERNANCE_SIGNER_1",
  "TEST_GOVERNANCE_SIGNER_2",
  "TEST_SNAPSHOT_SLOT",
  "TEST_CLOCK_SLOT",
  "TEST_VALID_UNTIL_SLOT",
  "TEST_MAX_RECOMMENDED_NOTIONAL",
  "TEST_NOTIONAL",
  "TEST_PRICE_EXPONENT",
  "TEST_PLAN_ID",
  "TEST_PLAN_VERSION",
  "TEST_TWAP_VERSION",
  "TEST_RING_VERSION",
  "CREATE_EXPERIMENTAL_FEED_CONFIG_TAG",
  "CREATE_FEED_CONFIG_TAG",
  "PROMOTE_FEED_CONFIG_TAG",
  "CREATE_SOURCING_PLAN_TAG",
  "UPSERT_SOURCE_CONFIG_TAG",
  "MIGRATE_EXPERIMENTAL_FEED_CONFIG_TAG",
  "MIGRATE_EXPERIMENTAL_FEED_CONFIG_LEN",
  "REFRESH_SOURCE_RING_FROM_OPENBOOK_TAG",
  "REFRESH_OPENBOOK_SOURCE_AND_FEED_TWAP_TAG",
  "REFRESH_RAYDIUM_CLMM_OPENBOOK_SOURCES_AND_FEED_TWAP_TAG",
  "REFRESH_SOURCE_RING_FROM_OPENBOOK_LEN",
  "REFRESH_OPENBOOK_SOURCE_AND_FEED_TWAP_LEN",
  "REFRESH_RAYDIUM_CLMM_OPENBOOK_SOURCES_AND_FEED_TWAP_LEN",
  "INIT_FEED_TWAP_FROM_RINGS_TAG",
  "REFRESH_SNAPSHOT_FROM_TWAP_TAG",
  "REFRESH_SNAPSHOT_FROM_TWAP_LEN",
] as const;

for (const [format, packageSdk] of [
  ["ESM", sdk],
  ["CJS", cjsSdk],
] as const) {
  for (const exportName of forbiddenValueExports) {
    if (exportName in packageSdk) {
      throw new Error(`Unexpected ${format} package export: ${exportName}`);
    }
  }
}

if (typeof sdk.MINT_ORACLE_MARKET_FLAGS !== "object") {
  throw new Error("Missing package export: MINT_ORACLE_MARKET_FLAGS");
}

for (const [format, packageSdk] of [
  ["ESM", sdk],
  ["CJS", cjsSdk],
] as const) {
  if (typeof packageSdk.MIMIR_CREATION_EXECUTION_INVENTORY_ENVELOPE_V1 !== "object") {
    throw new Error(
      `Missing ${format} package export: MIMIR_CREATION_EXECUTION_INVENTORY_ENVELOPE_V1`,
    );
  }
  if (typeof packageSdk.mimirCreationExecutionInventoryAddressBoundV1 !== "function") {
    throw new Error(
      `Missing ${format} package export: mimirCreationExecutionInventoryAddressBoundV1`,
    );
  }
}

export {};
