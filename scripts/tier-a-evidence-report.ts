import {
  mkdir,
  readFile,
  writeFile } from "node:fs/promises";
import path from "node:path";
import {
  AnchorProvider,
  buildRouteableDepthEvidenceFromRanges,
  buildPythProviderAccountEvidence,
  buildTierAEvidenceBundleReport,
  computeManipulationCostVectorHash,
  computeRouteableDepthAdapterFixtureHash,
  computeRouteableDepthAdapterFixtureSetHash,
  computeRouteableDepthRangeEvidenceHash,
  computeTierAAnchorPolicyHash,
  computeTierAOracleParityReportHash,
  computeTierAProviderAccountDataHash,
  decodeFeedObservationBucketHeader,
  evaluateTierAOracleParityReport,
  evaluateTierAProviderAccountEvidence,
  FEED_BUCKET_OFFSETS,
  findFeedBucketPda,
  MANIPULATION_COST_VECTOR_HASH_DOMAIN,
  ROUTEABLE_DEPTH_ADAPTER_FIXTURE_HASH_DOMAIN,
  ROUTEABLE_DEPTH_ADAPTER_FIXTURE_SET_HASH_DOMAIN,
  ROUTEABLE_DEPTH_RANGE_EVIDENCE_HASH_DOMAIN,
  summarizeFeedTwapFromBuckets,
  stringifyTierAEvidenceBundleReport,
  TIER_A_ONCHAIN_ADMISSION_MODEL,
  TIER_A_ANCHOR_POLICY_HASH_DOMAIN,
  TIER_A_ORACLE_PARITY_REPORT_HASH_DOMAIN,
  type RouteableDepthAdapterFixture,
  type TierAAnchorPolicy,
  type TierAOnchainOracleBoundaryEvidence,
  type TierAOracleParityReport,
  type TierAProviderAccountEvidence,
  TIER_A_PROVIDER_ACCOUNT_DATA_HASH_DOMAIN
} from "../src/index.js";
import {
  buildTestFeedObservationBucketHeader,
  TEST_FEED_ID,
  TEST_PLAN_HASH,
  TEST_SNAPSHOT_SLOT,
  TEST_TWAP_VERSION
} from "../src/fixtures.js";

const REPORT_PATH =
  process.env.MIMIR_TIER_A_EVIDENCE_REPORT ??
  path.join("reports", "tier-a-evidence-latest.json");
const ROUTEABLE_DEPTH_REPORT_PATH =
  process.env.MIMIR_ROUTEABLE_DEPTH_REPORT ??
  path.join("reports", "routeable-depth-latest.json");
const ROUTEABLE_DEPTH_ADAPTER_FIXTURES_REPORT_PATH =
  process.env.MIMIR_ROUTEABLE_DEPTH_ADAPTER_FIXTURES_REPORT ??
  path.join("reports", "routeable-depth-adapter-fixtures-latest.json");
const MANIPULATION_COST_VECTOR_REPORT_PATH =
  process.env.MIMIR_MANIPULATION_COST_VECTOR_REPORT ??
  path.join("reports", "manipulation-cost-vector-latest.json");
const PROVIDER_ACCOUNT_EVIDENCE_REPORT_PATH =
  process.env.MIMIR_PROVIDER_ACCOUNT_EVIDENCE_REPORT ??
  path.join("reports", "provider-account-evidence-latest.json");
const PROVIDER_ACCOUNT_LIVE_ACQUISITION_REPORT_PATH =
  process.env.MIMIR_PROVIDER_ACCOUNT_LIVE_ACQUISITION_REPORT ?? null;
const ANCHOR_POLICY_REPORT_PATH =
  process.env.MIMIR_ANCHOR_POLICY_REPORT ??
  path.join("reports", "anchor-policy-latest.json");
const ORACLE_PARITY_REPORT_PATH =
  process.env.MIMIR_ORACLE_PARITY_REPORT ??
  path.join("reports", "oracle-parity-latest.json");
const ONCHAIN_ORACLE_BOUNDARY_REPORT_PATH =
  process.env.MIMIR_ONCHAIN_ORACLE_BOUNDARY_REPORT ??
  path.join("reports", "onchain-oracle-boundary-latest.json");

const DEFAULT_CLOCK_SLOT = TEST_SNAPSHOT_SLOT + 1n;
const BUCKET_SPAN_SLOTS = 5;
const LONG_WINDOW_BUCKET_COUNT = 4;
const MEDIUM_WINDOW_BUCKET_COUNT = 2;
const SHORT_WINDOW_BUCKET_COUNT = 1;
const ACCEPTED_NOTIONAL = 10_000n;
const MANIPULATION_SAFETY_FACTOR = 10;
const MIN_LIQUIDITY_AGE_SLOTS = 64n;
const SOURCE_WEIGHTS_BPS = [2_500, 2_500, 2_500, 2_500];
const CORRELATION_GROUP_WEIGHTS_BPS = [2_500, 2_500, 2_500, 2_500];
const CORRELATION_MASK_HASH = Buffer.alloc(32, 12);
const PROVIDER_PROGRAM_ID = Buffer.alloc(32, 47);

function writeU64(buf: Buffer, offset: number, value: bigint): void {
  buf.writeBigUInt64LE(value, offset);
}

