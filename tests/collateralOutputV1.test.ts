import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import {
  CREATE_COLLATERAL_OUTPUT_CONFIG_V1_TAG,
  CREATE_COLLATERAL_OUTPUT_SNAPSHOT_V1_TAG,
  CONFIG_OFFSETS,
  CLOSE_STALE_PROOF_OR_BUCKET_V1_TAG,
  FEED_CONFIG_V1_HEADER_LEN,
  MIMIR_ORACLE_FLAG_SINGLE_SOURCE_NATIVE_TWAP,
  OFFSETS,
  QuoteStatus,
  REFRESH_COMPOSITE_SNAPSHOT_V1_TAG,
  REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_TAG,
  RiskTier,
  SourceDirection,
  VALIDATE_COLLATERAL_PRICE_V1_TAG,
} from "../src/constants.js";
import {
  createCloseStaleProofOrBucketV1Instruction,
} from "../src/instructions.js";
import {
  MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_HASH_DOMAIN,
  MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_LEN,
  MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_MAGIC,
  MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_OFFSETS,
  MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_HASH_DOMAIN,
  MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_LEN,
  MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_MAGIC,
  MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_OFFSETS,
  MIMIR_COLLATERAL_OUTPUT_COHORT_V1,
  MIMIR_COLLATERAL_PROGRAM_ID,
  MimirCollateralOutputProfile,
  MimirCollateralOutputSnapshotStatus,
  computeMimirCollateralOutputConfigV1Hash,
  computeMimirCollateralOutputSnapshotV1Hash,
  createCollateralOutputConfigV1Instruction,
  createCollateralOutputSnapshotV1Instruction,
  captureAuthenticatedMimirCollateralResolverFactV1,
  createValidateCollateralPriceV1Instruction,
  computeMimirFeedPolicyCommitmentV1,
  decodeCreateCollateralOutputConfigV1Data,
  decodeCreateCollateralOutputSnapshotV1Data,
  decodeMimirCollateralOutputConfigV1,
  decodeMimirCollateralOutputSnapshotV1,
  decodeValidateCollateralPriceV1Data,
  encodeCreateCollateralOutputConfigV1Data,
  encodeCreateCollateralOutputSnapshotV1Data,
  encodeMimirCollateralOutputConfigV1,
  encodeMimirCollateralOutputSnapshotV1,
  encodeValidateCollateralPriceV1Data,
  findMimirCollateralOutputConfigV1Pda,
  findMimirCollateralOutputSnapshotV1Pda,
  getMimirCollateralOutputCohortV1Bytes,
  normalizeMimirCollateralPriceX64,
  resolveMimirCollateralV1,
  verifyMimirCollateralOutputConfigV1,
  verifyMimirCollateralOutputSnapshotV1,
  verifyMimirFeedConfigV1,
  verifyMimirFeedSnapshotV1,
  type EncodeMimirCollateralOutputConfigV1Args,
  type EncodeMimirCollateralOutputSnapshotV1Args,
  type AuthenticatedMimirFeedConfigV1,
  type MimirCollateralResolverFactV1,
} from "../src/collateralOutputV1.js";
import { buildTestFeedConfigHeader, buildTestSnapshotHeader, TEST_FEED_ID } from "../src/fixtures.js";
import { findFeedConfigPda, findFeedSnapshotPda } from "../src/pda.js";

const key = (fill: number) => new PublicKey(Buffer.alloc(32, fill));
const hash = (fill: number) => Buffer.alloc(32, fill);
const U64_MAX = (1n << 64n) - 1n;
const U128_MAX = (1n << 128n) - 1n;
const CANONICAL_COLLATERAL_PROGRAM = new PublicKey("TYo5SEVfHyFzpjsbFVzNFKTnmLdBvdYjLxmnv32iQ9r");
const LEGACY_COLLATERAL_PROGRAM = new PublicKey("GqGbSz8rncAyJRpDgJ1RN7vBvkaAi3dXRF4xNQfFuMVe");

function deriveOrdinaryPdas(feedId: Uint8Array, program = CANONICAL_COLLATERAL_PROGRAM) {
  return {
    config: PublicKey.findProgramAddressSync([Buffer.from("feed_config"), Buffer.from(feedId)], program),
    snapshot: PublicKey.findProgramAddressSync([Buffer.from("feed_snapshot"), Buffer.from(feedId)], program),
  };
}

const configArgs: EncodeMimirCollateralOutputConfigV1Args = {
  bump: 253,
  status: MimirCollateralOutputProfile.CollateralOnlyV1,
  collateralMint: key(1),
  quoteMint: key(2),
  collateralSolConfig: key(3),
  solQuoteConfig: key(4),
  registry: key(5),
  registryEpoch: 0x0102_0304_0506_0708n,
  collateralDecimals: 8,
  solDecimals: 9,
  quoteDecimals: 6,
  orientation: SourceDirection.QuotePerBase,
  priceExponent: -8,
  profile: MimirCollateralOutputProfile.CollateralOnlyV1,
  orderedPolicyHash: hash(6),
};

const snapshotArgs: EncodeMimirCollateralOutputSnapshotV1Args = {
  bump: 252,
  status: MimirCollateralOutputSnapshotStatus.Valid,
  config: key(8),
  configHash: hash(9),
  collateralSolConfig: key(10),
  solQuoteConfig: key(11),
  revision: 12n,
  collateralSolConfigRevision: 13n,
  solQuoteConfigRevision: 14n,
  collateralSolSnapshotRevision: 15n,
  solQuoteSnapshotRevision: 16n,
  collateralSolObservationSlot: 100n,
  solQuoteObservationSlot: 102n,
  collateralSolValidUntilSlot: 150n,
  solQuoteValidUntilSlot: 145n,
  snapshotSlot: 103n,
  validUntilSlot: 140n,
  priceX64: 3n << 64n,
  priceLowerX64: (3n << 64n) - 20n,
  priceUpperX64: (3n << 64n) + 30n,
  maxRecommendedNotionalQuoteE6: 1_000_000_000n,
  manipulationCostFloorQuoteE6: 2_000_000n,
  econLossFloorQuoteE6: 3_000_000n,
  capitalRequiredFloorQuoteE6: 4_000_000n,
  confidenceBps: 25,
  dispersionBps: 40,
  coverageRatioBps: 9_500,
  sourceCount: 3,
  venueCount: 2,
  correlationGroupCount: 2,
  quoteStatus: QuoteStatus.Ok,
  riskTier: RiskTier.TierA,
  orderedInputHash: hash(12),
};

function canonicalHash(domain: string, prefix: Uint8Array): Buffer {
  return createHash("sha256")
    .update(domain, "ascii")
    .update(Buffer.from([0]))
    .update(prefix)
    .digest();
}

function rehashConfig(data: Buffer): void {
  computeMimirCollateralOutputConfigV1Hash(data).copy(
    data,
    MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_OFFSETS.configHash,
  );
}

function rehashSnapshot(data: Buffer): void {
  computeMimirCollateralOutputSnapshotV1Hash(data).copy(
    data,
    MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_OFFSETS.snapshotHash,
  );
}

function assertMeta(
  actual: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean },
  pubkey: PublicKey,
  isSigner: boolean,
  isWritable: boolean,
): void {
  assert.equal(actual.pubkey.toBase58(), pubkey.toBase58());
  assert.equal(actual.isSigner, isSigner);
  assert.equal(actual.isWritable, isWritable);
}

function withOwnGetter<T extends object>(
  value: T,
  property: string,
  get: () => unknown,
): T {
  const copy = Object.create(Object.getPrototypeOf(value), Object.getOwnPropertyDescriptors(value)) as T;
  Object.defineProperty(copy, property, { configurable: true, enumerable: true, get });
  return copy;
}

function verifiedOrdinary(feedFill = 40, baseFill = 41, quoteFill = 42) {
  const feedId = hash(feedFill);
  const ordinaryPdas = deriveOrdinaryPdas(feedId);
  const [configKey, configBump] = ordinaryPdas.config;
  const configData = buildTestFeedConfigHeader((data) => {
    feedId.copy(data, CONFIG_OFFSETS.feedId);
    hash(baseFill).copy(data, CONFIG_OFFSETS.baseMint);
    hash(quoteFill).copy(data, CONFIG_OFFSETS.quoteMint);
    data[CONFIG_OFFSETS.lifecycleState] = 3;
    data[CONFIG_OFFSETS.bump] = configBump;
  });
  const config = verifyMimirFeedConfigV1({ address: configKey, owner: MIMIR_COLLATERAL_PROGRAM_ID, executable: false, data: configData });
  const [snapshotKey] = ordinaryPdas.snapshot;
  const snapshotData = buildTestSnapshotHeader((data) => {
    feedId.copy(data, OFFSETS.feedId);
    configKey.toBuffer().copy(data, OFFSETS.feedConfig);
  });
  const snapshot = verifyMimirFeedSnapshotV1({ address: snapshotKey, owner: MIMIR_COLLATERAL_PROGRAM_ID, executable: false, data: snapshotData }, config);
  return { config, snapshot };
}

function directResolverFixture() {
  const { config, snapshot } = verifiedOrdinary();
  const registry = key(25);
  const commitment = computeMimirFeedPolicyCommitmentV1(registry, config);
  const pointPrice = (snapshot.priceX64 * (10n ** BigInt(-snapshot.priceExponent))) >> 64n;
  const comparison = {
    oracleFlags: MIMIR_ORACLE_FLAG_SINGLE_SOURCE_NATIVE_TWAP,
    registry,
    conversionMode: "Direct" as const,
    descriptor: {
      collateralMint: config.baseMint, quoteMint: config.quoteMint,
      collateralDecimals: config.baseDecimals, quoteDecimals: config.quoteDecimals,
      collateralPriceConfig: config.key, collateralPriceId: config.feedId,
      collateralPricePolicyHash: commitment, marketFeedConfig: config.key,
      marketFeedId: config.feedId, marketPolicyHash: commitment,
    },
    market: { priceExponent: config.priceExponent, policyHash: commitment },
    ordinary: {
      configRevision: config.revision, snapshotRevision: snapshot.revision,
      twapRevision: 1n, slot: snapshot.slot, validUntilSlot: snapshot.validUntilSlot,
      publishTime: snapshot.publishTime, pointPrice, robustCap: 1n,
      maxRecommendedNotional: snapshot.maxRecommendedNotional,
      manipulationCostFloor: snapshot.manipulationCostFloor,
      confidenceBps: snapshot.confidenceBps, dispersionBps: snapshot.dispersionBps,
      coverageRatioBps: snapshot.coverageRatioBps, sourceCount: snapshot.sourceCount,
      venueCount: snapshot.venueCount, correlationGroupCount: snapshot.correlationGroupCount,
      quoteStatus: snapshot.quoteStatus, riskTier: snapshot.riskTier,
    },
  };
  return { config, snapshot, comparison };
}

