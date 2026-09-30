import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { stringifyRouteableDepthRangeEvidenceReport } from "../src/index.js";

const REPORT_PATH =
  process.env.MIMIR_ROUTEABLE_DEPTH_PRODUCTION_READINESS_REPORT ??
  path.join("reports", "routeable-depth-production-readiness-latest.json");
const ADAPTER_FIXTURES_REPORT =
  process.env.MIMIR_ROUTEABLE_DEPTH_ADAPTER_FIXTURES_REPORT ??
  path.join("reports", "routeable-depth-adapter-fixtures-latest.json");
const LIVE_ACQUISITION_REPORT =
  process.env.MIMIR_ROUTEABLE_DEPTH_LIVE_ACQUISITION_REPORT ??
  path.join("reports", "routeable-depth-live-acquisition-latest.json");
const PRODUCTION_CALIBRATION_REPORT =
  process.env.MIMIR_ROUTEABLE_DEPTH_PRODUCTION_CALIBRATION_REPORT ??
  path.join("reports", "routeable-depth-production-calibration-latest.json");
const HASH_DOMAIN = "MIMIR_ROUTEABLE_DEPTH_PRODUCTION_READINESS_V1";
const OPENBOOK_PRODUCTION_PRIORITY_BLOCKING_REASONS = [
  "openbook-live-trade-flow-proof-missing",
  "openbook-positive-live-turnover-proof-missing",
  "openbook-two-sided-depth-proof-missing",
  "openbook-liquidity-age-calibration-missing",
  "openbook-manipulation-cost-calibration-missing",
] as const;

const EXPECTED_FIXTURES = [
  {
    fixtureId: "orca-whirlpool-tick-array-v1",
    accountCount: 8,
    executableOnchainAdapter: true,
    productionPriorityEligible: true,
    productionPriorityBlockingReasons: [],
  },
  {
    fixtureId: "raydium-clmm-tick-array-v1",
    accountCount: 7,
    executableOnchainAdapter: true,
    productionPriorityEligible: true,
    productionPriorityBlockingReasons: [],
  },
  {
    fixtureId: "meteora-dlmm-three-bin-array-v1",
    accountCount: 7,
    executableOnchainAdapter: true,
    productionPriorityEligible: true,
    productionPriorityBlockingReasons: [],
  },
  {
    fixtureId: "openbook-l2-book-v1",
    accountCount: 5,
    executableOnchainAdapter: false,
    productionPriorityEligible: false,
    productionPriorityBlockingReasons:
      OPENBOOK_PRODUCTION_PRIORITY_BLOCKING_REASONS,
  },
] as const;

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((entry) => stableValue(entry));
  if (value != null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      out[key] = stableValue(source[key]);
    }
    return out;
  }
  return value;
}

function stableStringify(value: unknown): string {
  return JSON.stringify(stableValue(value));
}

function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function domainSeparatedHash(domain: string, value: unknown): string {
  const hasher = createHash("sha256");
  hasher.update(domain, "ascii");
  hasher.update(Buffer.from([0]));
  hasher.update(stableStringify(value), "utf8");
  return hasher.digest("hex");
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (value == null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(label);
  }
  return value as Record<string, unknown>;
}

function asArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(label);
  return value;
}

function asString(value: unknown, label: string): string {
  if (typeof value !== "string") throw new Error(label);
  return value;
}

function asBool(value: unknown, label: string): boolean {
  if (typeof value !== "boolean") throw new Error(label);
  return value;
}

function asNumber(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(label);
  }
  return value;
}

function asDecimalString(value: unknown, label: string): string {
  const text = asString(value, label);
  if (!/^[0-9]+$/.test(text)) throw new Error(label);
  return text;
}

function assertHex64(value: unknown, label: string): string {
  const text = asString(value, label);
  if (!/^[0-9a-f]{64}$/.test(text)) throw new Error(label);
  return text;
}

async function loadJsonReport(pathname: string): Promise<{
  text: string;
  json: Record<string, unknown>;
}> {
  const text = await readFile(pathname, "utf8");
  const json = asRecord(JSON.parse(text) as unknown, `Invalid JSON ${pathname}`);
  return { text, json };
}

