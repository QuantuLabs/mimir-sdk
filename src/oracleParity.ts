import {
  createHash,
  createPublicKey,
  verify as verifySignature,
} from "node:crypto";
import { freshNumberRecord } from "./internal/canonicalAuthority.js";
import {
  evaluateTierAAnchorPolicy,
  type TierAAnchorPolicy,
  type TierAAnchorPolicyEvaluation,
} from "./anchorPolicy.js";

const AnchorProvider = freshNumberRecord("AnchorProvider");
const AnchorStatus = freshNumberRecord("AnchorStatus");

const U64_MAX = (1n << 64n) - 1n;
const U128_MAX = (1n << 128n) - 1n;

export const TIER_A_ORACLE_PARITY_REPORT_HASH_DOMAIN =
  "MIMIR_ORACLE_PARITY_REPORT_V1";
export const TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN =
  "MIMIR_ORACLE_PARITY_PROOF_MESSAGE_V1";
export const TIER_A_ORACLE_PARITY_PROOF_HASH_DOMAIN =
  "MIMIR_ORACLE_PARITY_PROOF_V1";

export interface TierAOracleParityReport {
  feedId: Uint8Array;
  reportSlot: bigint | number;
  mimirPriceX64: bigint;
  referencePriceX64: bigint;
  anchorProvider: number;
  anchorStatus: number;
  anchorPolicyHash: Uint8Array;
  referenceFeedHash: Uint8Array;
  anchorConfidenceBps: number;
  maxAnchorConfidenceBps?: number;
  maxAnchorDivergenceBps?: number;
  sourceCount?: number;
  venueGroupCount?: number;
  correlationGroupCount?: number;
  nativeExceptionHash?: Uint8Array | null;
}

export interface EvaluateTierAOracleParityReportArgs {
  report: TierAOracleParityReport;
  anchorPolicy?: TierAAnchorPolicy | null;
  expectedFeedId?: Uint8Array;
  expectedAnchorPolicyHash?: Uint8Array;
  expectedNativeExceptionHash?: Uint8Array | null;
  allowNativeOnlyException?: boolean;
  clockSlot?: bigint | number;
  maxReportAgeSlots?: bigint | number;
  minSourceCount?: number;
  minVenueGroupCount?: number;
  minCorrelationGroupCount?: number;
}

export type TierAOracleParityReportFailureCode =
  | "FeedMismatch"
  | "ReferenceFeedMissing"
  | "ReportStale"
  | "SourceCountTooLow"
  | "VenueGroupCountTooLow"
  | "CorrelationGroupCountTooLow"
  | "AnchorProviderInvalid"
  | "AnchorNotOk"
  | "AnchorPolicyFailed"
  | "AnchorPolicyMismatch"
  | "AnchorConfidenceTooWide"
  | "AnchorDivergenceTooWide"
  | "NativeExceptionNotAllowed"
  | "NativeExceptionMismatch";

export interface TierAOracleParityReportFailure {
  code: TierAOracleParityReportFailureCode;
  actual?: bigint | number | string;
  required?: bigint | number | string;
}

export interface TierAOracleParityReportEvaluation {
  eligible: boolean;
  failures: TierAOracleParityReportFailure[];
  reportHash: Buffer;
  divergenceBps: number;
  anchorPolicy: TierAAnchorPolicyEvaluation | null;
}

export interface TierAOracleParityProofMessage {
  reportHash: Uint8Array;
  feedId: Uint8Array;
  reportSlot: bigint | number;
}

export interface TierAOracleParityProof
  extends TierAOracleParityProofMessage {
  signerPublicKeyDer: Uint8Array;
  signature: Uint8Array;
  signatureAlgorithm?: "ed25519";
  messageDomain?: string;
}