function viaResolverFact(uninitialized = false) {
  const ordinary = verifiedOrdinary(50, 51, 52);
  const input1 = verifiedOrdinary(53, 54, 55);
  const registry = key(25);
  const collateralMint = key(21);
  const quoteMint = key(22);
  const [outputConfigKey, outputConfigBump] = findMimirCollateralOutputConfigV1Pda(collateralMint, quoteMint);
  const outputConfig = verifyMimirCollateralOutputConfigV1({
    address: outputConfigKey, owner: MIMIR_COLLATERAL_PROGRAM_ID, executable: false,
    data: encodeMimirCollateralOutputConfigV1({ ...configArgs, bump: outputConfigBump, collateralMint, quoteMint, collateralSolConfig: ordinary.config.key, solQuoteConfig: input1.config.key, registry }),
  });
  const [outputSnapshotKey, outputSnapshotBump] = findMimirCollateralOutputSnapshotV1Pda(outputConfigKey);
  const validArgs = {
    ...snapshotArgs, bump: outputSnapshotBump, config: outputConfigKey,
    configHash: outputConfig.value.configHash,
    collateralSolConfig: ordinary.config.key, solQuoteConfig: input1.config.key,
    collateralSolConfigRevision: ordinary.config.revision,
    solQuoteConfigRevision: input1.config.revision,
    collateralSolSnapshotRevision: ordinary.snapshot.revision,
    solQuoteSnapshotRevision: input1.snapshot.revision,
    collateralSolObservationSlot: ordinary.snapshot.slot,
    solQuoteObservationSlot: input1.snapshot.slot,
  };
  const data = uninitialized ? encodeMimirCollateralOutputSnapshotV1({
    ...validArgs, status: MimirCollateralOutputSnapshotStatus.Uninitialized,
    revision: 0n, collateralSolConfigRevision: 0n, solQuoteConfigRevision: 0n,
    collateralSolSnapshotRevision: 0n, solQuoteSnapshotRevision: 0n,
    collateralSolObservationSlot: 0n, solQuoteObservationSlot: 0n,
    collateralSolValidUntilSlot: 0n, solQuoteValidUntilSlot: 0n, snapshotSlot: 0n,
    validUntilSlot: 0n, priceX64: 0n, priceLowerX64: 0n, priceUpperX64: 0n,
    maxRecommendedNotionalQuoteE6: 0n, manipulationCostFloorQuoteE6: 0n,
    econLossFloorQuoteE6: 0n, capitalRequiredFloorQuoteE6: 0n, confidenceBps: 0,
    dispersionBps: 0, coverageRatioBps: 0, sourceCount: 0, venueCount: 0,
    correlationGroupCount: 0, quoteStatus: QuoteStatus.Ok, riskTier: RiskTier.Unrated,
    orderedInputHash: hash(0),
  }) : encodeMimirCollateralOutputSnapshotV1(validArgs);
  const outputSnapshot = verifyMimirCollateralOutputSnapshotV1({ address: outputSnapshotKey, owner: MIMIR_COLLATERAL_PROGRAM_ID, executable: false, data }, outputConfig);
  const comparison = {
    ...directResolverFixture().comparison,
    oracleFlags: 0,
    registry,
    conversionMode: "Via" as const,
    descriptor: {
      ...directResolverFixture().comparison.descriptor,
      collateralMint, quoteMint, collateralDecimals: outputConfig.value.collateralDecimals,
      quoteDecimals: outputConfig.value.quoteDecimals, collateralPriceConfig: outputConfig.key,
      collateralPriceId: hash(60), collateralPricePolicyHash: outputConfig.value.orderedPolicyHash,
    },
    market: { priceExponent: outputConfig.value.priceExponent, policyHash: hash(61) },
  };
  const args = { mode: "Via" as const, comparison, ordinaryConfig: ordinary.config, ordinarySnapshot: ordinary.snapshot, outputConfig, outputSnapshot, collateralSolConfig: ordinary.config, collateralSolSnapshot: ordinary.snapshot, solQuoteConfig: input1.config, solQuoteSnapshot: input1.snapshot };
  return { args, resolve: () => resolveMimirCollateralV1(args) };
}

function compileTimeOpaqueFactContracts(): void {
  if (false) {
    // @ts-expect-error authenticated account facts carry a private nominal brand
    const forgedAccount: AuthenticatedMimirFeedConfigV1 = {};
    // @ts-expect-error resolver facts carry a distinct private nominal brand
    const forgedResolver: MimirCollateralResolverFactV1 = { kind: "Identity" };
    void forgedAccount;
    void forgedResolver;
  }
}
compileTimeOpaqueFactContracts();

test("fixture-frozen layout lengths and every field offset are exact", () => {
  assert.equal(MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_LEN, 320);
  assert.equal(MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_LEN, 448);
  assert.deepEqual(MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_OFFSETS, {
    magic: 0, version: 8, headerLen: 10, flags: 12, bump: 14, status: 15,
    collateralMint: 16, quoteMint: 48, collateralSolConfig: 80,
    solQuoteConfig: 112, registry: 144, registryEpoch: 176,
    collateralDecimals: 184, solDecimals: 185, quoteDecimals: 186,
    orientation: 187, priceExponent: 188, profile: 192,
    reservedProfile: 193, orderedPolicyHash: 200, cohortHash: 232,
    configHash: 264, reservedTail: 296,
  });
  assert.deepEqual(MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_OFFSETS, {
    magic: 0, version: 8, headerLen: 10, flags: 12, bump: 14, status: 15,
    config: 16, configHash: 48, collateralSolConfig: 80, solQuoteConfig: 112,
    revision: 144, collateralSolConfigRevision: 152,
    solQuoteConfigRevision: 160, collateralSolSnapshotRevision: 168,
    solQuoteSnapshotRevision: 176, collateralSolObservationSlot: 184,
    solQuoteObservationSlot: 192, collateralSolValidUntilSlot: 200,
    solQuoteValidUntilSlot: 208, snapshotSlot: 216, validUntilSlot: 224,
    priceX64: 232, priceLowerX64: 248, priceUpperX64: 264,
    maxRecommendedNotionalQuoteE6: 280, manipulationCostFloorQuoteE6: 296,
    econLossFloorQuoteE6: 312, capitalRequiredFloorQuoteE6: 328,
    confidenceBps: 344, dispersionBps: 346, coverageRatioBps: 348,
    sourceCount: 350, venueCount: 351, correlationGroupCount: 352,
    quoteStatus: 353, riskTier: 354, reservedQuality: 355,
    orderedInputHash: 360, snapshotHash: 392, reservedTail: 424,
  });
});

test("320-byte config golden round trip, offsets, and canonical hash", () => {
  const data = encodeMimirCollateralOutputConfigV1(configArgs);
  const offsets = MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_OFFSETS;
  assert.equal(data.length, 320);
  assert.deepEqual(data.subarray(0, 8), MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_MAGIC);
  assert.equal(data.readUInt16LE(offsets.version), 1);
  assert.equal(data.readUInt16LE(offsets.headerLen), 320);
  assert.equal(data.readUInt16LE(offsets.flags), 0);
  assert.equal(data[offsets.bump], 253);
  assert.equal(data.readBigUInt64LE(offsets.registryEpoch), configArgs.registryEpoch);
  assert.equal(data.readInt32LE(offsets.priceExponent), -8);
  assert.deepEqual(
    data.subarray(offsets.configHash, offsets.reservedTail),
    canonicalHash(MIMIR_COLLATERAL_OUTPUT_CONFIG_V1_HASH_DOMAIN, data.subarray(0, offsets.configHash)),
  );
  assert.equal(data.subarray(offsets.configHash, offsets.reservedTail).toString("hex"), "b92df9dfb82247fdf2141dc196418b0cc14027dd60bf43d6a1340d80cce9b97b");
  assert.equal(
    createHash("sha256").update(data).digest("hex"),
    "8f69a297525f3aff617c3860e556b0215ad148d7ce545d2ad756bee0cf0333c0",
  );
  const decoded = decodeMimirCollateralOutputConfigV1(data);
  assert.equal(decoded.collateralMint.toBase58(), configArgs.collateralMint.toBase58());
  assert.equal(decoded.registryEpoch, configArgs.registryEpoch);
  assert.deepEqual(encodeMimirCollateralOutputConfigV1(decoded), data);
  assert.equal(decoded.cohortHash.toString("hex"), MIMIR_COLLATERAL_OUTPUT_COHORT_V1);
});

test("448-byte snapshot golden round trip, offsets, and canonical hash", () => {
  const data = encodeMimirCollateralOutputSnapshotV1(snapshotArgs);
  const offsets = MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_OFFSETS;
  assert.equal(data.length, 448);
  assert.deepEqual(data.subarray(0, 8), MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_MAGIC);
  assert.equal(data.readUInt16LE(offsets.version), 1);
  assert.equal(data.readUInt16LE(offsets.headerLen), 448);
  assert.equal(data.readBigUInt64LE(offsets.revision), 12n);
  assert.equal(data.readBigUInt64LE(offsets.priceX64), snapshotArgs.priceX64 & U64_MAX);
  assert.equal(data.readBigUInt64LE(offsets.priceX64 + 8), snapshotArgs.priceX64 >> 64n);
  assert.deepEqual(
    data.subarray(offsets.snapshotHash, offsets.reservedTail),
    canonicalHash(MIMIR_COLLATERAL_OUTPUT_SNAPSHOT_V1_HASH_DOMAIN, data.subarray(0, offsets.snapshotHash)),
  );
  assert.equal(
    createHash("sha256").update(data).digest("hex"),
    "e2f3d13480b9c3781f40095fa4737b43a3f2eb2c33dbea2c5d9d67771bdfd4d3",
  );
  const decoded = decodeMimirCollateralOutputSnapshotV1(data);
  assert.equal(decoded.priceX64, snapshotArgs.priceX64);
  assert.equal(decoded.validUntilSlot, snapshotArgs.validUntilSlot);
  assert.deepEqual(encodeMimirCollateralOutputSnapshotV1(decoded), data);
});

