import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { stringifyRouteableDepthRangeEvidenceReport } from "../src/index.js";

const REPORT_PATH =
  process.env.MIMIR_ROUTEABLE_DEPTH_PRODUCTION_CALIBRATION_REPORT ??
  path.join("reports", "routeable-depth-production-calibration-latest.json");
const ADAPTER_FIXTURES_REPORT =
  process.env.MIMIR_ROUTEABLE_DEPTH_ADAPTER_FIXTURES_REPORT ??
  path.join("reports", "routeable-depth-adapter-fixtures-latest.json");
const PRODUCTION_INPUTS_TEMPLATE_REPORT =
  process.env.MIMIR_ROUTEABLE_DEPTH_PRODUCTION_INPUTS_TEMPLATE_REPORT ??
  path.join("reports", "routeable-depth-production-inputs-template-latest.json");
const LIVE_ACQUISITION_REPORT =
  process.env.MIMIR_ROUTEABLE_DEPTH_LIVE_ACQUISITION_REPORT ??
  path.join("reports", "routeable-depth-live-acquisition-latest.json");
const MANIPULATION_COST_VECTOR_REPORT =
  process.env.MIMIR_MANIPULATION_COST_VECTOR_REPORT ??
  path.join("reports", "manipulation-cost-vector-latest.json");
const CALIBRATION_JSON =
  process.env.MIMIR_ROUTEABLE_DEPTH_CALIBRATION_JSON ?? null;
const HASH_DOMAIN = "MIMIR_ROUTEABLE_DEPTH_PRODUCTION_CALIBRATION_V1";
const PRODUCTION_PRIORITY_CALIBRATION_REQUEST_HASH_DOMAIN =
  "MIMIR_ROUTEABLE_DEPTH_PRODUCTION_PRIORITY_CALIBRATION_REQUEST_V1";
const PRODUCTION_PRIORITY_CALIBRATION_CONFIG_TEMPLATE_HASH_DOMAIN =
  "MIMIR_ROUTEABLE_DEPTH_PRODUCTION_PRIORITY_CALIBRATION_CONFIG_TEMPLATE_V1";
const MIN_LIQUIDITY_AGE_SLOTS = 64n;

interface LoadedJson {
  path: string;
  text: string;
  sha256: string;
  json: Record<string, unknown>;
}

interface CalibrationEntry {
  fixtureId: string;
  minLiquidityAgeSlots: string;
  capitalRequiredFloor: string;
  economicLossFloor: string;
  observationCount: number;
  observationWindowSlots: string;
  source: string;
}

function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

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

function domainSeparatedHash(domain: string, value: unknown): string {
  const hasher = createHash("sha256");
  hasher.update(domain, "ascii");
  hasher.update(Buffer.from([0]));
  hasher.update(stableStringify(value), "utf8");
  return hasher.digest("hex");
}

function fail(message: string): never {
  throw new Error(message);
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (value == null || typeof value !== "object" || Array.isArray(value)) {
    fail(label);
  }
  return value as Record<string, unknown>;
}

function asArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) fail(label);
  return value;
}

function asString(value: unknown, label: string): string {
  if (typeof value !== "string") fail(label);
  return value;
}

function asBool(value: unknown, label: string): boolean {
  if (typeof value !== "boolean") fail(label);
  return value;
}

function asNumber(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(label);
  return value;
}

function asInteger(value: unknown, label: string): number {
  const number = asNumber(value, label);
  if (!Number.isInteger(number)) fail(label);
  return number;
}

function asDecimalString(value: unknown, label: string): string {
  const text = asString(value, label);
  if (!/^[0-9]+$/.test(text)) fail(label);
  return text;
}

function assertHex64(value: unknown, label: string): string {
  const text = asString(value, label);
  if (!/^[0-9a-f]{64}$/.test(text)) fail(label);
  return text;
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
    fail(`${label}: unsafe mutation flags`);
  }
}

async function loadJson(pathname: string): Promise<LoadedJson> {
  const text = await readFile(pathname, "utf8");
  return {
    path: pathname,
    text,
    sha256: sha256Hex(text),
    json: asRecord(JSON.parse(text) as unknown, `Invalid JSON: ${pathname}`),
  };
}

