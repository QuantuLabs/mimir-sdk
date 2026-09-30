import { Connection, PublicKey } from "@solana/web3.js";
import { createCloseStaleProofOrBucketV1Instruction } from "../src/instructions.js";
import { findAdminConfigPda, findFeedTwapPda } from "../src/pda.js";
import { resolveMimirProgramProfile } from "../src/constants.js";
import { decodeFeedTwapStateHeader } from "../src/codec.js";
import { MIMIR_ERROR_NAMES } from "../src/errors.js";
import {
  assertNativeProofFixture,
  assertStaleProofReclaimed,
  expectSimulationFailure,
  loadKeypair,
  parseBoundedInteger,
  parseFeedId,
  parseLocalnetCliArgs,
  readRequired,
  sendInstructions,
} from "./localnetRetainedControls.js";

// Usage: tsx scripts/localnet-native-proof-recovery.ts --rpc <url> --keypair <path> --feed-id <hex>
//   --current-proof <base58> --stale-proof <base58> [--twap-version <n>] [--program-id <base58>]
const cli = parseLocalnetCliArgs(process.argv.slice(2), ["feed-id", "current-proof", "stale-proof"]);
const twapVersion = parseBoundedInteger(cli.values.get("twap-version") ?? "0", 0, 0xffff, "twap-version");
const feedId = parseFeedId(cli.values.get("feed-id")!);
const connection = new Connection(cli.rpc, "confirmed");
const payer = loadKeypair(cli.keypair);
const profile = resolveMimirProgramProfile({
  cluster: "localnet",
  ...(cli.values.has("program-id") ? { programId: new PublicKey(cli.values.get("program-id")!) } : {}),
});
const programId = profile.programId;
const feedTwap = findFeedTwapPda(feedId, twapVersion, programId)[0];
const adminConfig = findAdminConfigPda(1, programId)[0];
const currentProof = new PublicKey(cli.values.get("current-proof")!);
const staleProof = new PublicKey(cli.values.get("stale-proof")!);
const close = (target: PublicKey) => createCloseStaleProofOrBucketV1Instruction({
  caller: payer.publicKey, target, feedTwap, adminConfig, recipient: payer.publicKey, programId,
});

const unexpectedTwapRevision = Number(Object.entries(MIMIR_ERROR_NAMES).find(([, name]) => name === "UnexpectedTwapRevision")![0]);
const twapAccount = await readRequired(connection, feedTwap);
if (!twapAccount.owner.equals(programId)) throw new Error("FeedTwapOwner");
const twap = decodeFeedTwapStateHeader(twapAccount.data);
const currentBefore = await readRequired(connection, currentProof);
assertNativeProofFixture({ address: currentProof, ...currentBefore, programId, feedId, twap, current: true });
const closeCurrentError = await expectSimulationFailure(connection, payer, [close(currentProof)],
  { instructionIndex: 0, customCode: unexpectedTwapRevision });
const currentAfter = await readRequired(connection, currentProof);
if (currentAfter.lamports !== currentBefore.lamports || !currentAfter.data.equals(currentBefore.data)) {
  throw new Error("CurrentProofChangedAfterRejectedClose");
}

const staleBefore = await readRequired(connection, staleProof);
assertNativeProofFixture({ address: staleProof, ...staleBefore, programId, feedId, twap, current: false });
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
