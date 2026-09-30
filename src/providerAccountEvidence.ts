import { createHash } from "node:crypto";
import { PublicKey, type Commitment } from "@solana/web3.js";
import {
  computeTierAAnchorPolicyHash,
  type TierAAnchorPolicy,
} from "./anchorPolicy.js";
import {
  freshBytes,
  freshNumberRecord,
} from "./internal/canonicalAuthority.js";

const PUBLIC_PYTH_PRICE_UPDATE_V2_ACCOUNT_DISCRIMINATOR =
  freshBytes("PYTH_PRICE_UPDATE_V2_ACCOUNT_DISCRIMINATOR");
const PRIVATE_PYTH_PRICE_UPDATE_V2_ACCOUNT_DISCRIMINATOR =
  freshBytes("PYTH_PRICE_UPDATE_V2_ACCOUNT_DISCRIMINATOR");
const AnchorProvider = freshNumberRecord("AnchorProvider");

const U64_MAX = (1n << 64n) - 1n;

export const TIER_A_PROVIDER_ACCOUNT_DATA_HASH_DOMAIN =
  "MIMIR_PROVIDER_ACCOUNT_DATA_V1";

export const PYTH_PRICE_ACCOUNT_MAGIC = 0xa1b2c3d4;
export const PYTH_PRICE_ACCOUNT_VERSION = 2;
export const PYTH_PRICE_ACCOUNT_TYPE = 3;
export const PYTH_PRICE_TYPE_PRICE = 1;
export const PYTH_PRICE_STATUS_TRADING = 1;
export const PYTH_MAX_COMPONENT_PRICES = 32;
export const PYTH_PRICE_ACCOUNT_MIN_SIZE = 240;
export const PYTH_PRICE_COMPONENT_SIZE = 96;
export const PYTH_PRICE_UPDATE_V2_ACCOUNT_LEN = 134;
export const PYTH_PRICE_UPDATE_V2_FULL_VERIFICATION_LEVEL = 255;
export const PYTH_PRICE_UPDATE_V2_ACCOUNT_DISCRIMINATOR =
  PUBLIC_PYTH_PRICE_UPDATE_V2_ACCOUNT_DISCRIMINATOR;

export interface PythPriceInfo {
  priceComponent: bigint;
  confidenceComponent: bigint;
  status: number;
  corporateAction: number;
  publishSlot: bigint;
}

export interface PythPriceAccountData {
  magic: number;
  version: number;
  accountType: number;
  size: number;
  priceType: number;
  exponent: number;
  numComponentPrices: number;
  numQuoters: number;
  lastSlot: bigint;
  validSlot: bigint;
  minPublishers: number;
  feedIndex: number;
  productAccountKey: Buffer;
  nextPriceAccountKey: Buffer | null;
  previousSlot: bigint;
  previousPriceComponent: bigint;
  previousConfidenceComponent: bigint;
  previousTimestamp: bigint;
  aggregate: PythPriceInfo;
  confidenceBps: number;
}

export type PythPriceUpdateV2VerificationLevel =
  | { kind: "partial"; numSignatures: number }
  | { kind: "full" };

export interface PythPriceUpdateV2AccountData {
  discriminator: Buffer;
  writeAuthority: Buffer;
  verificationLevel: PythPriceUpdateV2VerificationLevel;
  feedId: Buffer;
  price: bigint;
  confidence: bigint;
  exponent: number;
  publishTime: bigint;
  previousPublishTime: bigint;
  emaPrice: bigint;
  emaConfidence: bigint;
  postedSlot: bigint;
  confidenceBps: number;
}

export interface BuildPythProviderAccountEvidenceArgs {
  feedId: Uint8Array;
  providerProgramId: Uint8Array;
  accountOwnerProgramId: Uint8Array;
  accountData: Uint8Array;
  divergenceBps: number;
}

export interface PythProviderAccountInfo {
  data: Uint8Array;
  owner: PublicKey | Uint8Array;
  executable?: boolean;
}

export interface PythProviderAccountConnection {
  getAccountInfo(
    publicKey: PublicKey,
    commitment?: Commitment,
  ): Promise<PythProviderAccountInfo | null>;
}

export interface FetchPythProviderAccountEvidenceArgs {
  connection: PythProviderAccountConnection;
  providerAccount: PublicKey;
  feedId: Uint8Array;
  providerProgramId: PublicKey | Uint8Array;
  divergenceBps: number;
  commitment?: Commitment;
  requireOwnerMatch?: boolean;
}

