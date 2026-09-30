import { createHash } from "node:crypto";
import {
  PublicKey,
  TransactionInstruction,
  type AccountMeta,
} from "@solana/web3.js";
import {
  CREATE_COLLATERAL_OUTPUT_CONFIG_V1_TAG,
  CREATE_COLLATERAL_OUTPUT_SNAPSHOT_V1_TAG,
  CONFIG_OFFSETS,
  FEED_CONFIG_HEADER_LEN,
  FEED_CONFIG_V1_HEADER_LEN,
  FEED_SNAPSHOT_MIN_HEADER_LEN,
  MIMIR_ORACLE_FLAG_SINGLE_SOURCE_NATIVE_TWAP,
  VALIDATE_COLLATERAL_PRICE_V1_TAG,
} from "./constants.js";
import { decodeLifecycleFeedConfigHeader, decodeFeedSnapshotHeader } from "./codec.js";
import { decodeMimirBetaTicker } from "./beta/abi.js";
import type { FeedSnapshotHeader } from "./types.js";
import {
  freshCanonicalAuthority,
  freshPublicKey,
} from "./internal/canonicalAuthority.js";

const PUBLIC_AUTHORITY = freshCanonicalAuthority(PublicKey);
const PRIVATE_AUTHORITY = freshCanonicalAuthority(PublicKey);
const { QuoteStatus, RiskTier, SourceDirection, ZERO_PUBLIC_KEY } =
  PRIVATE_AUTHORITY;
const CANONICAL_CONFIG_MAGIC =
  PRIVATE_AUTHORITY.MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_MAGIC;
const CANONICAL_SNAPSHOT_MAGIC =
  PRIVATE_AUTHORITY.MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_MAGIC;
const CANONICAL_CONFIG_OFFSETS =
  PRIVATE_AUTHORITY.MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_OFFSETS;
const CANONICAL_SNAPSHOT_OFFSETS =
  PRIVATE_AUTHORITY.MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_OFFSETS;
const CANONICAL_PROFILE = PRIVATE_AUTHORITY.MimirCollateralOutputProfile;
const CANONICAL_SNAPSHOT_STATUS =
  PRIVATE_AUTHORITY.MimirCollateralOutputSnapshotStatus;

function freshInstruction(
  opts: ConstructorParameters<typeof TransactionInstruction>[0],
): TransactionInstruction {
  return new TransactionInstruction({
    keys: opts.keys.map((meta) => ({
      pubkey: new PublicKey(meta.pubkey.toBytes()),
      isSigner: meta.isSigner,
      isWritable: meta.isWritable,
    })),
    programId: new PublicKey(opts.programId.toBytes()),
    data: opts.data ? Buffer.from(opts.data) : undefined,
  });
}

function canonicalMimirCollateralProgramId(): PublicKey {
  return freshPublicKey("MIMIR", PublicKey);
}

function assertOrdinaryFeedId(feedId: Uint8Array): void {
  if (feedId.length !== 32) throw new Error("Expected32Bytes");
  if (feedId.some((byte) => byte !== 0)) return;
  throw new Error("InvalidFeedId");
}

function deriveMimirFeedConfigPda(feedId: Uint8Array): [PublicKey, number] {
  assertOrdinaryFeedId(feedId);
  return PublicKey.findProgramAddressSync(
    [Buffer.from("feed_config"), Buffer.from(feedId)],
    canonicalMimirCollateralProgramId(),
  );
}

function deriveMimirFeedSnapshotPda(feedId: Uint8Array): [PublicKey, number] {
  assertOrdinaryFeedId(feedId);
  return PublicKey.findProgramAddressSync(
    [Buffer.from("feed_snapshot"), Buffer.from(feedId)],
    canonicalMimirCollateralProgramId(),
  );
}

/** Program identity accepted by the closed collateral G2 surface. */
export const MIMIR_COLLATERAL_PROGRAM_ID =
  PUBLIC_AUTHORITY.MIMIR_COLLATERAL_PROGRAM_ID;
export const MIMIR_COLLATERAL_OUTPUT_COHORT_V1 =
  "7d92eb4f7417abb77ddab3fca5ac8e4290d364fe4e709c0e368541a2aaedd6ab";
const PINNED_COLLATERAL_OUTPUT_COHORT_V1 = Buffer.from(
  MIMIR_COLLATERAL_OUTPUT_COHORT_V1,
  "hex",
);

export function getMimirCollateralOutputCohortV1Bytes(): Buffer {
  return Buffer.from(PINNED_COLLATERAL_OUTPUT_COHORT_V1);
}

export const MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_MAGIC =
  PUBLIC_AUTHORITY.MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_MAGIC;
export const MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_MAGIC =
  PUBLIC_AUTHORITY.MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_MAGIC;
export const MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_VERSION = 1;
export const MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_VERSION = 1;
export const MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_LEN = 320;
export const MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_LEN = 448;
export const MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_HASH_DOMAIN =
  "MIMIR_COLLATERAL_OUTPUT_CONFIG_V1";
export const MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_HASH_DOMAIN =
  "MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1";

export const MimirCollateralOutputProfile =
  PUBLIC_AUTHORITY.MimirCollateralOutputProfile;

export const MimirCollateralOutputSnapshotStatus =
  PUBLIC_AUTHORITY.MimirCollateralOutputSnapshotStatus;

export const MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_OFFSETS =
  PUBLIC_AUTHORITY.MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_OFFSETS;

export const MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_OFFSETS =
  PUBLIC_AUTHORITY.MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_OFFSETS;

const U64_MAX = (1n << 64n) - 1n;
const U128_MAX = (1n << 128n) - 1n;
const ZERO_32 = Buffer.alloc(32);
const ACCOUNT_FACT_BRAND: unique symbol = Symbol("MimirAuthenticatedAccountFactV1");
const RESOLVER_FACT_BRAND: unique symbol = Symbol("MimirCollateralResolverFactV1");
const authenticatedAccountFacts = new WeakSet<object>();
const authenticatedResolverFacts = new WeakSet<object>();
const accountFactAuthorities = new WeakMap<object, object>();
interface PrivateResolverFactAuthorityV1 {
  fact: MimirCollateralResolverFactV1;
  capture: AuthenticatedMimirCollateralResolverFactV1;
}
const resolverFactAuthorities = new WeakMap<object, PrivateResolverFactAuthorityV1>();

interface AuthenticatedAccountFactBrand {
  readonly [ACCOUNT_FACT_BRAND]: true;
}

interface AuthenticatedResolverFactBrand {
  readonly [RESOLVER_FACT_BRAND]: true;
}

function authenticatedAccountFact<T extends object>(fact: T): T & AuthenticatedAccountFactBrand {
  const authority = cloneFactAuthority(fact);
  Object.defineProperty(fact, ACCOUNT_FACT_BRAND, { value: true });
  authenticatedAccountFacts.add(fact);
  accountFactAuthorities.set(fact, authority);
  Object.freeze(fact);
  return fact as T & AuthenticatedAccountFactBrand;
}

function cloneFactAuthority<T>(value: T): T {
  if (Buffer.isBuffer(value)) return Buffer.from(value) as T;
  if (value instanceof PublicKey) return new PublicKey(value.toBytes()) as T;
  if (value instanceof TransactionInstruction) {
    return freshInstruction({
      programId: new PublicKey(value.programId.toBytes()),
      keys: value.keys.map((meta) => ({
        pubkey: new PublicKey(meta.pubkey.toBytes()),
        isSigner: meta.isSigner,
        isWritable: meta.isWritable,
      })),
      data: Buffer.from(value.data),
    }) as T;
  }
  if (value == null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(cloneFactAuthority) as T;
  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(value)) out[key] = cloneFactAuthority(field);
  return out as T;
}

function requireAuthenticatedAccountFact<T extends object>(fact: T, name: string): T {
  if (!authenticatedAccountFacts.has(fact)) fail(`Unauthenticated${name}`);
  return accountFactAuthorities.get(fact) as T;
}

function captureOwnDataRecord(
  value: unknown,
  keys: readonly string[] | null,
  name: string,
): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) fail(name);
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) fail(name);
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const ownKeys = Reflect.ownKeys(descriptors);
  if (ownKeys.some((key) => typeof key === "symbol")) fail(name);
  const actual = ownKeys as string[];
  if (keys !== null) {
    const expected = [...keys].sort();
    const sorted = [...actual].sort();
    if (sorted.length !== expected.length || sorted.some((key, index) => key !== expected[index])) {
      fail(name);
    }
  }
  const capture: Record<string, unknown> = {};
  for (const key of actual) {
    const descriptor = descriptors[key];
    if (!descriptor || !("value" in descriptor)) fail(name);
    capture[key] = descriptor.value;
  }
  return capture;
}

function capturePublicKey(value: unknown, name: string): PublicKey {
  if (value === null || typeof value !== "object") fail(name);
  let toBytes: unknown;
  try {
    toBytes = Reflect.get(value, "toBytes", value);
  } catch {
    fail(name);
  }
  if (typeof toBytes !== "function") fail(name);
  try {
    const captured = Reflect.apply(toBytes, value, []);
    if (!(captured instanceof Uint8Array) || captured.byteLength !== 32) fail(name);
    const bytes = new Uint8Array(captured);
    return new PublicKey(bytes);
  } catch {
    fail(name);
  }
}

function captureBytes(value: unknown, name: string): Buffer {
  if (!(value instanceof Uint8Array)) fail(name);
  return Buffer.from(value);
}

function authenticatedResolverFact<T extends object>(
  fact: T,
  capture: Omit<AuthenticatedMimirCollateralResolverFactV1, "validator">,
): T & AuthenticatedResolverFactBrand {
  const publicFact = cloneFactAuthority(fact);
  const authorityFact = cloneFactAuthority(fact) as T & AuthenticatedResolverFactBrand;
  Object.defineProperty(publicFact, RESOLVER_FACT_BRAND, { value: true });
  authenticatedResolverFacts.add(publicFact);
  resolverFactAuthorities.set(publicFact, {
    fact: authorityFact as unknown as MimirCollateralResolverFactV1,
    capture: cloneFactAuthority({
      ...capture,
      validator: createValidateCollateralPriceV1InstructionFromAuthority(
        authorityFact as unknown as MimirCollateralResolverFactV1,
      ),
    }),
  });
  Object.freeze(publicFact);
  return publicFact as T & AuthenticatedResolverFactBrand;
}

export interface MimirAccountShell {
  address: PublicKey;
  owner: PublicKey;
  executable: boolean;
  data: Uint8Array;
}

