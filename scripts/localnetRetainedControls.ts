import { readFileSync } from "node:fs";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { decodeFeedSnapshotHeader, decodeFeedTwapStateHeader, decodeSourceObservationRingV1Header } from "../src/codec.js";
import { SOURCE_RING_V1_HEADER_LEN, SourceAdapterType } from "../src/constants.js";

export interface LocalnetCliArgs {
  rpc: string;
  keypair: string;
  values: Map<string, string>;
}

export function parseLocalnetCliArgs(argv: readonly string[], required: readonly string[]): LocalnetCliArgs {
  const values = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index]!;
    const value = argv[index + 1];
    if (!flag.startsWith("--") || value === undefined || value.startsWith("--")) {
      throw new Error(`InvalidCliArgument:${flag}`);
    }
    values.set(flag.slice(2), value);
  }
  for (const name of ["rpc", "keypair", ...required]) {
    if (!values.has(name)) throw new Error(`MissingCliArgument:--${name}`);
  }
  return { rpc: values.get("rpc")!, keypair: values.get("keypair")!, values };
}

export function loadKeypair(path: string): Keypair {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8")) as number[]));
}

export function parseFeedId(hex: string): Buffer {
  const feedId = Buffer.from(hex, "hex");
  if (feedId.length !== 32 || feedId.toString("hex") !== hex.toLowerCase()) throw new Error("InvalidFeedIdHex");
  return feedId;
}

export function assertDammRingMaterialized(data: Uint8Array, feedId: Uint8Array, sourceIndex: number) {
  if (data.length !== SOURCE_RING_V1_HEADER_LEN) throw new Error(`DammRingLength:${data.length}`);
  const ring = decodeSourceObservationRingV1Header(data);
  if (ring.adapterType !== SourceAdapterType.MeteoraDammV2) throw new Error(`DammRingAdapter:${ring.adapterType}`);
  if (!Buffer.from(ring.feedId).equals(Buffer.from(feedId)) || ring.sourceIndex !== sourceIndex || ring.ringVersion !== 1) {
    throw new Error("DammRingBinding");
  }
  return ring;
}

export interface RevisionState {
  twapRevision: bigint;
  snapshotRevision: bigint;
  sourceMask: bigint;
  sourceCount: number;
}

export function readRevisionState(twapData: Uint8Array, snapshotData: Uint8Array): RevisionState {
  const twap = decodeFeedTwapStateHeader(twapData);
  const snapshot = decodeFeedSnapshotHeader(snapshotData);
  return { twapRevision: twap.revision, snapshotRevision: snapshot.snapshotRevision,
    sourceMask: twap.sourceMask, sourceCount: snapshot.sourceCount };
}

export function assertRevisionAdvance(
  before: RevisionState,
  after: RevisionState,
  expected: { expectedNewTwapRevision: bigint; expectedNewSnapshotRevision: bigint },
  minSources: number,
): void {
  if (after.twapRevision !== before.twapRevision + 1n || after.twapRevision !== expected.expectedNewTwapRevision) {
    throw new Error(`TwapRevisionDidNotAdvance:${before.twapRevision}->${after.twapRevision}`);
  }
  if (after.snapshotRevision !== before.snapshotRevision + 1n ||
      after.snapshotRevision !== expected.expectedNewSnapshotRevision) {
    throw new Error(`SnapshotRevisionDidNotAdvance:${before.snapshotRevision}->${after.snapshotRevision}`);
  }
  let maskCount = 0;
  for (let mask = after.sourceMask; mask !== 0n; mask >>= 1n) maskCount += Number(mask & 1n);
  if (after.sourceCount < minSources || maskCount !== after.sourceCount) {
    throw new Error(`MultiSourceSnapshotMismatch:${maskCount}/${after.sourceCount}`);
  }
}

export function assertStaleProofReclaimed(args: {
  staleLamportsBefore: number;
  recipientBefore: number;
  recipientAfter: number;
  fee: number;
  staleAfter: { lamports: number; data: Uint8Array } | null;
}): number {
  const reclaimed = args.recipientAfter - args.recipientBefore + args.fee;
  if (Math.abs(reclaimed - args.staleLamportsBefore) > 16) {
    throw new Error(`StaleCloseReclaimed:${reclaimed}/${args.staleLamportsBefore}`);
  }
  if (args.staleAfter !== null && (args.staleAfter.lamports !== 0 || args.staleAfter.data.length !== 0)) {
    throw new Error("StaleProofNotClosed");
  }
  return reclaimed;
}

export async function sendInstructions(connection: Connection, payer: Keypair, instructions: readonly TransactionInstruction[]) {
  const latest = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: payer.publicKey, ...latest }).add(...instructions);
  tx.sign(payer);
  const fee = (await connection.getFeeForMessage(tx.compileMessage(), "confirmed")).value ?? 0;
  const signature = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  const result = await connection.confirmTransaction({ signature, ...latest }, "confirmed");
  if (result.value.err) throw new Error(`TransactionFailed:${signature}:${JSON.stringify(result.value.err)}`);
  return { signature, fee };
}

export async function expectSimulationFailure(connection: Connection, payer: Keypair, instructions: readonly TransactionInstruction[]) {
  const latest = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: payer.publicKey, ...latest }).add(...instructions);
  tx.sign(payer);
  const simulation = await connection.simulateTransaction(tx);
  if (simulation.value.err === null) throw new Error("ExpectedFailureSucceeded");
  return simulation.value.err;
}

export async function readRequired(connection: Connection, address: PublicKey) {
  const account = await connection.getAccountInfo(address, "confirmed");
  if (!account) throw new Error(`MissingAccount:${address.toBase58()}`);
  return account;
}