export interface VerifyTierAOracleParityProofArgs {
  proof: TierAOracleParityProof;
  expectedReportHash?: Uint8Array;
  expectedFeedId?: Uint8Array;
  expectedSignerPublicKeyDer?: Uint8Array;
  clockSlot?: bigint | number;
  maxProofAgeSlots?: bigint | number;
}

export type TierAOracleParityProofFailureCode =
  | "ReportHashMismatch"
  | "FeedMismatch"
  | "SignerMismatch"
  | "ProofStale"
  | "MessageDomainMismatch"
  | "SignatureAlgorithmInvalid"
  | "SignatureInvalid";

export interface TierAOracleParityProofFailure {
  code: TierAOracleParityProofFailureCode;
  actual?: bigint | number | string;
  required?: bigint | number | string;
}

export interface TierAOracleParityProofVerification {
  verified: boolean;
  failures: TierAOracleParityProofFailure[];
  proofHash: Buffer;
  messageHash: Buffer;
  reportHash: Buffer;
  signerPublicKeyDerHash: Buffer;
}

function normalizeOracleParityReportValue(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Uint8Array) return Buffer.from(value).toString("hex");
  if (Array.isArray(value)) {
    return value.map((entry) => normalizeOracleParityReportValue(entry));
  }
  if (value != null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      out[key] = normalizeOracleParityReportValue(source[key]);
    }
    return out;
  }
  return value;
}

export function stringifyOracleParityReport(report: unknown): string {
  return `${JSON.stringify(normalizeOracleParityReportValue(report), null, 2)}\n`;
}

function assertBytes32(value: Uint8Array, label: string): void {
  if (value.length !== 32) throw new Error(label);
}

function bytes32(value: Uint8Array, label: string): Buffer {
  assertBytes32(value, label);
  return Buffer.from(value);
}

function isZeroBytes(value: Uint8Array): boolean {
  for (const byte of value) {
    if (byte !== 0) return false;
  }
  return true;
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= left[index] ^ right[index];
  }
  return diff === 0;
}

function assertU64(value: bigint): void {
  if (value < 0n || value > U64_MAX) {
    throw new Error("InvalidOracleParityReport");
  }
}

function assertU128(value: bigint): void {
  if (value < 0n || value > U128_MAX) {
    throw new Error("InvalidOracleParityReport");
  }
}

function assertBps(value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 10_000) {
    throw new Error("InvalidOracleParityReport");
  }
}

function assertCount(value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 255) {
    throw new Error("InvalidOracleParityReport");
  }
}

function slotToBigint(value: bigint | number): bigint {
  if (typeof value === "bigint") {
    assertU64(value);
    return value;
  }
  if (
    !Number.isInteger(value) ||
    value < 0 ||
    !Number.isSafeInteger(value)
  ) {
    throw new Error("InvalidOracleParityReport");
  }
  return BigInt(value);
}

function u8(value: number): Buffer {
  assertCount(value);
  return Buffer.from([value]);
}

function u16le(value: number): Buffer {
  assertBps(value);
  const out = Buffer.alloc(2);
  out.writeUInt16LE(value, 0);
  return out;
}

function length16le(value: number): Buffer {
  if (!Number.isInteger(value) || value < 0 || value > 65_535) {
    throw new Error("InvalidOracleParityProof");
  }
  const out = Buffer.alloc(2);
  out.writeUInt16LE(value, 0);
  return out;
}

function u64le(value: bigint): Buffer {
  assertU64(value);
  const out = Buffer.alloc(8);
  out.writeBigUInt64LE(value, 0);
  return out;
}

function u128le(value: bigint): Buffer {
  assertU128(value);
  const out = Buffer.alloc(16);
  out.writeBigUInt64LE(value & U64_MAX, 0);
  out.writeBigUInt64LE(value >> 64n, 8);
  return out;
}

