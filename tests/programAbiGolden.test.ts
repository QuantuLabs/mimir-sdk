import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  PublicKey,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  SystemProgram,
} from "@solana/web3.js";
import {
  CREATE_FEED_CONFIG_WITH_ADMIN_V1_LEN,
  CREATE_FEED_CONFIG_WITH_ADMIN_V1_TAG,
  CREATE_SOURCING_PLAN_COMPACT_LEN,
  CREATE_SOURCING_PLAN_COMPACT_TAG,
  MIMIR_MAINNET_COLA_MINT,
  PUMPSWAP_FEE_PROGRAM_ID,
  PUMPSWAP_PROGRAM_ID,
  REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_LEN,
  REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_TAG,
  REFRESH_FEED_BUCKET_FROM_SOURCE_BUCKETS_LEN,
  REFRESH_FEED_BUCKET_FROM_SOURCE_BUCKETS_TAG,
  REFRESH_FEED_TWAP_FROM_BUCKETS_LEN,
  REFRESH_FEED_TWAP_FROM_BUCKETS_TAG,
  REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_LEN,
  REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_TAG,
  REFRESH_SOURCE_BUCKET_FROM_RING_LEN,
  REFRESH_SOURCE_BUCKET_FROM_RING_TAG,
  REFRESH_SOURCE_RING_FROM_PUMPSWAP_LEN,
  REFRESH_SOURCE_RING_FROM_PUMPSWAP_TAG,
  RiskTier,
  SourceAdapterType,
  SPL_TOKEN_PROGRAM_ID,
  SPL_TOKEN_2022_PROGRAM_ID,
  UPSERT_SOURCE_CONFIG_COMPACT_LEN,
  UPSERT_SOURCE_CONFIG_COMPACT_TAG,
  VERIFY_FEED_BUCKET_TIER_A_LEN,
  VERIFY_FEED_BUCKET_TIER_A_TAG,
  VERIFY_FEED_BUCKET_TIER_A_WITH_ORACLE_ADMISSION_LEN,
  VERIFY_FEED_BUCKET_TIER_A_WITH_ORACLE_ADMISSION_TAG,
  createRefreshCpmmNativeTwapSourceAndFeedTwapInstruction,
  createRefreshSourceRingFromPumpSwapInstruction,
  createRefreshFeedTwapFromRingsAndSnapshotInstruction,
  findAdminConfigPda,
  findFeedCollateralLockPda,
  findFeedConfigPda,
  findFeedReservationPda,
  findFeedSnapshotPda,
  findFeedTwapPda,
  findOracleAdmissionPda,
  findOracleRegistryPda,
  findSourcingPlanPda,
  findSourceConfigPda,
  encodeRefreshSourceRingFromPumpSwapData,
  encodeUpsertSourceConfigCompactData,
} from "../src/publicApi.js";
import {
  createRefreshFeedBucketFromSourceBucketsInstruction,
  createRefreshFeedTwapFromBucketsInstruction,
  createRefreshSourceBucketFromRingInstruction,
  createFeedConfigWithAdminV1Instruction,
  createSourcingPlanCompactInstruction,
  createUpsertSourceConfigCompactInstruction,
  createVerifyFeedBucketTierAInstruction,
  createVerifyFeedBucketTierAWithOracleAdmissionInstruction,
  encodeCreateFeedConfigWithAdminV1Data,
  encodeCreateSourcingPlanCompactData,
  encodeRefreshSourceRingFromCpmmData,
} from "../src/instructions.js";
import {
  computeSingleExecutableSourceAccountsHash,
  computeRaydiumClmmRouteableSourceAccountsHash,
  computeRaydiumClmmSourceAccountsHash,
} from "../src/sourceGraph.js";

function pk(seed: number): PublicKey {
  return new PublicKey(Buffer.alloc(32, seed));
}

function bytes(seed: number): Buffer {
  return Buffer.alloc(32, seed);
}

function meta(pubkey: PublicKey, isSigner = false, isWritable = false) {
  return { pubkey: pubkey.toBase58(), isSigner, isWritable };
}