async function loadOptionalCalibrationConfig(
  pathname: string | null,
): Promise<{ sha256: string | null; entries: CalibrationEntry[] | null }> {
  if (pathname == null) return { sha256: null, entries: null };
  const loaded = await loadJson(pathname);
  const entries = asArray(
    loaded.json.fixtures,
    "calibration config: invalid fixtures",
  ).map((entry, index): CalibrationEntry => {
    const record = asRecord(entry, `calibration config: invalid entry ${index}`);
    const observationCount = asInteger(
      record.observationCount,
      `calibration config: invalid observation count ${index}`,
    );
    if (observationCount <= 0) {
      fail(`calibration config: invalid observation count ${index}`);
    }
    const source = asString(
      record.source,
      `calibration config: invalid source ${index}`,
    );
    if (source.length === 0 || source.length > 128 || !/^[\x20-\x7e]+$/.test(source)) {
      fail(`calibration config: invalid source ${index}`);
    }
    return {
      fixtureId: asString(
        record.fixtureId,
        `calibration config: invalid fixture id ${index}`,
      ),
      minLiquidityAgeSlots: asDecimalString(
        record.minLiquidityAgeSlots,
        `calibration config: invalid min liquidity age ${index}`,
      ),
      capitalRequiredFloor: asDecimalString(
        record.capitalRequiredFloor,
        `calibration config: invalid capital floor ${index}`,
      ),
      economicLossFloor: asDecimalString(
        record.economicLossFloor,
        `calibration config: invalid economic-loss floor ${index}`,
      ),
      observationCount,
      observationWindowSlots: asDecimalString(
        record.observationWindowSlots,
        `calibration config: invalid observation window ${index}`,
      ),
      source,
    };
  });
  return { sha256: loaded.sha256, entries };
}

function requireReportHeader(
  report: Record<string, unknown>,
  schema: string,
  label: string,
): void {
  if (report.schema !== schema) fail(`${label}: invalid schema`);
  requireNoMutationSafety(report, label);
}

function fixtureIdsFromAdapterReport(report: Record<string, unknown>): string[] {
  return asArray(report.fixtures, "adapter report: missing fixtures").map(
    (entry, index) =>
      asString(
        asRecord(entry, `adapter report: invalid fixture ${index}`).fixtureId,
        `adapter report: invalid fixture id ${index}`,
      ),
  );
}

function productionPriorityFixtureIdsFromAdapterReport(
  report: Record<string, unknown>,
): string[] {
  return asArray(report.fixtures, "adapter report: missing fixtures")
    .map((entry, index) => {
      const fixture = asRecord(entry, `adapter report: invalid fixture ${index}`);
      return {
        fixtureId: asString(
          fixture.fixtureId,
          `adapter report: invalid fixture id ${index}`,
        ),
        productionPriorityEligible: asBool(
          fixture.productionPriorityEligible,
          `adapter report: invalid production priority flag ${index}`,
        ),
      };
    })
    .filter((fixture) => fixture.productionPriorityEligible)
    .map((fixture) => fixture.fixtureId);
}

function sourceFloorsFromManipulationReport(
  report: Record<string, unknown>,
): Map<string, { capitalRequiredFloor: bigint; economicLossFloor: bigint }> {
  const payload = asRecord(report.payload, "manipulation report: missing payload");
  const sources = asArray(payload.sources, "manipulation report: missing sources");
  const out = new Map<string, { capitalRequiredFloor: bigint; economicLossFloor: bigint }>();
  for (const [index, entry] of sources.entries()) {
    const source = asRecord(entry, `manipulation report: invalid source ${index}`);
    const sourceId = asString(
      source.sourceId,
      `manipulation report: invalid source id ${index}`,
    );
    out.set(sourceId, {
      capitalRequiredFloor: BigInt(
        asDecimalString(
          source.capitalRequiredFloor,
          `manipulation report: invalid capital floor ${sourceId}`,
        ),
      ),
      economicLossFloor: BigInt(
        asDecimalString(
          source.economicLossFloor,
          `manipulation report: invalid economic-loss floor ${sourceId}`,
        ),
      ),
    });
  }
  return out;
}

