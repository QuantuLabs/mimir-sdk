import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  type AccountInfo,
  type Commitment,
  Connection,
  PublicKey,
} from "@solana/web3.js";
import {
  decodeFeedConfigHeader,
  decodeOracleAdmissionHeader,
  decodeOracleRegistryHeader,
  decodeSourcingPlanHeader,
  FeedLifecycleState,
  findOracleAdmissionPda,
  OracleAdmissionStatus,
  PlanStatus,
  RegistryStatus,
  RiskTier,
  type OracleAdmissionHeader,
} from "../src/index.js";
import {
  assertMainnetConnection,
  redactRpcUrl,
} from "./mainnet-rpc-guard.js";

const REPORT_PATH =
  process.env.MIMIR_ORACLE_ADMISSION_LIVE_STATE_ACQUISITION_REPORT ??
  path.join("reports", "oracle-admission-live-state-acquisition-latest.json");
const ORACLE_ADMISSION_PRODUCTION_INPUTS_TEMPLATE_REPORT =
  process.env.MIMIR_ORACLE_ADMISSION_PRODUCTION_INPUTS_TEMPLATE_REPORT ??
  path.join("reports", "oracle-admission-production-inputs-template-latest.json");
const LIVE_STATE_CONFIG_JSON =
  process.env.MIMIR_ORACLE_ADMISSION_LIVE_STATE_CONFIG_JSON ?? null;
const LIVE_RPC_URL = process.env.MIMIR_ORACLE_ADMISSION_LIVE_RPC_URL ?? null;
const HASH_DOMAIN = "MIMIR_ORACLE_ADMISSION_LIVE_STATE_ACQUISITION_V1";
const LIVE_STATE_REQUEST_HASH_DOMAIN =
  "MIMIR_ORACLE_ADMISSION_LIVE_STATE_ACQUISITION_REQUEST_V1";
const LIVE_STATE_BOUNDARY_POLICY_HASH_DOMAIN =
  "MIMIR_ORACLE_ADMISSION_LIVE_STATE_BOUNDARY_POLICY_V1";

interface LoadedJson {
  path: string;
  text: string;
  sha256: string;
  json: Record<string, unknown>;
}

interface LiveStateConfig {
  cluster: "mainnet-beta";
  programId: string;
  registry: string;
  feedConfig: string;
  sourcingPlan: string;
  oracleAdmission: string | null;
  commitment: Commitment;
}

interface AccountDecode<T> {
  pubkey: PublicKey;
  account: AccountInfo<Buffer>;
  header: T;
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

function prettyStable(value: unknown): string {
  return `${JSON.stringify(stableValue(value), null, 2)}\n`;
}

function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function sha256Bytes(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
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

function assertHex64(value: unknown, label: string): string {
  const text = asString(value, label);
  if (!/^[0-9a-f]{64}$/.test(text)) fail(label);
  return text;
}

function parseCommitment(value: unknown): Commitment {
  if (value == null) return "confirmed";
  const text = asString(value, "live-state config: invalid commitment");
  if (text !== "processed" && text !== "confirmed" && text !== "finalized") {
    fail("live-state config: invalid commitment");
  }
  return text;
}

function parseCluster(value: unknown): "mainnet-beta" {
  const text = asString(value, "live-state config: invalid cluster");
  if (text !== "mainnet-beta") fail("live-state config: cluster must be mainnet-beta");
  return text;
}

function parseOptionalPubkey(value: unknown, label: string): string | null {
  if (value == null) return null;
  const text = asString(value, label);
  if (text === "") return null;
  new PublicKey(text);
  return text;
}

function bytesHex(value: Uint8Array): string {
  return Buffer.from(value).toString("hex");
}

function hexToBuffer(hex: string): Buffer {
  return Buffer.from(hex, "hex");
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= left[index] ^ right[index];
  }
  return diff === 0;
}

function pubkeyBytesMatch(bytes: Uint8Array, pubkey: PublicKey): boolean {
  return bytesEqual(bytes, pubkey.toBytes());
}

function isZeroBytes(value: Uint8Array): boolean {
  for (const byte of value) {
    if (byte !== 0) return false;
  }
  return true;
}

function parseDecimalSlot(value: unknown, label: string): bigint {
  const text = asString(value, label);
  if (!/^[0-9]+$/.test(text)) fail(label);
  return BigInt(text);
}

function jsonSafe(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Uint8Array) return bytesHex(value);
  if (value instanceof PublicKey) return value.toBase58();
  if (Array.isArray(value)) return value.map((entry) => jsonSafe(entry));
  if (value != null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(source)) {
      out[key] = jsonSafe(entry);
    }
    return out;
  }
  return value;
}

function requireSchema(
  report: Record<string, unknown>,
  expected: string,
  label: string,
): void {
  if (report.schema !== expected) fail(`${label}: invalid schema`);
}

