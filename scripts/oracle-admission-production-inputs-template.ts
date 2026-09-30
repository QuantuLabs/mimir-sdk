import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const REPORT_PATH =
  process.env.MIMIR_ORACLE_ADMISSION_PRODUCTION_INPUTS_TEMPLATE_REPORT ??
  path.join("reports", "oracle-admission-production-inputs-template-latest.json");
const ANCHOR_POLICY_REPORT =
  process.env.MIMIR_ANCHOR_POLICY_REPORT ??
  path.join("reports", "anchor-policy-latest.json");
const ORACLE_PARITY_REPORT =
  process.env.MIMIR_ORACLE_PARITY_REPORT ??
  path.join("reports", "oracle-parity-latest.json");
const ORACLE_PARITY_PRODUCTION_ATTESTATION_REPORT =
  process.env.MIMIR_ORACLE_PARITY_PRODUCTION_ATTESTATION_REPORT ??
  path.join("reports", "oracle-parity-production-attestation-latest.json");
const TIER_A_EVIDENCE_REPORT =
  process.env.MIMIR_TIER_A_EVIDENCE_REPORT ??
  path.join("reports", "tier-a-evidence-latest.json");
const PROVIDER_LIVE_ACQUISITION_REPORT =
  process.env.MIMIR_PROVIDER_ACCOUNT_LIVE_ACQUISITION_REPORT ??
  path.join("reports", "provider-account-live-acquisition-latest.json");
const ONCHAIN_ORACLE_BOUNDARY_REPORT =
  process.env.MIMIR_ONCHAIN_ORACLE_BOUNDARY_REPORT ??
  path.join("reports", "onchain-oracle-boundary-latest.json");
const HASH_DOMAIN = "MIMIR_ORACLE_ADMISSION_PRODUCTION_INPUTS_TEMPLATE_V1";
const ADMISSION_REQUEST_HASH_DOMAIN =
  "MIMIR_ORACLE_ADMISSION_PRODUCTION_REQUEST_TEMPLATE_V1";
const BOUNDARY_POLICY_HASH_DOMAIN =
  "MIMIR_ORACLE_ADMISSION_BOUNDARY_POLICY_V1";

interface LoadedJson {
  path: string;
  text: string;
  sha256: string;
  json: Record<string, unknown>;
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

function prettyStable(value: unknown): string {
  return `${JSON.stringify(stableValue(value), null, 2)}\n`;
}

function domainSeparatedHash(domain: string, value: unknown): string {
  const hasher = createHash("sha256");
  hasher.update(domain, "ascii");
  hasher.update(Buffer.from([0]));
  hasher.update(stableStringify(value), "utf8");
  return hasher.digest("hex");
}

function legacyColonHash(domain: string, value: unknown): string {
  return sha256Hex(`${domain}:${stableStringify(value)}`);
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
    safety.deploysProgram === true
  ) {
    fail(`${label}: unsafe mutation flags`);
  }
}