function bpsDelta(leftX64: bigint, rightX64: bigint): number {
  assertU128(leftX64);
  assertU128(rightX64);
  if (leftX64 === 0n || rightX64 === 0n) {
    throw new Error("InvalidOracleParityReport");
  }
  const low = leftX64 < rightX64 ? leftX64 : rightX64;
  const high = leftX64 > rightX64 ? leftX64 : rightX64;
  const delta = high - low;
  const numerator = delta * 10_000n;
  const rounded = (numerator + low - 1n) / low;
  if (rounded > 10_000n) return 10_000;
  return Number(rounded);
}

function boundedBytes(
  value: Uint8Array,
  maxLength: number,
  label: string,
): Buffer {
  if (
    !(value instanceof Uint8Array) ||
    value.length === 0 ||
    value.length > maxLength
  ) {
    throw new Error(label);
  }
  return Buffer.from(value);
}

function ed25519Signature(value: Uint8Array): Buffer {
  if (!(value instanceof Uint8Array) || value.length !== 64) {
    throw new Error("InvalidOracleParityProof");
  }
  return Buffer.from(value);
}

function sha256(data: Uint8Array): Buffer {
  return createHash("sha256").update(data).digest();
}

export function computeTierAOracleParityReportHash(
  report: TierAOracleParityReport,
): Buffer {
  const reportSlot = slotToBigint(report.reportSlot);
  const maxAnchorConfidenceBps = report.maxAnchorConfidenceBps ?? 10_000;
  const maxAnchorDivergenceBps = report.maxAnchorDivergenceBps ?? 10_000;
  const sourceCount = report.sourceCount ?? 0;
  const venueGroupCount = report.venueGroupCount ?? 0;
  const correlationGroupCount = report.correlationGroupCount ?? 0;
  const nativeExceptionHash = report.nativeExceptionHash ?? Buffer.alloc(32);
  assertBps(report.anchorConfidenceBps);
  assertBps(maxAnchorConfidenceBps);
  assertBps(maxAnchorDivergenceBps);
  assertCount(sourceCount);
  assertCount(venueGroupCount);
  assertCount(correlationGroupCount);
  const hasher = createHash("sha256");
  hasher.update(Buffer.from(TIER_A_ORACLE_PARITY_REPORT_HASH_DOMAIN, "ascii"));
  hasher.update(bytes32(report.feedId, "Expected32Bytes"));
  hasher.update(u64le(reportSlot));
  hasher.update(u128le(report.mimirPriceX64));
  hasher.update(u128le(report.referencePriceX64));
  hasher.update(u8(report.anchorProvider));
  hasher.update(u8(report.anchorStatus));
  hasher.update(bytes32(report.anchorPolicyHash, "Expected32Bytes"));
  hasher.update(bytes32(report.referenceFeedHash, "Expected32Bytes"));
  hasher.update(u16le(report.anchorConfidenceBps));
  hasher.update(u16le(maxAnchorConfidenceBps));
  hasher.update(u16le(maxAnchorDivergenceBps));
  hasher.update(u8(sourceCount));
  hasher.update(u8(venueGroupCount));
  hasher.update(u8(correlationGroupCount));
  hasher.update(bytes32(nativeExceptionHash, "Expected32Bytes"));
  return hasher.digest();
}

export function buildTierAOracleParityProofMessage(
  proof: TierAOracleParityProofMessage,
): Buffer {
  const reportSlot = slotToBigint(proof.reportSlot);
  return Buffer.concat([
    Buffer.from(TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN, "ascii"),
    Buffer.from([0]),
    bytes32(proof.reportHash, "InvalidOracleParityProof"),
    bytes32(proof.feedId, "InvalidOracleParityProof"),
    u64le(reportSlot),
  ]);
}

