import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  AnchorProvider,
  PYTH_PRICE_ACCOUNT_MIN_SIZE,
  PYTH_PRICE_UPDATE_V2_ACCOUNT_LEN,
  PYTH_PRICE_UPDATE_V2_FULL_VERIFICATION_LEVEL,
  stringifyProviderAccountEvidenceReport,
} from "../src/index.js";

const REPORT_PATH =
  process.env.MIMIR_PROVIDER_ACCOUNT_LIVE_CONFIG_TEMPLATE_REPORT ??
  path.join("reports", "provider-account-live-config-template-latest.json");
const PROVIDER_ACCOUNT_REPORT =
  process.env.MIMIR_PROVIDER_ACCOUNT_EVIDENCE_REPORT ??
  path.join("reports", "provider-account-evidence-latest.json");
const HASH_DOMAIN = "MIMIR_PROVIDER_ACCOUNT_LIVE_CONFIG_TEMPLATE_V1";

interface LoadedJson {
  path: string;
  text: string;
  sha256: string;
  json: Record<string, unknown>;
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

function fail(message: string): never {
  throw new Error(message);
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (value == null || typeof value !== "object" || Array.isArray(value)) {
    fail(label);
  }
  return value as Record<string, unknown>;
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

function asBps(value: unknown, label: string): number {
  const number = asInteger(value, label);
  if (number < 0 || number > 10_000) fail(label);
  return number;
}

function asDecimalString(value: unknown, label: string): string {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value < 0) fail(label);
    return String(value);
  }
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
    json: asRecord(JSON.parse(text) as unknown, `invalid JSON: ${pathname}`),
  };
}

function parseProviderPolicy(
  providerReport: Record<string, unknown>,
): Record<string, unknown> {
  const safety = asRecord(providerReport.safety, "provider report: missing safety");
  const evaluation = asRecord(
    providerReport.evaluation,
    "provider report: missing evaluation",
  );
  const policy = asRecord(
    providerReport.anchorPolicy,
    "provider report: missing anchor policy",
  );
  if (
    providerReport.schema !== "mimir-provider-account-evidence-report-v1" ||
    providerReport.hashDomain !== "MIMIR_PROVIDER_ACCOUNT_DATA_V1" ||
    safety.usesRpc !== false ||
    asBool(evaluation.eligible, "provider report: invalid eligibility") !== true ||
    asInteger(policy.anchorProvider, "provider report: invalid provider") !==
      AnchorProvider.Pyth
  ) {
    fail("provider report: invalid checked provider evidence");
  }
  requireNoMutationSafety(providerReport, "provider report");
  return policy;
}

