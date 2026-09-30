import { readFileSync } from "node:fs";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { decodeFeedSnapshotHeader, decodeFeedTwapStateHeader, decodeSourceObservationRingV1Header } from "../src/codec.js";
import {
  MAX_SOURCE_INDEX,
  MAX_TWAP_AGGREGATION_SOURCES,
  MIMIR_NATIVE_TWAP_PROOF_KIND_RAYDIUM_CPMM_OBSERVATION_STATE,
  MIMIR_ORACLE_FLAG_SINGLE_SOURCE_NATIVE_TWAP,
  NATIVE_TWAP_PROOF_HEADER_LEN,
  NATIVE_TWAP_PROOF_MAGIC,
  NATIVE_TWAP_PROOF_OFFSETS,
  SOURCE_RING_V1_HEADER_LEN,
  SourceAdapterType,
  TwapStatus,
} from "../src/constants.js";
import { findNativeTwapProofPda } from "../src/pda.js";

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
  return parseKeypairJson(() => readFileSync(path, "utf8"));
}

export function parseKeypairJson(read: () => string): Keypair {
  try {
    const bytes: unknown = JSON.parse(read());
    if (!Array.isArray(bytes) || bytes.length !== 64 || !bytes.every((b) => Number.isInteger(b) && b >= 0 && b <= 255)) {
      throw new Error();
    }
    return Keypair.fromSecretKey(Uint8Array.from(bytes));
  } catch {
    throw new Error("InvalidKeypairFile");
  }
}

export function parseBoundedInteger(value: string | undefined, min: number, max: number, name: string): number {
  const parsed = value !== undefined && /^[0-9]+$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) throw new Error(`InvalidCliArgument:--${name}`);
  return parsed;
}

export function parseDammRefreshBounds(values: Map<string, string>) {
  return {
    dammSourceIndex: parseBoundedInteger(values.get("damm-source-index"), 0, MAX_SOURCE_INDEX, "damm-source-index"),
    minSources: parseBoundedInteger(values.get("min-sources") ?? "2", 2, MAX_TWAP_AGGREGATION_SOURCES, "min-sources"),
  };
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
  if (!Number.isSafeInteger(minSources) || minSources < 2 || minSources > MAX_TWAP_AGGREGATION_SOURCES) {
    throw new Error("InvalidMinSources");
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

export function assertNativeProofFixture(args: {
  address: PublicKey;
  owner: PublicKey;
  data: Uint8Array;
  programId: PublicKey;
  feedId: Uint8Array;
  twap: { feedId: Uint8Array; twapVersion: number; revision: bigint };
  current: boolean;
}): void {
  const data = Buffer.from(args.data);
  const o = NATIVE_TWAP_PROOF_OFFSETS;
  if (!args.owner.equals(args.programId)) throw new Error("NativeProofOwner");
  if (!Buffer.from(args.twap.feedId).equals(Buffer.from(args.feedId))) throw new Error("NativeProofTwapBinding");
  if (data.length !== NATIVE_TWAP_PROOF_HEADER_LEN || !data.subarray(o.magic, o.magic + 8).equals(Buffer.from(NATIVE_TWAP_PROOF_MAGIC)) ||
      data.readUInt16LE(o.version) !== 0 || data.readUInt16LE(o.headerLen) !== NATIVE_TWAP_PROOF_HEADER_LEN ||
      data.readUInt16LE(o.flags) !== MIMIR_ORACLE_FLAG_SINGLE_SOURCE_NATIVE_TWAP ||
      data[o.proofKind] !== MIMIR_NATIVE_TWAP_PROOF_KIND_RAYDIUM_CPMM_OBSERVATION_STATE || data[o.status] !== TwapStatus.Active) {
    throw new Error("NativeProofLayout");
  }
  const sourceIndex = data[o.sourceIndex]!;
  if (!data.subarray(o.feedId, o.feedId + 32).equals(Buffer.from(args.feedId)) ||
      data.readUInt16LE(o.twapVersion) !== args.twap.twapVersion || sourceIndex > MAX_SOURCE_INDEX) {
    throw new Error("NativeProofBinding");
  }
  const [pda, bump] = findNativeTwapProofPda(args.feedId, args.twap.twapVersion, sourceIndex,
    new PublicKey(data.subarray(o.observationState, o.observationState + 32)), args.programId);
  if (!pda.equals(args.address) || data[o.proofBump] !== bump) throw new Error("NativeProofAddress");
  const proofRevision = data.readBigUInt64LE(o.proofRevision);
  const proofTwapRevision = data.readBigUInt64LE(o.twapRevision);
  const isCurrent = proofTwapRevision === args.twap.revision;
  if (proofRevision !== proofTwapRevision || proofTwapRevision > args.twap.revision || isCurrent !== args.current) {
    throw new Error("NativeProofRevision");
  }
}

export function assertExpectedInstructionError(err: unknown, instructionIndex: number, customCode: number): void {
  const detail = (err as { InstructionError?: unknown } | null)?.InstructionError;
  if (!Array.isArray(detail) || detail[0] !== instructionIndex ||
      (detail[1] as { Custom?: unknown } | null)?.Custom !== customCode) {
    throw new Error("UnexpectedSimulationFailure");
  }
}

export async function expectSimulationFailure(
  connection: Connection,
  payer: Keypair,
  instructions: readonly TransactionInstruction[],
  expected: { instructionIndex: number; customCode: number },
) {
  const latest = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: payer.publicKey, ...latest }).add(...instructions);
  tx.sign(payer);
  const simulation = await connection.simulateTransaction(tx);
  if (simulation.value.err === null) throw new Error("ExpectedFailureSucceeded");
  assertExpectedInstructionError(simulation.value.err, expected.instructionIndex, expected.customCode);
  return simulation.value.err;
}

export async function readRequired(connection: Connection, address: PublicKey) {
  const account = await connection.getAccountInfo(address, "confirmed");
  if (!account) throw new Error(`MissingAccount:${address.toBase58()}`);
  return account;
}