function writeU128(buf: Buffer, offset: number, value: bigint): void {
  buf.writeBigUInt64LE(value & ((1n << 64n) - 1n), offset);
  buf.writeBigUInt64LE(value >> 64n, offset + 8);
}

function feedBucketAt(feedId: Buffer, bucketStartSlot: bigint, index: number) {
  const [feedBucketPda, feedBucketBump] = findFeedBucketPda(
    feedId,
    TEST_TWAP_VERSION,
    BUCKET_SPAN_SLOTS,
    bucketStartSlot,
  );
  const data = buildTestFeedObservationBucketHeader((buffer) => {
    const priceX64 = 1_000_000n + BigInt(index * 100);
    const sumWeight = 8n;
    writeU64(buffer, FEED_BUCKET_OFFSETS.bucketStartSlot, bucketStartSlot);
    writeU64(buffer, FEED_BUCKET_OFFSETS.firstObservationSlot, bucketStartSlot);
    writeU64(buffer, FEED_BUCKET_OFFSETS.newestObservationSlot, bucketStartSlot);
    writeU64(buffer, FEED_BUCKET_OFFSETS.sourceActivitySlotMin, bucketStartSlot);
    writeU128(buffer, FEED_BUCKET_OFFSETS.openPriceX64, priceX64);
    writeU128(buffer, FEED_BUCKET_OFFSETS.closePriceX64, priceX64);
    writeU128(buffer, FEED_BUCKET_OFFSETS.twapPriceX64, priceX64);
    writeU128(buffer, FEED_BUCKET_OFFSETS.minPriceX64, priceX64);
    writeU128(buffer, FEED_BUCKET_OFFSETS.maxPriceX64, priceX64 + 300n);
    writeU128(buffer, FEED_BUCKET_OFFSETS.sumPriceX64, priceX64 * sumWeight);
    writeU128(buffer, FEED_BUCKET_OFFSETS.sumWeight, sumWeight);
    buffer[FEED_BUCKET_OFFSETS.bump] = feedBucketBump;
    feedId.copy(buffer, FEED_BUCKET_OFFSETS.feedId);
  });
  return {
    pubkey: feedBucketPda.toBase58(),
    header: decodeFeedObservationBucketHeader(data),
  };
}

function providerReportInvariant(
  condition: boolean,
): asserts condition {
  if (!condition) {
    throw new Error("InvalidProviderAccountEvidenceReport");
  }
}

function providerReportRecord(value: unknown): Record<string, unknown> {
  providerReportInvariant(value != null && typeof value === "object");
  providerReportInvariant(!Array.isArray(value));
  return value as Record<string, unknown>;
}

function providerReportBytes(value: unknown): Buffer {
  providerReportInvariant(
    typeof value === "string" &&
      value.length % 2 === 0 &&
      /^[0-9a-f]+$/.test(value),
  );
  return Buffer.from(value, "hex");
}

function providerReportBytes32(value: unknown): Buffer {
  const bytes = providerReportBytes(value);
  providerReportInvariant(bytes.length === 32);
  return bytes;
}

function providerReportSlot(value: unknown): bigint {
  if (typeof value === "string") {
    providerReportInvariant(/^[0-9]+$/.test(value));
    return BigInt(value);
  }
  providerReportInvariant(
    typeof value === "number" &&
      Number.isInteger(value) &&
      value >= 0 &&
      Number.isSafeInteger(value),
  );
  return BigInt(value);
}

function providerReportSlotLike(value: unknown): bigint | number {
  if (typeof value === "number") {
    providerReportInvariant(
      Number.isInteger(value) && value >= 0 && Number.isSafeInteger(value),
    );
    return value;
  }
  return providerReportSlot(value);
}

function providerReportU16(value: unknown): number {
  providerReportInvariant(
    typeof value === "number" &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= 65_535,
  );
  return value;
}

function providerReportU8(value: unknown): number {
  providerReportInvariant(
    typeof value === "number" &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= 255,
  );
  return value;
}

function providerReportBps(value: unknown): number {
  providerReportInvariant(
    typeof value === "number" &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= 10_000,
  );
  return value;
}

function parseProviderAccountEvidence(
  value: unknown,
): TierAProviderAccountEvidence {
  providerReportInvariant(value != null && typeof value === "object");
  const source = value as Record<string, unknown>;
  providerReportInvariant(source.anchorProvider === AnchorProvider.Pyth);
  return {
    feedId: providerReportBytes32(source.feedId),
    anchorProvider: AnchorProvider.Pyth,
    providerProgramId: providerReportBytes32(source.providerProgramId),
    providerFeedHash: providerReportBytes32(source.providerFeedHash),
    accountOwnerProgramId: providerReportBytes32(source.accountOwnerProgramId),
    accountDataHash:
      source.accountDataHash == null
        ? null
        : providerReportBytes32(source.accountDataHash),
    verificationLevel: providerReportU16(source.verificationLevel),
    publisherCount: providerReportU16(source.publisherCount),
    publishSlot: providerReportSlot(source.publishSlot),
    confidenceBps: providerReportBps(source.confidenceBps),
    divergenceBps: providerReportBps(source.divergenceBps),
  };
}

