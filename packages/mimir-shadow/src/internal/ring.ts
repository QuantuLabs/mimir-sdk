// Exact direct-orientation extraction of runner serializeShadowLiveSourceRingHeader.
import { Buffer } from "buffer";
import { sha256 } from "@noble/hashes/sha256";
import { PublicKey } from "./public-key.js";
import type { ExtractedObservationParts, ObserverSource } from "./observe.js";

const U64_MAX = (1n << 64n) - 1n;
const U128_MAX = (1n << 128n) - 1n;
const SOURCE_RING_HEADER_LEN = 384;
const SOURCE_RING_MAGIC = "MIMIRRNG";
const SOURCE_STATUS_ACTIVE = 0;
const SOURCE_OBSERVATION_KIND_SPOT = 0;
const SOURCING_PLAN_OFFSET_PLAN_HASH = 196;
const RING_OFFSETS = {
  magic: 0, version: 8, headerLen: 10, feedId: 16, sourceIndex: 48,
  status: 49, ringVersion: 50, adapterType: 52, observationKind: 53,
  sampleCount: 54, capacity: 56, head: 58, minSlotGap: 60,
  newestSlot: 64, oldestSlot: 72, lastActivitySlot: 80, lastPriceX64: 88,
  lastConfidenceBps: 104, lastSpreadBps: 106, lastDepthTo50BpsNative: 112,
  lastLiquidityNative: 128, cumulativePriceX64: 144, cumulativeSlotDelta: 160,
  sourceConfigRevision: 168, sourceSetRevision: 176, lastObservationHash: 184,
  sourceConfig: 216, poolOrMarket: 248, selectedPlanHash: 280, bump: 312,
  lastEconLossFloorNative: 320, lastCapitalRequiredFloorNative: 336,
  lastFeeRatePpm: 352, econLossBandBps: 360, sourceWeightBps: 362,
  routeCorrelationGroup: 364, capModelFlags: 366, feeSource: 368,
} as const;

function assertU128(value: bigint): void {
  if (value < 0n || value > U128_MAX) throw new Error("ArithmeticOverflow");
}

function writeU128LE(data: Buffer, offset: number, value: bigint): void {
  assertU128(value);
  data.writeBigUInt64LE(value & U64_MAX, offset);
  data.writeBigUInt64LE(value >> 64n, offset + 8);
}

function writeU64LE(data: Buffer, offset: number, value: bigint): void {
  if (value < 0n || value > U64_MAX) throw new Error("ArithmeticOverflow");
  data.writeBigUInt64LE(value, offset);
}

function decimal(value: string, nonZero = false, u64 = false): bigint {
  if (!/^\d+$/.test(value)) throw new Error("Invalid decimal");
  const parsed = BigInt(value);
  if ((nonZero && parsed === 0n) || parsed > (u64 ? U64_MAX : U128_MAX)) {
    throw new Error("Invalid decimal");
  }
  return parsed;
}

function u16(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 65_535) {
    throw new Error("Invalid decimal");
  }
  return value;
}

function u8(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 255) {
    throw new Error("Invalid decimal");
  }
  return value;
}

