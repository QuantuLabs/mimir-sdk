import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN,
  stringifyOracleParityReport,
  verifyTierAOracleParityProof,
} from "../src/index.js";

const REPORT_PATH =
  process.env.MIMIR_ORACLE_PARITY_PRODUCTION_ATTESTATION_REPORT ??
  path.join("reports", "oracle-parity-production-attestation-latest.json");
const ORACLE_PARITY_REPORT =
  process.env.MIMIR_ORACLE_PARITY_REPORT ??
  path.join("reports", "oracle-parity-latest.json");
const PROVIDER_LIVE_ACQUISITION_REPORT =
  process.env.MIMIR_PROVIDER_ACCOUNT_LIVE_ACQUISITION_REPORT ??
  path.join("reports", "provider-account-live-acquisition-latest.json");
const ATTESTATION_JSON =
  process.env.MIMIR_ORACLE_PARITY_PRODUCTION_ATTESTATION_JSON ?? null;
const APPROVED_SIGNERS_JSON =
  process.env.MIMIR_ORACLE_PARITY_APPROVED_SIGNERS_JSON ?? null;
const HASH_DOMAIN = "MIMIR_ORACLE_PARITY_PRODUCTION_ATTESTATION_V1";
const SIGNER_APPROVAL_REQUEST_HASH_DOMAIN =
  "MIMIR_ORACLE_PARITY_PRODUCTION_SIGNER_APPROVAL_REQUEST_V1";
const SIGNER_APPROVAL_BOUNDARY_POLICY_HASH_DOMAIN =
  "MIMIR_ORACLE_PARITY_SIGNER_APPROVAL_BOUNDARY_POLICY_V1";
const SIGNER_INPUT_TEMPLATE_HASH_DOMAIN =
  "MIMIR_ORACLE_PARITY_PRODUCTION_SIGNER_INPUT_TEMPLATE_V1";

interface LoadedJson {
  path: string;
  text: string;
  sha256: string;
  json: Record<string, unknown>;
}

interface ProductionAttestationConfig {
  signerPublicKeyDer: string;
  attestationDeclaredSignerPublicKeyDerHash: string | null;
  signature: string;
  signatureAlgorithm: "ed25519";
  messageDomain: string;
  clockSlot: string;
  maxProofAgeSlots: string;
}

interface ApprovedSignersConfig {
  approvalSetId: string;
  approvalAuthority: string;
  approvedSignerPublicKeyDerHashes: string[];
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

function sha256Bytes(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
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

function asDecimalString(value: unknown, label: string): string {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value < 0) fail(label);
    return String(value);
  }
  const text = asString(value, label);
  if (!/^[0-9]+$/.test(text)) fail(label);
  return text;
}

function assertHex(value: unknown, bytes: number, label: string): string {
  const text = asString(value, label);
  const expectedLength = bytes * 2;
  if (text.length !== expectedLength || !/^[0-9a-f]+$/.test(text)) fail(label);
  return text;
}

function assertHex64(value: unknown, label: string): string {
  return assertHex(value, 32, label);
}

function assertSignature(value: unknown, label: string): string {
  return assertHex(value, 64, label);
}

