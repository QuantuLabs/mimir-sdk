import { Connection, PublicKey } from "@solana/web3.js";
import { createCloseStaleProofOrBucketV1Instruction } from "../src/instructions.js";
import { findAdminConfigPda, findFeedTwapPda } from "../src/pda.js";
import { resolveMimirProgramProfile } from "../src/constants.js";
import {
  assertStaleProofReclaimed,
  expectSimulationFailure,
  loadKeypair,
  parseFeedId,
  parseLocalnetCliArgs,
  readRequired,
  sendInstructions,
} from "./localnetRetainedControls.js";

// Usage: tsx scripts/localnet-native-proof-recovery.ts --rpc <url> --keypair <path> --feed-id <hex>
//   --current-proof <base58> --stale-proof <base58> [--twap-version <n>] [--program-id <base58>]
const cli = parseLocalnetCliArgs(process.argv.slice(2), ["feed-id", "current-proof", "stale-proof"]);
const connection = new Connection(cli.rpc, "confirmed");
const payer = loadKeypair(cli.keypair);
const feedId = parseFeedId(cli.values.get("feed-id")!);
const profile = resolveMimirProgramProfile({
  cluster: "localnet",
  ...(cli.values.has("program-id") ? { programId: new PublicKey(cli.values.get("program-id")!) } : {}),
});
const programId = profile.programId;
const feedTwap = findFeedTwapPda(feedId, Number(cli.values.get("twap-version") ?? "0"), programId)[0];
const adminConfig = findAdminConfigPda(1, programId)[0];
const currentProof = new PublicKey(cli.values.get("current-proof")!);
const staleProof = new PublicKey(cli.values.get("stale-proof")!);
const close = (target: PublicKey) => createCloseStaleProofOrBucketV1Instruction({
  caller: payer.publicKey, target, feedTwap, adminConfig, recipient: payer.publicKey, programId,
});

const currentBefore = await readRequired(connection, currentProof);
const closeCurrentError = await expectSimulationFailure(connection, payer, [close(currentProof)]);
const currentAfter = await readRequired(connection, currentProof);
if (currentAfter.lamports !== currentBefore.lamports || !currentAfter.data.equals(currentBefore.data)) {
  throw new Error("CurrentProofChangedAfterRejectedClose");
}

const staleBefore = await readRequired(connection, staleProof);
if (!staleBefore.owner.equals(programId)) throw new Error("StaleProofOwner");
const recipientBefore = await connection.getBalance(payer.publicKey, "confirmed");
const closeStale = await sendInstructions(connection, payer, [close(staleProof)]);
const recipientAfter = await connection.getBalance(payer.publicKey, "confirmed");
const staleAfter = await connection.getAccountInfo(staleProof, "confirmed");
const reclaimed = assertStaleProofReclaimed({
  staleLamportsBefore: staleBefore.lamports, recipientBefore, recipientAfter, fee: closeStale.fee, staleAfter,
});

console.log(JSON.stringify({
  schema: "mimir-localnet-native-proof-recovery-v1",
  programId: programId.toBase58(),
  feedId: feedId.toString("hex"),
  closeCurrentRejected: closeCurrentError,
  closeStaleSignature: closeStale.signature,
  reclaimedLamports: reclaimed,
}, null, 2));
