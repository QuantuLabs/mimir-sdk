import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Connection, PublicKey } from "@solana/web3.js";
import {
  computeRouteableDepthAccountBundleSetHash,
  fetchRouteableDepthAccountBundle,
  stringifyRouteableDepthRangeEvidenceReport,
  type RouteableDepthAccountBundle,
  type RouteableDepthAccountRequest,
} from "../src/index.js";
import {
  assertMainnetConnection,
  redactRpcUrl,
} from "./mainnet-rpc-guard.js";

const REPORT_PATH =
  process.env.MIMIR_ROUTEABLE_DEPTH_LIVE_ACQUISITION_REPORT ??
  path.join("reports", "routeable-depth-live-acquisition-latest.json");
const ADAPTER_FIXTURES_REPORT =
  process.env.MIMIR_ROUTEABLE_DEPTH_ADAPTER_FIXTURES_REPORT ??
  path.join("reports", "routeable-depth-adapter-fixtures-latest.json");
const PRODUCTION_INPUTS_TEMPLATE_REPORT =
  process.env.MIMIR_ROUTEABLE_DEPTH_PRODUCTION_INPUTS_TEMPLATE_REPORT ??
  path.join("reports", "routeable-depth-production-inputs-template-latest.json");
const LIVE_ACCOUNTS_JSON =
  process.env.MIMIR_ROUTEABLE_DEPTH_LIVE_ACCOUNTS_JSON ?? null;
const LIVE_RPC_URL = process.env.MIMIR_ROUTEABLE_DEPTH_LIVE_RPC_URL ?? null;
const COMMITMENT = "confirmed" as const;
const HASH_DOMAIN = "MIMIR_ROUTEABLE_DEPTH_LIVE_ACQUISITION_V1";
const PRODUCTION_PRIORITY_REQUEST_HASH_DOMAIN =
  "MIMIR_ROUTEABLE_DEPTH_PRODUCTION_PRIORITY_LIVE_ACQUISITION_REQUEST_V1";
const PRODUCTION_PRIORITY_LIVE_ACCOUNTS_CONFIG_TEMPLATE_HASH_DOMAIN =
  "MIMIR_ROUTEABLE_DEPTH_PRODUCTION_PRIORITY_LIVE_ACCOUNTS_CONFIG_TEMPLATE_V1";

interface LoadedJson {
  path: string;
  text: string;
  sha256: string;
  json: Record<string, unknown>;
}

interface RequestBlueprint {
  role: string;
  expectedOwnerProgramIdHex: string;
  minDataLength: number;
  allowExecutable: false;
}

interface FixtureBlueprint {
  fixtureId: string;
  adapterName: string;
  adapterType: number;
  sourceLayout: string;
  executableOnchainAdapter: boolean;
  productionPriorityEligible: boolean;
  productionPriorityBlockingReasons: string[];
  accountCount: number;
  requests: RequestBlueprint[];
}

interface OwnerProgramStatus {
  programId: string;
  expectedBy: { fixtureId: string; role: string }[];
  exists: boolean;
  executable: boolean | null;
  ownerProgramId: string | null;
  dataLength: number | null;
}

interface LiveAccountsFixtureConfig {
  fixtureId: string;
  accounts: Record<string, string>;
}

interface LiveAccountsConfig {
  cluster: "mainnet-beta";
  fixtures: LiveAccountsFixtureConfig[];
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

function assertHex64(value: unknown, label: string): string {
  const text = asString(value, label);
  if (!/^[0-9a-f]{64}$/.test(text)) fail(label);
  return text;
}

function assertHexPublicKey(value: string, label: string): Buffer {
  if (!/^[0-9a-f]{64}$/.test(value)) fail(label);
  return Buffer.from(value, "hex");
}

function assertDataLength(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value <= 0 || value > 10_000_000) {
    fail(label);
  }
  return value;
}

function publicKeyString(value: unknown, label: string): string {
  const text = asString(value, label);
  try {
    return new PublicKey(text).toBase58();
  } catch {
    fail(label);
  }
}