export interface MimirCollateralOutputConfigV1 {
  bump: number;
  status: typeof MimirCollateralOutputProfile.CollateralOnlyV1;
  collateralMint: PublicKey;
  quoteMint: PublicKey;
  collateralSolConfig: PublicKey;
  solQuoteConfig: PublicKey;
  registry: PublicKey;
  registryEpoch: bigint;
  collateralDecimals: number;
  solDecimals: 9;
  quoteDecimals: 6;
  orientation: typeof SourceDirection.QuotePerBase;
  priceExponent: number;
  profile: typeof MimirCollateralOutputProfile.CollateralOnlyV1;
  orderedPolicyHash: Buffer;
  cohortHash: Buffer;
  configHash: Buffer;
}

export type EncodeMimirCollateralOutputConfigV1Args = Omit<
  MimirCollateralOutputConfigV1,
  "configHash" | "cohortHash"
>;

export interface MimirCollateralOutputSnapshotV1 {
  bump: number;
  status:
    | typeof MimirCollateralOutputSnapshotStatus.Uninitialized
    | typeof MimirCollateralOutputSnapshotStatus.Valid;
  config: PublicKey;
  configHash: Buffer;
  collateralSolConfig: PublicKey;
  solQuoteConfig: PublicKey;
  revision: bigint;
  collateralSolConfigRevision: bigint;
  solQuoteConfigRevision: bigint;
  collateralSolSnapshotRevision: bigint;
  solQuoteSnapshotRevision: bigint;
  collateralSolObservationSlot: bigint;
  solQuoteObservationSlot: bigint;
  collateralSolValidUntilSlot: bigint;
  solQuoteValidUntilSlot: bigint;
  snapshotSlot: bigint;
  validUntilSlot: bigint;
  priceX64: bigint;
  priceLowerX64: bigint;
  priceUpperX64: bigint;
  maxRecommendedNotionalQuoteE6: bigint;
  manipulationCostFloorQuoteE6: bigint;
  econLossFloorQuoteE6: bigint;
  capitalRequiredFloorQuoteE6: bigint;
  confidenceBps: number;
  dispersionBps: number;
  coverageRatioBps: number;
  sourceCount: number;
  venueCount: number;
  correlationGroupCount: number;
  quoteStatus: (typeof QuoteStatus)[keyof typeof QuoteStatus];
  riskTier: (typeof RiskTier)[keyof typeof RiskTier];
  orderedInputHash: Buffer;
  snapshotHash: Buffer;
}

export type EncodeMimirCollateralOutputSnapshotV1Args = Omit<
  MimirCollateralOutputSnapshotV1,
  "snapshotHash"
>;

function fail(name: string): never {
  throw new Error(name);
}

function assertU8(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 0xff) fail(name);
}

function assertU16(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 0xffff) fail(name);
}

function assertI32(value: number, name: string): void {
  if (!Number.isInteger(value) || value < -0x8000_0000 || value > 0x7fff_ffff) {
    fail(name);
  }
}

function assertU64(value: bigint, name: string): void {
  if (typeof value !== "bigint" || value < 0n || value > U64_MAX) fail(name);
}

function assertU128(value: bigint, name: string): void {
  if (typeof value !== "bigint" || value < 0n || value > U128_MAX) fail(name);
}

function exact32(value: Uint8Array, name: string, nonzero = false): Buffer {
  if (!(value instanceof Uint8Array) || value.byteLength !== 32) fail(name);
  const out = Buffer.from(value);
  if (nonzero && out.equals(ZERO_32)) fail(name);
  return out;
}

function assertZero(data: Buffer, start: number, end: number, name: string): void {
  for (let offset = start; offset < end; offset += 1) {
    if (data[offset] !== 0) fail(name);
  }
}

function writePublicKey(data: Buffer, offset: number, value: PublicKey): void {
  if (!(value instanceof PublicKey)) fail("InvalidPublicKey");
  value.toBuffer().copy(data, offset);
}

function readPublicKey(data: Buffer, offset: number): PublicKey {
  return new PublicKey(data.subarray(offset, offset + 32));
}

function writeU128(data: Buffer, offset: number, value: bigint, name: string): void {
  assertU128(value, name);
  data.writeBigUInt64LE(value & U64_MAX, offset);
  data.writeBigUInt64LE(value >> 64n, offset + 8);
}

function readU128(data: Buffer, offset: number): bigint {
  return data.readBigUInt64LE(offset) | (data.readBigUInt64LE(offset + 8) << 64n);
}

function hashCanonical(domain: string, canonicalPrefix: Uint8Array): Buffer {
  return createHash("sha256")
    .update(Buffer.from(domain, "ascii"))
    .update(Buffer.from([0]))
    .update(canonicalPrefix)
    .digest();
}

export function computeMimirCollateralOutputConfigV1Hash(
  data: Uint8Array,
): Buffer {
  if (data.byteLength !== MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_LEN) {
    fail("InvalidMimirCollateralOutputConfigV1Length");
  }
  return hashCanonical(
    MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_HASH_DOMAIN,
    data.subarray(0, CANONICAL_CONFIG_OFFSETS.configHash),
  );
}

export function computeMimirCollateralOutputSnapshotV1Hash(
  data: Uint8Array,
): Buffer {
  if (data.byteLength !== MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_LEN) {
    fail("InvalidMimirCollateralOutputSnapshotV1Length");
  }
  return hashCanonical(
    MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_HASH_DOMAIN,
    data.subarray(0, CANONICAL_SNAPSHOT_OFFSETS.snapshotHash),
  );
}

function validateConfigFields(
  value: EncodeMimirCollateralOutputConfigV1Args,
): void {
  assertU8(value.bump, "InvalidMimirCollateralOutputConfigV1Bump");
  if (value.status !== CANONICAL_PROFILE.CollateralOnlyV1) {
    fail("InvalidMimirCollateralOutputConfigV1Status");
  }
  assertU64(value.registryEpoch, "InvalidMimirCollateralOutputConfigV1RegistryEpoch");
  if (
    !Number.isInteger(value.collateralDecimals) ||
    value.collateralDecimals < 6 ||
    value.collateralDecimals > 9
  ) {
    fail("InvalidMimirCollateralOutputConfigV1CollateralDecimals");
  }
  if (value.solDecimals !== 9) fail("InvalidMimirCollateralOutputConfigV1SolDecimals");
  if (value.quoteDecimals !== 6) fail("InvalidMimirCollateralOutputConfigV1QuoteDecimals");
  if (value.orientation !== SourceDirection.QuotePerBase) {
    fail("InvalidMimirCollateralOutputConfigV1Orientation");
  }
  assertI32(value.priceExponent, "InvalidMimirCollateralOutputConfigV1PriceExponent");
  if (value.profile !== CANONICAL_PROFILE.CollateralOnlyV1) {
    fail("InvalidMimirCollateralOutputConfigV1Profile");
  }
  exact32(value.orderedPolicyHash, "InvalidMimirCollateralOutputConfigV1OrderedPolicyHash", true);
  const identities = [
    value.collateralMint,
    value.quoteMint,
    value.collateralSolConfig,
    value.solQuoteConfig,
    value.registry,
  ];
  if (identities.some((key) => !(key instanceof PublicKey))) fail("InvalidPublicKey");
  if (new Set(identities.map((key) => key.toBase58())).size !== identities.length) {
    fail("AliasedMimirCollateralOutputConfigV1Identity");
  }
}

export function encodeMimirCollateralOutputConfigV1(
  value: EncodeMimirCollateralOutputConfigV1Args,
): Buffer {
  validateConfigFields(value);
  const offsets = CANONICAL_CONFIG_OFFSETS;
  const data = Buffer.alloc(MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_LEN);
  CANONICAL_CONFIG_MAGIC.copy(data, offsets.magic);
  data.writeUInt16LE(MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_VERSION, offsets.version);
  data.writeUInt16LE(MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_LEN, offsets.headerLen);
  data[offsets.bump] = value.bump;
  data[offsets.status] = value.status;
  writePublicKey(data, offsets.collateralMint, value.collateralMint);
  writePublicKey(data, offsets.quoteMint, value.quoteMint);
  writePublicKey(data, offsets.collateralSolConfig, value.collateralSolConfig);
  writePublicKey(data, offsets.solQuoteConfig, value.solQuoteConfig);
  writePublicKey(data, offsets.registry, value.registry);
  data.writeBigUInt64LE(value.registryEpoch, offsets.registryEpoch);
  data[offsets.collateralDecimals] = value.collateralDecimals;
  data[offsets.solDecimals] = value.solDecimals;
  data[offsets.quoteDecimals] = value.quoteDecimals;
  data[offsets.orientation] = value.orientation;
  data.writeInt32LE(value.priceExponent, offsets.priceExponent);
  data[offsets.profile] = value.profile;
  exact32(value.orderedPolicyHash, "InvalidMimirCollateralOutputConfigV1OrderedPolicyHash").copy(
    data,
    offsets.orderedPolicyHash,
  );
  PINNED_COLLATERAL_OUTPUT_COHORT_V1.copy(data, offsets.cohortHash);
  computeMimirCollateralOutputConfigV1Hash(data).copy(data, offsets.configHash);
  return data;
}