export type BuildPythPriceUpdateV2ProviderAccountEvidenceArgs =
  BuildPythProviderAccountEvidenceArgs;

export interface FetchedPythProviderAccountEvidence {
  providerAccount: PublicKey;
  providerProgramId: Buffer;
  accountOwnerProgramId: Buffer;
  accountDataHash: Buffer;
  parsed: PythPriceAccountData;
  evidence: TierAProviderAccountEvidence;
}

export interface FetchedPythPriceUpdateV2ProviderAccountEvidence {
  providerAccount: PublicKey;
  providerProgramId: Buffer;
  accountOwnerProgramId: Buffer;
  accountDataHash: Buffer;
  parsed: PythPriceUpdateV2AccountData;
  evidence: TierAProviderAccountEvidence;
}

export interface TierAProviderAccountEvidence {
  feedId: Uint8Array;
  anchorProvider: number;
  providerProgramId: Uint8Array;
  providerFeedHash: Uint8Array;
  accountOwnerProgramId: Uint8Array;
  accountDataHash?: Uint8Array | null;
  verificationLevel: number;
  publisherCount: number;
  publishSlot: bigint | number;
  publishTime?: bigint | number | null;
  postedSlot?: bigint | number | null;
  confidenceBps: number;
  divergenceBps: number;
}

export interface EvaluateTierAProviderAccountEvidenceArgs {
  evidence: TierAProviderAccountEvidence;
  policy: TierAAnchorPolicy;
  expectedFeedId?: Uint8Array;
  clockSlot: bigint | number;
  maxPublishAgeSlots?: bigint | number;
  clockUnixTimestamp?: bigint | number;
  maxPublishAgeSeconds?: bigint | number;
  requireAccountDataHashMatch?: boolean;
}

export type TierAProviderAccountEvidenceFailureCode =
  | "FeedMismatch"
  | "AnchorProviderMismatch"
  | "ProviderProgramMismatch"
  | "AccountOwnerMismatch"
  | "ProviderFeedHashMismatch"
  | "AccountDataHashMissing"
  | "AccountDataHashMismatch"
  | "VerificationLevelTooLow"
  | "PublisherCountTooLow"
  | "PublishSlotStale"
  | "PublishTimeStale"
  | "ConfidenceTooWide"
  | "DivergenceTooWide";

export interface TierAProviderAccountEvidenceFailure {
  code: TierAProviderAccountEvidenceFailureCode;
  actual?: bigint | number | string;
  required?: bigint | number | string;
}

export interface TierAProviderAccountEvidenceEvaluation {
  eligible: boolean;
  failures: TierAProviderAccountEvidenceFailure[];
  anchorPolicyHash: Buffer;
}

function normalizeProviderAccountEvidenceValue(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Uint8Array) return Buffer.from(value).toString("hex");
  if (Array.isArray(value)) {
    return value.map((entry) => normalizeProviderAccountEvidenceValue(entry));
  }
  if (value != null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      out[key] = normalizeProviderAccountEvidenceValue(source[key]);
    }
    return out;
  }
  return value;
}

export function stringifyProviderAccountEvidenceReport(report: unknown): string {
  return `${JSON.stringify(normalizeProviderAccountEvidenceValue(report), null, 2)}\n`;
}

function assertBytes32(value: Uint8Array, label: string): void {
  if (value.length !== 32) throw new Error(label);
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= left[index] ^ right[index];
  }
  return diff === 0;
}

function isZeroBytes(value: Uint8Array): boolean {
  for (const byte of value) {
    if (byte !== 0) return false;
  }
  return true;
}

function assertBps(value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 10_000) {
    throw new Error("InvalidProviderAccountEvidence");
  }
}

function assertCount(value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 65_535) {
    throw new Error("InvalidProviderAccountEvidence");
  }
}

function slotToBigint(value: bigint | number): bigint {
  if (typeof value === "bigint") {
    if (value < 0n || value > U64_MAX) {
      throw new Error("InvalidProviderAccountEvidence");
    }
    return value;
  }
  if (
    !Number.isInteger(value) ||
    value < 0 ||
    !Number.isSafeInteger(value)
  ) {
    throw new Error("InvalidProviderAccountEvidence");
  }
  return BigInt(value);
}

function assertPythAccountData(condition: boolean): asserts condition {
  if (!condition) throw new Error("InvalidPythPriceAccountData");
}

function assertPythProviderAccount(condition: boolean): asserts condition {
  if (!condition) throw new Error("InvalidPythProviderAccount");
}