function assertDer(value: unknown, label: string): string {
  const text = asString(value, label);
  if (
    text.length < 2 ||
    text.length > 256 ||
    text.length % 2 !== 0 ||
    !/^[0-9a-f]+$/.test(text)
  ) {
    fail(label);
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

async function loadOptionalAttestationConfig(
  pathname: string | null,
): Promise<{ sha256: string | null; config: ProductionAttestationConfig | null }> {
  if (pathname == null) return { sha256: null, config: null };
  const loaded = await loadJson(pathname);
  const algorithm = loaded.json.signatureAlgorithm ?? "ed25519";
  if (algorithm !== "ed25519") {
    fail("attestation config: invalid signature algorithm");
  }
  const messageDomain =
    loaded.json.messageDomain ?? TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN;
  if (messageDomain !== TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN) {
    fail("attestation config: invalid message domain");
  }
  return {
    sha256: loaded.sha256,
    config: {
      signerPublicKeyDer: assertDer(
        loaded.json.signerPublicKeyDer,
        "attestation config: invalid signer public key DER",
      ),
      attestationDeclaredSignerPublicKeyDerHash:
        loaded.json.approvedSignerPublicKeyDerHash == null
          ? null
          : assertHex64(
              loaded.json.approvedSignerPublicKeyDerHash,
              "attestation config: invalid approved signer hash",
            ),
      signature: assertSignature(
        loaded.json.signature,
        "attestation config: invalid signature",
      ),
      signatureAlgorithm: "ed25519",
      messageDomain,
      clockSlot: asDecimalString(
        loaded.json.clockSlot,
        "attestation config: invalid clock slot",
      ),
      maxProofAgeSlots: asDecimalString(
        loaded.json.maxProofAgeSlots,
        "attestation config: invalid max proof age",
      ),
    },
  };
}

async function loadOptionalApprovedSignersConfig(
  pathname: string | null,
): Promise<{ sha256: string | null; config: ApprovedSignersConfig | null }> {
  if (pathname == null) return { sha256: null, config: null };
  const loaded = await loadJson(pathname);
  const hashesValue = loaded.json.approvedSignerPublicKeyDerHashes;
  if (!Array.isArray(hashesValue) || hashesValue.length === 0) {
    fail("approved signers config: invalid signer hash list");
  }
  const seen = new Set<string>();
  const approvedSignerPublicKeyDerHashes = hashesValue.map((entry, index) => {
    const hash = assertHex64(
      entry,
      `approved signers config: invalid signer hash ${index}`,
    );
    if (seen.has(hash)) fail("approved signers config: duplicate signer hash");
    seen.add(hash);
    return hash;
  });
  const approvalSetId = asString(
    loaded.json.approvalSetId,
    "approved signers config: invalid approval set id",
  );
  if (
    approvalSetId.length === 0 ||
    approvalSetId.length > 128 ||
    !/^[\x20-\x7e]+$/.test(approvalSetId)
  ) {
    fail("approved signers config: invalid approval set id");
  }
  const approvalAuthority = asString(
    loaded.json.approvalAuthority,
    "approved signers config: invalid approval authority",
  );
  if (
    approvalAuthority.length === 0 ||
    approvalAuthority.length > 128 ||
    !/^[\x20-\x7e]+$/.test(approvalAuthority)
  ) {
    fail("approved signers config: invalid approval authority");
  }
  return {
    sha256: loaded.sha256,
    config: {
      approvalSetId,
      approvalAuthority,
      approvedSignerPublicKeyDerHashes,
    },
  };
}

function requireOracleParityReport(report: Record<string, unknown>): {
  reportHash: string;
  feedId: string;
  reportSlot: string;
  proofHash: string;
  fixtureSignerPublicKeyDerHash: string;
} {
  if (
    report.schema !== "mimir-oracle-parity-report-v1" ||
    report.hashDomain !== "MIMIR_ORACLE_PARITY_REPORT_V1" ||
    asRecord(report.evaluation, "oracle parity: missing evaluation").eligible !==
      true ||
    asRecord(report.proofEvaluation, "oracle parity: missing proof evaluation")
      .verified !== true
  ) {
    fail("oracle parity: invalid checked report");
  }
  requireNoMutationSafety(report, "oracle parity");
  const parityReport = asRecord(report.report, "oracle parity: missing report");
  const proofEvaluation = asRecord(
    report.proofEvaluation,
    "oracle parity: missing proof evaluation",
  );
  return {
    reportHash: assertHex64(report.reportHash, "oracle parity: invalid report hash"),
    feedId: assertHex64(parityReport.feedId, "oracle parity: invalid feed id"),
    reportSlot: asDecimalString(
      parityReport.reportSlot,
      "oracle parity: invalid report slot",
    ),
    proofHash: assertHex64(report.proofHash, "oracle parity: invalid proof hash"),
    fixtureSignerPublicKeyDerHash: assertHex64(
      proofEvaluation.signerPublicKeyDerHash,
      "oracle parity: invalid fixture signer hash",
    ),
  };
}

function requireProviderLiveReport(report: Record<string, unknown>): {
  acquisitionHash: string;
  liveAcquisitionRequestHash: string;
  liveProviderAccountAcquisitionComplete: boolean;
} {
  if (
    report.schema !== "mimir-provider-account-live-acquisition-report-v1" ||
    report.hashDomain !== "MIMIR_PROVIDER_ACCOUNT_LIVE_ACQUISITION_V1"
  ) {
    fail("provider live acquisition: invalid report");
  }
  requireNoMutationSafety(report, "provider live acquisition");
  const payload = asRecord(
    report.payload,
    "provider live acquisition: missing payload",
  );
  const summary = asRecord(
    payload.summary,
    "provider live acquisition: missing summary",
  );
  const request = asRecord(
    payload.liveAcquisitionRequest,
    "provider live acquisition: missing request",
  );
  return {
    acquisitionHash: assertHex64(
      report.acquisitionHash,
      "provider live acquisition: invalid acquisition hash",
    ),
    liveAcquisitionRequestHash: assertHex64(
      request.liveAcquisitionRequestHash,
      "provider live acquisition: invalid request hash",
    ),
    liveProviderAccountAcquisitionComplete: asBool(
      summary.liveProviderAccountAcquisitionComplete,
      "provider live acquisition: invalid completion flag",
    ),
  };
}

function buildSignerApprovalBoundaryPolicy(): Record<string, unknown> {
  return {
    signatureVerificationLocation: "sdk-offchain-only",
    approvedSignerSetSource: "external-approved-signers-json-only",
    attestationInputSource: "external-attestation-json-only",
    onchainAdmissionInput: "mimir-oracle-admission-hashes-and-policy",
    requiredSignatureAlgorithm: "ed25519",
    requiredMessageDomain: TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN,
    liveProviderEvidenceRequiredBeforeCompletion: true,
    providerEvidenceMustBeReducedToMimirHashes: true,
    requiresExternalApprovedSignerSet: true,
    attestationCannotSelfApproveSigner: true,
    verifiesProvidedSignatureOnly: true,
    createsLocalSignature: false,
    loadsSolanaKeypair: false,
    signsSolanaTransaction: false,
    sendsSolanaTransaction: false,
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
    oracleParity,
    providerLiveAcquisition,
    attestationConfig,
    approvedSignersConfig,
  ] =
    await Promise.all([
      loadJson(ORACLE_PARITY_REPORT),
      loadJson(PROVIDER_LIVE_ACQUISITION_REPORT),
      loadOptionalAttestationConfig(ATTESTATION_JSON),
      loadOptionalApprovedSignersConfig(APPROVED_SIGNERS_JSON),
    ]);
  const oracle = requireOracleParityReport(oracleParity.json);
  const providerLive = requireProviderLiveReport(providerLiveAcquisition.json);
  const signerApprovalBoundaryPolicy = buildSignerApprovalBoundaryPolicy();
  const signerApprovalBoundaryPolicyHash = domainSeparatedHash(
    SIGNER_APPROVAL_BOUNDARY_POLICY_HASH_DOMAIN,
    signerApprovalBoundaryPolicy,
  );
  const productionSignerInputTemplateBody = {
    approvedSignersJsonEnv: "MIMIR_ORACLE_PARITY_APPROVED_SIGNERS_JSON",
    attestationJsonEnv: "MIMIR_ORACLE_PARITY_PRODUCTION_ATTESTATION_JSON",
    approvedSignersJsonTemplate: {
      approvalSetId: "<production-oracle-parity-approval-set-id>",
      approvalAuthority: "<governance-or-multisig-authority-reference>",
      approvedSignerPublicKeyDerHashes: [
        "<sha256-ed25519-spki-der-public-key-hex>",
      ],
    },
    attestationJsonTemplate: {
      signerPublicKeyDer: "<ed25519-spki-der-public-key-hex>",
      approvedSignerPublicKeyDerHash:
        "<sha256-ed25519-spki-der-public-key-hex-from-approved-set>",
      signature: "<ed25519-signature-64-byte-hex>",
      signatureAlgorithm: "ed25519",
      messageDomain: TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN,
      clockSlot: "<decimal-current-slot>",
      maxProofAgeSlots: "<decimal-max-proof-age-slots>",
    },
    bindingInputs: {
      oracleParityReportHash: oracle.reportHash,
      oracleParityProofHash: oracle.proofHash,
      feedId: oracle.feedId,
      reportSlot: oracle.reportSlot,
      fixtureSignerPublicKeyDerHash: oracle.fixtureSignerPublicKeyDerHash,
      providerLiveAcquisitionHash: providerLive.acquisitionHash,
      providerLiveAcquisitionRequestHash: providerLive.liveAcquisitionRequestHash,
      providerLiveAcquisitionComplete:
        providerLive.liveProviderAccountAcquisitionComplete,
      signerApprovalBoundaryPolicyHash,
    },
    inputContract: {
      approvedSignersJson: {
        approvalSetId: {
          required: true,
          format: "printable-ascii-stable-id",
        },
        approvalAuthority: {
          required: true,
          format: "printable-ascii-governance-or-multisig-reference",
        },
        approvedSignerPublicKeyDerHashes: {
          required: true,
          minItems: 1,
          itemFormat: "hex-32-byte-sha256-spki-der",
          uniqueItems: true,
        },
      },
      attestationJson: {
        signerPublicKeyDer: {
          required: true,
          format: "hex-ed25519-spki-der",
        },
        approvedSignerPublicKeyDerHash: {
          required: false,
          format: "hex-32-byte-sha256-spki-der-or-null",
        },
        signature: {
          required: true,
          format: "hex-64-byte-ed25519-signature",
        },
        signatureAlgorithm: {
          required: false,
          default: "ed25519",
          allowedValues: ["ed25519"],
        },
        messageDomain: {
          required: false,
          default: TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN,
          allowedValues: [TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN],
        },
        clockSlot: {
          required: true,
          format: "decimal-nonnegative-slot",
        },
        maxProofAgeSlots: {
          required: true,
          format: "decimal-nonnegative-slot-window",
        },
      },
      signerApprovalBoundaryPolicyHash,
      attestationCannotSelfApproveSigner: true,
      liveProviderEvidenceRequiredBeforeCompletion: true,
    },
    safety: {
      createsLocalSignature: false,
      loadsSolanaKeypair: false,
      signsSolanaTransaction: false,
      sendsSolanaTransaction: false,
      onchainSignatureVerifierRequired: false,
      onchainProviderAccountRequired: false,
      onchainProviderCpiRequired: false,
      onchainExternalOracleDependency: false,
      pythSwitchboardLazerOnchainDependency: false,
      externalProviderProgramLinkedInMimirProgram: false,
    },
  };
  const productionSignerInputTemplateHash = domainSeparatedHash(
    SIGNER_INPUT_TEMPLATE_HASH_DOMAIN,
    productionSignerInputTemplateBody,
  );

  let attestationResult: Record<string, unknown> | null = null;
  let productionSignerApproved = false;
  let productionSignerAttestationVerified = false;
  let signerPublicKeyDerHash: string | null = null;
  if (attestationConfig.config != null) {
    const config = attestationConfig.config;
    const signerPublicKeyDer = Buffer.from(config.signerPublicKeyDer, "hex");
    signerPublicKeyDerHash = sha256Bytes(signerPublicKeyDer);
    productionSignerApproved =
      approvedSignersConfig.config?.approvedSignerPublicKeyDerHashes.includes(
        signerPublicKeyDerHash,
      ) === true;
    const proof = {
      reportHash: Buffer.from(oracle.reportHash, "hex"),
      feedId: Buffer.from(oracle.feedId, "hex"),
      reportSlot: BigInt(oracle.reportSlot),
      signerPublicKeyDer,
      signature: Buffer.from(config.signature, "hex"),
      signatureAlgorithm: config.signatureAlgorithm,
      messageDomain: config.messageDomain,
    };
    const verification = verifyTierAOracleParityProof({
      proof,
      expectedReportHash: Buffer.from(oracle.reportHash, "hex"),
      expectedFeedId: Buffer.from(oracle.feedId, "hex"),
      expectedSignerPublicKeyDer: signerPublicKeyDer,
      clockSlot: BigInt(config.clockSlot),
      maxProofAgeSlots: BigInt(config.maxProofAgeSlots),
    });
    productionSignerAttestationVerified = verification.verified;
    attestationResult = {
      signerPublicKeyDerHash,
      attestationDeclaredSignerPublicKeyDerHash:
        config.attestationDeclaredSignerPublicKeyDerHash,
      approvedSignerSetProvided: approvedSignersConfig.config != null,
      approvedSignerSetId: approvedSignersConfig.config?.approvalSetId ?? null,
      approvedSignerAuthority:
        approvedSignersConfig.config?.approvalAuthority ?? null,
      signerApproved: productionSignerApproved,
      signatureAlgorithm: config.signatureAlgorithm,
      messageDomain: config.messageDomain,
      clockSlot: config.clockSlot,
      maxProofAgeSlots: config.maxProofAgeSlots,
      verification,
    };
  }

  const productionOracleParityAttestationComplete =
    providerLive.liveProviderAccountAcquisitionComplete &&
    productionSignerApproved &&
    productionSignerAttestationVerified;
  const productionSignerApprovalRequest = {
    oracleParityReportHash: oracle.reportHash,
    oracleParityProofHash: oracle.proofHash,
    feedId: oracle.feedId,
    reportSlot: oracle.reportSlot,
    fixtureSignerPublicKeyDerHash: oracle.fixtureSignerPublicKeyDerHash,
    providerLiveAcquisitionHash: providerLive.acquisitionHash,
    providerLiveAcquisitionRequestHash: providerLive.liveAcquisitionRequestHash,
    providerLiveAcquisitionComplete:
      providerLive.liveProviderAccountAcquisitionComplete,
    signerApprovalBoundaryPolicyHash,
    productionSignerInputTemplateHash,
    requiredSignatureAlgorithm: "ed25519",
    requiredMessageDomain: TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN,
    attestationJsonEnv: "MIMIR_ORACLE_PARITY_PRODUCTION_ATTESTATION_JSON",
    approvedSignersJsonEnv: "MIMIR_ORACLE_PARITY_APPROVED_SIGNERS_JSON",
    requiresExternalApprovedSignerSet: true,
    attestationCannotSelfApproveSigner: true,
    verifiesProvidedSignatureOnly: true,
    createsLocalSignature: false,
    onchainSignatureVerifierRequired: false,
    onchainProviderAccountRequired: false,
    onchainProviderCpiRequired: false,
    onchainExternalOracleDependency: false,
    pythSwitchboardLazerOnchainDependency: false,
    externalProviderProgramLinkedInMimirProgram: false,
    command:
      "NO_DNA=1 MIMIR_ORACLE_PARITY_APPROVED_SIGNERS_JSON=<approved-signers-json> MIMIR_ORACLE_PARITY_PRODUCTION_ATTESTATION_JSON=<attestation-json> npm run evidence:oracle-parity-production-attestation",
  };
  const productionSignerApprovalRequestHash = domainSeparatedHash(
    SIGNER_APPROVAL_REQUEST_HASH_DOMAIN,
    productionSignerApprovalRequest,
  );
  const blockingReasons = [
    ...(providerLive.liveProviderAccountAcquisitionComplete
      ? []
      : ["live-provider-account-acquisition-incomplete"]),
    ...(approvedSignersConfig.config == null
      ? ["approved-production-signer-set-missing"]
      : []),
    ...(attestationConfig.config == null
      ? ["production-attestation-config-missing"]
      : []),
    ...(productionSignerApproved ? [] : ["production-signer-not-approved"]),
    ...(productionSignerAttestationVerified
      ? []
      : ["production-signer-attestation-unverified"]),
  ];
  const payload = {
    inputs: {
      oracleParityReportPath: oracleParity.path,
      oracleParityReportSha256: oracleParity.sha256,
      oracleParityReportHash: oracle.reportHash,
      oracleParityProofHash: oracle.proofHash,
      fixtureSignerPublicKeyDerHash: oracle.fixtureSignerPublicKeyDerHash,
      providerLiveAcquisitionReportPath: providerLiveAcquisition.path,
      providerLiveAcquisitionReportSha256: providerLiveAcquisition.sha256,
      providerLiveAcquisitionHash: providerLive.acquisitionHash,
      providerLiveAcquisitionRequestHash:
        providerLive.liveAcquisitionRequestHash,
      providerLiveAcquisitionComplete:
        providerLive.liveProviderAccountAcquisitionComplete,
      attestationConfigPath: ATTESTATION_JSON,
      attestationConfigSha256: attestationConfig.sha256,
      approvedSignersConfigPath: APPROVED_SIGNERS_JSON,
      approvedSignersConfigSha256: approvedSignersConfig.sha256,
    },
    signerApprovalBoundaryPolicy: {
      hashDomain: SIGNER_APPROVAL_BOUNDARY_POLICY_HASH_DOMAIN,
      signerApprovalBoundaryPolicyHash,
      policy: signerApprovalBoundaryPolicy,
    },
    productionSignerInputTemplate: {
      hashDomain: SIGNER_INPUT_TEMPLATE_HASH_DOMAIN,
      productionSignerInputTemplateHash,
      template: productionSignerInputTemplateBody,
      status: {
        productionSignerInputTemplateComplete: true,
        createsLocalSignature: false,
        loadsSolanaKeypair: false,
        signsSolanaTransaction: false,
        sendsSolanaTransaction: false,
        onchainSignatureVerifierRequired: false,
        onchainProviderAccountRequired: false,
        onchainProviderCpiRequired: false,
        onchainExternalOracleDependency: false,
        pythSwitchboardLazerOnchainDependency: false,
        externalProviderProgramLinkedInMimirProgram: false,
      },
    },
    requestBlueprint: {
      requiredSignatureAlgorithm: "ed25519",
      requiredMessageDomain: TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN,
      reportHash: oracle.reportHash,
      feedId: oracle.feedId,
      reportSlot: oracle.reportSlot,
      signerApprovalBoundaryPolicyHash,
      productionSignerInputTemplateHash,
      approvedSignersJsonEnv: "MIMIR_ORACLE_PARITY_APPROVED_SIGNERS_JSON",
      attestationJsonEnv: "MIMIR_ORACLE_PARITY_PRODUCTION_ATTESTATION_JSON",
      requiresExternalApprovedSignerSet: true,
      verifiesProvidedSignatureOnly: true,
    },
    productionSignerApprovalRequest: {
      hashDomain: SIGNER_APPROVAL_REQUEST_HASH_DOMAIN,
      productionSignerApprovalRequestHash,
      request: productionSignerApprovalRequest,
      status: {
        productionApprovedSignerSetProvided: approvedSignersConfig.config != null,
        productionApprovedSignerCount:
          approvedSignersConfig.config?.approvedSignerPublicKeyDerHashes.length ?? 0,
        productionAttestationConfigProvided: attestationConfig.config != null,
        productionSignerApproved,
        productionSignerAttestationVerified,
        productionOracleParityAttestationComplete,
        signerApprovalBoundaryPlanComplete: true,
        signerApprovalBoundaryPolicyHash,
        onchainSignatureVerifierRequired: false,
        onchainProviderAccountRequired: false,
        onchainProviderCpiRequired: false,
        onchainExternalOracleDependency: false,
        pythSwitchboardLazerOnchainDependency: false,
        externalProviderProgramLinkedInMimirProgram: false,
        note:
          "This request binds the exact external approved signer set and production attestation inputs. The attestation JSON cannot self-approve its signer, and this script never creates signatures, loads keypairs, signs, sends, performs CPI, or adds provider dependencies on-chain.",
      },
    },
    approvedSignerSet: {
      provided: approvedSignersConfig.config != null,
      approvalSetId: approvedSignersConfig.config?.approvalSetId ?? null,
      approvalAuthority:
        approvedSignersConfig.config?.approvalAuthority ?? null,
      approvedSignerCount:
        approvedSignersConfig.config?.approvedSignerPublicKeyDerHashes.length ?? 0,
      signerPublicKeyDerHash,
    },
    attestationResult,
    summary: {
      attestationPlanComplete: true,
      productionAttestationConfigProvided: attestationConfig.config != null,
      productionSignerInputTemplateComplete: true,
      productionSignerInputTemplateHash,
      productionSignerApprovalRequestHash,
      signerApprovalBoundaryPlanComplete: true,
      signerApprovalBoundaryPolicyHash,
      productionApprovedSignerSetProvided: approvedSignersConfig.config != null,
      productionApprovedSignerCount:
        approvedSignersConfig.config?.approvedSignerPublicKeyDerHashes.length ?? 0,
      productionSignerApproved,
      productionSignerAttestationVerified,
      liveProviderAccountAcquisitionComplete:
        providerLive.liveProviderAccountAcquisitionComplete,
      onchainSignatureVerifierRequired: false,
      onchainProviderAccountRequired: false,
      onchainProviderCpiRequired: false,
      onchainExternalOracleDependency: false,
      pythSwitchboardLazerOnchainDependency: false,
      externalProviderProgramLinkedInMimirProgram: false,
      productionOracleParityAttestationComplete,
      productionReady: productionOracleParityAttestationComplete,
      blockingReasons,
    },
    remainingGates: productionOracleParityAttestationComplete
      ? []
      : [
          "fill the production signer input template with an externally approved signer set",
          "provide approved production oracle-parity signer public key hash",
          "bind the approved signer hash through MIMIR_ORACLE_PARITY_APPROVED_SIGNERS_JSON",
          "provide production Ed25519 attestation signature for the bound parity report",
          ...(providerLive.liveProviderAccountAcquisitionComplete
            ? []
            : [
                "complete live provider acquisition before admitting production parity evidence",
              ]),
        ],
  };
  const report = {
    schema: "mimir-oracle-parity-production-attestation-report-v1",
    mode: "offline-oracle-parity-production-attestation-plan",
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      extendsProgramData: false,
      deploysProgram: false,
      createsLocalEd25519FixtureSignature: false,
      onchainSignatureVerifierRequired: false,
      onchainProviderAccountRequired: false,
      onchainProviderCpiRequired: false,
      onchainExternalOracleDependency: false,
      onchainPythSwitchboardLazerDependency: false,
      externalProviderProgramLinkedInMimirProgram: false,
      note:
        "Verifies a supplied production oracle-parity Ed25519 attestation only. It never creates signatures, loads keypairs, sends transactions, performs CPI, parses provider accounts on-chain, or adds Pyth/Switchboard/Lazer/provider dependencies to mimir-program.",
    },
    hashDomain: HASH_DOMAIN,
    attestationHash: domainSeparatedHash(HASH_DOMAIN, payload),
    payload,
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, stringifyOracleParityReport(report));
  console.log(`oracle parity production attestation report: ${REPORT_PATH}`);
  console.log(`attestation hash: ${report.attestationHash}`);
  console.log(
    `production oracle parity attestation complete: ${productionOracleParityAttestationComplete}`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