function validateSnapshotFields(
  value: EncodeMimirCollateralOutputSnapshotV1Args,
): void {
  assertU8(value.bump, "InvalidMimirCollateralOutputSnapshotV1Bump");
  if (
    value.status !== CANONICAL_SNAPSHOT_STATUS.Uninitialized &&
    value.status !== CANONICAL_SNAPSHOT_STATUS.Valid
  ) {
    fail("InvalidMimirCollateralOutputSnapshotV1Status");
  }
  exact32(value.configHash, "InvalidMimirCollateralOutputSnapshotV1ConfigHash", true);
  const identities = [value.config, value.collateralSolConfig, value.solQuoteConfig];
  if (identities.some((key) => !(key instanceof PublicKey))) fail("InvalidPublicKey");
  if (new Set(identities.map((key) => key.toBase58())).size !== identities.length) {
    fail("AliasedMimirCollateralOutputSnapshotV1Identity");
  }
  const u64Fields = [
    [value.revision, "Revision"],
    [value.collateralSolConfigRevision, "CollateralSolConfigRevision"],
    [value.solQuoteConfigRevision, "SolQuoteConfigRevision"],
    [value.collateralSolSnapshotRevision, "CollateralSolSnapshotRevision"],
    [value.solQuoteSnapshotRevision, "SolQuoteSnapshotRevision"],
    [value.collateralSolObservationSlot, "CollateralSolObservationSlot"],
    [value.solQuoteObservationSlot, "SolQuoteObservationSlot"],
    [value.collateralSolValidUntilSlot, "CollateralSolValidUntilSlot"],
    [value.solQuoteValidUntilSlot, "SolQuoteValidUntilSlot"],
    [value.snapshotSlot, "SnapshotSlot"],
    [value.validUntilSlot, "ValidUntilSlot"],
  ] as const;
  for (const [field, name] of u64Fields) {
    assertU64(field, `InvalidMimirCollateralOutputSnapshotV1${name}`);
  }
  const u128Fields = [
    [value.priceX64, "PriceX64"],
    [value.priceLowerX64, "PriceLowerX64"],
    [value.priceUpperX64, "PriceUpperX64"],
    [value.maxRecommendedNotionalQuoteE6, "MaxRecommendedNotionalQuoteE6"],
    [value.manipulationCostFloorQuoteE6, "ManipulationCostFloorQuoteE6"],
    [value.econLossFloorQuoteE6, "EconLossFloorQuoteE6"],
    [value.capitalRequiredFloorQuoteE6, "CapitalRequiredFloorQuoteE6"],
  ] as const;
  for (const [field, name] of u128Fields) {
    assertU128(field, `InvalidMimirCollateralOutputSnapshotV1${name}`);
  }
  for (const [field, name] of [
    [value.confidenceBps, "ConfidenceBps"],
    [value.dispersionBps, "DispersionBps"],
    [value.coverageRatioBps, "CoverageRatioBps"],
  ] as const) {
    assertU16(field, `InvalidMimirCollateralOutputSnapshotV1${name}`);
    if (field > 10_000) fail(`InvalidMimirCollateralOutputSnapshotV1${name}`);
  }
  for (const [field, name] of [
    [value.sourceCount, "SourceCount"],
    [value.venueCount, "VenueCount"],
    [value.correlationGroupCount, "CorrelationGroupCount"],
  ] as const) {
    assertU8(field, `InvalidMimirCollateralOutputSnapshotV1${name}`);
  }
  if (value.quoteStatus < QuoteStatus.Ok || value.quoteStatus > QuoteStatus.Unknown) {
    fail("InvalidMimirCollateralOutputSnapshotV1QuoteStatus");
  }
  if (value.riskTier < RiskTier.Unrated || value.riskTier > RiskTier.TierA) {
    fail("InvalidMimirCollateralOutputSnapshotV1RiskTier");
  }

  if (value.status === CANONICAL_SNAPSHOT_STATUS.Valid) {
    if (
      value.revision === 0n ||
      value.collateralSolConfigRevision === 0n ||
      value.solQuoteConfigRevision === 0n ||
      value.collateralSolSnapshotRevision === 0n ||
      value.solQuoteSnapshotRevision === 0n ||
      value.maxRecommendedNotionalQuoteE6 === 0n ||
      value.manipulationCostFloorQuoteE6 === 0n ||
      value.econLossFloorQuoteE6 === 0n ||
      value.capitalRequiredFloorQuoteE6 === 0n ||
      value.quoteStatus !== QuoteStatus.Ok ||
      value.riskTier === RiskTier.Unrated ||
      value.priceLowerX64 === 0n ||
      value.priceLowerX64 > value.priceX64 ||
      value.priceX64 > value.priceUpperX64 ||
      value.sourceCount === 0 ||
      value.venueCount === 0 ||
      value.correlationGroupCount === 0 ||
      value.snapshotSlot < value.collateralSolObservationSlot ||
      value.snapshotSlot < value.solQuoteObservationSlot ||
      value.snapshotSlot > value.validUntilSlot ||
      value.collateralSolObservationSlot > value.collateralSolValidUntilSlot ||
      value.solQuoteObservationSlot > value.solQuoteValidUntilSlot ||
      (value.collateralSolObservationSlot > value.solQuoteObservationSlot
        ? value.collateralSolObservationSlot - value.solQuoteObservationSlot
        : value.solQuoteObservationSlot - value.collateralSolObservationSlot) > 2n ||
      value.validUntilSlot > value.collateralSolValidUntilSlot ||
      value.validUntilSlot > value.solQuoteValidUntilSlot
    ) {
      fail("InvalidMimirCollateralOutputSnapshotV1Range");
    }
    exact32(value.orderedInputHash, "InvalidMimirCollateralOutputSnapshotV1OrderedInputHash", true);
  } else {
    const mustBeZero = [
      ...u64Fields.map(([field]) => field),
      ...u128Fields.map(([field]) => field),
      BigInt(value.confidenceBps),
      BigInt(value.dispersionBps),
      BigInt(value.coverageRatioBps),
      BigInt(value.sourceCount),
      BigInt(value.venueCount),
      BigInt(value.correlationGroupCount),
      BigInt(value.quoteStatus),
      BigInt(value.riskTier),
    ];
    if (mustBeZero.some((field) => field !== 0n)) {
      fail("InvalidMimirCollateralOutputSnapshotV1UninitializedRange");
    }
    exact32(value.orderedInputHash, "InvalidMimirCollateralOutputSnapshotV1OrderedInputHash");
    if (!Buffer.from(value.orderedInputHash).equals(ZERO_32)) {
      fail("InvalidMimirCollateralOutputSnapshotV1UninitializedOrderedInputHash");
    }
  }
}

export function encodeMimirCollateralOutputSnapshotV1(
  value: EncodeMimirCollateralOutputSnapshotV1Args,
): Buffer {
  validateSnapshotFields(value);
  const offsets = CANONICAL_SNAPSHOT_OFFSETS;
  const data = Buffer.alloc(MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_LEN);
  CANONICAL_SNAPSHOT_MAGIC.copy(data, offsets.magic);
  data.writeUInt16LE(MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_VERSION, offsets.version);
  data.writeUInt16LE(MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_LEN, offsets.headerLen);
  data[offsets.bump] = value.bump;
  data[offsets.status] = value.status;
  writePublicKey(data, offsets.config, value.config);
  exact32(value.configHash, "InvalidMimirCollateralOutputSnapshotV1ConfigHash").copy(
    data,
    offsets.configHash,
  );
  writePublicKey(data, offsets.collateralSolConfig, value.collateralSolConfig);
  writePublicKey(data, offsets.solQuoteConfig, value.solQuoteConfig);
  const u64Writes = [
    [offsets.revision, value.revision],
    [offsets.collateralSolConfigRevision, value.collateralSolConfigRevision],
    [offsets.solQuoteConfigRevision, value.solQuoteConfigRevision],
    [offsets.collateralSolSnapshotRevision, value.collateralSolSnapshotRevision],
    [offsets.solQuoteSnapshotRevision, value.solQuoteSnapshotRevision],
    [offsets.collateralSolObservationSlot, value.collateralSolObservationSlot],
    [offsets.solQuoteObservationSlot, value.solQuoteObservationSlot],
    [offsets.collateralSolValidUntilSlot, value.collateralSolValidUntilSlot],
    [offsets.solQuoteValidUntilSlot, value.solQuoteValidUntilSlot],
    [offsets.snapshotSlot, value.snapshotSlot],
    [offsets.validUntilSlot, value.validUntilSlot],
  ] as const;
  for (const [offset, field] of u64Writes) data.writeBigUInt64LE(field, offset);
  const u128Writes = [
    [offsets.priceX64, value.priceX64, "PriceX64"],
    [offsets.priceLowerX64, value.priceLowerX64, "PriceLowerX64"],
    [offsets.priceUpperX64, value.priceUpperX64, "PriceUpperX64"],
    [offsets.maxRecommendedNotionalQuoteE6, value.maxRecommendedNotionalQuoteE6, "MaxRecommendedNotionalQuoteE6"],
    [offsets.manipulationCostFloorQuoteE6, value.manipulationCostFloorQuoteE6, "ManipulationCostFloorQuoteE6"],
    [offsets.econLossFloorQuoteE6, value.econLossFloorQuoteE6, "EconLossFloorQuoteE6"],
    [offsets.capitalRequiredFloorQuoteE6, value.capitalRequiredFloorQuoteE6, "CapitalRequiredFloorQuoteE6"],
  ] as const;
  for (const [offset, field, name] of u128Writes) {
    writeU128(data, offset, field, `InvalidMimirCollateralOutputSnapshotV1${name}`);
  }
  data.writeUInt16LE(value.confidenceBps, offsets.confidenceBps);
  data.writeUInt16LE(value.dispersionBps, offsets.dispersionBps);
  data.writeUInt16LE(value.coverageRatioBps, offsets.coverageRatioBps);
  data[offsets.sourceCount] = value.sourceCount;
  data[offsets.venueCount] = value.venueCount;
  data[offsets.correlationGroupCount] = value.correlationGroupCount;
  data[offsets.quoteStatus] = value.quoteStatus;
  data[offsets.riskTier] = value.riskTier;
  exact32(value.orderedInputHash, "InvalidMimirCollateralOutputSnapshotV1OrderedInputHash").copy(
    data,
    offsets.orderedInputHash,
  );
  computeMimirCollateralOutputSnapshotV1Hash(data).copy(data, offsets.snapshotHash);
  return data;
}

function verifyConfigBytes(data: Buffer): void {
  const offsets = CANONICAL_CONFIG_OFFSETS;
  if (data.length !== MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_LEN) fail("InvalidMimirCollateralOutputConfigV1Length");
  if (!data.subarray(0, 8).equals(CANONICAL_CONFIG_MAGIC)) fail("InvalidMimirCollateralOutputConfigV1Magic");
  if (data.readUInt16LE(offsets.version) !== MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_VERSION) fail("InvalidMimirCollateralOutputConfigV1Version");
  if (data.readUInt16LE(offsets.headerLen) !== MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_LEN) fail("InvalidMimirCollateralOutputConfigV1HeaderLength");
  if (data.readUInt16LE(offsets.flags) !== 0) fail("InvalidMimirCollateralOutputConfigV1Flags");
  assertZero(data, offsets.reservedProfile, offsets.orderedPolicyHash, "InvalidMimirCollateralOutputConfigV1ReservedProfile");
  assertZero(data, offsets.reservedTail, data.length, "InvalidMimirCollateralOutputConfigV1ReservedTail");
  if (!data.subarray(offsets.configHash, offsets.reservedTail).equals(computeMimirCollateralOutputConfigV1Hash(data))) fail("InvalidMimirCollateralOutputConfigV1Hash");
}

