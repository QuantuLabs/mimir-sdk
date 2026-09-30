import { createHash } from "node:crypto";
import {
  evaluateTierAAnchorPolicy,
  type TierAAnchorPolicy,
  type TierAAnchorPolicyEvaluation,
} from "./anchorPolicy.js";
import {
  evaluateFeedBucketDerivedPolicy,
  evaluateFeedBucketTierAEvidence,
  type FeedBucketDerivedPolicyEvaluation,
  type FeedBucketDerivedTwapSummary,
  type FeedBucketRouteableDepthEvidenceArgs,
  type FeedBucketTierAEvidenceEvaluation,
} from "./bucketKeeper.js";
import {
  evaluateRouteableDepthEvidence,
  type RouteableDepthEvidenceEvaluation,
} from "./routeableDepth.js";
import {
  computeTierAAnchorPolicyHash,
} from "./anchorPolicy.js";
import {
  computeTierAOracleParityReportHash,
  evaluateTierAOracleParityReport,
  type TierAOracleParityReport,
  type TierAOracleParityReportEvaluation,
} from "./oracleParity.js";
import {
  evaluateTierAProviderAccountEvidence,
  type TierAProviderAccountEvidence,
  type TierAProviderAccountEvidenceEvaluation,
} from "./providerAccountEvidence.js";

export const TIER_A_EVIDENCE_BUNDLE_HASH_DOMAIN =
  "MIMIR_TIER_A_EVIDENCE_BUNDLE_V1";

export const TIER_A_ONCHAIN_ADMISSION_MODEL =
  "committed-anchor-policy-and-oracle-parity-hashes";

const TIER_A_ONCHAIN_ORACLE_BOUNDARY_MARKERS = [
  "pyth",
  "switchboard",
  "lazer",
] as const;

export interface TierAOnchainOracleBoundaryEvidence {
  verified: boolean;
  reportHash: string | null;
  deniedMarkers: readonly string[];
  scannedFileCount: number | null;
  onchainExternalOracleDependency: boolean | null;
  providerAdaptersLinkedOnchain: boolean | null;
  admissionModel: typeof TIER_A_ONCHAIN_ADMISSION_MODEL;
}

export interface BuildTierAEvidenceBundleReportArgs {
  summary: FeedBucketDerivedTwapSummary;
  sourceWeightsBps: readonly number[];
  venueGroupCount: number;
  correlationGroupWeightsBps: readonly number[];
  acceptedNotional: bigint;
  manipulationSafetyFactor?: number;
  minCoverageRatioBps?: number;
  minSourceCount?: number;
  minVenueGroupCount?: number;
  minCorrelationGroupCount?: number;
  maxSingleSourceWeightBps?: number;
  maxCorrelationGroupWeightBps?: number;
  maxTwapDivergenceBps?: number;
  maxConfidenceBps?: number;
  maxDispersionBps?: number;
  minDepthTo50BpsWindow?: bigint;
  minManipulationCostFloorWindow?: bigint;
  minLiquidityAgeSlots?: bigint | number;
  liquidityAgeSlotsMin?: bigint | number | null;
  expectedNativeExceptionHash?: Uint8Array | null;
  allowNativeOnlyException?: boolean;
  clockSlot?: bigint | number;
  providerAccountClockSlot?: bigint | number;
  maxReportAgeSlots?: bigint | number;
  routeableDepth: FeedBucketRouteableDepthEvidenceArgs;
  routeableDepthRangeEvidenceHash?: string | null;
  routeableDepthAdapterFixtureSetHash?: string | null;
  requireRouteableDepthRangeEvidenceHash?: boolean;
  requireRouteableDepthAdapterFixtureSetHash?: boolean;
  manipulationCostVectorHash?: string | null;
  requireManipulationCostVectorHash?: boolean;
  anchorPolicy: TierAAnchorPolicy;
  providerAccountEvidence?: TierAProviderAccountEvidence | null;
  requireProviderAccountEvidence?: boolean;
  oracleParityReport: TierAOracleParityReport;
  onchainOracleBoundary?: TierAOnchainOracleBoundaryEvidence | null;
  requireOnchainOracleBoundary?: boolean;
  remainingGates?: readonly string[];
}