test("config decoder rejects every header, flags, reserved, closed-domain, range, and hash class", () => {
  const original = encodeMimirCollateralOutputConfigV1(configArgs);
  assert.throws(() => decodeMimirCollateralOutputConfigV1(original.subarray(0, 319)));
  const cases: Array<[string, (data: Buffer) => void, boolean]> = [
    ["magic", (data) => { data[0] ^= 1; }, false],
    ["version", (data) => data.writeUInt16LE(2, 8), false],
    ["header", (data) => data.writeUInt16LE(319, 10), false],
    ["flags", (data) => data.writeUInt16LE(1, 12), false],
    ["reserved profile", (data) => { data[193] = 1; }, false],
    ["reserved tail", (data) => { data[424 - 128] = 1; }, false],
    ["status", (data) => { data[15] = 2; }, true],
    ["orientation", (data) => { data[187] = 0; }, true],
    ["profile", (data) => { data[192] = 0; }, true],
    ["collateral decimals", (data) => { data[184] = 5; }, true],
    ["sol decimals", (data) => { data[185] = 8; }, true],
    ["quote decimals", (data) => { data[186] = 9; }, true],
    ["hash", (data) => { data[264] ^= 1; }, false],
  ];
  for (const [name, mutate, rehash] of cases) {
    const invalid = Buffer.from(original);
    mutate(invalid);
    if (rehash) rehashConfig(invalid);
    assert.throws(() => decodeMimirCollateralOutputConfigV1(invalid), name);
  }
});

test("snapshot verifier rejects every header, flags, reserved, closed-domain, range, and hash class", () => {
  const original = encodeMimirCollateralOutputSnapshotV1(snapshotArgs);
  const mutate = (change: (data: Buffer) => void, shouldRehash = false) => {
    const invalid = Buffer.from(original);
    change(invalid);
    if (shouldRehash) rehashSnapshot(invalid);
    assert.throws(() => decodeMimirCollateralOutputSnapshotV1(invalid));
  };
  assert.throws(() => decodeMimirCollateralOutputSnapshotV1(original.subarray(0, 447)));
  mutate((data) => { data[0] ^= 1; });
  mutate((data) => data.writeUInt16LE(2, 8));
  mutate((data) => data.writeUInt16LE(447, 10));
  mutate((data) => data.writeUInt16LE(1, 12));
  mutate((data) => { data[355] = 1; });
  mutate((data) => { data[424] = 1; });
  mutate((data) => { data[15] = 2; }, true);
  mutate((data) => data.writeUInt16LE(10_001, 344), true);
  mutate((data) => data.writeUInt16LE(10_001, 346), true);
  mutate((data) => data.writeUInt16LE(10_001, 348), true);
  mutate((data) => { data[353] = QuoteStatus.Unknown + 1; }, true);
  mutate((data) => { data[354] = RiskTier.TierA + 1; }, true);
  mutate((data) => { data.fill(0, 280, 296); }, true);
  mutate((data) => { data.fill(0, 296, 312); }, true);
  mutate((data) => { data.fill(0, 312, 328); }, true);
  mutate((data) => { data.fill(0, 328, 344); }, true);
  mutate((data) => { data[353] = QuoteStatus.Unknown; }, true);
  mutate((data) => { data[353] = QuoteStatus.Depeg; }, true);
  mutate((data) => { data[354] = RiskTier.Unrated; }, true);
  mutate((data) => { data[350] = 0; }, true);
  mutate((data) => data.writeBigUInt64LE(0n, 144), true);
  mutate((data) => data.writeBigUInt64LE(103n, 192), true);
  mutate((data) => {
    data.writeBigUInt64LE(0n, 248);
    data.writeBigUInt64LE(0n, 256);
  }, true);
  mutate((data) => data.writeBigUInt64LE(200n, 216), true);
  mutate((data) => data.writeBigUInt64LE(151n, 224), true);
  mutate((data) => { data.fill(0, 360, 392); }, true);
  mutate((data) => { data[392] ^= 1; });
  for (const riskTier of [RiskTier.TierC, RiskTier.TierB, RiskTier.TierA]) {
    const accepted = encodeMimirCollateralOutputSnapshotV1({ ...snapshotArgs, riskTier });
    assert.equal(decodeMimirCollateralOutputSnapshotV1(accepted).riskTier, riskTier);
  }
});

test("uninitialized snapshot is closed and requires exact zero oracle state", () => {
  const zero = encodeMimirCollateralOutputSnapshotV1({
    ...snapshotArgs,
    status: MimirCollateralOutputSnapshotStatus.Uninitialized,
    revision: 0n,
    collateralSolConfigRevision: 0n,
    solQuoteConfigRevision: 0n,
    collateralSolSnapshotRevision: 0n,
    solQuoteSnapshotRevision: 0n,
    collateralSolObservationSlot: 0n,
    solQuoteObservationSlot: 0n,
    collateralSolValidUntilSlot: 0n,
    solQuoteValidUntilSlot: 0n,
    snapshotSlot: 0n,
    validUntilSlot: 0n,
    priceX64: 0n,
    priceLowerX64: 0n,
    priceUpperX64: 0n,
    maxRecommendedNotionalQuoteE6: 0n,
    manipulationCostFloorQuoteE6: 0n,
    econLossFloorQuoteE6: 0n,
    capitalRequiredFloorQuoteE6: 0n,
    confidenceBps: 0,
    dispersionBps: 0,
    coverageRatioBps: 0,
    sourceCount: 0,
    venueCount: 0,
    correlationGroupCount: 0,
    quoteStatus: QuoteStatus.Ok,
    riskTier: RiskTier.Unrated,
    orderedInputHash: Buffer.alloc(32),
  });
  assert.equal(decodeMimirCollateralOutputSnapshotV1(zero).status, 0);
  assert.throws(() => encodeMimirCollateralOutputSnapshotV1({
    ...snapshotArgs,
    status: MimirCollateralOutputSnapshotStatus.Uninitialized,
  }));
});

test("u64 and u128 exact boundaries pass; negative and overflow values reject", () => {
  const boundaryConfig = encodeMimirCollateralOutputConfigV1({
    ...configArgs,
    registryEpoch: U64_MAX,
  });
  assert.equal(decodeMimirCollateralOutputConfigV1(boundaryConfig).registryEpoch, U64_MAX);
  assert.throws(() => encodeMimirCollateralOutputConfigV1({ ...configArgs, registryEpoch: -1n }));
  assert.throws(() => encodeMimirCollateralOutputConfigV1({ ...configArgs, registryEpoch: U64_MAX + 1n }));

  const boundarySnapshot = encodeMimirCollateralOutputSnapshotV1({
    ...snapshotArgs,
    revision: U64_MAX,
    priceX64: U128_MAX,
    priceUpperX64: U128_MAX,
    maxRecommendedNotionalQuoteE6: U128_MAX,
    manipulationCostFloorQuoteE6: U128_MAX,
    econLossFloorQuoteE6: U128_MAX,
    capitalRequiredFloorQuoteE6: U128_MAX,
  });
  const decoded = decodeMimirCollateralOutputSnapshotV1(boundarySnapshot);
  assert.equal(decoded.revision, U64_MAX);
  assert.equal(decoded.priceX64, U128_MAX);
  assert.equal(decoded.capitalRequiredFloorQuoteE6, U128_MAX);
  for (const invalid of [-1n, U128_MAX + 1n]) {
    assert.throws(() => encodeMimirCollateralOutputSnapshotV1({
      ...snapshotArgs,
      priceUpperX64: invalid,
    }));
  }
  for (const invalid of [-1n, U64_MAX + 1n]) {
    assert.throws(() => encodeMimirCollateralOutputSnapshotV1({
      ...snapshotArgs,
      revision: invalid,
    }));
  }
});

test("PDA helpers use the exact frozen seeds and return exact bumps", () => {
  const collateral = key(21);
  const quote = key(22);
  const actualConfig = findMimirCollateralOutputConfigV1Pda(collateral, quote);
  assert.equal(actualConfig[0].toBase58(), "6pvx84cXAS4YTmVYVtWWezeoaqDuPbFdXELeFCeUXL7D");
  assert.equal(actualConfig[1], 255);
  const actualSnapshot = findMimirCollateralOutputSnapshotV1Pda(actualConfig[0]);
  assert.equal(actualSnapshot[0].toBase58(), "GV5J5CRfAdszBhtXeaGh5GVuVugfdYW2Y11wvo85tjVA");
  assert.equal(actualSnapshot[1], 254);
  assert.equal(MIMIR_COLLATERAL_PROGRAM_ID.toBase58(), "TYo5SEVfHyFzpjsbFVzNFKTnmLdBvdYjLxmnv32iQ9r");
  assert.equal(MIMIR_COLLATERAL_OUTPUT_COHORT_V1, "7d92eb4f7417abb77ddab3fca5ac8e4290d364fe4e709c0e368541a2aaedd6ab");
  const legacyConfig = PublicKey.findProgramAddressSync([Buffer.from("collateral_output_v1"), Buffer.from("config"), collateral.toBuffer(), quote.toBuffer()], LEGACY_COLLATERAL_PROGRAM);
  assert.equal(legacyConfig[0].toBase58(), "HhBUf1dvwVTz7kSj6PQG98ENYWQXQVxZTkSAa4PKSktB");
  assert.equal(legacyConfig[1], 254);
  const legacySnapshot = PublicKey.findProgramAddressSync([Buffer.from("collateral_output_v1"), Buffer.from("snapshot"), legacyConfig[0].toBuffer()], LEGACY_COLLATERAL_PROGRAM);
  assert.equal(legacySnapshot[0].toBase58(), "HkP8yqatMkHgPKTcGh5wpdpjEtM9kayKtGdgUxCNoAjL");
  assert.equal(legacySnapshot[1], 255);
  assert.notEqual(actualConfig[0].toBase58(), legacyConfig[0].toBase58());
  assert.notEqual(actualSnapshot[0].toBase58(), legacySnapshot[0].toBase58());
  const mutableCopy = getMimirCollateralOutputCohortV1Bytes();
  mutableCopy.fill(0);
  assert.equal(getMimirCollateralOutputCohortV1Bytes().toString("hex"), MIMIR_COLLATERAL_OUTPUT_COHORT_V1);
  const afterMutation = encodeMimirCollateralOutputConfigV1(configArgs);
  assert.deepEqual(afterMutation.subarray(232, 264), Buffer.from(MIMIR_COLLATERAL_OUTPUT_COHORT_V1, "hex"));
  assert.equal(decodeMimirCollateralOutputConfigV1(afterMutation).cohortHash.toString("hex"), MIMIR_COLLATERAL_OUTPUT_COHORT_V1);
});