function publicKeyBytes(value: PublicKey | Uint8Array): Buffer {
  if (value instanceof Uint8Array) {
    assertBytes32(value, "Expected32Bytes");
    return Buffer.from(value);
  }
  const bytes = value.toBytes();
  assertBytes32(bytes, "Expected32Bytes");
  return Buffer.from(bytes);
}

function readI64LE(data: Buffer, offset: number): bigint {
  assertPythAccountData(offset >= 0 && offset + 8 <= data.length);
  return data.readBigInt64LE(offset);
}

function readU64LE(data: Buffer, offset: number): bigint {
  assertPythAccountData(offset >= 0 && offset + 8 <= data.length);
  return data.readBigUInt64LE(offset);
}

function readPythPriceInfo(data: Buffer, offset: number): PythPriceInfo {
  assertPythAccountData(offset >= 0 && offset + 32 <= data.length);
  return {
    priceComponent: readI64LE(data, offset),
    confidenceComponent: readU64LE(data, offset + 8),
    status: data.readUInt32LE(offset + 16),
    corporateAction: data.readUInt32LE(offset + 20),
    publishSlot: readU64LE(data, offset + 24),
  };
}

function confidenceBps(
  priceComponent: bigint,
  confidenceComponent: bigint,
): number {
  const absPrice =
    priceComponent < 0n ? -priceComponent : priceComponent;
  assertPythAccountData(absPrice > 0n);
  const bps = (confidenceComponent * 10_000n + absPrice - 1n) / absPrice;
  return bps > 10_000n ? 10_000 : Number(bps);
}

function nullableBytes32(data: Buffer, offset: number): Buffer | null {
  assertPythAccountData(offset >= 0 && offset + 32 <= data.length);
  const out = Buffer.from(data.subarray(offset, offset + 32));
  for (const byte of out) {
    if (byte !== 0) return out;
  }
  return null;
}

function readPythPriceUpdateV2VerificationLevel(
  data: Buffer,
  offset: number,
): { verificationLevel: PythPriceUpdateV2VerificationLevel; nextOffset: number } {
  assertPythAccountData(offset >= 0 && offset < data.length);
  const variant = data.readUInt8(offset);
  if (variant === 0) {
    assertPythAccountData(offset + 2 <= data.length);
    return {
      verificationLevel: {
        kind: "partial",
        numSignatures: data.readUInt8(offset + 1),
      },
      nextOffset: offset + 2,
    };
  }
  if (variant === 1) {
    return { verificationLevel: { kind: "full" }, nextOffset: offset + 1 };
  }
  throw new Error("InvalidPythPriceUpdateV2AccountData");
}

function pythPriceUpdateV2VerificationLevelScore(
  verificationLevel: PythPriceUpdateV2VerificationLevel,
): number {
  return verificationLevel.kind === "full"
    ? PYTH_PRICE_UPDATE_V2_FULL_VERIFICATION_LEVEL
    : verificationLevel.numSignatures;
}

export function parsePythPriceAccountData(
  accountData: Uint8Array,
): PythPriceAccountData {
  const data = Buffer.from(accountData);
  assertPythAccountData(data.length >= PYTH_PRICE_ACCOUNT_MIN_SIZE);
  const magic = data.readUInt32LE(0);
  const version = data.readUInt32LE(4);
  const accountType = data.readUInt32LE(8);
  const size = data.readUInt32LE(12);
  const priceType = data.readUInt32LE(16);
  const exponent = data.readInt32LE(20);
  const numComponentPrices = data.readUInt32LE(24);
  const numQuoters = data.readUInt32LE(28);
  assertPythAccountData(magic === PYTH_PRICE_ACCOUNT_MAGIC);
  assertPythAccountData(version === PYTH_PRICE_ACCOUNT_VERSION);
  assertPythAccountData(accountType === PYTH_PRICE_ACCOUNT_TYPE);
  assertPythAccountData(priceType === PYTH_PRICE_TYPE_PRICE);
  assertPythAccountData(numComponentPrices <= PYTH_MAX_COMPONENT_PRICES);
  assertPythAccountData(numQuoters <= numComponentPrices);
  const expectedSize =
    PYTH_PRICE_ACCOUNT_MIN_SIZE +
    numComponentPrices * PYTH_PRICE_COMPONENT_SIZE;
  assertPythAccountData(size >= expectedSize && size <= data.length);
  const aggregate = readPythPriceInfo(data, 208);
  return {
    magic,
    version,
    accountType,
    size,
    priceType,
    exponent,
    numComponentPrices,
    numQuoters,
    lastSlot: readU64LE(data, 32),
    validSlot: readU64LE(data, 40),
    minPublishers: data.readUInt8(104),
    feedIndex: data.readInt32LE(108),
    productAccountKey: Buffer.from(data.subarray(112, 144)),
    nextPriceAccountKey: nullableBytes32(data, 144),
    previousSlot: readU64LE(data, 176),
    previousPriceComponent: readI64LE(data, 184),
    previousConfidenceComponent: readU64LE(data, 192),
    previousTimestamp: readI64LE(data, 200),
    aggregate,
    confidenceBps: confidenceBps(
      aggregate.priceComponent,
      aggregate.confidenceComponent,
    ),
  };
}