function validateProductionInputTemplate(args: {
  templateReport: LoadedJson;
  adapterReport: LoadedJson;
  manipulationReport: LoadedJson;
  requiredFixtureIds: readonly string[];
  requiredProductionPriorityFixtureIds: readonly string[];
  supportOnlyFixtureIds: readonly string[];
  sourceFloors: Map<string, { capitalRequiredFloor: bigint; economicLossFloor: bigint }>;
}): {
  inputTemplateHash: string;
  requiredLiveAccountCount: number;
  requiredProductionPriorityLiveAccountCount: number;
  requiredSupportOnlyLiveAccountCount: number;
} {
  const template = args.templateReport.json;
  if (
    template.schema !== "mimir-routeable-depth-production-inputs-template-v1" ||
    template.hashDomain !==
      "MIMIR_ROUTEABLE_DEPTH_PRODUCTION_INPUTS_TEMPLATE_V1"
  ) {
    fail("production input template: invalid schema/domain");
  }
  requireNoMutationSafety(template, "production input template");
  const payload = asRecord(template.payload, "production input template: missing payload");
  const inputTemplateHash = assertHex64(
    template.inputTemplateHash,
    "production input template: invalid hash",
  );
  if (
    inputTemplateHash !==
    domainSeparatedHash(
      "MIMIR_ROUTEABLE_DEPTH_PRODUCTION_INPUTS_TEMPLATE_V1",
      payload,
    )
  ) {
    fail("production input template: hash mismatch");
  }
  const inputs = asRecord(payload.inputs, "production input template: missing inputs");
  const summary = asRecord(
    payload.summary,
    "production input template: missing summary",
  );
  const sourcePriorityPolicy = asRecord(
    payload.sourcePriorityPolicy,
    "production input template: missing source priority policy",
  );
  const productionPriorityFixtureSet = new Set(
    args.requiredProductionPriorityFixtureIds,
  );
  const supportOnlyFixtureSet = new Set(args.supportOnlyFixtureIds);
  if (
    inputs.adapterFixturesReportSha256 !== args.adapterReport.sha256 ||
    inputs.fixtureSetHash !== args.adapterReport.json.fixtureSetHash ||
    inputs.manipulationCostVectorReportSha256 !== args.manipulationReport.sha256 ||
    inputs.manipulationCostVectorHash !== args.manipulationReport.json.vectorHash ||
    summary.productionInputTemplateComplete !== true ||
    summary.productionPriorityInputTemplateComplete !== true ||
    summary.supportOnlyInputTemplatePresent !== true ||
    summary.calibrationJsonTemplateComplete !== true ||
    summary.productionPriorityCalibrationJsonTemplateComplete !== true ||
    summary.supportOnlyCalibrationJsonTemplatePresent !== true ||
    summary.onchainExternalOracleDependency !== false ||
    summary.onchainProviderParserRequired !== false ||
    summary.minLiquidityAgeSlotsFloor !== MIN_LIQUIDITY_AGE_SLOTS.toString() ||
    summary.productionPriorityAdmissionRequiresSupportOnlyFixtures !== false ||
    summary.openBookSupportOnly !==
      args.supportOnlyFixtureIds.includes("openbook-l2-book-v1") ||
    stableStringify(
      asArray(
        sourcePriorityPolicy.productionPriorityFixtureIds,
        "production input template: invalid priority fixture ids",
      ),
    ) !== stableStringify(args.requiredProductionPriorityFixtureIds) ||
    stableStringify(
      asArray(
        sourcePriorityPolicy.supportOnlyFixtureIds,
        "production input template: invalid support-only fixture ids",
      ),
    ) !== stableStringify(args.supportOnlyFixtureIds) ||
    sourcePriorityPolicy.productionPriorityAdmissionRequiresSupportOnlyFixtures !==
      false ||
    sourcePriorityPolicy.openBookSupportOnly !==
      args.supportOnlyFixtureIds.includes("openbook-l2-book-v1")
  ) {
    fail("production input template: input binding mismatch");
  }
  const contracts = asArray(
    payload.fixtureInputContracts,
    "production input template: missing fixture contracts",
  );
  if (contracts.length !== args.requiredFixtureIds.length) {
    fail("production input template: fixture count mismatch");
  }
  let requiredLiveAccountCount = 0;
  let requiredProductionPriorityLiveAccountCount = 0;
  let requiredSupportOnlyLiveAccountCount = 0;
  for (const [index, entry] of contracts.entries()) {
    const contract = asRecord(
      entry,
      `production input template: invalid fixture contract ${index}`,
    );
    const fixtureId = asString(
      contract.fixtureId,
      `production input template: invalid fixture id ${index}`,
    );
    if (fixtureId !== args.requiredFixtureIds[index]) {
      fail(`production input template: fixture order mismatch ${fixtureId}`);
    }
    const liveAccounts = asRecord(
      contract.liveAccounts,
      `production input template: missing live accounts ${fixtureId}`,
    );
    const accountCount = asInteger(
      liveAccounts.accountCount,
      `production input template: invalid account count ${fixtureId}`,
    );
    requiredLiveAccountCount += accountCount;
    if (productionPriorityFixtureSet.has(fixtureId)) {
      requiredProductionPriorityLiveAccountCount += accountCount;
    } else if (supportOnlyFixtureSet.has(fixtureId)) {
      requiredSupportOnlyLiveAccountCount += accountCount;
    } else {
      fail(`production input template: unexpected fixture partition ${fixtureId}`);
    }
    const floors = args.sourceFloors.get(fixtureId);
    const calibration = asRecord(
      contract.calibration,
      `production input template: missing calibration ${fixtureId}`,
    );
    if (
      floors == null ||
      calibration.minLiquidityAgeSlotsFloor !==
        MIN_LIQUIDITY_AGE_SLOTS.toString() ||
      calibration.capitalRequiredFloor !== floors.capitalRequiredFloor.toString() ||
      calibration.economicLossFloor !== floors.economicLossFloor.toString() ||
      calibration.observationCountMinimum !== 1 ||
      calibration.observationWindowSlotsMinimum !== "1"
    ) {
      fail(`production input template: calibration contract mismatch ${fixtureId}`);
    }
  }
  if (
    asInteger(
      summary.requiredLiveAccountCount,
      "production input template: invalid required live account count",
    ) !== requiredLiveAccountCount
  ) {
    fail("production input template: live account count mismatch");
  }
  if (
    asInteger(
      summary.requiredProductionPriorityLiveAccountCount,
      "production input template: invalid priority live account count",
    ) !== requiredProductionPriorityLiveAccountCount ||
    asInteger(
      summary.requiredSupportOnlyLiveAccountCount,
      "production input template: invalid support-only live account count",
    ) !== requiredSupportOnlyLiveAccountCount ||
    asInteger(
      summary.requiredProductionPriorityCalibrationFixtureCount,
      "production input template: invalid priority calibration count",
    ) !== args.requiredProductionPriorityFixtureIds.length ||
    asInteger(
      summary.requiredSupportOnlyCalibrationFixtureCount,
      "production input template: invalid support-only calibration count",
    ) !== args.supportOnlyFixtureIds.length
  ) {
    fail("production input template: priority/support coverage mismatch");
  }
  return {
    inputTemplateHash,
    requiredLiveAccountCount,
    requiredProductionPriorityLiveAccountCount,
    requiredSupportOnlyLiveAccountCount,
  };
}