test("closed ordinary and output account shells authenticate owner, length, PDA, bump and bindings", () => {
  const owner = MIMIR_COLLATERAL_PROGRAM_ID;
  const ordinaryPdas = deriveOrdinaryPdas(TEST_FEED_ID);
  const [ordinaryConfigKey] = ordinaryPdas.config;
  const [ordinarySnapshotKey] = ordinaryPdas.snapshot;
  assert.equal(ordinaryConfigKey.toBase58(), "BRi4TcNSwrv3ZzmBCPvuiPYmJQmRredhYELygrwZaA5x");
  assert.equal(ordinaryPdas.config[1], 255);
  assert.equal(ordinarySnapshotKey.toBase58(), "GL1V94YDZc7YhccP5Rjfn4WvJqDo4wiWuow6xNZMe5DH");
  assert.equal(ordinaryPdas.snapshot[1], 255);
  const legacyOrdinaryPdas = deriveOrdinaryPdas(TEST_FEED_ID, LEGACY_COLLATERAL_PROGRAM);
  assert.equal(legacyOrdinaryPdas.config[0].toBase58(), "JCaPg9bSqrAATJkBYJoxDRdfbX4DW1iUL4gPSn5tiZaN");
  assert.equal(legacyOrdinaryPdas.config[1], 255);
  assert.equal(legacyOrdinaryPdas.snapshot[0].toBase58(), "DPWGX5rCkAJh7LSJ4bm8iJPUNbzgoAobaCb5zGMdduj7");
  assert.equal(legacyOrdinaryPdas.snapshot[1], 255);
  const configData = buildTestFeedConfigHeader();
  const snapshotData = buildTestSnapshotHeader((data) => {
    ordinaryConfigKey.toBuffer().copy(data, OFFSETS.feedConfig);
  });
  const ordinaryConfig = verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: configData });
  const ordinarySnapshot = verifyMimirFeedSnapshotV1({ address: ordinarySnapshotKey, owner, executable: false, data: snapshotData }, ordinaryConfig);
  assert.equal(ordinarySnapshot.configKey.toBase58(), ordinaryConfigKey.toBase58());
  assert.equal(ordinaryConfig.orientation, SourceDirection.QuotePerBase);
  const policyCommitment = computeMimirFeedPolicyCommitmentV1(key(25), ordinaryConfig).toString("hex");
  assert.equal(policyCommitment, "a19f418f63de37c5ab5bb90071826f7b348464f06dc38bacd7a89a5932773d6d");
  assert.notEqual(policyCommitment, "1cd0b13643518a315a9bc4a2e790a081d4068f8431e12a968e7e7b7e361696c6");

  const configDataV1 = Buffer.concat([configData, hash(90)]);
  configDataV1.writeUInt16LE(1, CONFIG_OFFSETS.version);
  configDataV1.writeUInt16LE(FEED_CONFIG_V1_HEADER_LEN, CONFIG_OFFSETS.headerLen);
  configDataV1.writeUInt32LE(1, CONFIG_OFFSETS.flags);
  Buffer.from([3, 65, 66, 67, 0, 0, 0]).copy(configDataV1, 313);
  const ordinaryConfigV1 = verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: configDataV1 });
  assert.equal(ordinaryConfigV1.data.length, FEED_CONFIG_V1_HEADER_LEN);
  const registry = key(25);
  const policyCommitmentV1 = computeMimirFeedPolicyCommitmentV1(registry, ordinaryConfigV1);
  const nativeCommitmentV1 = createHash("sha256")
    .update("MIMIR_FEED_POLICY_COMMITMENT_V1", "ascii")
    .update(Buffer.from([0]))
    .update(owner.toBuffer())
    .update(registry.toBuffer())
    .update(ordinaryConfigKey.toBuffer())
    .update(configDataV1)
    .digest();
  assert.deepEqual(policyCommitmentV1, nativeCommitmentV1);

  const changedIdentityData = Buffer.from(configDataV1);
  changedIdentityData[320] ^= 1;
  assert.deepEqual(changedIdentityData.subarray(0, 320), configDataV1.subarray(0, 320));
  assert.notDeepEqual(changedIdentityData.subarray(320), configDataV1.subarray(320));
  const changedIdentity = verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: changedIdentityData });
  assert.notDeepEqual(computeMimirFeedPolicyCommitmentV1(registry, changedIdentity), policyCommitmentV1);

  const noTickerV1 = Buffer.from(configDataV1);
  noTickerV1.writeUInt32LE(0, CONFIG_OFFSETS.flags);
  noTickerV1.fill(0, 313, 320);
  assert.equal(verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: noTickerV1 }).data.length, FEED_CONFIG_V1_HEADER_LEN);
  const badNoTicker = Buffer.from(noTickerV1); badNoTicker[313] = 1;
  assert.throws(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: badNoTicker }));
  const sevenByteTicker = Buffer.from(configDataV1); Buffer.from("ABC1234").copy(sevenByteTicker, 313);
  assert.doesNotThrow(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: sevenByteTicker }));

  assert.throws(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: configDataV1.subarray(0, 351) }));
  assert.throws(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: Buffer.concat([configDataV1, Buffer.from([0])]) }));
  const zeroIdentity = Buffer.from(configDataV1); zeroIdentity.fill(0, 320, FEED_CONFIG_V1_HEADER_LEN);
  assert.throws(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: zeroIdentity }));
  const badV1Flags = Buffer.from(configDataV1); badV1Flags.writeUInt32LE(2, CONFIG_OFFSETS.flags);
  assert.throws(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: badV1Flags }));
  const badTickerPadding = Buffer.from(configDataV1); badTickerPadding[319] = 1;
  assert.throws(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: badTickerPadding }));
  const badV1Reserved = Buffer.from(configDataV1); badV1Reserved[123] = 1;
  assert.throws(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: badV1Reserved }));
  assert.throws(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner: LEGACY_COLLATERAL_PROGRAM, executable: false, data: configDataV1 }));
  assert.throws(() => verifyMimirFeedConfigV1({ address: key(29), owner, executable: false, data: configDataV1 }));
  const badV1Bump = Buffer.from(configDataV1); badV1Bump[CONFIG_OFFSETS.bump] ^= 1;
  assert.throws(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: badV1Bump }));

  assert.throws(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner: LEGACY_COLLATERAL_PROGRAM, executable: false, data: configData }));
  assert.throws(() => verifyMimirFeedConfigV1({ address: legacyOrdinaryPdas.config[0], owner, executable: false, data: configData }));
  assert.throws(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner: key(30), executable: false, data: configData }));
  assert.throws(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: true, data: configData }));
  assert.throws(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: configData.subarray(0, 319) }));
  assert.throws(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: Buffer.concat([configData, Buffer.from([0])]) }));
  assert.throws(() => verifyMimirFeedConfigV1({ address: key(29), owner, executable: false, data: configData }));
  const badOrdinaryBump = Buffer.from(configData); badOrdinaryBump[CONFIG_OFFSETS.bump] ^= 1;
  assert.throws(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: badOrdinaryBump }));
  const badOrdinaryEnum = Buffer.from(configData); badOrdinaryEnum[CONFIG_OFFSETS.lifecycleState] = 0xff;
  assert.throws(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: badOrdinaryEnum }));
  const badReserved = Buffer.from(configData); badReserved[313] = 1;
  assert.throws(() => verifyMimirFeedConfigV1({ address: ordinaryConfigKey, owner, executable: false, data: badReserved }));
  assert.throws(() => verifyMimirFeedSnapshotV1({ address: key(28), owner, executable: false, data: snapshotData }, ordinaryConfig));
  const badSnapshotConfig = Buffer.from(snapshotData); key(27).toBuffer().copy(badSnapshotConfig, OFFSETS.feedConfig);
  assert.throws(() => verifyMimirFeedSnapshotV1({ address: ordinarySnapshotKey, owner, executable: false, data: badSnapshotConfig }, ordinaryConfig));
  const badSnapshotEnum = Buffer.from(snapshotData); badSnapshotEnum[OFFSETS.status] = 0xff;
  assert.throws(() => verifyMimirFeedSnapshotV1({ address: ordinarySnapshotKey, owner, executable: false, data: badSnapshotEnum }, ordinaryConfig));

  const [outputConfigKey, outputConfigBump] = findMimirCollateralOutputConfigV1Pda(configArgs.collateralMint, configArgs.quoteMint);
  const outputConfigData = encodeMimirCollateralOutputConfigV1({ ...configArgs, bump: outputConfigBump });
  const outputConfig = verifyMimirCollateralOutputConfigV1({ address: outputConfigKey, owner, executable: false, data: outputConfigData });
  const [outputSnapshotKey, outputSnapshotBump] = findMimirCollateralOutputSnapshotV1Pda(outputConfigKey);
  const outputSnapshotData = encodeMimirCollateralOutputSnapshotV1({
    ...snapshotArgs,
    bump: outputSnapshotBump,
    config: outputConfigKey,
    configHash: outputConfig.value.configHash,
    collateralSolConfig: outputConfig.value.collateralSolConfig,
    solQuoteConfig: outputConfig.value.solQuoteConfig,
  });
  assert.equal(verifyMimirCollateralOutputSnapshotV1({ address: outputSnapshotKey, owner, executable: false, data: outputSnapshotData }, outputConfig).configKey.toBase58(), outputConfigKey.toBase58());
  const wrongCohort = Buffer.from(outputConfigData); wrongCohort[232] ^= 1; rehashConfig(wrongCohort);
  assert.throws(() => decodeMimirCollateralOutputConfigV1(wrongCohort));
  const legacyCohort = Buffer.from(outputConfigData);
  Buffer.from("d6f21a616c672a5cb0231c74c54fefc2b67fc25766d788bf3d7f9542439e183a", "hex").copy(legacyCohort, 232);
  rehashConfig(legacyCohort);
  assert.throws(() => decodeMimirCollateralOutputConfigV1(legacyCohort));
  assert.throws(() => verifyMimirCollateralOutputConfigV1({ address: outputConfigKey, owner: LEGACY_COLLATERAL_PROGRAM, executable: false, data: outputConfigData }));
  assert.throws(() => verifyMimirCollateralOutputConfigV1({ address: key(29), owner, executable: false, data: outputConfigData }));
  const badOutputBump = Buffer.from(outputConfigData); badOutputBump[14] ^= 1; rehashConfig(badOutputBump);
  assert.throws(() => verifyMimirCollateralOutputConfigV1({ address: outputConfigKey, owner, executable: false, data: badOutputBump }));
  const badOutputSnapshotBump = Buffer.from(outputSnapshotData); badOutputSnapshotBump[14] ^= 1; rehashSnapshot(badOutputSnapshotBump);
  assert.throws(() => verifyMimirCollateralOutputSnapshotV1({ address: outputSnapshotKey, owner, executable: false, data: badOutputSnapshotBump }, outputConfig));
  assert.throws(() => verifyMimirCollateralOutputSnapshotV1({ address: key(28), owner, executable: false, data: outputSnapshotData }, outputConfig));
  const badOutputSnapshotConfig = Buffer.from(outputSnapshotData); key(26).toBuffer().copy(badOutputSnapshotConfig, 16); rehashSnapshot(badOutputSnapshotConfig);
  assert.throws(() => verifyMimirCollateralOutputSnapshotV1({ address: outputSnapshotKey, owner, executable: false, data: badOutputSnapshotConfig }, outputConfig));
  const badOutputSnapshotHash = Buffer.from(outputSnapshotData); badOutputSnapshotHash[48] ^= 1; rehashSnapshot(badOutputSnapshotHash);
  assert.throws(() => verifyMimirCollateralOutputSnapshotV1({ address: outputSnapshotKey, owner, executable: false, data: badOutputSnapshotHash }, outputConfig));
});