export function computeTierAOracleParityProofHash(
  proof: TierAOracleParityProof,
): Buffer {
  const message = buildTierAOracleParityProofMessage(proof);
  const signerPublicKeyDer = boundedBytes(
    proof.signerPublicKeyDer,
    128,
    "InvalidOracleParityProof",
  );
  const signature = ed25519Signature(proof.signature);
  const algorithm = proof.signatureAlgorithm ?? "ed25519";
  const messageDomain =
    proof.messageDomain ?? TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN;
  const hasher = createHash("sha256");
  hasher.update(Buffer.from(TIER_A_ORACLE_PARITY_PROOF_HASH_DOMAIN, "ascii"));
  hasher.update(message);
  hasher.update(length16le(signerPublicKeyDer.length));
  hasher.update(signerPublicKeyDer);
  hasher.update(u8(signature.length));
  hasher.update(signature);
  hasher.update(length16le(algorithm.length));
  hasher.update(Buffer.from(algorithm, "ascii"));
  hasher.update(length16le(messageDomain.length));
  hasher.update(Buffer.from(messageDomain, "ascii"));
  return hasher.digest();
}

export function verifyTierAOracleParityProof(
  args: VerifyTierAOracleParityProofArgs,
): TierAOracleParityProofVerification {
  const proof = args.proof;
  const reportHash = bytes32(proof.reportHash, "InvalidOracleParityProof");
  const signerPublicKeyDer = boundedBytes(
    proof.signerPublicKeyDer,
    128,
    "InvalidOracleParityProof",
  );
  const signature = ed25519Signature(proof.signature);
  const message = buildTierAOracleParityProofMessage(proof);
  const proofHash = computeTierAOracleParityProofHash(proof);
  const failures: TierAOracleParityProofFailure[] = [];

  if (
    (proof.messageDomain ?? TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN) !==
    TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN
  ) {
    failures.push({
      code: "MessageDomainMismatch",
      actual: proof.messageDomain,
      required: TIER_A_ORACLE_PARITY_PROOF_MESSAGE_DOMAIN,
    });
  }
  if ((proof.signatureAlgorithm ?? "ed25519") !== "ed25519") {
    failures.push({
      code: "SignatureAlgorithmInvalid",
      actual: proof.signatureAlgorithm,
      required: "ed25519",
    });
  }
  if (
    args.expectedReportHash != null &&
    !bytesEqual(reportHash, args.expectedReportHash)
  ) {
    assertBytes32(args.expectedReportHash, "Expected32Bytes");
    failures.push({ code: "ReportHashMismatch" });
  }
  if (
    args.expectedFeedId != null &&
    !bytesEqual(proof.feedId, args.expectedFeedId)
  ) {
    assertBytes32(args.expectedFeedId, "Expected32Bytes");
    failures.push({ code: "FeedMismatch" });
  }
  if (args.expectedSignerPublicKeyDer == null) {
    failures.push({
      code: "SignerMismatch",
      required: "expectedSignerPublicKeyDer",
    });
  } else if (!bytesEqual(signerPublicKeyDer, args.expectedSignerPublicKeyDer)) {
    failures.push({ code: "SignerMismatch" });
  }
  if (args.clockSlot != null && args.maxProofAgeSlots != null) {
    const reportSlot = slotToBigint(proof.reportSlot);
    const clockSlot = slotToBigint(args.clockSlot);
    const maxProofAgeSlots = slotToBigint(args.maxProofAgeSlots);
    if (clockSlot < reportSlot || clockSlot - reportSlot > maxProofAgeSlots) {
      failures.push({
        code: "ProofStale",
        actual: clockSlot >= reportSlot ? clockSlot - reportSlot : "future",
        required: maxProofAgeSlots,
      });
    }
  }

  let signatureValid = false;
  try {
    const publicKey = createPublicKey({
      key: signerPublicKeyDer,
      format: "der",
      type: "spki",
    });
    signatureValid = verifySignature(null, message, publicKey, signature);
  } catch {
    signatureValid = false;
  }
  if (!signatureValid) {
    failures.push({ code: "SignatureInvalid" });
  }

  return {
    verified: failures.length === 0,
    failures,
    proofHash,
    messageHash: sha256(message),
    reportHash,
    signerPublicKeyDerHash: sha256(signerPublicKeyDer),
  };
}