export type TierAEvidenceBundleFailureCode =
  | "DerivedPolicyFailed"
  | "RouteableDepthFailed"
  | "RouteableDepthRangeEvidenceHashMissing"
  | "RouteableDepthAdapterFixtureSetHashMissing"
  | "AnchorPolicyFailed"
  | "ProviderAccountEvidenceMissing"
  | "ProviderAccountEvidenceFailed"
  | "ManipulationCostVectorHashMissing"
  | "OracleParityFailed"
  | "OnchainOracleBoundaryMissing"
  | "OnchainOracleBoundaryFailed"
  | "TierAEvidenceFailed";

export interface TierAEvidenceBundlePayload {
  eligible: boolean;
  failures: readonly TierAEvidenceBundleFailureCode[];
  feedId: Uint8Array;
  clockSlot: bigint | number | null;
  providerAccountClockSlot: bigint | number | null;
  acceptedNotional: bigint;
  manipulationSafetyFactor: number;
  minLiquidityAgeSlots: bigint | number | null;
  sourceWeightsBps: readonly number[];
  venueGroupCount: number;
  correlationGroupWeightsBps: readonly number[];
  summary: FeedBucketDerivedTwapSummary;
  routeableDepthEvidence: FeedBucketRouteableDepthEvidenceArgs;
  anchorPolicy: TierAAnchorPolicy;
  providerAccountEvidence: TierAProviderAccountEvidence | null;
  oracleParityReport: TierAOracleParityReport;
  requirements: {
    routeableDepthRangeEvidenceHash: boolean;
    routeableDepthAdapterFixtureSetHash: boolean;
    manipulationCostVectorHash: boolean;
    providerAccountEvidence: boolean;
    onchainOracleBoundary: boolean;
  };
  hashes: {
    routeableDepthRangeEvidenceHash: string | null;
    routeableDepthAdapterFixtureSetHash: string | null;
    manipulationCostVectorHash: string | null;
    onchainOracleBoundaryReportHash: string | null;
    anchorPolicyHash: Buffer;
    oracleParityReportHash: Buffer;
  };
  evaluations: {
    derivedPolicy: FeedBucketDerivedPolicyEvaluation;
    routeableDepth: RouteableDepthEvidenceEvaluation;
    anchorPolicy: TierAAnchorPolicyEvaluation;
    providerAccount: TierAProviderAccountEvidenceEvaluation | null;
    oracleParity: TierAOracleParityReportEvaluation;
    tierA: FeedBucketTierAEvidenceEvaluation;
  };
  onchainOracleBoundary: TierAOnchainOracleBoundaryEvidence;
  remainingGates: readonly string[];
}

export interface TierAEvidenceBundleReport {
  schema: "mimir-tier-a-evidence-bundle-v1";
  mode: "offline-sdk-evidence";
  safety: {
    usesRpc: false;
    loadsKeypair: false;
    signsTransactions: false;
    sendsTransactions: false;
    note: string;
  };
  bundleHashDomain: typeof TIER_A_EVIDENCE_BUNDLE_HASH_DOMAIN;
  bundleHash: string;
  payload: TierAEvidenceBundlePayload;
}

export function normalizeTierAEvidenceBundleValue(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Uint8Array) return Buffer.from(value).toString("hex");
  if (Array.isArray(value)) {
    return value.map((entry) => normalizeTierAEvidenceBundleValue(entry));
  }
  if (value != null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      out[key] = normalizeTierAEvidenceBundleValue(source[key]);
    }
    return out;
  }
  return value;
}

export function stringifyTierAEvidenceBundleReport(report: unknown): string {
  return `${JSON.stringify(normalizeTierAEvidenceBundleValue(report), null, 2)}\n`;
}

export function computeTierAEvidenceBundleHash(payload: unknown): string {
  const hasher = createHash("sha256");
  hasher.update(TIER_A_EVIDENCE_BUNDLE_HASH_DOMAIN, "ascii");
  hasher.update(Buffer.from([0]));
  hasher.update(
    JSON.stringify(normalizeTierAEvidenceBundleValue(payload)),
    "utf8",
  );
  return hasher.digest("hex");
}

