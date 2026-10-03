import { Connection, PublicKey } from "@solana/web3.js";
import { resolveMimirProgramProfile } from "../src/constants.js";
import { buildMimirExistingFeedLiveRefreshEnvelope } from "../src/liveRefresh.js";
import {
  assertDammRingMaterialized,
  assertRevisionAdvance,
  loadKeypair,
  parseFeedId,
  parseDammRefreshBounds,
  parseLocalnetCliArgs,
  readRequired,
  readRevisionState,
  sendInstructions,
} from "./localnetRetainedControls.js";

// Usage: tsx scripts/localnet-damm-current-refresh.ts --rpc <url> --keypair <path> --feed-id <hex>
//   --damm-source-index <n> [--program-id <base58>] [--min-sources <n>]
const cli = parseLocalnetCliArgs(process.argv.slice(2), ["feed-id", "damm-source-index"]);
const { dammSourceIndex, minSources } = parseDammRefreshBounds(cli.values);
const feedId = parseFeedId(cli.values.get("feed-id")!);
const connection = new Connection(cli.rpc, "confirmed");
const payer = loadKeypair(cli.keypair);
const profile = resolveMimirProgramProfile({
  cluster: "localnet",
  ...(cli.values.has("program-id") ? { programId: new PublicKey(cli.values.get("program-id")!) } : {}),
});

const envelope = await buildMimirExistingFeedLiveRefreshEnvelope({
  connection, profile, payer: payer.publicKey, commitment: "confirmed",
  feeds: [{ feedId, proofRequirement: "mixed-bounded-v1" }],
});
const published = envelope.plans[0]!;
if ("degraded" in published) throw new Error("RefreshPlanPublishedDegraded");
const plan = published;
const mimirTags = plan.instructions.filter((ix) => ix.programId.equals(profile.programId)).map((ix) => ix.data[0]);
if (mimirTags.length === 0 || !mimirTags.includes(83) || mimirTags.some((tag) => tag !== 77 && tag !== 83)) {
  throw new Error(`UnexpectedRefreshTags:${mimirTags.join(",")}`);
}
const expected = plan.expected;
if (!("expectedNewTwapRevision" in expected)) throw new Error("RefreshPlanDoesNotAdvanceTwap");
const dammRing = plan.accounts.sourceAccounts.find((source) => source.sourceIndex === dammSourceIndex);
if (!dammRing) throw new Error("DammSourceNotInPlan");

const before = readRevisionState(
  (await readRequired(connection, plan.accounts.feedTwapPda)).data,
  (await readRequired(connection, plan.accounts.feedSnapshotPda)).data,
);
const refresh = await sendInstructions(connection, payer, plan.instructions);
const ring = assertDammRingMaterialized((await readRequired(connection, dammRing.sourceRingPda)).data, feedId, dammSourceIndex);
const after = readRevisionState(
  (await readRequired(connection, plan.accounts.feedTwapPda)).data,
  (await readRequired(connection, plan.accounts.feedSnapshotPda)).data,
);
assertRevisionAdvance(before, after, expected, minSources);

console.log(JSON.stringify({
  schema: "mimir-localnet-damm-current-refresh-v1",
  programId: profile.programId.toBase58(),
  feedId: feedId.toString("hex"),
  signature: refresh.signature,
  mimirTags,
  dammRing: { address: dammRing.sourceRingPda.toBase58(), newestSlot: ring.newestSlot.toString(), windowFlags: ring.windowFlags },
  twapRevision: `${before.twapRevision}->${after.twapRevision}`,
  snapshotRevision: `${before.snapshotRevision}->${after.snapshotRevision}`,
  sourceCount: after.sourceCount,
}, null, 2));