function requireNoMutationSafety(
  report: Record<string, unknown>,
  label: string,
): void {
  const safety = asRecord(report.safety, `${label}: missing safety`);
  if (
    safety.loadsKeypair !== false ||
    safety.signsTransactions !== false ||
    safety.sendsTransactions !== false ||
    safety.extendsProgramData === true ||
    safety.deploysProgram === true
  ) {
    throw new Error(`${label}: unsafe mutation flags`);
  }
}

async function loadAdapterReport(): Promise<{
  text: string;
  json: Record<string, unknown>;
}> {
  const { text, json } = await loadJsonReport(ADAPTER_FIXTURES_REPORT);
  if (json.schema !== "mimir-routeable-depth-adapter-fixtures-report-v1") {
    throw new Error("Invalid adapter report schema");
  }
  return { text, json };
}

async function loadLiveAcquisitionReport(): Promise<{
  text: string;
  json: Record<string, unknown>;
}> {
  const { text, json } = await loadJsonReport(LIVE_ACQUISITION_REPORT);
  if (json.schema !== "mimir-routeable-depth-live-acquisition-report-v1") {
    throw new Error("Invalid live acquisition report schema");
  }
  if (json.hashDomain !== "MIMIR_ROUTEABLE_DEPTH_LIVE_ACQUISITION_V1") {
    throw new Error("Invalid live acquisition hash domain");
  }
  requireNoMutationSafety(json, "routeableDepthLiveAcquisition");
  const payload = asRecord(
    json.payload,
    "routeableDepthLiveAcquisition: missing payload",
  );
  const acquisitionHash = assertHex64(
    json.acquisitionHash,
    "routeableDepthLiveAcquisition: invalid acquisition hash",
  );
  if (
    acquisitionHash !==
    domainSeparatedHash("MIMIR_ROUTEABLE_DEPTH_LIVE_ACQUISITION_V1", payload)
  ) {
    throw new Error("routeableDepthLiveAcquisition: acquisition hash mismatch");
  }
  return { text, json };
}

async function loadProductionCalibrationReport(): Promise<{
  text: string;
  json: Record<string, unknown>;
}> {
  const { text, json } = await loadJsonReport(PRODUCTION_CALIBRATION_REPORT);
  if (json.schema !== "mimir-routeable-depth-production-calibration-report-v1") {
    throw new Error("Invalid production calibration report schema");
  }
  if (json.hashDomain !== "MIMIR_ROUTEABLE_DEPTH_PRODUCTION_CALIBRATION_V1") {
    throw new Error("Invalid production calibration hash domain");
  }
  requireNoMutationSafety(json, "routeableDepthProductionCalibration");
  const payload = asRecord(
    json.payload,
    "routeableDepthProductionCalibration: missing payload",
  );
  const calibrationHash = assertHex64(
    json.calibrationHash,
    "routeableDepthProductionCalibration: invalid calibration hash",
  );
  if (
    calibrationHash !==
    domainSeparatedHash(
      "MIMIR_ROUTEABLE_DEPTH_PRODUCTION_CALIBRATION_V1",
      payload,
    )
  ) {
    throw new Error("routeableDepthProductionCalibration: calibration hash mismatch");
  }
  return { text, json };
}