function parseAnchorPolicy(value: unknown): TierAAnchorPolicy {
  providerReportInvariant(value != null && typeof value === "object");
  const source = value as Record<string, unknown>;
  providerReportInvariant(source.anchorProvider === AnchorProvider.Pyth);
  const policy: TierAAnchorPolicy = {
    feedId: providerReportBytes32(source.feedId),
    anchorProvider: AnchorProvider.Pyth,
    providerProgramId: providerReportBytes32(source.providerProgramId),
    providerFeedHash: providerReportBytes32(source.providerFeedHash),
    verificationLevel: providerReportU16(source.verificationLevel),
    minPublisherCount: providerReportU16(source.minPublisherCount),
    maxConfidenceBps: providerReportBps(source.maxConfidenceBps),
    maxPublishAgeSlots: providerReportSlotLike(source.maxPublishAgeSlots),
    maxDivergenceBps: providerReportBps(source.maxDivergenceBps),
  };
  if (source.nativeExceptionHash != null) {
    policy.nativeExceptionHash = providerReportBytes32(
      source.nativeExceptionHash,
    );
  }
  return policy;
}

async function loadProviderAccountEvidenceReport(): Promise<{
  anchorPolicy: TierAAnchorPolicy;
  providerAccountEvidence: TierAProviderAccountEvidence;
  providerAccountClockSlot: bigint | null;
}> {
  if (PROVIDER_ACCOUNT_LIVE_ACQUISITION_REPORT_PATH != null) {
    return loadProviderAccountEvidenceFromLiveAcquisitionReport(
      PROVIDER_ACCOUNT_LIVE_ACQUISITION_REPORT_PATH,
    );
  }
  return loadProviderAccountEvidenceFixtureReport();
}

async function loadProviderAccountEvidenceFixtureReport(): Promise<{
  anchorPolicy: TierAAnchorPolicy;
  providerAccountEvidence: TierAProviderAccountEvidence;
  providerAccountClockSlot: bigint | null;
}> {
  const report = JSON.parse(
    await readFile(PROVIDER_ACCOUNT_EVIDENCE_REPORT_PATH, "utf8"),
  ) as {
    accountData?: unknown;
    accountDataEncoding?: unknown;
    anchorPolicy?: unknown;
    evaluation?: {
      anchorPolicyHash?: unknown;
      eligible?: unknown;
    };
    hashDomain?: unknown;
    providerAccountDataHash?: unknown;
    providerAccountEvidence?: unknown;
    safety?: {
      usesRpc?: unknown;
      loadsKeypair?: unknown;
      signsTransactions?: unknown;
      sendsTransactions?: unknown;
    };
    schema?: unknown;
  };
  if (
    report.schema !== "mimir-provider-account-evidence-report-v1" ||
    report.hashDomain !== TIER_A_PROVIDER_ACCOUNT_DATA_HASH_DOMAIN ||
    report.accountDataEncoding !== "hex" ||
    report.safety?.usesRpc !== false ||
    report.safety?.loadsKeypair !== false ||
    report.safety?.signsTransactions !== false ||
    report.safety?.sendsTransactions !== false ||
    report.evaluation?.eligible !== true
  ) {
    throw new Error("InvalidProviderAccountEvidenceReport");
  }
  const accountData = providerReportBytes(report.accountData);
  const providerAccountDataHash = providerReportBytes32(
    report.providerAccountDataHash,
  );
  if (
    !computeTierAProviderAccountDataHash(accountData).equals(
      providerAccountDataHash,
    )
  ) {
    throw new Error("InvalidProviderAccountEvidenceReport");
  }
  const providerAccountEvidence = parseProviderAccountEvidence(
    report.providerAccountEvidence,
  );
  const rebuiltProviderAccountEvidence = buildPythProviderAccountEvidence({
    feedId: TEST_FEED_ID,
    providerProgramId: PROVIDER_PROGRAM_ID,
    accountOwnerProgramId: PROVIDER_PROGRAM_ID,
    accountData,
    divergenceBps: providerAccountEvidence.divergenceBps,
  });
  if (
    stringifyTierAEvidenceBundleReport(providerAccountEvidence) !==
    stringifyTierAEvidenceBundleReport(rebuiltProviderAccountEvidence)
  ) {
    throw new Error("InvalidProviderAccountEvidenceReport");
  }
  const anchorPolicy = parseAnchorPolicy(report.anchorPolicy);
  const evaluation = evaluateTierAProviderAccountEvidence({
    policy: anchorPolicy,
    evidence: providerAccountEvidence,
    expectedFeedId: TEST_FEED_ID,
    clockSlot: DEFAULT_CLOCK_SLOT,
  });
  if (
    !evaluation.eligible ||
    report.evaluation?.anchorPolicyHash !==
      evaluation.anchorPolicyHash.toString("hex")
  ) {
    throw new Error("InvalidProviderAccountEvidenceReport");
  }
  return {
    anchorPolicy,
    providerAccountEvidence,
    providerAccountClockSlot: null,
  };
}

