import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  FEED_CONFIG_HEADER_LEN,
  FEED_SNAPSHOT_MIN_HEADER_LEN,
  FEED_TWAP_HEADER_LEN,
  MIMIR_PROGRAM_ID,
  ORACLE_REGISTRY_HEADER_LEN,
  SOURCE_CONFIG_HEADER_LEN,
  SOURCE_RING_HEADER_LEN,
  SOURCING_PLAN_HEADER_LEN,
} from "../src/constants.js";
import type { CompactSourceRingArgs } from "../src/index.js";

const LOCALNET_FIXTURE_UPSERT_SNAPSHOT_TAG = 1;
const LOCALNET_FIXTURE_UPSERT_FEED_CONFIG_TAG = 2;
const LOCALNET_FIXTURE_UPSERT_REGISTRY_TAG = 3;
const LOCALNET_FIXTURE_UPSERT_SOURCING_PLAN_TAG = 4;
const LOCALNET_FIXTURE_UPSERT_SOURCE_CONFIG_TAG = 5;
const LOCALNET_FIXTURE_UPSERT_FEED_TWAP_TAG = 6;
const LOCALNET_FIXTURE_UPSERT_SOURCE_RING_TAG = 7;
const LOCALNET_FIXTURE_UPSERT_SOURCE_RING_COMPACT_TAG = 16;
const LOCALNET_FIXTURE_UPSERT_SOURCE_RING_COMPACT_LEN = 175;

type LocalnetFixtureCluster = "localnet";

interface LocalnetFixtureGuard {
  cluster: LocalnetFixtureCluster;
}

function assertLocalnetFixtureAllowed(args: LocalnetFixtureGuard): void {
  if (
    args.cluster !== "localnet" ||
    process.env.MIMIR_ALLOW_UNVERIFIED_TEST_FIXTURES !== "1"
  ) {
    throw new Error("UnsafeFixtureRequiresLocalnetEnv");
  }
}

function putBytes(out: Buffer, offset: number, value: Uint8Array): number {
  if (value.length !== 32) throw new Error("Expected32Bytes");
  Buffer.from(value).copy(out, offset);
  return offset + 32;
}

function putU128(out: Buffer, offset: number, value: bigint): number {
  out.writeBigUInt64LE(value & ((1n << 64n) - 1n), offset);
  out.writeBigUInt64LE(value >> 64n, offset + 8);
  return offset + 16;
}

export function encodeLocalnetFixtureUpsertSnapshotData(
  snapshotHeader: Uint8Array,
): Buffer {
  if (snapshotHeader.length !== FEED_SNAPSHOT_MIN_HEADER_LEN) {
    throw new Error("InvalidSnapshotHeaderLength");
  }
  return Buffer.concat([
    Buffer.from([LOCALNET_FIXTURE_UPSERT_SNAPSHOT_TAG]),
    Buffer.from(snapshotHeader),
  ]);
}

export function createLocalnetFixtureUpsertSnapshotInstruction(args: {
  payer: PublicKey;
  snapshot: PublicKey;
  snapshotHeader: Uint8Array;
  cluster: LocalnetFixtureCluster;
  programId?: PublicKey;
}): TransactionInstruction {
  assertLocalnetFixtureAllowed(args);
  return new TransactionInstruction({
    programId: args.programId ?? MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.snapshot, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: encodeLocalnetFixtureUpsertSnapshotData(args.snapshotHeader),
  });
}

export function encodeLocalnetFixtureUpsertFeedConfigData(
  feedConfigHeader: Uint8Array,
): Buffer {
  if (feedConfigHeader.length !== FEED_CONFIG_HEADER_LEN) {
    throw new Error("InvalidFeedConfigHeaderLength");
  }
  return Buffer.concat([
    Buffer.from([LOCALNET_FIXTURE_UPSERT_FEED_CONFIG_TAG]),
    Buffer.from(feedConfigHeader),
  ]);
}

export function createLocalnetFixtureUpsertFeedConfigInstruction(args: {
  payer: PublicKey;
  feedConfig: PublicKey;
  feedConfigHeader: Uint8Array;
  cluster: LocalnetFixtureCluster;
  programId?: PublicKey;
}): TransactionInstruction {
  assertLocalnetFixtureAllowed(args);
  return new TransactionInstruction({
    programId: args.programId ?? MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.feedConfig, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: encodeLocalnetFixtureUpsertFeedConfigData(args.feedConfigHeader),
  });
}

