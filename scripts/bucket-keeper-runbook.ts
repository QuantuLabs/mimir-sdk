import {
  mkdir,
  writeFile } from "node:fs/promises";
import path from "node:path";
import { PublicKey } from "@solana/web3.js";
import {
  buildBucketKeeperDaemonRun,
  evaluateBucketKeeperHealth,
  findFeedTwapPda,
  findSourceRingPda,
  findSourcingPlanPda,
  MIMIR_PROGRAM_ID,
} from "../src/index.js";
import {
  TEST_FEED_ID,
  TEST_PLAN_ID,
  TEST_PLAN_VERSION,
  TEST_RING_VERSION,
  TEST_TWAP_VERSION
} from "../src/fixtures.js";

const REPORT_PATH =
  process.env.MIMIR_KEEPER_RUNBOOK_REPORT ??
  path.join("reports", "bucket-keeper-runbook-latest.json");

const PROGRAM_ID = process.env.MIMIR_PROGRAM_ID
  ? new PublicKey(process.env.MIMIR_PROGRAM_ID)
  : MIMIR_PROGRAM_ID;
const PLAN_ONLY = process.env.MIMIR_KEEPER_PLAN_ONLY !== "0";

function parseFeedIdEnv(name: string, fallback: Uint8Array): Uint8Array {
  const raw = process.env[name];
  if (raw == null || raw === "") return fallback;
  if (!/^[0-9a-fA-F]{64}$/.test(raw)) throw new Error(`Invalid ${name}`);
  return Uint8Array.from(Buffer.from(raw, "hex"));
}

function parseBigintEnv(name: string, fallback: bigint): bigint {
  const raw = process.env[name];
  if (raw == null || raw === "") return fallback;
  if (!/^[0-9]+$/.test(raw)) throw new Error(`Invalid ${name}`);
  return BigInt(raw);
}

function parseNumberEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw == null || raw === "") return fallback;
  if (!/^[0-9]+$/.test(raw)) throw new Error(`Invalid ${name}`);
  return Number(raw);
}

function parseSourceIndices(): number[] {
  const raw = process.env.MIMIR_KEEPER_SOURCE_INDICES ?? "0,1,2,3";
  const values = raw.split(",").map((part) => part.trim()).filter((part) => part !== "");
  if (values.length === 0) throw new Error("Invalid MIMIR_KEEPER_SOURCE_INDICES");
  return values.map((value) => {
    if (!/^[0-9]+$/.test(value)) throw new Error("Invalid MIMIR_KEEPER_SOURCE_INDICES");
    return Number(value);
  });
}

function stringifyReport(report: unknown): string {
  return `${JSON.stringify(
    report,
    (_key, value) => {
      if (typeof value === "bigint") return value.toString();
      if (value instanceof PublicKey) return value.toBase58();
      return value;
    },
    2,
  )}\n`;
}

function instructionStats(instructions: readonly { data: Buffer; keys: unknown[] }[]) {
  return {
    count: instructions.length,
    dataBytes: instructions.reduce((sum, instruction) => sum + instruction.data.length, 0),
    accountMetas: instructions.reduce((sum, instruction) => sum + instruction.keys.length, 0),
  };
}