async function loadProviderAccountEvidenceFromLiveAcquisitionReport(
  pathname: string,
): Promise<{
  anchorPolicy: TierAAnchorPolicy;
  providerAccountEvidence: TierAProviderAccountEvidence;
  providerAccountClockSlot: bigint | null;
}> {
  const report = JSON.parse(await readFile(pathname, "utf8")) as {
    hashDomain?: unknown;
    payload?: unknown;
    safety?: {
      loadsKeypair?: unknown;
      signsTransactions?: unknown;
      sendsTransactions?: unknown;
      extendsProgramData?: unknown;
      deploysProgram?: unknown;
    };
    schema?: unknown;
  };
  if (
    report.schema !== "mimir-provider-account-live-acquisition-report-v1" ||
    report.hashDomain !== "MIMIR_PROVIDER_ACCOUNT_LIVE_ACQUISITION_V1" ||
    report.safety?.loadsKeypair !== false ||
    report.safety?.signsTransactions !== false ||
    report.safety?.sendsTransactions !== false ||
    report.safety?.extendsProgramData === true ||
    report.safety?.deploysProgram === true
  ) {
    throw new Error("InvalidProviderAccountLiveAcquisitionReport");
  }
  const payload = providerReportRecord(report.payload);
  const summary = providerReportRecord(payload.summary);
  const request = providerReportRecord(payload.liveAcquisitionRequest);
  const requestBody = providerReportRecord(request.request);
  const requestBlueprint = providerReportRecord(requestBody.requestBlueprint);
  const thresholds = providerReportRecord(requestBlueprint.thresholds);
  const liveResult = providerReportRecord(payload.liveResult);
  const liveEvaluation = providerReportRecord(liveResult.evaluation);
  if (
    summary.liveProviderAccountAcquisitionComplete !== true ||
    summary.productionProviderEvidenceComplete !== true ||
    liveEvaluation.eligible !== true
  ) {
    throw new Error("InvalidProviderAccountLiveAcquisitionReport");
  }
  const feedId = providerReportBytes32(
    requestBody.expectedFeedId ?? requestBlueprint.expectedFeedId,
  );
  const providerProgramId = providerReportBytes32(
    requestBody.expectedProviderProgramId ??
      requestBlueprint.expectedProviderProgramId,
  );
  const providerFeedHash = providerReportBytes32(liveResult.providerFeedHash);
  const accountOwnerProgramId = providerReportBytes32(
    liveResult.accountOwnerProgramId,
  );
  const providerAccountEvidence: TierAProviderAccountEvidence = {
    feedId,
    anchorProvider: AnchorProvider.Pyth,
    providerProgramId,
    providerFeedHash,
    accountOwnerProgramId,
    accountDataHash: providerReportBytes32(liveResult.accountDataHash),
    verificationLevel: providerReportU16(liveResult.verificationLevel),
    publisherCount: providerReportU16(liveResult.publisherCount),
    publishSlot: providerReportSlot(liveResult.publishSlot),
    confidenceBps: providerReportBps(liveResult.confidenceBps),
    divergenceBps: providerReportBps(liveResult.divergenceBps),
  };
  const anchorPolicy: TierAAnchorPolicy = {
    feedId,
    anchorProvider: AnchorProvider.Pyth,
    providerProgramId,
    providerFeedHash,
    verificationLevel: providerReportU16(thresholds.verificationLevel),
    minPublisherCount: providerReportU16(thresholds.minPublisherCount),
    maxConfidenceBps: providerReportBps(thresholds.maxConfidenceBps),
    maxPublishAgeSlots: providerReportSlotLike(thresholds.maxPublishAgeSlots),
    maxDivergenceBps: providerReportBps(thresholds.maxDivergenceBps),
  };
  const parsed = providerReportRecord(liveResult.parsed);
  const parsedFeedId =
    parsed.feedId == null ? feedId : providerReportBytes32(parsed.feedId);
  const clockSlot = providerReportSlot(liveResult.clockSlot);
  const evaluation = evaluateTierAProviderAccountEvidence({
    policy: anchorPolicy,
    evidence: providerAccountEvidence,
    expectedFeedId: feedId,
    clockSlot,
  });
  if (
    !providerProgramId.equals(providerReportBytes32(liveResult.providerProgramId)) ||
    !feedId.equals(parsedFeedId) ||
    !evaluation.eligible ||
    liveEvaluation.anchorPolicyHash !==
      evaluation.anchorPolicyHash.toString("hex")
  ) {
    throw new Error("InvalidProviderAccountLiveAcquisitionReport");
  }
  return {
    anchorPolicy,
    providerAccountEvidence,
    providerAccountClockSlot: clockSlot,
  };
}

async function loadAnchorPolicyReport(): Promise<TierAAnchorPolicy> {
  const report = JSON.parse(
    await readFile(ANCHOR_POLICY_REPORT_PATH, "utf8"),
  ) as {
    anchorPolicy?: unknown;
    anchorPolicyHash?: unknown;
    evaluation?: {
      anchorPolicyHash?: unknown;
      eligible?: unknown;
    };
    hashDomain?: unknown;
    safety?: {
      usesRpc?: unknown;
      loadsKeypair?: unknown;
      signsTransactions?: unknown;
      sendsTransactions?: unknown;
    };
    schema?: unknown;
  };
  if (
    report.schema !== "mimir-anchor-policy-report-v1" ||
    report.hashDomain !== TIER_A_ANCHOR_POLICY_HASH_DOMAIN ||
    report.safety?.usesRpc !== false ||
    report.safety?.loadsKeypair !== false ||
    report.safety?.signsTransactions !== false ||
    report.safety?.sendsTransactions !== false ||
    report.evaluation?.eligible !== true ||
    typeof report.anchorPolicyHash !== "string" ||
    !/^[0-9a-f]{64}$/.test(report.anchorPolicyHash)
  ) {
    throw new Error("InvalidAnchorPolicyReport");
  }
  const anchorPolicy = parseAnchorPolicy(report.anchorPolicy);
  const anchorPolicyHash = computeTierAAnchorPolicyHash(anchorPolicy);
  if (
    report.anchorPolicyHash !== anchorPolicyHash.toString("hex") ||
    report.evaluation?.anchorPolicyHash !== report.anchorPolicyHash
  ) {
    throw new Error("InvalidAnchorPolicyReport");
  }
  return anchorPolicy;
}

