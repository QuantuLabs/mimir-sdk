import {
  mkdir,
  writeFile } from "node:fs/promises";
import path from "node:path";
import {
  AnchorProvider,
  computeTierAAnchorPolicyHash,
  evaluateTierAAnchorPolicy,
  stringifyAnchorPolicyReport,
  TIER_A_ANCHOR_POLICY_HASH_DOMAIN,
  type TierAAnchorPolicy
} from "../src/index.js";
import {
  TEST_FEED_ID,
  TEST_NATIVE_EXCEPTION_HASH
} from "../src/fixtures.js";

const REPORT_PATH =
  process.env.MIMIR_ANCHOR_POLICY_REPORT ??
  path.join("reports", "anchor-policy-latest.json");

async function main(): Promise<void> {
  const anchorPolicy: TierAAnchorPolicy = {
    feedId: TEST_FEED_ID,
    anchorProvider: AnchorProvider.NativeOnlyException,
    providerProgramId: Buffer.alloc(32),
    providerFeedHash: Buffer.alloc(32),
    verificationLevel: 0,
    minPublisherCount: 0,
    maxConfidenceBps: 0,
    maxPublishAgeSlots: 0n,
    maxDivergenceBps: 0,
    nativeExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
  };
  const anchorPolicyHash = computeTierAAnchorPolicyHash(anchorPolicy);
  const evaluation = evaluateTierAAnchorPolicy({
    policy: anchorPolicy,
    expectedFeedId: TEST_FEED_ID,
    expectedNativeExceptionHash: TEST_NATIVE_EXCEPTION_HASH,
    allowNativeOnlyException: true,
  });
  const report = {
    schema: "mimir-anchor-policy-report-v1",
    mode: "offline-deterministic-fixture",
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      note: "SDK-only native-only anchor policy fixture; no RPC, keypair, signature, transaction, CPI, or on-chain policy account dependency.",
    },
    hashDomain: TIER_A_ANCHOR_POLICY_HASH_DOMAIN,
    anchorPolicyHash,
    anchorPolicy,
    evaluation,
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, stringifyAnchorPolicyReport(report));
  console.log(`anchor policy report: ${REPORT_PATH}`);
  console.log(`anchor policy hash: ${anchorPolicyHash.toString("hex")}`);
  console.log(`anchor policy eligible: ${evaluation.eligible}`);
  if (!evaluation.eligible) {
    process.exitCode = 2;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