test("public shell capture rejects the R93 three-yield address forge and all shell accessors", () => {
  const feedId = hash(90);
  const [address, bump] = deriveOrdinaryPdas(feedId).config;
  const data = buildTestFeedConfigHeader((bytes) => {
    feedId.copy(bytes, CONFIG_OFFSETS.feedId);
    bytes[CONFIG_OFFSETS.bump] = bump;
  });
  const shell = { address, owner: MIMIR_COLLATERAL_PROGRAM_ID, executable: false, data };
  let reads = 0;
  let fact: unknown;
  const forged = withOwnGetter(shell, "address", () => {
    reads += 1;
    return reads < 3 ? address : key(31);
  });
  assert.throws(() => { fact = verifyMimirFeedConfigV1(forged); }, /MalformedMimirFeedConfigV1Shell/);
  assert.equal(reads, 0);
  assert.equal(fact, undefined);

  for (const field of ["owner", "data"] as const) {
    let fieldReads = 0;
    const accessor = withOwnGetter(shell, field, () => {
      fieldReads += 1;
      return shell[field];
    });
    assert.throws(() => verifyMimirFeedConfigV1(accessor), /MalformedMimirFeedConfigV1Shell/, field);
    assert.equal(fieldReads, 0, field);
  }
  for (const [name, malformed] of [
    ["non-record", []],
    ["missing", { address, owner: MIMIR_COLLATERAL_PROGRAM_ID, executable: false }],
    ["surplus", { ...shell, surplus: true }],
    ["symbol", { ...shell, [Symbol("surplus")]: true }],
  ] as const) {
    assert.throws(() => verifyMimirFeedConfigV1(malformed as never), /MalformedMimirFeedConfigV1Shell/, name);
  }
});

test("ordinary PDA helpers and shell verifiers ignore poisoned returned cache objects", () => {
  const canonicalProgram = new PublicKey(Buffer.from([
    6, 205, 13, 21, 27, 147, 82, 224,
    245, 28, 254, 89, 245, 127, 212, 8,
    244, 94, 136, 62, 6, 107, 178, 215,
    5, 174, 203, 214, 37, 29, 138, 181,
  ]));
  const [cachedConfig] = findFeedConfigPda(TEST_FEED_ID);
  const [cachedSnapshot] = findFeedSnapshotPda(TEST_FEED_ID);
  const [canonicalConfig, canonicalBump] = PublicKey.findProgramAddressSync(
    [Buffer.from("feed_config"), Buffer.from(TEST_FEED_ID)],
    canonicalProgram,
  );
  const [canonicalSnapshot] = PublicKey.findProgramAddressSync(
    [Buffer.from("feed_snapshot"), Buffer.from(TEST_FEED_ID)],
    canonicalProgram,
  );
  const mutableConfig = cachedConfig as PublicKey & { _bn: unknown };
  const mutableSnapshot = cachedSnapshot as PublicKey & { _bn: unknown };
  const attackerConfig = key(30) as PublicKey & { _bn: unknown };
  const attackerSnapshot = key(31) as PublicKey & { _bn: unknown };
  const savedConfigBn = mutableConfig._bn;
  const savedSnapshotBn = mutableSnapshot._bn;

  try {
    mutableConfig._bn = attackerConfig._bn;
    mutableSnapshot._bn = attackerSnapshot._bn;
    assert.equal(findFeedConfigPda(TEST_FEED_ID)[0].toBase58(), canonicalConfig.toBase58());
    assert.equal(findFeedSnapshotPda(TEST_FEED_ID)[0].toBase58(), canonicalSnapshot.toBase58());

    const configData = buildTestFeedConfigHeader((data) => {
      data[CONFIG_OFFSETS.bump] = canonicalBump;
    });
    const config = verifyMimirFeedConfigV1({
      address: canonicalConfig,
      owner: canonicalProgram,
      executable: false,
      data: configData,
    });
    const snapshotData = buildTestSnapshotHeader((data) => {
      canonicalConfig.toBuffer().copy(data, OFFSETS.feedConfig);
    });
    verifyMimirFeedSnapshotV1({
      address: canonicalSnapshot,
      owner: canonicalProgram,
      executable: false,
      data: snapshotData,
    }, config);

    assert.throws(() => verifyMimirFeedConfigV1({
      address: attackerConfig,
      owner: canonicalProgram,
      executable: false,
      data: configData,
    }));
    assert.throws(() => verifyMimirFeedSnapshotV1({
      address: attackerSnapshot,
      owner: canonicalProgram,
      executable: false,
      data: snapshotData,
    }, config));
  } finally {
    mutableConfig._bn = savedConfigBn;
    mutableSnapshot._bn = savedSnapshotBn;
  }
});