function validateCalibrationEntries(args: {
  entries: CalibrationEntry[] | null;
  requiredProductionPriorityFixtureIds: readonly string[];
  supportOnlyFixtureIds: readonly string[];
  sourceFloors: Map<string, { capitalRequiredFloor: bigint; economicLossFloor: bigint }>;
  productionPriorityLiveAccountAcquisitionComplete: boolean;
}): {
  calibrationEntries: CalibrationEntry[];
  missingProductionPriorityFixtureIds: string[];
  missingSupportOnlyFixtureIds: string[];
  invalidProductionPriorityFixtureIds: string[];
  invalidSupportOnlyFixtureIds: string[];
  calibrationConfigComplete: boolean;
  productionPriorityCalibrationConfigComplete: boolean;
  supportOnlyCalibrationConfigComplete: boolean;
  productionLiquidityCalibrationComplete: boolean;
} {
  const productionPriorityFixtureSet = new Set(
    args.requiredProductionPriorityFixtureIds,
  );
  const supportOnlyFixtureSet = new Set(args.supportOnlyFixtureIds);
  if (args.entries == null) {
    return {
      calibrationEntries: [],
      missingProductionPriorityFixtureIds: [
        ...args.requiredProductionPriorityFixtureIds,
      ],
      missingSupportOnlyFixtureIds: [...args.supportOnlyFixtureIds],
      invalidProductionPriorityFixtureIds: [],
      invalidSupportOnlyFixtureIds: [],
      calibrationConfigComplete: false,
      productionPriorityCalibrationConfigComplete: false,
      supportOnlyCalibrationConfigComplete: false,
      productionLiquidityCalibrationComplete: false,
    };
  }
  const byFixture = new Map<string, CalibrationEntry>();
  const invalidProductionPriorityFixtureIds: string[] = [];
  const invalidSupportOnlyFixtureIds: string[] = [];
  const markInvalid = (fixtureId: string): void => {
    if (productionPriorityFixtureSet.has(fixtureId)) {
      invalidProductionPriorityFixtureIds.push(fixtureId);
    } else {
      invalidSupportOnlyFixtureIds.push(fixtureId);
    }
  };
  for (const entry of args.entries) {
    if (byFixture.has(entry.fixtureId)) {
      markInvalid(entry.fixtureId);
      continue;
    }
    byFixture.set(entry.fixtureId, entry);
    const floors = args.sourceFloors.get(entry.fixtureId);
    if (
      floors == null ||
      (!productionPriorityFixtureSet.has(entry.fixtureId) &&
        !supportOnlyFixtureSet.has(entry.fixtureId))
    ) {
      markInvalid(entry.fixtureId);
      continue;
    }
    if (
      BigInt(entry.minLiquidityAgeSlots) < MIN_LIQUIDITY_AGE_SLOTS ||
      BigInt(entry.capitalRequiredFloor) < floors.capitalRequiredFloor ||
      BigInt(entry.economicLossFloor) < floors.economicLossFloor ||
      BigInt(entry.observationWindowSlots) === 0n
    ) {
      markInvalid(entry.fixtureId);
    }
  }
  const missingProductionPriorityFixtureIds =
    args.requiredProductionPriorityFixtureIds.filter(
      (fixtureId) => !byFixture.has(fixtureId),
    );
  const missingSupportOnlyFixtureIds = args.supportOnlyFixtureIds.filter(
    (fixtureId) => !byFixture.has(fixtureId),
  );
  const productionPriorityCalibrationConfigComplete =
    missingProductionPriorityFixtureIds.length === 0 &&
    invalidProductionPriorityFixtureIds.length === 0;
  const supportOnlyCalibrationConfigComplete =
    missingSupportOnlyFixtureIds.length === 0 &&
    invalidSupportOnlyFixtureIds.length === 0;
  const calibrationConfigComplete =
    productionPriorityCalibrationConfigComplete &&
    supportOnlyCalibrationConfigComplete;
  return {
    calibrationEntries: args.entries,
    missingProductionPriorityFixtureIds,
    missingSupportOnlyFixtureIds,
    invalidProductionPriorityFixtureIds,
    invalidSupportOnlyFixtureIds,
    calibrationConfigComplete,
    productionPriorityCalibrationConfigComplete,
    supportOnlyCalibrationConfigComplete,
    productionLiquidityCalibrationComplete:
      args.productionPriorityLiveAccountAcquisitionComplete &&
      productionPriorityCalibrationConfigComplete,
  };
}