function normalizeOptionalSha256Hex(
  value: string | null | undefined,
): string | null {
  if (value == null) return null;
  if (!/^[0-9a-f]{64}$/.test(value)) {
    throw new Error("InvalidTierAEvidenceBundleHash");
  }
  return value;
}

function normalizeOptionalNonNegativeInteger(
  value: number | null | undefined,
): number | null {
  if (value == null) return null;
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error("InvalidTierAOnchainOracleBoundaryEvidence");
  }
  return value;
}

function normalizeOnchainOracleBoundaryEvidence(
  value: TierAOnchainOracleBoundaryEvidence | null | undefined,
): TierAOnchainOracleBoundaryEvidence {
  if (value == null) {
    return {
      verified: false,
      reportHash: null,
      deniedMarkers: [...TIER_A_ONCHAIN_ORACLE_BOUNDARY_MARKERS],
      scannedFileCount: null,
      onchainExternalOracleDependency: null,
      providerAdaptersLinkedOnchain: null,
      admissionModel: TIER_A_ONCHAIN_ADMISSION_MODEL,
    };
  }
  return {
    verified: value.verified === true,
    reportHash: normalizeOptionalSha256Hex(value.reportHash),
    deniedMarkers: [...value.deniedMarkers],
    scannedFileCount: normalizeOptionalNonNegativeInteger(
      value.scannedFileCount,
    ),
    onchainExternalOracleDependency: value.onchainExternalOracleDependency,
    providerAdaptersLinkedOnchain: value.providerAdaptersLinkedOnchain,
    admissionModel: value.admissionModel,
  };
}

function hasExpectedOnchainBoundaryMarkers(
  markers: readonly string[],
): boolean {
  return (
    markers.length === TIER_A_ONCHAIN_ORACLE_BOUNDARY_MARKERS.length &&
    markers.every(
      (marker, index) =>
        marker === TIER_A_ONCHAIN_ORACLE_BOUNDARY_MARKERS[index],
    )
  );
}

function evaluateOnchainOracleBoundaryEvidence(
  evidence: TierAOnchainOracleBoundaryEvidence,
): boolean {
  return (
    evidence.verified === true &&
    evidence.reportHash != null &&
    evidence.scannedFileCount != null &&
    evidence.scannedFileCount > 0 &&
    evidence.onchainExternalOracleDependency === false &&
    evidence.providerAdaptersLinkedOnchain === false &&
    evidence.admissionModel === TIER_A_ONCHAIN_ADMISSION_MODEL &&
    hasExpectedOnchainBoundaryMarkers(evidence.deniedMarkers)
  );
}

