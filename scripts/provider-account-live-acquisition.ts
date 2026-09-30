import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  Connection,
  PublicKey,
  type Commitment,
} from "@solana/web3.js";
import {
  AnchorProvider,
  evaluateTierAProviderAccountEvidence,
  fetchPythProviderAccountEvidence,
  fetchPythPriceUpdateV2ProviderAccountEvidence,
  PYTH_PRICE_ACCOUNT_MIN_SIZE,
  PYTH_PRICE_UPDATE_V2_ACCOUNT_LEN,
  PYTH_PRICE_UPDATE_V2_FULL_VERIFICATION_LEVEL,
  stringifyProviderAccountEvidenceReport,
  type TierAAnchorPolicy,
} from "../src/index.js";

const REPORT_PATH =
  process.env.MIMIR_PROVIDER_ACCOUNT_LIVE_ACQUISITION_REPORT ??
  path.join("reports", "provider-account-live-acquisition-latest.json");
const PROVIDER_ACCOUNT_REPORT =
  process.env.MIMIR_PROVIDER_ACCOUNT_EVIDENCE_REPORT ??
  path.join("reports", "provider-account-evidence-latest.json");
const PROVIDER_LIVE_CONFIG_TEMPLATE_REPORT =
  process.env.MIMIR_PROVIDER_ACCOUNT_LIVE_CONFIG_TEMPLATE_REPORT ??
  path.join("reports", "provider-account-live-config-template-latest.json");
const LIVE_CONFIG_JSON =
  process.env.MIMIR_PROVIDER_ACCOUNT_LIVE_CONFIG_JSON ?? null;
const LIVE_RPC_URL = process.env.MIMIR_PROVIDER_ACCOUNT_LIVE_RPC_URL ?? null;
const HASH_DOMAIN = "MIMIR_PROVIDER_ACCOUNT_LIVE_ACQUISITION_V1";
const LIVE_ACQUISITION_REQUEST_HASH_DOMAIN =
  "MIMIR_PROVIDER_ACCOUNT_LIVE_ACQUISITION_REQUEST_V1";
const PROVIDER_BOUNDARY_POLICY_HASH_DOMAIN =
  "MIMIR_PROVIDER_ACCOUNT_BOUNDARY_POLICY_V1";

interface LoadedJson {
  path: string;
  text: string;
  sha256: string;
  json: Record<string, unknown>;
}