function buildProductionPriorityCalibrationConfigTemplate(args: {
  productionPrioritySourceFloors: readonly {
    fixtureId: string;
    minLiquidityAgeSlotsFloor: string;
    capitalRequiredFloor: string;
    economicLossFloor: string;
    observationCountMinimum: number;
    observationWindowSlotsMinimum: string;
  }[];
  supportOnlyFixtureIds: readonly string[];
  productionInputTemplateHash: string;
  liveAcquisitionHash: string;
  productionPriorityLiveAcquisitionRequestHash: string;
  productionPriorityLiveAccountsConfigTemplateHash: string;
  manipulationCostVectorHash: string;
}): Record<string, unknown> {
  return {
    schema:
      "mimir-routeable-depth-production-priority-calibration-config-template-v1",
    fixtures: args.productionPrioritySourceFloors.map((floor) => ({
      fixtureId: floor.fixtureId,
      minLiquidityAgeSlots: floor.minLiquidityAgeSlotsFloor,
      capitalRequiredFloor: floor.capitalRequiredFloor,
      economicLossFloor: floor.economicLossFloor,
      observationCount: floor.observationCountMinimum,
      observationWindowSlots: floor.observationWindowSlotsMinimum,
      source: "<retained-live-market-observation-source>",
    })),
    supportOnlyFixtureIds: args.supportOnlyFixtureIds,
    openBookSupportOnly: args.supportOnlyFixtureIds.includes(
      "openbook-l2-book-v1",
    ),
    productionPriorityAdmissionRequiresSupportOnlyFixtures: false,
    inputs: {
      productionInputTemplateHash: args.productionInputTemplateHash,
      liveAcquisitionHash: args.liveAcquisitionHash,
      productionPriorityLiveAcquisitionRequestHash:
        args.productionPriorityLiveAcquisitionRequestHash,
      productionPriorityLiveAccountsConfigTemplateHash:
        args.productionPriorityLiveAccountsConfigTemplateHash,
      manipulationCostVectorHash: args.manipulationCostVectorHash,
    },
    safety: {
      offchainOnly: true,
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      extendsProgramData: false,
      deploysProgram: false,
      onchainExternalOracleDependency: false,
      onchainProviderParserRequired: false,
    },
  };
}