export function decodeMimirCollateralOutputConfigV1(
  input: Uint8Array,
): MimirCollateralOutputConfigV1 {
  const data = Buffer.from(input);
  verifyConfigBytes(data);
  const offsets = CANONICAL_CONFIG_OFFSETS;
  const decoded: MimirCollateralOutputConfigV1 = {
    bump: data[offsets.bump]!,
    status: data[offsets.status] as MimirCollateralOutputConfigV1["status"],
    collateralMint: readPublicKey(data, offsets.collateralMint),
    quoteMint: readPublicKey(data, offsets.quoteMint),
    collateralSolConfig: readPublicKey(data, offsets.collateralSolConfig),
    solQuoteConfig: readPublicKey(data, offsets.solQuoteConfig),
    registry: readPublicKey(data, offsets.registry),
    registryEpoch: data.readBigUInt64LE(offsets.registryEpoch),
    collateralDecimals: data[offsets.collateralDecimals]!,
    solDecimals: data[offsets.solDecimals] as 9,
    quoteDecimals: data[offsets.quoteDecimals] as 6,
    orientation: data[offsets.orientation] as MimirCollateralOutputConfigV1["orientation"],
    priceExponent: data.readInt32LE(offsets.priceExponent),
    profile: data[offsets.profile] as MimirCollateralOutputConfigV1["profile"],
    orderedPolicyHash: Buffer.from(data.subarray(offsets.orderedPolicyHash, offsets.cohortHash)),
    cohortHash: Buffer.from(data.subarray(offsets.cohortHash, offsets.configHash)),
    configHash: Buffer.from(data.subarray(offsets.configHash, offsets.reservedTail)),
  };
  validateConfigFields(decoded);
  if (!decoded.cohortHash.equals(PINNED_COLLATERAL_OUTPUT_COHORT_V1)) {
    fail("InvalidMimirCollateralOutputConfigV1CohortHash");
  }
  return decoded;
}

function verifySnapshotBytes(data: Buffer): void {
  const offsets = CANONICAL_SNAPSHOT_OFFSETS;
  if (data.length !== MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_LEN) fail("InvalidMimirCollateralOutputSnapshotV1Length");
  if (!data.subarray(0, 8).equals(CANONICAL_SNAPSHOT_MAGIC)) fail("InvalidMimirCollateralOutputSnapshotV1Magic");
  if (data.readUInt16LE(offsets.version) !== MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_VERSION) fail("InvalidMimirCollateralOutputSnapshotV1Version");
  if (data.readUInt16LE(offsets.headerLen) !== MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_LEN) fail("InvalidMimirCollateralOutputSnapshotV1HeaderLength");
  if (data.readUInt16LE(offsets.flags) !== 0) fail("InvalidMimirCollateralOutputSnapshotV1Flags");
  assertZero(data, offsets.reservedQuality, offsets.orderedInputHash, "InvalidMimirCollateralOutputSnapshotV1ReservedQuality");
  assertZero(data, offsets.reservedTail, data.length, "InvalidMimirCollateralOutputSnapshotV1ReservedTail");
  if (!data.subarray(offsets.snapshotHash, offsets.reservedTail).equals(computeMimirCollateralOutputSnapshotV1Hash(data))) fail("InvalidMimirCollateralOutputSnapshotV1Hash");
}

export function decodeMimirCollateralOutputSnapshotV1(
  input: Uint8Array,
): MimirCollateralOutputSnapshotV1 {
  const data = Buffer.from(input);
  verifySnapshotBytes(data);
  const offsets = CANONICAL_SNAPSHOT_OFFSETS;
  const decoded: MimirCollateralOutputSnapshotV1 = {
    bump: data[offsets.bump]!,
    status: data[offsets.status] as MimirCollateralOutputSnapshotV1["status"],
    config: readPublicKey(data, offsets.config),
    configHash: Buffer.from(data.subarray(offsets.configHash, offsets.collateralSolConfig)),
    collateralSolConfig: readPublicKey(data, offsets.collateralSolConfig),
    solQuoteConfig: readPublicKey(data, offsets.solQuoteConfig),
    revision: data.readBigUInt64LE(offsets.revision),
    collateralSolConfigRevision: data.readBigUInt64LE(offsets.collateralSolConfigRevision),
    solQuoteConfigRevision: data.readBigUInt64LE(offsets.solQuoteConfigRevision),
    collateralSolSnapshotRevision: data.readBigUInt64LE(offsets.collateralSolSnapshotRevision),
    solQuoteSnapshotRevision: data.readBigUInt64LE(offsets.solQuoteSnapshotRevision),
    collateralSolObservationSlot: data.readBigUInt64LE(offsets.collateralSolObservationSlot),
    solQuoteObservationSlot: data.readBigUInt64LE(offsets.solQuoteObservationSlot),
    collateralSolValidUntilSlot: data.readBigUInt64LE(offsets.collateralSolValidUntilSlot),
    solQuoteValidUntilSlot: data.readBigUInt64LE(offsets.solQuoteValidUntilSlot),
    snapshotSlot: data.readBigUInt64LE(offsets.snapshotSlot),
    validUntilSlot: data.readBigUInt64LE(offsets.validUntilSlot),
    priceX64: readU128(data, offsets.priceX64),
    priceLowerX64: readU128(data, offsets.priceLowerX64),
    priceUpperX64: readU128(data, offsets.priceUpperX64),
    maxRecommendedNotionalQuoteE6: readU128(data, offsets.maxRecommendedNotionalQuoteE6),
    manipulationCostFloorQuoteE6: readU128(data, offsets.manipulationCostFloorQuoteE6),
    econLossFloorQuoteE6: readU128(data, offsets.econLossFloorQuoteE6),
    capitalRequiredFloorQuoteE6: readU128(data, offsets.capitalRequiredFloorQuoteE6),
    confidenceBps: data.readUInt16LE(offsets.confidenceBps),
    dispersionBps: data.readUInt16LE(offsets.dispersionBps),
    coverageRatioBps: data.readUInt16LE(offsets.coverageRatioBps),
    sourceCount: data[offsets.sourceCount]!,
    venueCount: data[offsets.venueCount]!,
    correlationGroupCount: data[offsets.correlationGroupCount]!,
    quoteStatus: data[offsets.quoteStatus] as MimirCollateralOutputSnapshotV1["quoteStatus"],
    riskTier: data[offsets.riskTier] as MimirCollateralOutputSnapshotV1["riskTier"],
    orderedInputHash: Buffer.from(data.subarray(offsets.orderedInputHash, offsets.snapshotHash)),
    snapshotHash: Buffer.from(data.subarray(offsets.snapshotHash, offsets.reservedTail)),
  };
  validateSnapshotFields(decoded);
  return decoded;
}

export function findMimirCollateralOutputConfigV1Pda(
  collateralMint: PublicKey,
  quoteMint: PublicKey,
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("collateral_output_v1"),
      Buffer.from("config"),
      collateralMint.toBuffer(),
      quoteMint.toBuffer(),
    ],
    canonicalMimirCollateralProgramId(),
  );
}

export function findMimirCollateralOutputSnapshotV1Pda(
  config: PublicKey,
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("collateral_output_v1"), Buffer.from("snapshot"), config.toBuffer()],
    canonicalMimirCollateralProgramId(),
  );
}

function captureShell(shell: MimirAccountShell, length: number | readonly [number, number], name: string): MimirAccountShell & { data: Buffer } {
  const malformed = `Malformed${name}Shell`;
  const source = captureOwnDataRecord(shell, ["address", "owner", "executable", "data"], malformed);
  const capture = {
    address: capturePublicKey(source.address, malformed),
    owner: capturePublicKey(source.owner, malformed),
    executable: source.executable as boolean,
    data: captureBytes(source.data, malformed),
  };
  const validLength = typeof length === "number"
    ? capture.data.byteLength === length
    : length.includes(capture.data.byteLength);
  if (
    !capture.owner.equals(canonicalMimirCollateralProgramId()) ||
    capture.executable !== false ||
    !validLength
  ) {
    fail(`Invalid${name}Shell`);
  }
  return capture;
}

function assertReservedZero(
  data: Buffer,
  ranges: readonly (readonly [number, number])[],
  name: string,
): void {
  for (const [start, end] of ranges) assertZero(data, start, end, name);
}

function sameKey(left: PublicKey, right: PublicKey): boolean {
  return left.equals(right);
}

function same32(left: Uint8Array, right: Uint8Array): boolean {
  return Buffer.from(left).equals(Buffer.from(right));
}

export interface AuthenticatedMimirFeedConfigV1 extends AuthenticatedAccountFactBrand {
  kind: "FeedConfig";
  key: PublicKey;
  data: Buffer;
  feedId: Buffer;
  baseMint: PublicKey;
  quoteMint: PublicKey;
  priceExponent: number;
  orientation: typeof SourceDirection.QuotePerBase;
  riskTier: number;
  lifecycleState: number;
  baseDecimals: number;
  quoteDecimals: number;
  revision: bigint;
  registryEpoch: bigint;
  bump: number;
}

export interface AuthenticatedMimirFeedSnapshotV1 extends AuthenticatedAccountFactBrand {
  kind: "FeedSnapshot";
  key: PublicKey;
  configKey: PublicKey;
  feedId: Buffer;
  configRevision: bigint;
  revision: bigint;
  status: number;
  riskTier: number;
  slot: bigint;
  validUntilSlot: bigint;
  publishTime: bigint;
  priceExponent: number;
  priceX64: bigint;
  priceLowerX64: bigint;
  priceUpperX64: bigint;
  confidenceBps: number;
  dispersionBps: number;
  coverageRatioBps: number;
  sourceCount: number;
  venueCount: number;
  correlationGroupCount: number;
  quoteStatus: number;
  maxRecommendedNotional: bigint;
  manipulationCostFloor: bigint;
  attackerSetEconLossFloorNative: bigint;
  attackerSetCapitalRequiredFloorNative: bigint;
  config: AuthenticatedMimirFeedConfigV1;
}

export interface AuthenticatedMimirCollateralOutputConfigV1 extends AuthenticatedAccountFactBrand {
  kind: "CollateralOutputConfig";
  key: PublicKey;
  data: Buffer;
  value: MimirCollateralOutputConfigV1;
}

export interface AuthenticatedMimirCollateralOutputSnapshotV1 extends AuthenticatedAccountFactBrand {
  kind: "CollateralOutputSnapshot";
  key: PublicKey;
  configKey: PublicKey;
  value: MimirCollateralOutputSnapshotV1;
  config: AuthenticatedMimirCollateralOutputConfigV1;
}