export function parsePythPriceUpdateV2AccountData(
  accountData: Uint8Array,
): PythPriceUpdateV2AccountData {
  const data = Buffer.from(accountData);
  assertPythAccountData(data.length === PYTH_PRICE_UPDATE_V2_ACCOUNT_LEN);
  assertPythAccountData(
    bytesEqual(
      data.subarray(0, 8),
      PRIVATE_PYTH_PRICE_UPDATE_V2_ACCOUNT_DISCRIMINATOR,
    ),
  );
  const { verificationLevel, nextOffset } =
    readPythPriceUpdateV2VerificationLevel(data, 40);
  const messageOffset = nextOffset;
  assertPythAccountData(messageOffset + 92 <= data.length);
  const feedId = Buffer.from(data.subarray(messageOffset, messageOffset + 32));
  const price = readI64LE(data, messageOffset + 32);
  const confidence = readU64LE(data, messageOffset + 40);
  return {
    discriminator: Buffer.from(data.subarray(0, 8)),
    writeAuthority: Buffer.from(data.subarray(8, 40)),
    verificationLevel,
    feedId,
    price,
    confidence,
    exponent: data.readInt32LE(messageOffset + 48),
    publishTime: readI64LE(data, messageOffset + 52),
    previousPublishTime: readI64LE(data, messageOffset + 60),
    emaPrice: readI64LE(data, messageOffset + 68),
    emaConfidence: readU64LE(data, messageOffset + 76),
    postedSlot: readU64LE(data, messageOffset + 84),
    confidenceBps: confidenceBps(price, confidence),
  };
}

export function buildPythProviderAccountEvidence(
  args: BuildPythProviderAccountEvidenceArgs,
): TierAProviderAccountEvidence {
  assertBytes32(args.feedId, "Expected32Bytes");
  assertBytes32(args.providerProgramId, "Expected32Bytes");
  assertBytes32(args.accountOwnerProgramId, "Expected32Bytes");
  assertBps(args.divergenceBps);
  const parsed = parsePythPriceAccountData(args.accountData);
  assertPythAccountData(parsed.aggregate.status === PYTH_PRICE_STATUS_TRADING);
  assertPythAccountData(parsed.numQuoters > 0);
  const accountDataHash = computeTierAProviderAccountDataHash(args.accountData);
  return {
    feedId: Buffer.from(args.feedId),
    anchorProvider: AnchorProvider.Pyth,
    providerProgramId: Buffer.from(args.providerProgramId),
    providerFeedHash: Buffer.from(accountDataHash),
    accountOwnerProgramId: Buffer.from(args.accountOwnerProgramId),
    accountDataHash: Buffer.from(accountDataHash),
    verificationLevel: parsed.aggregate.status,
    publisherCount: parsed.numQuoters,
    publishSlot: parsed.aggregate.publishSlot,
    confidenceBps: parsed.confidenceBps,
    divergenceBps: args.divergenceBps,
  };
}