async function main(): Promise<void> {
  if (!PLAN_ONLY) {
    throw new Error("Keeper runbook is plan-only; transaction sends are intentionally unsupported");
  }

  const feedId = parseFeedIdEnv("MIMIR_KEEPER_FEED_ID", TEST_FEED_ID);
  const sourceIndices = parseSourceIndices();
  const currentSlot = parseBigintEnv("MIMIR_KEEPER_CURRENT_SLOT", 104n);
  const bucketSpanSlots = parseNumberEnv("MIMIR_KEEPER_BUCKET_SPAN_SLOTS", 5);
  const longWindowBucketCount = parseNumberEnv("MIMIR_KEEPER_LONG_WINDOW_BUCKET_COUNT", 4);
  const shortWindowBucketCount = parseNumberEnv("MIMIR_KEEPER_SHORT_WINDOW_BUCKET_COUNT", 1);
  const mediumWindowBucketCount = parseNumberEnv("MIMIR_KEEPER_MEDIUM_WINDOW_BUCKET_COUNT", 2);
  const maxFeedBucketsPerRun = parseNumberEnv("MIMIR_KEEPER_MAX_FEED_BUCKETS_PER_RUN", 2);
  const minSourceCount = parseNumberEnv("MIMIR_KEEPER_MIN_SOURCE_COUNT", sourceIndices.length);
  const maxObservationAgeSlots = parseNumberEnv("MIMIR_KEEPER_MAX_OBSERVATION_AGE_SLOTS", 5);
  const lastContiguousFeedBucketStartSlot = parseBigintEnv(
    "MIMIR_KEEPER_LAST_CONTIGUOUS_FEED_BUCKET_START_SLOT",
    90n,
  );
  const lastTwapEndBucketStartSlot = parseBigintEnv(
    "MIMIR_KEEPER_LAST_TWAP_END_BUCKET_START_SLOT",
    90n,
  );
  const expectedTwapRevision = parseBigintEnv("MIMIR_KEEPER_EXPECTED_TWAP_REVISION", 3n);
  const maxWakeDelaySlots = parseBigintEnv("MIMIR_KEEPER_MAX_WAKE_DELAY_SLOTS", 2n);
  const warnBackfillLagBuckets = parseNumberEnv("MIMIR_KEEPER_WARN_BACKFILL_LAG_BUCKETS", 1);
  const criticalBackfillLagBuckets = parseNumberEnv(
    "MIMIR_KEEPER_CRITICAL_BACKFILL_LAG_BUCKETS",
    longWindowBucketCount,
  );

  const payer = process.env.MIMIR_KEEPER_PAYER
    ? new PublicKey(process.env.MIMIR_KEEPER_PAYER)
    : new PublicKey(Buffer.alloc(32, 8));
  const sourcingPlan = process.env.MIMIR_KEEPER_SOURCING_PLAN
    ? new PublicKey(process.env.MIMIR_KEEPER_SOURCING_PLAN)
    : findSourcingPlanPda(feedId, TEST_PLAN_ID, TEST_PLAN_VERSION, PROGRAM_ID)[0];
  const feedTwap = process.env.MIMIR_KEEPER_FEED_TWAP
    ? new PublicKey(process.env.MIMIR_KEEPER_FEED_TWAP)
    : findFeedTwapPda(feedId, TEST_TWAP_VERSION, PROGRAM_ID)[0];
  const sourceRings = sourceIndices.map((sourceIndex) => ({
    sourceIndex,
    sourceRing: findSourceRingPda(feedId, sourceIndex, TEST_RING_VERSION, PROGRAM_ID)[0],
  }));

  const run = buildBucketKeeperDaemonRun({
    feedId,
    sourceIndices,
    ringVersion: TEST_RING_VERSION,
    twapVersion: TEST_TWAP_VERSION,
    programId: PROGRAM_ID,
    bucketSpanSlots,
    currentSlot,
    longWindowBucketCount,
    lastContiguousFeedBucketStartSlot,
    lastTwapEndBucketStartSlot,
    maxFeedBucketsPerRun,
    payer,
    sourcingPlan,
    feedTwap,
    sourceRings,
    minSourceCount,
    maxObservationAgeSlots,
    shortWindowBucketCount,
    mediumWindowBucketCount,
    expectedTwapRevision,
  });
  const health = evaluateBucketKeeperHealth({
    run,
    observedSlot: currentSlot,
    maxWakeDelaySlots,
    warnBackfillLagBuckets,
    criticalBackfillLagBuckets,
  });

  const report = {
    mode: "plan-only",
    safety: {
      sendsTransactions: false,
      signsTransactions: false,
      requiresExplicitSendImplementation: true,
      note: "This runbook builds keeper batches and health alerts only; it never signs or sends.",
    },
    config: {
      programId: PROGRAM_ID.toBase58(),
      feedId: Buffer.from(feedId).toString("hex"),
      sourceIndices,
      bucketSpanSlots,
      currentSlot,
      lastContiguousFeedBucketStartSlot,
      lastTwapEndBucketStartSlot,
      maxFeedBucketsPerRun,
      shortWindowBucketCount,
      mediumWindowBucketCount,
      longWindowBucketCount,
      minSourceCount,
      maxObservationAgeSlots,
      maxWakeDelaySlots,
      warnBackfillLagBuckets,
      criticalBackfillLagBuckets,
    },
    accounts: {
      payer: payer.toBase58(),
      sourcingPlan: sourcingPlan.toBase58(),
      feedTwap: feedTwap.toBase58(),
      sourceRings: sourceRings.map((entry) => ({
        sourceIndex: entry.sourceIndex,
        sourceRing: entry.sourceRing.toBase58(),
      })),
    },
    cadence: {
      currentBucketStartSlot: run.cadencePlan.currentBucketStartSlot,
      nextWakeSlot: run.cadencePlan.nextWakeSlot,
      missingFeedBucketStartSlots: run.cadencePlan.missingFeedBucketStartSlots,
      plannedFeedBucketStartSlots: run.cadencePlan.plannedFeedBucketStartSlots,
      backfillCompleteAfterPlan: run.cadencePlan.backfillCompleteAfterPlan,
      shouldRefreshFeedTwap: run.cadencePlan.shouldRefreshFeedTwap,
      staleBeforeBucketStartSlot: run.cadencePlan.staleBeforeBucketStartSlot,
    },
    instructions: {
      total: instructionStats(run.instructions),
      buckets: run.bucketBatches.map((batch) => ({
        bucketStartSlot: batch.bucketStartSlot,
        sourceBucketInstructions: instructionStats(batch.sourceBucketInstructions),
        feedBucketInstruction: instructionStats([batch.feedBucketInstruction]),
        batchInstructions: instructionStats(batch.instructions),
      })),
      refreshFeedTwapInstruction: run.refreshFeedTwapInstruction
        ? instructionStats([run.refreshFeedTwapInstruction])
        : null,
    },
    telemetry: run.telemetry,
    health,
    runbook: [
      "Fetch current slot and observed contiguous feed-bucket/TWAP cursors.",
      "Run this plan-only report and require health.severity != critical before sending.",
      "Simulate every instruction batch with current blockhash and exact payer before any send.",
      "Send source-bucket and feed-bucket batches oldest-to-newest; only send TWAP refresh when expectedTwapRevision is known.",
      "Alert on KeeperWakeOverdue, MissingExpectedTwapRevision, critical BackfillLag, or repeated NoKeeperInstructions.",
    ],
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, stringifyReport(report));
  console.log(`bucket keeper runbook report: ${REPORT_PATH}`);
  console.log(`health severity: ${health.severity}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