export function verifyMimirFeedConfigV1(
  shell: MimirAccountShell,
): AuthenticatedMimirFeedConfigV1 {
  const capturedShell = captureShell(shell, [FEED_CONFIG_HEADER_LEN, FEED_CONFIG_V1_HEADER_LEN], "MimirFeedConfigV1");
  const data = capturedShell.data;
  const decoded = decodeLifecycleFeedConfigHeader(data);
  const version = data.readUInt16LE(CONFIG_OFFSETS.version);
  const reservedError = "InvalidMimirFeedConfigV1Reserved";
  assertReservedZero(data, [[123, 124], [134, 136]], reservedError);
  if (version === 0) {
    assertReservedZero(data, [[CONFIG_OFFSETS.flags, 16], [313, 320]], reservedError);
  } else if (version === 1) {
    const flags = data.readUInt32LE(CONFIG_OFFSETS.flags);
    if (flags === 0) assertReservedZero(data, [[313, 320]], reservedError);
    else if (flags === 1) decodeMimirBetaTicker(data.subarray(313, 320));
    else fail(reservedError);
  } else {
    fail("InvalidMimirFeedConfigV1Version");
  }
  const [address, bump] = deriveMimirFeedConfigPda(decoded.feedId);
  if (!capturedShell.address.equals(address) || decoded.bump !== bump) fail("InvalidMimirFeedConfigV1Pda");
  return authenticatedAccountFact({
    kind: "FeedConfig",
    key: capturedShell.address,
    data,
    feedId: Buffer.from(decoded.feedId),
    baseMint: new PublicKey(decoded.baseMint),
    quoteMint: new PublicKey(decoded.quoteMint),
    priceExponent: decoded.priceExponent,
    orientation: SourceDirection.QuotePerBase,
    riskTier: decoded.riskTier,
    lifecycleState: decoded.lifecycleState,
    baseDecimals: decoded.baseDecimals,
    quoteDecimals: decoded.quoteDecimals,
    revision: decoded.feedConfigRevision,
    registryEpoch: decoded.registryEpoch,
    bump: decoded.bump,
  });
}

export function verifyMimirFeedSnapshotV1(
  shell: MimirAccountShell,
  config: AuthenticatedMimirFeedConfigV1,
): AuthenticatedMimirFeedSnapshotV1 {
  const capturedShell = captureShell(shell, FEED_SNAPSHOT_MIN_HEADER_LEN, "MimirFeedSnapshotV1");
  const authenticatedConfig = requireAuthenticatedAccountFact(config, "MimirFeedConfigV1Fact");
  const data = capturedShell.data;
  assertReservedZero(data, [[12, 16], [110, 116], [336, 352], [504, 512]], "InvalidMimirFeedSnapshotV1Reserved");
  const decoded: FeedSnapshotHeader = decodeFeedSnapshotHeader(data);
  const [address] = deriveMimirFeedSnapshotPda(decoded.feedId);
  if (
    !capturedShell.address.equals(address) ||
    !same32(decoded.feedId, authenticatedConfig.feedId) ||
    !new PublicKey(decoded.feedConfig).equals(authenticatedConfig.key) ||
    decoded.feedConfigRevision !== authenticatedConfig.revision ||
    decoded.registryEpoch !== authenticatedConfig.registryEpoch
  ) {
    fail("InvalidMimirFeedSnapshotV1Binding");
  }
  return authenticatedAccountFact({
    kind: "FeedSnapshot",
    key: capturedShell.address,
    configKey: authenticatedConfig.key,
    feedId: Buffer.from(decoded.feedId),
    configRevision: decoded.feedConfigRevision,
    revision: decoded.snapshotRevision,
    status: decoded.status,
    riskTier: decoded.riskTier,
    slot: decoded.snapshotSlot,
    validUntilSlot: decoded.validUntilSlot,
    publishTime: decoded.snapshotUnixTs,
    priceExponent: decoded.priceExponent,
    priceX64: decoded.priceX64,
    priceLowerX64: decoded.priceLowerX64,
    priceUpperX64: decoded.priceUpperX64,
    confidenceBps: decoded.confidenceBps,
    dispersionBps: decoded.dispersionBps,
    coverageRatioBps: decoded.coverageRatioBps,
    sourceCount: decoded.sourceCount,
    venueCount: decoded.venueCount,
    correlationGroupCount: decoded.correlationGroupCount,
    quoteStatus: decoded.quoteStatus,
    maxRecommendedNotional: decoded.maxRecommendedNotional,
    manipulationCostFloor: decoded.manipulationCostFloor,
    attackerSetEconLossFloorNative: decoded.attackerSetEconLossFloorNative,
    attackerSetCapitalRequiredFloorNative: decoded.attackerSetCapitalRequiredFloorNative,
    config,
  });
}

export function verifyMimirCollateralOutputConfigV1(
  shell: MimirAccountShell,
): AuthenticatedMimirCollateralOutputConfigV1 {
  const capturedShell = captureShell(shell, MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_LEN, "MimirCollateralOutputConfigV1");
  const data = capturedShell.data;
  const value = decodeMimirCollateralOutputConfigV1(data);
  const [address, bump] = findMimirCollateralOutputConfigV1Pda(value.collateralMint, value.quoteMint);
  if (!capturedShell.address.equals(address) || value.bump !== bump) fail("InvalidMimirCollateralOutputConfigV1Pda");
  return authenticatedAccountFact({ kind: "CollateralOutputConfig" as const, key: capturedShell.address, data, value });
}

export function verifyMimirCollateralOutputSnapshotV1(
  shell: MimirAccountShell,
  config: AuthenticatedMimirCollateralOutputConfigV1,
): AuthenticatedMimirCollateralOutputSnapshotV1 {
  const capturedShell = captureShell(shell, MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_LEN, "MimirCollateralOutputSnapshotV1");
  const authenticatedConfig = requireAuthenticatedAccountFact(config, "MimirCollateralOutputConfigV1Fact");
  const data = capturedShell.data;
  const value = decodeMimirCollateralOutputSnapshotV1(data);
  const [address, bump] = findMimirCollateralOutputSnapshotV1Pda(authenticatedConfig.key);
  if (
    !capturedShell.address.equals(address) ||
    value.bump !== bump ||
    !value.config.equals(authenticatedConfig.key) ||
    !value.configHash.equals(authenticatedConfig.value.configHash) ||
    !value.collateralSolConfig.equals(authenticatedConfig.value.collateralSolConfig) ||
    !value.solQuoteConfig.equals(authenticatedConfig.value.solQuoteConfig)
  ) {
    fail("InvalidMimirCollateralOutputSnapshotV1Binding");
  }
  return authenticatedAccountFact({ kind: "CollateralOutputSnapshot" as const, key: capturedShell.address, configKey: authenticatedConfig.key, value, config });
}

export function computeMimirFeedPolicyCommitmentV1(
  registry: PublicKey,
  config: AuthenticatedMimirFeedConfigV1,
): Buffer {
  const authenticatedConfig = requireAuthenticatedAccountFact(config, "MimirFeedConfigV1Fact");
  return computeAuthenticatedFeedPolicyCommitmentV1(registry, authenticatedConfig);
}

function computeAuthenticatedFeedPolicyCommitmentV1(
  registry: PublicKey,
  authenticatedConfig: AuthenticatedMimirFeedConfigV1,
): Buffer {
  if (!(registry instanceof PublicKey) ||
    (authenticatedConfig.data.length !== FEED_CONFIG_HEADER_LEN &&
      authenticatedConfig.data.length !== FEED_CONFIG_V1_HEADER_LEN)) {
    fail("InvalidMimirFeedPolicyCommitmentV1Input");
  }
  return createHash("sha256")
    .update("MIMIR_FEED_POLICY_COMMITMENT_V1", "ascii")
    .update(Buffer.from([0]))
    .update(canonicalMimirCollateralProgramId().toBuffer())
    .update(registry.toBuffer())
    .update(authenticatedConfig.key.toBuffer())
    .update(authenticatedConfig.data)
    .digest();
}

function encodeTagOnly(tag: number, payload: readonly unknown[]): Buffer {
  if (payload.length !== 0) fail("CollateralOutputV1InstructionDataMustBeTagOnly");
  return Buffer.from([tag]);
}

function decodeTagOnly(data: Uint8Array, tag: number, name: string): void {
  if (data.byteLength !== 1 || data[0] !== tag) fail(name);
}

export function encodeCreateCollateralOutputConfigV1Data(...payload: never[]): Buffer {
  return encodeTagOnly(CREATE_COLLATERAL_OUTPUT_CONFIG_V1_TAG, payload);
}

export function decodeCreateCollateralOutputConfigV1Data(data: Uint8Array): void {
  decodeTagOnly(data, CREATE_COLLATERAL_OUTPUT_CONFIG_V1_TAG, "InvalidCreateCollateralOutputConfigV1Data");
}

export function encodeValidateCollateralPriceV1Data(...payload: never[]): Buffer {
  return encodeTagOnly(VALIDATE_COLLATERAL_PRICE_V1_TAG, payload);
}

export function decodeValidateCollateralPriceV1Data(data: Uint8Array): void {
  decodeTagOnly(data, VALIDATE_COLLATERAL_PRICE_V1_TAG, "InvalidValidateCollateralPriceV1Data");
}

export function encodeCreateCollateralOutputSnapshotV1Data(...payload: never[]): Buffer {
  return encodeTagOnly(CREATE_COLLATERAL_OUTPUT_SNAPSHOT_V1_TAG, payload);
}

export function decodeCreateCollateralOutputSnapshotV1Data(data: Uint8Array): void {
  decodeTagOnly(data, CREATE_COLLATERAL_OUTPUT_SNAPSHOT_V1_TAG, "InvalidCreateCollateralOutputSnapshotV1Data");
}

function readonly(pubkey: PublicKey): AccountMeta {
  return { pubkey: new PublicKey(pubkey.toBytes()), isSigner: false, isWritable: false };
}

function writable(pubkey: PublicKey): AccountMeta {
  return { pubkey: new PublicKey(pubkey.toBytes()), isSigner: false, isWritable: true };
}

function payer(pubkey: PublicKey): AccountMeta {
  return { pubkey: new PublicKey(pubkey.toBytes()), isSigner: true, isWritable: true };
}

function assertExactKeys(value: object, allowed: readonly string[], name: string): void {
  const actual = Object.keys(value).sort();
  const expected = [...allowed].sort();
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
    fail(name);
  }
}

function assertDistinctKeys(keys: readonly PublicKey[], name: string): void {
  if (keys.some((key) => !(key instanceof PublicKey))) fail(name);
  if (new Set(keys.map((key) => key.toBase58())).size !== keys.length) fail(name);
}

export interface CreateCollateralOutputConfigV1InstructionArgs {
  payer: PublicKey;
  collateralMint: PublicKey;
  quoteMint: PublicKey;
  collateralSolConfig: PublicKey;
  solQuoteConfig: PublicKey;
  registry: PublicKey;
}