export function encodeLocalnetFixtureUpsertRegistryData(
  registryHeader: Uint8Array,
): Buffer {
  if (registryHeader.length !== ORACLE_REGISTRY_HEADER_LEN) {
    throw new Error("InvalidRegistryHeaderLength");
  }
  return Buffer.concat([
    Buffer.from([LOCALNET_FIXTURE_UPSERT_REGISTRY_TAG]),
    Buffer.from(registryHeader),
  ]);
}

export function createLocalnetFixtureUpsertRegistryInstruction(args: {
  payer: PublicKey;
  registry: PublicKey;
  registryHeader: Uint8Array;
  cluster: LocalnetFixtureCluster;
  programId?: PublicKey;
}): TransactionInstruction {
  assertLocalnetFixtureAllowed(args);
  return new TransactionInstruction({
    programId: args.programId ?? MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.registry, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: encodeLocalnetFixtureUpsertRegistryData(args.registryHeader),
  });
}

export function encodeLocalnetFixtureUpsertSourcingPlanData(
  sourcingPlanHeader: Uint8Array,
): Buffer {
  if (sourcingPlanHeader.length !== SOURCING_PLAN_HEADER_LEN) {
    throw new Error("InvalidSourcingPlanHeaderLength");
  }
  return Buffer.concat([
    Buffer.from([LOCALNET_FIXTURE_UPSERT_SOURCING_PLAN_TAG]),
    Buffer.from(sourcingPlanHeader),
  ]);
}

export function createLocalnetFixtureUpsertSourcingPlanInstruction(args: {
  payer: PublicKey;
  sourcingPlan: PublicKey;
  sourcingPlanHeader: Uint8Array;
  cluster: LocalnetFixtureCluster;
  programId?: PublicKey;
}): TransactionInstruction {
  assertLocalnetFixtureAllowed(args);
  return new TransactionInstruction({
    programId: args.programId ?? MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourcingPlan, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: encodeLocalnetFixtureUpsertSourcingPlanData(args.sourcingPlanHeader),
  });
}

export function encodeLocalnetFixtureUpsertSourceConfigData(
  sourceConfigHeader: Uint8Array,
): Buffer {
  if (sourceConfigHeader.length !== SOURCE_CONFIG_HEADER_LEN) {
    throw new Error("InvalidSourceConfigHeaderLength");
  }
  return Buffer.concat([
    Buffer.from([LOCALNET_FIXTURE_UPSERT_SOURCE_CONFIG_TAG]),
    Buffer.from(sourceConfigHeader),
  ]);
}

export function createLocalnetFixtureUpsertSourceConfigInstruction(args: {
  payer: PublicKey;
  sourceConfig: PublicKey;
  sourceConfigHeader: Uint8Array;
  cluster: LocalnetFixtureCluster;
  programId?: PublicKey;
}): TransactionInstruction {
  assertLocalnetFixtureAllowed(args);
  return new TransactionInstruction({
    programId: args.programId ?? MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: encodeLocalnetFixtureUpsertSourceConfigData(args.sourceConfigHeader),
  });
}

export function encodeLocalnetFixtureUpsertFeedTwapData(
  feedTwapHeader: Uint8Array,
): Buffer {
  if (feedTwapHeader.length !== FEED_TWAP_HEADER_LEN) {
    throw new Error("InvalidFeedTwapHeaderLength");
  }
  return Buffer.concat([
    Buffer.from([LOCALNET_FIXTURE_UPSERT_FEED_TWAP_TAG]),
    Buffer.from(feedTwapHeader),
  ]);
}

export function createLocalnetFixtureUpsertFeedTwapInstruction(args: {
  payer: PublicKey;
  feedTwap: PublicKey;
  feedTwapHeader: Uint8Array;
  cluster: LocalnetFixtureCluster;
  programId?: PublicKey;
}): TransactionInstruction {
  assertLocalnetFixtureAllowed(args);
  return new TransactionInstruction({
    programId: args.programId ?? MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.feedTwap, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: encodeLocalnetFixtureUpsertFeedTwapData(args.feedTwapHeader),
  });
}

