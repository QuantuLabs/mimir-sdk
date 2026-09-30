import {
  mkdir,
  writeFile } from "node:fs/promises";
import path from "node:path";
import {
  AnchorProvider,
  buildPythProviderAccountEvidence,
  computeTierAProviderAccountDataHash,
  evaluateTierAProviderAccountEvidence,
  PYTH_PRICE_ACCOUNT_MAGIC,
  PYTH_PRICE_ACCOUNT_MIN_SIZE,
  PYTH_PRICE_ACCOUNT_TYPE,
  PYTH_PRICE_ACCOUNT_VERSION,
  PYTH_PRICE_COMPONENT_SIZE,
  PYTH_PRICE_STATUS_TRADING,
  PYTH_PRICE_TYPE_PRICE,
  stringifyProviderAccountEvidenceReport,
  TIER_A_PROVIDER_ACCOUNT_DATA_HASH_DOMAIN
} from "../src/index.js";
import {
  TEST_FEED_ID,
  TEST_SNAPSHOT_SLOT
} from "../src/fixtures.js";

const REPORT_PATH =
  process.env.MIMIR_PROVIDER_ACCOUNT_EVIDENCE_REPORT ??
  path.join("reports", "provider-account-evidence-latest.json");

const DEFAULT_CLOCK_SLOT = TEST_SNAPSHOT_SLOT + 1n;
const PROVIDER_PROGRAM_ID = Buffer.alloc(32, 47);
const PROVIDER_DIVERGENCE_BPS = 10;

function writeU64(buf: Buffer, offset: number, value: bigint): void {
  buf.writeBigUInt64LE(value, offset);
}

function buildPythPriceAccountFixture(): Buffer {
  const componentCount = 5;
  const data = Buffer.alloc(
    PYTH_PRICE_ACCOUNT_MIN_SIZE +
      componentCount * PYTH_PRICE_COMPONENT_SIZE,
  );
  data.writeUInt32LE(PYTH_PRICE_ACCOUNT_MAGIC, 0);
  data.writeUInt32LE(PYTH_PRICE_ACCOUNT_VERSION, 4);
  data.writeUInt32LE(PYTH_PRICE_ACCOUNT_TYPE, 8);
  data.writeUInt32LE(data.length, 12);
  data.writeUInt32LE(PYTH_PRICE_TYPE_PRICE, 16);
  data.writeInt32LE(-6, 20);
  data.writeUInt32LE(componentCount, 24);
  data.writeUInt32LE(componentCount, 28);
  writeU64(data, 32, TEST_SNAPSHOT_SLOT);
  writeU64(data, 40, TEST_SNAPSHOT_SLOT + 1n);
  data.writeUInt8(3, 104);
  data.writeInt32LE(7, 108);
  Buffer.alloc(32, 70).copy(data, 112);
  writeU64(data, 176, TEST_SNAPSHOT_SLOT - 1n);
  data.writeBigInt64LE(100_000n, 184);
  writeU64(data, 192, 80n);
  data.writeBigInt64LE(1_700_000_000n, 200);
  data.writeBigInt64LE(100_000n, 208);
  writeU64(data, 216, 80n);
  data.writeUInt32LE(PYTH_PRICE_STATUS_TRADING, 224);
  data.writeUInt32LE(0, 228);
  writeU64(data, 232, TEST_SNAPSHOT_SLOT);
  return data;
}

async function main(): Promise<void> {
  const accountData = buildPythPriceAccountFixture();
  const providerAccountDataHash =
    computeTierAProviderAccountDataHash(accountData);
  const providerAccountEvidence = buildPythProviderAccountEvidence({
    feedId: TEST_FEED_ID,
    providerProgramId: PROVIDER_PROGRAM_ID,
    accountOwnerProgramId: PROVIDER_PROGRAM_ID,
    accountData,
    divergenceBps: PROVIDER_DIVERGENCE_BPS,
  });
  const anchorPolicy = {
    feedId: TEST_FEED_ID,
    anchorProvider: AnchorProvider.Pyth,
    providerProgramId: PROVIDER_PROGRAM_ID,
    providerFeedHash: providerAccountEvidence.providerFeedHash,
    verificationLevel: 1,
    minPublisherCount: 5,
    maxConfidenceBps: 10,
    maxPublishAgeSlots: 8,
    maxDivergenceBps: 25,
  };
  const evaluation = evaluateTierAProviderAccountEvidence({
    policy: anchorPolicy,
    evidence: providerAccountEvidence,
    expectedFeedId: TEST_FEED_ID,
    clockSlot: DEFAULT_CLOCK_SLOT,
  });
  const report = {
    schema: "mimir-provider-account-evidence-report-v1",
    mode: "offline-deterministic-fixture",
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      note:
        "SDK-only provider account fixture evidence; no on-chain parser, CPI, provider account dependency, signature, or transaction path.",
    },
    hashDomain: TIER_A_PROVIDER_ACCOUNT_DATA_HASH_DOMAIN,
    accountDataEncoding: "hex",
    accountData: accountData.toString("hex"),
    providerAccountDataHash,
    providerAccountEvidence,
    anchorPolicy,
    evaluation,
    remainingGates: [
      "live external-oracle provider account acquisition",
      "cryptographic provider proof verification",
      "on-chain anchor policy account admission",
    ],
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, stringifyProviderAccountEvidenceReport(report));
  console.log(`provider account evidence report: ${REPORT_PATH}`);
  console.log(
    `provider account data hash: ${providerAccountDataHash.toString("hex")}`,
  );
  console.log(`provider account eligible: ${evaluation.eligible}`);
  if (!evaluation.eligible) {
    process.exitCode = 2;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