function captureCreateCollateralOutputConfigV1InstructionArgs(
  args: CreateCollateralOutputConfigV1InstructionArgs,
): CreateCollateralOutputConfigV1InstructionArgs {
  const name = "MalformedCreateCollateralOutputConfigV1InstructionArgs";
  const value = captureOwnDataRecord(
    args,
    ["payer", "collateralMint", "quoteMint", "collateralSolConfig", "solQuoteConfig", "registry"],
    name,
  );
  return {
    payer: capturePublicKey(value.payer, name),
    collateralMint: capturePublicKey(value.collateralMint, name),
    quoteMint: capturePublicKey(value.quoteMint, name),
    collateralSolConfig: capturePublicKey(value.collateralSolConfig, name),
    solQuoteConfig: capturePublicKey(value.solQuoteConfig, name),
    registry: capturePublicKey(value.registry, name),
  };
}

export function createCollateralOutputConfigV1Instruction(
  args: CreateCollateralOutputConfigV1InstructionArgs,
): TransactionInstruction {
  const value = captureCreateCollateralOutputConfigV1InstructionArgs(args);
  const [outputConfig] = findMimirCollateralOutputConfigV1Pda(
    value.collateralMint,
    value.quoteMint,
  );
  assertDistinctKeys(
    [outputConfig, value.collateralSolConfig, value.solQuoteConfig, value.registry],
    "AliasedCreateCollateralOutputConfigV1Accounts",
  );
  return freshInstruction({
    programId: canonicalMimirCollateralProgramId(),
    keys: [
      payer(value.payer),
      writable(outputConfig),
      readonly(value.collateralSolConfig),
      readonly(value.solQuoteConfig),
      readonly(value.registry),
      readonly(freshPublicKey("SYSTEM", PublicKey)),
    ],
    data: encodeCreateCollateralOutputConfigV1Data(),
  });
}

export interface CreateCollateralOutputSnapshotV1InstructionArgs {
  payer: PublicKey;
  outputConfig: PublicKey;
}

function captureCreateCollateralOutputSnapshotV1InstructionArgs(
  args: CreateCollateralOutputSnapshotV1InstructionArgs,
): CreateCollateralOutputSnapshotV1InstructionArgs {
  const name = "MalformedCreateCollateralOutputSnapshotV1InstructionArgs";
  const value = captureOwnDataRecord(args, ["payer", "outputConfig"], name);
  return {
    payer: capturePublicKey(value.payer, name),
    outputConfig: capturePublicKey(value.outputConfig, name),
  };
}

export function createCollateralOutputSnapshotV1Instruction(
  args: CreateCollateralOutputSnapshotV1InstructionArgs,
): TransactionInstruction {
  const value = captureCreateCollateralOutputSnapshotV1InstructionArgs(args);
  const [outputSnapshot] = findMimirCollateralOutputSnapshotV1Pda(
    value.outputConfig,
  );
  assertDistinctKeys(
    [value.outputConfig, outputSnapshot],
    "AliasedCreateCollateralOutputSnapshotV1Accounts",
  );
  return freshInstruction({
    programId: canonicalMimirCollateralProgramId(),
    keys: [
      payer(value.payer),
      readonly(value.outputConfig),
      writable(outputSnapshot),
      readonly(freshPublicKey("SYSTEM", PublicKey)),
    ],
    data: encodeCreateCollateralOutputSnapshotV1Data(),
  });
}

export interface MimirCollateralComparisonV1 {
  oracleFlags: number;
  registry: PublicKey;
  conversionMode: "Identity" | "Direct" | "Via";
  descriptor: {
    collateralMint: PublicKey;
    quoteMint: PublicKey;
    collateralDecimals: number;
    quoteDecimals: number;
    collateralPriceConfig: PublicKey;
    collateralPriceId: Uint8Array;
    collateralPricePolicyHash: Uint8Array;
    marketFeedConfig: PublicKey;
    marketFeedId: Uint8Array;
    marketPolicyHash: Uint8Array;
  };
  market: { priceExponent: number; policyHash: Uint8Array };
  ordinary: {
    configRevision: bigint;
    snapshotRevision: bigint;
    twapRevision: bigint;
    slot: bigint;
    validUntilSlot: bigint;
    publishTime: bigint;
    pointPrice: bigint;
    robustCap: bigint;
    maxRecommendedNotional: bigint;
    manipulationCostFloor: bigint;
    confidenceBps: number;
    dispersionBps: number;
    coverageRatioBps: number;
    sourceCount: number;
    venueCount: number;
    correlationGroupCount: number;
    quoteStatus: number;
    riskTier: number;
  };
}

interface ResolverBase {
  comparison: MimirCollateralComparisonV1;
  ordinaryConfig: AuthenticatedMimirFeedConfigV1;
  ordinarySnapshot: AuthenticatedMimirFeedSnapshotV1;
}

export type ResolveMimirCollateralV1Args =
  | (ResolverBase & { mode: "Identity" })
  | (ResolverBase & {
      mode: "Direct";
      config: AuthenticatedMimirFeedConfigV1;
      snapshot: AuthenticatedMimirFeedSnapshotV1;
    })
  | (ResolverBase & {
      mode: "Via";
      outputConfig: AuthenticatedMimirCollateralOutputConfigV1;
      outputSnapshot: AuthenticatedMimirCollateralOutputSnapshotV1;
      collateralSolConfig: AuthenticatedMimirFeedConfigV1;
      collateralSolSnapshot: AuthenticatedMimirFeedSnapshotV1;
      solQuoteConfig: AuthenticatedMimirFeedConfigV1;
      solQuoteSnapshot: AuthenticatedMimirFeedSnapshotV1;
    });

interface ResolvedBase {
  native: boolean;
  registry: PublicKey;
  ordinarySnapshotKey: PublicKey;
}

export type MimirCollateralResolverFactV1 = AuthenticatedResolverFactBrand & (
  | (ResolvedBase & { kind: "Identity" })
  | (ResolvedBase & {
      kind: "DirectExactReuse";
      snapshot: PublicKey;
      config: PublicKey;
    })
  | (ResolvedBase & {
      kind: "DirectGeneric";
      snapshot: PublicKey;
      config: PublicKey;
    })
  | (ResolvedBase & {
      kind: "Via";
      outputSnapshot: PublicKey;
      outputConfig: PublicKey;
      collateralSolConfig: PublicKey;
      collateralSolSnapshot: PublicKey;
      solQuoteConfig: PublicKey;
      solQuoteSnapshot: PublicKey;
    }));

export interface AuthenticatedMimirCollateralResolverFactV1 {
  readonly authorityVersion: 1;
  readonly kind: "Identity" | "DirectExactReuse" | "DirectGeneric" | "Via";
  readonly native: boolean;
  readonly registry: PublicKey;
  readonly ordinaryConfigKey: PublicKey;
  readonly ordinarySnapshotKey: PublicKey;
  readonly ordinaryConfigRevision: bigint;
  readonly ordinarySnapshotRevision: bigint;
  readonly ordinaryTwapRevision: bigint;
  readonly collateralSnapshotRevision: bigint;
  readonly collateralValidUntilSlot: bigint;
  readonly tail: readonly PublicKey[];
  readonly validator: TransactionInstruction | null;
}

export function captureAuthenticatedMimirCollateralResolverFactV1(
  fact: MimirCollateralResolverFactV1,
): AuthenticatedMimirCollateralResolverFactV1 {
  const authority =
    fact !== null && typeof fact === "object"
      ? resolverFactAuthorities.get(fact)
      : undefined;
  if (!authority) fail("UnauthenticatedMimirCollateralResolverFactV1");
  return cloneFactAuthority(authority.capture);
}

function captureMimirCollateralComparisonV1(value: unknown): MimirCollateralComparisonV1 {
  const comparisonName = "MalformedMimirCollateralComparisonV1";
  const comparison = captureOwnDataRecord(
    value,
    ["oracleFlags", "registry", "conversionMode", "descriptor", "market", "ordinary"],
    comparisonName,
  );
  const descriptorName = "MalformedMimirCollateralDescriptorV1";
  const descriptor = captureOwnDataRecord(
    comparison.descriptor,
    ["collateralMint", "quoteMint", "collateralDecimals", "quoteDecimals", "collateralPriceConfig", "collateralPriceId", "collateralPricePolicyHash", "marketFeedConfig", "marketFeedId", "marketPolicyHash"],
    descriptorName,
  );
  const marketName = "MalformedMimirCollateralMarketV1";
  const market = captureOwnDataRecord(comparison.market, ["priceExponent", "policyHash"], marketName);
  const ordinaryName = "MalformedMimirCollateralOrdinaryV1";
  const ordinary = captureOwnDataRecord(
    comparison.ordinary,
    ["configRevision", "snapshotRevision", "twapRevision", "slot", "validUntilSlot", "publishTime", "pointPrice", "robustCap", "maxRecommendedNotional", "manipulationCostFloor", "confidenceBps", "dispersionBps", "coverageRatioBps", "sourceCount", "venueCount", "correlationGroupCount", "quoteStatus", "riskTier"],
    ordinaryName,
  );
  return {
    oracleFlags: comparison.oracleFlags as number,
    registry: capturePublicKey(comparison.registry, comparisonName),
    conversionMode: comparison.conversionMode as MimirCollateralComparisonV1["conversionMode"],
    descriptor: {
      collateralMint: capturePublicKey(descriptor.collateralMint, descriptorName),
      quoteMint: capturePublicKey(descriptor.quoteMint, descriptorName),
      collateralDecimals: descriptor.collateralDecimals as number,
      quoteDecimals: descriptor.quoteDecimals as number,
      collateralPriceConfig: capturePublicKey(descriptor.collateralPriceConfig, descriptorName),
      collateralPriceId: captureBytes(descriptor.collateralPriceId, descriptorName),
      collateralPricePolicyHash: captureBytes(descriptor.collateralPricePolicyHash, descriptorName),
      marketFeedConfig: capturePublicKey(descriptor.marketFeedConfig, descriptorName),
      marketFeedId: captureBytes(descriptor.marketFeedId, descriptorName),
      marketPolicyHash: captureBytes(descriptor.marketPolicyHash, descriptorName),
    },
    market: {
      priceExponent: market.priceExponent as number,
      policyHash: captureBytes(market.policyHash, marketName),
    },
    ordinary: ordinary as unknown as MimirCollateralComparisonV1["ordinary"],
  };
}