function parseOracleParityReport(value: unknown): TierAOracleParityReport {
  providerReportInvariant(value != null && typeof value === "object");
  const source = value as Record<string, unknown>;
  const report: TierAOracleParityReport = {
    feedId: providerReportBytes32(source.feedId),
    reportSlot: providerReportSlot(source.reportSlot),
    mimirPriceX64: providerReportSlot(source.mimirPriceX64),
    referencePriceX64: providerReportSlot(source.referencePriceX64),
    anchorProvider: providerReportU8(source.anchorProvider),
    anchorStatus: providerReportU8(source.anchorStatus),
    anchorPolicyHash: providerReportBytes32(source.anchorPolicyHash),
    referenceFeedHash: providerReportBytes32(source.referenceFeedHash),
    anchorConfidenceBps: providerReportBps(source.anchorConfidenceBps),
  };
  if (source.maxAnchorConfidenceBps != null) {
    report.maxAnchorConfidenceBps = providerReportBps(
      source.maxAnchorConfidenceBps,
    );
  }
  if (source.maxAnchorDivergenceBps != null) {
    report.maxAnchorDivergenceBps = providerReportBps(
      source.maxAnchorDivergenceBps,
    );
  }
  if (source.sourceCount != null) {
    report.sourceCount = providerReportU8(source.sourceCount);
  }
  if (source.venueGroupCount != null) {
    report.venueGroupCount = providerReportU8(source.venueGroupCount);
  }
  if (source.correlationGroupCount != null) {
    report.correlationGroupCount = providerReportU8(
      source.correlationGroupCount,
    );
  }
  if (source.nativeExceptionHash != null) {
    report.nativeExceptionHash = providerReportBytes32(
      source.nativeExceptionHash,
    );
  }
  return report;
}

async function loadOracleParityReport(
  anchorPolicy: TierAAnchorPolicy,
  expectedAnchorPolicyHash: Buffer,
  expectedMimirPriceX64: bigint,
): Promise<TierAOracleParityReport> {
  const report = JSON.parse(
    await readFile(ORACLE_PARITY_REPORT_PATH, "utf8"),
  ) as {
    evaluation?: {
      eligible?: unknown;
      reportHash?: unknown;
    };
    hashDomain?: unknown;
    report?: unknown;
    reportHash?: unknown;
    safety?: {
      usesRpc?: unknown;
      loadsKeypair?: unknown;
      signsTransactions?: unknown;
      sendsTransactions?: unknown;
    };
    schema?: unknown;
  };
  if (
    report.schema !== "mimir-oracle-parity-report-v1" ||
    report.hashDomain !== TIER_A_ORACLE_PARITY_REPORT_HASH_DOMAIN ||
    report.safety?.usesRpc !== false ||
    report.safety?.loadsKeypair !== false ||
    report.safety?.signsTransactions !== false ||
    report.safety?.sendsTransactions !== false ||
    report.evaluation?.eligible !== true ||
    typeof report.reportHash !== "string" ||
    !/^[0-9a-f]{64}$/.test(report.reportHash)
  ) {
    throw new Error("InvalidOracleParityReport");
  }
  const parityReport = parseOracleParityReport(report.report);
  if (parityReport.mimirPriceX64 !== expectedMimirPriceX64) {
    throw new Error("InvalidOracleParityReport");
  }
  const computedReportHash = computeTierAOracleParityReportHash(parityReport);
  const evaluation = evaluateTierAOracleParityReport({
    report: parityReport,
    anchorPolicy,
    expectedFeedId: anchorPolicy.feedId,
    expectedAnchorPolicyHash,
    clockSlot: DEFAULT_CLOCK_SLOT,
    maxReportAgeSlots: 8,
    minSourceCount: 4,
    minVenueGroupCount: 3,
    minCorrelationGroupCount: 3,
  });
  if (
    computedReportHash.toString("hex") !== report.reportHash ||
    report.evaluation?.reportHash !== report.reportHash ||
    !evaluation.reportHash.equals(computedReportHash) ||
    !evaluation.eligible
  ) {
    throw new Error("InvalidOracleParityReport");
  }
  return parityReport;
}

