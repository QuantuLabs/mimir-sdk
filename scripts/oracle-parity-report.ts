import {
  mkdir,
  readFile,
  writeFile } from "node:fs/promises";
import {
  createPrivateKey,
  createPublicKey,
  sign as signMessage,
  } from "node:crypto";
import path from "node:path";
import {
  AnchorProvider,
  AnchorStatus,
  buildTierAOracleParityProofMessage,
  computeTierAAnchorPolicyHash,
  computeTierAOracleParityProofHash,
  computeTierAOracleParityReportHash,
  decodeFeedObservationBucketHeader,
  evaluateTierAOracleParityReport,
  FEED_BUCKET_OFFSETS,
  findFeedBucketPda,
  stringifyOracleParityReport,
  summarizeFeedTwapFromBuckets,
  TIER_A_ANCHOR_POLICY_HASH_DOMAIN,
  TIER_A_ORACLE_PARITY_PROOF_HASH_DOMAIN,
  TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN,
  TIER_A_ORACLE_PARITY_REPORT_HASH_DOMAIN,
  verifyTierAOracleParityProof,
  type TierAAnchorPolicy
} from "../src/index.js";
import {
  buildTestFeedObservationBucketHeader,
  TEST_FEED_ID,
  TEST_PLAN_HASH,
  TEST_SNAPSHOT_SLOT,
  TEST_TWAP_VERSION
} from "../src/fixtures.js";

const REPORT_PATH =
  process.env.MIMIR_ORACLE_PARITY_REPORT ??
  path.join("reports", "oracle-parity-latest.json");
const ANCHOR_POLICY_REPORT_PATH =
  process.env.MIMIR_ANCHOR_POLICY_REPORT ??
  path.join("reports", "anchor-policy-latest.json");

const DEFAULT_CLOCK_SLOT = TEST_SNAPSHOT_SLOT + 1n;
const BUCKET_SPAN_SLOTS = 5;
const LONG_WINDOW_BUCKET_COUNT = 4;
const MEDIUM_WINDOW_BUCKET_COUNT = 2;
const SHORT_WINDOW_BUCKET_COUNT = 1;
const CORRELATION_MASK_HASH = Buffer.alloc(32, 12);
const REFERENCE_FEED_HASH = Buffer.alloc(32, 49);
const FIXTURE_ED25519_PKCS8_PREFIX = Buffer.from(
  "302e020100300506032b657004220420",
  "hex",
);
const FIXTURE_ED25519_SEED = Buffer.from(
  "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f",
  "hex",
);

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
    buildFeedBucketHeader(buffer, bucketStartSlot, index, feedBucketBump);
    feedId.copy(buffer, FEED_BUCKET_OFFSETS.feedId);
  });
  return {
    pubkey: feedBucketPda.toBase58(),
    header: decodeFeedObservationBucketHeader(data),
  };
}

function buildFeedBucketHeader(
  data: Buffer,
  bucketStartSlot: bigint,
  index: number,
  feedBucketBump: number,
): void {
  const priceX64 = 1_000_000n + BigInt(index * 100);
  const sumWeight = 8n;
  writeU64(data, FEED_BUCKET_OFFSETS.bucketStartSlot, bucketStartSlot);
  writeU64(data, FEED_BUCKET_OFFSETS.firstObservationSlot, bucketStartSlot);
  writeU64(data, FEED_BUCKET_OFFSETS.newestObservationSlot, bucketStartSlot);
  writeU64(data, FEED_BUCKET_OFFSETS.sourceActivitySlotMin, bucketStartSlot);
  writeU128(data, FEED_BUCKET_OFFSETS.openPriceX64, priceX64);
  writeU128(data, FEED_BUCKET_OFFSETS.closePriceX64, priceX64);
  writeU128(data, FEED_BUCKET_OFFSETS.twapPriceX64, priceX64);
  writeU128(data, FEED_BUCKET_OFFSETS.minPriceX64, priceX64);
  writeU128(data, FEED_BUCKET_OFFSETS.maxPriceX64, priceX64 + 300n);
  writeU128(data, FEED_BUCKET_OFFSETS.sumPriceX64, priceX64 * sumWeight);
  writeU128(data, FEED_BUCKET_OFFSETS.sumWeight, sumWeight);
  data[FEED_BUCKET_OFFSETS.bump] = feedBucketBump;
}