interface LiveConfig {
  provider: "pyth";
  providerAccountFormat: "pyth-price-account" | "pyth-price-update-v2";
  providerAccount: string;
  providerProgramId: string;
  feedId: string;
  divergenceBps: number;
  commitment: Commitment;
  verificationLevel: number;
  minPublisherCount: number;
  maxConfidenceBps: number;
  maxPublishAgeSlots: string;
  maxDivergenceBps: number;
  expectedProviderFeedHash: string;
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

function asNumber(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(label);
  return value;
}

function asInteger(value: unknown, label: string): number {
  const number = asNumber(value, label);
  if (!Number.isInteger(number)) fail(label);
  return number;
}

function asBps(value: unknown, label: string): number {
  const bps = asInteger(value, label);
  if (bps < 0 || bps > 10_000) fail(label);
  return bps;
}

function asU16(value: unknown, label: string): number {
  const number = asInteger(value, label);
  if (number < 0 || number > 65_535) fail(label);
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

function hexToBuffer(hex: string): Buffer {
  return Buffer.from(hex, "hex");
}

function bytesHex(value: Uint8Array): string {
  return Buffer.from(value).toString("hex");
}

function publicKeyHex(value: PublicKey): string {
  return Buffer.from(value.toBytes()).toString("hex");
}

function minDataLengthForProviderAccountFormat(
  format: LiveConfig["providerAccountFormat"],
): number {
  return format === "pyth-price-update-v2"
    ? PYTH_PRICE_UPDATE_V2_ACCOUNT_LEN
    : PYTH_PRICE_ACCOUNT_MIN_SIZE;
}

function buildProviderBoundaryPolicy(): Record<string, unknown> {
  return {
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
  };
}

function parseCommitment(value: unknown): Commitment {
  if (value == null) return "confirmed";
  const text = asString(value, "live config: invalid commitment");
  if (text !== "processed" && text !== "confirmed" && text !== "finalized") {
    fail("live config: invalid commitment");
  }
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

function parseFixtureAnchorPolicy(
  providerReport: Record<string, unknown>,
): TierAAnchorPolicy {
  const policy = asRecord(
    providerReport.anchorPolicy,
    "provider report: missing anchor policy",
  );
  if (
    providerReport.schema !== "mimir-provider-account-evidence-report-v1" ||
    providerReport.hashDomain !== "MIMIR_PROVIDER_ACCOUNT_DATA_V1" ||
    asRecord(providerReport.safety, "provider report: missing safety")
      .usesRpc !== false ||
    asRecord(providerReport.evaluation, "provider report: missing evaluation")
      .eligible !== true ||
    asInteger(policy.anchorProvider, "provider report: invalid provider") !==
      AnchorProvider.Pyth
  ) {
    fail("provider report: invalid checked provider evidence");
  }
  requireNoMutationSafety(providerReport, "provider report");
  return {
    feedId: hexToBuffer(assertHex64(policy.feedId, "provider report: invalid feed id")),
    anchorProvider: AnchorProvider.Pyth,
    providerProgramId: hexToBuffer(
      assertHex64(
        policy.providerProgramId,
        "provider report: invalid provider program",
      ),
    ),
    providerFeedHash: hexToBuffer(
      assertHex64(policy.providerFeedHash, "provider report: invalid feed hash"),
    ),
    verificationLevel: asU16(
      policy.verificationLevel,
      "provider report: invalid verification level",
    ),
    minPublisherCount: asU16(
      policy.minPublisherCount,
      "provider report: invalid min publisher count",
    ),
    maxConfidenceBps: asBps(
      policy.maxConfidenceBps,
      "provider report: invalid confidence cap",
    ),
    maxPublishAgeSlots: BigInt(
      asDecimalString(
        policy.maxPublishAgeSlots,
        "provider report: invalid max publish age",
      ),
    ),
    maxDivergenceBps: asBps(
      policy.maxDivergenceBps,
      "provider report: invalid divergence cap",
    ),
  };
}

function validateProviderLiveConfigTemplate(args: {
  templateReport: LoadedJson;
  providerReport: LoadedJson;
  providerAccountDataHash: string;
  fixtureAnchorPolicyHash: string;
  fixturePolicy: TierAAnchorPolicy;
}): string {
  const report = args.templateReport.json;
  if (
    report.schema !== "mimir-provider-account-live-config-template-v1" ||
    report.mode !== "offline-provider-account-live-config-contract" ||
    report.hashDomain !== "MIMIR_PROVIDER_ACCOUNT_LIVE_CONFIG_TEMPLATE_V1" ||
    asRecord(report.safety, "live config template: missing safety").usesRpc !==
      false
  ) {
    fail("live config template: invalid schema/domain/safety");
  }
  requireNoMutationSafety(report, "live config template");
  const payload = asRecord(report.payload, "live config template: missing payload");
  const liveConfigTemplateHash = assertHex64(
    report.liveConfigTemplateHash,
    "live config template: invalid hash",
  );
  if (
    liveConfigTemplateHash !==
    domainSeparatedHash("MIMIR_PROVIDER_ACCOUNT_LIVE_CONFIG_TEMPLATE_V1", payload)
  ) {
    fail("live config template: hash mismatch");
  }
  const inputs = asRecord(payload.inputs, "live config template: missing inputs");
  const environment = asRecord(
    payload.environment,
    "live config template: missing environment",
  );
  const template = asRecord(
    payload.liveConfigJsonTemplate,
    "live config template: missing JSON template",
  );
  const templatePolicy = asRecord(
    template.anchorPolicy,
    "live config template: missing anchor policy template",
  );
  const contract = asRecord(
    payload.liveConfigContract,
    "live config template: missing config contract",
  );
  const boundary = asRecord(
    payload.providerBoundaryPolicy,
    "live config template: missing boundary policy",
  );
  const summary = asRecord(
    payload.summary,
    "live config template: missing summary",
  );
  if (
    inputs.providerAccountReportSha256 !== args.providerReport.sha256 ||
    inputs.providerAccountDataHash !== args.providerAccountDataHash ||
    inputs.fixtureAnchorPolicyHash !== args.fixtureAnchorPolicyHash ||
    inputs.fixtureProviderProgramId !== bytesHex(args.fixturePolicy.providerProgramId) ||
    inputs.fixtureFeedId !== bytesHex(args.fixturePolicy.feedId) ||
    environment.liveConfigJsonEnv !== "MIMIR_PROVIDER_ACCOUNT_LIVE_CONFIG_JSON" ||
    environment.liveRpcUrlEnv !== "MIMIR_PROVIDER_ACCOUNT_LIVE_RPC_URL" ||
    !asString(
      environment.acquisitionCommand,
      "live config template: invalid acquisition command",
    ).startsWith("NO_DNA=1 ") ||
    template.provider !== "pyth" ||
    template.providerAccountFormat !== "pyth-price-update-v2" ||
    template.providerAccount !==
      "<pyth-price-update-v2-account-base58-public-key>" ||
    template.providerProgramId !==
      "<pyth-receiver-program-base58-public-key>" ||
    template.feedId !== bytesHex(args.fixturePolicy.feedId) ||
    template.divergenceBps !==
      "<observed-reference-divergence-bps-0-10000>" ||
    template.commitment !== "confirmed" ||
    template.expectedProviderFeedHash !==
      "<expected-provider-feed-hash-hex-32-bytes>" ||
    templatePolicy.verificationLevel !==
      PYTH_PRICE_UPDATE_V2_FULL_VERIFICATION_LEVEL ||
    templatePolicy.minPublisherCount !==
      PYTH_PRICE_UPDATE_V2_FULL_VERIFICATION_LEVEL ||
    templatePolicy.maxConfidenceBps !== args.fixturePolicy.maxConfidenceBps ||
    templatePolicy.maxPublishAgeSlots !==
      args.fixturePolicy.maxPublishAgeSlots.toString() ||
    templatePolicy.maxDivergenceBps !== args.fixturePolicy.maxDivergenceBps ||
    asRecord(contract.provider, "live config template: missing provider contract")
      .default !== "pyth" ||
    asRecord(
      contract.providerAccountFormat,
      "live config template: missing account format contract",
    ).default !== "pyth-price-update-v2" ||
    asRecord(
      contract.providerAccount,
      "live config template: missing account contract",
    ).format !== "base58-public-key" ||
    asRecord(
      contract.providerProgramId,
      "live config template: missing program contract",
    ).format !== "base58-public-key" ||
    asRecord(contract.feedId, "live config template: missing feed contract")
      .default !== bytesHex(args.fixturePolicy.feedId) ||
    asRecord(
      contract.divergenceBps,
      "live config template: missing divergence contract",
    ).default !== args.fixturePolicy.maxDivergenceBps ||
    asRecord(
      contract.expectedProviderFeedHash,
      "live config template: missing expected provider feed hash contract",
    ).required !== true ||
    boundary.providerAccountParsing !== "sdk-offchain-only" ||
    boundary.liveProviderFetchMode !== "read-only-rpc-only" ||
    boundary.onchainAdmissionInput !==
      "mimir-oracle-admission-hashes-and-policy" ||
    boundary.liveEvidenceMustBeReducedToMimirHashes !== true ||
    boundary.onchainExternalOracleDependency !== false ||
    boundary.onchainProviderParserRequired !== false ||
    boundary.onchainProviderAccountRequired !== false ||
    boundary.onchainProviderCpiRequired !== false ||
    boundary.onchainProviderSignatureVerifierRequired !== false ||
    boundary.pythSwitchboardLazerOnchainDependency !== false ||
    boundary.externalProviderProgramLinkedInMimirProgram !== false ||
    boundary.providerSpecificOnchainAdmissionOutOfScope !== true ||
    summary.liveConfigTemplateComplete !== true ||
    summary.productionProviderInputTemplateComplete !== true ||
    summary.provider !== "pyth" ||
    summary.preferredProviderAccountFormat !== "pyth-price-update-v2" ||
    summary.requiredProviderAccountCount !== 1 ||
    summary.minDataLength !== PYTH_PRICE_UPDATE_V2_ACCOUNT_LEN ||
    summary.legacyPythPriceAccountMinDataLength !== PYTH_PRICE_ACCOUNT_MIN_SIZE ||
    summary.allowExecutable !== false ||
    summary.requireOwnerMatch !== true ||
    summary.defaultReportFetchesRpc !== false ||
    summary.liveRpcRequiredForCompletion !== true ||
    summary.onchainExternalOracleDependency !== false ||
    summary.onchainProviderParserRequired !== false ||
    summary.onchainProviderAccountRequired !== false ||
    summary.onchainProviderCpiRequired !== false ||
    summary.onchainProviderSignatureVerifierRequired !== false ||
    summary.pythSwitchboardLazerOnchainDependency !== false ||
    summary.externalProviderProgramLinkedInMimirProgram !== false ||
    summary.providerSpecificOnchainAdmissionOutOfScope !== true
  ) {
    fail("live config template: invalid contract binding");
  }
  return liveConfigTemplateHash;
}

async function loadOptionalLiveConfig(
  pathname: string | null,
  fixturePolicy: TierAAnchorPolicy,
): Promise<{ sha256: string | null; config: LiveConfig | null }> {
  if (pathname == null) return { sha256: null, config: null };
  const loaded = await loadJson(pathname);
  const json = loaded.json;
  const provider = (json.provider ?? "pyth") as unknown;
  if (provider !== "pyth") fail("live config: unsupported provider");
  const providerAccountFormat = (json.providerAccountFormat ??
    "pyth-price-update-v2") as unknown;
  if (
    providerAccountFormat !== "pyth-price-account" &&
    providerAccountFormat !== "pyth-price-update-v2"
  ) {
    fail("live config: unsupported provider account format");
  }
  const providerAccount = asString(
    json.providerAccount,
    "live config: invalid provider account",
  );
  const providerProgramId = asString(
    json.providerProgramId,
    "live config: invalid provider program",
  );
  new PublicKey(providerAccount);
  new PublicKey(providerProgramId);
  const policy = asRecord(json.anchorPolicy ?? {}, "live config: invalid policy");
  const feedId = assertHex64(
    json.feedId ?? bytesHex(fixturePolicy.feedId),
    "live config: invalid feed id",
  );
  return {
    sha256: loaded.sha256,
    config: {
      provider: "pyth",
      providerAccountFormat,
      providerAccount,
      providerProgramId,
      feedId,
      divergenceBps: asBps(
        json.divergenceBps ?? fixturePolicy.maxDivergenceBps,
        "live config: invalid divergence bps",
      ),
      commitment: parseCommitment(json.commitment),
      verificationLevel: asU16(
        policy.verificationLevel ?? fixturePolicy.verificationLevel,
        "live config: invalid verification level",
      ),
      minPublisherCount: asU16(
        policy.minPublisherCount ?? fixturePolicy.minPublisherCount,
        "live config: invalid min publisher count",
      ),
      maxConfidenceBps: asBps(
        policy.maxConfidenceBps ?? fixturePolicy.maxConfidenceBps,
        "live config: invalid confidence cap",
      ),
      maxPublishAgeSlots: asDecimalString(
        policy.maxPublishAgeSlots ?? fixturePolicy.maxPublishAgeSlots,
        "live config: invalid max publish age",
      ),
      maxDivergenceBps: asBps(
        policy.maxDivergenceBps ?? fixturePolicy.maxDivergenceBps,
        "live config: invalid divergence cap",
      ),
      expectedProviderFeedHash: assertHex64(
        json.expectedProviderFeedHash,
        "live config: invalid expected provider feed hash",
      ),
    },
  };
}

async function main(): Promise<void> {
  const providerReport = await loadJson(PROVIDER_ACCOUNT_REPORT);
  const fixturePolicy = parseFixtureAnchorPolicy(providerReport.json);
  const fixtureAnchorPolicyHash = assertHex64(
    asRecord(providerReport.json.evaluation, "provider report: missing evaluation")
      .anchorPolicyHash,
    "provider report: invalid anchor policy hash",
  );
  const providerAccountDataHash = assertHex64(
    providerReport.json.providerAccountDataHash,
    "provider report: invalid provider account data hash",
  );
  const liveConfigTemplate = await loadJson(PROVIDER_LIVE_CONFIG_TEMPLATE_REPORT);
  const liveConfigTemplateHash = validateProviderLiveConfigTemplate({
    templateReport: liveConfigTemplate,
    providerReport,
    providerAccountDataHash,
    fixtureAnchorPolicyHash,
    fixturePolicy,
  });
  const liveConfig = await loadOptionalLiveConfig(
    LIVE_CONFIG_JSON,
    fixturePolicy,
  );
  const liveRpcConfigured =
    LIVE_RPC_URL != null && LIVE_RPC_URL.trim().length > 0;
  const shouldFetch = liveConfig.config != null && liveRpcConfigured;
  const providerBoundaryPolicy = buildProviderBoundaryPolicy();
  const providerBoundaryPolicyHash = domainSeparatedHash(
    PROVIDER_BOUNDARY_POLICY_HASH_DOMAIN,
    providerBoundaryPolicy,
  );
  const requestBlueprint = {
    provider: "pyth",
    providerAccountFormat:
      liveConfig.config?.providerAccountFormat ?? "pyth-price-update-v2",
    providerAccount: liveConfig.config?.providerAccount ?? null,
    expectedProviderProgramId:
      liveConfig.config == null
        ? bytesHex(fixturePolicy.providerProgramId)
        : publicKeyHex(new PublicKey(liveConfig.config.providerProgramId)),
    expectedFeedId: liveConfig.config?.feedId ?? bytesHex(fixturePolicy.feedId),
    minDataLength: minDataLengthForProviderAccountFormat(
      liveConfig.config?.providerAccountFormat ?? "pyth-price-update-v2",
    ),
    allowExecutable: false,
    requireOwnerMatch: true,
    commitment: liveConfig.config?.commitment ?? "confirmed",
    thresholds: {
      verificationLevel:
        liveConfig.config?.verificationLevel ?? fixturePolicy.verificationLevel,
      minPublisherCount:
        liveConfig.config?.minPublisherCount ?? fixturePolicy.minPublisherCount,
      maxConfidenceBps:
        liveConfig.config?.maxConfidenceBps ?? fixturePolicy.maxConfidenceBps,
      maxPublishAgeSlots:
        liveConfig.config?.maxPublishAgeSlots ??
        fixturePolicy.maxPublishAgeSlots.toString(),
      maxDivergenceBps:
        liveConfig.config?.maxDivergenceBps ?? fixturePolicy.maxDivergenceBps,
    },
    expectedProviderFeedHash:
      liveConfig.config?.expectedProviderFeedHash ??
      bytesHex(fixturePolicy.providerFeedHash),
  };

  let liveResult: Record<string, unknown> | null = null;
  let liveProviderEvidenceEligible = false;
  if (shouldFetch) {
    const config = liveConfig.config;
    if (config == null) fail("live config missing");
    if (LIVE_RPC_URL == null) fail("live RPC URL missing");
    const connection = new Connection(LIVE_RPC_URL, config.commitment);
    const providerAccount = new PublicKey(config.providerAccount);
    const providerProgramId = new PublicKey(config.providerProgramId);
    const fetchArgs = {
      connection,
      providerAccount,
      feedId: hexToBuffer(config.feedId),
      providerProgramId,
      divergenceBps: config.divergenceBps,
      commitment: config.commitment,
      requireOwnerMatch: true,
    };
    const fetched =
      config.providerAccountFormat === "pyth-price-update-v2"
        ? await fetchPythPriceUpdateV2ProviderAccountEvidence(fetchArgs)
        : await fetchPythProviderAccountEvidence(fetchArgs);
    const clockSlot = BigInt(await connection.getSlot(config.commitment));
    const livePolicy: TierAAnchorPolicy = {
      feedId: hexToBuffer(config.feedId),
      anchorProvider: AnchorProvider.Pyth,
      providerProgramId: providerProgramId.toBytes(),
      providerFeedHash: hexToBuffer(config.expectedProviderFeedHash),
      verificationLevel: config.verificationLevel,
      minPublisherCount: config.minPublisherCount,
      maxConfidenceBps: config.maxConfidenceBps,
      maxPublishAgeSlots: BigInt(config.maxPublishAgeSlots),
      maxDivergenceBps: config.maxDivergenceBps,
    };
    let priceUpdateV2Freshness:
      | {
          clockUnixTimestamp: bigint;
          maxPublishAgeSeconds: bigint;
        }
      | undefined;
    if (fetched.evidence.publishTime != null) {
      const clockUnixTimestamp = await connection.getBlockTime(Number(clockSlot));
      if (clockUnixTimestamp == null) {
        fail("live provider: block time unavailable for PriceUpdateV2 freshness");
      }
      priceUpdateV2Freshness = {
        clockUnixTimestamp: BigInt(clockUnixTimestamp),
        maxPublishAgeSeconds: BigInt(config.maxPublishAgeSlots),
      };
    }
    const evaluation = evaluateTierAProviderAccountEvidence({
      policy: livePolicy,
      evidence: fetched.evidence,
      expectedFeedId: livePolicy.feedId,
      clockSlot,
      ...priceUpdateV2Freshness,
    });
    const parsedForReport =
      "postedSlot" in fetched.parsed
        ? {
            providerAccountFormat: "pyth-price-update-v2",
            feedId: bytesHex(fetched.parsed.feedId),
            verificationLevel: fetched.parsed.verificationLevel,
            price: fetched.parsed.price.toString(),
            confidence: fetched.parsed.confidence.toString(),
            exponent: fetched.parsed.exponent,
            publishTime: fetched.parsed.publishTime.toString(),
            previousPublishTime: fetched.parsed.previousPublishTime.toString(),
            emaPrice: fetched.parsed.emaPrice.toString(),
            emaConfidence: fetched.parsed.emaConfidence.toString(),
            postedSlot: fetched.parsed.postedSlot.toString(),
            confidenceBps: fetched.parsed.confidenceBps,
          }
        : {
            providerAccountFormat: "pyth-price-account",
            magic: fetched.parsed.magic,
            version: fetched.parsed.version,
            accountType: fetched.parsed.accountType,
            size: fetched.parsed.size,
            priceType: fetched.parsed.priceType,
            exponent: fetched.parsed.exponent,
            numComponentPrices: fetched.parsed.numComponentPrices,
            numQuoters: fetched.parsed.numQuoters,
            validSlot: fetched.parsed.validSlot.toString(),
            aggregateStatus: fetched.parsed.aggregate.status,
            aggregatePublishSlot:
              fetched.parsed.aggregate.publishSlot.toString(),
            confidenceBps: fetched.parsed.confidenceBps,
          };
    liveProviderEvidenceEligible = evaluation.eligible;
    liveResult = {
      provider: "pyth",
      providerAccountFormat: config.providerAccountFormat,
      providerAccount: providerAccount.toBase58(),
      providerProgramId: bytesHex(fetched.providerProgramId),
      accountOwnerProgramId: bytesHex(fetched.accountOwnerProgramId),
      accountDataHash: bytesHex(fetched.accountDataHash),
      providerFeedHash: bytesHex(fetched.evidence.providerFeedHash),
      verificationLevel: fetched.evidence.verificationLevel,
      publisherCount: fetched.evidence.publisherCount,
      publishSlot: fetched.evidence.publishSlot.toString(),
      confidenceBps: fetched.evidence.confidenceBps,
      divergenceBps: fetched.evidence.divergenceBps,
      clockSlot: clockSlot.toString(),
      parsed: parsedForReport,
      evaluation: {
        eligible: evaluation.eligible,
        failures: evaluation.failures,
        anchorPolicyHash: bytesHex(evaluation.anchorPolicyHash),
      },
    };
  }

  const liveProviderAccountAcquisitionComplete = liveProviderEvidenceEligible;
  const blockingReasons = [
    ...(liveConfig.config == null ? ["live-provider-account-config-missing"] : []),
    ...(liveRpcConfigured ? [] : ["live-provider-rpc-missing"]),
    ...(liveProviderAccountAcquisitionComplete
      ? []
      : ["live-provider-account-acquisition-incomplete"]),
  ];
  const liveAcquisitionRequest = {
    provider: "pyth",
    providerAccountFormat: requestBlueprint.providerAccountFormat,
    providerAccount: requestBlueprint.providerAccount,
    expectedProviderProgramId: requestBlueprint.expectedProviderProgramId,
    expectedFeedId: requestBlueprint.expectedFeedId,
    providerAccountDataHash,
    fixtureAnchorPolicyHash,
    providerAccountReportSha256: providerReport.sha256,
    liveConfigTemplateReportSha256: liveConfigTemplate.sha256,
    liveConfigTemplateHash,
    liveConfigPath: LIVE_CONFIG_JSON,
    liveConfigSha256: liveConfig.sha256,
    liveRpcConfigured,
    requestBlueprint,
    providerBoundaryPolicyHash,
    requiredOffchainOnly: true,
    onchainExternalOracleDependency: false,
    onchainProviderParserRequired: false,
    onchainProviderAccountRequired: false,
    onchainProviderCpiRequired: false,
    onchainProviderSignatureVerifierRequired: false,
    pythSwitchboardLazerOnchainDependency: false,
    externalProviderProgramLinkedInMimirProgram: false,
    liveConfigJsonEnv: "MIMIR_PROVIDER_ACCOUNT_LIVE_CONFIG_JSON",
    liveRpcUrlEnv: "MIMIR_PROVIDER_ACCOUNT_LIVE_RPC_URL",
    command:
      "NO_DNA=1 MIMIR_PROVIDER_ACCOUNT_LIVE_CONFIG_JSON=<path> MIMIR_PROVIDER_ACCOUNT_LIVE_RPC_URL=<read-only-rpc> npm run evidence:provider-account-live-acquisition",
  };
  const liveAcquisitionRequestHash = domainSeparatedHash(
    LIVE_ACQUISITION_REQUEST_HASH_DOMAIN,
    liveAcquisitionRequest,
  );
  const payload = {
    inputs: {
      providerAccountReportPath: providerReport.path,
      providerAccountReportSha256: providerReport.sha256,
      providerAccountDataHash,
      fixtureAnchorPolicyHash,
      liveConfigTemplateReportPath: liveConfigTemplate.path,
      liveConfigTemplateReportSha256: liveConfigTemplate.sha256,
      liveConfigTemplateHash,
      liveConfigPath: LIVE_CONFIG_JSON,
      liveConfigSha256: liveConfig.sha256,
      liveRpcConfigured,
    },
    requestBlueprint,
    providerBoundaryPolicy: {
      hashDomain: PROVIDER_BOUNDARY_POLICY_HASH_DOMAIN,
      providerBoundaryPolicyHash,
      policy: providerBoundaryPolicy,
    },
    liveAcquisitionRequest: {
      hashDomain: LIVE_ACQUISITION_REQUEST_HASH_DOMAIN,
      liveAcquisitionRequestHash,
      request: liveAcquisitionRequest,
      status: {
        liveConfigTemplateComplete: true,
        liveConfigTemplateHash,
        liveProviderConfigProvided: liveConfig.config != null,
        liveProviderRpcConfigured: liveRpcConfigured,
        liveProviderAccountFetched: liveResult != null,
        liveProviderEvidenceEligible,
        liveProviderAccountAcquisitionComplete,
        productionProviderEvidenceComplete:
          liveProviderAccountAcquisitionComplete,
        productionReady: liveProviderAccountAcquisitionComplete,
        providerBoundaryPlanComplete: true,
        liveEvidenceMustBeReducedToMimirHashes: true,
        onchainProviderAccountRequired: false,
        onchainProviderCpiRequired: false,
        onchainProviderSignatureVerifierRequired: false,
        pythSwitchboardLazerOnchainDependency: false,
        externalProviderProgramLinkedInMimirProgram: false,
        providerSpecificOnchainAdmissionOutOfScope: true,
        note:
          "This request binds the exact off-chain live provider acquisition inputs. It never approves an on-chain provider parser/account, CPI, keypair, signature, send, ProgramData extend, or deploy.",
      },
    },
    liveResult,
    summary: {
      acquisitionPlanComplete: true,
      provider: "pyth",
      liveAcquisitionRequestHash,
      liveConfigTemplateHash,
      liveConfigTemplateComplete: true,
      liveProviderConfigProvided: liveConfig.config != null,
      liveProviderRpcConfigured: liveRpcConfigured,
      liveProviderAccountFetched: liveResult != null,
      liveProviderEvidenceEligible,
      liveProviderAccountAcquisitionComplete,
      productionProviderEvidenceComplete: liveProviderAccountAcquisitionComplete,
      productionReady: liveProviderAccountAcquisitionComplete,
      providerBoundaryPlanComplete: true,
      liveEvidenceMustBeReducedToMimirHashes: true,
      onchainProviderAccountRequired: false,
      onchainProviderCpiRequired: false,
      onchainProviderSignatureVerifierRequired: false,
      pythSwitchboardLazerOnchainDependency: false,
      externalProviderProgramLinkedInMimirProgram: false,
      providerSpecificOnchainAdmissionOutOfScope: true,
      blockingReasons,
    },
    remainingGates: liveProviderAccountAcquisitionComplete
      ? []
      : [
          "provide live provider account config for every production anchor provider",
          "fetch live provider accounts through read-only RPC",
          "bind live provider evidence into anchor-policy and oracle-parity admission",
        ],
  };
  const report = {
    schema: "mimir-provider-account-live-acquisition-report-v1",
    mode: shouldFetch
      ? "read-only-provider-account-live-acquisition"
      : "offline-provider-account-live-acquisition-plan",
    safety: {
      usesRpc: shouldFetch,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      extendsProgramData: false,
      deploysProgram: false,
      note:
        "SDK-only provider account acquisition gate. The default report is plan-only; live mode only performs read-only RPC account fetches and never loads keypairs, signs, sends, performs CPI, or adds provider dependencies to mimir-program.",
    },
    hashDomain: HASH_DOMAIN,
    acquisitionHash: domainSeparatedHash(HASH_DOMAIN, payload),
    payload,
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, stringifyProviderAccountEvidenceReport(report));
  console.log(`provider account live acquisition report: ${REPORT_PATH}`);
  console.log(`acquisition hash: ${report.acquisitionHash}`);
  console.log(
    `live provider account acquisition complete: ${liveProviderAccountAcquisitionComplete}`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