function captureResolveMimirCollateralV1Args(
  args: ResolveMimirCollateralV1Args,
): ResolveMimirCollateralV1Args {
  const identityKeys = ["mode", "comparison", "ordinaryConfig", "ordinarySnapshot"];
  const directKeys = [...identityKeys, "config", "snapshot"];
  const viaKeys = [
    ...identityKeys,
    "outputConfig",
    "outputSnapshot",
    "collateralSolConfig",
    "collateralSolSnapshot",
    "solQuoteConfig",
    "solQuoteSnapshot",
  ];
  const malformed = "MalformedResolveMimirCollateralV1Args";
  const source = captureOwnDataRecord(args, null, malformed);
  const expected = source.mode === "Identity"
    ? identityKeys
    : source.mode === "Direct"
      ? directKeys
      : source.mode === "Via"
        ? viaKeys
        : null;
  if (expected === null) fail("UnknownMimirCollateralModeV1");
  assertExactKeys(source, expected, `Malformed${source.mode}MimirCollateralV1`);
  const base = {
    mode: source.mode,
    comparison: captureMimirCollateralComparisonV1(source.comparison),
    ordinaryConfig: source.ordinaryConfig,
    ordinarySnapshot: source.ordinarySnapshot,
  };
  if (source.mode === "Identity") return base as ResolveMimirCollateralV1Args;
  if (source.mode === "Direct") {
    return { ...base, config: source.config, snapshot: source.snapshot } as ResolveMimirCollateralV1Args;
  }
  return {
    ...base,
    outputConfig: source.outputConfig,
    outputSnapshot: source.outputSnapshot,
    collateralSolConfig: source.collateralSolConfig,
    collateralSolSnapshot: source.collateralSolSnapshot,
    solQuoteConfig: source.solQuoteConfig,
    solQuoteSnapshot: source.solQuoteSnapshot,
  } as ResolveMimirCollateralV1Args;
}

export function normalizeMimirCollateralPriceX64(
  pointX64: bigint,
  exponent: number,
): bigint {
  if (pointX64 === 0n || !Number.isInteger(exponent) || exponent < -18 || exponent > 18) {
    fail("InvalidMimirCollateralNormalizedPrice");
  }
  const scale = 10n ** BigInt(Math.abs(exponent));
  const value = exponent < 0
    ? (pointX64 * scale) >> 64n
    : exponent > 0
      ? pointX64 / ((1n << 64n) * scale)
      : pointX64 >> 64n;
  if (value > U64_MAX) fail("InvalidMimirCollateralNormalizedPrice");
  return value;
}

function validateComparisonShape(value: MimirCollateralComparisonV1): void {
  assertExactKeys(value, ["oracleFlags", "registry", "conversionMode", "descriptor", "market", "ordinary"], "MalformedMimirCollateralComparisonV1");
  assertExactKeys(value.descriptor, ["collateralMint", "quoteMint", "collateralDecimals", "quoteDecimals", "collateralPriceConfig", "collateralPriceId", "collateralPricePolicyHash", "marketFeedConfig", "marketFeedId", "marketPolicyHash"], "MalformedMimirCollateralDescriptorV1");
  assertExactKeys(value.market, ["priceExponent", "policyHash"], "MalformedMimirCollateralMarketV1");
  assertExactKeys(value.ordinary, ["configRevision", "snapshotRevision", "twapRevision", "slot", "validUntilSlot", "publishTime", "pointPrice", "robustCap", "maxRecommendedNotional", "manipulationCostFloor", "confidenceBps", "dispersionBps", "coverageRatioBps", "sourceCount", "venueCount", "correlationGroupCount", "quoteStatus", "riskTier"], "MalformedMimirCollateralOrdinaryV1");
  if (!Number.isInteger(value.oracleFlags) || value.oracleFlags < 0 || !(value.registry instanceof PublicKey)) {
    fail("InvalidMimirCollateralComparisonV1");
  }
  exact32(value.descriptor.collateralPriceId, "InvalidMimirCollateralPriceId");
  exact32(value.descriptor.collateralPricePolicyHash, "InvalidMimirCollateralPolicyHash");
  exact32(value.descriptor.marketFeedId, "InvalidMimirMarketFeedId");
  exact32(value.descriptor.marketPolicyHash, "InvalidMimirMarketPolicyHash");
  exact32(value.market.policyHash, "InvalidMimirMarketPolicyHash");
}

function directIsValid(
  comparison: MimirCollateralComparisonV1,
  config: AuthenticatedMimirFeedConfigV1,
  snapshot: AuthenticatedMimirFeedSnapshotV1,
): boolean {
  const descriptor = comparison.descriptor;
  return comparison.conversionMode === "Direct" &&
    sameKey(config.key, descriptor.collateralPriceConfig) &&
    same32(config.feedId, descriptor.collateralPriceId) &&
    sameKey(config.baseMint, descriptor.collateralMint) &&
    sameKey(config.quoteMint, descriptor.quoteMint) &&
    config.lifecycleState === 3 &&
    config.baseDecimals === descriptor.collateralDecimals &&
    config.quoteDecimals === descriptor.quoteDecimals &&
    config.priceExponent === comparison.market.priceExponent &&
    same32(computeAuthenticatedFeedPolicyCommitmentV1(comparison.registry, config), descriptor.collateralPricePolicyHash) &&
    sameKey(snapshot.configKey, config.key) &&
    same32(snapshot.feedId, descriptor.collateralPriceId) &&
    snapshot.status === 0 &&
    snapshot.priceExponent === comparison.market.priceExponent &&
    snapshot.revision !== 0n && snapshot.slot !== 0n &&
    snapshot.validUntilSlot >= snapshot.slot &&
    snapshot.priceLowerX64 !== 0n &&
    snapshot.priceLowerX64 <= snapshot.priceX64 && snapshot.priceX64 <= snapshot.priceUpperX64;
}

function isExactReuse(
  comparison: MimirCollateralComparisonV1,
  config: AuthenticatedMimirFeedConfigV1,
  snapshot: AuthenticatedMimirFeedSnapshotV1,
  ordinaryConfig: AuthenticatedMimirFeedConfigV1,
  ordinarySnapshot: AuthenticatedMimirFeedSnapshotV1,
): boolean {
  const descriptor = comparison.descriptor;
  const ordinary = comparison.ordinary;
  return sameKey(config.key, ordinaryConfig.key) && sameKey(snapshot.key, ordinarySnapshot.key) &&
    sameKey(descriptor.collateralPriceConfig, descriptor.marketFeedConfig) &&
    same32(descriptor.collateralPriceId, descriptor.marketFeedId) &&
    same32(descriptor.collateralPricePolicyHash, descriptor.marketPolicyHash) &&
    same32(descriptor.marketPolicyHash, comparison.market.policyHash) &&
    same32(comparison.market.policyHash, computeAuthenticatedFeedPolicyCommitmentV1(comparison.registry, config)) &&
    same32(config.feedId, descriptor.marketFeedId) &&
    config.revision === ordinary.configRevision &&
    config.registryEpoch === ordinaryConfig.registryEpoch &&
    snapshot.revision === ordinary.snapshotRevision &&
    snapshot.slot === ordinary.slot && snapshot.validUntilSlot === ordinary.validUntilSlot &&
    snapshot.publishTime === ordinary.publishTime &&
    normalizeMimirCollateralPriceX64(snapshot.priceX64, comparison.market.priceExponent) === ordinary.pointPrice &&
    ordinary.twapRevision !== 0n && ordinary.robustCap !== 0n &&
    snapshot.maxRecommendedNotional === ordinary.maxRecommendedNotional &&
    snapshot.manipulationCostFloor === ordinary.manipulationCostFloor &&
    snapshot.confidenceBps === ordinary.confidenceBps &&
    snapshot.dispersionBps === ordinary.dispersionBps &&
    snapshot.coverageRatioBps === ordinary.coverageRatioBps &&
    snapshot.sourceCount === ordinary.sourceCount && snapshot.venueCount === ordinary.venueCount &&
    snapshot.correlationGroupCount === ordinary.correlationGroupCount &&
    snapshot.quoteStatus === ordinary.quoteStatus && snapshot.riskTier === ordinary.riskTier;
}