export function buildTierAEvidenceBundleReport(
  args: BuildTierAEvidenceBundleReportArgs,
): TierAEvidenceBundleReport {
  const manipulationSafetyFactor = args.manipulationSafetyFactor ?? 10;
  const minSourceCount = args.minSourceCount ?? 4;
  const minVenueGroupCount = args.minVenueGroupCount ?? 3;
  const minCorrelationGroupCount = args.minCorrelationGroupCount ?? 3;
  const routeableDepthRangeEvidenceHash = normalizeOptionalSha256Hex(
    args.routeableDepthRangeEvidenceHash,
  );
  const routeableDepthAdapterFixtureSetHash = normalizeOptionalSha256Hex(
    args.routeableDepthAdapterFixtureSetHash,
  );
  const manipulationCostVectorHash = normalizeOptionalSha256Hex(
    args.manipulationCostVectorHash,
  );
  const onchainOracleBoundary = normalizeOnchainOracleBoundaryEvidence(
    args.onchainOracleBoundary,
  );
  const anchorPolicyHash = computeTierAAnchorPolicyHash(args.anchorPolicy);
  const oracleParityReportHash =
    computeTierAOracleParityReportHash(args.oracleParityReport);
  const providerAccountClockSlot =
    args.providerAccountClockSlot ??
    args.clockSlot ??
    args.oracleParityReport.reportSlot;
  const anchorPolicyEvaluation = evaluateTierAAnchorPolicy({
    policy: args.anchorPolicy,
    expectedFeedId: args.summary.feedId,
    expectedNativeExceptionHash: args.expectedNativeExceptionHash,
    allowNativeOnlyException: args.allowNativeOnlyException,
  });
  const oracleParityEvaluation = evaluateTierAOracleParityReport({
    report: args.oracleParityReport,
    anchorPolicy: args.anchorPolicy,
    expectedFeedId: args.summary.feedId,
    expectedAnchorPolicyHash: anchorPolicyHash,
    expectedNativeExceptionHash: args.expectedNativeExceptionHash,
    allowNativeOnlyException: args.allowNativeOnlyException,
    clockSlot: args.clockSlot,
    maxReportAgeSlots: args.maxReportAgeSlots,
    minSourceCount,
    minVenueGroupCount,
    minCorrelationGroupCount,
  });
  const routeableDepthEvaluation = evaluateRouteableDepthEvidence({
    ...args.routeableDepth,
    acceptedNotional: args.acceptedNotional,
    manipulationSafetyFactor,
    minLiquidityAgeSlots: args.minLiquidityAgeSlots,
  });
  const derivedPolicy = evaluateFeedBucketDerivedPolicy({
    summary: args.summary,
    minCoverageRatioBps: args.minCoverageRatioBps,
    minSourceCount,
    maxConfidenceBps: args.maxConfidenceBps,
    maxDispersionBps: args.maxDispersionBps,
    minDepthTo50BpsWindow: args.minDepthTo50BpsWindow,
    minManipulationCostFloorWindow: args.minManipulationCostFloorWindow,
  });
  const providerAccount =
    args.providerAccountEvidence == null
      ? null
      : evaluateTierAProviderAccountEvidence({
          evidence: args.providerAccountEvidence,
          policy: args.anchorPolicy,
          expectedFeedId: args.summary.feedId,
          clockSlot: providerAccountClockSlot,
        });
  const tierA = evaluateFeedBucketTierAEvidence({
    summary: args.summary,
    sourceWeightsBps: args.sourceWeightsBps,
    venueGroupCount: args.venueGroupCount,
    correlationGroupWeightsBps: args.correlationGroupWeightsBps,
    acceptedNotional: args.acceptedNotional,
    manipulationSafetyFactor,
    minSourceCount,
    minVenueGroupCount,
    minCorrelationGroupCount,
    maxSingleSourceWeightBps: args.maxSingleSourceWeightBps,
    maxCorrelationGroupWeightBps: args.maxCorrelationGroupWeightBps,
    maxTwapDivergenceBps: args.maxTwapDivergenceBps,
    minLiquidityAgeSlots: args.minLiquidityAgeSlots,
    liquidityAgeSlotsMin: args.liquidityAgeSlotsMin,
    expectedParityReportHash: oracleParityReportHash,
    parityReport: {
      report: args.oracleParityReport,
      anchorPolicy: args.anchorPolicy,
      clockSlot: args.clockSlot,
      maxReportAgeSlots: args.maxReportAgeSlots,
    },
    routeableDepth: args.routeableDepth,
    anchor: {
      anchorProvider: args.oracleParityReport.anchorProvider,
      anchorStatus: args.oracleParityReport.anchorStatus,
      anchorPolicyHash: args.oracleParityReport.anchorPolicyHash,
      expectedAnchorPolicyHash: anchorPolicyHash,
      nativeExceptionHash:
        args.oracleParityReport.nativeExceptionHash ?? undefined,
      expectedNativeExceptionHash:
        args.expectedNativeExceptionHash ?? undefined,
      allowNativeOnlyException: args.allowNativeOnlyException,
      anchorConfidenceBps: args.oracleParityReport.anchorConfidenceBps,
      maxAnchorConfidenceBps: args.anchorPolicy.maxConfidenceBps,
      anchorDivergenceBps: oracleParityEvaluation.divergenceBps,
      maxAnchorDivergenceBps: args.anchorPolicy.maxDivergenceBps,
    },
  });
  const failures: TierAEvidenceBundleFailureCode[] = [];
  if (!derivedPolicy.eligible) failures.push("DerivedPolicyFailed");
  if (!routeableDepthEvaluation.eligible) failures.push("RouteableDepthFailed");
  if (
    args.requireRouteableDepthRangeEvidenceHash === true &&
    routeableDepthRangeEvidenceHash == null
  ) {
    failures.push("RouteableDepthRangeEvidenceHashMissing");
  }
  if (
    args.requireRouteableDepthAdapterFixtureSetHash === true &&
    routeableDepthAdapterFixtureSetHash == null
  ) {
    failures.push("RouteableDepthAdapterFixtureSetHashMissing");
  }
  if (!anchorPolicyEvaluation.eligible) failures.push("AnchorPolicyFailed");
  if (providerAccount == null) {
    if (args.requireProviderAccountEvidence === true) {
      failures.push("ProviderAccountEvidenceMissing");
    }
  } else if (!providerAccount.eligible) {
    failures.push("ProviderAccountEvidenceFailed");
  }
  if (
    args.requireManipulationCostVectorHash === true &&
    manipulationCostVectorHash == null
  ) {
    failures.push("ManipulationCostVectorHashMissing");
  }
  if (!oracleParityEvaluation.eligible) failures.push("OracleParityFailed");
  if (args.requireOnchainOracleBoundary === true) {
    if (onchainOracleBoundary.reportHash == null) {
      failures.push("OnchainOracleBoundaryMissing");
    } else if (!evaluateOnchainOracleBoundaryEvidence(onchainOracleBoundary)) {
      failures.push("OnchainOracleBoundaryFailed");
    }
  }
  if (!tierA.eligible) failures.push("TierAEvidenceFailed");
  const payload: TierAEvidenceBundlePayload = {
    eligible: failures.length === 0,
    failures,
    feedId: args.summary.feedId,
    clockSlot: args.clockSlot ?? null,
    providerAccountClockSlot:
      args.providerAccountEvidence == null ? null : providerAccountClockSlot,
    acceptedNotional: args.acceptedNotional,
    manipulationSafetyFactor,
    minLiquidityAgeSlots: args.minLiquidityAgeSlots ?? null,
    sourceWeightsBps: args.sourceWeightsBps,
    venueGroupCount: args.venueGroupCount,
    correlationGroupWeightsBps: args.correlationGroupWeightsBps,
    summary: args.summary,
    routeableDepthEvidence: args.routeableDepth,
    anchorPolicy: args.anchorPolicy,
    providerAccountEvidence: args.providerAccountEvidence ?? null,
    oracleParityReport: args.oracleParityReport,
    requirements: {
      routeableDepthRangeEvidenceHash:
        args.requireRouteableDepthRangeEvidenceHash === true,
      routeableDepthAdapterFixtureSetHash:
        args.requireRouteableDepthAdapterFixtureSetHash === true,
      manipulationCostVectorHash:
        args.requireManipulationCostVectorHash === true,
      providerAccountEvidence: args.requireProviderAccountEvidence === true,
      onchainOracleBoundary: args.requireOnchainOracleBoundary === true,
    },
    hashes: {
      routeableDepthRangeEvidenceHash,
      routeableDepthAdapterFixtureSetHash,
      manipulationCostVectorHash,
      onchainOracleBoundaryReportHash: onchainOracleBoundary.reportHash,
      anchorPolicyHash,
      oracleParityReportHash,
    },
    evaluations: {
      derivedPolicy,
      routeableDepth: routeableDepthEvaluation,
      anchorPolicy: anchorPolicyEvaluation,
      providerAccount,
      oracleParity: oracleParityEvaluation,
      tierA,
    },
    onchainOracleBoundary,
    remainingGates: args.remainingGates ?? [
      "live CLMM/DLMM/book adapter traversal fixtures",
      "live external-oracle acquisition and provider account verification",
      "on-chain anchor/parity admission before production TierA claims",
      "mainnet/localnet identity parity before tag-49 simulate/send evidence",
    ],
  };
  return {
    schema: "mimir-tier-a-evidence-bundle-v1",
    mode: "offline-sdk-evidence",
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      note: "This report evaluates SDK evidence boundaries only; it is not an on-chain admission proof.",
    },
    bundleHashDomain: TIER_A_EVIDENCE_BUNDLE_HASH_DOMAIN,
    bundleHash: computeTierAEvidenceBundleHash(payload),
    payload,
  };
}