function metas(ix: { keys: readonly { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[] }) {
  return ix.keys.map((key) => meta(key.pubkey, key.isSigner, key.isWritable));
}

function assertInstruction(
  name: string,
  ix: {
    programId: PublicKey;
    data: Uint8Array;
    keys: readonly { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[];
  },
  expected: {
    programId: PublicKey;
    tag: number;
    length: number;
    metas: ReturnType<typeof meta>[];
  },
): void {
  assert.equal(ix.programId.toBase58(), expected.programId.toBase58(), `${name} program id`);
  assert.equal(ix.data[0], expected.tag, `${name} tag`);
  assert.equal(ix.data.length, expected.length, `${name} data length`);
  assert.deepEqual(metas(ix), expected.metas, `${name} account metas`);
}

const programId = pk(30);
const payer = pk(90);
const authority = pk(91);
const feedId = bytes(42);
const registry = findOracleRegistryPda(0, programId)[0];
const adminConfig = findAdminConfigPda(1, programId)[0];
const feedReservation = findFeedReservationPda(feedId, programId)[0];
const feedConfig = findFeedConfigPda(feedId, programId)[0];
const feedCollateralLock = findFeedCollateralLockPda(feedId, programId)[0];
const sourcingPlan = findSourcingPlanPda(feedId, 7, 3, programId)[0];
const feedTwap = findFeedTwapPda(feedId, 0, programId)[0];
const snapshot = findFeedSnapshotPda(feedId, programId)[0];
const sourceConfig0 = findSourceConfigPda(feedId, 0, programId)[0];
const sourceConfig1 = findSourceConfigPda(feedId, 1, programId)[0];
const sourceRing0 = pk(101);
const sourceRing1 = pk(102);
const sourceBucket0 = pk(111);
const sourceBucket1 = pk(112);
const feedBucket = pk(113);
const oracleAdmission = findOracleAdmissionPda(feedId, bytes(74), programId)[0];

const refreshTwapPolicy = {
  expectedFeedId: feedId,
  twapVersion: 0,
  maxObservationAgeSlots: 20,
  minSourceCount: 2,
  expectedPrevRevision: 10n,
  expectedNewRevision: 11n,
};

const feedConfigArgs = {
  expectedAdminConfigRevision: 1n,
  config: { feedId, priceExponent: -6, riskTier: RiskTier.TierC, baseDecimals: 9, quoteDecimals: 6 },
};
const feedInstructionArgs = {
  programId, payer, authority, registry, feedReservation, feedConfig, adminConfig, config: feedConfigArgs,
  collateral: { feedCollateralLock, creatorCollateralTokenAccount: pk(92), collateralMint: MIMIR_MAINNET_COLA_MINT,
    cluster: "mainnet" as const },
};

assertInstruction(
  "Mimir tag61 create-feed/config with collateral",
  createFeedConfigWithAdminV1Instruction(feedInstructionArgs),
  {
    programId,
    tag: CREATE_FEED_CONFIG_WITH_ADMIN_V1_TAG,
    length: 1 + CREATE_FEED_CONFIG_WITH_ADMIN_V1_LEN,
    metas: [
      meta(payer, true, true),
      meta(authority, true, false),
      meta(registry, false, false),
      meta(feedReservation, false, true),
      meta(feedConfig, false, true),
      meta(adminConfig, false, false),
      meta(SystemProgram.programId, false, false),
      meta(feedCollateralLock, false, true),
      meta(pk(92), false, true),
      meta(MIMIR_MAINNET_COLA_MINT, false, true),
      meta(SPL_TOKEN_PROGRAM_ID, false, false),
    ],
  },
);
for (const priceExponent of [-36, 19]) {
  assert.doesNotThrow(() => encodeCreateFeedConfigWithAdminV1Data({ ...feedConfigArgs,
    config: { ...feedConfigArgs.config, priceExponent } }));
  assert.doesNotThrow(() => createFeedConfigWithAdminV1Instruction({ ...feedInstructionArgs,
    config: { ...feedConfigArgs, config: { ...feedConfigArgs.config, priceExponent } } }));
}
for (const priceExponent of [20, 36]) {
  assert.throws(() => encodeCreateFeedConfigWithAdminV1Data({ ...feedConfigArgs,
    config: { ...feedConfigArgs.config, priceExponent } }), /InvalidCompactCreateFeedConfigArgs/);
  assert.throws(() => createFeedConfigWithAdminV1Instruction({ ...feedInstructionArgs,
    config: { ...feedConfigArgs, config: { ...feedConfigArgs.config, priceExponent } } }), /InvalidCompactCreateFeedConfigArgs/);
}

const compactSourceConfigArgs = {
  feedId,
  sourceIndex: 0,
  adapterType: 0,
  direction: 0,
  adapterVersion: 0,
  venueGroup: 1,
  operatorGroup: 2,
  liquidityOwnerGroup: 3,
  routeCorrelationGroup: 4,
  quoteAssetGroup: 5,
  bridgeOrWrapperGroup: 6,
  oracleSourceClass: 7,
  upgradeAuthorityGroup: 8,
  maxSourceWeightBps: 10_000,
  minLiquidityNative: 1n,
  minDepthTo50BpsNative: 2n,
  programId: pk(50).toBuffer(),
  poolOrMarket: pk(51).toBuffer(),
  baseVault: pk(52).toBuffer(),
  quoteVault: pk(53).toBuffer(),
  tokenProgram: SPL_TOKEN_PROGRAM_ID.toBuffer(),
  vaultAuthority: pk(54).toBuffer(),
  sourceConfigRevision: 1n,
  sourceSetRevision: 1n,
};

assertInstruction(
  "Mimir tag26 source-config",
  createUpsertSourceConfigCompactInstruction({
    programId,
    payer,
    authority,
    registry,
    feedConfig,
    sourceConfig: sourceConfig0,
    feedReservation,
    sourceConfigArgs: compactSourceConfigArgs,
  }),
  {
    programId,
    tag: UPSERT_SOURCE_CONFIG_COMPACT_TAG,
    length: 1 + UPSERT_SOURCE_CONFIG_COMPACT_LEN,
    metas: [
      meta(payer, true, true),
      meta(authority, true, false),
      meta(registry, false, false),
      meta(feedConfig, false, false),
      meta(sourceConfig0, false, true),
      meta(SystemProgram.programId, false, false),
      meta(feedReservation, false, false),
    ],
  },
);

const pumpSwapRefresh = {
  feedId,
  sourceIndex: 0,
  ringVersion: 0,
  minSlotGap: 2,
  expectedSourceConfigRevision: 3n,
  expectedSourceSetRevision: 4n,
  expectedPrevNewestSlot: 5n,
  expectedPlanHash: bytes(63),
};
const pumpSwapData = encodeRefreshSourceRingFromPumpSwapData(pumpSwapRefresh);
const cpmmData = encodeRefreshSourceRingFromCpmmData(pumpSwapRefresh);
assert.equal(pumpSwapData.length, 94);
assert.equal(pumpSwapData[0], REFRESH_SOURCE_RING_FROM_PUMPSWAP_TAG);
assert.deepEqual(pumpSwapData.subarray(1), cpmmData.subarray(1));

const [pumpSwapGlobalConfig] = PublicKey.findProgramAddressSync(
  [Buffer.from("global_config")],
  PUMPSWAP_PROGRAM_ID,
);
const [pumpSwapFeeConfig] = PublicKey.findProgramAddressSync(
  [Buffer.from("fee_config"), PUMPSWAP_PROGRAM_ID.toBuffer()],
  PUMPSWAP_FEE_PROGRAM_ID,
);
assert.equal(
  pumpSwapGlobalConfig.toBase58(),
  "ADyA8hdefvWN2dbGGWFotbzWxrAvLW83WG6QCVXvJKqw",
);
assert.equal(
  pumpSwapFeeConfig.toBase58(),
  "5PHirr8joyTMp9JMm6nW7hNDVyEYdkzDqazxPD7RaTjx",
);
assertInstruction(
  "Mimir tag76 PumpSwap source ring",
  createRefreshSourceRingFromPumpSwapInstruction({
    programId,
    payer,
    sourceRing: sourceRing0,
    sourceConfig: sourceConfig0,
    feedConfig,
    sourcingPlan,
    baseMint: pk(120),
    quoteMint: pk(121),
    baseVault: pk(122),
    quoteVault: pk(123),
    pool: pk(124),
    refresh: pumpSwapRefresh,
  }),
  {
    programId,
    tag: REFRESH_SOURCE_RING_FROM_PUMPSWAP_TAG,
    length: 1 + REFRESH_SOURCE_RING_FROM_PUMPSWAP_LEN,
    metas: [
      meta(payer, true, true),
      meta(sourceRing0, false, true),
      meta(sourceConfig0),
      meta(feedConfig),
      meta(sourcingPlan),
      meta(pk(120)),
      meta(pk(121)),
      meta(pk(122)),
      meta(pk(123)),
      meta(pk(124)),
      meta(pumpSwapGlobalConfig),
      meta(pumpSwapFeeConfig),
      meta(SystemProgram.programId),
    ],
  },
);

assert.equal(
  encodeUpsertSourceConfigCompactData({
    ...compactSourceConfigArgs,
    adapterType: SourceAdapterType.PumpSwap,
  })[34],
  SourceAdapterType.PumpSwap,
);
assert.throws(
  () =>
    encodeUpsertSourceConfigCompactData({
      ...compactSourceConfigArgs,
      adapterType: SourceAdapterType.Custom,
    }),
  /InvalidCompactSourceConfigArgs/,
);

const sourcingPlanArgs = {
  feedId, planId: 7, planVersion: 3, profile: 0, riskTier: RiskTier.TierC, minSources: 2, minVenues: 1,
  minCorrelationGroups: 1, maxDispersionBps: 500, maxSourceActivityAgeSlots: 30, minCoverageRatioBps: 9_000,
  maxConfidenceBps: 100, maxSnapshotAgeSlots: 40, sourceSetHash: bytes(61), accountsHash: bytes(62),
  planHash: bytes(63), anchorPolicyHash: bytes(64), nativeExceptionHash: Buffer.alloc(32), adapterMask: 1n,
};
const sourcingInstructionArgs = { programId, payer, authority, registry, feedConfig, feedTwap, sourcingPlan,
  feedReservation, sourceConfigs: [sourceConfig0, sourceConfig1], sourcingPlanArgs };

assertInstruction(
  "Mimir tag28 sourcing-plan",
  createSourcingPlanCompactInstruction(sourcingInstructionArgs),
  {
    programId,
    tag: CREATE_SOURCING_PLAN_COMPACT_TAG,
    length: 1 + CREATE_SOURCING_PLAN_COMPACT_LEN,
    metas: [
      meta(payer, true, true),
      meta(authority, true, false),
      meta(registry, false, false),
      meta(feedConfig, false, true),
      meta(feedTwap, false, false),
      meta(sourcingPlan, false, true),
      meta(SystemProgram.programId, false, false),
      meta(feedReservation, false, false),
      meta(sourceConfig0, false, false),
      meta(sourceConfig1, false, false),
    ],
  },
);
assert.doesNotThrow(() => encodeCreateSourcingPlanCompactData({ ...sourcingPlanArgs, maxConfidenceBps: 9_999 }));
assert.doesNotThrow(() => createSourcingPlanCompactInstruction({ ...sourcingInstructionArgs,
  sourcingPlanArgs: { ...sourcingPlanArgs, maxConfidenceBps: 9_999 } }));
assert.throws(() => encodeCreateSourcingPlanCompactData({ ...sourcingPlanArgs, maxConfidenceBps: 10_000 }),
  /InvalidCompactSourcingPlanArgs/);
assert.throws(() => createSourcingPlanCompactInstruction({ ...sourcingInstructionArgs,
  sourcingPlanArgs: { ...sourcingPlanArgs, maxConfidenceBps: 10_000 } }), /InvalidCompactSourcingPlanArgs/);

assertInstruction(
  "Mimir tag60 fused rings+snapshot",
  createRefreshFeedTwapFromRingsAndSnapshotInstruction({
    programId,
    snapshot,
    feedConfig,
    registry,
    sourcingPlan,
    feedTwap,
    sourceConfigs: [sourceConfig0, sourceConfig1],
    sourceRings: [sourceRing0, sourceRing1],
    refresh: {
      twapPolicy: refreshTwapPolicy,
      maxTwapAgeSlots: 20,
      expectedPrevSnapshotRevision: 5n,
      expectedNewSnapshotRevision: 6n,
      sourceCount: 2,
    },
  }),
  {
    programId,
    tag: REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_TAG,
    length: 1 + REFRESH_FEED_TWAP_FROM_RINGS_AND_SNAPSHOT_LEN,
    metas: [
      meta(snapshot, false, true),
      meta(feedConfig, false, false),
      meta(registry, false, false),
      meta(sourcingPlan, false, false),
      meta(feedTwap, false, true),
      meta(sourceConfig0, false, false),
      meta(sourceConfig1, false, false),
      meta(sourceRing0, false, false),
      meta(sourceRing1, false, false),
    ],
  },
);

assertInstruction(
  "Mimir tag73 native CP-Swap TWAP",
  createRefreshCpmmNativeTwapSourceAndFeedTwapInstruction({
    programId,
    payer,
    sourceRing: sourceRing0,
    feedTwap,
    nativeTwapProof: pk(120),
    sourceConfig: sourceConfig0,
    feedConfig,
    sourcingPlan,
    baseVault: pk(121),
    quoteVault: pk(122),
    poolOrMarket: pk(123),
    ammConfig: pk(125),
    observationState: pk(124),
    refresh: {
      feedId,
      sourceIndex: 0,
      ringVersion: 0,
      minSlotGap: 0,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 50n,
      expectedPlanHash: bytes(63),
    },
    policy: {
      ...refreshTwapPolicy,
      minSourceCount: 1,
    },
    windowSecs: 120n,
    maxNativeLastUpdateAgeSecs: 60n,
    maxExecutableVsNativeBps: 50,
  }),
  {
    programId,
    tag: REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_TAG,
    length: 1 + REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_LEN,
    metas: [
      meta(payer, true, true),
      meta(sourceRing0, false, true),
      meta(feedTwap, false, true),
      meta(pk(120), false, true),
      meta(sourceConfig0, false, false),
      meta(feedConfig, false, false),
      meta(sourcingPlan, false, false),
      meta(pk(121), false, false),
      meta(pk(122), false, false),
      meta(pk(123), false, false),
      meta(pk(125), false, false),
      meta(pk(124), false, false),
      meta(SystemProgram.programId, false, false),
    ],
  },
);

assertInstruction(
  "Mimir tag73 native CP-Swap TWAP with instructions sysvar",
  createRefreshCpmmNativeTwapSourceAndFeedTwapInstruction({
    programId,
    payer,
    sourceRing: sourceRing0,
    feedTwap,
    nativeTwapProof: pk(120),
    sourceConfig: sourceConfig0,
    feedConfig,
    sourcingPlan,
    baseVault: pk(121),
    quoteVault: pk(122),
    poolOrMarket: pk(123),
    ammConfig: pk(125),
    observationState: pk(124),
    refresh: {
      feedId,
      sourceIndex: 0,
      ringVersion: 0,
      minSlotGap: 0,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 50n,
      expectedPlanHash: bytes(63),
    },
    policy: {
      ...refreshTwapPolicy,
      minSourceCount: 1,
    },
    windowSecs: 120n,
    maxNativeLastUpdateAgeSecs: 60n,
    maxExecutableVsNativeBps: 50,
    instructionsSysvar: SYSVAR_INSTRUCTIONS_PUBKEY,
  }),
  {
    programId,
    tag: REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_TAG,
    length: 1 + REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_LEN,
    metas: [
      meta(payer, true, true),
      meta(sourceRing0, false, true),
      meta(feedTwap, false, true),
      meta(pk(120), false, true),
      meta(sourceConfig0, false, false),
      meta(feedConfig, false, false),
      meta(sourcingPlan, false, false),
      meta(pk(121), false, false),
      meta(pk(122), false, false),
      meta(pk(123), false, false),
      meta(pk(125), false, false),
      meta(pk(124), false, false),
      meta(SystemProgram.programId, false, false),
      meta(SYSVAR_INSTRUCTIONS_PUBKEY, false, false),
    ],
  },
);

assertInstruction(
  "Mimir tag46 refresh source bucket from ring",
  createRefreshSourceBucketFromRingInstruction({
    programId,
    payer,
    sourceBucket: sourceBucket0,
    sourceRing: sourceRing0,
    refresh: {
      feedId,
      sourceIndex: 0,
      ringVersion: 0,
      bucketSpanSlots: 10,
      expectedBucketStartSlot: 1_000n,
      expectedPrevUpdateCount: 0,
    },
  }),
  {
    programId,
    tag: REFRESH_SOURCE_BUCKET_FROM_RING_TAG,
    length: 1 + REFRESH_SOURCE_BUCKET_FROM_RING_LEN,
    metas: [
      meta(payer, true, true),
      meta(sourceBucket0, false, true),
      meta(sourceRing0, false, false),
      meta(SystemProgram.programId, false, false),
    ],
  },
);

assertInstruction(
  "Mimir tag47 refresh feed bucket from source buckets",
  createRefreshFeedBucketFromSourceBucketsInstruction({
    programId,
    payer,
    feedBucket,
    sourcingPlan,
    sourceBuckets: [sourceBucket0, sourceBucket1],
    refresh: {
      feedId,
      twapVersion: 0,
      bucketSpanSlots: 10,
      expectedBucketStartSlot: 1_000n,
      minSourceCount: 2,
      expectedPrevRevision: 1n,
      expectedNewRevision: 2n,
    },
  }),
  {
    programId,
    tag: REFRESH_FEED_BUCKET_FROM_SOURCE_BUCKETS_TAG,
    length: 1 + REFRESH_FEED_BUCKET_FROM_SOURCE_BUCKETS_LEN,
    metas: [
      meta(payer, true, true),
      meta(feedBucket, false, true),
      meta(sourcingPlan, false, false),
      meta(SystemProgram.programId, false, false),
      meta(sourceBucket0, false, false),
      meta(sourceBucket1, false, false),
    ],
  },
);

assertInstruction(
  "Mimir tag48 refresh feed TWAP from retained buckets",
  createRefreshFeedTwapFromBucketsInstruction({
    programId,
    feedTwap,
    sourcingPlan,
    feedBuckets: [pk(130), pk(131), pk(132)],
    refresh: {
      feedId,
      twapVersion: 0,
      maxObservationAgeSlots: 20,
      minSourceCount: 1,
      shortWindowBucketCount: 1,
      mediumWindowBucketCount: 2,
      longWindowBucketCount: 3,
      bucketSpanSlots: 10,
      expectedEndBucketStartSlot: 1_020n,
      expectedPrevRevision: 10n,
      expectedNewRevision: 11n,
    },
  }),
  {
    programId,
    tag: REFRESH_FEED_TWAP_FROM_BUCKETS_TAG,
    length: 1 + REFRESH_FEED_TWAP_FROM_BUCKETS_LEN,
    metas: [
      meta(feedTwap, false, true),
      meta(sourcingPlan, false, false),
      meta(pk(130), false, false),
      meta(pk(131), false, false),
      meta(pk(132), false, false),
    ],
  },
);

const verifyTierA = {
  feedId,
  twapVersion: 0,
  bucketSpanSlots: 10,
  expectedBucketStartSlot: 1_000n,
  clockSlot: 1_010n,
  maxBucketAgeSlots: 20,
  minSourceCount: 2,
  minCoverageRatioBps: 9_000,
  maxConfidenceBps: 100,
  maxDispersionBps: 500,
  minDepthTo50BpsWindow: 1n,
  minManipulationCostFloorWindow: 2n,
  expectedFeedConfigRevision: 1n,
  expectedFeedBucketRevision: 2n,
  expectedSourceSetRevision: 3n,
  expectedSourcingPlanHash: bytes(63),
  expectedCorrelationMaskHash: bytes(65),
  expectedAnchorPolicyHash: bytes(64),
  expectedNativeExceptionHash: Buffer.alloc(32),
};

assertInstruction(
  "Mimir tag49 verify feed bucket TierA",
  createVerifyFeedBucketTierAInstruction({
    programId,
    feedBucket,
    feedConfig,
    sourcingPlan,
    verify: verifyTierA,
  }),
  {
    programId,
    tag: VERIFY_FEED_BUCKET_TIER_A_TAG,
    length: 1 + VERIFY_FEED_BUCKET_TIER_A_LEN,
    metas: [
      meta(feedBucket, false, false),
      meta(feedConfig, false, false),
      meta(sourcingPlan, false, false),
    ],
  },
);

assertInstruction(
  "Mimir tag53 verify feed bucket TierA with oracle admission",
  createVerifyFeedBucketTierAWithOracleAdmissionInstruction({
    programId,
    feedBucket,
    feedConfig,
    sourcingPlan,
    oracleAdmission,
    verify: {
      tierA: verifyTierA,
      expectedOracleParityReportHash: bytes(74),
      expectedOracleParityProofHash: bytes(75),
      expectedTierAEvidenceBundleHash: bytes(76),
      expectedOracleAdmissionRevision: 1n,
    },
  }),
  {
    programId,
    tag: VERIFY_FEED_BUCKET_TIER_A_WITH_ORACLE_ADMISSION_TAG,
    length: 1 + VERIFY_FEED_BUCKET_TIER_A_WITH_ORACLE_ADMISSION_LEN,
    metas: [
      meta(feedBucket, false, false),
      meta(feedConfig, false, false),
      meta(sourcingPlan, false, false),
      meta(oracleAdmission, false, false),
    ],
  },
);

const hashSource = {
  feedId: bytes(140),
  sourceIndex: 1,
  adapterType: SourceAdapterType.RaydiumClmm,
  direction: 0,
  adapterVersion: 1,
  programId: pk(141).toBuffer(),
  poolOrMarket: pk(142).toBuffer(),
  baseVault: pk(143).toBuffer(),
  quoteVault: pk(144).toBuffer(),
  baseMint: pk(145).toBuffer(),
  quoteMint: pk(146).toBuffer(),
  tokenProgram: SPL_TOKEN_2022_PROGRAM_ID.toBuffer(),
  vaultAuthority: pk(147).toBuffer(),
} as const;
const hashInput = {
  sourceConfig: hashSource,
  sourceConfigAddress: pk(148),
  token2022Mint: hashSource.baseMint,
  lowerTickArray: pk(149),
  activeTickArray: pk(150),
  upperTickArray: pk(151),
};
const routeableHash = computeRaydiumClmmRouteableSourceAccountsHash(hashInput);
const routeableManual = createHash("sha256");
routeableManual.update(Buffer.from("MIMIR_ACCOUNTS_RAYDIUM_CLMM_ROUTEABLE_V1", "ascii"));
routeableManual.update(hashSource.feedId);
routeableManual.update(Buffer.from([hashSource.sourceIndex, hashSource.adapterType, hashSource.direction]));
routeableManual.update(Buffer.from([hashSource.adapterVersion, 0]));
routeableManual.update(hashInput.sourceConfigAddress.toBuffer());
routeableManual.update(hashSource.programId);
routeableManual.update(hashSource.poolOrMarket);
routeableManual.update(hashSource.baseMint);
routeableManual.update(hashInput.lowerTickArray.toBuffer());
routeableManual.update(hashInput.activeTickArray.toBuffer());
routeableManual.update(hashInput.upperTickArray.toBuffer());
routeableManual.update(hashSource.baseVault);
routeableManual.update(hashSource.quoteVault);
routeableManual.update(hashSource.baseMint);
routeableManual.update(hashSource.quoteMint);
routeableManual.update(hashSource.tokenProgram);
routeableManual.update(hashSource.vaultAuthority);
assert.deepEqual(routeableHash, routeableManual.digest());
assert.throws(
  () => computeRaydiumClmmRouteableSourceAccountsHash({ ...hashInput, token2022Mint: undefined } as never),
  /MissingToken2022Mint/,
);
assert.throws(
  () => computeSingleExecutableSourceAccountsHash({ sourceConfig: hashSource, sourceConfigAddress: hashInput.sourceConfigAddress }),
  /RaydiumClmmV1RequiresRouteableAccounts/,
);

const classicHashSource = { ...hashSource, adapterVersion: 0, tokenProgram: SPL_TOKEN_PROGRAM_ID.toBuffer() } as const;
const classicHashInput = { sourceConfig: classicHashSource, sourceConfigAddress: pk(152) };
const classicHash = computeRaydiumClmmSourceAccountsHash(classicHashInput);
const classicManual = createHash("sha256");
classicManual.update(Buffer.from("MIMIR_ACCOUNTS_RAYDIUM_CLMM_V1", "ascii"));
classicManual.update(classicHashSource.feedId);
classicManual.update(Buffer.from([classicHashSource.sourceIndex, classicHashSource.adapterType, classicHashSource.direction]));
classicManual.update(Buffer.from([classicHashSource.adapterVersion, 0]));
classicManual.update(classicHashInput.sourceConfigAddress.toBuffer());
classicManual.update(classicHashSource.programId);
classicManual.update(classicHashSource.poolOrMarket);
classicManual.update(classicHashSource.baseVault);
classicManual.update(classicHashSource.quoteVault);
classicManual.update(classicHashSource.baseMint);
classicManual.update(classicHashSource.quoteMint);
classicManual.update(classicHashSource.tokenProgram);
classicManual.update(classicHashSource.vaultAuthority);
assert.deepEqual(classicHash, classicManual.digest());
assert.equal(classicHash.toString("hex"), "a39a099c360cfaee1ca473d43a6af26a898b0d63476d5907be4396703feebe60");