export function encodeLocalnetFixtureUpsertSourceRingData(
  sourceRingHeader: Uint8Array,
): Buffer {
  if (sourceRingHeader.length !== SOURCE_RING_HEADER_LEN) {
    throw new Error("InvalidSourceRingHeaderLength");
  }
  return Buffer.concat([
    Buffer.from([LOCALNET_FIXTURE_UPSERT_SOURCE_RING_TAG]),
    Buffer.from(sourceRingHeader),
  ]);
}

export function createLocalnetFixtureUpsertSourceRingInstruction(args: {
  payer: PublicKey;
  sourceRing: PublicKey;
  sourceConfig: PublicKey;
  sourceRingHeader: Uint8Array;
  cluster: LocalnetFixtureCluster;
  programId?: PublicKey;
}): TransactionInstruction {
  assertLocalnetFixtureAllowed(args);
  return new TransactionInstruction({
    programId: args.programId ?? MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceRing, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: encodeLocalnetFixtureUpsertSourceRingData(args.sourceRingHeader),
  });
}

export function encodeLocalnetFixtureUpsertSourceRingCompactData(
  args: CompactSourceRingArgs,
): Buffer {
  if (
    args.lastObservationHash.length !== 32 ||
    args.selectedPlanHash.length !== 32
  ) {
    throw new Error("Expected32Bytes");
  }
  if (
    args.sampleCount === 0 ||
    args.capacity === 0 ||
    args.sampleCount > args.capacity ||
    args.head >= args.capacity ||
    args.oldestSlot > args.newestSlot ||
    args.lastActivitySlot > args.newestSlot ||
    args.lastPriceX64 === 0n ||
    args.lastConfidenceBps > 10_000 ||
    args.lastSpreadBps > 10_000 ||
    args.lastDepthTo50BpsNative === 0n ||
    args.lastLiquidityNative === 0n ||
    args.cumulativePriceX64 === 0n ||
    args.cumulativeSlotDelta === 0n
  ) {
    throw new Error("InvalidCompactSourceRingArgs");
  }
  const out = Buffer.alloc(1 + LOCALNET_FIXTURE_UPSERT_SOURCE_RING_COMPACT_LEN);
  let offset = 0;
  out[offset] = LOCALNET_FIXTURE_UPSERT_SOURCE_RING_COMPACT_TAG;
  offset += 1;
  out.writeUInt16LE(args.ringVersion, offset);
  offset += 2;
  out[offset] = args.observationKind;
  offset += 1;
  out.writeUInt16LE(args.sampleCount, offset);
  offset += 2;
  out.writeUInt16LE(args.capacity, offset);
  offset += 2;
  out.writeUInt16LE(args.head, offset);
  offset += 2;
  out.writeUInt16LE(args.minSlotGap, offset);
  offset += 2;
  out.writeBigUInt64LE(args.newestSlot, offset);
  offset += 8;
  out.writeBigUInt64LE(args.oldestSlot, offset);
  offset += 8;
  out.writeBigUInt64LE(args.lastActivitySlot, offset);
  offset += 8;
  offset = putU128(out, offset, args.lastPriceX64);
  out.writeUInt16LE(args.lastConfidenceBps, offset);
  offset += 2;
  out.writeUInt16LE(args.lastSpreadBps, offset);
  offset += 2;
  offset = putU128(out, offset, args.lastDepthTo50BpsNative);
  offset = putU128(out, offset, args.lastLiquidityNative);
  offset = putU128(out, offset, args.cumulativePriceX64);
  out.writeBigUInt64LE(args.cumulativeSlotDelta, offset);
  offset += 8;
  offset = putBytes(out, offset, args.lastObservationHash);
  putBytes(out, offset, args.selectedPlanHash);
  return out;
}

export function createLocalnetFixtureUpsertSourceRingCompactInstruction(args: {
  payer: PublicKey;
  sourceRing: PublicKey;
  sourceConfig: PublicKey;
  ring: CompactSourceRingArgs;
  cluster: LocalnetFixtureCluster;
  programId?: PublicKey;
}): TransactionInstruction {
  assertLocalnetFixtureAllowed(args);
  return new TransactionInstruction({
    programId: args.programId ?? MIMIR_PROGRAM_ID,
    keys: [
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: args.sourceRing, isSigner: false, isWritable: true },
      { pubkey: args.sourceConfig, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: encodeLocalnetFixtureUpsertSourceRingCompactData(args.ring),
  });
}