async function main(): Promise<void> {
  const providerReport = await loadJson(PROVIDER_ACCOUNT_REPORT);
  const providerPolicy = parseProviderPolicy(providerReport.json);
  const providerAccountDataHash = assertHex64(
    providerReport.json.providerAccountDataHash,
    "provider report: invalid account data hash",
  );
  const fixtureAnchorPolicyHash = assertHex64(
    asRecord(providerReport.json.evaluation, "provider report: missing evaluation")
      .anchorPolicyHash,
    "provider report: invalid policy hash",
  );
  const feedId = assertHex64(
    providerPolicy.feedId,
    "provider report: invalid feed id",
  );
  const providerProgramId = assertHex64(
    providerPolicy.providerProgramId,
    "provider report: invalid provider program",
  );
  asInteger(
    providerPolicy.verificationLevel,
    "provider report: invalid verification level",
  );
  asInteger(
    providerPolicy.minPublisherCount,
    "provider report: invalid publisher floor",
  );
  const maxConfidenceBps = asBps(
    providerPolicy.maxConfidenceBps,
    "provider report: invalid confidence cap",
  );
  const maxPublishAgeSlots = asDecimalString(
    providerPolicy.maxPublishAgeSlots,
    "provider report: invalid publish-age cap",
  );
  const maxDivergenceBps = asBps(
    providerPolicy.maxDivergenceBps,
    "provider report: invalid divergence cap",
  );

  const payload = {
    inputs: {
      providerAccountReportPath: providerReport.path,
      providerAccountReportSha256: providerReport.sha256,
      providerAccountDataHash,
      fixtureAnchorPolicyHash,
      fixtureProviderProgramId: providerProgramId,
      fixtureFeedId: feedId,
    },
    environment: {
      liveConfigJsonEnv: "MIMIR_PROVIDER_ACCOUNT_LIVE_CONFIG_JSON",
      liveRpcUrlEnv: "MIMIR_PROVIDER_ACCOUNT_LIVE_RPC_URL",
      acquisitionCommand:
        "NO_DNA=1 MIMIR_PROVIDER_ACCOUNT_LIVE_CONFIG_JSON=<path> MIMIR_PROVIDER_ACCOUNT_LIVE_RPC_URL=<read-only-rpc> npm run evidence:provider-account-live-acquisition",
    },
    liveConfigJsonTemplate: {
      provider: "pyth",
      providerAccountFormat: "pyth-price-update-v2",
      providerAccount: "<pyth-price-update-v2-account-base58-public-key>",
      providerProgramId: "<pyth-receiver-program-base58-public-key>",
      feedId,
      divergenceBps: "<observed-reference-divergence-bps-0-10000>",
      commitment: "confirmed",
      anchorPolicy: {
        verificationLevel: PYTH_PRICE_UPDATE_V2_FULL_VERIFICATION_LEVEL,
        minPublisherCount: PYTH_PRICE_UPDATE_V2_FULL_VERIFICATION_LEVEL,
        maxConfidenceBps,
        maxPublishAgeSlots,
        maxDivergenceBps,
      },
      expectedProviderFeedHash: "<expected-provider-feed-hash-hex-32-bytes>",
    },
    liveConfigContract: {
      provider: {
        required: false,
        default: "pyth",
        allowedValues: ["pyth"],
      },
      providerAccountFormat: {
        required: false,
        default: "pyth-price-update-v2",
        allowedValues: ["pyth-price-update-v2", "pyth-price-account"],
        preferredProductionValue: "pyth-price-update-v2",
      },
      providerAccount: {
        required: true,
        format: "base58-public-key",
        source: "selected live Pyth PriceUpdateV2 account",
      },
      providerProgramId: {
        required: true,
        format: "base58-public-key",
        source: "owner program expected for the selected provider account",
      },
      feedId: {
        required: false,
        default: feedId,
        format: "hex-32-byte-feed-id",
      },
      divergenceBps: {
        required: false,
        default: maxDivergenceBps,
        min: 0,
        max: 10_000,
      },
      commitment: {
        required: false,
        default: "confirmed",
        allowedValues: ["processed", "confirmed", "finalized"],
      },
      anchorPolicy: {
        required: false,
        defaults: {
          verificationLevel: PYTH_PRICE_UPDATE_V2_FULL_VERIFICATION_LEVEL,
          minPublisherCount: PYTH_PRICE_UPDATE_V2_FULL_VERIFICATION_LEVEL,
          maxConfidenceBps,
          maxPublishAgeSlots,
          maxDivergenceBps,
        },
      },
      expectedProviderFeedHash: {
        required: true,
        format: "hex-32-byte-provider-feed-hash",
      },
    },
    providerBoundaryPolicy: {
      providerAccountParsing: "sdk-offchain-only",
      liveProviderFetchMode: "read-only-rpc-only",
      onchainAdmissionInput: "mimir-oracle-admission-hashes-and-policy",
      liveEvidenceMustBeReducedToMimirHashes: true,
      onchainExternalOracleDependency: false,
      onchainProviderParserRequired: false,
      onchainProviderAccountRequired: false,
      onchainProviderCpiRequired: false,
      onchainProviderSignatureVerifierRequired: false,
      pythSwitchboardLazerOnchainDependency: false,
      externalProviderProgramLinkedInMimirProgram: false,
      providerSpecificOnchainAdmissionOutOfScope: true,
    },
    summary: {
      liveConfigTemplateComplete: true,
      productionProviderInputTemplateComplete: true,
      provider: "pyth",
      preferredProviderAccountFormat: "pyth-price-update-v2",
      supportedProviderAccountFormats: ["pyth-price-update-v2", "pyth-price-account"],
      requiredProviderAccountCount: 1,
      minDataLength: PYTH_PRICE_UPDATE_V2_ACCOUNT_LEN,
      legacyPythPriceAccountMinDataLength: PYTH_PRICE_ACCOUNT_MIN_SIZE,
      allowExecutable: false,
      requireOwnerMatch: true,
      defaultReportFetchesRpc: false,
      liveRpcRequiredForCompletion: true,
      onchainExternalOracleDependency: false,
      onchainProviderParserRequired: false,
      onchainProviderAccountRequired: false,
      onchainProviderCpiRequired: false,
      onchainProviderSignatureVerifierRequired: false,
      pythSwitchboardLazerOnchainDependency: false,
      externalProviderProgramLinkedInMimirProgram: false,
      providerSpecificOnchainAdmissionOutOfScope: true,
    },
    remainingGates: [
      "replace provider account and provider program placeholders with live production public keys",
      "run read-only live provider acquisition with the selected cluster RPC",
      "bind the resulting live provider evidence hashes into oracle parity admission",
    ],
  };
  const report = {
    schema: "mimir-provider-account-live-config-template-v1",
    mode: "offline-provider-account-live-config-contract",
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
        "Derives an SDK-only live provider config contract. It does not fetch accounts, load keypairs, sign, send, extend ProgramData, deploy, perform CPI, parse provider accounts on-chain, or add Pyth/Switchboard/Lazer dependencies to mimir-program.",
    },
    hashDomain: HASH_DOMAIN,
    liveConfigTemplateHash: domainSeparatedHash(HASH_DOMAIN, payload),
    payload,
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, stringifyProviderAccountEvidenceReport(report));
  console.log(`provider account live config template: ${REPORT_PATH}`);
  console.log(`live config template hash: ${report.liveConfigTemplateHash}`);
  console.log("live config template complete: true");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