test("resolver derives native topology and exact reuse, with normative mismatches falling back", () => {
  const owner = MIMIR_COLLATERAL_PROGRAM_ID;
  const registry = key(25);
  const ordinaryPdas = deriveOrdinaryPdas(TEST_FEED_ID);
  const [configKey] = ordinaryPdas.config;
  const [snapshotKey] = ordinaryPdas.snapshot;
  const config = verifyMimirFeedConfigV1({
    address: configKey,
    owner,
    executable: false,
    data: buildTestFeedConfigHeader((data) => {
      data[117] = 3;
      data.writeInt32LE(-9, CONFIG_OFFSETS.priceExponent);
      data.writeBigUInt64LE(7n, CONFIG_OFFSETS.feedConfigRevision);
      data.writeBigUInt64LE(11n, CONFIG_OFFSETS.registryEpoch);
    }),
  });
  const snapshot = verifyMimirFeedSnapshotV1({
    address: snapshotKey,
    owner,
    executable: false,
    data: buildTestSnapshotHeader((data) => {
      configKey.toBuffer().copy(data, OFFSETS.feedConfig);
      data.writeInt32LE(-9, OFFSETS.priceExponent);
      data.writeBigUInt64LE(7n, OFFSETS.feedConfigRevision);
      data.writeBigUInt64LE(11n, OFFSETS.registryEpoch);
    }),
  }, config);
  assert.notEqual(config.revision, config.registryEpoch);
  const commitment = computeMimirFeedPolicyCommitmentV1(registry, config);
  const pointPrice = normalizeMimirCollateralPriceX64(
    snapshot.priceX64,
    snapshot.priceExponent,
  );
  const comparison = {
    oracleFlags: MIMIR_ORACLE_FLAG_SINGLE_SOURCE_NATIVE_TWAP,
    registry,
    conversionMode: "Direct" as const,
    descriptor: {
      collateralMint: config.baseMint,
      quoteMint: config.quoteMint,
      collateralDecimals: config.baseDecimals,
      quoteDecimals: config.quoteDecimals,
      collateralPriceConfig: config.key,
      collateralPriceId: config.feedId,
      collateralPricePolicyHash: commitment,
      marketFeedConfig: config.key,
      marketFeedId: config.feedId,
      marketPolicyHash: commitment,
    },
    market: { priceExponent: config.priceExponent, policyHash: commitment },
    ordinary: {
      configRevision: config.revision,
      snapshotRevision: snapshot.revision,
      twapRevision: 1n,
      slot: snapshot.slot,
      validUntilSlot: snapshot.validUntilSlot,
      publishTime: snapshot.publishTime,
      pointPrice,
      robustCap: 1n,
      maxRecommendedNotional: snapshot.maxRecommendedNotional,
      manipulationCostFloor: snapshot.manipulationCostFloor,
      confidenceBps: snapshot.confidenceBps,
      dispersionBps: snapshot.dispersionBps,
      coverageRatioBps: snapshot.coverageRatioBps,
      sourceCount: snapshot.sourceCount,
      venueCount: snapshot.venueCount,
      correlationGroupCount: snapshot.correlationGroupCount,
      quoteStatus: snapshot.quoteStatus,
      riskTier: snapshot.riskTier,
    },
  };
  const exact = resolveMimirCollateralV1({ mode: "Direct", comparison, ordinaryConfig: config, ordinarySnapshot: snapshot, config, snapshot });
  assert.equal(exact.kind, "DirectExactReuse");
  assert.equal(exact.native, true);
  assert.equal(comparison.ordinary.configRevision, 7n);
  assert.equal(config.registryEpoch, 11n);
  const captureA = captureAuthenticatedMimirCollateralResolverFactV1(exact);
  assert.equal(captureA.ordinaryConfigRevision, 7n);
  assert.equal(captureA.validator, null);
  assert.deepEqual(
    captureA.tail.map((account) => account.toBase58()),
    [config.key.toBase58(), snapshot.key.toBase58()],
  );
  assert.equal(createValidateCollateralPriceV1Instruction(exact), null);
  (captureA.tail[0] as PublicKey & { _bn: unknown })._bn =
    (key(30) as PublicKey & { _bn: unknown })._bn;
  const captureB = captureAuthenticatedMimirCollateralResolverFactV1(exact);
  assert.equal(captureB.ordinaryConfigRevision, 7n);
  assert.equal(captureB.tail[0]!.toBase58(), config.key.toBase58());

  for (const [name, ordinary] of [
    ["config revision", { ...comparison.ordinary, configRevision: comparison.ordinary.configRevision + 1n }],
    ["snapshot revision", { ...comparison.ordinary, snapshotRevision: comparison.ordinary.snapshotRevision + 1n }],
    ["observation slot", { ...comparison.ordinary, slot: comparison.ordinary.slot + 1n }],
    ["validity", { ...comparison.ordinary, validUntilSlot: comparison.ordinary.validUntilSlot + 1n }],
    ["publish", { ...comparison.ordinary, publishTime: comparison.ordinary.publishTime + 1n }],
    ["normalized point", { ...comparison.ordinary, pointPrice: comparison.ordinary.pointPrice + 1n }],
    ["cap", { ...comparison.ordinary, maxRecommendedNotional: comparison.ordinary.maxRecommendedNotional + 1n }],
    ["quality", { ...comparison.ordinary, confidenceBps: comparison.ordinary.confidenceBps + 1 }],
    ["twap", { ...comparison.ordinary, twapRevision: 0n }],
    ["robust cap", { ...comparison.ordinary, robustCap: 0n }],
  ] as const) {
    const fallback = resolveMimirCollateralV1({ mode: "Direct", comparison: { ...comparison, ordinary }, ordinaryConfig: config, ordinarySnapshot: snapshot, config, snapshot });
    assert.equal(fallback.kind, "DirectGeneric", name);
  }
  for (const [name, descriptor] of [
    ["descriptor config alias", { ...comparison.descriptor, marketFeedConfig: key(29) }],
    ["descriptor feed identity", { ...comparison.descriptor, marketFeedId: hash(29) }],
    ["descriptor/market policy", { ...comparison.descriptor, marketPolicyHash: hash(29) }],
  ] as const) {
    const fallback = resolveMimirCollateralV1({ mode: "Direct", comparison: { ...comparison, descriptor }, ordinaryConfig: config, ordinarySnapshot: snapshot, config, snapshot });
    assert.equal(fallback.kind, "DirectGeneric", name);
  }
  const otherOrdinary = verifiedOrdinary(70, 71, 72);
  assert.equal(resolveMimirCollateralV1({ mode: "Direct", comparison, ordinaryConfig: otherOrdinary.config, ordinarySnapshot: otherOrdinary.snapshot, config, snapshot }).kind, "DirectGeneric", "key aliases");
  const epochMutatedConfig = verifyMimirFeedConfigV1({
    address: configKey,
    owner,
    executable: false,
    data: buildTestFeedConfigHeader((data) => {
      data[117] = 3;
      data.writeInt32LE(-9, CONFIG_OFFSETS.priceExponent);
      data.writeBigUInt64LE(7n, CONFIG_OFFSETS.feedConfigRevision);
      data.writeBigUInt64LE(12n, CONFIG_OFFSETS.registryEpoch);
    }),
  });
  const epochMutatedSnapshot = verifyMimirFeedSnapshotV1({
    address: snapshotKey,
    owner,
    executable: false,
    data: buildTestSnapshotHeader((data) => {
      configKey.toBuffer().copy(data, OFFSETS.feedConfig);
      data.writeInt32LE(-9, OFFSETS.priceExponent);
      data.writeBigUInt64LE(7n, OFFSETS.feedConfigRevision);
      data.writeBigUInt64LE(12n, OFFSETS.registryEpoch);
    }),
  }, epochMutatedConfig);
  assert.throws(
    () => resolveMimirCollateralV1({
      mode: "Direct",
      comparison,
      ordinaryConfig: config,
      ordinarySnapshot: snapshot,
      config: epochMutatedConfig,
      snapshot: epochMutatedSnapshot,
    }),
    /InvalidDirectMimirCollateralV1/,
  );
  const nonNative = resolveMimirCollateralV1({ mode: "Direct", comparison: { ...comparison, oracleFlags: 0 }, ordinaryConfig: config, ordinarySnapshot: snapshot, config, snapshot });
  assert.equal(nonNative.native, false);
  for (const [name, invalidComparison] of [
    ["direct descriptor identity", { ...comparison, descriptor: { ...comparison.descriptor, collateralPriceId: hash(31) } }],
    ["registry commitment", { ...comparison, registry: key(24) }],
    ["feed policy commitment", { ...comparison, descriptor: { ...comparison.descriptor, collateralPricePolicyHash: hash(31) } }],
  ] as const) {
    assert.throws(() => resolveMimirCollateralV1({ mode: "Direct", comparison: invalidComparison, ordinaryConfig: config, ordinarySnapshot: snapshot, config, snapshot }), name);
  }
});

test("canonical collateral Q64 normalizer preserves the accepted exponent bounds", () => {
  const oneX64 = 1n << 64n;
  assert.equal(normalizeMimirCollateralPriceX64(oneX64, -18), 10n ** 18n);
  assert.equal(normalizeMimirCollateralPriceX64(oneX64, 0), 1n);
  assert.equal(normalizeMimirCollateralPriceX64(oneX64, 18), 0n);
  assert.throws(() => normalizeMimirCollateralPriceX64(oneX64, -19), /InvalidMimirCollateralNormalizedPrice/);
  assert.throws(() => normalizeMimirCollateralPriceX64(oneX64, 19), /InvalidMimirCollateralNormalizedPrice/);
  assert.throws(() => normalizeMimirCollateralPriceX64(oneX64, 0.5), /InvalidMimirCollateralNormalizedPrice/);
  assert.throws(() => normalizeMimirCollateralPriceX64(0n, 0), /InvalidMimirCollateralNormalizedPrice/);
});

test("Via resolver rejects an authenticated uninitialized output snapshot", () => {
  assert.throws(() => viaResolverFact(true).resolve(), /InvalidViaMimirCollateralV1/);
});

test("three instruction codecs are exact one-byte provisional tags with no payload surface", () => {
  assert.deepEqual(encodeCreateCollateralOutputConfigV1Data(), Buffer.from([187]));
  assert.deepEqual(encodeValidateCollateralPriceV1Data(), Buffer.from([194]));
  assert.deepEqual(encodeCreateCollateralOutputSnapshotV1Data(), Buffer.from([198]));
  decodeCreateCollateralOutputConfigV1Data(Buffer.from([187]));
  decodeValidateCollateralPriceV1Data(Buffer.from([194]));
  decodeCreateCollateralOutputSnapshotV1Data(Buffer.from([198]));
  assert.throws(() => decodeCreateCollateralOutputConfigV1Data(Buffer.from([187, 0])));
  assert.throws(() => decodeValidateCollateralPriceV1Data(Buffer.from([194, 0])));
  assert.throws(() => decodeCreateCollateralOutputSnapshotV1Data(Buffer.from([198, 0])));
  assert.throws(() => (encodeValidateCollateralPriceV1Data as (...args: unknown[]) => Buffer)(0));
});

test("setup builders derive identities and freeze exact program/meta order and privileges", () => {
  const payerKey = key(20);
  const collateralMint = key(21);
  const quoteMint = key(22);
  const collateralSolConfig = key(23);
  const solQuoteConfig = key(24);
  const registry = key(25);
  const [outputConfig] = findMimirCollateralOutputConfigV1Pda(collateralMint, quoteMint);
  const configIx = createCollateralOutputConfigV1Instruction({
    payer: payerKey,
    collateralMint,
    quoteMint,
    collateralSolConfig,
    solQuoteConfig,
    registry,
  });
  assert.equal(configIx.programId.toBase58(), MIMIR_COLLATERAL_PROGRAM_ID.toBase58());
  assert.equal(configIx.keys.length, 6);
  assertMeta(configIx.keys[0]!, payerKey, true, true);
  assertMeta(configIx.keys[1]!, outputConfig, false, true);
  assertMeta(configIx.keys[2]!, collateralSolConfig, false, false);
  assertMeta(configIx.keys[3]!, solQuoteConfig, false, false);
  assertMeta(configIx.keys[4]!, registry, false, false);
  assertMeta(configIx.keys[5]!, SystemProgram.programId, false, false);
  assert.deepEqual(configIx.data, Buffer.from([187]));

  const [outputSnapshot] = findMimirCollateralOutputSnapshotV1Pda(outputConfig);
  const snapshotIx = createCollateralOutputSnapshotV1Instruction({
    payer: payerKey,
    outputConfig,
  });
  assert.equal(snapshotIx.programId.toBase58(), MIMIR_COLLATERAL_PROGRAM_ID.toBase58());
  assert.equal(snapshotIx.keys.length, 4);
  assertMeta(snapshotIx.keys[0]!, payerKey, true, true);
  assertMeta(snapshotIx.keys[1]!, outputConfig, false, false);
  assertMeta(snapshotIx.keys[2]!, outputSnapshot, false, true);
  assertMeta(snapshotIx.keys[3]!, SystemProgram.programId, false, false);
  assert.deepEqual(snapshotIx.data, Buffer.from([198]));
});

test("both setup builders reject own accessors before instruction construction", () => {
  const configArgs = {
    payer: key(20), collateralMint: key(21), quoteMint: key(22),
    collateralSolConfig: key(23), solQuoteConfig: key(24), registry: key(25),
  };
  const snapshotArgs = { payer: key(20), outputConfig: key(21) };
  for (const [name, invoke] of [
    ["config", () => createCollateralOutputConfigV1Instruction(withOwnGetter(configArgs, "collateralMint", () => key(21)))],
    ["snapshot", () => createCollateralOutputSnapshotV1Instruction(withOwnGetter(snapshotArgs, "outputConfig", () => key(21)))],
  ] as const) {
    assert.throws(invoke, /MalformedCreateCollateralOutput.*InstructionArgs/, name);
  }
});