async function main(): Promise<void> {
  const [adapterReport, liveAcquisitionReport, productionCalibrationReport] =
    await Promise.all([
      loadAdapterReport(),
      loadLiveAcquisitionReport(),
      loadProductionCalibrationReport(),
    ]);
  const adapterConfig = asRecord(
    adapterReport.json.config,
    "adapter report missing config",
  );
  const liveAcquisitionPayload = asRecord(
    liveAcquisitionReport.json.payload,
    "live acquisition report missing payload",
  );
  const liveAcquisitionInputs = asRecord(
    liveAcquisitionPayload.inputs,
    "live acquisition report missing inputs",
  );
  const liveAcquisitionSummary = asRecord(
    liveAcquisitionPayload.summary,
    "live acquisition report missing summary",
  );
  const liveAcquisitionHash = assertHex64(
    liveAcquisitionReport.json.acquisitionHash,
    "live acquisition report invalid acquisition hash",
  );
  const productionCalibrationPayload = asRecord(
    productionCalibrationReport.json.payload,
    "production calibration report missing payload",
  );
  const productionCalibrationInputs = asRecord(
    productionCalibrationPayload.inputs,
    "production calibration report missing inputs",
  );
  const productionCalibrationSummary = asRecord(
    productionCalibrationPayload.summary,
    "production calibration report missing summary",
  );
  const productionCalibrationHash = assertHex64(
    productionCalibrationReport.json.calibrationHash,
    "production calibration report invalid calibration hash",
  );
  const accountBundleHashes = asArray(
    adapterReport.json.accountBundleHashes,
    "adapter report missing account bundle hashes",
  ).map((entry) => asRecord(entry, "invalid account bundle hash"));
  const fixtures = asArray(
    adapterReport.json.fixtures,
    "adapter report missing fixtures",
  ).map((entry) => asRecord(entry, "invalid fixture"));
  const fixtureById = new Map<string, Record<string, unknown>>();
  for (const fixture of fixtures) {
    fixtureById.set(asString(fixture.fixtureId, "fixture missing id"), fixture);
  }
  if (
    liveAcquisitionInputs.adapterFixturesReportSha256 !==
      sha256Hex(adapterReport.text) ||
    liveAcquisitionInputs.fixtureSetHash !== adapterReport.json.fixtureSetHash ||
    liveAcquisitionInputs.accountBundleSetHash !==
      adapterReport.json.accountBundleSetHash
  ) {
    throw new Error("Live acquisition report does not bind adapter fixtures");
  }
  if (
    productionCalibrationInputs.adapterFixturesReportSha256 !==
      sha256Hex(adapterReport.text) ||
    productionCalibrationInputs.liveAcquisitionReportSha256 !==
      sha256Hex(liveAcquisitionReport.text) ||
    productionCalibrationInputs.liveAcquisitionHash !== liveAcquisitionHash ||
    productionCalibrationInputs.fixtureSetHash !== adapterReport.json.fixtureSetHash
  ) {
    throw new Error("Production calibration report does not bind inputs");
  }
  const liveProductionAccountAcquisitionComplete = asBool(
    liveAcquisitionSummary.liveAccountAcquisitionComplete,
    "live acquisition report missing completion flag",
  );
  const productionPriorityLiveAccountAcquisitionComplete =
    liveAcquisitionSummary.productionPriorityLiveAccountAcquisitionComplete ==
    null
      ? liveProductionAccountAcquisitionComplete
      : asBool(
          liveAcquisitionSummary.productionPriorityLiveAccountAcquisitionComplete,
          "live acquisition report missing priority completion flag",
        );
  const supportOnlyLiveAccountAcquisitionComplete =
    liveAcquisitionSummary.supportOnlyLiveAccountAcquisitionComplete == null
      ? liveProductionAccountAcquisitionComplete
      : asBool(
          liveAcquisitionSummary.supportOnlyLiveAccountAcquisitionComplete,
          "live acquisition report missing support-only completion flag",
        );
  const productionLiquidityCalibrationComplete = asBool(
    productionCalibrationSummary.productionLiquidityCalibrationComplete,
    "production calibration report missing completion flag",
  );
  const productionPriorityLiquidityCalibrationComplete =
    productionCalibrationSummary.productionPriorityLiquidityCalibrationComplete ==
    null
      ? productionLiquidityCalibrationComplete
      : asBool(
          productionCalibrationSummary.productionPriorityLiquidityCalibrationComplete,
          "production calibration report missing priority completion flag",
        );
  const supportOnlyProductionLiquidityCalibrationComplete =
    productionCalibrationSummary.supportOnlyProductionLiquidityCalibrationComplete ==
    null
      ? productionLiquidityCalibrationComplete
      : asBool(
          productionCalibrationSummary.supportOnlyProductionLiquidityCalibrationComplete,
          "production calibration report missing support-only completion flag",
        );
  const accountCountById = new Map<string, number>();
  for (const entry of accountBundleHashes) {
    accountCountById.set(
      asString(entry.fixtureId, "account bundle missing id"),
      asNumber(entry.accountCount, "account bundle missing count"),
    );
  }

  const adapterReadiness = EXPECTED_FIXTURES.map((expected) => {
    const fixture = fixtureById.get(expected.fixtureId);
    if (fixture == null) {
      throw new Error(`Missing expected fixture ${expected.fixtureId}`);
    }
    const evaluation = asRecord(
      fixture.evaluation,
      `fixture ${expected.fixtureId} missing evaluation`,
    );
    const observedLiquidityAgeSlotsMin = asDecimalString(
      evaluation.minLiquidityAgeSlotsObserved,
      `fixture ${expected.fixtureId} missing observed liquidity age`,
    );
    const accountCount = accountCountById.get(expected.fixtureId);
    if (accountCount == null) {
      throw new Error(`Missing account bundle ${expected.fixtureId}`);
    }
    const executableOnchainAdapter = asBool(
      fixture.executableOnchainAdapter,
      `fixture ${expected.fixtureId} missing executable flag`,
    );
    const productionPriorityEligible = asBool(
      fixture.productionPriorityEligible,
      `fixture ${expected.fixtureId} missing production priority flag`,
    );
    const productionPriorityBlockingReasons = asArray(
      fixture.productionPriorityBlockingReasons,
      `fixture ${expected.fixtureId} missing production priority blockers`,
    ).map((reason, reasonIndex) =>
      asString(
        reason,
        `fixture ${expected.fixtureId} invalid production priority blocker ${reasonIndex}`,
      ),
    );
    if (
      productionPriorityEligible !== expected.productionPriorityEligible ||
      stableStringify(productionPriorityBlockingReasons) !==
        stableStringify(expected.productionPriorityBlockingReasons)
    ) {
      throw new Error(`Invalid production priority fixture ${expected.fixtureId}`);
    }
    const fixtureEligible = asBool(
      evaluation.eligible,
      `fixture ${expected.fixtureId} missing eligibility`,
    );
    const liveAccountAcquisitionCompleteForFixture = productionPriorityEligible
      ? productionPriorityLiveAccountAcquisitionComplete
      : supportOnlyLiveAccountAcquisitionComplete;
    const productionLiquidityCalibrationCompleteForFixture =
      productionPriorityEligible
        ? productionPriorityLiquidityCalibrationComplete
        : supportOnlyProductionLiquidityCalibrationComplete;
    const blockingReasons = [
      ...(liveAccountAcquisitionCompleteForFixture
        ? []
        : [
            productionPriorityEligible
              ? "production-priority-live-account-acquisition-missing"
              : "support-only-live-account-acquisition-missing",
          ]),
      ...(productionLiquidityCalibrationCompleteForFixture
        ? []
        : [
            productionPriorityEligible
              ? "production-priority-liquidity-calibration-missing"
              : "support-only-liquidity-calibration-missing",
          ]),
      ...(executableOnchainAdapter
        ? []
        : ["onchain-routeable-adapter-not-executable"]),
      ...productionPriorityBlockingReasons,
    ];
    return {
      fixtureId: expected.fixtureId,
      adapterName: asString(
        fixture.adapterName,
        `fixture ${expected.fixtureId} missing adapter name`,
      ),
      adapterType: asNumber(
        fixture.adapterType,
        `fixture ${expected.fixtureId} missing adapter type`,
      ),
      sourceLayout: asString(
        fixture.sourceLayout,
        `fixture ${expected.fixtureId} missing source layout`,
      ),
      expectedAccountCount: expected.accountCount,
      accountCount,
      fixtureEligible,
      executableOnchainAdapter,
      productionPriorityEligible,
      productionPriorityBlockingReasons,
      observedLiquidityAgeSlotsMin,
      liveAccountAcquisition: liveAccountAcquisitionCompleteForFixture
        ? "read-only-live-bundle-fetched"
        : "plan-only",
      liveCalibrationReady: productionLiquidityCalibrationCompleteForFixture,
      blockingReasons,
    };
  });

  const fixtureCoverageComplete = adapterReadiness.every(
    (entry) =>
      entry.accountCount === entry.expectedAccountCount &&
      entry.executableOnchainAdapter ===
        EXPECTED_FIXTURES.find(
          (expected) => expected.fixtureId === entry.fixtureId,
        )?.executableOnchainAdapter &&
      entry.fixtureEligible,
  );
  const executableAdapterCount = adapterReadiness.filter(
    (entry) => entry.executableOnchainAdapter,
  ).length;
  const requiredExecutableAdapterCount = EXPECTED_FIXTURES.filter(
    (fixture) => fixture.executableOnchainAdapter,
  ).length;
  const missingExecutableAdapterFixtureIds = EXPECTED_FIXTURES.filter(
    (fixture) =>
      fixture.executableOnchainAdapter &&
      !adapterReadiness.some(
        (entry) =>
          entry.fixtureId === fixture.fixtureId && entry.executableOnchainAdapter,
      ),
  ).map((fixture) => fixture.fixtureId);
  const onchainExecutableAdapterCoverageComplete =
    executableAdapterCount === requiredExecutableAdapterCount;
  const productionPriorityFixtureIds = adapterReadiness
    .filter((entry) => entry.productionPriorityEligible)
    .map((entry) => entry.fixtureId);
  const supportOnlyFixtureIds = adapterReadiness
    .filter((entry) => !entry.productionPriorityEligible)
    .map((entry) => entry.fixtureId);
  const productionPriorityCoverageComplete =
    stableStringify(productionPriorityFixtureIds) ===
      stableStringify(["orca-whirlpool-tick-array-v1", "raydium-clmm-tick-array-v1", "meteora-dlmm-three-bin-array-v1"]) &&
    stableStringify(supportOnlyFixtureIds) ===
      stableStringify(["openbook-l2-book-v1"]);
  const openBookReadiness = adapterReadiness.find(
    (entry) => entry.fixtureId === "openbook-l2-book-v1",
  );
  if (openBookReadiness == null) {
    throw new Error("Missing OpenBook routeable readiness");
  }
  const openBookProductionPriorityBlockingReasons =
    openBookReadiness.productionPriorityBlockingReasons;
  const openBookProductionPriorityBlocked =
    supportOnlyFixtureIds.includes("openbook-l2-book-v1") &&
    stableStringify(openBookProductionPriorityBlockingReasons) ===
      stableStringify(OPENBOOK_PRODUCTION_PRIORITY_BLOCKING_REASONS);
  const productionReady =
    fixtureCoverageComplete &&
    productionPriorityLiveAccountAcquisitionComplete &&
    productionPriorityLiquidityCalibrationComplete &&
    onchainExecutableAdapterCoverageComplete &&
    productionPriorityCoverageComplete;
  const blockingReasons = [
    ...(productionPriorityLiveAccountAcquisitionComplete
      ? []
      : ["production-priority-live-account-acquisition-missing"]),
    ...(productionPriorityLiquidityCalibrationComplete
      ? []
      : ["production-priority-liquidity-calibration-missing"]),
    ...(onchainExecutableAdapterCoverageComplete
      ? []
      : ["onchain-routeable-adapter-coverage-incomplete"]),
    ...(productionPriorityCoverageComplete
      ? []
      : ["production-priority-source-coverage-incomplete"]),
  ];
  const readinessPayload = {
    inputs: {
      adapterFixturesReportPath: ADAPTER_FIXTURES_REPORT,
      adapterFixturesReportSha256: sha256Hex(adapterReport.text),
      fixtureSetHash: assertHex64(
        adapterReport.json.fixtureSetHash,
        "invalid fixture set hash",
      ),
      traversalSetHash: assertHex64(
        adapterReport.json.traversalSetHash,
        "invalid traversal set hash",
      ),
      accountBundleSetHash: assertHex64(
        adapterReport.json.accountBundleSetHash,
        "invalid account bundle set hash",
      ),
      liveAcquisitionReportPath: LIVE_ACQUISITION_REPORT,
      liveAcquisitionReportSha256: sha256Hex(liveAcquisitionReport.text),
      liveAcquisitionHash,
      productionCalibrationReportPath: PRODUCTION_CALIBRATION_REPORT,
      productionCalibrationReportSha256: sha256Hex(
        productionCalibrationReport.text,
      ),
      productionCalibrationHash,
    },
    config: {
      targetBps: asNumber(adapterConfig.targetBps, "invalid target bps"),
      acceptedNotional: asDecimalString(
        adapterConfig.acceptedNotional,
        "invalid accepted notional",
      ),
      minLiquidityAgeSlots: asDecimalString(
        adapterConfig.minLiquidityAgeSlots,
        "invalid min liquidity age",
      ),
      requiredFixtureIds: EXPECTED_FIXTURES.map((fixture) => fixture.fixtureId),
      requiredAccountCounts: EXPECTED_FIXTURES.map((fixture) => ({
        fixtureId: fixture.fixtureId,
        accountCount: fixture.accountCount,
      })),
    },
    adapterReadiness,
    summary: {
      fixtureCoverageComplete,
      offlineFixtureSetEligible: adapterReadiness.every(
        (entry) => entry.fixtureEligible,
      ),
      allFixtureLiveAccountAcquisitionComplete:
        liveProductionAccountAcquisitionComplete,
      liveProductionAccountAcquisitionComplete:
        productionPriorityLiveAccountAcquisitionComplete,
      productionPriorityLiveAccountAcquisitionComplete,
      supportOnlyLiveAccountAcquisitionComplete,
      liveAcquisitionTargetPlanComplete: asBool(
        liveAcquisitionSummary.liveAccountTargetsPlanned,
        "live acquisition report missing target plan flag",
      ),
      productionCalibrationPlanComplete: asBool(
        productionCalibrationSummary.calibrationPlanComplete,
        "production calibration report missing plan flag",
      ),
      productionLiquidityCalibrationComplete,
      productionPriorityLiquidityCalibrationComplete,
      supportOnlyProductionLiquidityCalibrationComplete,
      executableAdapterCount,
      requiredExecutableAdapterCount,
      missingExecutableAdapterFixtureIds,
      onchainExecutableAdapterCoverageComplete,
      productionPriorityFixtureIds,
      supportOnlyFixtureIds,
      productionPriorityCoverageComplete,
      openBookProductionPriorityBlocked,
      openBookProductionPriorityBlockingReasons,
      productionReady,
      blockingReasons,
    },
    remainingGates: [
      ...(productionPriorityLiveAccountAcquisitionComplete
        ? []
        : [
            "collect read-only live production account bundles for each production-priority fixture id",
          ]),
      ...(productionPriorityLiquidityCalibrationComplete
        ? []
        : [
            "calibrate min liquidity age and economic-loss floors from production-priority live markets",
          ]),
      ...(onchainExecutableAdapterCoverageComplete
        ? []
        : [
            "implement executable on-chain routeable-depth adapters beyond bounded Orca Whirlpool, Raydium CLMM, and Meteora DLMM",
          ]),
      ...(productionReady
        ? []
        : ["bind calibrated live routeable-depth evidence into TierA admission"]),
    ],
  };

  const report = {
    schema: "mimir-routeable-depth-production-readiness-report-v1",
    mode: "offline-production-routeable-depth-readiness",
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      note:
        "Reads checked local adapter fixtures and records production readiness gates only. It does not fetch live accounts, sign, send, or add any on-chain provider dependency.",
    },
    hashDomain: HASH_DOMAIN,
    readinessHash: domainSeparatedHash(HASH_DOMAIN, readinessPayload),
    readinessPayload,
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, stringifyRouteableDepthRangeEvidenceReport(report));
  console.log(`routeable depth production readiness report: ${REPORT_PATH}`);
  console.log(`readiness hash: ${report.readinessHash}`);
  console.log("production ready: false");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