async function loadRouteableDepthRangeEvidenceHash(
  expectedEvidenceHash: string,
): Promise<string> {
  const report = JSON.parse(
    await readFile(ROUTEABLE_DEPTH_REPORT_PATH, "utf8"),
  ) as {
    evidenceHash?: unknown;
    hashDomain?: unknown;
    rangeEvidence?: unknown;
    schema?: unknown;
    evaluation?: {
      eligible?: unknown;
    };
    safety?: {
      usesRpc?: unknown;
      loadsKeypair?: unknown;
      signsTransactions?: unknown;
      sendsTransactions?: unknown;
    };
  };
  if (
    report.schema !== "mimir-routeable-depth-range-evidence-report-v1" ||
    report.hashDomain !== ROUTEABLE_DEPTH_RANGE_EVIDENCE_HASH_DOMAIN ||
    report.safety?.usesRpc !== false ||
    report.safety?.loadsKeypair !== false ||
    report.safety?.signsTransactions !== false ||
    report.safety?.sendsTransactions !== false ||
    typeof report.evidenceHash !== "string" ||
    !/^[0-9a-f]{64}$/.test(report.evidenceHash) ||
    report.rangeEvidence == null ||
    typeof report.rangeEvidence !== "object" ||
    report.evaluation?.eligible !== true
  ) {
    throw new Error("InvalidRouteableDepthReport");
  }
  if (
    report.evidenceHash !== expectedEvidenceHash ||
    computeRouteableDepthRangeEvidenceHash(report.rangeEvidence) !==
      report.evidenceHash
  ) {
    throw new Error("InvalidRouteableDepthReport");
  }
  return report.evidenceHash;
}

async function loadRouteableDepthAdapterFixtureSetHash(): Promise<string> {
  const report = JSON.parse(
    await readFile(ROUTEABLE_DEPTH_ADAPTER_FIXTURES_REPORT_PATH, "utf8"),
  ) as {
    fixtureHashes?: unknown;
    fixtureSetHash?: unknown;
    fixtures?: unknown;
    hashDomains?: {
      fixture?: unknown;
      fixtureSet?: unknown;
    };
    safety?: {
      usesRpc?: unknown;
      loadsKeypair?: unknown;
      signsTransactions?: unknown;
      sendsTransactions?: unknown;
    };
    schema?: unknown;
  };
  if (
    report.schema !== "mimir-routeable-depth-adapter-fixtures-report-v1" ||
    report.hashDomains?.fixture !== ROUTEABLE_DEPTH_ADAPTER_FIXTURE_HASH_DOMAIN ||
    report.hashDomains?.fixtureSet !==
      ROUTEABLE_DEPTH_ADAPTER_FIXTURE_SET_HASH_DOMAIN ||
    report.safety?.usesRpc !== false ||
    report.safety?.loadsKeypair !== false ||
    report.safety?.signsTransactions !== false ||
    report.safety?.sendsTransactions !== false ||
    typeof report.fixtureSetHash !== "string" ||
    !/^[0-9a-f]{64}$/.test(report.fixtureSetHash) ||
    !Array.isArray(report.fixtureHashes) ||
    !Array.isArray(report.fixtures)
  ) {
    throw new Error("InvalidRouteableDepthAdapterFixturesReport");
  }
  const fixtures = report.fixtures as RouteableDepthAdapterFixture[];
  const fixtureHashes = report.fixtureHashes as Array<{
    eligible?: unknown;
    fixtureHash?: unknown;
    fixtureId?: unknown;
  }>;
  const expectedFixtureHashes = new Map<string, string>();
  for (const entry of fixtureHashes) {
    if (
      entry.eligible !== true ||
      typeof entry.fixtureId !== "string" ||
      typeof entry.fixtureHash !== "string" ||
      !/^[0-9a-f]{64}$/.test(entry.fixtureHash)
    ) {
      throw new Error("InvalidRouteableDepthAdapterFixturesReport");
    }
    expectedFixtureHashes.set(entry.fixtureId, entry.fixtureHash);
  }
  if (expectedFixtureHashes.size !== fixtures.length) {
    throw new Error("InvalidRouteableDepthAdapterFixturesReport");
  }
  for (const fixture of fixtures) {
    const expectedFixtureHash = expectedFixtureHashes.get(fixture.fixtureId);
    if (
      expectedFixtureHash == null ||
      fixture.evaluation?.eligible !== true ||
      computeRouteableDepthAdapterFixtureHash(fixture) !== expectedFixtureHash
    ) {
      throw new Error("InvalidRouteableDepthAdapterFixturesReport");
    }
  }
  if (
    computeRouteableDepthAdapterFixtureSetHash(fixtures) !==
    report.fixtureSetHash
  ) {
    throw new Error("InvalidRouteableDepthAdapterFixturesReport");
  }
  return report.fixtureSetHash;
}

async function loadManipulationCostVectorHash(
  expectedFixtureSetHash: string,
): Promise<string> {
  const report = JSON.parse(
    await readFile(MANIPULATION_COST_VECTOR_REPORT_PATH, "utf8"),
  ) as {
    hashDomain?: unknown;
    payload?: unknown;
    schema?: unknown;
    vectorHash?: unknown;
    safety?: {
      usesRpc?: unknown;
      loadsKeypair?: unknown;
      signsTransactions?: unknown;
      sendsTransactions?: unknown;
    };
  };
  if (
    report.schema !== "mimir-manipulation-cost-vector-report-v1" ||
    report.hashDomain !== MANIPULATION_COST_VECTOR_HASH_DOMAIN ||
    report.safety?.usesRpc !== false ||
    report.safety?.loadsKeypair !== false ||
    report.safety?.signsTransactions !== false ||
    report.safety?.sendsTransactions !== false ||
    typeof report.vectorHash !== "string" ||
    !/^[0-9a-f]{64}$/.test(report.vectorHash) ||
    report.payload == null ||
    typeof report.payload !== "object"
  ) {
    throw new Error("InvalidManipulationCostVectorReport");
  }
  const payload = report.payload as {
    fixtureSetHash?: unknown;
    evaluation?: {
      eligible?: unknown;
    };
  };
  if (
    payload.fixtureSetHash !== expectedFixtureSetHash ||
    payload.evaluation?.eligible !== true ||
    computeManipulationCostVectorHash(payload) !== report.vectorHash
  ) {
    throw new Error("InvalidManipulationCostVectorReport");
  }
  return report.vectorHash;
}