test("setup capture canonicalizes foreign PublicKey bytes once and rejects malformed shapes", () => {
  const expected = key(91);
  const foreignBytes = expected.toBytes();
  let reads = 0;
  let invocations = 0;
  const foreign: Record<string, unknown> = {};
  Object.defineProperty(foreign, "toBytes", {
    get() {
      reads += 1;
      return reads === 1
        ? function (this: unknown) {
            invocations += 1;
            assert.equal(this, foreign);
            return invocations === 1 ? foreignBytes : new Uint8Array(31);
          }
        : null;
    },
  });
  const instruction = createCollateralOutputSnapshotV1Instruction({
    payer: foreign as unknown as PublicKey,
    outputConfig: key(92),
  });
  assert.equal(reads, 1);
  assert.equal(invocations, 1);
  foreignBytes.fill(0);
  assert.deepEqual(instruction.keys[0]!.pubkey.toBytes(), expected.toBytes());
  assert.ok(instruction.keys[0]!.pubkey instanceof PublicKey);

  for (const malformed of [
    {},
    { toBytes: 1 },
    { toBytes: () => new Uint8Array(31) },
    { toBytes: () => new Uint8Array(33) },
    { toBytes: () => Array(32).fill(0) },
    { toBytes: () => new DataView(new ArrayBuffer(32)) },
  ]) {
    assert.throws(
      () => createCollateralOutputSnapshotV1Instruction({
        payer: malformed as unknown as PublicKey,
        outputConfig: key(92),
      }),
      /MalformedCreateCollateralOutputSnapshotV1InstructionArgs/,
    );
  }

  let getterReads = 0;
  const throwingGetter = Object.defineProperty({}, "toBytes", {
    get() {
      getterReads += 1;
      throw new Error("poisoned getter");
    },
  });
  assert.throws(
    () => createCollateralOutputSnapshotV1Instruction({
      payer: throwingGetter as unknown as PublicKey,
      outputConfig: key(92),
    }),
    /MalformedCreateCollateralOutputSnapshotV1InstructionArgs/,
  );
  assert.equal(getterReads, 1);

  let throwingInvocations = 0;
  assert.throws(
    () => createCollateralOutputSnapshotV1Instruction({
      payer: {
        toBytes() {
          throwingInvocations += 1;
          throw new Error("poisoned invocation");
        },
      } as unknown as PublicKey,
      outputConfig: key(92),
    }),
    /MalformedCreateCollateralOutputSnapshotV1InstructionArgs/,
  );
  assert.equal(throwingInvocations, 1);
});

test("exported program key mutation cannot redirect G2 PDA or tag-194 authority", () => {
  const canonicalProgram = "TYo5SEVfHyFzpjsbFVzNFKTnmLdBvdYjLxmnv32iQ9r";
  const collateralMint = key(21);
  const quoteMint = key(22);
  const expectedPda = findMimirCollateralOutputConfigV1Pda(collateralMint, quoteMint)[0];
  const fixture = directResolverFixture();
  const fact = resolveMimirCollateralV1({
    mode: "Direct",
    comparison: { ...fixture.comparison, ordinary: { ...fixture.comparison.ordinary, twapRevision: 0n } },
    ordinaryConfig: fixture.config,
    ordinarySnapshot: fixture.snapshot,
    config: fixture.config,
    snapshot: fixture.snapshot,
  });
  assert.equal(fact.kind, "DirectGeneric");

  const mutableProgram = MIMIR_COLLATERAL_PROGRAM_ID as PublicKey & { _bn: unknown };
  const attacker = key(31) as PublicKey & { _bn: unknown };
  const savedBn = mutableProgram._bn;
  try {
    mutableProgram._bn = attacker._bn;
    assert.equal(MIMIR_COLLATERAL_PROGRAM_ID.toBase58(), attacker.toBase58());
    assert.equal(findMimirCollateralOutputConfigV1Pda(collateralMint, quoteMint)[0].toBase58(), expectedPda.toBase58());
    assert.equal(createValidateCollateralPriceV1Instruction(fact)!.programId.toBase58(), canonicalProgram);
  } finally {
    mutableProgram._bn = savedBn;
  }
  assert.equal(MIMIR_COLLATERAL_PROGRAM_ID.toBase58(), canonicalProgram);
});

test("Direct validate builder emits exact order and authenticated alias writability", () => {
  const fixture = directResolverFixture();
  const fact = resolveMimirCollateralV1({
    mode: "Direct",
    comparison: { ...fixture.comparison, ordinary: { ...fixture.comparison.ordinary, twapRevision: 0n } },
    ordinaryConfig: fixture.config, ordinarySnapshot: fixture.snapshot,
    config: fixture.config, snapshot: fixture.snapshot,
  });
  assert.equal(fact.kind, "DirectGeneric");
  const ix = createValidateCollateralPriceV1Instruction(fact)!;
  assert.equal(ix.programId.toBase58(), MIMIR_COLLATERAL_PROGRAM_ID.toBase58());
  assert.equal(ix.keys.length, 3);
  assertMeta(ix.keys[0]!, fact.snapshot, false, true);
  assertMeta(ix.keys[1]!, fact.config, false, false);
  assertMeta(ix.keys[2]!, fact.registry, false, false);
  assert.deepEqual(ix.data, Buffer.from([194]));
  assert.equal(Reflect.set(fact, "ordinarySnapshotKey", key(29)), false);
  assert.equal(Reflect.set(fact, "native", true), false);
  const otherOrdinary = verifiedOrdinary(80, 81, 82);
  const readonlyFact = resolveMimirCollateralV1({
    mode: "Direct", comparison: fixture.comparison,
    ordinaryConfig: otherOrdinary.config, ordinarySnapshot: otherOrdinary.snapshot,
    config: fixture.config, snapshot: fixture.snapshot,
  });
  assert.equal(createValidateCollateralPriceV1Instruction(readonlyFact)!.keys[0]!.isWritable, false);
});

test("returned resolver key mutation cannot change hidden resolver or tag-194 facts", () => {
  const fixture = directResolverFixture();
  const args = {
    mode: "Direct" as const,
    comparison: { ...fixture.comparison, ordinary: { ...fixture.comparison.ordinary, twapRevision: 0n } },
    ordinaryConfig: fixture.config,
    ordinarySnapshot: fixture.snapshot,
    config: fixture.config,
    snapshot: fixture.snapshot,
  };
  const fact = resolveMimirCollateralV1(args);
  assert.equal(fact.kind, "DirectGeneric");
  const expectedSnapshot = new PublicKey(fact.snapshot.toBytes());
  const mutableSnapshot = fact.snapshot as PublicKey & { _bn: unknown };
  mutableSnapshot._bn = (key(31) as PublicKey & { _bn: unknown })._bn;

  const repeated = resolveMimirCollateralV1(args);
  assert.equal(repeated.kind, "DirectGeneric");
  assert.equal(repeated.snapshot.toBase58(), expectedSnapshot.toBase58());
  const ix = createValidateCollateralPriceV1Instruction(fact)!;
  assertMeta(ix.keys[0]!, expectedSnapshot, false, true);
  (ix.keys[0]!.pubkey as PublicKey & { _bn: unknown })._bn =
    (key(30) as PublicKey & { _bn: unknown })._bn;
  assertMeta(createValidateCollateralPriceV1Instruction(fact)!.keys[0]!, expectedSnapshot, false, true);
});

test("resolver authority capture is identity-only and returns mutation-isolated facts", () => {
  const fixture = directResolverFixture();
  const fact = resolveMimirCollateralV1({
    mode: "Direct",
    comparison: { ...fixture.comparison, ordinary: { ...fixture.comparison.ordinary, twapRevision: 0n } },
    ordinaryConfig: fixture.config,
    ordinarySnapshot: fixture.snapshot,
    config: fixture.config,
    snapshot: fixture.snapshot,
  });
  const captureA = captureAuthenticatedMimirCollateralResolverFactV1(fact);
  assert.equal(captureA.authorityVersion, 1);
  assert.equal(captureA.kind, "DirectGeneric");
  assert.equal(captureA.collateralSnapshotRevision, fixture.snapshot.revision);
  assert.deepEqual(captureA.validator?.data, Buffer.from([194]));
  assert.throws(
    () => captureAuthenticatedMimirCollateralResolverFactV1({ ...fact } as never),
    /UnauthenticatedMimirCollateralResolverFactV1/,
  );
  (captureA.tail[0] as PublicKey & { _bn: unknown })._bn =
    (key(30) as PublicKey & { _bn: unknown })._bn;
  captureA.validator!.data.fill(0);
  const captureB = captureAuthenticatedMimirCollateralResolverFactV1(fact);
  assert.equal(captureB.tail[0]!.toBase58(), fixture.config.key.toBase58());
  assert.deepEqual(captureB.validator?.data, Buffer.from([194]));
});