function requireHashDomain(
  report: Record<string, unknown>,
  expected: string,
  label: string,
): void {
  if (report.hashDomain !== expected) fail(`${label}: invalid hash domain`);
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
    safety.deploysProgram === true ||
    safety.createsOnchainProviderParser === true ||
    safety.invokesExternalProviderCpi === true ||
    safety.onchainExternalOracleDependency === true ||
    safety.onchainPythSwitchboardLazerDependency === true
  ) {
    fail(`${label}: unsafe mutation or provider dependency flags`);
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

async function loadOptionalLiveStateConfig(
  pathname: string | null,
): Promise<{ sha256: string | null; config: LiveStateConfig | null }> {
  if (pathname == null) return { sha256: null, config: null };
  const loaded = await loadJson(pathname);
  const json = loaded.json;
  const programId = asString(json.programId, "live-state config: invalid programId");
  const registry = asString(json.registry, "live-state config: invalid registry");
  const feedConfig = asString(
    json.feedConfig,
    "live-state config: invalid feedConfig",
  );
  const sourcingPlan = asString(
    json.sourcingPlan,
    "live-state config: invalid sourcingPlan",
  );
  new PublicKey(programId);
  new PublicKey(registry);
  new PublicKey(feedConfig);
  new PublicKey(sourcingPlan);
  return {
    sha256: loaded.sha256,
    config: {
      cluster: parseCluster(json.cluster),
      programId,
      registry,
      feedConfig,
      sourcingPlan,
      oracleAdmission: parseOptionalPubkey(
        json.oracleAdmission,
        "live-state config: invalid oracleAdmission",
      ),
      commitment: parseCommitment(json.commitment),
    },
  };
}

function liveStateBoundaryPolicy(): Record<string, unknown> {
  return {
    liveStateFetchMode: "read-only-rpc-only",
    onchainStateScope:
      "mimir-registry-feed-config-sourcing-plan-and-oracle-admission-only",
    accountDataHandling:
      "owner-checked-sdk-decode-and-bounded-raw-data-binding-before-json-output",
    capturesBoundedAccountDataHex: true,
    capturesAccountDataSha256: true,
    requiresOwnerMatch: true,
    derivesOracleAdmissionPdaWhenConfigOmitsIt: true,
    liveStateMustBeReducedToMimirHashesAndRevisions: true,
    requiresLiveRegistryEpoch: true,
    requiresLiveFeedConfigRevision: true,
    requiresLiveSourcingPlanHash: true,
    requiresCurrentOracleAdmissionRevisionOrZero: true,
    executesOracleAdmissionUpsert: false,
    loadsKeypair: false,
    signsTransactions: false,
    sendsTransactions: false,
    extendsProgramData: false,
    deploysProgram: false,
    createsOnchainProviderParser: false,
    parsesExternalProviderAccountsOnchain: false,
    requiresExternalProviderAccountsOnchain: false,
    invokesExternalProviderCpi: false,
    onchainSignatureVerifierRequired: false,
    onchainProviderAccountRequired: false,
    onchainProviderCpiRequired: false,
    onchainExternalOracleDependency: false,
    pythSwitchboardLazerOnchainDependency: false,
    externalProviderProgramLinkedInMimirProgram: false,
  };
}

function accountSummary(
  pubkey: PublicKey,
  account: AccountInfo<Buffer>,
): Record<string, unknown> {
  return {
    pubkey: pubkey.toBase58(),
    owner: account.owner.toBase58(),
    executable: account.executable,
    lamports: account.lamports.toString(),
    dataBytes: account.data.length,
    dataSha256: sha256Bytes(account.data),
    dataHex: bytesHex(account.data),
  };
}

function requireOwnedAccount<T>(
  pubkey: PublicKey,
  account: AccountInfo<Buffer> | null,
  programId: PublicKey,
  label: string,
  decode: (data: Uint8Array) => T,
): AccountDecode<T> {
  if (account == null) fail(`missing ${label}`);
  if (!account.owner.equals(programId)) {
    fail(`${label}: owner mismatch`);
  }
  return {
    pubkey,
    account,
    header: decode(account.data),
  };
}

function derivedOracleAdmissionPda(args: {
  config: LiveStateConfig;
  feedId: string;
  oracleParityReportHash: string;
}): PublicKey {
  return findOracleAdmissionPda(
    hexToBuffer(args.feedId),
    hexToBuffer(args.oracleParityReportHash),
    new PublicKey(args.config.programId),
  )[0];
}

async function fetchLiveState(args: {
  config: LiveStateConfig;
  rpcUrl: string;
  expected: {
    feedId: string;
    anchorPolicyHash: string;
    oracleParityReportHash: string;
    oracleParityProofHash: string;
    tierAEvidenceBundleHash: string;
    signerPubkeyHash: string;
    reportSlot: bigint;
  };
}): Promise<{
  liveResult: Record<string, unknown>;
  liveRegistryFeedConfigAndSourcingPlanStructuralStateBound: boolean;
  liveRegistryFeedConfigAndSourcingPlanTierABound: boolean;
  liveRegistryFeedConfigAndSourcingPlanExpectedBindingsMatch: boolean;
  liveRegistryFeedConfigAndSourcingPlanBound: boolean;
  oracleAdmissionRevisionBound: boolean;
  resolvedCluster: "mainnet-beta";
  resolvedGenesisHash: string;
}> {
  const programId = new PublicKey(args.config.programId);
  const registry = new PublicKey(args.config.registry);
  const feedConfig = new PublicKey(args.config.feedConfig);
  const sourcingPlan = new PublicKey(args.config.sourcingPlan);
  const derivedAdmission = derivedOracleAdmissionPda({
    config: args.config,
    feedId: args.expected.feedId,
    oracleParityReportHash: args.expected.oracleParityReportHash,
  });
  const oracleAdmission =
    args.config.oracleAdmission == null
      ? derivedAdmission
      : new PublicKey(args.config.oracleAdmission);
  const mismatchReasons: string[] = [];
  if (!oracleAdmission.equals(derivedAdmission)) {
    mismatchReasons.push("oracle-admission-pda-mismatch");
  }

  const connection = new Connection(args.rpcUrl, args.config.commitment);
  const { genesisHash: resolvedGenesisHash, resolvedCluster } =
    await assertMainnetConnection(connection);
  const [
    clusterSlot,
    registryAccount,
    feedConfigAccount,
    sourcingPlanAccount,
    oracleAdmissionAccount,
  ] = await Promise.all([
    connection.getSlot(args.config.commitment),
    connection.getAccountInfo(registry, args.config.commitment),
    connection.getAccountInfo(feedConfig, args.config.commitment),
    connection.getAccountInfo(sourcingPlan, args.config.commitment),
    connection.getAccountInfo(oracleAdmission, args.config.commitment),
  ]);

  const registryDecoded = requireOwnedAccount(
    registry,
    registryAccount,
    programId,
    "oracle registry",
    decodeOracleRegistryHeader,
  );
  const feedConfigDecoded = requireOwnedAccount(
    feedConfig,
    feedConfigAccount,
    programId,
    "feed config",
    decodeFeedConfigHeader,
  );
  const sourcingPlanDecoded = requireOwnedAccount(
    sourcingPlan,
    sourcingPlanAccount,
    programId,
    "sourcing plan",
    decodeSourcingPlanHeader,
  );
  const registryHeader = registryDecoded.header;
  const feedConfigHeader = feedConfigDecoded.header;
  const sourcingPlanHeader = sourcingPlanDecoded.header;

  let oracleAdmissionHeader: OracleAdmissionHeader | null = null;
  let oracleAdmissionAccountSummary: Record<string, unknown> | null = null;
  let currentOracleAdmissionRevision = 0n;
  let currentOracleAdmissionStatus: number | null = null;
  if (oracleAdmissionAccount != null) {
    if (!oracleAdmissionAccount.owner.equals(programId)) {
      mismatchReasons.push("oracle-admission-owner-mismatch");
    } else {
      oracleAdmissionHeader = decodeOracleAdmissionHeader(oracleAdmissionAccount.data);
      oracleAdmissionAccountSummary = accountSummary(
        oracleAdmission,
        oracleAdmissionAccount,
      );
      currentOracleAdmissionRevision = oracleAdmissionHeader.revision;
      currentOracleAdmissionStatus = oracleAdmissionHeader.status;
      if (!bytesEqual(oracleAdmissionHeader.feedId, hexToBuffer(args.expected.feedId))) {
        mismatchReasons.push("oracle-admission-feed-id-mismatch");
      }
      if (!pubkeyBytesMatch(oracleAdmissionHeader.feedConfig, feedConfig)) {
        mismatchReasons.push("oracle-admission-feed-config-mismatch");
      }
      if (!pubkeyBytesMatch(oracleAdmissionHeader.sourcingPlan, sourcingPlan)) {
        mismatchReasons.push("oracle-admission-sourcing-plan-mismatch");
      }
      if (
        bytesHex(oracleAdmissionHeader.anchorPolicyHash) !==
        args.expected.anchorPolicyHash
      ) {
        mismatchReasons.push("oracle-admission-anchor-policy-hash-mismatch");
      }
      if (
        bytesHex(oracleAdmissionHeader.oracleParityReportHash) !==
        args.expected.oracleParityReportHash
      ) {
        mismatchReasons.push("oracle-admission-report-hash-mismatch");
      }
      if (
        bytesHex(oracleAdmissionHeader.oracleParityProofHash) !==
        args.expected.oracleParityProofHash
      ) {
        mismatchReasons.push("oracle-admission-proof-hash-mismatch");
      }
      if (
        bytesHex(oracleAdmissionHeader.tierAEvidenceBundleHash) !==
        args.expected.tierAEvidenceBundleHash
      ) {
        mismatchReasons.push("oracle-admission-tier-a-bundle-hash-mismatch");
      }
      if (
        bytesHex(oracleAdmissionHeader.signerPubkeyHash) !==
        args.expected.signerPubkeyHash
      ) {
        mismatchReasons.push("oracle-admission-signer-hash-mismatch");
      }
      if (oracleAdmissionHeader.status !== OracleAdmissionStatus.Active) {
        mismatchReasons.push("oracle-admission-not-active");
      }
      if (oracleAdmissionHeader.validUntilSlot < oracleAdmissionHeader.reportSlot) {
        mismatchReasons.push("oracle-admission-validity-inverted");
      }
    }
  }

  if (registryHeader.status !== RegistryStatus.Active) {
    mismatchReasons.push("registry-not-active");
  }
  if (feedConfigHeader.riskTier !== RiskTier.TierA) {
    mismatchReasons.push("feed-config-not-tier-a");
  }
  if (
    feedConfigHeader.lifecycleState !== FeedLifecycleState.Active &&
    feedConfigHeader.lifecycleState !== FeedLifecycleState.SafetyOnly
  ) {
    mismatchReasons.push("feed-config-lifecycle-not-admissible");
  }
  if (sourcingPlanHeader.status !== PlanStatus.Active) {
    mismatchReasons.push("sourcing-plan-not-active");
  }
  if (sourcingPlanHeader.riskTier !== RiskTier.TierA) {
    mismatchReasons.push("sourcing-plan-not-tier-a");
  }
  if (registryHeader.registryEpoch !== feedConfigHeader.registryEpoch) {
    mismatchReasons.push("registry-feed-config-epoch-mismatch");
  }
  if (bytesHex(feedConfigHeader.feedId) !== args.expected.feedId) {
    mismatchReasons.push("feed-config-feed-id-mismatch");
  }
  if (bytesHex(sourcingPlanHeader.feedId) !== args.expected.feedId) {
    mismatchReasons.push("sourcing-plan-feed-id-mismatch");
  }
  if (!pubkeyBytesMatch(feedConfigHeader.defaultSourcingPlan, sourcingPlan)) {
    mismatchReasons.push("feed-config-default-sourcing-plan-mismatch");
  }
  if (!bytesEqual(feedConfigHeader.sourceSetHash, sourcingPlanHeader.sourceSetHash)) {
    mismatchReasons.push("feed-config-source-set-hash-mismatch");
  }
  if (bytesHex(feedConfigHeader.anchorPolicyHash) !== args.expected.anchorPolicyHash) {
    mismatchReasons.push("feed-config-anchor-policy-hash-mismatch");
  }
  if (bytesHex(sourcingPlanHeader.anchorPolicyHash) !== args.expected.anchorPolicyHash) {
    mismatchReasons.push("sourcing-plan-anchor-policy-hash-mismatch");
  }
  if (isZeroBytes(sourcingPlanHeader.planHash)) {
    mismatchReasons.push("sourcing-plan-hash-missing");
  }

  const structuralMismatchReasons = mismatchReasons.filter((reason) =>
    [
      "registry-not-active",
      "feed-config-lifecycle-not-admissible",
      "sourcing-plan-not-active",
      "registry-feed-config-epoch-mismatch",
      "feed-config-default-sourcing-plan-mismatch",
      "feed-config-source-set-hash-mismatch",
      "sourcing-plan-hash-missing",
    ].includes(reason),
  );
  const tierMismatchReasons = mismatchReasons.filter((reason) =>
    ["feed-config-not-tier-a", "sourcing-plan-not-tier-a"].includes(reason),
  );
  const expectedBindingMismatchReasons = mismatchReasons.filter((reason) =>
    [
      "feed-config-feed-id-mismatch",
      "sourcing-plan-feed-id-mismatch",
      "feed-config-anchor-policy-hash-mismatch",
      "sourcing-plan-anchor-policy-hash-mismatch",
    ].includes(reason),
  );
  const oracleAdmissionMismatchReasons = mismatchReasons.filter((reason) =>
    reason.startsWith("oracle-admission-"),
  );
  const liveRegistryFeedConfigAndSourcingPlanStructuralStateBound =
    structuralMismatchReasons.length === 0;
  const liveRegistryFeedConfigAndSourcingPlanTierABound =
    tierMismatchReasons.length === 0;
  const liveRegistryFeedConfigAndSourcingPlanExpectedBindingsMatch =
    expectedBindingMismatchReasons.length === 0;
  const liveRegistryFeedConfigAndSourcingPlanBound =
    liveRegistryFeedConfigAndSourcingPlanStructuralStateBound &&
    liveRegistryFeedConfigAndSourcingPlanTierABound &&
    liveRegistryFeedConfigAndSourcingPlanExpectedBindingsMatch;
  const oracleAdmissionRevisionBound =
    oracleAdmissionAccount == null ||
    (oracleAdmissionHeader != null &&
      oracleAdmissionMismatchReasons.length === 0);
  const expectedNewRevision = currentOracleAdmissionRevision + 1n;
  return {
    liveRegistryFeedConfigAndSourcingPlanStructuralStateBound,
    liveRegistryFeedConfigAndSourcingPlanTierABound,
    liveRegistryFeedConfigAndSourcingPlanExpectedBindingsMatch,
    liveRegistryFeedConfigAndSourcingPlanBound,
    oracleAdmissionRevisionBound,
    resolvedCluster,
    resolvedGenesisHash,
    liveResult: {
      cluster: args.config.cluster,
      resolvedCluster,
      resolvedGenesisHash,
      commitment: args.config.commitment,
      programId: programId.toBase58(),
      clusterSlot: clusterSlot.toString(),
      accounts: {
        registry: accountSummary(registryDecoded.pubkey, registryDecoded.account),
        feedConfig: accountSummary(
          feedConfigDecoded.pubkey,
          feedConfigDecoded.account,
        ),
        sourcingPlan: accountSummary(
          sourcingPlanDecoded.pubkey,
          sourcingPlanDecoded.account,
        ),
        oracleAdmission: oracleAdmissionAccountSummary,
      },
      derived: {
        oracleAdmissionPda: derivedAdmission.toBase58(),
        configuredOracleAdmission: args.config.oracleAdmission,
        fetchedOracleAdmission: oracleAdmission.toBase58(),
        liveRegistryEpoch: registryHeader.registryEpoch.toString(),
        liveFeedConfigRevision: feedConfigHeader.feedConfigRevision.toString(),
        liveSourcingPlanHash: bytesHex(sourcingPlanHeader.planHash),
        currentOracleAdmissionRevision: currentOracleAdmissionRevision.toString(),
        expectedNewOracleAdmissionRevision: expectedNewRevision.toString(),
        currentOracleAdmissionStatus,
      },
      headers: {
        registry: jsonSafe(registryHeader),
        feedConfig: jsonSafe(feedConfigHeader),
        sourcingPlan: jsonSafe(sourcingPlanHeader),
        oracleAdmission: jsonSafe(oracleAdmissionHeader),
      },
      boundInstructionValues: {
        feedId: args.expected.feedId,
        expectedRegistryEpoch: registryHeader.registryEpoch.toString(),
        expectedFeedConfigRevision:
          feedConfigHeader.feedConfigRevision.toString(),
        expectedSourcingPlanHash: bytesHex(sourcingPlanHeader.planHash),
        expectedPrevRevision: currentOracleAdmissionRevision.toString(),
        expectedNewRevision: expectedNewRevision.toString(),
        anchorPolicyHash: args.expected.anchorPolicyHash,
        oracleParityReportHash: args.expected.oracleParityReportHash,
        oracleParityProofHash: args.expected.oracleParityProofHash,
        tierAEvidenceBundleHash: args.expected.tierAEvidenceBundleHash,
        signerPubkeyHash: args.expected.signerPubkeyHash,
        reportSlot: args.expected.reportSlot.toString(),
        status: "active",
      },
      validation: {
        mismatchReasons,
        structuralMismatchReasons,
        tierMismatchReasons,
        expectedBindingMismatchReasons,
        oracleAdmissionMismatchReasons,
        liveRegistryFeedConfigAndSourcingPlanStructuralStateBound,
        liveRegistryFeedConfigAndSourcingPlanTierABound,
        liveRegistryFeedConfigAndSourcingPlanExpectedBindingsMatch,
        liveRegistryFeedConfigAndSourcingPlanBound,
        oracleAdmissionRevisionBound,
      },
    },
  };
}

async function main(): Promise<void> {
  const templateReport = await loadJson(
    ORACLE_ADMISSION_PRODUCTION_INPUTS_TEMPLATE_REPORT,
  );
  requireSchema(
    templateReport.json,
    "mimir-oracle-admission-production-inputs-template-v1",
    "oracleAdmissionProductionInputsTemplate",
  );
  requireHashDomain(
    templateReport.json,
    "MIMIR_ORACLE_ADMISSION_PRODUCTION_INPUTS_TEMPLATE_V1",
    "oracleAdmissionProductionInputsTemplate",
  );
  requireNoMutationSafety(
    templateReport.json,
    "oracleAdmissionProductionInputsTemplate",
  );
  const templatePayload = asRecord(
    templateReport.json.payload,
    "oracleAdmissionProductionInputsTemplate: missing payload",
  );
  const oracleAdmissionInputTemplateHash = assertHex64(
    templateReport.json.oracleAdmissionInputTemplateHash,
    "oracleAdmissionProductionInputsTemplate: invalid template hash",
  );
  if (
    oracleAdmissionInputTemplateHash !==
    domainSeparatedHash(
      "MIMIR_ORACLE_ADMISSION_PRODUCTION_INPUTS_TEMPLATE_V1",
      templatePayload,
    )
  ) {
    fail("oracleAdmissionProductionInputsTemplate: template hash mismatch");
  }
  const templateSummary = asRecord(
    templatePayload.summary,
    "oracleAdmissionProductionInputsTemplate: missing summary",
  );
  const instructionTemplate = asRecord(
    templatePayload.oracleAdmissionInstructionTemplate,
    "oracleAdmissionProductionInputsTemplate: missing instruction template",
  );
  const oracleAdmissionRequestTemplateHash = assertHex64(
    templateSummary.oracleAdmissionRequestTemplateHash,
    "oracleAdmissionProductionInputsTemplate: invalid request hash",
  );
  const oracleAdmissionBoundaryPolicyHash = assertHex64(
    templateSummary.oracleAdmissionBoundaryPolicyHash,
    "oracleAdmissionProductionInputsTemplate: invalid boundary hash",
  );
  if (
    asBool(
      templateSummary.oracleAdmissionProductionInputTemplateComplete,
      "oracleAdmissionProductionInputsTemplate: invalid completion flag",
    ) !== true ||
    asBool(
      templateSummary.oracleAdmissionInputsReducedToMimirHashes,
      "oracleAdmissionProductionInputsTemplate: invalid hash handoff flag",
    ) !== true ||
    templateSummary.productionReady !== false ||
    templateSummary.pythSwitchboardLazerOnchainDependency !== false
  ) {
    fail("oracleAdmissionProductionInputsTemplate: invalid summary");
  }

  const expected = {
    feedId: assertHex64(instructionTemplate.feedId, "instruction: invalid feed id"),
    anchorPolicyHash: assertHex64(
      instructionTemplate.anchorPolicyHash,
      "instruction: invalid anchor policy hash",
    ),
    oracleParityReportHash: assertHex64(
      instructionTemplate.oracleParityReportHash,
      "instruction: invalid report hash",
    ),
    oracleParityProofHash: assertHex64(
      instructionTemplate.oracleParityProofHash,
      "instruction: invalid proof hash",
    ),
    tierAEvidenceBundleHash: assertHex64(
      instructionTemplate.tierAEvidenceBundleHash,
      "instruction: invalid TierA bundle hash",
    ),
    signerPubkeyHash: assertHex64(
      instructionTemplate.signerPubkeyHash,
      "instruction: invalid signer hash",
    ),
    reportSlot: parseDecimalSlot(instructionTemplate.reportSlot, "instruction: report slot"),
  };
  const liveStateConfig = await loadOptionalLiveStateConfig(LIVE_STATE_CONFIG_JSON);
  const liveRpcConfigured = LIVE_RPC_URL != null && LIVE_RPC_URL.trim().length > 0;
  const shouldFetch = liveStateConfig.config != null && liveRpcConfigured;
  const boundaryPolicy = liveStateBoundaryPolicy();
  const liveStateBoundaryPolicyHash = domainSeparatedHash(
    LIVE_STATE_BOUNDARY_POLICY_HASH_DOMAIN,
    boundaryPolicy,
  );

  const derivedOracleAdmission =
    liveStateConfig.config == null
      ? null
      : derivedOracleAdmissionPda({
          config: liveStateConfig.config,
          feedId: expected.feedId,
          oracleParityReportHash: expected.oracleParityReportHash,
        }).toBase58();
  const liveStateAcquisitionBlueprint = {
    cluster: liveStateConfig.config?.cluster ?? null,
    programId: liveStateConfig.config?.programId ?? null,
    registry: liveStateConfig.config?.registry ?? null,
    feedConfig: liveStateConfig.config?.feedConfig ?? null,
    sourcingPlan: liveStateConfig.config?.sourcingPlan ?? null,
    oracleAdmission:
      liveStateConfig.config?.oracleAdmission ?? derivedOracleAdmission,
    commitment: liveStateConfig.config?.commitment ?? "confirmed",
    deriveOracleAdmissionWhenMissing: true,
    expectedOwnerProgramId: liveStateConfig.config?.programId ?? null,
    expectedBindings: {
      ...expected,
      reportSlot: expected.reportSlot.toString(),
      status: "active",
    },
    requiredAccountGuards: {
      requireOwnerMatch: true,
      requireRegistryActive: true,
      requireFeedConfigTierA: true,
      requireFeedConfigActiveOrSafetyOnly: true,
      requireSourcingPlanActive: true,
      requireSourcingPlanTierA: true,
      requireRegistryFeedConfigEpochMatch: true,
      requireFeedConfigDefaultSourcingPlanMatch: true,
      requireFeedConfigPlanSourceSetHashMatch: true,
      requireAnchorPolicyHashMatch: true,
      requireNonzeroSourcingPlanHash: true,
    },
  };
  const liveStateAcquisitionRequest = {
    oracleAdmissionProductionInputsTemplateReportPath: templateReport.path,
    oracleAdmissionProductionInputsTemplateReportSha256: templateReport.sha256,
    oracleAdmissionProductionInputTemplateHash: oracleAdmissionInputTemplateHash,
    oracleAdmissionRequestTemplateHash,
    oracleAdmissionBoundaryPolicyHash,
    liveStateConfigPath: LIVE_STATE_CONFIG_JSON,
    liveStateConfigSha256: liveStateConfig.sha256,
    liveRpcConfigured,
    liveStateBoundaryPolicyHash,
    liveStateConfigJsonEnv: "MIMIR_ORACLE_ADMISSION_LIVE_STATE_CONFIG_JSON",
    liveRpcUrlEnv: "MIMIR_ORACLE_ADMISSION_LIVE_RPC_URL",
    command:
      "NO_DNA=1 MIMIR_ORACLE_ADMISSION_LIVE_STATE_CONFIG_JSON=<path> MIMIR_ORACLE_ADMISSION_LIVE_RPC_URL=<read-only-rpc> npm run evidence:oracle-admission-live-state-acquisition",
    liveStateConfigJsonTemplate: {
      cluster: "mainnet-beta",
      programId: "<mimir-program-id-base58>",
      registry: "<oracle-registry-public-key>",
      feedConfig: "<feed-config-public-key>",
      sourcingPlan: "<sourcing-plan-public-key>",
      oracleAdmission: "<oracle-admission-public-key-or-null>",
      commitment: "confirmed",
    },
    liveStateAcquisitionBlueprint,
    requiredOffchainOnly: true,
    loadsKeypair: false,
    signsTransactions: false,
    sendsTransactions: false,
    extendsProgramData: false,
    deploysProgram: false,
    createsOnchainProviderParser: false,
    parsesExternalProviderAccountsOnchain: false,
    requiresExternalProviderAccountsOnchain: false,
    invokesExternalProviderCpi: false,
    onchainSignatureVerifierRequired: false,
    onchainProviderAccountRequired: false,
    onchainProviderCpiRequired: false,
    onchainExternalOracleDependency: false,
    pythSwitchboardLazerOnchainDependency: false,
    externalProviderProgramLinkedInMimirProgram: false,
  };
  const liveStateAcquisitionRequestHash = domainSeparatedHash(
    LIVE_STATE_REQUEST_HASH_DOMAIN,
    liveStateAcquisitionRequest,
  );

  let liveResult: Record<string, unknown> | null = null;
  let liveRegistryFeedConfigAndSourcingPlanStructuralStateBound = false;
  let liveRegistryFeedConfigAndSourcingPlanTierABound = false;
  let liveRegistryFeedConfigAndSourcingPlanExpectedBindingsMatch = false;
  let liveRegistryFeedConfigAndSourcingPlanBound = false;
  let oracleAdmissionRevisionBound = false;
  let resolvedLiveCluster: "mainnet-beta" | null = null;
  let resolvedLiveGenesisHash: string | null = null;
  if (shouldFetch) {
    const config = liveStateConfig.config;
    if (config == null) fail("live-state config missing");
    if (LIVE_RPC_URL == null) fail("live-state RPC missing");
    const fetched = await fetchLiveState({
      config,
      rpcUrl: LIVE_RPC_URL,
      expected,
    });
    liveResult = fetched.liveResult;
    liveRegistryFeedConfigAndSourcingPlanStructuralStateBound =
      fetched.liveRegistryFeedConfigAndSourcingPlanStructuralStateBound;
    liveRegistryFeedConfigAndSourcingPlanTierABound =
      fetched.liveRegistryFeedConfigAndSourcingPlanTierABound;
    liveRegistryFeedConfigAndSourcingPlanExpectedBindingsMatch =
      fetched.liveRegistryFeedConfigAndSourcingPlanExpectedBindingsMatch;
    liveRegistryFeedConfigAndSourcingPlanBound =
      fetched.liveRegistryFeedConfigAndSourcingPlanBound;
    oracleAdmissionRevisionBound = fetched.oracleAdmissionRevisionBound;
    resolvedLiveCluster = fetched.resolvedCluster;
    resolvedLiveGenesisHash = fetched.resolvedGenesisHash;
  }

  const liveStateAccountsFetched = liveResult != null;
  const liveStateAcquisitionComplete =
    liveStateAccountsFetched &&
    liveRegistryFeedConfigAndSourcingPlanBound &&
    oracleAdmissionRevisionBound;
  const blockingReasons = [
    ...(liveStateConfig.config == null
      ? ["oracle-admission-live-state-config-missing"]
      : []),
    ...(liveRpcConfigured ? [] : ["oracle-admission-live-state-rpc-missing"]),
    ...(liveStateAccountsFetched
      ? []
      : ["oracle-admission-live-state-accounts-not-fetched"]),
    ...(liveRegistryFeedConfigAndSourcingPlanStructuralStateBound
      ? []
      : ["oracle-admission-live-structural-state-not-bound"]),
    ...(liveRegistryFeedConfigAndSourcingPlanTierABound
      ? []
      : ["oracle-admission-live-tier-a-state-not-bound"]),
    ...(liveRegistryFeedConfigAndSourcingPlanExpectedBindingsMatch
      ? []
      : ["oracle-admission-live-expected-bindings-not-matched"]),
    ...(liveRegistryFeedConfigAndSourcingPlanBound
      ? []
      : ["oracle-admission-live-registry-feed-config-sourcing-plan-not-bound"]),
    ...(oracleAdmissionRevisionBound
      ? []
      : ["oracle-admission-revision-not-bound"]),
  ];
  const payload = {
    inputs: {
      oracleAdmissionProductionInputsTemplateReportPath: templateReport.path,
      oracleAdmissionProductionInputsTemplateReportSha256: templateReport.sha256,
      oracleAdmissionProductionInputTemplateHash: oracleAdmissionInputTemplateHash,
      oracleAdmissionRequestTemplateHash,
      oracleAdmissionBoundaryPolicyHash,
      liveStateConfigPath: LIVE_STATE_CONFIG_JSON,
      liveStateConfigSha256: liveStateConfig.sha256,
      liveRpcConfigured,
    },
    liveStateBoundaryPolicy: {
      hashDomain: LIVE_STATE_BOUNDARY_POLICY_HASH_DOMAIN,
      liveStateBoundaryPolicyHash,
      policy: boundaryPolicy,
    },
    liveStateAcquisitionBlueprint,
    liveStateAcquisitionRequest: {
      hashDomain: LIVE_STATE_REQUEST_HASH_DOMAIN,
      liveStateAcquisitionRequestHash,
      request: liveStateAcquisitionRequest,
      status: {
        liveStateAcquisitionPlanComplete: true,
        liveStateConfigProvided: liveStateConfig.config != null,
        liveStateRpcConfigured: liveRpcConfigured,
        liveStateAccountsFetched,
        resolvedLiveCluster,
        resolvedLiveGenesisHash,
        liveRegistryFeedConfigAndSourcingPlanStructuralStateBound,
        liveRegistryFeedConfigAndSourcingPlanTierABound,
        liveRegistryFeedConfigAndSourcingPlanExpectedBindingsMatch,
        liveRegistryFeedConfigAndSourcingPlanBound,
        oracleAdmissionRevisionBound,
        liveStateAcquisitionComplete,
        productionReady: false,
        requiredOffchainOnly: true,
        onchainProviderAccountRequired: false,
        onchainProviderCpiRequired: false,
        onchainSignatureVerifierRequired: false,
        onchainExternalOracleDependency: false,
        pythSwitchboardLazerOnchainDependency: false,
        note:
          "This request binds read-only Mimir registry/feed-config/sourcing-plan/oracle-admission state for UpsertOracleAdmission inputs. It never approves, signs, sends, extends ProgramData, deploys, parses provider accounts on-chain, or adds Pyth/Switchboard/Lazer dependencies.",
      },
    },
    resolvedRpc: {
      expectedCluster: liveStateConfig.config?.cluster ?? null,
      resolvedCluster: resolvedLiveCluster,
      resolvedGenesisHash: resolvedLiveGenesisHash,
      rpcUrl:
        liveStateAccountsFetched && LIVE_RPC_URL != null
          ? redactRpcUrl(LIVE_RPC_URL)
          : null,
    },
    liveResult,
    summary: {
      liveStateAcquisitionPlanComplete: true,
      liveStateAcquisitionRequestHash,
      liveStateBoundaryPolicyHash,
      liveStateConfigProvided: liveStateConfig.config != null,
      liveStateRpcConfigured: liveRpcConfigured,
      liveStateAccountsFetched,
      resolvedLiveCluster,
      resolvedLiveGenesisHash,
      liveRegistryFeedConfigAndSourcingPlanStructuralStateBound,
      liveRegistryFeedConfigAndSourcingPlanTierABound,
      liveRegistryFeedConfigAndSourcingPlanExpectedBindingsMatch,
      liveRegistryFeedConfigAndSourcingPlanBound,
      oracleAdmissionRevisionBound,
      liveStateAcquisitionComplete,
      oracleAdmissionProductionInputTemplateHash: oracleAdmissionInputTemplateHash,
      oracleAdmissionRequestTemplateHash,
      oracleAdmissionBoundaryPolicyHash,
      requiredOffchainOnly: true,
      executesOracleAdmissionUpsert: false,
      createsOnchainProviderParser: false,
      parsesExternalProviderAccountsOnchain: false,
      invokesExternalProviderCpi: false,
      onchainProviderAccountRequired: false,
      onchainProviderCpiRequired: false,
      onchainSignatureVerifierRequired: false,
      onchainExternalOracleDependency: false,
      pythSwitchboardLazerOnchainDependency: false,
      externalProviderProgramLinkedInMimirProgram: false,
      productionReady: false,
      blockingReasons,
    },
    remainingGates: liveStateAcquisitionComplete
      ? [
          "complete live provider account acquisition and reduce provider evidence to Mimir hashes",
          "complete approved production oracle-parity signer attestation verification",
          "execute UpsertOracleAdmission only after post-upgrade readiness on a mainnet-genesis-guarded target",
        ]
      : [
          ...(liveStateConfig.config == null
            ? [
                "provide oracle-admission live-state config JSON for registry, feed-config, sourcing-plan, and optional oracle-admission PDA",
              ]
            : []),
          ...(liveRpcConfigured
            ? []
            : ["fetch the configured accounts through read-only RPC"]),
          ...(liveStateAccountsFetched
            ? []
            : ["fetch the configured accounts through read-only RPC"]),
          ...(liveRegistryFeedConfigAndSourcingPlanStructuralStateBound
            ? []
            : [
                "resolve live registry/feed-config/sourcing-plan structural mismatches, then bind fetched revisions and plan hash",
              ]),
          ...(liveRegistryFeedConfigAndSourcingPlanTierABound
            ? []
            : [
                "promote the selected live feed-config and sourcing-plan to Tier A before OracleAdmission binding",
              ]),
          ...(liveRegistryFeedConfigAndSourcingPlanExpectedBindingsMatch
            ? []
            : [
                "align the selected live feed-id and anchor-policy hash with the current OracleAdmission template bindings",
              ]),
          ...(oracleAdmissionRevisionBound
            ? []
            : [
                "bind the current oracle-admission revision (or zero when missing) for the selected live namespace",
              ]),
        ],
  };
  const report = {
    schema: "mimir-oracle-admission-live-state-acquisition-report-v1",
    mode: shouldFetch
      ? "read-only-oracle-admission-live-state-acquisition"
      : "offline-oracle-admission-live-state-acquisition-plan",
    safety: {
      usesRpc: shouldFetch,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      extendsProgramData: false,
      deploysProgram: false,
      createsOnchainProviderParser: false,
      parsesExternalProviderAccounts: false,
      requiresExternalProviderAccounts: false,
      invokesExternalProviderCpi: false,
      onchainSignatureVerifierRequired: false,
      onchainExternalOracleDependency: false,
      onchainPythSwitchboardLazerDependency: false,
      note:
        "SDK-only oracle-admission live-state acquisition gate. The default report is plan-only; live mode only performs read-only RPC account fetches for Mimir-owned state and never loads keypairs, signs, sends, performs CPI, extends ProgramData, deploys, or adds provider dependencies to mimir-program.",
    },
    hashDomain: HASH_DOMAIN,
    liveStateAcquisitionHash: domainSeparatedHash(HASH_DOMAIN, payload),
    payload,
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, prettyStable(report));
  console.log(`oracle admission live-state acquisition report: ${REPORT_PATH}`);
  console.log(`live-state acquisition hash: ${report.liveStateAcquisitionHash}`);
  console.log(
    `live registry/feed-config/sourcing-plan bound: ${liveRegistryFeedConfigAndSourcingPlanBound}`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
