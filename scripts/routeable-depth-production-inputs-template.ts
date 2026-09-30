import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { stringifyRouteableDepthRangeEvidenceReport } from "../src/index.js";

const REPORT_PATH =
  process.env.MIMIR_ROUTEABLE_DEPTH_PRODUCTION_INPUTS_TEMPLATE_REPORT ??
  path.join("reports", "routeable-depth-production-inputs-template-latest.json");
const ADAPTER_FIXTURES_REPORT =
  process.env.MIMIR_ROUTEABLE_DEPTH_ADAPTER_FIXTURES_REPORT ??
  path.join("reports", "routeable-depth-adapter-fixtures-latest.json");
const MANIPULATION_COST_VECTOR_REPORT =
  process.env.MIMIR_MANIPULATION_COST_VECTOR_REPORT ??
  path.join("reports", "manipulation-cost-vector-latest.json");
const HASH_DOMAIN = "MIMIR_ROUTEABLE_DEPTH_PRODUCTION_INPUTS_TEMPLATE_V1";
const MIN_LIQUIDITY_AGE_SLOTS = 64n;

interface LoadedJson {
  path: string;
  text: string;
  sha256: string;
  json: Record<string, unknown>;
}

interface AccountRequestContract {
  role: string;
  expectedOwnerProgramIdHex: string;
  minDataLength: number;
  allowExecutable: false;
  liveAccountPlaceholder: string;
}

interface FixtureInputContract {
  fixtureId: string;
  adapterName: string;
  adapterType: number;
  sourceLayout: string;
  executableOnchainAdapter: boolean;
  productionPriorityEligible: boolean;
  productionPriorityBlockingReasons: string[];
  liveAccounts: {
    accountCount: number;
    requests: AccountRequestContract[];
  };
  calibration: {
    minLiquidityAgeSlotsFloor: string;
    capitalRequiredFloor: string;
    economicLossFloor: string;
    observationCountMinimum: number;
    observationWindowSlotsMinimum: string;
    sourceRequirement: string;
  };
}