function reportInvariant(condition: boolean): asserts condition {
  if (!condition) throw new Error("InvalidProviderAccountEvidenceReport");
}

function reportBytes(value: unknown): Buffer {
  reportInvariant(
    typeof value === "string" &&
      value.length % 2 === 0 &&
      /^[0-9a-f]+$/.test(value),
  );
  return Buffer.from(value, "hex");
}

function reportBytes32(value: unknown): Buffer {
  const bytes = reportBytes(value);
  reportInvariant(bytes.length === 32);
  return bytes;
}

function reportSlot(value: unknown): bigint {
  if (typeof value === "string") {
    reportInvariant(/^[0-9]+$/.test(value));
    return BigInt(value);
  }
  reportInvariant(
    typeof value === "number" &&
      Number.isInteger(value) &&
      value >= 0 &&
      Number.isSafeInteger(value),
  );
  return BigInt(value);
}

function reportSlotLike(value: unknown): bigint | number {
  if (typeof value === "number") {
    reportInvariant(
      Number.isInteger(value) && value >= 0 && Number.isSafeInteger(value),
    );
    return value;
  }
  return reportSlot(value);
}

function reportU16(value: unknown): number {
  reportInvariant(
    typeof value === "number" &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= 65_535,
  );
  return value;
}

function reportBps(value: unknown): number {
  reportInvariant(
    typeof value === "number" &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= 10_000,
  );
  return value;
}

function parseAnchorPolicy(value: unknown): TierAAnchorPolicy {
  reportInvariant(value != null && typeof value === "object");
  const source = value as Record<string, unknown>;
  reportInvariant(source.anchorProvider === AnchorProvider.Pyth);
  const policy: TierAAnchorPolicy = {
    feedId: reportBytes32(source.feedId),
    anchorProvider: AnchorProvider.Pyth,
    providerProgramId: reportBytes32(source.providerProgramId),
    providerFeedHash: reportBytes32(source.providerFeedHash),
    verificationLevel: reportU16(source.verificationLevel),
    minPublisherCount: reportU16(source.minPublisherCount),
    maxConfidenceBps: reportBps(source.maxConfidenceBps),
    maxPublishAgeSlots: reportSlotLike(source.maxPublishAgeSlots),
    maxDivergenceBps: reportBps(source.maxDivergenceBps),
  };
  if (source.nativeExceptionHash != null) {
    policy.nativeExceptionHash = reportBytes32(source.nativeExceptionHash);
  }
  return policy;
}