test("resolver authority captures branch-authenticated collateral validity once", () => {
  const identityFixture = directResolverFixture();
  const identityComparison = {
    ...identityFixture.comparison,
    conversionMode: "Identity" as const,
    descriptor: {
      ...identityFixture.comparison.descriptor,
      collateralMint: key(21),
      quoteMint: key(21),
      collateralDecimals: 6,
      quoteDecimals: 6,
      collateralPriceConfig: PublicKey.default,
      collateralPriceId: hash(0),
      collateralPricePolicyHash: hash(0),
    },
  };
  const identity = resolveMimirCollateralV1({
    mode: "Identity",
    comparison: identityComparison,
    ordinaryConfig: identityFixture.config,
    ordinarySnapshot: identityFixture.snapshot,
  });
  identityComparison.ordinary.validUntilSlot += 1n;
  const identityCapture = captureAuthenticatedMimirCollateralResolverFactV1(identity);
  assert.equal(identityCapture.kind, "Identity");
  assert.equal(identityCapture.collateralValidUntilSlot, identityFixture.snapshot.validUntilSlot);

  const exactFixture = directResolverFixture();
  const exact = resolveMimirCollateralV1({
    mode: "Direct",
    comparison: exactFixture.comparison,
    ordinaryConfig: exactFixture.config,
    ordinarySnapshot: exactFixture.snapshot,
    config: exactFixture.config,
    snapshot: exactFixture.snapshot,
  });
  exactFixture.comparison.ordinary.validUntilSlot += 1n;
  const exactCapture = captureAuthenticatedMimirCollateralResolverFactV1(exact);
  assert.equal(exactCapture.kind, "DirectExactReuse");
  assert.equal(exactCapture.collateralValidUntilSlot, exactFixture.snapshot.validUntilSlot);

  const genericFixture = directResolverFixture();
  const genericComparison = {
    ...genericFixture.comparison,
    ordinary: { ...genericFixture.comparison.ordinary, twapRevision: 0n },
  };
  const generic = resolveMimirCollateralV1({
    mode: "Direct",
    comparison: genericComparison,
    ordinaryConfig: genericFixture.config,
    ordinarySnapshot: genericFixture.snapshot,
    config: genericFixture.config,
    snapshot: genericFixture.snapshot,
  });
  genericComparison.ordinary.validUntilSlot += 1n;
  const genericCapture = captureAuthenticatedMimirCollateralResolverFactV1(generic);
  assert.equal(genericCapture.kind, "DirectGeneric");
  assert.equal(genericCapture.collateralValidUntilSlot, genericFixture.snapshot.validUntilSlot);

  const viaFixture = viaResolverFact();
  const viaValidUntilSlot = viaFixture.args.outputSnapshot.value.validUntilSlot;
  const via = viaFixture.resolve();
  viaFixture.args.outputSnapshot.value.validUntilSlot += 1n;
  const viaCapture = captureAuthenticatedMimirCollateralResolverFactV1(via);
  assert.equal(viaCapture.kind, "Via");
  assert.equal(viaCapture.collateralValidUntilSlot, viaValidUntilSlot);
});

test("resolver capture rejects top-level and nested changing accessors before authority minting", () => {
  for (const layer of ["resolver", "comparison", "descriptor", "market", "ordinary"] as const) {
    const fixture = directResolverFixture();
    const args = {
      mode: "Direct" as const,
      comparison: fixture.comparison,
      ordinaryConfig: fixture.config,
      ordinarySnapshot: fixture.snapshot,
      config: fixture.config,
      snapshot: fixture.snapshot,
    };
    let reads = 0;
    const changing = <T,>(first: T, second: T) => () => {
      reads += 1;
      return reads === 1 ? first : second;
    };
    let hostile: unknown;
    if (layer === "resolver") {
      hostile = withOwnGetter(args, "comparison", changing(fixture.comparison, { ...fixture.comparison, registry: key(31) }));
    } else if (layer === "comparison") {
      hostile = { ...args, comparison: withOwnGetter(fixture.comparison, "descriptor", changing(fixture.comparison.descriptor, { ...fixture.comparison.descriptor, collateralMint: key(31) })) };
    } else if (layer === "descriptor") {
      hostile = { ...args, comparison: { ...fixture.comparison, descriptor: withOwnGetter(fixture.comparison.descriptor, "collateralMint", changing(fixture.comparison.descriptor.collateralMint, key(31))) } };
    } else if (layer === "market") {
      hostile = { ...args, comparison: { ...fixture.comparison, market: withOwnGetter(fixture.comparison.market, "policyHash", changing(fixture.comparison.market.policyHash, hash(31))) } };
    } else {
      hostile = { ...args, comparison: { ...fixture.comparison, ordinary: withOwnGetter(fixture.comparison.ordinary, "twapRevision", changing(1n, 0n)) } };
    }
    let fact: unknown;
    assert.throws(() => { fact = resolveMimirCollateralV1(hostile as never); }, /Malformed/, layer);
    assert.equal(reads, 0, layer);
    assert.equal(fact, undefined, layer);
  }
});

test("plain Identity, DirectExactReuse, DirectGeneric and Via captures preserve frozen semantics", () => {
  const identityFixture = directResolverFixture();
  const identity = resolveMimirCollateralV1({
    mode: "Identity",
    comparison: {
      ...identityFixture.comparison,
      conversionMode: "Identity",
      descriptor: {
        ...identityFixture.comparison.descriptor,
        collateralMint: key(21), quoteMint: key(21),
        collateralDecimals: 6, quoteDecimals: 6,
        collateralPriceConfig: PublicKey.default,
        collateralPriceId: hash(0), collateralPricePolicyHash: hash(0),
      },
    },
    ordinaryConfig: identityFixture.config,
    ordinarySnapshot: identityFixture.snapshot,
  });
  const exactFixture = directResolverFixture();
  const exact = resolveMimirCollateralV1({
    mode: "Direct", comparison: exactFixture.comparison,
    ordinaryConfig: exactFixture.config, ordinarySnapshot: exactFixture.snapshot,
    config: exactFixture.config, snapshot: exactFixture.snapshot,
  });
  const genericFixture = directResolverFixture();
  const generic = resolveMimirCollateralV1({
    mode: "Direct",
    comparison: { ...genericFixture.comparison, ordinary: { ...genericFixture.comparison.ordinary, twapRevision: 0n } },
    ordinaryConfig: genericFixture.config, ordinarySnapshot: genericFixture.snapshot,
    config: genericFixture.config, snapshot: genericFixture.snapshot,
  });
  const via = viaResolverFact().resolve();
  for (const [fact, kind, validatorMetas] of [
    [identity, "Identity", 0],
    [exact, "DirectExactReuse", 0],
    [generic, "DirectGeneric", 3],
    [via, "Via", 7],
  ] as const) {
    const capture = captureAuthenticatedMimirCollateralResolverFactV1(fact);
    assert.equal(fact.kind, kind);
    assert.equal(capture.kind, kind);
    assert.equal(capture.validator?.data[0] ?? null, validatorMetas === 0 ? null : VALIDATE_COLLATERAL_PRICE_V1_TAG);
    assert.equal(capture.validator?.keys.length ?? 0, validatorMetas);
  }
});

test("Via validate builder emits exact seven-meta writable matrix", () => {
  const fact = viaResolverFact().resolve();
  assert.equal(fact.kind, "Via");
  const ix = createValidateCollateralPriceV1Instruction(fact)!;
  assert.equal(ix.programId.toBase58(), MIMIR_COLLATERAL_PROGRAM_ID.toBase58());
  assert.equal(ix.keys.length, 7);
  const ordered = [fact.outputSnapshot, fact.outputConfig, fact.registry, fact.collateralSolConfig, fact.collateralSolSnapshot, fact.solQuoteConfig, fact.solQuoteSnapshot];
  ordered.forEach((pubkey, index) => assertMeta(ix.keys[index]!, pubkey, false, index === 0 || index === 4));
  assert.deepEqual(ix.data, Buffer.from([194]));
});

test("Direct/Via cross-shapes, unknown modes, extra keys, missing keys, and aliases reject", () => {
  const direct = { kind: "DirectGeneric", native: false, ordinarySnapshotKey: key(11), snapshot: key(1), config: key(2), registry: key(3) };
  const via = { kind: "Via", native: false, ordinarySnapshotKey: key(11), outputSnapshot: key(4), outputConfig: key(5), registry: key(6), collateralSolConfig: key(7), collateralSolSnapshot: key(8), solQuoteConfig: key(9), solQuoteSnapshot: key(10) };
  const build = (value: unknown) => createValidateCollateralPriceV1Instruction(value as never);
  assert.throws(() => build({ ...direct, outputSnapshot: key(4) }));
  assert.throws(() => build({ ...via, snapshot: key(1) }));
  assert.throws(() => build({ ...direct, kind: "Identity" }));
  assert.throws(() => build({ ...direct, config: undefined }));
  assert.throws(() => build({ ...direct, registry: direct.snapshot }));
  assert.throws(() => build({ kind: "Identity", native: false, registry: key(1), ordinarySnapshotKey: key(2) }));
  assert.throws(() => build({ kind: "DirectExactReuse", native: false, registry: key(1), ordinarySnapshotKey: key(2), snapshot: key(2), config: key(3) }));
  const fixture = directResolverFixture();
  const authenticated = resolveMimirCollateralV1({ mode: "Direct", comparison: fixture.comparison, ordinaryConfig: fixture.config, ordinarySnapshot: fixture.snapshot, config: fixture.config, snapshot: fixture.snapshot });
  assert.throws(() => build({ ...authenticated }), /UnauthenticatedMimirCollateralResolverFactV1/);
  assert.throws(() => resolveMimirCollateralV1({ mode: "Direct", comparison: fixture.comparison, ordinaryConfig: fixture.config, ordinarySnapshot: fixture.snapshot, config: { ...fixture.config }, snapshot: fixture.snapshot } as never), /UnauthenticatedMimirDirectConfigV1Fact/);
});

test("representative existing instruction tags remain byte-identical", () => {
  assert.equal(REFRESH_COMPOSITE_SNAPSHOT_V1_TAG, 65);
  assert.equal(REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_TAG, 73);
  assert.equal(CLOSE_STALE_PROOF_OR_BUCKET_V1_TAG, 74);
  assert.equal(CREATE_COLLATERAL_OUTPUT_CONFIG_V1_TAG, 187);
  assert.equal(VALIDATE_COLLATERAL_PRICE_V1_TAG, 194);
  assert.equal(CREATE_COLLATERAL_OUTPUT_SNAPSHOT_V1_TAG, 198);

  const existing = createCloseStaleProofOrBucketV1Instruction({
    caller: key(20),
    target: key(21),
    feedTwap: key(22),
    adminConfig: key(23),
    recipient: key(24),
  });
  assert.deepEqual(existing.data, Buffer.from([74]));
  assert.equal(existing.keys.length, 5);
  assertMeta(existing.keys[0]!, key(20), true, false);
  assertMeta(existing.keys[1]!, key(21), false, true);
  assertMeta(existing.keys[2]!, key(22), false, false);
  assertMeta(existing.keys[3]!, key(23), false, false);
  assertMeta(existing.keys[4]!, key(24), false, true);
});

test("G2 public source has no caller-selected program, cohort, profile, or writable inputs", () => {
  const source = readFileSync(new URL("../src/collateralOutputV1.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /programId\??:\s*PublicKey/);
  assert.doesNotMatch(source, /cohortHash[^\n]*EncodeMimirCollateralOutputConfigV1Args/);
  assert.doesNotMatch(source, /\b(?:isExactReuse|writable|profile)\??:\s*(?:boolean|PublicKey)/);
});