interface ManipulationFloors {
  capitalRequiredFloor: string;
  economicLossFloor: string;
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
  if (!Number.isSafeInteger(number)) fail(label);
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

function assertAsciiRole(value: unknown, label: string): string {
  const text = asString(value, label);
  if (!/^[\x20-\x7e]{1,128}$/.test(text)) fail(label);
  return text;
}

function assertPositiveDataLength(value: unknown, label: string): number {
  const number = asInteger(value, label);
  if (number <= 0 || number > 10_000_000) fail(label);
  return number;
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

function sourceFloorsFromManipulationReport(
  report: Record<string, unknown>,
): Map<string, ManipulationFloors> {
  const payload = asRecord(report.payload, "manipulation report: missing payload");
  const sources = asArray(payload.sources, "manipulation report: missing sources");
  const out = new Map<string, ManipulationFloors>();
  for (const [index, entry] of sources.entries()) {
    const source = asRecord(entry, `manipulation report: invalid source ${index}`);
    const sourceId = asString(
      source.sourceId,
      `manipulation report: invalid source id ${index}`,
    );
    if (out.has(sourceId)) fail(`manipulation report: duplicate source ${sourceId}`);
    out.set(sourceId, {
      capitalRequiredFloor: asDecimalString(
        source.capitalRequiredFloor,
        `manipulation report: invalid capital floor ${sourceId}`,
      ),
      economicLossFloor: asDecimalString(
        source.economicLossFloor,
        `manipulation report: invalid economic-loss floor ${sourceId}`,
      ),
    });
  }
  return out;
}

function buildFixtureInputContracts(args: {
  adapterReport: Record<string, unknown>;
  sourceFloors: Map<string, ManipulationFloors>;
}): FixtureInputContract[] {
  const fixtures = asArray(
    args.adapterReport.fixtures,
    "adapter report: missing fixtures",
  ).map((entry) => asRecord(entry, "adapter report: invalid fixture"));
  const fixtureById = new Map<string, Record<string, unknown>>();
  for (const fixture of fixtures) {
    const fixtureId = asString(
      fixture.fixtureId,
      "adapter report: fixture missing id",
    );
    if (fixtureById.has(fixtureId)) fail(`adapter report: duplicate fixture ${fixtureId}`);
    fixtureById.set(fixtureId, fixture);
  }

  return asArray(
    args.adapterReport.accountBundles,
    "adapter report: missing account bundles",
  ).map((entry): FixtureInputContract => {
    const bundle = asRecord(entry, "adapter report: invalid account bundle");
    const fixtureId = asString(
      bundle.fixtureId,
      "adapter report: account bundle missing fixture id",
    );
    const fixture = fixtureById.get(fixtureId);
    if (fixture == null) fail(`adapter report: fixture metadata missing ${fixtureId}`);
    const floors = args.sourceFloors.get(fixtureId);
    if (floors == null) fail(`manipulation report: floors missing ${fixtureId}`);
    const seenRoles = new Set<string>();
    const requests = asArray(
      bundle.records,
      `adapter report: missing records ${fixtureId}`,
    ).map((recordEntry): AccountRequestContract => {
      const record = asRecord(
        recordEntry,
        `adapter report: invalid record ${fixtureId}`,
      );
      const role = assertAsciiRole(
        record.role,
        `adapter report: invalid role ${fixtureId}`,
      );
      if (seenRoles.has(role)) fail(`adapter report: duplicate role ${fixtureId}/${role}`);
      seenRoles.add(role);
      return {
        role,
        expectedOwnerProgramIdHex: assertHex64(
          record.ownerProgramId,
          `adapter report: invalid owner ${fixtureId}/${role}`,
        ),
        minDataLength: assertPositiveDataLength(
          record.dataLength,
          `adapter report: invalid data length ${fixtureId}/${role}`,
        ),
        allowExecutable: false,
        liveAccountPlaceholder: `<${fixtureId}:${role}:base58-public-key>`,
      };
    });
    const accountCount = asInteger(
      bundle.accountCount,
      `adapter report: invalid account count ${fixtureId}`,
    );
    if (accountCount !== requests.length) {
      fail(`adapter report: account count mismatch ${fixtureId}`);
    }
    const productionPriorityEligible = asBool(
      fixture.productionPriorityEligible,
      `adapter report: invalid production priority flag ${fixtureId}`,
    );
    return {
      fixtureId,
      adapterName: asString(
        fixture.adapterName,
        `adapter report: invalid adapter name ${fixtureId}`,
      ),
      adapterType: asInteger(
        fixture.adapterType,
        `adapter report: invalid adapter type ${fixtureId}`,
      ),
      sourceLayout: asString(
        fixture.sourceLayout,
        `adapter report: invalid source layout ${fixtureId}`,
      ),
      executableOnchainAdapter: asBool(
        fixture.executableOnchainAdapter,
        `adapter report: invalid executable flag ${fixtureId}`,
      ),
      productionPriorityEligible,
      productionPriorityBlockingReasons: asArray(
        fixture.productionPriorityBlockingReasons,
        `adapter report: invalid production priority blockers ${fixtureId}`,
      ).map((reason, reasonIndex) =>
        asString(
          reason,
          `adapter report: invalid production priority blocker ${fixtureId}/${reasonIndex}`,
        ),
      ),
      liveAccounts: {
        accountCount,
        requests,
      },
      calibration: {
        minLiquidityAgeSlotsFloor: MIN_LIQUIDITY_AGE_SLOTS.toString(),
        capitalRequiredFloor: floors.capitalRequiredFloor,
        economicLossFloor: floors.economicLossFloor,
        observationCountMinimum: 1,
        observationWindowSlotsMinimum: "1",
        sourceRequirement: productionPriorityEligible
          ? "ASCII production observation label, 1..128 bytes, from retained live market observations"
          : "support-only retained observations; production priority requires separate non-dust executed-turnover, live-flow, and depth calibration",
      },
    };
  });
}

function buildLiveAccountsJsonTemplate(
  contracts: readonly FixtureInputContract[],
): Record<string, unknown> {
  return {
    cluster: "mainnet-beta",
    fixtures: contracts.map((fixture) => ({
      fixtureId: fixture.fixtureId,
      accounts: Object.fromEntries(
        fixture.liveAccounts.requests.map((request) => [
          request.role,
          request.liveAccountPlaceholder,
        ]),
      ),
    })),
  };
}

function buildCalibrationJsonTemplate(
  contracts: readonly FixtureInputContract[],
): Record<string, unknown> {
  return {
    fixtures: contracts.map((fixture) => ({
      fixtureId: fixture.fixtureId,
      minLiquidityAgeSlots: fixture.calibration.minLiquidityAgeSlotsFloor,
      capitalRequiredFloor: fixture.calibration.capitalRequiredFloor,
      economicLossFloor: fixture.calibration.economicLossFloor,
      observationCount: "<positive-integer>",
      observationWindowSlots: "<positive-decimal-slots>",
      source: "<production-observation-source>",
    })),
  };
}

function liveAccountCount(contracts: readonly FixtureInputContract[]): number {
  return contracts.reduce(
    (sum, fixture) => sum + fixture.liveAccounts.accountCount,
    0,
  );
}

async function main(): Promise<void> {
  const [adapterReport, manipulationReport] = await Promise.all([
    loadJson(ADAPTER_FIXTURES_REPORT),
    loadJson(MANIPULATION_COST_VECTOR_REPORT),
  ]);
  if (
    adapterReport.json.schema !==
    "mimir-routeable-depth-adapter-fixtures-report-v1"
  ) {
    fail("adapter report: invalid schema");
  }
  if (
    manipulationReport.json.schema !==
      "mimir-manipulation-cost-vector-report-v1" ||
    manipulationReport.json.hashDomain !== "MIMIR_MANIPULATION_COST_VECTOR_V1"
  ) {
    fail("manipulation report: invalid schema/domain");
  }
  requireNoMutationSafety(adapterReport.json, "adapter report");
  requireNoMutationSafety(manipulationReport.json, "manipulation report");

  const sourceFloors = sourceFloorsFromManipulationReport(manipulationReport.json);
  const contracts = buildFixtureInputContracts({
    adapterReport: adapterReport.json,
    sourceFloors,
  });
  const productionPriorityContracts = contracts.filter(
    (fixture) => fixture.productionPriorityEligible,
  );
  const supportOnlyContracts = contracts.filter(
    (fixture) => !fixture.productionPriorityEligible,
  );
  const productionPriorityFixtureIds = productionPriorityContracts.map(
    (fixture) => fixture.fixtureId,
  );
  const supportOnlyFixtureIds = supportOnlyContracts.map(
    (fixture) => fixture.fixtureId,
  );
  const missingFloorFixtureIds = contracts
    .filter((contract) => !sourceFloors.has(contract.fixtureId))
    .map((contract) => contract.fixtureId);
  const liveAccountsJsonTemplate = buildLiveAccountsJsonTemplate(contracts);
  const calibrationJsonTemplate = buildCalibrationJsonTemplate(contracts);
  const productionPriorityLiveAccountsJsonTemplate =
    buildLiveAccountsJsonTemplate(productionPriorityContracts);
  const supportOnlyLiveAccountsJsonTemplate =
    buildLiveAccountsJsonTemplate(supportOnlyContracts);
  const productionPriorityCalibrationJsonTemplate =
    buildCalibrationJsonTemplate(productionPriorityContracts);
  const supportOnlyCalibrationJsonTemplate =
    buildCalibrationJsonTemplate(supportOnlyContracts);
  const requiredLiveAccountCount = liveAccountCount(contracts);
  const requiredProductionPriorityLiveAccountCount = liveAccountCount(
    productionPriorityContracts,
  );
  const requiredSupportOnlyLiveAccountCount = liveAccountCount(supportOnlyContracts);
  const payload = {
    inputs: {
      adapterFixturesReportPath: adapterReport.path,
      adapterFixturesReportSha256: adapterReport.sha256,
      fixtureSetHash: assertHex64(
        adapterReport.json.fixtureSetHash,
        "adapter report: invalid fixture set hash",
      ),
      traversalSetHash: assertHex64(
        adapterReport.json.traversalSetHash,
        "adapter report: invalid traversal set hash",
      ),
      accountBundleSetHash: assertHex64(
        adapterReport.json.accountBundleSetHash,
        "adapter report: invalid account bundle set hash",
      ),
      manipulationCostVectorReportPath: manipulationReport.path,
      manipulationCostVectorReportSha256: manipulationReport.sha256,
      manipulationCostVectorHash: assertHex64(
        manipulationReport.json.vectorHash,
        "manipulation report: invalid vector hash",
      ),
    },
    environment: {
      liveAccountsJsonEnv: "MIMIR_ROUTEABLE_DEPTH_LIVE_ACCOUNTS_JSON",
      liveRpcUrlEnv: "MIMIR_ROUTEABLE_DEPTH_LIVE_RPC_URL",
      calibrationJsonEnv: "MIMIR_ROUTEABLE_DEPTH_CALIBRATION_JSON",
      liveAcquisitionCommand:
        "NO_DNA=1 MIMIR_ROUTEABLE_DEPTH_LIVE_ACCOUNTS_JSON=<path> MIMIR_ROUTEABLE_DEPTH_LIVE_RPC_URL=<read-only-rpc> npm run evidence:routeable-depth-live-acquisition",
      calibrationCommand:
        "NO_DNA=1 MIMIR_ROUTEABLE_DEPTH_CALIBRATION_JSON=<path> npm run evidence:routeable-depth-production-calibration",
    },
    sourcePriorityPolicy: {
      productionPriorityFixtureIds,
      supportOnlyFixtureIds,
      productionPriorityAdmissionRequiresSupportOnlyFixtures: false,
      openBookSupportOnly: supportOnlyFixtureIds.includes("openbook-l2-book-v1"),
      supportOnlyPromotionRequirement:
        "OpenBook cannot become production-priority until retained non-dust executed-turnover, live trade-flow, two-sided-depth, liquidity-age, and manipulation-cost calibration evidence is bound.",
    },
    fixtureInputContracts: contracts,
    liveAccountsJsonTemplate,
    productionPriorityLiveAccountsJsonTemplate,
    supportOnlyLiveAccountsJsonTemplate,
    calibrationJsonTemplate,
    productionPriorityCalibrationJsonTemplate,
    supportOnlyCalibrationJsonTemplate,
    summary: {
      productionInputTemplateComplete: true,
      productionPriorityInputTemplateComplete: true,
      supportOnlyInputTemplatePresent: true,
      liveAccountsJsonTemplateComplete: true,
      productionPriorityLiveAccountsJsonTemplateComplete: true,
      supportOnlyLiveAccountsJsonTemplatePresent: true,
      calibrationJsonTemplateComplete: true,
      productionPriorityCalibrationJsonTemplateComplete: true,
      supportOnlyCalibrationJsonTemplatePresent: true,
      requiredFixtureCount: contracts.length,
      requiredProductionPriorityFixtureCount: productionPriorityContracts.length,
      requiredSupportOnlyFixtureCount: supportOnlyContracts.length,
      requiredLiveAccountCount,
      requiredProductionPriorityLiveAccountCount,
      requiredSupportOnlyLiveAccountCount,
      requiredCalibrationFixtureCount: contracts.length,
      requiredProductionPriorityCalibrationFixtureCount:
        productionPriorityContracts.length,
      requiredSupportOnlyCalibrationFixtureCount: supportOnlyContracts.length,
      minLiquidityAgeSlotsFloor: MIN_LIQUIDITY_AGE_SLOTS.toString(),
      missingFloorFixtureIds,
      openBookSupportOnly: supportOnlyFixtureIds.includes("openbook-l2-book-v1"),
      productionPriorityAdmissionRequiresSupportOnlyFixtures: false,
      onchainExternalOracleDependency: false,
      onchainProviderParserRequired: false,
      defaultReportFetchesRpc: false,
    },
    remainingGates: [
      "replace every production-priority live account placeholder with a production account public key",
      "run read-only live account acquisition against the selected cluster RPC for production-priority fixtures",
      "replace production-priority calibration placeholders with retained production observation counts and windows",
      "run production calibration after production-priority live account acquisition is complete",
    ],
  };
  const report = {
    schema: "mimir-routeable-depth-production-inputs-template-v1",
    mode: "offline-production-routeable-depth-input-contract",
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      extendsProgramData: false,
      deploysProgram: false,
      onchainExternalOracleDependency: false,
      onchainPythSwitchboardLazerDependency: false,
      note:
        "Derives an off-chain JSON input contract for live routeable-depth account acquisition and production calibration. It does not fetch accounts, load keypairs, sign, send, extend ProgramData, deploy, perform CPI, parse provider accounts on-chain, or add Pyth/Switchboard/Lazer dependencies.",
    },
    hashDomain: HASH_DOMAIN,
    inputTemplateHash: domainSeparatedHash(HASH_DOMAIN, payload),
    payload,
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, stringifyRouteableDepthRangeEvidenceReport(report));
  console.log(`routeable depth production inputs template: ${REPORT_PATH}`);
  console.log(`input template hash: ${report.inputTemplateHash}`);
  console.log("production input template complete: true");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