async function loadAnchorPolicy(): Promise<TierAAnchorPolicy> {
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

async function main(): Promise<void> {
  const anchorPolicy = await loadAnchorPolicy();
  const selectedFeedId = Buffer.from(anchorPolicy.feedId);
  const bucketStarts = [85n, 90n, 95n, 100n];
  const feedBucketFixtures = bucketStarts.map((bucketStartSlot, index) =>
    feedBucketAt(selectedFeedId, bucketStartSlot, index),
  );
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
    feedBuckets: feedBucketFixtures.map((fixture) => fixture.header),
  });
  const anchorPolicyHash = computeTierAAnchorPolicyHash(anchorPolicy);
  const parityReport = {
    feedId: selectedFeedId,
    reportSlot: TEST_SNAPSHOT_SLOT,
    mimirPriceX64: summary.long.twapPriceX64,
    referencePriceX64: summary.long.twapPriceX64 + 1_000n,
    anchorProvider: anchorPolicy.anchorProvider,
    anchorStatus: AnchorStatus.Ok,
    anchorPolicyHash,
    referenceFeedHash: REFERENCE_FEED_HASH,
    anchorConfidenceBps: 8,
    maxAnchorConfidenceBps: 10,
    maxAnchorDivergenceBps: 25,
    sourceCount: 4,
    venueGroupCount: 4,
    correlationGroupCount: 4,
  };
  const reportHash = computeTierAOracleParityReportHash(parityReport);
  const evaluation = evaluateTierAOracleParityReport({
    report: parityReport,
    anchorPolicy,
    expectedFeedId: selectedFeedId,
    expectedAnchorPolicyHash: anchorPolicyHash,
    clockSlot: DEFAULT_CLOCK_SLOT,
    maxReportAgeSlots: 8,
    minSourceCount: 4,
    minVenueGroupCount: 3,
    minCorrelationGroupCount: 3,
  });
  const fixturePrivateKey = createPrivateKey({
    key: Buffer.concat([FIXTURE_ED25519_PKCS8_PREFIX, FIXTURE_ED25519_SEED]),
    format: "der",
    type: "pkcs8",
  });
  const signerPublicKeyDer = createPublicKey(fixturePrivateKey).export({
    format: "der",
    type: "spki",
  });
  const proofMessage = buildTierAOracleParityProofMessage({
    reportHash,
    feedId: selectedFeedId,
    reportSlot: TEST_SNAPSHOT_SLOT,
  });
  const proof = {
    reportHash,
    feedId: selectedFeedId,
    reportSlot: TEST_SNAPSHOT_SLOT,
    signerPublicKeyDer,
    signature: signMessage(null, proofMessage, fixturePrivateKey),
    signatureAlgorithm: "ed25519" as const,
    messageDomain: TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN,
  };
  const proofHash = computeTierAOracleParityProofHash(proof);
  const proofEvaluation = verifyTierAOracleParityProof({
    proof,
    expectedReportHash: reportHash,
    expectedFeedId: selectedFeedId,
    expectedSignerPublicKeyDer: signerPublicKeyDer,
    clockSlot: DEFAULT_CLOCK_SLOT,
    maxProofAgeSlots: 8,
  });
  const report = {
    schema: "mimir-oracle-parity-report-v1",
    mode:
      Buffer.from(selectedFeedId).equals(TEST_FEED_ID)
        ? "offline-deterministic-fixture"
        : "offline-deterministic-anchor-policy-bound",
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      createsLocalEd25519FixtureSignature: true,
      note:
        Buffer.from(selectedFeedId).equals(TEST_FEED_ID)
          ? "SDK-only oracle parity fixture; no live provider fetch, Solana keypair, transaction signature, send, CPI, or on-chain provider parser path."
          : "SDK-only oracle parity synthetic report bound to the selected anchor policy; no live provider fetch, Solana keypair, transaction signature, send, CPI, or on-chain provider parser path.",
    },
    hashDomain: TIER_A_ORACLE_PARITY_REPORT_HASH_DOMAIN,
    proofHashDomain: TIER_A_ORACLE_PARITY_PROOF_HASH_DOMAIN,
    proofMessageDomain: TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN,
    reportHash,
    report: parityReport,
    evaluation,
    proofHash,
    proof,
    proofEvaluation,
    remainingGates: [
      "live external-oracle reference acquisition",
      "live production signer attestation acquisition",
      "on-chain parity/policy admission",
    ],
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, stringifyOracleParityReport(report));
  console.log(`oracle parity report: ${REPORT_PATH}`);
  console.log(`oracle parity report hash: ${reportHash.toString("hex")}`);
  console.log(`oracle parity proof hash: ${proofHash.toString("hex")}`);
  console.log(`oracle parity eligible: ${evaluation.eligible}`);
  console.log(`oracle parity proof verified: ${proofEvaluation.verified}`);
  if (!evaluation.eligible || !proofEvaluation.verified) {
    process.exitCode = 2;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