export function resolveMimirCollateralV1(
  args: ResolveMimirCollateralV1Args,
): MimirCollateralResolverFactV1 {
  const value = captureResolveMimirCollateralV1Args(args) as ResolveMimirCollateralV1Args & Record<string, unknown>;
  const ordinaryConfigFact = requireAuthenticatedAccountFact(value.ordinaryConfig, "MimirOrdinaryConfigV1Fact");
  const ordinarySnapshotFact = requireAuthenticatedAccountFact(value.ordinarySnapshot, "MimirOrdinarySnapshotV1Fact");
  validateComparisonShape(value.comparison);
  const base: ResolvedBase = {
    native: (value.comparison.oracleFlags & MIMIR_ORACLE_FLAG_SINGLE_SOURCE_NATIVE_TWAP) !== 0,
    registry: value.comparison.registry,
    ordinarySnapshotKey: ordinarySnapshotFact.key,
  };
  const captureBase = {
    authorityVersion: 1 as const,
    native: base.native,
    registry: base.registry,
    ordinaryConfigKey: ordinaryConfigFact.key,
    ordinarySnapshotKey: ordinarySnapshotFact.key,
    ordinaryConfigRevision: ordinaryConfigFact.revision,
    ordinarySnapshotRevision: ordinarySnapshotFact.revision,
    ordinaryTwapRevision: value.comparison.ordinary.twapRevision,
  };
  if (
    ordinaryConfigFact.kind !== "FeedConfig" ||
    ordinarySnapshotFact.kind !== "FeedSnapshot" ||
    !ordinarySnapshotFact.configKey.equals(ordinaryConfigFact.key)
  ) fail("InvalidMimirOrdinaryBindingV1");
  if (value.mode !== value.comparison.conversionMode) fail("MimirCollateralModeMismatch");
  if (value.mode === "Identity") {
    assertExactKeys(value, ["mode", "comparison", "ordinaryConfig", "ordinarySnapshot"], "MalformedIdentityMimirCollateralV1");
    const descriptor = value.comparison.descriptor;
    if (
      !descriptor.collateralMint.equals(descriptor.quoteMint) ||
      descriptor.collateralDecimals !== 6 || descriptor.quoteDecimals !== 6 ||
      !descriptor.collateralPriceConfig.equals(ZERO_PUBLIC_KEY) ||
      !same32(descriptor.collateralPriceId, ZERO_32) ||
      !same32(descriptor.collateralPricePolicyHash, ZERO_32)
    ) fail("InvalidIdentityMimirCollateralV1");
    return authenticatedResolverFact(
      { ...base, kind: "Identity" as const },
      {
        ...captureBase,
        kind: "Identity",
        collateralSnapshotRevision: ordinarySnapshotFact.revision,
        collateralValidUntilSlot: ordinarySnapshotFact.validUntilSlot,
        tail: [],
      },
    );
  }
  if (value.mode === "Direct") {
    assertExactKeys(value, ["mode", "comparison", "ordinaryConfig", "ordinarySnapshot", "config", "snapshot"], "MalformedDirectMimirCollateralV1");
    const directConfigFact = requireAuthenticatedAccountFact(value.config, "MimirDirectConfigV1Fact");
    const directSnapshotFact = requireAuthenticatedAccountFact(value.snapshot, "MimirDirectSnapshotV1Fact");
    if (!directIsValid(value.comparison, directConfigFact, directSnapshotFact)) fail("InvalidDirectMimirCollateralV1");
    if (
      directConfigFact.key.equals(value.comparison.registry) ||
      directSnapshotFact.key.equals(directConfigFact.key) ||
      directSnapshotFact.key.equals(value.comparison.registry)
    ) fail("AliasedDirectMimirCollateralV1");
    const kind = isExactReuse(value.comparison, directConfigFact, directSnapshotFact, ordinaryConfigFact, ordinarySnapshotFact)
      ? "DirectExactReuse" as const : "DirectGeneric" as const;
    return authenticatedResolverFact({
      ...base,
      kind,
      snapshot: directSnapshotFact.key,
      config: directConfigFact.key,
    }, {
      ...captureBase,
      kind,
      collateralSnapshotRevision: directSnapshotFact.revision,
      collateralValidUntilSlot: kind === "DirectExactReuse"
        ? ordinarySnapshotFact.validUntilSlot
        : directSnapshotFact.validUntilSlot,
      tail: [directConfigFact.key, directSnapshotFact.key],
    });
  }
  if (value.mode === "Via") {
    assertExactKeys(value, ["mode", "comparison", "ordinaryConfig", "ordinarySnapshot", "outputConfig", "outputSnapshot", "collateralSolConfig", "collateralSolSnapshot", "solQuoteConfig", "solQuoteSnapshot"], "MalformedViaMimirCollateralV1");
    const outputConfigFact = requireAuthenticatedAccountFact(value.outputConfig, "MimirOutputConfigV1Fact");
    const outputSnapshotFact = requireAuthenticatedAccountFact(value.outputSnapshot, "MimirOutputSnapshotV1Fact");
    const collateralSolConfigFact = requireAuthenticatedAccountFact(value.collateralSolConfig, "MimirCollateralSolConfigV1Fact");
    const collateralSolSnapshotFact = requireAuthenticatedAccountFact(value.collateralSolSnapshot, "MimirCollateralSolSnapshotV1Fact");
    const solQuoteConfigFact = requireAuthenticatedAccountFact(value.solQuoteConfig, "MimirSolQuoteConfigV1Fact");
    const solQuoteSnapshotFact = requireAuthenticatedAccountFact(value.solQuoteSnapshot, "MimirSolQuoteSnapshotV1Fact");
    const descriptor = value.comparison.descriptor;
    const config = outputConfigFact.value;
    const snapshot = outputSnapshotFact.value;
    if (
      value.comparison.conversionMode !== "Via" ||
      snapshot.status !== CANONICAL_SNAPSHOT_STATUS.Valid ||
      snapshot.revision === 0n ||
      snapshot.collateralSolConfigRevision === 0n ||
      snapshot.solQuoteConfigRevision === 0n ||
      snapshot.collateralSolSnapshotRevision === 0n ||
      snapshot.solQuoteSnapshotRevision === 0n ||
      snapshot.collateralSolObservationSlot === 0n ||
      snapshot.solQuoteObservationSlot === 0n ||
      snapshot.snapshotSlot < (snapshot.collateralSolObservationSlot > snapshot.solQuoteObservationSlot ? snapshot.collateralSolObservationSlot : snapshot.solQuoteObservationSlot) ||
      snapshot.validUntilSlot < snapshot.snapshotSlot ||
      snapshot.priceLowerX64 === 0n || snapshot.priceLowerX64 > snapshot.priceX64 || snapshot.priceX64 > snapshot.priceUpperX64 ||
      snapshot.maxRecommendedNotionalQuoteE6 === 0n || snapshot.manipulationCostFloorQuoteE6 === 0n ||
      snapshot.econLossFloorQuoteE6 === 0n || snapshot.capitalRequiredFloorQuoteE6 === 0n ||
      snapshot.sourceCount === 0 || snapshot.venueCount === 0 || snapshot.correlationGroupCount === 0 ||
      snapshot.orderedInputHash.equals(ZERO_32) || snapshot.snapshotHash.equals(ZERO_32) ||
      !outputSnapshotFact.configKey.equals(outputConfigFact.key) ||
      !outputConfigFact.key.equals(descriptor.collateralPriceConfig) ||
      !config.collateralMint.equals(descriptor.collateralMint) ||
      !config.quoteMint.equals(descriptor.quoteMint) ||
      config.collateralDecimals !== descriptor.collateralDecimals ||
      config.quoteDecimals !== descriptor.quoteDecimals ||
      config.priceExponent !== value.comparison.market.priceExponent ||
      !same32(config.orderedPolicyHash, descriptor.collateralPricePolicyHash) ||
      !config.registry.equals(value.comparison.registry) ||
      !config.collateralSolConfig.equals(collateralSolConfigFact.key) ||
      !config.solQuoteConfig.equals(solQuoteConfigFact.key) ||
      !snapshot.collateralSolConfig.equals(collateralSolConfigFact.key) ||
      !snapshot.solQuoteConfig.equals(solQuoteConfigFact.key) ||
      !collateralSolSnapshotFact.configKey.equals(collateralSolConfigFact.key) ||
      !solQuoteSnapshotFact.configKey.equals(solQuoteConfigFact.key)
    ) fail("InvalidViaMimirCollateralV1");
    const keys = [outputSnapshotFact.key, outputConfigFact.key, value.comparison.registry, collateralSolConfigFact.key, collateralSolSnapshotFact.key, solQuoteConfigFact.key, solQuoteSnapshotFact.key];
    const allowedAlias = (a: PublicKey, b: PublicKey) =>
      (a.equals(collateralSolSnapshotFact.key) || a.equals(solQuoteSnapshotFact.key)) && b.equals(ordinarySnapshotFact.key);
    for (let left = 0; left < keys.length; left += 1) for (let right = left + 1; right < keys.length; right += 1) {
      if (keys[left]!.equals(keys[right]!) && !allowedAlias(keys[left]!, keys[right]!) && !allowedAlias(keys[right]!, keys[left]!)) {
        fail("AliasedViaMimirCollateralV1");
      }
    }
    return authenticatedResolverFact(
      { ...base, kind: "Via" as const, outputSnapshot: outputSnapshotFact.key, outputConfig: outputConfigFact.key, collateralSolConfig: collateralSolConfigFact.key, collateralSolSnapshot: collateralSolSnapshotFact.key, solQuoteConfig: solQuoteConfigFact.key, solQuoteSnapshot: solQuoteSnapshotFact.key },
      {
        ...captureBase,
        kind: "Via",
        collateralSnapshotRevision: snapshot.revision,
        collateralValidUntilSlot: snapshot.validUntilSlot,
        tail: [outputConfigFact.key, outputSnapshotFact.key],
      },
    );
  }
  fail("UnknownMimirCollateralModeV1");
}

function createValidateCollateralPriceV1InstructionFromAuthority(
  fact: MimirCollateralResolverFactV1,
): TransactionInstruction | null {
  if (fact.kind === "Identity") {
    assertExactKeys(fact, ["kind", "native", "registry", "ordinarySnapshotKey"], "MalformedIdentityCollateralResolverFactV1");
    return null;
  }
  if (fact.kind === "DirectExactReuse") {
    assertExactKeys(fact, ["kind", "native", "registry", "ordinarySnapshotKey", "snapshot", "config"], "MalformedDirectExactReuseCollateralResolverFactV1");
    if (!fact.snapshot.equals(fact.ordinarySnapshotKey)) fail("InvalidDirectExactReuseCollateralResolverFactV1");
    return null;
  }
  let keys: AccountMeta[];
  if (fact.kind === "DirectGeneric") {
    assertExactKeys(fact, ["kind", "native", "registry", "ordinarySnapshotKey", "snapshot", "config"], "MalformedDirectCollateralResolverFactV1");
    assertDistinctKeys([fact.config, fact.registry], "AliasedDirectCollateralPriceV1Accounts");
    if (fact.snapshot.equals(fact.config) || fact.snapshot.equals(fact.registry)) fail("AliasedDirectCollateralPriceV1Accounts");
    keys = [fact.snapshot.equals(fact.ordinarySnapshotKey) ? writable(fact.snapshot) : readonly(fact.snapshot), readonly(fact.config), readonly(fact.registry)];
  } else if (fact.kind === "Via") {
    assertExactKeys(fact, ["kind", "native", "registry", "ordinarySnapshotKey", "outputSnapshot", "outputConfig", "collateralSolConfig", "collateralSolSnapshot", "solQuoteConfig", "solQuoteSnapshot"], "MalformedViaCollateralResolverFactV1");
    const ordered = [fact.outputSnapshot, fact.outputConfig, fact.registry, fact.collateralSolConfig, fact.collateralSolSnapshot, fact.solQuoteConfig, fact.solQuoteSnapshot];
    for (let left = 0; left < ordered.length; left += 1) for (let right = left + 1; right < ordered.length; right += 1) {
      if (!ordered[left]!.equals(ordered[right]!)) continue;
      const leftRaw = left === 4 || left === 6;
      const rightRaw = right === 4 || right === 6;
      if (!(leftRaw && rightRaw && ordered[left]!.equals(fact.ordinarySnapshotKey))) {
        fail("AliasedViaCollateralPriceV1Accounts");
      }
    }
    keys = ordered.map((pubkey, index) => index === 0 || ((index === 4 || index === 6) && pubkey.equals(fact.ordinarySnapshotKey)) ? writable(pubkey) : readonly(pubkey));
  } else {
    fail("UnknownMimirCollateralResolverFactV1");
  }
  return freshInstruction({ programId: canonicalMimirCollateralProgramId(), keys, data: encodeValidateCollateralPriceV1Data() });
}

export function createValidateCollateralPriceV1Instruction(
  fact: MimirCollateralResolverFactV1,
): TransactionInstruction | null {
  if (!authenticatedResolverFacts.has(fact)) fail("UnauthenticatedMimirCollateralResolverFactV1");
  const authority = resolverFactAuthorities.get(fact);
  if (!authority) fail("UnauthenticatedMimirCollateralResolverFactV1");
  return createValidateCollateralPriceV1InstructionFromAuthority(authority.fact);
}
