import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  buildRouteableDepthEvidenceFromRanges,
  computeRouteableDepthRangeEvidenceHash,
  evaluateRouteableDepthEvidence,
  ROUTEABLE_DEPTH_RANGE_EVIDENCE_HASH_DOMAIN,
  stringifyRouteableDepthRangeEvidenceReport,
} from "../src/index.js";

const REPORT_PATH =
  process.env.MIMIR_ROUTEABLE_DEPTH_REPORT ??
  path.join("reports", "routeable-depth-latest.json");

const ACCEPTED_NOTIONAL = 10_000n;
const TARGET_BPS = 50;
const MIN_LIQUIDITY_AGE_SLOTS = 64n;
const MANIPULATION_SAFETY_FACTOR = 10;

async function main(): Promise<void> {
  const rangeEvidence = buildRouteableDepthEvidenceFromRanges({
    targetBps: TARGET_BPS,
    sides: [
      {
        side: "up",
        ranges: [
          {
            lowerBps: 0,
            upperBps: 15,
            capitalRequired: 30_000n,
            economicLoss: 30_000n,
            liquidityAgeSlots: 128n,
          },
          {
            lowerBps: 15,
            upperBps: 35,
            capitalRequired: 40_000n,
            economicLoss: 35_000n,
            liquidityAgeSlots: 110n,
          },
          {
            lowerBps: 35,
            upperBps: 50,
            capitalRequired: 50_000n,
            economicLoss: 45_000n,
            liquidityAgeSlots: 96n,
          },
        ],
      },
      {
        side: "down",
        ranges: [
          {
            lowerBps: 0,
            upperBps: 20,
            capitalRequired: 45_000n,
            economicLoss: 40_000n,
            liquidityAgeSlots: 144n,
          },
          {
            lowerBps: 20,
            upperBps: 50,
            capitalRequired: 85_000n,
            economicLoss: 75_000n,
            liquidityAgeSlots: 120n,
          },
        ],
      },
    ],
  });
  const evaluation = evaluateRouteableDepthEvidence({
    ...rangeEvidence,
    acceptedNotional: ACCEPTED_NOTIONAL,
    manipulationSafetyFactor: MANIPULATION_SAFETY_FACTOR,
    minLiquidityAgeSlots: MIN_LIQUIDITY_AGE_SLOTS,
  });
  const evidenceHash = computeRouteableDepthRangeEvidenceHash(rangeEvidence);
  const report = {
    schema: "mimir-routeable-depth-range-evidence-report-v1",
    mode: "offline-deterministic-fixture",
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      note:
        "Adapter-neutral SDK evidence assembly only; no provider parser, CPI, account dependency, signature, or transaction path.",
    },
    hashDomain: ROUTEABLE_DEPTH_RANGE_EVIDENCE_HASH_DOMAIN,
    evidenceHash,
    config: {
      targetBps: TARGET_BPS,
      acceptedNotional: ACCEPTED_NOTIONAL,
      manipulationSafetyFactor: MANIPULATION_SAFETY_FACTOR,
      minLiquidityAgeSlots: MIN_LIQUIDITY_AGE_SLOTS,
    },
    rangeEvidence,
    evaluation,
    remainingGates: [
      "live CLMM/DLMM adapter traversal fixtures",
      "aged production liquidity calibration",
      "on-chain TierA admission proof wiring",
    ],
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, stringifyRouteableDepthRangeEvidenceReport(report));
  console.log(`routeable depth report: ${REPORT_PATH}`);
  console.log(`evidence hash: ${evidenceHash}`);
  console.log(`routeable depth eligible: ${evaluation.eligible}`);
  if (!evaluation.eligible) {
    process.exitCode = 2;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