async function loadOnchainOracleBoundaryEvidence(): Promise<TierAOnchainOracleBoundaryEvidence> {
  const report = JSON.parse(
    await readFile(ONCHAIN_ORACLE_BOUNDARY_REPORT_PATH, "utf8"),
  ) as {
    deniedMarkers?: unknown;
    hashDomain?: unknown;
    onchainExternalOracleDependency?: unknown;
    program?: {
      scannedFileCount?: unknown;
    };
    reportHash?: unknown;
    safety?: {
      usesRpc?: unknown;
      loadsKeypair?: unknown;
      signsTransactions?: unknown;
      sendsTransactions?: unknown;
      extendsProgramData?: unknown;
      deploysProgram?: unknown;
    };
    scan?: {
      matchCount?: unknown;
      hits?: unknown;
    };
    schema?: unknown;
  };
  const markers = Array.isArray(report.deniedMarkers)
    ? report.deniedMarkers.map((entry) => {
        providerReportInvariant(entry != null && typeof entry === "object");
        const marker = entry as { name?: unknown };
        providerReportInvariant(typeof marker.name === "string");
        return marker.name;
      })
    : [];
  const scanHits = report.scan?.hits;
  const reportHash = report.reportHash;
  const scannedFileCount = report.program?.scannedFileCount;
  providerReportInvariant(
    report.schema === "mimir-onchain-oracle-boundary-report-v1" &&
      report.hashDomain === "MIMIR_ONCHAIN_ORACLE_BOUNDARY_V1" &&
      report.safety?.usesRpc === false &&
      report.safety?.loadsKeypair === false &&
      report.safety?.signsTransactions === false &&
      report.safety?.sendsTransactions === false &&
      report.safety?.extendsProgramData === false &&
      report.safety?.deploysProgram === false &&
      report.scan?.matchCount === 0 &&
      Array.isArray(scanHits) &&
      scanHits.length === 0 &&
      report.onchainExternalOracleDependency === false &&
      typeof scannedFileCount === "number" &&
      Number.isSafeInteger(scannedFileCount) &&
      scannedFileCount > 0 &&
      typeof reportHash === "string" &&
      /^[0-9a-f]{64}$/.test(reportHash),
  );
  return {
    verified: true,
    reportHash,
    deniedMarkers: markers,
    scannedFileCount,
    onchainExternalOracleDependency: false,
    providerAdaptersLinkedOnchain: false,
    admissionModel: TIER_A_ONCHAIN_ADMISSION_MODEL,
  };
}