export function evaluateTierAOracleParityReport(
  args: EvaluateTierAOracleParityReportArgs,
): TierAOracleParityReportEvaluation {
  const report = args.report;
  const reportSlot = slotToBigint(report.reportSlot);
  const reportHash = computeTierAOracleParityReportHash(report);
  const divergenceBps = bpsDelta(
    report.mimirPriceX64,
    report.referencePriceX64,
  );
  let maxAnchorConfidenceBps = report.maxAnchorConfidenceBps ?? 10_000;
  let maxAnchorDivergenceBps = report.maxAnchorDivergenceBps ?? 10_000;
  const sourceCount = report.sourceCount ?? 0;
  const venueGroupCount = report.venueGroupCount ?? 0;
  const correlationGroupCount = report.correlationGroupCount ?? 0;
  const minSourceCount = args.minSourceCount ?? 4;
  const minVenueGroupCount = args.minVenueGroupCount ?? 3;
  const minCorrelationGroupCount = args.minCorrelationGroupCount ?? 3;
  assertBps(maxAnchorConfidenceBps);
  assertBps(maxAnchorDivergenceBps);
  assertCount(sourceCount);
  assertCount(venueGroupCount);
  assertCount(correlationGroupCount);
  assertCount(minSourceCount);
  assertCount(minVenueGroupCount);
  assertCount(minCorrelationGroupCount);

  const failures: TierAOracleParityReportFailure[] = [];
  let anchorPolicy: TierAAnchorPolicyEvaluation | null = null;
  if (
    args.expectedFeedId != null &&
    !bytesEqual(report.feedId, args.expectedFeedId)
  ) {
    assertBytes32(args.expectedFeedId, "Expected32Bytes");
    failures.push({ code: "FeedMismatch" });
  }
  if (isZeroBytes(report.referenceFeedHash)) {
    failures.push({ code: "ReferenceFeedMissing" });
  }
  if (args.clockSlot != null && args.maxReportAgeSlots != null) {
    const clockSlot = slotToBigint(args.clockSlot);
    const maxReportAgeSlots = slotToBigint(args.maxReportAgeSlots);
    if (clockSlot < reportSlot || clockSlot - reportSlot > maxReportAgeSlots) {
      failures.push({
        code: "ReportStale",
        actual: clockSlot >= reportSlot ? clockSlot - reportSlot : "future",
        required: maxReportAgeSlots,
      });
    }
  }
  if (sourceCount < minSourceCount) {
    failures.push({
      code: "SourceCountTooLow",
      actual: sourceCount,
      required: minSourceCount,
    });
  }
  if (venueGroupCount < minVenueGroupCount) {
    failures.push({
      code: "VenueGroupCountTooLow",
      actual: venueGroupCount,
      required: minVenueGroupCount,
    });
  }
  if (correlationGroupCount < minCorrelationGroupCount) {
    failures.push({
      code: "CorrelationGroupCountTooLow",
      actual: correlationGroupCount,
      required: minCorrelationGroupCount,
    });
  }
  if (
    report.anchorProvider === AnchorProvider.ExternalPrimary ||
    report.anchorProvider === AnchorProvider.ExternalSecondary ||
    report.anchorProvider === AnchorProvider.Custom
  ) {
    if (report.anchorStatus !== AnchorStatus.Ok) {
      failures.push({
        code: "AnchorNotOk",
        actual: report.anchorStatus,
        required: AnchorStatus.Ok,
      });
    }
    if (args.anchorPolicy != null) {
      anchorPolicy = evaluateTierAAnchorPolicy({
        policy: args.anchorPolicy,
        expectedFeedId: args.expectedFeedId ?? report.feedId,
        expectedNativeExceptionHash: args.expectedNativeExceptionHash,
        allowNativeOnlyException: args.allowNativeOnlyException,
      });
      maxAnchorConfidenceBps = Math.min(
        maxAnchorConfidenceBps,
        args.anchorPolicy.maxConfidenceBps,
      );
      maxAnchorDivergenceBps = Math.min(
        maxAnchorDivergenceBps,
        args.anchorPolicy.maxDivergenceBps,
      );
      if (!anchorPolicy.eligible) {
        failures.push({
          code: "AnchorPolicyFailed",
          actual: anchorPolicy.failures
            .map((failure) => failure.code)
            .join(","),
          required: "eligible",
        });
      }
      if (args.anchorPolicy.anchorProvider !== report.anchorProvider) {
        failures.push({ code: "AnchorPolicyMismatch" });
      }
      if (!bytesEqual(report.anchorPolicyHash, anchorPolicy.anchorPolicyHash)) {
        failures.push({ code: "AnchorPolicyMismatch" });
      }
    }
    if (
      args.expectedAnchorPolicyHash != null &&
      !bytesEqual(report.anchorPolicyHash, args.expectedAnchorPolicyHash)
    ) {
      assertBytes32(args.expectedAnchorPolicyHash, "Expected32Bytes");
      failures.push({ code: "AnchorPolicyMismatch" });
    }
  } else if (report.anchorProvider === AnchorProvider.NativeOnlyException) {
    if (args.anchorPolicy != null) {
      anchorPolicy = evaluateTierAAnchorPolicy({
        policy: args.anchorPolicy,
        expectedFeedId: args.expectedFeedId ?? report.feedId,
        expectedNativeExceptionHash: args.expectedNativeExceptionHash,
        allowNativeOnlyException: args.allowNativeOnlyException,
      });
      if (!anchorPolicy.eligible) {
        failures.push({
          code: "AnchorPolicyFailed",
          actual: anchorPolicy.failures
            .map((failure) => failure.code)
            .join(","),
          required: "eligible",
        });
      }
      if (args.anchorPolicy.anchorProvider !== report.anchorProvider) {
        failures.push({ code: "AnchorPolicyMismatch" });
      }
      if (!bytesEqual(report.anchorPolicyHash, anchorPolicy.anchorPolicyHash)) {
        failures.push({ code: "AnchorPolicyMismatch" });
      }
    }
    if (args.allowNativeOnlyException !== true) {
      failures.push({ code: "NativeExceptionNotAllowed" });
    }
    const nativeExceptionHash = report.nativeExceptionHash;
    if (
      nativeExceptionHash == null ||
      args.expectedNativeExceptionHash == null ||
      isZeroBytes(nativeExceptionHash) ||
      !bytesEqual(nativeExceptionHash, args.expectedNativeExceptionHash)
    ) {
      if (nativeExceptionHash != null) {
        assertBytes32(nativeExceptionHash, "Expected32Bytes");
      }
      if (args.expectedNativeExceptionHash != null) {
        assertBytes32(args.expectedNativeExceptionHash, "Expected32Bytes");
      }
      failures.push({ code: "NativeExceptionMismatch" });
    }
  } else {
    failures.push({
      code: "AnchorProviderInvalid",
      actual: report.anchorProvider,
      required: "ExternalPrimary|ExternalSecondary|Custom|NativeOnlyException",
    });
  }
  if (report.anchorConfidenceBps > maxAnchorConfidenceBps) {
    failures.push({
      code: "AnchorConfidenceTooWide",
      actual: report.anchorConfidenceBps,
      required: maxAnchorConfidenceBps,
    });
  }
  if (divergenceBps > maxAnchorDivergenceBps) {
    failures.push({
      code: "AnchorDivergenceTooWide",
      actual: divergenceBps,
      required: maxAnchorDivergenceBps,
    });
  }

  return {
    eligible: failures.length === 0,
    failures,
    reportHash,
    divergenceBps,
    anchorPolicy,
  };
}