export function buildPythPriceUpdateV2ProviderAccountEvidence(
  args: BuildPythPriceUpdateV2ProviderAccountEvidenceArgs,
): TierAProviderAccountEvidence {
  assertBytes32(args.feedId, "Expected32Bytes");
  assertBytes32(args.providerProgramId, "Expected32Bytes");
  assertBytes32(args.accountOwnerProgramId, "Expected32Bytes");
  assertBps(args.divergenceBps);
  const parsed = parsePythPriceUpdateV2AccountData(args.accountData);
  assertPythAccountData(bytesEqual(parsed.feedId, args.feedId));
  const verificationLevel =
    pythPriceUpdateV2VerificationLevelScore(parsed.verificationLevel);
  const accountDataHash = computeTierAProviderAccountDataHash(args.accountData);
  return {
    feedId: Buffer.from(args.feedId),
    anchorProvider: AnchorProvider.Pyth,
    providerProgramId: Buffer.from(args.providerProgramId),
    providerFeedHash: Buffer.from(accountDataHash),
    accountOwnerProgramId: Buffer.from(args.accountOwnerProgramId),
    accountDataHash: Buffer.from(accountDataHash),
    verificationLevel,
    publisherCount: verificationLevel,
    publishSlot: 0n,
    publishTime: parsed.publishTime,
    postedSlot: parsed.postedSlot,
    confidenceBps: parsed.confidenceBps,
    divergenceBps: args.divergenceBps,
  };
}

export async function fetchPythProviderAccountEvidence(
  args: FetchPythProviderAccountEvidenceArgs,
): Promise<FetchedPythProviderAccountEvidence> {
  const providerProgramId = publicKeyBytes(args.providerProgramId);
  const providerAccount = new PublicKey(args.providerAccount.toBytes());
  const accountInfo = await args.connection.getAccountInfo(
    providerAccount,
    args.commitment,
  );
  assertPythProviderAccount(accountInfo != null);
  assertPythProviderAccount(accountInfo.executable !== true);
  const accountOwnerProgramId = publicKeyBytes(accountInfo.owner);
  if (args.requireOwnerMatch ?? true) {
    assertPythProviderAccount(
      bytesEqual(accountOwnerProgramId, providerProgramId),
    );
  }
  const parsed = parsePythPriceAccountData(accountInfo.data);
  const evidence = buildPythProviderAccountEvidence({
    feedId: args.feedId,
    providerProgramId,
    accountOwnerProgramId,
    accountData: accountInfo.data,
    divergenceBps: args.divergenceBps,
  });
  return {
    providerAccount: new PublicKey(providerAccount.toBytes()),
    providerProgramId,
    accountOwnerProgramId,
    accountDataHash: Buffer.from(evidence.accountDataHash ?? []),
    parsed,
    evidence,
  };
}

export async function fetchPythPriceUpdateV2ProviderAccountEvidence(
  args: FetchPythProviderAccountEvidenceArgs,
): Promise<FetchedPythPriceUpdateV2ProviderAccountEvidence> {
  const providerProgramId = publicKeyBytes(args.providerProgramId);
  const providerAccount = new PublicKey(args.providerAccount.toBytes());
  const accountInfo = await args.connection.getAccountInfo(
    providerAccount,
    args.commitment,
  );
  assertPythProviderAccount(accountInfo != null);
  assertPythProviderAccount(accountInfo.executable !== true);
  const accountOwnerProgramId = publicKeyBytes(accountInfo.owner);
  if (args.requireOwnerMatch ?? true) {
    assertPythProviderAccount(
      bytesEqual(accountOwnerProgramId, providerProgramId),
    );
  }
  const parsed = parsePythPriceUpdateV2AccountData(accountInfo.data);
  const evidence = buildPythPriceUpdateV2ProviderAccountEvidence({
    feedId: args.feedId,
    providerProgramId,
    accountOwnerProgramId,
    accountData: accountInfo.data,
    divergenceBps: args.divergenceBps,
  });
  return {
    providerAccount: new PublicKey(providerAccount.toBytes()),
    providerProgramId,
    accountOwnerProgramId,
    accountDataHash: Buffer.from(evidence.accountDataHash ?? []),
    parsed,
    evidence,
  };
}

export function computeTierAProviderAccountDataHash(
  accountData: Uint8Array,
): Buffer {
  const hasher = createHash("sha256");
  hasher.update(TIER_A_PROVIDER_ACCOUNT_DATA_HASH_DOMAIN, "ascii");
  hasher.update(Buffer.from([0]));
  hasher.update(accountData);
  return hasher.digest();
}