async function main(): Promise<void> {
  const [
    adapterReport,
    productionTemplateReport,
    liveAcquisitionReport,
    manipulationReport,
    calibrationConfig,
  ] = await Promise.all([
    loadJson(ADAPTER_FIXTURES_REPORT),
    loadJson(PRODUCTION_INPUTS_TEMPLATE_REPORT),
    loadJson(LIVE_ACQUISITION_REPORT),
    loadJson(MANIPULATION_COST_VECTOR_REPORT),
    loadOptionalCalibrationConfig(CALIBRATION_JSON),
  ]);
  requireReportHeader(
    adapterReport.json,
    "mimir-routeable-depth-adapter-fixtures-report-v1",
    "adapter report",
  );
  requireReportHeader(
    liveAcquisitionReport.json,
    "mimir-routeable-depth-live-acquisition-report-v1",
    "live acquisition report",
  );
  requireReportHeader(
    manipulationReport.json,
    "mimir-manipulation-cost-vector-report-v1",
    "manipulation report",
  );
  const livePayload = asRecord(
    liveAcquisitionReport.json.payload,
    "live acquisition report: missing payload",
  );
  const liveSummary = asRecord(
    livePayload.summary,
    "live acquisition report: missing summary",
  );
  const livePriorityRequest = asRecord(
    livePayload.productionPriorityLiveAcquisitionRequest,
    "live acquisition report: missing priority request",
  );
  const livePriorityRequestHash = assertHex64(
    livePriorityRequest.productionPriorityLiveAcquisitionRequestHash,
    "live acquisition report: invalid priority request hash",
  );
  const livePriorityAccountsConfigTemplate = asRecord(
    livePayload.productionPriorityLiveAccountsConfigTemplate,
    "live acquisition report: missing priority live accounts config template",
  );
  const livePriorityAccountsConfigTemplateHash = assertHex64(
    livePriorityAccountsConfigTemplate
      .productionPriorityLiveAccountsConfigTemplateHash,
    "live acquisition report: invalid priority live accounts config template hash",
  );
  const requiredFixtureIds = fixtureIdsFromAdapterReport(adapterReport.json);
  const requiredProductionPriorityFixtureIds =
    productionPriorityFixtureIdsFromAdapterReport(adapterReport.json);
  const productionPriorityFixtureSet = new Set(
    requiredProductionPriorityFixtureIds,
  );
  const supportOnlyFixtureIds = requiredFixtureIds.filter(
    (fixtureId) => !productionPriorityFixtureSet.has(fixtureId),
  );
  const sourceFloors = sourceFloorsFromManipulationReport(manipulationReport.json);
  const productionInputTemplate = validateProductionInputTemplate({
    templateReport: productionTemplateReport,
    adapterReport,
    manipulationReport,
    requiredFixtureIds,
    requiredProductionPriorityFixtureIds,
    supportOnlyFixtureIds,
    sourceFloors,
  });
  const productionPriorityLiveAccountAcquisitionComplete =
    liveSummary.productionPriorityLiveAccountAcquisitionComplete == null
      ? asBool(
          liveSummary.liveAccountAcquisitionComplete,
          "live acquisition report: invalid completion flag",
        )
      : asBool(
          liveSummary.productionPriorityLiveAccountAcquisitionComplete,
          "live acquisition report: invalid priority completion flag",
        );
  const supportOnlyLiveAccountAcquisitionComplete =
    liveSummary.supportOnlyLiveAccountAcquisitionComplete == null
      ? asBool(
          liveSummary.liveAccountAcquisitionComplete,
          "live acquisition report: invalid completion flag",
        )
      : asBool(
          liveSummary.supportOnlyLiveAccountAcquisitionComplete,
          "live acquisition report: invalid support-only completion flag",
        );
  const calibration = validateCalibrationEntries({
    entries: calibrationConfig.entries,
    requiredProductionPriorityFixtureIds,
    supportOnlyFixtureIds,
    sourceFloors,
    productionPriorityLiveAccountAcquisitionComplete,
  });
  const blockingReasons = [
    ...(productionPriorityLiveAccountAcquisitionComplete
      ? []
      : ["production-priority-live-account-acquisition-missing"]),
    ...(calibration.productionPriorityCalibrationConfigComplete
      ? []
      : ["production-priority-calibration-config-missing-or-incomplete"]),
    ...(calibration.productionLiquidityCalibrationComplete
      ? []
      : ["production-priority-liquidity-calibration-incomplete"]),
  ];
  const productionPrioritySourceFloors = requiredProductionPriorityFixtureIds.map(
    (fixtureId) => {
      const floors = sourceFloors.get(fixtureId);
      if (floors == null) fail(`missing production priority floors ${fixtureId}`);
      return {
        fixtureId,
        minLiquidityAgeSlotsFloor: MIN_LIQUIDITY_AGE_SLOTS.toString(),
        capitalRequiredFloor: floors.capitalRequiredFloor.toString(),
        economicLossFloor: floors.economicLossFloor.toString(),
        observationCountMinimum: 1,
        observationWindowSlotsMinimum: "1",
      };
    },
  );
  const liveAcquisitionHash = assertHex64(
    liveAcquisitionReport.json.acquisitionHash,
    "live acquisition report: invalid hash",
  );
  const manipulationCostVectorHash = assertHex64(
    manipulationReport.json.vectorHash,
    "manipulation report: invalid vector hash",
  );
  const productionPriorityCalibrationConfigTemplate =
    buildProductionPriorityCalibrationConfigTemplate({
      productionPrioritySourceFloors,
      supportOnlyFixtureIds,
      productionInputTemplateHash: productionInputTemplate.inputTemplateHash,
      liveAcquisitionHash,
      productionPriorityLiveAcquisitionRequestHash: livePriorityRequestHash,
      productionPriorityLiveAccountsConfigTemplateHash:
        livePriorityAccountsConfigTemplateHash,
      manipulationCostVectorHash,
    });
  const productionPriorityCalibrationConfigTemplateHash =
    domainSeparatedHash(
      PRODUCTION_PRIORITY_CALIBRATION_CONFIG_TEMPLATE_HASH_DOMAIN,
      productionPriorityCalibrationConfigTemplate,
    );
  const productionPriorityCalibrationRequest = {
    requiredProductionPriorityFixtureIds,
    supportOnlyFixtureIds,
    productionPrioritySourceFloors,
    liveAcquisitionHash,
    productionPriorityLiveAcquisitionRequestHash: livePriorityRequestHash,
    productionPriorityLiveAccountsConfigTemplateHash:
      livePriorityAccountsConfigTemplateHash,
    productionPriorityLiveAccountAcquisitionComplete,
    manipulationCostVectorHash,
    productionInputTemplateHash: productionInputTemplate.inputTemplateHash,
    productionPriorityCalibrationConfigTemplateHashDomain:
      PRODUCTION_PRIORITY_CALIBRATION_CONFIG_TEMPLATE_HASH_DOMAIN,
    productionPriorityCalibrationConfigTemplateHash,
    calibrationConfigPath: CALIBRATION_JSON,
    calibrationConfigSha256: calibrationConfig.sha256,
    calibrationJsonEnv: "MIMIR_ROUTEABLE_DEPTH_CALIBRATION_JSON",
    command:
      "NO_DNA=1 MIMIR_ROUTEABLE_DEPTH_CALIBRATION_JSON=<path> npm run evidence:routeable-depth-production-calibration",
    requiredOffchainOnly: true,
    openBookSupportOnly: supportOnlyFixtureIds.includes("openbook-l2-book-v1"),
    onchainExternalOracleDependency: false,
    onchainProviderParserRequired: false,
  };
  const productionPriorityCalibrationRequestHash = domainSeparatedHash(
    PRODUCTION_PRIORITY_CALIBRATION_REQUEST_HASH_DOMAIN,
    productionPriorityCalibrationRequest,
  );
  const payload = {
    inputs: {
      adapterFixturesReportPath: adapterReport.path,
      adapterFixturesReportSha256: adapterReport.sha256,
      fixtureSetHash: assertHex64(
        adapterReport.json.fixtureSetHash,
        "adapter report: invalid fixture set hash",
      ),
      liveAcquisitionReportPath: liveAcquisitionReport.path,
      liveAcquisitionReportSha256: liveAcquisitionReport.sha256,
      liveAcquisitionHash,
      manipulationCostVectorReportPath: manipulationReport.path,
      manipulationCostVectorReportSha256: manipulationReport.sha256,
      manipulationCostVectorHash,
      productionInputsTemplateReportPath: productionTemplateReport.path,
      productionInputsTemplateReportSha256: productionTemplateReport.sha256,
      productionInputTemplateHash: productionInputTemplate.inputTemplateHash,
      productionPriorityLiveAccountsConfigTemplateHash:
        livePriorityAccountsConfigTemplateHash,
      calibrationConfigPath: CALIBRATION_JSON,
      calibrationConfigSha256: calibrationConfig.sha256,
    },
    config: {
      minLiquidityAgeSlots: MIN_LIQUIDITY_AGE_SLOTS.toString(),
      requiredFixtureIds,
      requiredProductionPriorityFixtureIds,
      supportOnlyFixtureIds,
      productionInputTemplateRequiredLiveAccountCount:
        productionInputTemplate.requiredLiveAccountCount,
      productionInputTemplateRequiredProductionPriorityLiveAccountCount:
        productionInputTemplate.requiredProductionPriorityLiveAccountCount,
      productionInputTemplateRequiredSupportOnlyLiveAccountCount:
        productionInputTemplate.requiredSupportOnlyLiveAccountCount,
    },
    productionPriorityCalibrationRequest: {
      hashDomain: PRODUCTION_PRIORITY_CALIBRATION_REQUEST_HASH_DOMAIN,
      productionPriorityCalibrationRequestHash,
      request: productionPriorityCalibrationRequest,
      status: {
        calibrationConfigProvided: calibrationConfig.entries != null,
        productionPriorityCalibrationConfigComplete:
          calibration.productionPriorityCalibrationConfigComplete,
        productionPriorityLiveAccountAcquisitionComplete,
        productionPriorityLiquidityCalibrationComplete:
          calibration.productionLiquidityCalibrationComplete,
        supportOnlyCalibrationConfigComplete:
          calibration.supportOnlyCalibrationConfigComplete,
        openBookSupportOnly: supportOnlyFixtureIds.includes("openbook-l2-book-v1"),
        note:
          "This request binds the exact off-chain production-priority calibration inputs and floors. OpenBook remains support-only until non-dust executed turnover and live book-flow evidence are bound, and no RPC, keypair, signature, send, ProgramData extend, deploy, CPI, or on-chain provider parser is permitted.",
      },
    },
    productionPriorityCalibrationConfigTemplate: {
      hashDomain: PRODUCTION_PRIORITY_CALIBRATION_CONFIG_TEMPLATE_HASH_DOMAIN,
      productionPriorityCalibrationConfigTemplateHash,
      template: productionPriorityCalibrationConfigTemplate,
    },
    calibrationEntries: calibration.calibrationEntries,
    missingFixtureIds: [
      ...calibration.missingProductionPriorityFixtureIds,
      ...calibration.missingSupportOnlyFixtureIds,
    ],
    invalidFixtureIds: [
      ...calibration.invalidProductionPriorityFixtureIds,
      ...calibration.invalidSupportOnlyFixtureIds,
    ],
    missingProductionPriorityFixtureIds:
      calibration.missingProductionPriorityFixtureIds,
    missingSupportOnlyFixtureIds: calibration.missingSupportOnlyFixtureIds,
    invalidProductionPriorityFixtureIds:
      calibration.invalidProductionPriorityFixtureIds,
    invalidSupportOnlyFixtureIds: calibration.invalidSupportOnlyFixtureIds,
    summary: {
      calibrationPlanComplete: true,
      liveAccountAcquisitionComplete: asBool(
        liveSummary.liveAccountAcquisitionComplete,
        "live acquisition report: invalid completion flag",
      ),
      productionPriorityLiveAccountAcquisitionComplete,
      supportOnlyLiveAccountAcquisitionComplete,
      productionPriorityCalibrationRequestHash,
      productionPriorityCalibrationConfigTemplateHash,
      calibrationConfigProvided: calibrationConfig.entries != null,
      calibrationConfigComplete: calibration.calibrationConfigComplete,
      productionPriorityCalibrationConfigComplete:
        calibration.productionPriorityCalibrationConfigComplete,
      supportOnlyCalibrationConfigComplete:
        calibration.supportOnlyCalibrationConfigComplete,
      productionPriorityLiquidityCalibrationComplete:
        calibration.productionLiquidityCalibrationComplete,
      supportOnlyProductionLiquidityCalibrationComplete:
        supportOnlyLiveAccountAcquisitionComplete &&
        calibration.supportOnlyCalibrationConfigComplete,
      productionLiquidityCalibrationComplete:
        calibration.productionLiquidityCalibrationComplete,
      productionReady: calibration.productionLiquidityCalibrationComplete,
      productionInputTemplateBound: true,
      productionInputTemplateRequiredProductionPriorityLiveAccountCount:
        productionInputTemplate.requiredProductionPriorityLiveAccountCount,
      productionInputTemplateRequiredSupportOnlyLiveAccountCount:
        productionInputTemplate.requiredSupportOnlyLiveAccountCount,
      openBookSupportOnly: supportOnlyFixtureIds.includes("openbook-l2-book-v1"),
      blockingReasons,
    },
    remainingGates: calibration.productionLiquidityCalibrationComplete
      ? []
      : [
          "complete read-only live account acquisition for every production-priority routeable-depth fixture",
          "provide production-priority calibration floors from retained live market observations",
          "bind calibrated production-priority floors into TierA routeable-depth admission",
        ],
  };
  const report = {
    schema: "mimir-routeable-depth-production-calibration-report-v1",
    mode: "offline-production-routeable-depth-calibration",
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      extendsProgramData: false,
      deploysProgram: false,
      note:
        "Reads checked routeable-depth reports and optional calibration JSON only. It does not fetch accounts, load keypairs, sign, send, extend ProgramData, deploy, perform CPI, or add on-chain provider dependencies.",
    },
    hashDomain: HASH_DOMAIN,
    calibrationHash: domainSeparatedHash(HASH_DOMAIN, payload),
    payload,
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, stringifyRouteableDepthRangeEvidenceReport(report));
  console.log(`routeable depth production calibration report: ${REPORT_PATH}`);
  console.log(`calibration hash: ${report.calibrationHash}`);
  console.log(
    `production liquidity calibration complete: ${calibration.productionLiquidityCalibrationComplete}`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