function parseCluster(value: unknown, label: string): "mainnet-beta" {
  const text = asString(value, label);
  if (text !== "mainnet-beta") fail(label);
  return text;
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

function loadProductionInputContracts(
  templateReport: Record<string, unknown>,
): Record<string, Record<string, unknown>> {
  if (
    templateReport.schema !==
      "mimir-routeable-depth-production-inputs-template-v1" ||
    templateReport.hashDomain !==
      "MIMIR_ROUTEABLE_DEPTH_PRODUCTION_INPUTS_TEMPLATE_V1"
  ) {
    fail("production input template: invalid schema/domain");
  }
  requireNoMutationSafety(templateReport, "production input template");
  const payload = asRecord(
    templateReport.payload,
    "production input template: missing payload",
  );
  const inputTemplateHash = assertHex64(
    templateReport.inputTemplateHash,
    "production input template: invalid template hash",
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
  const contracts = asArray(
    payload.fixtureInputContracts,
    "production input template: missing fixture contracts",
  );
  const out: Record<string, Record<string, unknown>> = {};
  for (const [index, entry] of contracts.entries()) {
    const contract = asRecord(
      entry,
      `production input template: invalid contract ${index}`,
    );
    const fixtureId = asString(
      contract.fixtureId,
      `production input template: invalid fixture id ${index}`,
    );
    if (out[fixtureId] != null) {
      fail(`production input template: duplicate fixture ${fixtureId}`);
    }
    out[fixtureId] = contract;
  }
  return out;
}

function validateBlueprintsAgainstProductionTemplate(args: {
  adapterReport: LoadedJson;
  productionTemplate: LoadedJson;
  blueprints: readonly FixtureBlueprint[];
}): string {
  const payload = asRecord(
    args.productionTemplate.json.payload,
    "production input template: missing payload",
  );
  const inputs = asRecord(payload.inputs, "production input template: missing inputs");
  const summary = asRecord(
    payload.summary,
    "production input template: missing summary",
  );
  const sourcePriorityPolicy = asRecord(
    payload.sourcePriorityPolicy,
    "production input template: missing source priority policy",
  );
  const productionPriorityBlueprints = args.blueprints.filter(
    (blueprint) => blueprint.productionPriorityEligible,
  );
  const supportOnlyBlueprints = args.blueprints.filter(
    (blueprint) => !blueprint.productionPriorityEligible,
  );
  const productionPriorityFixtureIds = productionPriorityBlueprints.map(
    (blueprint) => blueprint.fixtureId,
  );
  const supportOnlyFixtureIds = supportOnlyBlueprints.map(
    (blueprint) => blueprint.fixtureId,
  );
  const requiredLiveAccountCount = args.blueprints.reduce(
    (sum, blueprint) => sum + blueprint.accountCount,
    0,
  );
  const requiredProductionPriorityLiveAccountCount =
    productionPriorityBlueprints.reduce(
      (sum, blueprint) => sum + blueprint.accountCount,
      0,
    );
  const requiredSupportOnlyLiveAccountCount = supportOnlyBlueprints.reduce(
    (sum, blueprint) => sum + blueprint.accountCount,
    0,
  );
  if (
    inputs.adapterFixturesReportSha256 !== args.adapterReport.sha256 ||
    inputs.fixtureSetHash !== args.adapterReport.json.fixtureSetHash ||
    inputs.accountBundleSetHash !== args.adapterReport.json.accountBundleSetHash ||
    asBool(
      summary.productionPriorityInputTemplateComplete,
      "production input template: invalid priority template flag",
    ) !== true ||
    asBool(
      summary.supportOnlyInputTemplatePresent,
      "production input template: invalid support-only template flag",
    ) !== true ||
    asInteger(
      summary.requiredProductionPriorityLiveAccountCount,
      "production input template: invalid priority live account count",
    ) !== requiredProductionPriorityLiveAccountCount ||
    asInteger(
      summary.requiredSupportOnlyLiveAccountCount,
      "production input template: invalid support-only live account count",
    ) !== requiredSupportOnlyLiveAccountCount ||
    asInteger(
      summary.requiredLiveAccountCount,
      "production input template: invalid live account count",
    ) !== requiredLiveAccountCount ||
    asBool(
      summary.productionPriorityAdmissionRequiresSupportOnlyFixtures,
      "production input template: invalid support-only admission flag",
    ) !== false ||
    asBool(
      summary.openBookSupportOnly,
      "production input template: invalid OpenBook support-only flag",
    ) !== supportOnlyFixtureIds.includes("openbook-l2-book-v1") ||
    stableStringify(
      asArray(
        sourcePriorityPolicy.productionPriorityFixtureIds,
        "production input template: invalid priority fixture ids",
      ),
    ) !== stableStringify(productionPriorityFixtureIds) ||
    stableStringify(
      asArray(
        sourcePriorityPolicy.supportOnlyFixtureIds,
        "production input template: invalid support-only fixture ids",
      ),
    ) !== stableStringify(supportOnlyFixtureIds) ||
    asBool(
      sourcePriorityPolicy.productionPriorityAdmissionRequiresSupportOnlyFixtures,
      "production input template: invalid source priority policy",
    ) !== false ||
    asBool(
      sourcePriorityPolicy.openBookSupportOnly,
      "production input template: invalid policy OpenBook flag",
    ) !== supportOnlyFixtureIds.includes("openbook-l2-book-v1")
  ) {
    fail("production input template: adapter binding mismatch");
  }
  const contractsById = loadProductionInputContracts(args.productionTemplate.json);
  for (const blueprint of args.blueprints) {
    const contract = contractsById[blueprint.fixtureId];
    if (contract == null) {
      fail(`production input template: missing contract ${blueprint.fixtureId}`);
    }
    const liveAccounts = asRecord(
      contract.liveAccounts,
      `production input template: missing live accounts ${blueprint.fixtureId}`,
    );
    const requests = asArray(
      liveAccounts.requests,
      `production input template: missing requests ${blueprint.fixtureId}`,
    );
    if (
      contract.adapterType !== blueprint.adapterType ||
      contract.sourceLayout !== blueprint.sourceLayout ||
      contract.executableOnchainAdapter !== blueprint.executableOnchainAdapter ||
      contract.productionPriorityEligible !==
        blueprint.productionPriorityEligible ||
      stableStringify(contract.productionPriorityBlockingReasons) !==
        stableStringify(blueprint.productionPriorityBlockingReasons) ||
      liveAccounts.accountCount !== blueprint.accountCount ||
      requests.length !== blueprint.requests.length
    ) {
      fail(`production input template: contract mismatch ${blueprint.fixtureId}`);
    }
    for (const [index, requestEntry] of requests.entries()) {
      const request = asRecord(
        requestEntry,
        `production input template: invalid request ${blueprint.fixtureId}/${index}`,
      );
      const expected = blueprint.requests[index];
      if (
        request.role !== expected.role ||
        request.expectedOwnerProgramIdHex !== expected.expectedOwnerProgramIdHex ||
        request.minDataLength !== expected.minDataLength ||
        request.allowExecutable !== false
      ) {
        fail(
          `production input template: request mismatch ${blueprint.fixtureId}/${expected.role}`,
        );
      }
    }
  }
  return assertHex64(
    args.productionTemplate.json.inputTemplateHash,
    "production input template: invalid hash",
  );
}

async function loadLiveAccountsConfig(
  pathname: string | null,
): Promise<{ config: LiveAccountsConfig | null; sha256: string | null }> {
  if (pathname == null) return { config: null, sha256: null };
  const loaded = await loadJson(pathname);
  const cluster = parseCluster(
    loaded.json.cluster,
    "live accounts: invalid cluster",
  );
  const fixtures = asArray(
    loaded.json.fixtures,
    "live accounts: invalid fixtures",
  ).map((entry, fixtureIndex): LiveAccountsFixtureConfig => {
    const fixture = asRecord(entry, `live accounts: invalid fixture ${fixtureIndex}`);
    const accountsRecord = asRecord(
      fixture.accounts,
      `live accounts: invalid fixture accounts ${fixtureIndex}`,
    );
    const accounts: Record<string, string> = {};
    for (const [role, value] of Object.entries(accountsRecord)) {
      if (!/^[\x20-\x7e]{1,128}$/.test(role)) {
        fail(`live accounts: invalid role ${fixtureIndex}`);
      }
      accounts[role] = publicKeyString(
        value,
        `live accounts: invalid account ${fixtureIndex}/${role}`,
      );
    }
    return {
      fixtureId: asString(
        fixture.fixtureId,
        `live accounts: invalid fixture id ${fixtureIndex}`,
      ),
      accounts,
    };
  });
  return { config: { cluster, fixtures }, sha256: loaded.sha256 };
}

async function resolveLiveRpcCluster(args: {
  rpcUrl: string;
  expectedCluster: "mainnet-beta";
}): Promise<{ genesisHash: string; resolvedCluster: "mainnet-beta" }> {
  const connection = new Connection(args.rpcUrl, COMMITMENT);
  return await assertMainnetConnection(connection);
}

function buildFixtureBlueprints(
  adapterReport: Record<string, unknown>,
): FixtureBlueprint[] {
  const fixtures = asArray(
    adapterReport.fixtures,
    "adapter report: invalid fixtures",
  ).map((entry) => asRecord(entry, "adapter report: invalid fixture"));
  const fixtureById = new Map<string, Record<string, unknown>>();
  for (const fixture of fixtures) {
    fixtureById.set(asString(fixture.fixtureId, "adapter fixture missing id"), fixture);
  }
  return asArray(
    adapterReport.accountBundles,
    "adapter report: invalid account bundles",
  ).map((entry): FixtureBlueprint => {
    const bundle = asRecord(entry, "adapter report: invalid account bundle");
    const fixtureId = asString(bundle.fixtureId, "adapter bundle missing fixture id");
    const fixture = fixtureById.get(fixtureId);
    if (fixture == null) fail(`adapter report: fixture metadata missing ${fixtureId}`);
    const records = asArray(
      bundle.records,
      `adapter report: invalid records ${fixtureId}`,
    ).map((recordEntry): RequestBlueprint => {
      const record = asRecord(
        recordEntry,
        `adapter report: invalid record ${fixtureId}`,
      );
      return {
        role: asString(record.role, `adapter report: invalid role ${fixtureId}`),
        expectedOwnerProgramIdHex: assertHexPublicKey(
          asString(
            record.ownerProgramId,
            `adapter report: invalid owner ${fixtureId}`,
          ),
          `adapter report: invalid owner ${fixtureId}`,
        ).toString("hex"),
        minDataLength: assertDataLength(
          asNumber(
            record.dataLength,
            `adapter report: invalid data length ${fixtureId}`,
          ),
          `adapter report: invalid data length ${fixtureId}`,
        ),
        allowExecutable: false,
      };
    });
    return {
      fixtureId,
      adapterName: asString(
        fixture.adapterName,
        `adapter report: invalid adapter name ${fixtureId}`,
      ),
      adapterType: asNumber(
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
      productionPriorityEligible: asBool(
        fixture.productionPriorityEligible,
        `adapter report: invalid production priority flag ${fixtureId}`,
      ),
      productionPriorityBlockingReasons: asArray(
        fixture.productionPriorityBlockingReasons,
        `adapter report: invalid production priority blockers ${fixtureId}`,
      ).map((reason, reasonIndex) =>
        asString(
          reason,
          `adapter report: invalid production priority blocker ${fixtureId}/${reasonIndex}`,
        ),
      ),
      accountCount: records.length,
      requests: records,
    };
  });
}

function liveFixtureConfigById(
  config: LiveAccountsConfig | null,
): Map<string, LiveAccountsFixtureConfig> {
  const out = new Map<string, LiveAccountsFixtureConfig>();
  if (config == null) return out;
  for (const fixture of config.fixtures) {
    if (out.has(fixture.fixtureId)) fail("live accounts: duplicate fixture id");
    out.set(fixture.fixtureId, fixture);
  }
  return out;
}

function missingFixtureIds(
  blueprints: readonly FixtureBlueprint[],
  configById: Map<string, LiveAccountsFixtureConfig>,
): string[] {
  return blueprints
    .filter((blueprint) => !configById.has(blueprint.fixtureId))
    .map((blueprint) => blueprint.fixtureId);
}

function missingRoleBindings(
  blueprints: readonly FixtureBlueprint[],
  configById: Map<string, LiveAccountsFixtureConfig>,
): { fixtureId: string; role: string }[] {
  const missing: { fixtureId: string; role: string }[] = [];
  for (const blueprint of blueprints) {
    const config = configById.get(blueprint.fixtureId);
    if (config == null) continue;
    for (const request of blueprint.requests) {
      if (config.accounts[request.role] == null) {
        missing.push({ fixtureId: blueprint.fixtureId, role: request.role });
      }
    }
  }
  return missing;
}

function isBlueprintFullyConfigured(
  blueprint: FixtureBlueprint,
  configById: Map<string, LiveAccountsFixtureConfig>,
): boolean {
  const config = configById.get(blueprint.fixtureId);
  if (config == null) return false;
  return blueprint.requests.every((request) => config.accounts[request.role] != null);
}

async function fetchLiveBundles(args: {
  blueprints: readonly FixtureBlueprint[];
  configById: Map<string, LiveAccountsFixtureConfig>;
  rpcUrl: string;
}): Promise<RouteableDepthAccountBundle[]> {
  const connection = new Connection(args.rpcUrl, COMMITMENT);
  const bundles: RouteableDepthAccountBundle[] = [];
  for (const blueprint of args.blueprints) {
    const config = args.configById.get(blueprint.fixtureId);
    if (config == null) fail(`live accounts: missing fixture ${blueprint.fixtureId}`);
    const requests: RouteableDepthAccountRequest[] = blueprint.requests.map(
      (request) => ({
        role: request.role,
        publicKey: new PublicKey(config.accounts[request.role]),
        expectedOwnerProgramId: new PublicKey(
          assertHexPublicKey(
            request.expectedOwnerProgramIdHex,
            `live accounts: invalid owner ${blueprint.fixtureId}/${request.role}`,
          ),
        ),
        minDataLength: request.minDataLength,
        allowExecutable: request.allowExecutable,
      }),
    );
    bundles.push(
      await fetchRouteableDepthAccountBundle({
        connection,
        fixtureId: blueprint.fixtureId,
        requests,
        commitment: COMMITMENT,
      }),
    );
  }
  return bundles;
}

async function fetchExpectedOwnerProgramStatuses(args: {
  blueprints: readonly FixtureBlueprint[];
  rpcUrl: string | null;
}): Promise<OwnerProgramStatus[]> {
  if (args.rpcUrl == null) return [];
  const connection = new Connection(args.rpcUrl, COMMITMENT);
  const expectedByProgram = new Map<string, { fixtureId: string; role: string }[]>();
  for (const blueprint of args.blueprints) {
    for (const request of blueprint.requests) {
      const programId = new PublicKey(
        assertHexPublicKey(
          request.expectedOwnerProgramIdHex,
          `live accounts: invalid owner ${blueprint.fixtureId}/${request.role}`,
        ),
      ).toBase58();
      const expectedBy = expectedByProgram.get(programId) ?? [];
      expectedBy.push({ fixtureId: blueprint.fixtureId, role: request.role });
      expectedByProgram.set(programId, expectedBy);
    }
  }
  const programIds = Array.from(expectedByProgram.keys()).sort();
  const infos = await connection.getMultipleAccountsInfo(
    programIds.map((programId) => new PublicKey(programId)),
    COMMITMENT,
  );
  return programIds.map((programId, index) => ({
    programId,
    expectedBy: expectedByProgram.get(programId) ?? [],
    exists: infos[index] != null,
    executable: infos[index]?.executable ?? null,
    ownerProgramId: infos[index]?.owner?.toBase58() ?? null,
    dataLength: infos[index]?.data?.length ?? null,
  }));
}

function bundleSetHashForFixtures(
  fetchedBundleHashes: readonly {
    fixtureId: string;
    accountCount: number;
    bundleHash: string;
  }[],
  fixtureIds: readonly string[],
): string | null {
  if (fixtureIds.length === 0) return null;
  const byId = new Map(
    fetchedBundleHashes.map((entry) => [entry.fixtureId, entry]),
  );
  const entries = fixtureIds.map((fixtureId) => byId.get(fixtureId));
  if (entries.some((entry) => entry == null)) return null;
  return computeRouteableDepthAccountBundleSetHash(
    entries.map((entry) => ({
      fixtureId: entry!.fixtureId,
      bundleHash: entry!.bundleHash,
    })),
  );
}

function buildProductionPriorityLiveAccountsConfigTemplate(args: {
  productionPriorityBlueprints: readonly FixtureBlueprint[];
  supportOnlyFixtureIds: readonly string[];
  productionInputTemplateHash: string;
  adapterFixturesReportSha256: string;
  fixtureSetHash: string;
  accountBundleSetHash: string;
}): Record<string, unknown> {
  return {
    schema: "mimir-routeable-depth-production-priority-live-accounts-config-template-v1",
    cluster: "<mainnet-beta>",
    fixtures: args.productionPriorityBlueprints.map((blueprint) => ({
      fixtureId: blueprint.fixtureId,
      adapterName: blueprint.adapterName,
      adapterType: blueprint.adapterType,
      sourceLayout: blueprint.sourceLayout,
      productionPriorityEligible: true,
      accounts: Object.fromEntries(
        blueprint.requests.map((request) => [request.role, "<base58-pubkey>"]),
      ),
      accountGuards: blueprint.requests.map((request) => ({
        role: request.role,
        expectedOwnerProgramIdHex: request.expectedOwnerProgramIdHex,
        minDataLength: request.minDataLength,
        allowExecutable: request.allowExecutable,
      })),
    })),
    supportOnlyFixtureIds: args.supportOnlyFixtureIds,
    openBookSupportOnly: args.supportOnlyFixtureIds.includes(
      "openbook-l2-book-v1",
    ),
    productionPriorityAdmissionRequiresSupportOnlyFixtures: false,
    inputs: {
      adapterFixturesReportSha256: args.adapterFixturesReportSha256,
      fixtureSetHash: args.fixtureSetHash,
      accountBundleSetHash: args.accountBundleSetHash,
      productionInputTemplateHash: args.productionInputTemplateHash,
    },
    safety: {
      readOnlyRpcOnly: true,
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
  const [adapterReport, productionTemplateReport, liveAccounts] = await Promise.all([
    loadJson(ADAPTER_FIXTURES_REPORT),
    loadJson(PRODUCTION_INPUTS_TEMPLATE_REPORT),
    loadLiveAccountsConfig(LIVE_ACCOUNTS_JSON),
  ]);
  if (
    adapterReport.json.schema !==
    "mimir-routeable-depth-adapter-fixtures-report-v1"
  ) {
    fail("adapter report: invalid schema");
  }
  const blueprints = buildFixtureBlueprints(adapterReport.json);
  const productionInputTemplateHash = validateBlueprintsAgainstProductionTemplate({
    adapterReport,
    productionTemplate: productionTemplateReport,
    blueprints,
  });
  const productionPriorityBlueprints = blueprints.filter(
    (blueprint) => blueprint.productionPriorityEligible,
  );
  const supportOnlyBlueprints = blueprints.filter(
    (blueprint) => !blueprint.productionPriorityEligible,
  );
  const productionPriorityFixtureIds = productionPriorityBlueprints.map(
    (blueprint) => blueprint.fixtureId,
  );
  const supportOnlyFixtureIds = supportOnlyBlueprints.map(
    (blueprint) => blueprint.fixtureId,
  );
  const requiredProductionPriorityLiveAccountCount =
    productionPriorityBlueprints.reduce(
      (sum, blueprint) => sum + blueprint.accountCount,
      0,
    );
  const requiredSupportOnlyLiveAccountCount = supportOnlyBlueprints.reduce(
    (sum, blueprint) => sum + blueprint.accountCount,
    0,
  );
  const fixtureSetHash = assertHex64(
    adapterReport.json.fixtureSetHash,
    "adapter report: invalid fixture set hash",
  );
  const accountBundleSetHash = assertHex64(
    adapterReport.json.accountBundleSetHash,
    "adapter report: invalid account bundle set hash",
  );
  const productionPriorityLiveAccountsConfigTemplate =
    buildProductionPriorityLiveAccountsConfigTemplate({
      productionPriorityBlueprints,
      supportOnlyFixtureIds,
      productionInputTemplateHash,
      adapterFixturesReportSha256: adapterReport.sha256,
      fixtureSetHash,
      accountBundleSetHash,
    });
  const productionPriorityLiveAccountsConfigTemplateHash =
    domainSeparatedHash(
      PRODUCTION_PRIORITY_LIVE_ACCOUNTS_CONFIG_TEMPLATE_HASH_DOMAIN,
      productionPriorityLiveAccountsConfigTemplate,
    );
  const configById = liveFixtureConfigById(liveAccounts.config);
  const resolvedLiveRpc =
    LIVE_RPC_URL != null && liveAccounts.config != null
      ? await resolveLiveRpcCluster({
          rpcUrl: LIVE_RPC_URL,
          expectedCluster: liveAccounts.config.cluster,
        })
      : null;
  const expectedOwnerProgramStatuses = await fetchExpectedOwnerProgramStatuses({
    blueprints,
    rpcUrl: resolvedLiveRpc == null ? null : LIVE_RPC_URL,
  });
  const missingExpectedOwnerPrograms = expectedOwnerProgramStatuses.filter(
    (status) => !status.exists || status.executable !== true,
  );
  const missingProductionPriorityOwnerPrograms = missingExpectedOwnerPrograms.filter(
    (status) =>
      status.expectedBy.some((binding) =>
        productionPriorityBlueprints.some(
          (blueprint) => blueprint.fixtureId === binding.fixtureId,
        ),
      ),
  );
  const missingFixtures = missingFixtureIds(blueprints, configById);
  const missingProductionPriorityFixtures = missingFixtureIds(
    productionPriorityBlueprints,
    configById,
  );
  const missingSupportOnlyFixtures = missingFixtureIds(
    supportOnlyBlueprints,
    configById,
  );
  const missingRoles = missingRoleBindings(blueprints, configById);
  const priorityFixtureSet = new Set(productionPriorityFixtureIds);
  const missingProductionPriorityRoles = missingRoles.filter((binding) =>
    priorityFixtureSet.has(binding.fixtureId),
  );
  const missingSupportOnlyRoles = missingRoles.filter(
    (binding) => !priorityFixtureSet.has(binding.fixtureId),
  );
  const liveAccountsConfigured =
    liveAccounts.config != null &&
    missingFixtures.length === 0 &&
    missingRoles.length === 0;
  const productionPriorityLiveAccountsConfigured =
    liveAccounts.config != null &&
    missingProductionPriorityFixtures.length === 0 &&
    missingProductionPriorityRoles.length === 0;
  const supportOnlyLiveAccountsConfigured =
    supportOnlyBlueprints.length === 0 ||
    (liveAccounts.config != null &&
      missingSupportOnlyFixtures.length === 0 &&
      missingSupportOnlyRoles.length === 0);
  const fetchableBlueprints =
    LIVE_RPC_URL == null || liveAccounts.config == null
      ? []
      : blueprints.filter((blueprint) =>
          isBlueprintFullyConfigured(blueprint, configById),
        );
  const canFetchLiveBundles = fetchableBlueprints.length > 0 && LIVE_RPC_URL != null;
  const fetchedBundles = canFetchLiveBundles
    ? await fetchLiveBundles({
        blueprints: fetchableBlueprints,
        configById,
        rpcUrl: LIVE_RPC_URL,
      })
    : [];
  const fetchedBundleHashes = fetchedBundles.map((bundle) => ({
    fixtureId: bundle.fixtureId,
    accountCount: bundle.accountCount,
    bundleHash: bundle.bundleHash,
  }));
  const fetchedBundleSetHash = bundleSetHashForFixtures(
    fetchedBundleHashes,
    blueprints.map((blueprint) => blueprint.fixtureId),
  );
  const fetchedProductionPriorityBundleSetHash = bundleSetHashForFixtures(
    fetchedBundleHashes,
    productionPriorityFixtureIds,
  );
  const fetchedSupportOnlyBundleSetHash = bundleSetHashForFixtures(
    fetchedBundleHashes,
    supportOnlyFixtureIds,
  );
  const fetchedProductionPriorityBundleHashes = fetchedBundleHashes.filter(
    (entry) => priorityFixtureSet.has(entry.fixtureId),
  );
  const fetchedSupportOnlyBundleHashes = fetchedBundleHashes.filter(
    (entry) => !priorityFixtureSet.has(entry.fixtureId),
  );
  const liveAccountAcquisitionComplete =
    fetchedBundles.length === blueprints.length &&
    fetchedBundleSetHash != null;
  const productionPriorityLiveAccountAcquisitionComplete =
    fetchedProductionPriorityBundleHashes.length ===
      productionPriorityBlueprints.length &&
    fetchedProductionPriorityBundleSetHash != null;
  const supportOnlyLiveAccountAcquisitionComplete =
    supportOnlyBlueprints.length === 0 ||
    (fetchedSupportOnlyBundleHashes.length === supportOnlyBlueprints.length &&
      fetchedSupportOnlyBundleSetHash != null);
  const blockingReasons = [
    ...(missingExpectedOwnerPrograms.length > 0
      ? ["expected-owner-program-missing-on-cluster"]
      : []),
    ...(liveAccounts.config == null ? ["live-account-config-missing"] : []),
    ...(missingFixtures.length > 0 ? ["live-fixture-bindings-missing"] : []),
    ...(missingRoles.length > 0 ? ["live-role-bindings-missing"] : []),
    ...(liveAccounts.config != null && LIVE_RPC_URL == null
      ? ["live-rpc-url-missing"]
      : []),
    ...(liveAccountAcquisitionComplete
      ? []
      : ["read-only-live-account-bundles-not-fetched"]),
  ];
  const productionBlockingReasons = [
    ...(missingProductionPriorityOwnerPrograms.length > 0
      ? ["production-priority-expected-owner-program-missing-on-cluster"]
      : []),
    ...(liveAccounts.config == null ? ["live-account-config-missing"] : []),
    ...(missingProductionPriorityFixtures.length > 0
      ? ["production-priority-live-fixture-bindings-missing"]
      : []),
    ...(missingProductionPriorityRoles.length > 0
      ? ["production-priority-live-role-bindings-missing"]
      : []),
    ...(productionPriorityLiveAccountsConfigured && LIVE_RPC_URL == null
      ? ["live-rpc-url-missing"]
      : []),
    ...(productionPriorityLiveAccountAcquisitionComplete
      ? []
      : ["production-priority-read-only-live-account-bundles-not-fetched"]),
  ];
  const configuredFixtureIds = Array.from(configById.keys()).sort();
  const configuredRoleBindings = blueprints.map((blueprint) => {
    const config = configById.get(blueprint.fixtureId);
    return {
      fixtureId: blueprint.fixtureId,
      roles: blueprint.requests.map((request) => ({
        role: request.role,
        configured: config?.accounts[request.role] != null,
      })),
    };
  });
  const productionPriorityLiveAcquisitionRequest = {
    productionPriorityFixtureIds,
    supportOnlyFixtureIds,
    productionPriorityBlueprints,
    adapterFixturesReportSha256: adapterReport.sha256,
    fixtureSetHash,
    accountBundleSetHash,
    productionInputsTemplateReportSha256: productionTemplateReport.sha256,
    productionInputTemplateHash,
    productionPriorityLiveAccountsConfigTemplateHashDomain:
      PRODUCTION_PRIORITY_LIVE_ACCOUNTS_CONFIG_TEMPLATE_HASH_DOMAIN,
    productionPriorityLiveAccountsConfigTemplateHash,
    liveAccountsConfigPath: LIVE_ACCOUNTS_JSON,
    liveAccountsConfigSha256: liveAccounts.sha256,
    liveRpcConfigured: LIVE_RPC_URL != null,
    requiredOffchainOnly: true,
    openBookSupportOnly: supportOnlyFixtureIds.includes("openbook-l2-book-v1"),
    onchainExternalOracleDependency: false,
    onchainProviderParserRequired: false,
    liveAccountsJsonEnv: "MIMIR_ROUTEABLE_DEPTH_LIVE_ACCOUNTS_JSON",
    liveRpcUrlEnv: "MIMIR_ROUTEABLE_DEPTH_LIVE_RPC_URL",
    command:
      "NO_DNA=1 MIMIR_ROUTEABLE_DEPTH_LIVE_ACCOUNTS_JSON=<path> MIMIR_ROUTEABLE_DEPTH_LIVE_RPC_URL=<read-only-rpc> npm run evidence:routeable-depth-live-acquisition",
  };
  const productionPriorityLiveAcquisitionRequestHash = domainSeparatedHash(
    PRODUCTION_PRIORITY_REQUEST_HASH_DOMAIN,
    productionPriorityLiveAcquisitionRequest,
  );

  const payload = {
    inputs: {
      adapterFixturesReportPath: adapterReport.path,
      adapterFixturesReportSha256: adapterReport.sha256,
      fixtureSetHash,
      accountBundleSetHash,
      productionInputsTemplateReportPath: productionTemplateReport.path,
      productionInputsTemplateReportSha256: productionTemplateReport.sha256,
      productionInputTemplateHash,
      liveAccountsConfigPath: LIVE_ACCOUNTS_JSON,
      liveAccountsConfigSha256: liveAccounts.sha256,
    },
    config: {
      cluster: liveAccounts.config?.cluster ?? null,
      commitment: COMMITMENT,
      rpcUrl: canFetchLiveBundles && LIVE_RPC_URL != null ? redactRpcUrl(LIVE_RPC_URL) : null,
      resolvedCluster: resolvedLiveRpc?.resolvedCluster ?? null,
      resolvedGenesisHash: resolvedLiveRpc?.genesisHash ?? null,
    },
    expectedOwnerProgramStatuses,
    requestBlueprints: blueprints,
    productionPriorityFixtureIds,
    supportOnlyFixtureIds,
    productionPriorityLiveAccountsConfigTemplate: {
      hashDomain: PRODUCTION_PRIORITY_LIVE_ACCOUNTS_CONFIG_TEMPLATE_HASH_DOMAIN,
      productionPriorityLiveAccountsConfigTemplateHash,
      template: productionPriorityLiveAccountsConfigTemplate,
    },
    productionPriorityLiveAcquisitionRequest: {
      hashDomain: PRODUCTION_PRIORITY_REQUEST_HASH_DOMAIN,
      productionPriorityLiveAcquisitionRequestHash,
      request: productionPriorityLiveAcquisitionRequest,
      status: {
        productionPriorityLiveAccountsConfigured,
        productionPriorityLiveAccountAcquisitionComplete,
        fetchedProductionPriorityFixtureCount:
          fetchedProductionPriorityBundleHashes.length,
        fetchedProductionPriorityBundleSetHash,
        supportOnlyLiveAccountsConfigured,
        supportOnlyLiveAccountAcquisitionComplete,
        openBookSupportOnly: supportOnlyFixtureIds.includes("openbook-l2-book-v1"),
        note:
          "This request binds the exact off-chain live account acquisition inputs for production-priority routeable sources. OpenBook remains support-only until non-dust executed turnover and live book-flow evidence are bound, and no keypair, signature, send, ProgramData extend, deploy, CPI, or on-chain provider parser is permitted.",
      },
    },
    configuredFixtureIds,
    configuredRoleBindings,
    fetchedBundleHashes,
    fetchedBundleSetHash,
    fetchedProductionPriorityBundleHashes,
    fetchedProductionPriorityBundleSetHash,
    fetchedSupportOnlyBundleHashes,
    fetchedSupportOnlyBundleSetHash,
    summary: {
      liveAccountTargetsPlanned: blueprints.length > 0,
      requiredFixtureCount: blueprints.length,
      requiredAccountCounts: blueprints.map((blueprint) => ({
        fixtureId: blueprint.fixtureId,
        accountCount: blueprint.accountCount,
      })),
      requiredProductionPriorityFixtureCount: productionPriorityBlueprints.length,
      requiredSupportOnlyFixtureCount: supportOnlyBlueprints.length,
      requiredProductionPriorityLiveAccountCount,
      requiredSupportOnlyLiveAccountCount,
      productionPriorityLiveAcquisitionRequestHash,
      productionPriorityLiveAccountsConfigTemplateHash,
      configuredFixtureCount: configuredFixtureIds.length,
      fetchedFixtureCount: fetchedBundles.length,
      fetchedProductionPriorityFixtureCount:
        fetchedProductionPriorityBundleHashes.length,
      fetchedSupportOnlyFixtureCount: fetchedSupportOnlyBundleHashes.length,
      liveAccountsConfigured,
      productionPriorityLiveAccountsConfigured,
      supportOnlyLiveAccountsConfigured,
      missingExpectedOwnerPrograms,
      missingProductionPriorityOwnerPrograms,
      liveAccountBundlesFetched: fetchedBundles.length > 0,
      liveAccountAcquisitionComplete,
      productionPriorityLiveAccountAcquisitionComplete,
      supportOnlyLiveAccountAcquisitionComplete,
      productionInputTemplateBound: true,
      missingFixtureIds: missingFixtures,
      missingRoleBindings: missingRoles,
      missingProductionPriorityFixtureIds: missingProductionPriorityFixtures,
      missingProductionPriorityRoleBindings: missingProductionPriorityRoles,
      missingSupportOnlyFixtureIds: missingSupportOnlyFixtures,
      missingSupportOnlyRoleBindings: missingSupportOnlyRoles,
      blockingReasons,
      productionBlockingReasons,
    },
    remainingGates: productionPriorityLiveAccountAcquisitionComplete
      ? []
      : [
          "provide live account bindings for every production-priority routeable-depth fixture id",
          "run the report with a read-only RPC URL to fetch and hash production-priority live account bundles",
          "feed the fetched production-priority bundle-set hash into production routeable-depth calibration",
        ],
  };
  const report = {
    schema: "mimir-routeable-depth-live-acquisition-report-v1",
    mode: canFetchLiveBundles
      ? "read-only-rpc-live-account-acquisition"
      : "offline-live-account-acquisition-plan",
    safety: {
      usesRpc: canFetchLiveBundles,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      extendsProgramData: false,
      deploysProgram: false,
      note:
        "Plans or fetches routeable-depth live account bundles read-only. It never loads keypairs, signs, sends, extends ProgramData, deploys, performs CPI, or adds on-chain provider dependencies.",
    },
    hashDomain: HASH_DOMAIN,
    acquisitionHash: domainSeparatedHash(HASH_DOMAIN, payload),
    payload,
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, stringifyRouteableDepthRangeEvidenceReport(report));
  console.log(`routeable depth live acquisition report: ${REPORT_PATH}`);
  console.log(`acquisition hash: ${report.acquisitionHash}`);
  console.log(`live account acquisition complete: ${liveAccountAcquisitionComplete}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