function requireEvaluationEligible(
  report: Record<string, unknown>,
  label: string,
): void {
  const evaluation = asRecord(report.evaluation, `${label}: missing evaluation`);
  if (
    evaluation.eligible !== true ||
    asArray(evaluation.failures, `${label}: missing failures`).length !== 0
  ) {
    fail(`${label}: not eligible`);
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

function boundaryPolicy(): Record<string, unknown> {
  return {
    onchainAdmissionInput: "mimir-oracle-admission-hashes-and-policy",
    onchainStateScope:
      "mimir-registry-feed-config-sourcing-plan-and-oracle-admission-only",
    liveProviderEvidenceSource: "sdk-offchain-read-only-rpc-only",
    productionSignerEvidenceSource:
      "sdk-offchain-approved-signer-attestation-only",
    providerEvidenceMustBeReducedToMimirHashes: true,
    signerEvidenceMustBeReducedToMimirHashes: true,
    requiresLiveRegistryStateBeforeExecution: true,
    requiresLiveProviderEvidenceBeforeExecution: true,
    requiresApprovedSignerAttestationBeforeExecution: true,
    createsOnchainProviderParser: false,
    parsesExternalProviderAccountsOnchain: false,
    requiresExternalProviderAccountsOnchain: false,
    invokesExternalProviderCpi: false,
    verifiesExternalProviderSignatureOnchain: false,
    onchainSignatureVerifierRequired: false,
    onchainProviderAccountRequired: false,
    onchainProviderCpiRequired: false,
    onchainExternalOracleDependency: false,
    pythSwitchboardLazerOnchainDependency: false,
    externalProviderProgramLinkedInMimirProgram: false,
  };
}

async function main(): Promise<void> {
  const [
    anchorPolicy,
    oracleParity,
    productionAttestation,
    tierA,
    providerLiveAcquisition,
    onchainBoundary,
  ] = await Promise.all([
    loadJson(ANCHOR_POLICY_REPORT),
    loadJson(ORACLE_PARITY_REPORT),
    loadJson(ORACLE_PARITY_PRODUCTION_ATTESTATION_REPORT),
    loadJson(TIER_A_EVIDENCE_REPORT),
    loadJson(PROVIDER_LIVE_ACQUISITION_REPORT),
    loadJson(ONCHAIN_ORACLE_BOUNDARY_REPORT),
  ]);

  requireSchema(anchorPolicy.json, "mimir-anchor-policy-report-v1", "anchorPolicy");
  requireHashDomain(anchorPolicy.json, "MIMIR_ANCHOR_POLICY_V1", "anchorPolicy");
  requireNoMutationSafety(anchorPolicy.json, "anchorPolicy");
  requireEvaluationEligible(anchorPolicy.json, "anchorPolicy");

  requireSchema(oracleParity.json, "mimir-oracle-parity-report-v1", "oracleParity");
  requireHashDomain(
    oracleParity.json,
    "MIMIR_ORACLE_PARITY_REPORT_V1",
    "oracleParity",
  );
  requireNoMutationSafety(oracleParity.json, "oracleParity");
  requireEvaluationEligible(oracleParity.json, "oracleParity");

  requireSchema(
    productionAttestation.json,
    "mimir-oracle-parity-production-attestation-report-v1",
    "oracleParityProductionAttestation",
  );
  requireHashDomain(
    productionAttestation.json,
    "MIMIR_ORACLE_PARITY_PRODUCTION_ATTESTATION_V1",
    "oracleParityProductionAttestation",
  );
  requireNoMutationSafety(
    productionAttestation.json,
    "oracleParityProductionAttestation",
  );

  requireSchema(tierA.json, "mimir-tier-a-evidence-report-v1", "tierA");
  requireNoMutationSafety(tierA.json, "tierA");
  if (tierA.json.bundleHashDomain !== "MIMIR_TIER_A_EVIDENCE_BUNDLE_V1") {
    fail("tierA: invalid bundle hash domain");
  }

  requireSchema(
    providerLiveAcquisition.json,
    "mimir-provider-account-live-acquisition-report-v1",
    "providerLiveAcquisition",
  );
  requireHashDomain(
    providerLiveAcquisition.json,
    "MIMIR_PROVIDER_ACCOUNT_LIVE_ACQUISITION_V1",
    "providerLiveAcquisition",
  );
  requireNoMutationSafety(providerLiveAcquisition.json, "providerLiveAcquisition");

  requireSchema(
    onchainBoundary.json,
    "mimir-onchain-oracle-boundary-report-v1",
    "onchainBoundary",
  );
  requireHashDomain(
    onchainBoundary.json,
    "MIMIR_ONCHAIN_ORACLE_BOUNDARY_V1",
    "onchainBoundary",
  );
  requireNoMutationSafety(onchainBoundary.json, "onchainBoundary");

  const anchorPolicyHash = assertHex64(
    anchorPolicy.json.anchorPolicyHash,
    "anchorPolicy: invalid policy hash",
  );
  const anchorPolicyBody = asRecord(
    anchorPolicy.json.anchorPolicy,
    "anchorPolicy: missing policy",
  );
  const anchorFeedId = assertHex64(anchorPolicyBody.feedId, "anchorPolicy: feed id");
  const anchorProviderProgramId = assertHex64(
    anchorPolicyBody.providerProgramId,
    "anchorPolicy: provider program id",
  );
  const anchorProviderFeedHash = assertHex64(
    anchorPolicyBody.providerFeedHash,
    "anchorPolicy: provider feed hash",
  );
  const anchorEvaluation = asRecord(
    anchorPolicy.json.evaluation,
    "anchorPolicy: missing evaluation",
  );
  if (anchorEvaluation.anchorPolicyHash !== anchorPolicyHash) {
    fail("anchorPolicy: evaluation hash mismatch");
  }

  const oracleReport = asRecord(
    oracleParity.json.report,
    "oracleParity: missing report",
  );
  const oracleEvaluation = asRecord(
    oracleParity.json.evaluation,
    "oracleParity: missing evaluation",
  );
  const oracleAnchorEvaluation = asRecord(
    oracleEvaluation.anchorPolicy,
    "oracleParity: missing anchor policy evaluation",
  );
  const oracleProofEvaluation = asRecord(
    oracleParity.json.proofEvaluation,
    "oracleParity: missing proof evaluation",
  );
  const oracleParityReportHash = assertHex64(
    oracleParity.json.reportHash,
    "oracleParity: invalid report hash",
  );
  const oracleParityProofHash = assertHex64(
    oracleParity.json.proofHash,
    "oracleParity: invalid proof hash",
  );
  const oracleFeedId = assertHex64(oracleReport.feedId, "oracleParity: feed id");
  const oracleReportSlot = asDecimalString(
    oracleReport.reportSlot,
    "oracleParity: report slot",
  );
  const oracleSignerPubkeyHash = assertHex64(
    oracleProofEvaluation.signerPublicKeyDerHash,
    "oracleParity: signer hash",
  );
  if (
    oracleReport.anchorPolicyHash !== anchorPolicyHash ||
    oracleAnchorEvaluation.anchorPolicyHash !== anchorPolicyHash ||
    oracleEvaluation.reportHash !== oracleParityReportHash ||
    oracleProofEvaluation.verified !== true ||
    oracleProofEvaluation.reportHash !== oracleParityReportHash ||
    oracleProofEvaluation.proofHash !== oracleParityProofHash ||
    oracleFeedId !== anchorFeedId
  ) {
    fail("oracleParity: invalid anchor/proof binding");
  }

  const productionPayload = asRecord(
    productionAttestation.json.payload,
    "oracleParityProductionAttestation: missing payload",
  );
  const productionAttestationHash = assertHex64(
    productionAttestation.json.attestationHash,
    "oracleParityProductionAttestation: invalid attestation hash",
  );
  if (
    productionAttestationHash !==
    domainSeparatedHash(
      "MIMIR_ORACLE_PARITY_PRODUCTION_ATTESTATION_V1",
      productionPayload,
    )
  ) {
    fail("oracleParityProductionAttestation: attestation hash mismatch");
  }
  const productionInputs = asRecord(
    productionPayload.inputs,
    "oracleParityProductionAttestation: missing inputs",
  );
  const productionSummary = asRecord(
    productionPayload.summary,
    "oracleParityProductionAttestation: missing summary",
  );
  const signerInputTemplate = asRecord(
    productionPayload.productionSignerInputTemplate,
    "oracleParityProductionAttestation: missing signer input template",
  );
  const signerInputTemplateBody = asRecord(
    signerInputTemplate.template,
    "oracleParityProductionAttestation: missing signer input template body",
  );
  const productionSignerInputTemplateHash = assertHex64(
    signerInputTemplate.productionSignerInputTemplateHash,
    "oracleParityProductionAttestation: invalid signer template hash",
  );
  if (
    signerInputTemplate.hashDomain !==
      "MIMIR_ORACLE_PARITY_PRODUCTION_SIGNER_INPUT_TEMPLATE_V1" ||
    productionSignerInputTemplateHash !==
      domainSeparatedHash(
        "MIMIR_ORACLE_PARITY_PRODUCTION_SIGNER_INPUT_TEMPLATE_V1",
        signerInputTemplateBody,
      ) ||
    productionInputs.oracleParityReportSha256 !== oracleParity.sha256 ||
    productionInputs.oracleParityReportHash !== oracleParityReportHash ||
    productionInputs.oracleParityProofHash !== oracleParityProofHash ||
    productionInputs.fixtureSignerPublicKeyDerHash !== oracleSignerPubkeyHash ||
    productionInputs.providerLiveAcquisitionReportSha256 !==
      providerLiveAcquisition.sha256 ||
    productionSummary.productionSignerInputTemplateComplete !== true ||
    productionSummary.productionOracleParityAttestationComplete !== false ||
    productionSummary.productionSignerApproved !== false ||
    productionSummary.productionSignerAttestationVerified !== false ||
    productionSummary.onchainExternalOracleDependency !== false ||
    productionSummary.pythSwitchboardLazerOnchainDependency !== false
  ) {
    fail("oracleParityProductionAttestation: invalid production binding");
  }
  const productionSignerApprovalRequestHash = assertHex64(
    productionSummary.productionSignerApprovalRequestHash,
    "oracleParityProductionAttestation: invalid signer approval hash",
  );

  const providerPayload = asRecord(
    providerLiveAcquisition.json.payload,
    "providerLiveAcquisition: missing payload",
  );
  const providerLiveAcquisitionHash = assertHex64(
    providerLiveAcquisition.json.acquisitionHash,
    "providerLiveAcquisition: invalid acquisition hash",
  );
  if (
    providerLiveAcquisitionHash !==
    domainSeparatedHash("MIMIR_PROVIDER_ACCOUNT_LIVE_ACQUISITION_V1", providerPayload)
  ) {
    fail("providerLiveAcquisition: acquisition hash mismatch");
  }
  const providerSummary = asRecord(
    providerPayload.summary,
    "providerLiveAcquisition: missing summary",
  );
  const providerRequest = asRecord(
    providerPayload.liveAcquisitionRequest,
    "providerLiveAcquisition: missing request",
  );
  const providerLiveAcquisitionRequestHash = assertHex64(
    providerRequest.liveAcquisitionRequestHash,
    "providerLiveAcquisition: invalid request hash",
  );
  const providerRequestBody = asRecord(
    providerRequest.request,
    "providerLiveAcquisition: missing request body",
  );
  const providerLiveAcquisitionComplete = asBool(
    providerSummary.liveProviderAccountAcquisitionComplete,
    "providerLiveAcquisition: invalid completion flag",
  );
  const providerProductionEvidenceComplete = asBool(
    providerSummary.productionProviderEvidenceComplete,
    "providerLiveAcquisition: invalid production evidence flag",
  );
  if (
    productionInputs.providerLiveAcquisitionHash !== providerLiveAcquisitionHash ||
    productionInputs.providerLiveAcquisitionRequestHash !==
      providerLiveAcquisitionRequestHash ||
    productionInputs.providerLiveAcquisitionComplete !==
      providerLiveAcquisitionComplete ||
    providerProductionEvidenceComplete !== providerLiveAcquisitionComplete ||
    providerSummary.onchainProviderAccountRequired !== false ||
    providerSummary.onchainProviderCpiRequired !== false ||
    providerSummary.onchainProviderSignatureVerifierRequired !== false ||
    providerSummary.pythSwitchboardLazerOnchainDependency !== false
  ) {
    fail("providerLiveAcquisition: invalid production binding");
  }
  const providerLiveExpectedFeedId = assertHex64(
    providerRequestBody.expectedFeedId,
    "providerLiveAcquisition: invalid expected feed id",
  );
  const providerLiveExpectedProviderProgramId = assertHex64(
    providerRequestBody.expectedProviderProgramId,
    "providerLiveAcquisition: invalid expected provider program id",
  );
  const providerLiveResult =
    providerLiveAcquisition.json.payload == null
      ? null
      : (providerLiveAcquisition.json.payload as Record<string, unknown>).liveResult;
  const providerLiveResultRecord =
    providerLiveResult == null
      ? null
      : asRecord(providerLiveResult, "providerLiveAcquisition: invalid live result");
  const providerLiveObservedProviderFeedHash =
    providerLiveResultRecord == null
      ? null
      : assertHex64(
          providerLiveResultRecord.providerFeedHash,
          "providerLiveAcquisition: invalid live provider feed hash",
        );
  const providerLiveObservedAnchorPolicyHash =
    providerLiveResultRecord == null
      ? null
      : assertHex64(
          asRecord(
            providerLiveResultRecord.evaluation,
            "providerLiveAcquisition: missing live evaluation",
          ).anchorPolicyHash,
          "providerLiveAcquisition: invalid live anchor-policy hash",
        );
  const providerLiveFeedIdMatchesAnchorPolicyFeedId =
    providerLiveExpectedFeedId === anchorFeedId;
  const providerLiveProgramIdMatchesAnchorPolicyProviderProgramId =
    providerLiveExpectedProviderProgramId === anchorProviderProgramId;
  const providerLiveProviderFeedHashMatchesAnchorPolicyProviderFeedHash =
    providerLiveObservedProviderFeedHash != null &&
    providerLiveObservedProviderFeedHash === anchorProviderFeedHash;
  const providerLiveObservedAnchorPolicyHashMatchesAnchorPolicyHash =
    providerLiveObservedAnchorPolicyHash != null &&
    providerLiveObservedAnchorPolicyHash === anchorPolicyHash;
  const providerLiveAcquisitionBoundToOracleAdmissionInputs =
    providerLiveAcquisitionComplete &&
    providerLiveFeedIdMatchesAnchorPolicyFeedId &&
    providerLiveProgramIdMatchesAnchorPolicyProviderProgramId &&
    providerLiveProviderFeedHashMatchesAnchorPolicyProviderFeedHash &&
    providerLiveObservedAnchorPolicyHashMatchesAnchorPolicyHash;

  const tierAPayload = asRecord(tierA.json.payload, "tierA: missing payload");
  const tierAHashes = asRecord(tierAPayload.hashes, "tierA: missing hashes");
  const tierASummary = asRecord(tierAPayload.summary, "tierA: missing summary");
  const tierABoundary = asRecord(
    tierAPayload.onchainOracleBoundary,
    "tierA: missing on-chain boundary",
  );
  const tierABundleHash = assertHex64(tierA.json.bundleHash, "tierA: bundle hash");
  if (
    tierABundleHash !==
      domainSeparatedHash("MIMIR_TIER_A_EVIDENCE_BUNDLE_V1", tierAPayload) ||
    asBool(tierAPayload.eligible, "tierA: eligible") !== true ||
    tierASummary.feedId !== oracleFeedId ||
    tierAHashes.anchorPolicyHash !== anchorPolicyHash ||
    tierAHashes.oracleParityReportHash !== oracleParityReportHash ||
    tierABoundary.verified !== true ||
    tierABoundary.onchainExternalOracleDependency !== false ||
    tierABoundary.providerAdaptersLinkedOnchain !== false ||
    tierABoundary.admissionModel !==
      "committed-anchor-policy-and-oracle-parity-hashes"
  ) {
    fail("tierA: invalid admission binding");
  }

  const boundaryHash = assertHex64(
    onchainBoundary.json.reportHash,
    "onchainBoundary: invalid report hash",
  );
  const { reportHash: _reportHash, ...boundaryWithoutHash } = onchainBoundary.json;
  const boundaryScan = asRecord(onchainBoundary.json.scan, "onchainBoundary: scan");
  const boundaryProgram = asRecord(
    onchainBoundary.json.program,
    "onchainBoundary: program",
  );
  const deniedMarkers = asArray(
    onchainBoundary.json.deniedMarkers,
    "onchainBoundary: denied markers",
  ).map((entry, index) =>
    asRecord(entry, `onchainBoundary: invalid denied marker ${index}`),
  );
  const deniedMarkerNames = deniedMarkers.map((entry, index) =>
    asString(entry.name, `onchainBoundary: invalid marker name ${index}`),
  );
  if (
    boundaryHash !==
      legacyColonHash("MIMIR_ONCHAIN_ORACLE_BOUNDARY_V1", boundaryWithoutHash) ||
    tierAHashes.onchainOracleBoundaryReportHash !== boundaryHash ||
    onchainBoundary.json.onchainExternalOracleDependency !== false ||
    boundaryScan.matchCount !== 0 ||
    asInteger(boundaryProgram.scannedFileCount, "onchainBoundary: scanned count") !==
      13 ||
    stableStringify(deniedMarkerNames) !==
      stableStringify(["pyth", "switchboard", "lazer"])
  ) {
    fail("onchainBoundary: invalid boundary binding");
  }

  const policy = boundaryPolicy();
  const boundaryPolicyHash = domainSeparatedHash(
    BOUNDARY_POLICY_HASH_DOMAIN,
    policy,
  );
  const oracleAdmissionInstructionTemplate = {
    feedId: oracleFeedId,
    expectedRegistryEpoch: "<decimal-registry-epoch-from-live-registry>",
    expectedFeedConfigRevision:
      "<decimal-feed-config-revision-from-live-feed-config>",
    expectedSourcingPlanHash: "<hex-32-byte-live-sourcing-plan-hash>",
    anchorPolicyHash,
    oracleParityReportHash,
    oracleParityProofHash,
    tierAEvidenceBundleHash: tierABundleHash,
    signerPubkeyHash: oracleSignerPubkeyHash,
    reportSlot: oracleReportSlot,
    validUntilSlot:
      "<decimal-live-valid-until-slot-after-provider-signer-attestation>",
    expectedPrevRevision: "<decimal-current-oracle-admission-revision-or-0>",
    expectedNewRevision: "<decimal-next-oracle-admission-revision>",
    status: "active",
  };
  const oracleAdmissionRequestTemplate = {
    hashDomain: ADMISSION_REQUEST_HASH_DOMAIN,
    request: {
      instruction: "UpsertOracleAdmission",
      instructionTemplate: oracleAdmissionInstructionTemplate,
      pdaTemplate: {
        account: "OracleAdmission",
        seeds: [
          "oracle_admission",
          "feed_id",
          "oracle_parity_report_hash",
        ],
        seedValues: {
          feedId: oracleFeedId,
          oracleParityReportHash,
        },
      },
      liveStatePrerequisites: {
        registryEpoch: "<read-only-live-registry.registry_epoch>",
        feedConfigRevision:
          "<read-only-live-feed-config.feed_config_revision>",
        sourcingPlanHash: "<read-only-live-sourcing-plan.plan_hash>",
        currentOracleAdmissionRevision:
          "<read-only-live-oracle-admission.revision-or-0-if-missing>",
      },
      requiredHashes: {
        anchorPolicyHash,
        oracleParityReportHash,
        oracleParityProofHash,
        tierAEvidenceBundleHash: tierABundleHash,
        productionSignerInputTemplateHash,
        productionSignerApprovalRequestHash,
        providerLiveAcquisitionHash,
        providerLiveAcquisitionRequestHash,
        productionAttestationHash,
        onchainOracleBoundaryHash: boundaryHash,
      },
      boundaryPolicyHash,
      productionReadyPreconditions: {
        liveProviderAccountAcquisitionComplete: providerLiveAcquisitionComplete,
        productionOracleParityAttestationComplete: false,
        liveRegistryFeedConfigAndSourcingPlanBound: false,
        approvedClusterExecutionComplete: false,
      },
      requiredOffchainOnly: true,
    },
  };
  const oracleAdmissionRequestTemplateHash = domainSeparatedHash(
    ADMISSION_REQUEST_HASH_DOMAIN,
    oracleAdmissionRequestTemplate.request,
  );
  const payload = {
    inputs: {
      anchorPolicyReportPath: anchorPolicy.path,
      anchorPolicyReportSha256: anchorPolicy.sha256,
      anchorPolicyHash,
      oracleParityReportPath: oracleParity.path,
      oracleParityReportSha256: oracleParity.sha256,
      oracleParityReportHash,
      oracleParityProofHash,
      oracleParityProofSignerPubkeyHash: oracleSignerPubkeyHash,
      oracleParityProductionAttestationReportPath: productionAttestation.path,
      oracleParityProductionAttestationReportSha256: productionAttestation.sha256,
      oracleParityProductionAttestationHash: productionAttestationHash,
      productionSignerInputTemplateHash,
      productionSignerApprovalRequestHash,
      tierAEvidenceReportPath: tierA.path,
      tierAEvidenceReportSha256: tierA.sha256,
      tierAEvidenceBundleHash: tierABundleHash,
      providerLiveAcquisitionReportPath: providerLiveAcquisition.path,
      providerLiveAcquisitionReportSha256: providerLiveAcquisition.sha256,
      providerLiveAcquisitionHash,
      providerLiveAcquisitionRequestHash,
      onchainOracleBoundaryReportPath: onchainBoundary.path,
      onchainOracleBoundaryReportSha256: onchainBoundary.sha256,
      onchainOracleBoundaryHash: boundaryHash,
    },
    boundaryPolicy: {
      hashDomain: BOUNDARY_POLICY_HASH_DOMAIN,
      boundaryPolicyHash,
      policy,
    },
    oracleAdmissionRequestTemplate: {
      ...oracleAdmissionRequestTemplate,
      oracleAdmissionRequestTemplateHash,
    },
    oracleAdmissionInstructionTemplate,
    admissionStatusEncoding: {
      active: 1,
      status: "active",
      statusSource: "OracleAdmissionStatus.Active",
    },
    summary: {
      oracleAdmissionProductionInputTemplateComplete: true,
      oracleAdmissionInputsReducedToMimirHashes: true,
      oracleAdmissionRequestTemplateHash,
      oracleAdmissionBoundaryPolicyHash: boundaryPolicyHash,
      anchorPolicyHash,
      oracleParityReportHash,
      oracleParityProofHash,
      tierAEvidenceBundleHash: tierABundleHash,
      oracleParityProofSignerPubkeyHash: oracleSignerPubkeyHash,
      productionSignerInputTemplateHash,
      productionSignerInputTemplateComplete: true,
      productionSignerApprovalRequestHash,
      productionOracleParityAttestationComplete: false,
      providerLiveAcquisitionHash,
      providerLiveAcquisitionRequestHash,
      liveProviderAccountAcquisitionComplete: providerLiveAcquisitionComplete,
      providerLiveExpectedFeedId,
      providerLiveExpectedProviderProgramId,
      providerLiveObservedProviderFeedHash,
      providerLiveObservedAnchorPolicyHash,
      providerLiveFeedIdMatchesAnchorPolicyFeedId,
      providerLiveProgramIdMatchesAnchorPolicyProviderProgramId,
      providerLiveProviderFeedHashMatchesAnchorPolicyProviderFeedHash,
      providerLiveObservedAnchorPolicyHashMatchesAnchorPolicyHash,
      providerLiveAcquisitionBoundToOracleAdmissionInputs,
      liveProviderEvidenceMustBeReducedToMimirHashes: true,
      onchainOracleBoundaryHash: boundaryHash,
      onchainExternalOracleDependency: false,
      onchainProviderAccountRequired: false,
      onchainProviderCpiRequired: false,
      onchainProviderParserRequired: false,
      onchainSignatureVerifierRequired: false,
      pythSwitchboardLazerOnchainDependency: false,
      externalProviderProgramLinkedInMimirProgram: false,
      createsOnchainProviderParser: false,
      parsesExternalProviderAccountsOnchain: false,
      invokesExternalProviderCpi: false,
      productionReady: false,
    },
    remainingGates: [
      "bind read-only live registry epoch, feed-config revision, sourcing-plan hash, and current oracle-admission revision",
      ...(providerLiveAcquisitionComplete
        ? []
        : [
            "complete live provider account acquisition and reduce provider evidence to Mimir hashes",
          ]),
      ...(providerLiveAcquisitionBoundToOracleAdmissionInputs
        ? []
        : [
            "bind live provider acquisition to the same feed id/provider program/provider feed hash chain as the selected anchor-policy/oracle-parity inputs",
          ]),
      "complete approved production oracle-parity signer attestation verification",
      "execute UpsertOracleAdmission only after mainnet post-upgrade readiness",
    ],
  };
  const report = {
    schema: "mimir-oracle-admission-production-inputs-template-v1",
    mode: "offline-oracle-admission-production-input-contract",
    safety: {
      usesRpc: false,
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
        "Builds the off-chain input contract for OracleAdmission from checked local Mimir hashes only. It does not fetch accounts, load keypairs, sign, send, extend ProgramData, deploy, parse provider accounts on-chain, perform CPI, or add Pyth/Switchboard/Lazer dependencies.",
    },
    hashDomain: HASH_DOMAIN,
    oracleAdmissionInputTemplateHash: domainSeparatedHash(HASH_DOMAIN, payload),
    payload,
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, prettyStable(report));
  console.log(`oracle admission production inputs template: ${REPORT_PATH}`);
  console.log(
    `oracle admission input template hash: ${report.oracleAdmissionInputTemplateHash}`,
  );
  console.log("oracle admission production input template complete: true");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
