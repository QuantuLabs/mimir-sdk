import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  computeManipulationCostVectorHash,
  evaluateManipulationCostVector,
  MANIPULATION_COST_VECTOR_HASH_DOMAIN,
  SourceAdapterType,
  stringifyManipulationCostVectorReport,
  type ManipulationCostVectorSource,
} from "../src/index.js";

const REPORT_PATH =
  process.env.MIMIR_MANIPULATION_COST_VECTOR_REPORT ??
  path.join("reports", "manipulation-cost-vector-latest.json");
const ROUTEABLE_DEPTH_ADAPTER_FIXTURES_REPORT_PATH =
  process.env.MIMIR_ROUTEABLE_DEPTH_ADAPTER_FIXTURES_REPORT ??
  path.join("reports", "routeable-depth-adapter-fixtures-latest.json");

const ACCEPTED_NOTIONAL = 10_000n;
const MANIPULATION_SAFETY_FACTOR = 10;

interface AdapterFixtureReport {
  fixtureSetHash: string;
  safety: {
    usesRpc: boolean;
    loadsKeypair: boolean;
    signsTransactions: boolean;
    sendsTransactions: boolean;
  };
  fixtureHashes: Array<{
    fixtureId: string;
    fixtureHash: string;
    eligible: boolean;
  }>;
  fixtures: Array<{
    fixtureId: string;
    adapterType: number;
    executableOnchainAdapter: boolean;
    productionPriorityEligible: boolean;
    productionPriorityBlockingReasons: string[];
    evaluation: {
      capitalRequiredFloor: string;
      economicLossFloor: string;
      eligible: boolean;
    };
  }>;
}

function requireSafeAdapterFixtureReport(
  value: AdapterFixtureReport,
): AdapterFixtureReport {
  if (
    value.safety?.usesRpc !== false ||
    value.safety?.loadsKeypair !== false ||
    value.safety?.signsTransactions !== false ||
    value.safety?.sendsTransactions !== false ||
    !/^[0-9a-f]{64}$/.test(value.fixtureSetHash) ||
    !Array.isArray(value.fixtureHashes) ||
    !Array.isArray(value.fixtures)
  ) {
    throw new Error("InvalidRouteableDepthAdapterFixturesReport");
  }
  return value;
}

function fixtureSourceConfig(fixtureId: string): {
  venueGroup: number;
  correlationGroup: number;
  weightBps: number;
} {
  switch (fixtureId) {
    case "orca-whirlpool-tick-array-v1":
      return { venueGroup: 1, correlationGroup: 1, weightBps: 2_500 };
    case "raydium-clmm-tick-array-v1":
      return { venueGroup: 2, correlationGroup: 2, weightBps: 2_500 };
    case "meteora-dlmm-three-bin-array-v1":
      return { venueGroup: 3, correlationGroup: 3, weightBps: 2_500 };
    case "openbook-l2-book-v1":
      return { venueGroup: 4, correlationGroup: 4, weightBps: 2_500 };
    default:
      throw new Error("UnsupportedManipulationCostFixture");
  }
}

async function main(): Promise<void> {
  const fixtureReport = requireSafeAdapterFixtureReport(
    JSON.parse(
      await readFile(ROUTEABLE_DEPTH_ADAPTER_FIXTURES_REPORT_PATH, "utf8"),
    ) as AdapterFixtureReport,
  );
  const fixtureHashes = new Map(
    fixtureReport.fixtureHashes.map((entry) => {
      if (
        entry.eligible !== true ||
        !/^[0-9a-f]{64}$/.test(entry.fixtureHash)
      ) {
        throw new Error("InvalidRouteableDepthAdapterFixturesReport");
      }
      return [entry.fixtureId, entry.fixtureHash] as const;
    }),
  );
  const sources: ManipulationCostVectorSource[] = fixtureReport.fixtures.map(
    (fixture) => {
      const config = fixtureSourceConfig(fixture.fixtureId);
      const fixtureHash = fixtureHashes.get(fixture.fixtureId);
      if (
        fixtureHash == null ||
        fixture.evaluation.eligible !== true ||
        !Number.isInteger(fixture.adapterType) ||
        fixture.adapterType < 0 ||
        fixture.adapterType > SourceAdapterType.Custom
      ) {
        throw new Error("InvalidRouteableDepthAdapterFixturesReport");
      }
      return {
        sourceId: fixture.fixtureId,
        adapterType: fixture.adapterType,
        fixtureHash,
        venueGroup: config.venueGroup,
        correlationGroup: config.correlationGroup,
        weightBps: config.weightBps,
        capitalRequiredFloor: BigInt(fixture.evaluation.capitalRequiredFloor),
        economicLossFloor: BigInt(fixture.evaluation.economicLossFloor),
        executableOnchainAdapter: fixture.executableOnchainAdapter,
        productionPriorityEligible: fixture.productionPriorityEligible,
        productionPriorityBlockingReasons:
          fixture.productionPriorityBlockingReasons,
      };
    },
  );
  const evaluation = evaluateManipulationCostVector({
    sources,
    acceptedNotional: ACCEPTED_NOTIONAL,
    manipulationSafetyFactor: MANIPULATION_SAFETY_FACTOR,
    minSourceCount: 4,
    minVenueGroupCount: 4,
    minCorrelationGroupCount: 4,
    maxSingleSourceWeightBps: 2_500,
    maxCorrelationGroupWeightBps: 2_500,
    requireExecutableOnchainAdapters: false,
    requireProductionPrioritySources: false,
  });
  const supportOnlySourceIds = sources
    .filter((source) => source.productionPriorityEligible !== true)
    .map((source) => source.sourceId);
  const vectorPayload = {
    fixtureSetHash: fixtureReport.fixtureSetHash,
    acceptedNotional: ACCEPTED_NOTIONAL,
    manipulationSafetyFactor: MANIPULATION_SAFETY_FACTOR,
    sources,
    productionPriorityPolicy: {
      productionPrioritySourceIds: sources
        .filter((source) => source.productionPriorityEligible)
        .map((source) => source.sourceId),
      supportOnlySourceIds,
      openBookSupportOnly: supportOnlySourceIds.includes("openbook-l2-book-v1"),
      note:
        "Support-only sources are profiled for packet/evidence coverage but are not production-priority inputs until their blockers clear.",
    },
    evaluation,
  };
  const vectorHash = computeManipulationCostVectorHash(vectorPayload);
  const report = {
    schema: "mimir-manipulation-cost-vector-report-v1",
    mode: "offline-adapter-fixture-vector",
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      note:
        "Offline SDK manipulation-cost vector only; no live traversal, provider parser, CPI, signature, transaction, or on-chain admission path.",
    },
    hashDomain: MANIPULATION_COST_VECTOR_HASH_DOMAIN,
    vectorHash,
    payload: vectorPayload,
    remainingGates: [
      "live CLMM/DLMM/book traversal from decoded market accounts",
      "per-market manipulation-cost calibration",
      "OpenBook non-dust executed-turnover plus live book-flow/depth/liquidity-age calibration before production-priority use",
      "on-chain TierA admission proof wiring",
    ],
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, stringifyManipulationCostVectorReport(report));
  console.log(`manipulation cost vector report: ${REPORT_PATH}`);
  console.log(`vector hash: ${vectorHash}`);
  console.log(`manipulation vector eligible: ${evaluation.eligible}`);
  if (!evaluation.eligible) {
    process.exitCode = 2;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
