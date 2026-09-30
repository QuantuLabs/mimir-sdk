import {
  mkdir,
  readFile,
  writeFile } from "node:fs/promises";
import path from "node:path";
import {
  AnchorProvider,
  computeTierAAnchorPolicyHash,
  evaluateTierAAnchorPolicy,
  stringifyAnchorPolicyReport,
  TIER_A_ANCHOR_POLICY_HASH_DOMAIN,
  type TierAAnchorPolicy
} from "../src/index.js";
import {
  TEST_FEED_ID
} from "../src/fixtures.js";

const REPORT_PATH =
  process.env.MIMIR_ANCHOR_POLICY_REPORT ??
  path.join("reports", "anchor-policy-latest.json");
const PROVIDER_ACCOUNT_EVIDENCE_REPORT_PATH =
  process.env.MIMIR_PROVIDER_ACCOUNT_EVIDENCE_REPORT ??
  path.join("reports", "provider-account-evidence-latest.json");
const PROVIDER_ACCOUNT_LIVE_ACQUISITION_REPORT_PATH =
  process.env.MIMIR_PROVIDER_ACCOUNT_LIVE_ACQUISITION_REPORT ?? null;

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

function reportRecord(value: unknown): Record<string, unknown> {
  reportInvariant(value != null && typeof value === "object");
  reportInvariant(!Array.isArray(value));
  return value as Record<string, unknown>;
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
  if (PROVIDER_ACCOUNT_LIVE_ACQUISITION_REPORT_PATH != null) {
    return loadAnchorPolicyFromLiveAcquisition(
      PROVIDER_ACCOUNT_LIVE_ACQUISITION_REPORT_PATH,
    );
  }
  return loadAnchorPolicyFromFixtureReport();
}

async function loadAnchorPolicyFromFixtureReport(): Promise<TierAAnchorPolicy> {
  const report = JSON.parse(
    await readFile(PROVIDER_ACCOUNT_EVIDENCE_REPORT_PATH, "utf8"),
  ) as {
    anchorPolicy?: unknown;
    evaluation?: {
      anchorPolicyHash?: unknown;
      eligible?: unknown;
    };
    providerAccountEvidence?: {
      providerFeedHash?: unknown;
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
    report.schema !== "mimir-provider-account-evidence-report-v1" ||
    report.safety?.usesRpc !== false ||
    report.safety?.loadsKeypair !== false ||
    report.safety?.signsTransactions !== false ||
    report.safety?.sendsTransactions !== false ||
    report.evaluation?.eligible !== true
  ) {
    throw new Error("InvalidProviderAccountEvidenceReport");
  }
  const anchorPolicy = parseAnchorPolicy(report.anchorPolicy);
  if (
    !Buffer.from(anchorPolicy.providerFeedHash).equals(
      reportBytes32(report.providerAccountEvidence?.providerFeedHash),
    ) ||
    report.evaluation?.anchorPolicyHash !==
      computeTierAAnchorPolicyHash(anchorPolicy).toString("hex")
  ) {
    throw new Error("InvalidProviderAccountEvidenceReport");
  }
  return anchorPolicy;
}

async function loadAnchorPolicyFromLiveAcquisition(
  pathname: string,
): Promise<TierAAnchorPolicy> {
  const report = JSON.parse(await readFile(pathname, "utf8")) as {
    hashDomain?: unknown;
    mode?: unknown;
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
  const payload = reportRecord(report.payload);
  const summary = reportRecord(payload.summary);
  const request = reportRecord(payload.liveAcquisitionRequest);
  const requestBody = reportRecord(request.request);
  const requestBlueprint = reportRecord(requestBody.requestBlueprint);
  const thresholds = reportRecord(requestBlueprint.thresholds);
  const liveResult = reportRecord(payload.liveResult);
  const liveEvaluation = reportRecord(liveResult.evaluation);
  reportInvariant(summary.liveProviderAccountAcquisitionComplete === true);
  reportInvariant(summary.productionProviderEvidenceComplete === true);
  reportInvariant(liveEvaluation.eligible === true);

  const feedId = reportBytes32(
    requestBody.expectedFeedId ?? requestBlueprint.expectedFeedId,
  );
  const providerProgramId = reportBytes32(
    requestBody.expectedProviderProgramId ??
      requestBlueprint.expectedProviderProgramId,
  );
  const providerFeedHash = reportBytes32(liveResult.providerFeedHash);
  const parsed = reportRecord(liveResult.parsed);
  const parsedFeedId =
    parsed.feedId == null ? feedId : reportBytes32(parsed.feedId);
  const anchorPolicy: TierAAnchorPolicy = {
    feedId,
    anchorProvider: AnchorProvider.Pyth,
    providerProgramId,
    providerFeedHash,
    verificationLevel: reportU16(thresholds.verificationLevel),
    minPublisherCount: reportU16(thresholds.minPublisherCount),
    maxConfidenceBps: reportBps(thresholds.maxConfidenceBps),
    maxPublishAgeSlots: reportSlotLike(thresholds.maxPublishAgeSlots),
    maxDivergenceBps: reportBps(thresholds.maxDivergenceBps),
  };
  const anchorPolicyHash = computeTierAAnchorPolicyHash(anchorPolicy);
  if (
    !providerProgramId.equals(reportBytes32(liveResult.providerProgramId)) ||
    !feedId.equals(parsedFeedId) ||
    liveEvaluation.anchorPolicyHash !== anchorPolicyHash.toString("hex")
  ) {
    throw new Error("InvalidProviderAccountLiveAcquisitionReport");
  }
  return anchorPolicy;
}

async function main(): Promise<void> {
  const anchorPolicy = await loadAnchorPolicy();
  const anchorPolicyHash = computeTierAAnchorPolicyHash(anchorPolicy);
  const expectedFeedId =
    PROVIDER_ACCOUNT_LIVE_ACQUISITION_REPORT_PATH == null
      ? TEST_FEED_ID
      : anchorPolicy.feedId;
  const evaluation = evaluateTierAAnchorPolicy({
    policy: anchorPolicy,
    expectedFeedId,
  });
  const report = {
    schema: "mimir-anchor-policy-report-v1",
    mode:
      PROVIDER_ACCOUNT_LIVE_ACQUISITION_REPORT_PATH == null
        ? "offline-deterministic-fixture"
        : "offline-live-provider-bound",
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      note:
        PROVIDER_ACCOUNT_LIVE_ACQUISITION_REPORT_PATH == null
          ? "SDK-only anchor policy fixture; no provider fetch, keypair, signature, transaction, CPI, or on-chain policy account dependency."
          : "SDK-only anchor policy report bound to a checked read-only provider live-acquisition report; no provider fetch, keypair, signature, transaction, CPI, or on-chain policy account dependency.",
    },
    hashDomain: TIER_A_ANCHOR_POLICY_HASH_DOMAIN,
    anchorPolicyHash,
    anchorPolicy,
    evaluation,
    remainingGates: [
      "live provider-account verification",
      "cryptographic provider proof verification",
      "on-chain anchor policy account admission",
    ],
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, stringifyAnchorPolicyReport(report));
  console.log(`anchor policy report: ${REPORT_PATH}`);
  console.log(`anchor policy hash: ${anchorPolicyHash.toString("hex")}`);
  console.log(`anchor policy eligible: ${evaluation.eligible}`);
  if (!evaluation.eligible) {
    process.exitCode = 2;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