async function main(): Promise<void> {
  const routeableDepthAdapterFixtureSetHash =
    await loadRouteableDepthAdapterFixtureSetHash();
  const manipulationCostVectorHash = await loadManipulationCostVectorHash(
    routeableDepthAdapterFixtureSetHash,
  );
  const onchainOracleBoundary = await loadOnchainOracleBoundaryEvidence();
  const {
    anchorPolicy: providerReportAnchorPolicy,
    providerAccountEvidence,
    providerAccountClockSlot,
  } =
    await loadProviderAccountEvidenceReport();
  const selectedFeedId = Buffer.from(providerReportAnchorPolicy.feedId);
  const bucketStarts = [85n, 90n, 95n, 100n];
  const feedBucketFixtures = bucketStarts.map((bucketStartSlot, index) =>
    feedBucketAt(selectedFeedId, bucketStartSlot, index),
  );
  const feedBuckets = feedBucketFixtures.map((fixture) => fixture.header);
  const summary = summarizeFeedTwapFromBuckets({
    feedId: selectedFeedId,
    twapVersion: TEST_TWAP_VERSION,
    bucketSpanSlots: BUCKET_SPAN_SLOTS,
    expectedEndBucketStartSlot: TEST_SNAPSHOT_SLOT,
    clockSlot: DEFAULT_CLOCK_SLOT,
    maxObservationAgeSlots: 5,
    minSourceCount: 4,
    shortWindowBucketCount: SHORT_WINDOW_BUCKET_COUNT,
    mediumWindowBucketCount: MEDIUM_WINDOW_BUCKET_COUNT,
    longWindowBucketCount: LONG_WINDOW_BUCKET_COUNT,
    selectedPlanHash: TEST_PLAN_HASH,
    correlationMaskHash: CORRELATION_MASK_HASH,
    maxDispersionBps: 25,
    feedBuckets,
  });
  const anchorPolicy = await loadAnchorPolicyReport();
  if (
    stringifyTierAEvidenceBundleReport(anchorPolicy) !==
    stringifyTierAEvidenceBundleReport(providerReportAnchorPolicy)
  ) {
    throw new Error("InvalidAnchorPolicyReport");
  }
  const anchorPolicyHash = computeTierAAnchorPolicyHash(anchorPolicy);
  const oracleParityReport = await loadOracleParityReport(
    anchorPolicy,
    anchorPolicyHash,
    summary.long.twapPriceX64,
  );
  const routeableDepthRangeEvidence = buildRouteableDepthEvidenceFromRanges({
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
  const routeableDepthRangeEvidenceHash =
    computeRouteableDepthRangeEvidenceHash(routeableDepthRangeEvidence);
  await loadRouteableDepthRangeEvidenceHash(routeableDepthRangeEvidenceHash);
  const bundleReport = buildTierAEvidenceBundleReport({
    summary,
    sourceWeightsBps: SOURCE_WEIGHTS_BPS,
    venueGroupCount: 4,
    correlationGroupWeightsBps: CORRELATION_GROUP_WEIGHTS_BPS,
    acceptedNotional: ACCEPTED_NOTIONAL,
    manipulationSafetyFactor: MANIPULATION_SAFETY_FACTOR,
    minCoverageRatioBps: 10_000,
    minSourceCount: 4,
    minVenueGroupCount: 3,
    minCorrelationGroupCount: 3,
    maxConfidenceBps: 25,
    maxDispersionBps: 25,
    minDepthTo50BpsWindow: 100_000n,
    minManipulationCostFloorWindow:
      ACCEPTED_NOTIONAL * BigInt(MANIPULATION_SAFETY_FACTOR),
    maxTwapDivergenceBps: 25,
    minLiquidityAgeSlots: MIN_LIQUIDITY_AGE_SLOTS,
    liquidityAgeSlotsMin: 128n,
    routeableDepth: routeableDepthRangeEvidence,
    routeableDepthRangeEvidenceHash,
    routeableDepthAdapterFixtureSetHash,
    requireRouteableDepthRangeEvidenceHash: true,
    requireRouteableDepthAdapterFixtureSetHash: true,
    manipulationCostVectorHash,
    requireManipulationCostVectorHash: true,
    anchorPolicy,
    providerAccountEvidence,
    requireProviderAccountEvidence: true,
    oracleParityReport,
    onchainOracleBoundary,
    requireOnchainOracleBoundary: true,
    clockSlot: DEFAULT_CLOCK_SLOT,
    providerAccountClockSlot: providerAccountClockSlot ?? undefined,
    maxReportAgeSlots: 8,
  });
  const report = {
    schema: "mimir-tier-a-evidence-report-v1",
    mode:
      PROVIDER_ACCOUNT_LIVE_ACQUISITION_REPORT_PATH == null &&
      selectedFeedId.equals(TEST_FEED_ID)
        ? "offline-deterministic-fixture"
        : "offline-live-provider-bound",
    safety: bundleReport.safety,
    bundleHashDomain: bundleReport.bundleHashDomain,
    bundleHash: bundleReport.bundleHash,
    config: {
      bucketStarts,
      bucketSpanSlots: BUCKET_SPAN_SLOTS,
      shortWindowBucketCount: SHORT_WINDOW_BUCKET_COUNT,
      mediumWindowBucketCount: MEDIUM_WINDOW_BUCKET_COUNT,
      longWindowBucketCount: LONG_WINDOW_BUCKET_COUNT,
      selectedPlanHash: TEST_PLAN_HASH,
      correlationMaskHash: CORRELATION_MASK_HASH,
    },
    inputs: {
      feedBuckets: feedBucketFixtures.map((fixture) => ({
        pubkey: fixture.pubkey,
        bucketStartSlot: fixture.header.bucketStartSlot,
        newestObservationSlot: fixture.header.newestObservationSlot,
        sourceActivitySlotMin: fixture.header.sourceActivitySlotMin,
        sourceCount: fixture.header.sourceCount,
        sourceMask: fixture.header.sourceMask,
        twapPriceX64: fixture.header.twapPriceX64,
        sumPriceX64: fixture.header.sumPriceX64,
        sumWeight: fixture.header.sumWeight,
        depthTo50BpsMin: fixture.header.depthTo50BpsMin,
        liquidityMin: fixture.header.liquidityMin,
        confidenceMaxBps: fixture.header.confidenceMaxBps,
        maxDispersionBps: fixture.header.maxDispersionBps,
      })),
      routeableDepthRangeEvidence,
      routeableDepthRangeEvidenceHash,
      routeableDepthAdapterFixtureSetHash,
      manipulationCostVectorHash,
      routeableDepthEvidence: routeableDepthRangeEvidence,
      anchorPolicy,
      providerAccountEvidence,
      oracleParityReport,
      onchainOracleBoundary,
    },
    payload: bundleReport.payload,
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, stringifyTierAEvidenceBundleReport(report));
  console.log(`tier a evidence report: ${REPORT_PATH}`);
  console.log(`bundle hash: ${report.bundleHash}`);
  console.log(`tier a eligible: ${bundleReport.payload.evaluations.tierA.eligible}`);
  if (
    !bundleReport.payload.evaluations.derivedPolicy.eligible ||
    !bundleReport.payload.evaluations.routeableDepth.eligible ||
    !bundleReport.payload.evaluations.anchorPolicy.eligible ||
    bundleReport.payload.evaluations.providerAccount?.eligible !== true ||
    !bundleReport.payload.evaluations.oracleParity.eligible ||
    !bundleReport.payload.evaluations.tierA.eligible ||
    !bundleReport.payload.eligible
  ) {
    process.exitCode = 2;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