export function evaluateTierAProviderAccountEvidence(
  args: EvaluateTierAProviderAccountEvidenceArgs,
): TierAProviderAccountEvidenceEvaluation {
  const evidence = args.evidence;
  const policy = args.policy;
  const clockSlot = slotToBigint(args.clockSlot);
  const publishSlot = slotToBigint(evidence.publishSlot);
  const maxPublishAgeSlots = slotToBigint(
    args.maxPublishAgeSlots ?? policy.maxPublishAgeSlots,
  );
  assertBytes32(evidence.feedId, "Expected32Bytes");
  assertBytes32(evidence.providerProgramId, "Expected32Bytes");
  assertBytes32(evidence.providerFeedHash, "Expected32Bytes");
  assertBytes32(evidence.accountOwnerProgramId, "Expected32Bytes");
  if (evidence.accountDataHash != null) {
    assertBytes32(evidence.accountDataHash, "Expected32Bytes");
  }
  assertCount(evidence.verificationLevel);
  assertCount(evidence.publisherCount);
  assertBps(evidence.confidenceBps);
  assertBps(evidence.divergenceBps);

  const anchorPolicyHash = computeTierAAnchorPolicyHash(policy);
  const failures: TierAProviderAccountEvidenceFailure[] = [];
  const expectedFeedId = args.expectedFeedId ?? policy.feedId;
  assertBytes32(expectedFeedId, "Expected32Bytes");
  if (
    !bytesEqual(evidence.feedId, expectedFeedId) ||
    !bytesEqual(policy.feedId, expectedFeedId) ||
    !bytesEqual(policy.feedId, evidence.feedId)
  ) {
    failures.push({ code: "FeedMismatch" });
  }
  if (evidence.anchorProvider !== policy.anchorProvider) {
    failures.push({
      code: "AnchorProviderMismatch",
      actual: evidence.anchorProvider,
      required: policy.anchorProvider,
    });
  }
  if (!bytesEqual(evidence.providerProgramId, policy.providerProgramId)) {
    failures.push({ code: "ProviderProgramMismatch" });
  }
  if (!bytesEqual(evidence.accountOwnerProgramId, policy.providerProgramId)) {
    failures.push({ code: "AccountOwnerMismatch" });
  }
  if (
    isZeroBytes(evidence.providerFeedHash) ||
    !bytesEqual(evidence.providerFeedHash, policy.providerFeedHash)
  ) {
    failures.push({ code: "ProviderFeedHashMismatch" });
  }
  if (args.requireAccountDataHashMatch ?? true) {
    if (
      evidence.accountDataHash == null ||
      isZeroBytes(evidence.accountDataHash)
    ) {
      failures.push({ code: "AccountDataHashMissing" });
    } else if (!bytesEqual(evidence.accountDataHash, policy.providerFeedHash)) {
      failures.push({ code: "AccountDataHashMismatch" });
    }
  }
  if (evidence.verificationLevel < policy.verificationLevel) {
    failures.push({
      code: "VerificationLevelTooLow",
      actual: evidence.verificationLevel,
      required: policy.verificationLevel,
    });
  }
  if (evidence.publisherCount < policy.minPublisherCount) {
    failures.push({
      code: "PublisherCountTooLow",
      actual: evidence.publisherCount,
      required: policy.minPublisherCount,
    });
  }
  if (evidence.publishTime != null) {
    const publishTime = slotToBigint(evidence.publishTime);
    if (args.clockUnixTimestamp == null || args.maxPublishAgeSeconds == null) {
      failures.push({
        code: "PublishTimeStale",
        required: "clockUnixTimestamp+maxPublishAgeSeconds",
      });
    } else {
      const clockUnixTimestamp = slotToBigint(args.clockUnixTimestamp);
      const maxPublishAgeSeconds = slotToBigint(args.maxPublishAgeSeconds);
      if (
        clockUnixTimestamp < publishTime ||
        clockUnixTimestamp - publishTime > maxPublishAgeSeconds
      ) {
        failures.push({
          code: "PublishTimeStale",
          actual:
            clockUnixTimestamp >= publishTime
              ? clockUnixTimestamp - publishTime
              : "future",
          required: maxPublishAgeSeconds,
        });
      }
    }
  } else if (clockSlot < publishSlot || clockSlot - publishSlot > maxPublishAgeSlots) {
    failures.push({
      code: "PublishSlotStale",
      actual: clockSlot >= publishSlot ? clockSlot - publishSlot : "future",
      required: maxPublishAgeSlots,
    });
  }
  if (evidence.confidenceBps > policy.maxConfidenceBps) {
    failures.push({
      code: "ConfidenceTooWide",
      actual: evidence.confidenceBps,
      required: policy.maxConfidenceBps,
    });
  }
  if (evidence.divergenceBps > policy.maxDivergenceBps) {
    failures.push({
      code: "DivergenceTooWide",
      actual: evidence.divergenceBps,
      required: policy.maxDivergenceBps,
    });
  }

  return {
    eligible: failures.length === 0,
    failures,
    anchorPolicyHash,
  };
}