export function serializeCurrentSourceRing(args: {
  feedId: Uint8Array;
  planData: Uint8Array;
  source: ObserverSource;
  parts: ExtractedObservationParts;
  slot: bigint;
}): Uint8Array {
  if (args.feedId.length !== 32 || args.feedId.every((byte) => byte === 0)) {
    throw new Error("Invalid oracle feed id");
  }
  const plan = Buffer.from(args.planData);
  const planHash = plan.subarray(
    SOURCING_PLAN_OFFSET_PLAN_HASH,
    SOURCING_PLAN_OFFSET_PLAN_HASH + 32,
  );
  if (planHash.length !== 32 || planHash.every((byte) => byte === 0)) {
    throw new Error("Invalid sourcing_plan account bytes");
  }
  const sourceConfigRevision = decimal(args.source.sourceConfigRevision, true, true);
  const sourceSetRevision = decimal(args.source.sourceSetRevision, true, true);
  const priceX64 = args.parts.priceX64;
  const depth = args.parts.depthTo50BpsNative;
  const liquidity = args.parts.liquidityNative;
  assertU128(priceX64);
  assertU128(depth);
  assertU128(liquidity);
  if (priceX64 === 0n || depth === 0n || liquidity === 0n) {
    throw new Error("Invalid source ring observation");
  }
  const lastObservationHash = Buffer.from(sha256(Buffer.concat([
    Buffer.from("MIMIR_SHADOW_LIVE_SOURCE_V1"),
    Buffer.from(args.feedId),
    Buffer.from([args.source.sourceIndex]),
    Buffer.from(priceX64.toString()),
    Buffer.from(args.slot.toString()),
  ])));
  const data = Buffer.alloc(SOURCE_RING_HEADER_LEN);
  data.write(SOURCE_RING_MAGIC, RING_OFFSETS.magic, "ascii");
  data.writeUInt16LE(0, RING_OFFSETS.version);
  data.writeUInt16LE(SOURCE_RING_HEADER_LEN, RING_OFFSETS.headerLen);
  Buffer.from(args.feedId).copy(data, RING_OFFSETS.feedId);
  data[RING_OFFSETS.sourceIndex] = args.source.sourceIndex;
  data[RING_OFFSETS.status] = SOURCE_STATUS_ACTIVE;
  data.writeUInt16LE(0, RING_OFFSETS.ringVersion);
  data[RING_OFFSETS.adapterType] = args.source.adapterType;
  data[RING_OFFSETS.observationKind] = SOURCE_OBSERVATION_KIND_SPOT;
  data.writeUInt16LE(1, RING_OFFSETS.sampleCount);
  data.writeUInt16LE(1, RING_OFFSETS.capacity);
  data.writeUInt16LE(0, RING_OFFSETS.head);
  data.writeUInt16LE(0, RING_OFFSETS.minSlotGap);
  writeU64LE(data, RING_OFFSETS.newestSlot, args.slot);
  writeU64LE(data, RING_OFFSETS.oldestSlot, args.slot);
  writeU64LE(data, RING_OFFSETS.lastActivitySlot, args.slot);
  writeU128LE(data, RING_OFFSETS.lastPriceX64, priceX64);
  data.writeUInt16LE(u16(args.parts.confidenceBps), RING_OFFSETS.lastConfidenceBps);
  data.writeUInt16LE(u16(args.parts.spreadBps), RING_OFFSETS.lastSpreadBps);
  writeU128LE(data, RING_OFFSETS.lastDepthTo50BpsNative, depth);
  writeU128LE(data, RING_OFFSETS.lastLiquidityNative, liquidity);
  writeU128LE(data, RING_OFFSETS.cumulativePriceX64, priceX64);
  writeU64LE(data, RING_OFFSETS.cumulativeSlotDelta, 1n);
  writeU64LE(data, RING_OFFSETS.sourceConfigRevision, sourceConfigRevision);
  writeU64LE(data, RING_OFFSETS.sourceSetRevision, sourceSetRevision);
  lastObservationHash.copy(data, RING_OFFSETS.lastObservationHash);
  new PublicKey(args.source.sourceConfig).toBuffer().copy(data, RING_OFFSETS.sourceConfig);
  new PublicKey(args.source.sourceAddress).toBuffer().copy(data, RING_OFFSETS.poolOrMarket);
  planHash.copy(data, RING_OFFSETS.selectedPlanHash);
  data[RING_OFFSETS.bump] = 0;
  writeU128LE(data, RING_OFFSETS.lastEconLossFloorNative, args.parts.cap.economicLossFloorNative);
  writeU128LE(data, RING_OFFSETS.lastCapitalRequiredFloorNative, args.parts.cap.capitalRequiredFloorNative);
  writeU64LE(data, RING_OFFSETS.lastFeeRatePpm, args.parts.cap.feeRatePpm);
  data.writeUInt16LE(u16(args.parts.cap.econLossBandBps), RING_OFFSETS.econLossBandBps);
  data.writeUInt16LE(u16(args.parts.cap.sourceWeightBps), RING_OFFSETS.sourceWeightBps);
  data.writeUInt16LE(u16(args.parts.cap.routeCorrelationGroup), RING_OFFSETS.routeCorrelationGroup);
  data.writeUInt16LE(u16(args.parts.cap.capModelFlags), RING_OFFSETS.capModelFlags);
  data[RING_OFFSETS.feeSource] = u8(args.parts.cap.feeSource);
  return new Uint8Array(data);
}
