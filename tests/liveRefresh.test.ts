import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { address } from "@solana/addresses";
import { Keypair, PublicKey, SYSVAR_CLOCK_PUBKEY, type AccountInfo } from "@solana/web3.js";
import {
  CAP_MODEL_ECON_LOSS_BAND_BPS,
  CAP_MODEL_SOURCE_ENTRY_LEN,
  CONFIG_OFFSETS,
  FEED_SNAPSHOT_MAGIC,
  FEED_SNAPSHOT_MIN_HEADER_LEN,
  FEED_TWAP_HEADER_LEN,
  FEED_TWAP_MAGIC,
  FEED_CONFIG_V1_HEADER_LEN,
  FEED_CONFIG_IDENTITY_ASSET_OFFSET,
  MIMIR_PROGRAM_ID,
  OFFSETS,
  PLAN_ACCOUNTS_BINDING_STATIC_V1,
  PLAN_CANONICAL_RING_VERSION_MERKLE_V1,
  PLAN_HASH_SCHEME_MERKLE_V1,
  PLAN_OFFSETS,
  PUMPSWAP_FEE_CONFIG,
  PUMPSWAP_GLOBAL_CONFIG,
  REGISTRY_OFFSETS,
  SOURCE_OFFSETS,
  SourceAdapterType,
  SnapshotSource,
  RING_OFFSETS,
  SOURCE_TEMPORAL_ABI_VERSION,
  SOURCE_TEMPORAL_MAGIC,
  SOURCE_TEMPORAL_MODULE_V1_LEN,
  SOURCE_TEMPORAL_POLICY_VERSION,
  SOURCE_CAP_ENTRY_OFFSETS,
  TWAP_OFFSETS,
  resolveMimirProgramProfile,
} from "../src/constants.js";
import {
  findFeedConfigPda,
  findFeedSnapshotPda,
  findFeedTwapPda,
  findOracleRegistryPda,
  findSourceConfigPda,
  findSourceRingPda,
  findSourceTemporalPda,
  findSourcingPlanPda,
} from "../src/pda.js";
import {
  buildTestCpmmSourceConfigHeader,
  buildTestSourceConfigHeader,
  buildTestFeedConfigHeader,
  buildTestFeedTwapStateHeader,
  buildTestOracleRegistryHeader,
  buildTestSnapshotHeader,
  buildTestSourceObservationRingHeader,
  toTestSourceRingV1,
  toTestFeedConfigV1,
  buildTestSourcingPlanHeader,
  buildTestTag77AdapterAccounts,
  TEST_FEED_ID,
  TEST_PLAN_ID,
  TEST_PLAN_VERSION,
  TEST_PRICE_EXPONENT,
  TEST_RING_VERSION,
  TEST_SNAPSHOT_SLOT,
  TEST_TWAP_PRICE_X64,
  TEST_TWAP_VERSION,
} from "../src/fixtures.js";
import {
  buildMimirLiveRefreshPlan,
  buildMimirExistingFeedLiveRefreshEnvelope,
  captureAuthenticatedMimirLiveRefreshPlan,
  inspectMimirDammOnlyBStoredReadV1,
  MimirDammOnlyBIntervalUnavailableError,
  MimirExistingFeedIsCompositeError,
  MimirMixedBoundedWarmingError,
  mimirWarmingRemainingSeconds,
  getMimirWarmingRecovery,
} from "../src/liveRefresh.js";
import { findCompositeFeedConfigPda } from "../src/pda.js";
import { decodeMimirBrowserSourceTemporalModuleV1, RAYDIUM_CLMM_NATIVE_TWAP_SELECTION_LOOKBACK_SECS } from "../src/internal/nativeMonoRefreshCore.js";
import { verifyMimirMonoPoolRefreshCore } from "../src/internal/nativeMonoRefreshCore.js";
import { buildMimirBetaClassicAtomicLiteSnapshotInstruction, buildMimirBetaLiveRefreshInstruction } from "../src/beta/liveAbi.js";
import { SourceDirection } from "../src/sourceDirection.js";
import { compileMimirBetaTransactionV1 } from "../src/beta/transactionV1.js";
import {
  createRefreshSourceRingV1Instruction,
  decodeRefreshClassicMixedBoundedSnapshotV1Data,
} from "../src/instructions.js";
import {
  computeLifecycleSourceSetRoot,
  computeLifecycleSourcingPlanHash,
  decodeSourceConfigHeader,
  decodeSourceObservationRingV1Header,
  decodeSourcingPlanHeader,
  SOURCE_RING_DAMM_ONLYB_V1,
} from "../src/codec.js";
import { normalizedDirectQ64PriceX64, squareQ64ToX64 } from "../src/math.js";
import { makeBetaCaptureFixture } from "./fixtures/betaCaptureFixtures.js";

function accountInfo(data: Buffer, owner: PublicKey): AccountInfo<Buffer> {
  return {
    data,
    executable: false,
    lamports: 1,
    owner,
    rentEpoch: 0,
  };
}

function recurringNativeFixture(adapterType: number, mutateSnapshot?: (data: Buffer) => void,
  sourceOverrides?: (index: number, data: Buffer) => void,
  identityAsset?: PublicKey, atomicLiteOnlyB = false) {
  const fixture = initialFixture(1, adapterType, sourceOverrides, identityAsset);
  const config = fixture.accounts.get(feedConfigPda.toBase58())!.data;
  const planData = fixture.accounts.get(sourcingPlanPda.toBase58())!.data;
  const sourceConfigData = fixture.accounts.get(sourceConfigPda.toBase58())!.data;
  const planHash = Buffer.from(planData.subarray(PLAN_OFFSETS.planHash, PLAN_OFFSETS.planHash + 32));
  const snapshot = buildTestSnapshotHeader((data) => {
    feedConfigPda.toBuffer().copy(data, OFFSETS.feedConfig);
    data[OFFSETS.snapshotSource] = 1;
    data[OFFSETS.planProfile] = planData[PLAN_OFFSETS.profile]!;
    data.writeBigUInt64LE(TEST_SNAPSHOT_SLOT, OFFSETS.spotSlot);
    data.writeBigUInt64LE(TEST_SNAPSHOT_SLOT, OFFSETS.oldestSourceObservedSlot);
    const onlyB = adapterType === SourceAdapterType.MeteoraDammV2;
    data.writeBigUInt64LE(0n, OFFSETS.oldestSourceActivitySlot);
    for (const offset of [OFFSETS.twapShortEndSlot, OFFSETS.twapMediumEndSlot, OFFSETS.twapLongEndSlot]) {
      data.writeBigUInt64LE(0n, offset);
    }
    if (onlyB) {
      const priceX64 = data.readBigUInt64LE(OFFSETS.priceX64) |
        (data.readBigUInt64LE(OFFSETS.priceX64 + 8) << 64n);
      const confidenceDelta = (priceX64 * 15n + 9_999n) / 10_000n;
      writeU128(data, OFFSETS.priceLowerX64, priceX64 - confidenceDelta);
      writeU128(data, OFFSETS.priceUpperX64, priceX64 + confidenceDelta);
    }
    data[OFFSETS.sourceCount] = 1;
    data[OFFSETS.venueCount] = 1;
    data[OFFSETS.correlationGroupCount] = 1;
    data.writeBigUInt64LE(1n, OFFSETS.sourceMask);
    if (onlyB) {
      const safetyFactor = data[OFFSETS.riskTier] === 3 ? 6 : data[OFFSETS.riskTier] === 2 ? 8 : 10;
      writeU128(data, OFFSETS.attackerSetEconLossFloorNative, 250_000n);
      writeU128(data, OFFSETS.attackerSetCapitalRequiredFloorNative, 6_000n);
      writeU128(data, OFFSETS.attackerSetFeeLossFloorMirror, 250_000n);
      writeU128(data, OFFSETS.bandCapitalNotional,
        6_000n * 10_000n / BigInt(CAP_MODEL_ECON_LOSS_BAND_BPS) / BigInt(safetyFactor));
      data[OFFSETS.attackerSetSourceCount] = 1;
      data[OFFSETS.effectiveSourceCount] = 1;
      data.writeBigUInt64LE(1n, OFFSETS.attackerSourceMask);
      if (atomicLiteOnlyB) {
        data.writeUInt16LE(safetyFactor, OFFSETS.capTierSafetyFactor);
        data.writeUInt16LE(10_000, OFFSETS.attackerSetWeightBps);
        data.writeUInt16LE(10_000, OFFSETS.coverageRatioBps);
      }
    }
    planHash.copy(data, OFFSETS.sourcingPlanHash);
    config.subarray(CONFIG_OFFSETS.anchorPolicyHash, CONFIG_OFFSETS.anchorPolicyHash + 32)
      .copy(data, OFFSETS.anchorPolicyHash);
    config.subarray(CONFIG_OFFSETS.nativeExceptionHash, CONFIG_OFFSETS.nativeExceptionHash + 32)
      .copy(data, OFFSETS.nativeExceptionHash);
    mutateSnapshot?.(data);
  });
  const oldRing = buildTestSourceObservationRingHeader(0, (data) => {
    data.writeUInt16LE(1, RING_OFFSETS.ringVersion);
    data[RING_OFFSETS.adapterType] = adapterType;
    data[RING_OFFSETS.observationKind] = 0;
    planHash.copy(data, RING_OFFSETS.selectedPlanHash);
    findSourceConfigPda(TEST_FEED_ID, 0)[0].toBuffer().copy(data, RING_OFFSETS.sourceConfig);
    sourceConfigData.subarray(SOURCE_OFFSETS.poolOrMarket, SOURCE_OFFSETS.poolOrMarket + 32)
      .copy(data, RING_OFFSETS.poolOrMarket);
    data[RING_OFFSETS.bump] = findSourceRingPda(TEST_FEED_ID, 0, 1)[1];
    data.writeUInt16LE(sourceConfigData.readUInt16LE(SOURCE_OFFSETS.maxSourceWeightBps), RING_OFFSETS.sourceWeightBps);
    data.writeUInt16LE(sourceConfigData.readUInt16LE(SOURCE_OFFSETS.routeCorrelationGroup), RING_OFFSETS.routeCorrelationGroup);
  });
  const ring = Buffer.alloc(544);
  oldRing.copy(ring);
  ring.writeUInt16LE(544, RING_OFFSETS.headerLen);
  ring.writeUInt16LE(1, RING_OFFSETS.sampleCount);
  ring.writeUInt16LE(300, RING_OFFSETS.capacity);
  ring.writeUInt16LE(0, RING_OFFSETS.head);
  ring.writeBigUInt64LE(ring.readBigUInt64LE(RING_OFFSETS.newestSlot), RING_OFFSETS.oldestSlot);
  ring.writeBigUInt64LE(0n, RING_OFFSETS.lastActivitySlot);
  ring.fill(0, RING_OFFSETS.cumulativePriceX64, RING_OFFSETS.cumulativeSlotDelta + 8);
  if (adapterType === SourceAdapterType.MeteoraDammV2) {
    ring[RING_OFFSETS.windowFlags] = 1;
    ring.writeBigUInt64LE(ring.readBigUInt64LE(RING_OFFSETS.newestSlot), 448);
    ring.writeBigUInt64LE(0n, 456);
    writeU128(ring, 464, 1n << 64n);
    if (atomicLiteOnlyB) {
      ring.writeUInt16LE(0, RING_OFFSETS.completedCapModelFlags);
      ring.writeUInt16LE(CAP_MODEL_ECON_LOSS_BAND_BPS, RING_OFFSETS.econLossBandBps);
      writeU128(ring, 480, 500_000n);
      writeU128(ring, 496, 1_000_000n);
      writeU128(ring, 512, 250_000n);
      writeU128(ring, 528, 6_000n);
    } else {
      for (const offset of [480, 496, 512, 528]) writeU128(ring, offset, 1n);
    }
  }
  fixture.accounts.set(feedSnapshotPda.toBase58(), accountInfo(snapshot, MIMIR_PROGRAM_ID));
  fixture.accounts.set(findSourceRingPda(TEST_FEED_ID, 0, 1)[0].toBase58(), accountInfo(ring, MIMIR_PROGRAM_ID));
  return fixture;
}

async function buildRecurringNative(adapterType: number, mutateSnapshot?: (data: Buffer) => void, conditions?: number) {
  const fixture = recurringNativeFixture(adapterType, mutateSnapshot);
  return buildMimirLiveRefreshPlan({
    connection: fixture.connection,
    payer: Keypair.generate().publicKey,
    feedId: TEST_FEED_ID,
    registryVersion: 0,
    sourcingPlanId: TEST_PLAN_ID,
    sourcingPlanVersion: TEST_PLAN_VERSION,
    twapVersion: TEST_TWAP_VERSION,
    sourceRingVersion: 1,
    mode: "native-adapter",
    nativeAdapterRefresh: {
      adapterAccounts: buildTestTag77AdapterAccounts(adapterType),
      membershipProof,
      ...(conditions === undefined ? {} : { conditions }),
    },
    policy: { maxObservationAgeSlots: 5, maxSnapshotAgeSlots: 5, minSourceCount: 1, priceExponent: TEST_PRICE_EXPONENT },
  });
}

async function buildRecurringRingRefresh(adapterType: number) {
  const fixture = recurringNativeFixture(adapterType);
  const twap = Buffer.from(accounts.get(feedTwapPda.toBase58())!.data);
  const planData = fixture.accounts.get(sourcingPlanPda.toBase58())!.data;
  planData.subarray(PLAN_OFFSETS.planHash, PLAN_OFFSETS.planHash + 32).copy(twap, TWAP_OFFSETS.selectedPlanHash);
  planData.subarray(PLAN_OFFSETS.sourceSetHash, PLAN_OFFSETS.sourceSetHash + 32).copy(twap, TWAP_OFFSETS.correlationMaskHash);
  fixture.accounts.set(feedTwapPda.toBase58(), accountInfo(twap, MIMIR_PROGRAM_ID));
  return buildMimirLiveRefreshPlan({
    connection: fixture.connection,
    payer: Keypair.generate().publicKey,
    feedId: TEST_FEED_ID,
    registryVersion: 0,
    sourcingPlanId: TEST_PLAN_ID,
    sourcingPlanVersion: TEST_PLAN_VERSION,
    twapVersion: TEST_TWAP_VERSION,
    sourceRingVersion: 1,
    mode: "rings-and-snapshot",
    policy: { maxObservationAgeSlots: 5, maxSnapshotAgeSlots: 5, minSourceCount: 1, priceExponent: TEST_PRICE_EXPONENT },
  });
}

function writeU128(data: Buffer, offset: number, value: bigint): void {
  data.writeBigUInt64LE(value & ((1n << 64n) - 1n), offset);
  data.writeBigUInt64LE(value >> 64n, offset + 8);
}

const feedSnapshotPda = findFeedSnapshotPda(TEST_FEED_ID)[0];
const feedConfigPda = findFeedConfigPda(TEST_FEED_ID)[0];
const oracleRegistryPda = findOracleRegistryPda(0)[0];
const sourcingPlanPda = findSourcingPlanPda(
  TEST_FEED_ID,
  TEST_PLAN_ID,
  TEST_PLAN_VERSION,
)[0];
const feedTwapPda = findFeedTwapPda(TEST_FEED_ID, TEST_TWAP_VERSION)[0];
const sourceConfigPda = findSourceConfigPda(TEST_FEED_ID, 0)[0];
const sourceRingPda = findSourceRingPda(TEST_FEED_ID, 0, 1)[0];
const pool = new PublicKey(new Uint8Array(32).fill(21));
const baseVault = new PublicKey(new Uint8Array(32).fill(22));
const quoteVault = new PublicKey(new Uint8Array(32).fill(23));
const nowSec = Math.floor(Date.now() / 1_000);
const accounts = new Map<string, AccountInfo<Buffer>>([
  [
    feedSnapshotPda.toBase58(),
    accountInfo(
      buildTestSnapshotHeader((data) => {
        const delta = (TEST_TWAP_PRICE_X64 * 15n + 9_999n) / 10_000n;
        writeU128(data, OFFSETS.priceLowerX64, TEST_TWAP_PRICE_X64 - delta);
        writeU128(data, OFFSETS.priceUpperX64, TEST_TWAP_PRICE_X64 + delta);
        data.writeBigUInt64LE(1n, OFFSETS.sourceMask);
        data[OFFSETS.sourceCount] = 1;
        data[OFFSETS.venueCount] = 1;
        data[OFFSETS.correlationGroupCount] = 1;
        writeU128(data, OFFSETS.attackerSetEconLossFloorNative, 250_000n);
        writeU128(data, OFFSETS.attackerSetCapitalRequiredFloorNative, 6_000n);
        writeU128(data, OFFSETS.attackerSetFeeLossFloorMirror, 250_000n);
        writeU128(
          data,
          OFFSETS.bandCapitalNotional,
          6_000n * 10_000n / BigInt(CAP_MODEL_ECON_LOSS_BAND_BPS) / 6n,
        );
        data[OFFSETS.attackerSetSourceCount] = 1;
        data[OFFSETS.effectiveSourceCount] = 1;
        data.writeBigUInt64LE(1n, OFFSETS.attackerSourceMask);
      }),
      MIMIR_PROGRAM_ID,
    ),
  ],
  [feedConfigPda.toBase58(), accountInfo(toTestFeedConfigV1(buildTestFeedConfigHeader((data) => {
    data[CONFIG_OFFSETS.minSourceCount] = 1;
    data[CONFIG_OFFSETS.minVenueCount] = 1;
    data[CONFIG_OFFSETS.minCorrelationGroupCount] = 1;
  })), MIMIR_PROGRAM_ID)],
  [oracleRegistryPda.toBase58(), accountInfo(buildTestOracleRegistryHeader(), MIMIR_PROGRAM_ID)],
  [sourcingPlanPda.toBase58(), accountInfo(buildTestSourcingPlanHeader((data) => {
    data[PLAN_OFFSETS.minSources] = 1;
    data[PLAN_OFFSETS.minVenues] = 1;
    data[PLAN_OFFSETS.minCorrelationGroups] = 1;
  }), MIMIR_PROGRAM_ID)],
  [
    feedTwapPda.toBase58(),
    accountInfo(
      buildTestFeedTwapStateHeader((data) => {
        data.writeBigUInt64LE(1n, TWAP_OFFSETS.sourceMask);
        Buffer.alloc(32, 12).copy(data, TWAP_OFFSETS.correlationMaskHash);
        writeU128(
          data,
          TWAP_OFFSETS.attackerSetEconLossFloorWindowNative,
          250_000n,
        );
        writeU128(
          data,
          TWAP_OFFSETS.attackerSetCapitalRequiredFloorWindowNative,
          6_000n,
        );
        data.writeUInt16LE(5_000, TWAP_OFFSETS.attackerSetWeightBps);
        data[TWAP_OFFSETS.attackerSetSourceCount] = 1;
        data[TWAP_OFFSETS.effectiveSourceCount] = 1;
        data.writeBigUInt64LE(1n, TWAP_OFFSETS.attackerSourceMask);
        data[TWAP_OFFSETS.sourceTableCount] = 1;
        data.writeUInt16LE(
          5_000,
          TWAP_OFFSETS.sourceTable + SOURCE_CAP_ENTRY_OFFSETS.weightBps,
        );
        data.fill(
          0,
          TWAP_OFFSETS.sourceTable + CAP_MODEL_SOURCE_ENTRY_LEN,
          TWAP_OFFSETS.sourceTable + 2 * CAP_MODEL_SOURCE_ENTRY_LEN,
        );
      }),
      MIMIR_PROGRAM_ID,
    ),
  ],
  [
    sourceConfigPda.toBase58(),
    accountInfo(
      buildTestCpmmSourceConfigHeader(0, (data) => {
        pool.toBuffer().copy(data, SOURCE_OFFSETS.poolOrMarket);
        baseVault.toBuffer().copy(data, SOURCE_OFFSETS.baseVault);
        quoteVault.toBuffer().copy(data, SOURCE_OFFSETS.quoteVault);
      }),
      MIMIR_PROGRAM_ID,
    ),
  ],
  [sourceRingPda.toBase58(), accountInfo(toTestSourceRingV1(buildTestSourceObservationRingHeader(0, (data) => {
    data[RING_OFFSETS.adapterType] = SourceAdapterType.RaydiumCpmm;
  })), MIMIR_PROGRAM_ID)],
]);

function cloneAccounts(): Map<string, AccountInfo<Buffer>> {
  return new Map(
    [...accounts].map(([address, account]) => [
      address,
      accountInfo(Buffer.from(account.data), new PublicKey(account.owner.toBytes())),
    ]),
  );
}

async function buildStalePriorPlan(args: {
  mode: "rings-and-snapshot";
  revisionBehavior: "advance" | "current";
  staleSelectedAuthority?: boolean;
  futureSnapshotSlot?: boolean;
  futureSnapshotTime?: boolean;
  nativeOpeningMode?: string;
}) {
  const testAccounts = cloneAccounts();
  const clockSlot = 200n;
  const clockUnixTs = BigInt(nowSec);
  if (args.mode === "rings-and-snapshot") {
    testAccounts.set(
      sourceRingPda.toBase58(),
      accountInfo(
        toTestSourceRingV1(buildTestSourceObservationRingHeader(0, (data) => {
          const selectedSlot = args.staleSelectedAuthority ? TEST_SNAPSHOT_SLOT : clockSlot;
          data.writeBigUInt64LE(selectedSlot, RING_OFFSETS.newestSlot);
          data.writeBigUInt64LE(selectedSlot - 4n, RING_OFFSETS.oldestSlot);
          data.writeBigUInt64LE(selectedSlot, RING_OFFSETS.lastActivitySlot);
          data[RING_OFFSETS.adapterType] = SourceAdapterType.RaydiumCpmm;
        })),
        MIMIR_PROGRAM_ID,
      ),
    );
  }
  if (args.futureSnapshotSlot || args.futureSnapshotTime) {
    testAccounts.set(
      feedSnapshotPda.toBase58(),
      accountInfo(
        buildTestSnapshotHeader((data) => {
          data.writeBigUInt64LE(1n, OFFSETS.sourceMask);
          data[OFFSETS.sourceCount] = 1;
          data[OFFSETS.venueCount] = 1;
          data[OFFSETS.correlationGroupCount] = 1;
          writeU128(data, OFFSETS.attackerSetEconLossFloorNative, 250_000n);
          writeU128(data, OFFSETS.attackerSetCapitalRequiredFloorNative, 6_000n);
          writeU128(data, OFFSETS.attackerSetFeeLossFloorMirror, 250_000n);
          writeU128(
            data,
            OFFSETS.bandCapitalNotional,
            6_000n * 10_000n / BigInt(CAP_MODEL_ECON_LOSS_BAND_BPS) / 6n,
          );
          data[OFFSETS.attackerSetSourceCount] = 1;
          data[OFFSETS.effectiveSourceCount] = 1;
          data.writeBigUInt64LE(1n, OFFSETS.attackerSourceMask);
          if (args.futureSnapshotSlot) {
            data.writeBigUInt64LE(clockSlot + 1n, OFFSETS.snapshotSlot);
          }
          if (args.futureSnapshotTime) {
            data.writeBigInt64LE(clockUnixTs + 1n, OFFSETS.snapshotUnixTs);
          }
        }),
        MIMIR_PROGRAM_ID,
      ),
    );
  }
  return buildMimirLiveRefreshPlan({
    ...(args.nativeOpeningMode === undefined ? {} : { nativeOpeningMode: args.nativeOpeningMode as "prepared" }),
    connection: {
      async getMultipleAccountsInfo(pubkeys: readonly PublicKey[]) {
        return pubkeys.map((pubkey) => testAccounts.get(pubkey.toBase58()) ?? null);
      },
      async getSlot() {
        return Number(clockSlot);
      },
      async getBlockTime() {
        return Number(clockUnixTs);
      },
    },
    payer: Keypair.generate().publicKey,
    feedId: TEST_FEED_ID,
    registryVersion: 0,
    sourcingPlanId: TEST_PLAN_ID,
    sourcingPlanVersion: TEST_PLAN_VERSION,
    twapVersion: TEST_TWAP_VERSION,
    sourceRingVersion: 1,
    mode: args.mode,
    revisionBehavior: args.revisionBehavior,
    clock: { slot: clockSlot, unixTs: clockUnixTs },
    policy: {
      maxObservationAgeSlots: 5,
      maxSnapshotAgeSlots: 5,
      minSourceCount: 1,
      priceExponent: TEST_PRICE_EXPONENT,
      nativeWindowSecs: 120n,
      maxNativeLastUpdateAgeSecs: 300n,
    },
  });
}

const gmaRequests: PublicKey[][] = [];
let getSlotCalls = 0;
let getBlockTimeCalls = 0;
const plan = await buildMimirLiveRefreshPlan({
  connection: {
    async getMultipleAccountsInfo(pubkeys: readonly PublicKey[]) {
      gmaRequests.push([...pubkeys]);
      return pubkeys.map((pubkey) => accounts.get(pubkey.toBase58()) ?? null);
    },
    async getSlot(commitment) {
      assert.equal(commitment, "processed");
      getSlotCalls += 1;
      return Number(TEST_SNAPSHOT_SLOT);
    },
    async getBlockTime(slot) {
      assert.equal(slot, Number(TEST_SNAPSHOT_SLOT));
      getBlockTimeCalls += 1;
      throw new Error("Block not available");
    },
  },
  payer: Keypair.generate().publicKey,
  feedId: TEST_FEED_ID,
  registryVersion: 0,
  sourcingPlanId: TEST_PLAN_ID,
  sourcingPlanVersion: TEST_PLAN_VERSION,
  twapVersion: TEST_TWAP_VERSION,
  sourceRingVersion: 1,
  mode: "rings-and-snapshot",
  policy: {
    maxObservationAgeSlots: 5,
    maxSnapshotAgeSlots: 5,
    minSourceCount: 1,
    priceExponent: TEST_PRICE_EXPONENT,
    nativeWindowSecs: 120n,
    maxNativeLastUpdateAgeSecs: 300n,
  },
});

assert.deepEqual(gmaRequests.map((request) => request.length), [5, 2]);
assert.equal(getSlotCalls, 1);
assert.equal(getBlockTimeCalls, 1);
assert.deepEqual(plan.instructionRoles, ["rings-and-snapshot"]);
assert.equal(plan.instructions.length, 1);
assert.equal(plan.instructions[0]!.data[0], 60);
assert.equal(plan.liveBeforeBuild.clockSlot, TEST_SNAPSHOT_SLOT);
assert.ok(plan.liveBeforeBuild.clockUnixTs >= BigInt(nowSec));

const ordinaryCommitments: unknown[] = [];
let ordinaryGetSlotCalls = 0;
let ordinaryGetBlockTimeCalls = 0;
await buildMimirLiveRefreshPlan({
  connection: {
    async getMultipleAccountsInfo(pubkeys: readonly PublicKey[], commitment: unknown) {
      ordinaryCommitments.push(commitment);
      return pubkeys.map((pubkey) => accounts.get(pubkey.toBase58()) ?? null);
    },
    async getSlot() { ordinaryGetSlotCalls += 1; throw new Error("injected Clock must avoid getSlot"); },
    async getBlockTime() { ordinaryGetBlockTimeCalls += 1; throw new Error("injected Clock must avoid getBlockTime"); },
  },
  payer: Keypair.generate().publicKey,
  feedId: TEST_FEED_ID,
  registryVersion: 0,
  sourcingPlanId: TEST_PLAN_ID,
  sourcingPlanVersion: TEST_PLAN_VERSION,
  twapVersion: TEST_TWAP_VERSION,
  sourceRingVersion: 1,
  mode: "rings-and-snapshot",
  commitment: "confirmed",
  clock: { slot: TEST_SNAPSHOT_SLOT, unixTs: BigInt(nowSec) },
  policy: { maxObservationAgeSlots: 5, maxSnapshotAgeSlots: 5, minSourceCount: 1,
    priceExponent: TEST_PRICE_EXPONENT, nativeWindowSecs: 120n, maxNativeLastUpdateAgeSecs: 300n },
});
assert.ok(ordinaryCommitments.length > 0);
assert.ok(ordinaryCommitments.every((commitment) => commitment === "confirmed"));
assert.equal(ordinaryGetSlotCalls, 0);
assert.equal(ordinaryGetBlockTimeCalls, 0);

for (const [pda, legacy, label] of [
  [feedConfigPda, buildTestFeedConfigHeader(), "Core\\[1\\]"],
  [sourceRingPda, buildTestSourceObservationRingHeader(0, (data) => { data[RING_OFFSETS.adapterType] = SourceAdapterType.RaydiumCpmm; }), "SourceRing\\[0\\]"],
] as const) {
  const legacyAccounts = cloneAccounts();
  legacyAccounts.set(pda.toBase58(), accountInfo(legacy, MIMIR_PROGRAM_ID));
  await assert.rejects(buildMimirLiveRefreshPlan({
    connection: { async getMultipleAccountsInfo(pubkeys: readonly PublicKey[]) {
      return pubkeys.map((pubkey) => legacyAccounts.get(pubkey.toBase58()) ?? null);
    }, async getSlot() { return Number(TEST_SNAPSHOT_SLOT); }, async getBlockTime() { return nowSec; } },
    payer: Keypair.generate().publicKey, feedId: TEST_FEED_ID, registryVersion: 0, sourcingPlanId: TEST_PLAN_ID,
    sourcingPlanVersion: TEST_PLAN_VERSION, twapVersion: TEST_TWAP_VERSION, sourceRingVersion: 1, mode: "rings-and-snapshot",
    clock: { slot: TEST_SNAPSHOT_SLOT, unixTs: BigInt(nowSec) },
    policy: { maxObservationAgeSlots: 5, maxSnapshotAgeSlots: 5, minSourceCount: 1,
      priceExponent: TEST_PRICE_EXPONENT, nativeWindowSecs: 120n, maxNativeLastUpdateAgeSecs: 300n },
  }), new RegExp(`${label}.*length mismatch`));
}

const originalFeed = Buffer.from(plan.feedId);
const originalProgram = plan.instructions[0]!.programId.toBase58();
const captureA = captureAuthenticatedMimirLiveRefreshPlan(plan);
assert.equal(captureA.authorityVersion, 1);
assert.equal(captureA.native, null);
assert.throws(
  () => captureAuthenticatedMimirLiveRefreshPlan({ ...plan } as never),
  /UnauthenticatedMimirLiveRefreshPlan/,
);
assert.throws(
  () => captureAuthenticatedMimirLiveRefreshPlan(new Proxy(plan, {}) as never),
  /UnauthenticatedMimirLiveRefreshPlan/,
);
assert.throws(() => captureAuthenticatedMimirLiveRefreshPlan({
  scope: "mimir-damm-onlyb-stored-read-v1", authority: "advisory", qualification: "action-preflight-required",
} as never), /UnauthenticatedMimirLiveRefreshPlan/);

{
  const emptyAccount = {
    address: new PublicKey(Buffer.alloc(32, 91)), owner: MIMIR_PROGRAM_ID, executable: false, data: new Uint8Array(),
  };
  await assert.rejects(inspectMimirDammOnlyBStoredReadV1({
    profile: resolveMimirProgramProfile({ cluster: "mainnet", programId: MIMIR_PROGRAM_ID }),
    expectedFeedId: TEST_FEED_ID, contextSlot: 1n,
    clock: { ...emptyAccount, address: new PublicKey(Buffer.alloc(32, 92)), data: new Uint8Array(40) },
    registry: emptyAccount, feedConfig: emptyAccount, sourcingPlan: emptyAccount, feedTwap: emptyAccount,
    feedSnapshot: emptyAccount, sourceConfig: emptyAccount, sourceRing: emptyAccount,
    sourceTemporalModule: emptyAccount, sourceProgram: emptyAccount, sourceProgramData: emptyAccount,
    pool: emptyAccount, baseMint: emptyAccount, quoteMint: emptyAccount, baseVault: emptyAccount, quoteVault: emptyAccount,
  }), /InvalidMimirDammOnlyBStoredReadV1/);
}
plan.feedId.fill(0);
plan.instructions[0]!.data.fill(0);
(plan.instructions[0]!.programId as PublicKey & { _bn: unknown })._bn =
  (Keypair.generate().publicKey as PublicKey & { _bn: unknown })._bn;
captureA.feedId.fill(1);
captureA.instructions[0]!.data.fill(1);
const captureB = captureAuthenticatedMimirLiveRefreshPlan(plan);
assert.deepEqual(captureB.feedId, originalFeed);
assert.equal(captureB.instructions[0]!.programId.toBase58(), originalProgram);
assert.notEqual(captureB.instructions[0]!.data[0], 0);

const mode = "rings-and-snapshot" as const;
const advanced = await buildStalePriorPlan({ mode, revisionBehavior: "advance" });
assert.equal(advanced.proof.revisionBehavior, "advance", `${mode} advance`);
assert.deepEqual(advanced.instructionRoles, ["rings-and-snapshot"], `${mode} exact advance sequence`);
assert.deepEqual(advanced.expected, {
  expectedPrevTwapRevision: 1n,
  expectedNewTwapRevision: 2n,
  expectedPrevSnapshotRevision: 1n,
  expectedNewSnapshotRevision: 2n,
});
assert.deepEqual((await buildStalePriorPlan({ mode, revisionBehavior: "advance", nativeOpeningMode: "prepared" })).instructionRoles, ["rings-and-snapshot"]);
for (const [nativeOpeningMode, reason] of [["execution", "requires-mixed-bounded-envelope"], ["bogus", "unknown-mode"]] as const)
  await assert.rejects(buildStalePriorPlan({ mode, revisionBehavior: "advance", nativeOpeningMode }),
    (error: any) => error?.code === "MimirExecutionOpeningUnsupported" && error.details.stage === "request" && error.details.reason === reason);
await assert.rejects(
  buildStalePriorPlan({ mode, revisionBehavior: "current" }),
  /StaleSnapshot|StaleSourceActivity/,
  `${mode} current rejects stale prior state`,
);
await assert.rejects(
  buildStalePriorPlan({ mode, revisionBehavior: "advance", staleSelectedAuthority: true }),
  /StaleSourceActivity/,
  `${mode} advance rejects stale selected authority`,
);
await assert.rejects(
  buildStalePriorPlan({
    mode: "rings-and-snapshot",
    revisionBehavior: "advance",
    futureSnapshotSlot: true,
  }),
  /MimirLiveRefreshFuturePriorState/,
  "advance rejects a future prior slot",
);
await assert.rejects(
  buildStalePriorPlan({
    mode: "rings-and-snapshot",
    revisionBehavior: "advance",
    futureSnapshotTime: true,
  }),
  /MimirLiveRefreshFuturePriorState/,
  "advance rejects a future prior time",
);

const membershipProof = {
  sourceSetSiblings: [1, 2, 3].map((value) => Buffer.alloc(32, value)),
  accountsSiblings: [4, 5, 6].map((value) => Buffer.alloc(32, value)),
};
for (const adapterType of [0, 1, 2, 3, 4, 6, 7]) {
  const adapterAccounts = buildTestTag77AdapterAccounts(adapterType);
  const instruction = createRefreshSourceRingV1Instruction({
    payer: Keypair.generate().publicKey,
    sourceRing: sourceRingPda,
    sourceConfig: sourceConfigPda,
    feedConfig: feedConfigPda,
    sourcingPlan: sourcingPlanPda,
    registry: oracleRegistryPda,
    adapterType, adapterVersion: 0,
    adapterAccounts,
    refresh: {
      feedId: TEST_FEED_ID,
      sourceIndex: 0,
      ringVersion: TEST_RING_VERSION,
      minSlotGap: 0,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 1n,
      expectedPlanHash: Buffer.alloc(32, 2),
    },
    membershipProof,
  });
  assert.equal(instruction.keys[5]!.pubkey.equals(oracleRegistryPda), true);
  assert.deepEqual(
    instruction.keys.slice(6, adapterType === 4 || adapterType === 6 ? -4 : -1).map((meta) => meta.pubkey.toBase58()),
    adapterAccounts.map((pubkey) => pubkey.toBase58()),
  );
}
for (const adapterType of [5, 8]) {
  assert.throws(() => createRefreshSourceRingV1Instruction({
    payer: Keypair.generate().publicKey,
    sourceRing: sourceRingPda,
    sourceConfig: sourceConfigPda,
    feedConfig: feedConfigPda,
    sourcingPlan: sourcingPlanPda,
    registry: oracleRegistryPda,
    adapterType, adapterVersion: 0,
    adapterAccounts: [],
    refresh: {
      feedId: TEST_FEED_ID, sourceIndex: 0, ringVersion: TEST_RING_VERSION, minSlotGap: 0,
      expectedSourceConfigRevision: 1n, expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: 1n, expectedPlanHash: Buffer.alloc(32, 2),
    },
    membershipProof,
  }), /UnsupportedSourceAdapterType/);
}
for (const adapterType of [SourceAdapterType.RaydiumAmmV4, SourceAdapterType.PumpSwap]) {
  const nativeFixture = initialFixture(1, adapterType);
  const nativeAccounts = nativeFixture.accounts;
  const payer = Keypair.generate().publicKey;
  const adapterAccounts = buildTestTag77AdapterAccounts(adapterType);
  const nativeMembershipProof = {
    sourceSetSiblings: membershipProof.sourceSetSiblings.map((sibling) => Buffer.from(sibling)),
    accountsSiblings: membershipProof.accountsSiblings.map((sibling) => Buffer.from(sibling)),
  };
  const originalAdapterAccounts = adapterAccounts.map((pubkey) => pubkey.toBase58());
  const originalProof = Buffer.concat([
    ...nativeMembershipProof.sourceSetSiblings,
    ...nativeMembershipProof.accountsSiblings,
  ]);
  let releaseGma!: () => void;
  const gmaGate = new Promise<void>((resolve) => { releaseGma = resolve; });
  const nativePlanPromise = buildMimirLiveRefreshPlan({
    connection: {
      async getMultipleAccountsInfo(pubkeys: readonly PublicKey[]) {
        await gmaGate;
        return pubkeys.map((pubkey) => nativeAccounts.get(pubkey.toBase58()) ?? null);
      },
      async getSlot() { return 123_456; },
      async getBlockTime() { return nowSec; },
    },
    payer,
    feedId: TEST_FEED_ID,
    registryVersion: 0,
    sourcingPlanId: TEST_PLAN_ID,
    sourcingPlanVersion: TEST_PLAN_VERSION,
    twapVersion: TEST_TWAP_VERSION,
    sourceRingVersion: PLAN_CANONICAL_RING_VERSION_MERKLE_V1,
    mode: "native-adapter",
    initialSourceIndices: [0],
    nativeAdapterRefresh: { adapterAccounts, membershipProof: nativeMembershipProof },
    policy: {
      maxObservationAgeSlots: 5,
      maxSnapshotAgeSlots: 5,
      minSourceCount: 1,
      priceExponent: TEST_PRICE_EXPONENT,
    },
  });
  adapterAccounts[0] = Keypair.generate().publicKey;
  nativeMembershipProof.sourceSetSiblings[0]!.fill(9);
  nativeMembershipProof.accountsSiblings[0]!.fill(9);
  releaseGma();
  const nativePlan = await nativePlanPromise;
  assert.deepEqual(nativePlan.instructionRoles, [
    adapterType === SourceAdapterType.RaydiumAmmV4
      ? "native-raydium-amm-v4"
      : "native-pumpswap",
    "atomic-lite-spot-snapshot",
  ]);
  assert.equal(nativePlan.instructions[1]!.data[0], 82);
  assert.equal(nativePlan.bridge, null);
  assert.equal(nativePlan.semantics, "spot-snapshot");
  assert.equal(nativePlan.initialization, "initial-snapshot");
  assert.deepEqual(nativePlan.expected, {
    expectedCurrentTwapRevision: 0n,
    expectedPrevSnapshotRevision: 0n,
    expectedNewSnapshotRevision: 1n,
  });
  const refresh = nativePlan.instructions[0]!;
  assert.equal(refresh.data[0], 77);
  assert.equal(refresh.data.readUInt16LE(36), 1);
  assert.equal(refresh.keys[5]!.pubkey.equals(oracleRegistryPda), true);
  assert.deepEqual(
    refresh.keys.slice(6, -4).map((meta) => meta.pubkey.toBase58()),
    originalAdapterAccounts,
  );
  assert.deepEqual(refresh.data.subarray(-originalProof.length), originalProof);
  if (adapterType === SourceAdapterType.PumpSwap) {
    assert.equal(refresh.keys[11]!.pubkey.equals(PUMPSWAP_GLOBAL_CONFIG), true);
    assert.equal(refresh.keys[12]!.pubkey.equals(PUMPSWAP_FEE_CONFIG), true);
  }
  const transaction = await compileMimirBetaTransactionV1({
    feePayer: address(payer.toBase58()),
    recentBlockhash: "11111111111111111111111111111111",
    lastValidBlockHeight: 1n,
    instructions: nativePlan.instructions.map((instruction) => ({
      programAddress: address(instruction.programId.toBase58()),
      accounts: instruction.keys.map((meta) => ({
        address: address(meta.pubkey.toBase58()),
        isSigner: meta.isSigner,
        isWritable: meta.isWritable,
      })),
      data: Uint8Array.from(instruction.data),
    })),
  });
  assert.equal(transaction.messageVersion, 1);
  assert.equal(transaction.serializedTransaction[0], 0x81);
  assert.equal(transaction.packet.instructionCount, 2);
  assert.equal(transaction.packet.config.computeUnitLimit, 1_400_000);
  assert.equal(transaction.packet.fitsPacketLimit, true);
  assert.ok(transaction.packet.serializedTransactionBytes <= 4_096);
  assert.deepEqual(
    {
      message: transaction.packet.serializedMessageBytes,
      transaction: transaction.packet.serializedTransactionBytes,
      accounts: transaction.packet.accountCount,
    },
    adapterType === SourceAdapterType.RaydiumAmmV4
      ? { message: 1_042, transaction: 1_106, accounts: 18 }
      : { message: 1_075, transaction: 1_139, accounts: 19 },
  );
}

const extendedDammRefresh = await buildRecurringRingRefresh(SourceAdapterType.MeteoraDammV2);
assert.equal(extendedDammRefresh.proof.mode, "rings-and-snapshot");
assert.deepEqual(extendedDammRefresh.instructionRoles, ["rings-and-snapshot"]);
const parsedExtendedDammRing = extendedDammRefresh.liveBeforeBuild.sourceRings[0]!;
assert.equal("windowFlags" in parsedExtendedDammRing ? parsedExtendedDammRing.windowFlags : null, 1);
const dammV1RingPda = findSourceRingPda(TEST_FEED_ID, 0, 1)[0];
assert.equal(extendedDammRefresh.instructions[0]!.keys[6]!.pubkey.equals(dammV1RingPda), true);
const invalidatedDammSpotRefresh = await buildRecurringRingRefresh(SourceAdapterType.MeteoraDammV2);
assert.equal(invalidatedDammSpotRefresh.proof.mode, "rings-and-snapshot");
{
  const fixture = recurringNativeFixture(SourceAdapterType.MeteoraDammV2);
  const ringAddress = findSourceRingPda(TEST_FEED_ID, 0, 1)[0].toBase58();
  const ring = Uint8Array.from(fixture.accounts.get(ringAddress)!.data);
  const module = Buffer.alloc(SOURCE_TEMPORAL_MODULE_V1_LEN);
  module.set(SOURCE_TEMPORAL_MAGIC);
  module.writeUInt16LE(SOURCE_TEMPORAL_ABI_VERSION, 4);
  module.writeUInt16LE(SOURCE_TEMPORAL_MODULE_V1_LEN, 6);
  const o = SOURCE_RING_DAMM_ONLYB_V1, time = 1_700_000_000n;
  const view = new DataView(ring.buffer, ring.byteOffset, ring.byteLength);
  view.setBigUint64(RING_OFFSETS.oldestSlot, 800n, true);
  view.setBigUint64(RING_OFFSETS.newestSlot, 800n, true);
  view.setBigUint64(RING_OFFSETS.completedEndSlot, 800n, true);
  module.writeBigUint64LE(800n, 8);
  module.writeUInt16LE(o.proofKind, o.proofKindOffset);
  module.fill(1, o.contextHashOffset, o.lastObservationUnixTsOffset);
  module.writeBigInt64LE(time, o.lastObservationUnixTsOffset);
  module.writeBigUint64LE(500n, o.anchorOffset);
  module.writeBigInt64LE(time - 120n, o.anchorOffset + 8);
  module.writeBigUint64LE(1n, o.anchorOffset + 24);
  module.writeBigUint64LE(1n, o.anchorOffset + 56);
  module.writeBigUint64LE(650n, o.pendingAnchorOffset);
  module.writeBigInt64LE(time - 60n, o.pendingAnchorOffset + 8);
  module.writeBigUint64LE(1n, o.pendingAnchorOffset + 24);
  module.writeBigUint64LE(1n, o.pendingAnchorOffset + 56);
  module.writeBigUint64LE(800n, o.endSlotOffset);
  module.writeBigInt64LE(time, o.endUnixTsOffset);
  module.writeBigUint64LE(1n, o.lowerX64Offset + 8);
  module.writeBigUint64LE(1n, o.upperX64Offset + 8);
  module.writeUInt16LE(o.presenceA | o.presenceB | o.presenceQ, o.flagsOffset);
  const tail = decodeMimirBrowserSourceTemporalModuleV1(module,
    decodeSourceObservationRingV1Header(ring)).dammOnlyBTail;
  assert.ok(tail);
  assert.equal(tail.publication?.revision, 800n);
  assert.equal(tail.anchor.lpBCumulative, 0n);
  assert.equal(tail.anchor.protocolBCumulative, 0n);
  assert.ok(tail.pendingAnchor);
}
const damm544Refresh = await buildRecurringRingRefresh(SourceAdapterType.MeteoraDammV2);
assert.equal(damm544Refresh.proof.mode, "rings-and-snapshot");
assert.equal(damm544Refresh.instructions[0]!.keys[6]!.pubkey.equals(dammV1RingPda), true);
const committedDammWarmup = new MimirDammOnlyBIntervalUnavailableError({ feedId: Uint8Array.of(7),
  reason: "warming", remainingWarmupSeconds: 45n,
});
assert.equal(committedDammWarmup.refreshOnlyInstructions.length, 0);
assert.match(committedDammWarmup.message, /Wait 45 chain seconds, then refetch/);
assert.doesNotMatch(committedDammWarmup.message, /commit/i);
const simulatedDammWarmup = new MimirDammOnlyBIntervalUnavailableError({ feedId: Uint8Array.of(7),
  reason: "warming", refreshOnlyInstructions: [damm544Refresh.instructions[0]!],
});
assert.equal(simulatedDammWarmup.refreshOnlyInstructions.length, 1);
assert.match(simulatedDammWarmup.message, /anchor exists only in this simulation; commit the refresh, then refetch/);
const instructionlessDammWarmup = new MimirDammOnlyBIntervalUnavailableError({ feedId: Uint8Array.of(7), reason: "warming" });
assert.equal(instructionlessDammWarmup.refreshOnlyInstructions.length, 0);
assert.doesNotMatch(instructionlessDammWarmup.message, /commit/i);

function initialFixture(sourceCount: number, nativeAdapterType?: number,
  sourceOverrides?: (index: number, data: Buffer) => void, identityAsset?: PublicKey) {
  const adapterType = nativeAdapterType ?? SourceAdapterType.RaydiumCpmm;
  const sourceConfigs = Array.from({ length: sourceCount }, (_, index) =>
    buildTestSourceConfigHeader(index, (data) => {
      data[SOURCE_OFFSETS.adapterType] = adapterType;
      sourceOverrides?.(index, data);
    }),
  );
  const root = computeLifecycleSourceSetRoot(
    TEST_FEED_ID,
    sourceConfigs.map((data) => decodeSourceConfigHeader(data)),
  );
  const configV0 = buildTestFeedConfigHeader((data) => {
    data[CONFIG_OFFSETS.minSourceCount] = sourceCount;
    data[CONFIG_OFFSETS.minVenueCount] = sourceCount;
    data[CONFIG_OFFSETS.minCorrelationGroupCount] = sourceCount;
    root.copy(data, CONFIG_OFFSETS.sourceSetHash);
    sourcingPlanPda.toBuffer().copy(data, CONFIG_OFFSETS.defaultSourcingPlan);
  });
  const config = toTestFeedConfigV1(configV0, identityAsset?.toBuffer());
  const planData = buildTestSourcingPlanHeader((data) => {
    data[PLAN_OFFSETS.minSources] = sourceCount;
    data[PLAN_OFFSETS.minVenues] = sourceCount;
    data[PLAN_OFFSETS.minCorrelationGroups] = sourceCount;
    root.copy(data, PLAN_OFFSETS.sourceSetHash);
    data[PLAN_OFFSETS.hashSchemeVersion] = PLAN_HASH_SCHEME_MERKLE_V1;
    data.writeUInt16LE(PLAN_CANONICAL_RING_VERSION_MERKLE_V1, PLAN_OFFSETS.ringVersion);
    data[PLAN_OFFSETS.accountsBindingVersion] = PLAN_ACCOUNTS_BINDING_STATIC_V1;
    data.writeBigUInt64LE(1n << BigInt(adapterType), PLAN_OFFSETS.adapterMask);
  });
  const decoded = decodeSourcingPlanHeader(planData);
  const planHash = computeLifecycleSourcingPlanHash({
    ...decoded,
    hashSchemeVersion: PLAN_HASH_SCHEME_MERKLE_V1,
    ringVersion: PLAN_CANONICAL_RING_VERSION_MERKLE_V1,
    accountsBindingVersion: PLAN_ACCOUNTS_BINDING_STATIC_V1,
  });
  planHash.copy(planData, PLAN_OFFSETS.planHash);

  const twap = Buffer.alloc(FEED_TWAP_HEADER_LEN);
  FEED_TWAP_MAGIC.copy(twap, TWAP_OFFSETS.magic);
  twap.writeUInt16LE(0, TWAP_OFFSETS.version);
  twap.writeUInt16LE(FEED_TWAP_HEADER_LEN, TWAP_OFFSETS.headerLen);
  TEST_FEED_ID.copy(twap, TWAP_OFFSETS.feedId);
  twap.writeUInt16LE(TEST_TWAP_VERSION, TWAP_OFFSETS.twapVersion);
  twap[TWAP_OFFSETS.status] = 2;
  planHash.copy(twap, TWAP_OFFSETS.selectedPlanHash);
  twap.writeBigUInt64LE(1n, TWAP_OFFSETS.sourceSetRevision);
  twap[TWAP_OFFSETS.bump] = findFeedTwapPda(TEST_FEED_ID, TEST_TWAP_VERSION)[1];

  const snapshot = Buffer.alloc(FEED_SNAPSHOT_MIN_HEADER_LEN);
  FEED_SNAPSHOT_MAGIC.copy(snapshot, OFFSETS.magic);
  snapshot.writeUInt16LE(0, OFFSETS.version);
  snapshot.writeUInt16LE(FEED_SNAPSHOT_MIN_HEADER_LEN, OFFSETS.headerLen);
  TEST_FEED_ID.copy(snapshot, OFFSETS.feedId);
  feedConfigPda.toBuffer().copy(snapshot, OFFSETS.feedConfig);
  snapshot.writeBigUInt64LE(1n, OFFSETS.registryEpoch);
  snapshot.writeBigUInt64LE(1n, OFFSETS.feedConfigRevision);
  snapshot[OFFSETS.status] = 3;
  snapshot[OFFSETS.routeabilityStatus] = 5;
  snapshot[OFFSETS.riskTier] = 3;
  snapshot[OFFSETS.snapshotSource] = 0;
  snapshot[OFFSETS.freshnessProfile] = 0;
  snapshot[OFFSETS.planProfile] = decoded.profile;
  snapshot.writeInt32LE(TEST_PRICE_EXPONENT, OFFSETS.priceExponent);
  snapshot.writeUInt16LE(TEST_PLAN_ID, OFFSETS.sourcingPlanId);
  snapshot.writeUInt16LE(TEST_PLAN_VERSION, OFFSETS.sourcingPlanVersion);
  planHash.copy(snapshot, OFFSETS.sourcingPlanHash);
  Buffer.from(decoded.anchorPolicyHash).copy(snapshot, OFFSETS.anchorPolicyHash);
  Buffer.from(config.subarray(CONFIG_OFFSETS.nativeExceptionHash, CONFIG_OFFSETS.nativeExceptionHash + 32))
    .copy(snapshot, OFFSETS.nativeExceptionHash);

  const sourceRings = sourceConfigs.map((sourceConfigData, index) => {
    if (nativeAdapterType !== undefined) {
      const data = Buffer.alloc(544);
      Buffer.from("MIMIRRNG").copy(data, RING_OFFSETS.magic);
      data.writeUInt16LE(0, RING_OFFSETS.version);
      data.writeUInt16LE(544, RING_OFFSETS.headerLen);
      TEST_FEED_ID.copy(data, RING_OFFSETS.feedId);
      data[RING_OFFSETS.sourceIndex] = index;
      data[RING_OFFSETS.status] = 2;
      data.writeUInt16LE(PLAN_CANONICAL_RING_VERSION_MERKLE_V1, RING_OFFSETS.ringVersion);
      data[RING_OFFSETS.adapterType] = nativeAdapterType;
      data[RING_OFFSETS.observationKind] = 0;
      data.writeBigUInt64LE(1n, RING_OFFSETS.sourceConfigRevision);
      data.writeBigUInt64LE(1n, RING_OFFSETS.sourceSetRevision);
      findSourceConfigPda(TEST_FEED_ID, index)[0].toBuffer().copy(data, RING_OFFSETS.sourceConfig);
      sourceConfigData.subarray(SOURCE_OFFSETS.poolOrMarket, SOURCE_OFFSETS.poolOrMarket + 32)
        .copy(data, RING_OFFSETS.poolOrMarket);
      planHash.copy(data, RING_OFFSETS.selectedPlanHash);
      data[RING_OFFSETS.bump] = findSourceRingPda(TEST_FEED_ID, index, 1)[1];
      data.writeUInt16LE(sourceConfigData.readUInt16LE(SOURCE_OFFSETS.maxSourceWeightBps), RING_OFFSETS.sourceWeightBps);
      data.writeUInt16LE(sourceConfigData.readUInt16LE(SOURCE_OFFSETS.routeCorrelationGroup), RING_OFFSETS.routeCorrelationGroup);
      return data;
    }
    return toTestSourceRingV1(buildTestSourceObservationRingHeader(index, (data) => {
      data.writeUInt16LE(PLAN_CANONICAL_RING_VERSION_MERKLE_V1, RING_OFFSETS.ringVersion);
      data[RING_OFFSETS.bump] = findSourceRingPda(
        TEST_FEED_ID,
        index,
        PLAN_CANONICAL_RING_VERSION_MERKLE_V1,
      )[1];
      sourceConfigData.subarray(SOURCE_OFFSETS.adapterType, SOURCE_OFFSETS.adapterType + 1)
        .copy(data, RING_OFFSETS.adapterType);
      sourceConfigData.subarray(SOURCE_OFFSETS.poolOrMarket, SOURCE_OFFSETS.poolOrMarket + 32)
        .copy(data, RING_OFFSETS.poolOrMarket);
      data.writeUInt16LE(sourceConfigData.readUInt16LE(SOURCE_OFFSETS.maxSourceWeightBps), RING_OFFSETS.sourceWeightBps);
      data.writeUInt16LE(sourceConfigData.readUInt16LE(SOURCE_OFFSETS.routeCorrelationGroup), RING_OFFSETS.routeCorrelationGroup);
      planHash.copy(data, RING_OFFSETS.selectedPlanHash);
    }));
  });
  const initialAccounts = new Map<string, AccountInfo<Buffer>>([
    [feedSnapshotPda.toBase58(), accountInfo(snapshot, MIMIR_PROGRAM_ID)],
    [feedConfigPda.toBase58(), accountInfo(config, MIMIR_PROGRAM_ID)],
    [oracleRegistryPda.toBase58(), accountInfo(buildTestOracleRegistryHeader((data) => {
      data.writeBigUInt64LE(1n << BigInt(adapterType), REGISTRY_OFFSETS.supportedAdapterMask);
      data[REGISTRY_OFFSETS.adapterVersionMasks + adapterType * 2] = 1;
    }), MIMIR_PROGRAM_ID)],
    [sourcingPlanPda.toBase58(), accountInfo(planData, MIMIR_PROGRAM_ID)],
    [feedTwapPda.toBase58(), accountInfo(twap, MIMIR_PROGRAM_ID)],
  ]);
  sourceConfigs.forEach((data, index) => {
    initialAccounts.set(findSourceConfigPda(TEST_FEED_ID, index)[0].toBase58(), accountInfo(data, MIMIR_PROGRAM_ID));
    initialAccounts.set(findSourceRingPda(TEST_FEED_ID, index, 1)[0].toBase58(), accountInfo(sourceRings[index]!, MIMIR_PROGRAM_ID));
  });
  const requests: PublicKey[][] = [];
  return {
    accounts: initialAccounts,
    requests,
    connection: {
      async getMultipleAccountsInfo(pubkeys: readonly PublicKey[]) {
        requests.push([...pubkeys]);
        return pubkeys.map((pubkey) => initialAccounts.get(pubkey.toBase58()) ?? null);
      },
      async getMultipleAccountsInfoAndContext(pubkeys: readonly PublicKey[]) {
        requests.push([...pubkeys]);
        const clock = (await this.getAccountInfoAndContext()).value;
        return { context: { slot: 102 }, value: pubkeys.map((pubkey) => pubkey.equals(SYSVAR_CLOCK_PUBKEY) ? clock : initialAccounts.get(pubkey.toBase58()) ?? null) };
      },
      async getSlot() { return 102; },
      async getBlockTime() { return 1_700_000_000; },
      async getAccountInfoAndContext() {
        const data = Buffer.alloc(40); data.writeBigUInt64LE(102n, 0); data.writeBigInt64LE(1_700_000_000n, 32);
        return { context: { slot: 102 }, value: { owner: new PublicKey("Sysvar1111111111111111111111111111111111111"),
          executable: false, lamports: 1, data } };
      },
    },
  };
}

async function expectInitialRejected(
  fixture: ReturnType<typeof initialFixture>,
  sourceCount: number,
) {
  await assert.rejects(buildMimirLiveRefreshPlan({
    connection: fixture.connection,
    feedId: TEST_FEED_ID,
    registryVersion: 0,
    sourcingPlanId: TEST_PLAN_ID,
    sourcingPlanVersion: TEST_PLAN_VERSION,
    twapVersion: TEST_TWAP_VERSION,
    sourceRingVersion: PLAN_CANONICAL_RING_VERSION_MERKLE_V1,
    mode: "rings-and-snapshot",
    initialSourceIndices: Array.from({ length: sourceCount }, (_, index) => index),
    policy: { maxObservationAgeSlots: 5, maxSnapshotAgeSlots: 5, minSourceCount: sourceCount, priceExponent: TEST_PRICE_EXPONENT },
  }));
}

// Cold multi dispatch must capture the configured set even though the exact TWAP sentinel has mask zero.
{
  const fixture = initialFixture(5, SourceAdapterType.RaydiumCpmm);
  const requested: string[] = [];
  const connection = { ...fixture.connection,
    async getLatestBlockhash() { return { blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 1000 }; },
    async getAccountInfo(pubkey: PublicKey) {
      requested.push(pubkey.toBase58());
      return fixture.accounts.get(pubkey.toBase58()) ?? null;
    },
  };
  await assert.rejects(buildMimirExistingFeedLiveRefreshEnvelope({ connection: connection as any,
    profile: resolveMimirProgramProfile(), payer: Keypair.generate().publicKey, feeds: [{ feedId: TEST_FEED_ID }] }),
    /MimirExistingPoolAccountMissing/);
  for (let index = 0; index < 5; index += 1) {
    assert(fixture.requests.some(keys => keys.some(key => key.equals(findSourceConfigPda(TEST_FEED_ID, index)[0]))));
  }
}

// A single non-native source with the lifecycle TWAP sentinel takes the mixed multi-source route, not the active-TWAP decoder.
{
  const fixture = initialFixture(1, SourceAdapterType.MeteoraDammV2);
  const connection = { ...fixture.connection,
    async getAccountInfo(pubkey: PublicKey) { return fixture.accounts.get(pubkey.toBase58()) ?? null; } };
  await assert.rejects(buildMimirExistingFeedLiveRefreshEnvelope({ connection: connection as any,
    profile: resolveMimirProgramProfile(), payer: Keypair.generate().publicKey, feeds: [{ feedId: TEST_FEED_ID }] }),
    (error: Error) => !/InvalidTwapState/.test(error.message) && /MimirExistingPoolAccountMissing/.test(error.message));
}

{
  const { MimirStrongOnlyBUnsupportedError } = await import("../src/liveRefresh.js");
  const refused = (error: unknown) => error instanceof MimirStrongOnlyBUnsupportedError &&
    Buffer.from(error.feedId).equals(Buffer.from(TEST_FEED_ID));
  let calls = 0;
  await assert.rejects(buildMimirExistingFeedLiveRefreshEnvelope({ connection: { _rpcRequest: async () => { calls += 1; } } as never,
    profile: resolveMimirProgramProfile(), payer: Keypair.generate().publicKey,
    feeds: [{ feedId: TEST_FEED_ID, proofRequirement: "cpmm-quiet-interval-v2", strongOnlyB: true }] }), refused);
  await assert.rejects(buildMimirExistingFeedLiveRefreshEnvelope({ connection: { _rpcRequest: async () => { calls += 1; } } as never,
    profile: resolveMimirProgramProfile(), payer: Keypair.generate().publicKey, feeds: [{ feedId: TEST_FEED_ID, strongOnlyB: true }] }), refused);
  assert.equal(calls, 0);
  for (const sources of [[1, SourceAdapterType.RaydiumCpmm], [2, SourceAdapterType.MeteoraDammV2]] as const) {
    const fixture = initialFixture(sources[0], sources[1]);
    const connection = { ...fixture.connection,
      async getAccountInfo(pubkey: PublicKey) { return fixture.accounts.get(pubkey.toBase58()) ?? null; } };
    await assert.rejects(buildMimirExistingFeedLiveRefreshEnvelope({ connection: connection as any,
      profile: resolveMimirProgramProfile(), payer: Keypair.generate().publicKey,
      feeds: [{ feedId: TEST_FEED_ID, proofRequirement: "damm-onlyb-interval-v1", strongOnlyB: true }] }),
      /MimirDammOnlyBIntervalRequirementNeedsSingleDammV2Source/);
  }
}

// Composite feed ids are recognized instead of failing on the missing classic FeedConfig PDA.
{
  const profile = resolveMimirProgramProfile();
  const compositeKey = findCompositeFeedConfigPda(TEST_FEED_ID, profile.programId)[0];
  const connection = { async getMultipleAccountsInfo(pubkeys: readonly PublicKey[]) {
    return pubkeys.map(pubkey => pubkey.equals(compositeKey) ? { owner: profile.programId, executable: false, lamports: 1, data: Buffer.alloc(0) } : null);
  } };
  await assert.rejects(buildMimirExistingFeedLiveRefreshEnvelope({ connection: connection as any, profile,
    payer: Keypair.generate().publicKey, feeds: [{ feedId: TEST_FEED_ID }] }), (error: unknown) =>
    error instanceof MimirExistingFeedIsCompositeError && error.compositeConfig.equals(compositeKey) &&
    Buffer.from(error.feedId).equals(Buffer.from(TEST_FEED_ID)));
}

{
  const warming = (readyAt: (bigint | null)[]) => new MimirMixedBoundedWarmingError(Uint8Array.from(TEST_FEED_ID),
    readyAt.map((readyAtUnixTs, sourceIndex) => ({ sourceIndex, committedAnchorUnixTs: readyAtUnixTs === null ? null : readyAtUnixTs - 120n,
      readyAtUnixTs })), []);
  assert.equal(mimirWarmingRemainingSeconds(warming([1_120n, 1_150n]), 1_100n), 50n);
  assert.equal(mimirWarmingRemainingSeconds(warming([1_120n]), 1_200n), 0n);
  assert.equal(mimirWarmingRemainingSeconds(warming([1_120n, null]), 1_100n), null);
  assert.equal(mimirWarmingRemainingSeconds(new MimirMixedBoundedWarmingError(Uint8Array.from(TEST_FEED_ID),
    [{ sourceIndex: 0, committedAnchorUnixTs: null, readyAtUnixTs: 1_120n }], []), 1_100n), null);
}

{
  const T = 1_700_000_000n;
  const starts = [T - 195n, T - 300n, T - 120n];
  const waiting = starts.flatMap((start, sourceIndex) => T - start >= RAYDIUM_CLMM_NATIVE_TWAP_SELECTION_LOOKBACK_SECS ? [] :
    [{ sourceIndex, committedAnchorUnixTs: start, readyAtUnixTs: start + RAYDIUM_CLMM_NATIVE_TWAP_SELECTION_LOOKBACK_SECS }]);
  assert.deepEqual(waiting.map(source => source.sourceIndex), [2]);
  const error = new MimirMixedBoundedWarmingError(Uint8Array.from(TEST_FEED_ID), waiting, [], T);
  assert.equal(getMimirWarmingRecovery(error)?.remainingWarmupSeconds, 75n);
  assert.equal(getMimirWarmingRecovery(new MimirMixedBoundedWarmingError(Uint8Array.from(TEST_FEED_ID), waiting, [], T + 75n))
    ?.remainingWarmupSeconds, 0n);
  assert.equal(getMimirWarmingRecovery(new MimirMixedBoundedWarmingError(Uint8Array.from(TEST_FEED_ID), waiting, []))?.remainingWarmupSeconds, null);
}

for (const sourceCount of [1, 5]) {
  const fixture = initialFixture(sourceCount);
  const initial = await buildMimirLiveRefreshPlan({
    connection: fixture.connection,
    feedId: TEST_FEED_ID,
    registryVersion: 0,
    sourcingPlanId: TEST_PLAN_ID,
    sourcingPlanVersion: TEST_PLAN_VERSION,
    twapVersion: TEST_TWAP_VERSION,
    sourceRingVersion: PLAN_CANONICAL_RING_VERSION_MERKLE_V1,
    mode: "rings-and-snapshot",
    initialSourceIndices: Array.from({ length: sourceCount }, (_, index) => index),
    policy: { maxObservationAgeSlots: 5, maxSnapshotAgeSlots: 5, minSourceCount: sourceCount, priceExponent: TEST_PRICE_EXPONENT },
  });
  assert.equal(initial.initialization, "initial-source-set");
  assert.equal(initial.instructions.length, 1);
  assert.deepEqual(initial.expected, {
    expectedPrevTwapRevision: 0n,
    expectedNewTwapRevision: 1n,
    expectedPrevSnapshotRevision: 0n,
    expectedNewSnapshotRevision: 1n,
  });
  assert.equal(initial.bridge, null);
  assert.equal(initial.instructions[0].data[0], 60);
  assert.deepEqual(fixture.requests.map((request) => request.length), [5, sourceCount * 2]);
  assert.deepEqual(
    initial.instructions[0].keys.slice(5).map((key) => key.pubkey.toBase58()),
    [
      ...Array.from({ length: sourceCount }, (_, index) => findSourceConfigPda(TEST_FEED_ID, index)[0].toBase58()),
      ...Array.from({ length: sourceCount }, (_, index) => findSourceRingPda(TEST_FEED_ID, index, 1)[0].toBase58()),
    ],
  );
}

for (const adapterType of [SourceAdapterType.RaydiumAmmV4, SourceAdapterType.PumpSwap]) {
  const recurring = await buildRecurringNative(adapterType);
  assert.equal(recurring.initialization, "existing-atomic-lite");
  assert.deepEqual(recurring.instructions.map((instruction) => instruction.data[0]), [77, 82]);
  assert.deepEqual(recurring.expected, {
    expectedCurrentTwapRevision: 0n,
    expectedPrevSnapshotRevision: 1n,
    expectedNewSnapshotRevision: 2n,
  });
  assert.equal(recurring.proof.effectStatus, "planned");
  assert.equal(recurring.proof.spotObservationSlot, 102n);
  assert.equal(recurring.proof.validUntilSlot, 107n);
  const spot = recurring.instructions[1]!;
  assert.equal(spot.data.length, 92);
  assert.equal(spot.data.readUInt16LE(33), 5);
  assert.equal(spot.data.readBigUInt64LE(35), 1n);
  assert.equal(spot.data.readBigUInt64LE(43), 2n);
  assert.equal(spot.data[51], 1);
  assert.equal(spot.data.readBigUInt64LE(52), 1n);
  assert.deepEqual(spot.keys.map((meta) => [meta.pubkey.toBase58(), meta.isSigner, meta.isWritable]), [
    [feedSnapshotPda.toBase58(), false, true],
    [feedConfigPda.toBase58(), false, false],
    [oracleRegistryPda.toBase58(), false, false],
    [sourcingPlanPda.toBase58(), false, false],
    [sourceConfigPda.toBase58(), false, false],
    [findSourceRingPda(TEST_FEED_ID, 0, 1)[0].toBase58(), false, false],
  ]);
  assert.equal("sourceActivitySlot" in recurring.proof, false);
  assert.equal("expectedPrevTwapRevision" in recurring.expected, false);
  const capturedSpot = captureAuthenticatedMimirLiveRefreshPlan(recurring);
  assert.equal(capturedSpot.semantics, "spot-snapshot");
  capturedSpot.instructions[1]!.data[0] = 1;
  assert.equal(captureAuthenticatedMimirLiveRefreshPlan(recurring).instructions[1]!.data[0], 82);
  assert.throws(() => captureAuthenticatedMimirLiveRefreshPlan({ ...recurring } as never), /UnauthenticatedMimirLiveRefreshPlan/);
  assert.throws(() => captureAuthenticatedMimirLiveRefreshPlan(new Proxy(recurring, {}) as never), /UnauthenticatedMimirLiveRefreshPlan/);
  if (false) {
    // @ts-expect-error native SPOT plans never claim TWAP advancement
    recurring.expected.expectedNewTwapRevision;
    // @ts-expect-error native SPOT plans have no source activity slot
    recurring.proof.sourceActivitySlot;
    // @ts-expect-error native SPOT bridge is exactly null
    recurring.bridge.acceptedMimirTwapRevision;
  }
}

await buildRecurringNative(SourceAdapterType.RaydiumAmmV4, (data) => {
  data.writeBigUInt64LE(1n, OFFSETS.snapshotSlot);
  data.writeBigUInt64LE(1n, OFFSETS.spotSlot);
  data.writeBigUInt64LE(1n, OFFSETS.oldestSourceObservedSlot);
  data.writeBigUInt64LE(2n, OFFSETS.validUntilSlot);
});
await assert.rejects(
  buildRecurringNative(SourceAdapterType.RaydiumAmmV4, (data) => {
    data.writeBigUInt64LE(103n, OFFSETS.spotSlot);
    data.writeBigUInt64LE(103n, OFFSETS.oldestSourceObservedSlot);
  }),
  /MimirLiveNativeAdapterSpotSnapshotMismatch/,
);
const conditionedNative = await buildRecurringNative(SourceAdapterType.PumpSwap, undefined, 2);
assert.deepEqual(conditionedNative.instructions.map((ix) => ix.data[0]), [77, 83]);
assert.deepEqual(conditionedNative.instructionRoles, ["native-pumpswap", "mixed-degraded-snapshot"]);
assert.deepEqual(decodeRefreshClassicMixedBoundedSnapshotV1Data(conditionedNative.instructions[1]!.data).proofs, [{ kind: 0 }]);
const degradeSnapshot = (data: Buffer) => {
  data[OFFSETS.status] = 1; data[105] = 5; data[OFFSETS.snapshotSource] = 5;
  data.writeBigUInt64LE(data.readBigUInt64LE(116), 156); data.writeBigInt64LE(BigInt(Number.MAX_SAFE_INTEGER), 164);
  data.writeBigUInt64LE(data.readBigUInt64LE(116), 172); data.writeBigInt64LE(1n, 132);
  data.writeUInt16LE(2, 180); data[184] = 1; data[185] = 1; data[186] = 1;
  data.fill(0, 302, 334); data.fill(0, 440, 472);
};
const overDegraded = await buildRecurringNative(SourceAdapterType.PumpSwap, degradeSnapshot);
assert.equal(overDegraded.liveBeforeBuild.snapshot.status, 1);
assert.equal(overDegraded.instructions[1]!.data[0], 82);
assert.equal(overDegraded.expected.expectedPrevSnapshotRevision, (overDegraded.liveBeforeBuild.snapshot as { snapshotRevision: bigint }).snapshotRevision);
assert.equal((await buildRecurringNative(SourceAdapterType.PumpSwap, degradeSnapshot, 1)).instructions[1]!.data[0], 83);
await assert.rejects(
  buildRecurringNative(SourceAdapterType.RaydiumAmmV4, (data) => { data[OFFSETS.snapshotSource] = 0; }),
  /MimirLiveNativeAdapterSpotWouldReplaceNonAtomicLiteSnapshot/,
);
const malformedNativeSentinel = initialFixture(1, SourceAdapterType.RaydiumAmmV4);
malformedNativeSentinel.accounts.get(feedSnapshotPda.toBase58())!.data[300] = 1;
await assert.rejects(buildMimirLiveRefreshPlan({
  connection: malformedNativeSentinel.connection, payer: Keypair.generate().publicKey,
  feedId: TEST_FEED_ID, registryVersion: 0, sourcingPlanId: TEST_PLAN_ID,
  sourcingPlanVersion: TEST_PLAN_VERSION, twapVersion: TEST_TWAP_VERSION,
  sourceRingVersion: 1, mode: "native-adapter", initialSourceIndices: [0],
  nativeAdapterRefresh: { adapterAccounts: buildTestTag77AdapterAccounts(SourceAdapterType.RaydiumAmmV4), membershipProof },
  policy: { maxObservationAgeSlots: 5, maxSnapshotAgeSlots: 5, minSourceCount: 1, priceExponent: TEST_PRICE_EXPONENT },
}), /InvalidLifecycleSnapshotSentinel/);

const coldOrdinary = (mutateTwap?: (data: Buffer) => void) => {
  const fixture = recurringNativeFixture(SourceAdapterType.RaydiumCpmm);
  mutateTwap?.(fixture.accounts.get(feedTwapPda.toBase58())!.data as Buffer);
  return buildMimirLiveRefreshPlan({
    connection: fixture.connection, feedId: TEST_FEED_ID, registryVersion: 0,
    sourcingPlanId: TEST_PLAN_ID, sourcingPlanVersion: TEST_PLAN_VERSION, twapVersion: TEST_TWAP_VERSION,
    sourceRingVersion: PLAN_CANONICAL_RING_VERSION_MERKLE_V1, mode: "rings-and-snapshot",
    policy: { maxObservationAgeSlots: 5, maxSnapshotAgeSlots: 5, minSourceCount: 1, priceExponent: TEST_PRICE_EXPONENT },
  });
};
await assert.rejects(coldOrdinary(), /MimirLiveRefreshInactiveHotState/);
await assert.rejects(coldOrdinary((data) => { data[TWAP_OFFSETS.feedId] ^= 1; }), /InvalidLifecycleTwapSentinel/);
await assert.rejects(coldOrdinary((data) => { data[TWAP_OFFSETS.bump] ^= 1; }), /InvalidLifecycleTwapSentinel/);

const additiveRegistryFixture = initialFixture(1);
additiveRegistryFixture.accounts.get(oracleRegistryPda.toBase58())!.data.writeBigUInt64LE(2n, REGISTRY_OFFSETS.registryEpoch);
const additiveRegistryPlan = await buildMimirLiveRefreshPlan({
  connection: additiveRegistryFixture.connection, feedId: TEST_FEED_ID, registryVersion: 0,
  sourcingPlanId: TEST_PLAN_ID, sourcingPlanVersion: TEST_PLAN_VERSION, twapVersion: TEST_TWAP_VERSION,
  sourceRingVersion: PLAN_CANONICAL_RING_VERSION_MERKLE_V1, mode: "rings-and-snapshot", initialSourceIndices: [0],
  policy: { maxObservationAgeSlots: 5, maxSnapshotAgeSlots: 5, minSourceCount: 1, priceExponent: TEST_PRICE_EXPONENT },
});
assert.equal(additiveRegistryPlan.liveBeforeBuild.registry.registryEpoch, 2n);
assert.equal(additiveRegistryPlan.liveBeforeBuild.snapshot.registryEpoch, 1n);

for (const malformed of [[], [1], [0, 0], [0, 2], [-1], [0.5], [0, 1, 2, 3, 4, 5]]) {
  let reads = 0;
  await assert.rejects(
    buildMimirLiveRefreshPlan({
      connection: {
        async getMultipleAccountsInfo() { reads += 1; return []; },
        async getSlot() { return 0; },
        async getBlockTime() { return 0; },
      },
      feedId: TEST_FEED_ID,
      registryVersion: 0,
      sourcingPlanId: TEST_PLAN_ID,
      sourcingPlanVersion: TEST_PLAN_VERSION,
      twapVersion: TEST_TWAP_VERSION,
      mode: "rings-and-snapshot",
      initialSourceIndices: malformed,
      policy: { maxObservationAgeSlots: 5, maxSnapshotAgeSlots: 5, minSourceCount: malformed.length, priceExponent: TEST_PRICE_EXPONENT },
    }),
    /InvalidMimirInitialSourceIndices/,
  );
  assert.equal(reads, 0);
}

for (const mutate of [
  (fixture: ReturnType<typeof initialFixture>) => { fixture.accounts.get(oracleRegistryPda.toBase58())!.data.writeBigUInt64LE(0n, REGISTRY_OFFSETS.registryEpoch); },
  (fixture: ReturnType<typeof initialFixture>) => { fixture.accounts.get(oracleRegistryPda.toBase58())!.data.writeBigUInt64LE(0n, REGISTRY_OFFSETS.supportedAdapterMask); },
  (fixture: ReturnType<typeof initialFixture>) => { fixture.accounts.get(oracleRegistryPda.toBase58())!.data.writeUInt16LE(2, REGISTRY_OFFSETS.adapterVersionMasks); },
  (fixture: ReturnType<typeof initialFixture>) => { fixture.accounts.get(feedTwapPda.toBase58())!.data[300] = 1; },
  (fixture: ReturnType<typeof initialFixture>) => { fixture.accounts.get(feedSnapshotPda.toBase58())!.data[300] = 1; },
  (fixture: ReturnType<typeof initialFixture>) => { fixture.accounts.get(sourcingPlanPda.toBase58())!.data[PLAN_OFFSETS.reservedTail] = 1; },
  (fixture: ReturnType<typeof initialFixture>) => {
    fixture.accounts.get(findSourceConfigPda(TEST_FEED_ID, 0)[0].toBase58())!.data.writeUInt16LE(2, SOURCE_OFFSETS.venueGroup);
  },
  (fixture: ReturnType<typeof initialFixture>) => {
    fixture.accounts.get(findSourceConfigPda(TEST_FEED_ID, 0)[0].toBase58())!.data.writeBigUInt64LE(2n, SOURCE_OFFSETS.sourceConfigRevision);
  },
]) {
  const fixture = initialFixture(1);
  mutate(fixture);
  await expectInitialRejected(fixture, 1);
}

const wrongOrder = initialFixture(2);
const sourceZero = wrongOrder.accounts.get(findSourceConfigPda(TEST_FEED_ID, 0)[0].toBase58())!;
const sourceOne = wrongOrder.accounts.get(findSourceConfigPda(TEST_FEED_ID, 1)[0].toBase58())!;
[sourceZero.data, sourceOne.data] = [sourceOne.data, sourceZero.data];
await expectInitialRejected(wrongOrder, 2);

const missingIndices = initialFixture(1);
await assert.rejects(buildMimirLiveRefreshPlan({
  connection: missingIndices.connection,
  feedId: TEST_FEED_ID,
  registryVersion: 0,
  sourcingPlanId: TEST_PLAN_ID,
  sourcingPlanVersion: TEST_PLAN_VERSION,
  twapVersion: TEST_TWAP_VERSION,
  sourceRingVersion: PLAN_CANONICAL_RING_VERSION_MERKLE_V1,
  mode: "rings-and-snapshot",
  policy: { maxObservationAgeSlots: 5, maxSnapshotAgeSlots: 5, minSourceCount: 1, priceExponent: TEST_PRICE_EXPONENT },
}));

// Deterministic SDK logic fixture: canonical 352-byte feed identity plus a
// decoder-valid AtomicLite cap row and an unchanged T=0 lifecycle sentinel.
// It is not a producer-exported account cohort or runtime proof.
{
  const identityAsset = new PublicKey(Buffer.alloc(32, 91));
  const feedConfigTemplate = buildTestFeedConfigHeader();
  const baseMintKey = new PublicKey(feedConfigTemplate.subarray(CONFIG_OFFSETS.baseMint, CONFIG_OFFSETS.baseMint + 32));
  const quoteMintKey = new PublicKey(feedConfigTemplate.subarray(CONFIG_OFFSETS.quoteMint, CONFIG_OFFSETS.quoteMint + 32));
  const betaCapture = await makeBetaCaptureFixture("meteora-damm-v2", { seed: 44,
    baseMint: address(baseMintKey.toBase58()), quoteMint: address(quoteMintKey.toBase58()),
    baseDecimals: feedConfigTemplate[CONFIG_OFFSETS.baseDecimals]!, quoteDecimals: feedConfigTemplate[CONFIG_OFFSETS.quoteDecimals]! });
  const sourceProgram = new PublicKey(betaCapture.poolAccount.owner);
  const poolKey = new PublicKey(betaCapture.poolAccount.address);
  const baseVaultKey = new PublicKey(betaCapture.input.expectedPlan.baseVault);
  const quoteVaultKey = new PublicKey(betaCapture.input.expectedPlan.quoteVault);
  const tokenProgramKey = new PublicKey(betaCapture.creation.tokenProgramId);
  const vaultAuthorityKey = new PublicKey(betaCapture.creation.vaultAuthority);
  const onlyBRingPda = findSourceRingPda(TEST_FEED_ID, 0, 1)[0];
  const sourceTemporalModulePda = findSourceTemporalPda(TEST_FEED_ID, 0, 1)[0];
  const sourceProgramData = new PublicKey("AUh8bm2XsMfex3KjYGcM3G4uBqUNSDw6HEhWaWMYnyPH");
  const upgradeableLoader = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
  const sourceOverrides = (_index: number, data: Buffer) => {
    data[SOURCE_OFFSETS.direction] = SourceDirection.QuotePerBase;
    sourceProgram.toBuffer().copy(data, SOURCE_OFFSETS.programId);
    poolKey.toBuffer().copy(data, SOURCE_OFFSETS.poolOrMarket);
    baseVaultKey.toBuffer().copy(data, SOURCE_OFFSETS.baseVault);
    quoteVaultKey.toBuffer().copy(data, SOURCE_OFFSETS.quoteVault);
    baseMintKey.toBuffer().copy(data, SOURCE_OFFSETS.baseMint);
    quoteMintKey.toBuffer().copy(data, SOURCE_OFFSETS.quoteMint);
    tokenProgramKey.toBuffer().copy(data, SOURCE_OFFSETS.tokenProgram);
    vaultAuthorityKey.toBuffer().copy(data, SOURCE_OFFSETS.vaultAuthority);
  };
  const before = initialFixture(1, SourceAdapterType.MeteoraDammV2, sourceOverrides, identityAsset);
  const after = recurringNativeFixture(SourceAdapterType.MeteoraDammV2, undefined, sourceOverrides, identityAsset, true);
  const sourceData = before.accounts.get(sourceConfigPda.toBase58())!.data;
  const planData = before.accounts.get(sourcingPlanPda.toBase58())!.data;
  const planHash = Buffer.from(planData.subarray(PLAN_OFFSETS.planHash, PLAN_OFFSETS.planHash + 32));
  const snapshot = Buffer.from(after.accounts.get(feedSnapshotPda.toBase58())!.data);
  const sourceRing = Buffer.from(after.accounts.get(onlyBRingPda.toBase58())!.data);
  const clockSlot = 802n;
  const clockUnixTs = 1_700_000_000n;
  const poolData = Buffer.from(betaCapture.poolAccount.data);
  const poolView = new DataView(poolData.buffer, poolData.byteOffset, poolData.byteLength);
  const spotX64 = normalizedDirectQ64PriceX64(squareQ64ToX64(
    poolView.getBigUint64(456, true) | (poolView.getBigUint64(464, true) << 64n)),
  feedConfigTemplate[CONFIG_OFFSETS.baseDecimals]!, feedConfigTemplate[CONFIG_OFFSETS.quoteDecimals]!);
  const confidenceDelta = (spotX64 * 15n + 9_999n) / 10_000n;
  writeU128(snapshot, OFFSETS.priceX64, spotX64);
  writeU128(snapshot, OFFSETS.priceLowerX64, spotX64 - confidenceDelta);
  writeU128(snapshot, OFFSETS.priceUpperX64, spotX64 + confidenceDelta);
  snapshot.writeBigUInt64LE(1n, OFFSETS.snapshotRevision);
  snapshot.writeBigUInt64LE(800n, OFFSETS.snapshotSlot);
  snapshot.writeBigUInt64LE(805n, OFFSETS.validUntilSlot);
  snapshot.writeBigInt64LE(clockUnixTs, OFFSETS.snapshotUnixTs);
  snapshot.writeBigUInt64LE(800n, OFFSETS.spotSlot);
  snapshot.writeBigUInt64LE(800n, OFFSETS.oldestSourceObservedSlot);
  snapshot.writeBigUInt64LE(0n, OFFSETS.oldestSourceActivitySlot);
  for (const offset of [OFFSETS.twapShortEndSlot, OFFSETS.twapMediumEndSlot, OFFSETS.twapLongEndSlot]) {
    snapshot.writeBigUInt64LE(0n, offset);
  }
  snapshot[OFFSETS.snapshotSource] = SnapshotSource.AtomicLite;

  sourceRing[ RING_OFFSETS.status] = 0;
  sourceRing.writeUInt16LE(1, RING_OFFSETS.minSlotGap);
  sourceRing.writeBigUInt64LE(800n, RING_OFFSETS.newestSlot);
  sourceRing.writeBigUInt64LE(800n, RING_OFFSETS.oldestSlot);
  sourceRing.writeBigUInt64LE(0n, RING_OFFSETS.lastActivitySlot);
  writeU128(sourceRing, RING_OFFSETS.lastPriceX64, spotX64);
  sourceRing.writeUInt16LE(15, RING_OFFSETS.lastConfidenceBps);
  writeU128(sourceRing, RING_OFFSETS.lastDepthTo50BpsNative, 500_000n);
  writeU128(sourceRing, RING_OFFSETS.lastLiquidityNative, 1_000_000n);
  sourceRing.fill(1, RING_OFFSETS.lastObservationHash, RING_OFFSETS.lastObservationHash + 32);
  sourceRing.writeBigUInt64LE(0n, RING_OFFSETS.cumulativeSlotDelta);
  writeU128(sourceRing, RING_OFFSETS.cumulativePriceX64, 0n);
  sourceRing.writeBigUInt64LE(3_000n, RING_OFFSETS.lastFeeRatePpm);
  writeU128(sourceRing, RING_OFFSETS.lastEconLossFloorNative, 250_000n);
  writeU128(sourceRing, RING_OFFSETS.lastCapitalRequiredFloorNative, 6_000n);
  sourceRing.writeUInt16LE(CAP_MODEL_ECON_LOSS_BAND_BPS, RING_OFFSETS.econLossBandBps);
  sourceRing[ RING_OFFSETS.windowFlags] = 1;
  sourceRing.writeBigUInt64LE(800n, RING_OFFSETS.completedEndSlot);
  writeU128(sourceRing, RING_OFFSETS.completedPriceX64, spotX64);
  writeU128(sourceRing, RING_OFFSETS.completedMinDepthTo50BpsNative, 500_000n);
  writeU128(sourceRing, RING_OFFSETS.completedMinLiquidityNative, 1_000_000n);
  writeU128(sourceRing, RING_OFFSETS.completedMinEconLossFloorNative, 250_000n);
  writeU128(sourceRing, RING_OFFSETS.completedMinCapitalRequiredFloorNative, 6_000n);
  sourceRing.writeUInt16LE(0, RING_OFFSETS.completedCapModelFlags);
  const tail = SOURCE_RING_DAMM_ONLYB_V1;
  const sourceTemporalModule = Buffer.alloc(SOURCE_TEMPORAL_MODULE_V1_LEN);
  sourceTemporalModule.set(SOURCE_TEMPORAL_MAGIC);
  sourceTemporalModule.writeUInt16LE(SOURCE_TEMPORAL_ABI_VERSION, 4);
  sourceTemporalModule.writeUInt16LE(SOURCE_TEMPORAL_MODULE_V1_LEN, 6);
  sourceTemporalModule.writeBigUInt64LE(800n, 8);
  sourceTemporalModule.writeUInt16LE(tail.proofKind, tail.proofKindOffset);
  sourceTemporalModule.writeUInt16LE(tail.presenceA | tail.presenceQ, tail.flagsOffset);
  sourceTemporalModule.writeBigInt64LE(clockUnixTs, tail.lastObservationUnixTsOffset);
  sourceTemporalModule.writeBigUInt64LE(500n, tail.anchorOffset);
  sourceTemporalModule.writeBigInt64LE(clockUnixTs - 120n, tail.anchorOffset + 8);
  writeU128(sourceTemporalModule, tail.anchorOffset + 16, 1n << 64n);
  writeU128(sourceTemporalModule, tail.anchorOffset + 56, 1n);
  const intervalDelta = (spotX64 * 20n + 9_999n) / 10_000n;
  writeU128(sourceTemporalModule, tail.lowerX64Offset, spotX64 - intervalDelta);
  writeU128(sourceTemporalModule, tail.upperX64Offset, spotX64 + intervalDelta);
  sourceTemporalModule.writeBigUInt64LE(800n, tail.endSlotOffset);
  sourceTemporalModule.writeBigInt64LE(clockUnixTs, tail.endUnixTsOffset);

  const feedConfigData = before.accounts.get(feedConfigPda.toBase58())!.data;
  const le = (length: 2 | 8, value: bigint) => {
    const bytes = Buffer.alloc(length);
    if (length === 2) bytes.writeUInt16LE(Number(value)); else bytes.writeBigUInt64LE(value);
    return bytes;
  };
  const contextHash = createHash("sha256").update(Buffer.concat([
    Buffer.from("MIMIR_DAMM_ONLYB_INTERVAL_V1", "ascii"),
    Buffer.from("7c479dd7de729ada87d141e9d422a572d42df79f4cc8947a751b5f15719d94e0", "hex"),
    sourceData.subarray(SOURCE_OFFSETS.programId, SOURCE_OFFSETS.programId + 32),
    sourceData.subarray(SOURCE_OFFSETS.poolOrMarket, SOURCE_OFFSETS.poolOrMarket + 32),
    sourceData.subarray(SOURCE_OFFSETS.baseMint, SOURCE_OFFSETS.baseMint + 32),
    sourceData.subarray(SOURCE_OFFSETS.quoteMint, SOURCE_OFFSETS.quoteMint + 32),
    sourceData.subarray(SOURCE_OFFSETS.tokenProgram, SOURCE_OFFSETS.tokenProgram + 32),
    sourceData.subarray(SOURCE_OFFSETS.adapterVersion, SOURCE_OFFSETS.adapterVersion + 2),
    Buffer.from([sourceData[SOURCE_OFFSETS.direction]!, feedConfigData[CONFIG_OFFSETS.baseDecimals]!, feedConfigData[CONFIG_OFFSETS.quoteDecimals]!]),
    poolData.subarray(424, 440), poolData.subarray(440, 456),
    Buffer.from([poolData[484]!, poolData[486]!, poolData[48]!, poolData[50]!]),
    le(8, feedConfigData.readBigUInt64LE(CONFIG_OFFSETS.feedConfigRevision)),
    le(8, feedConfigData.readBigUInt64LE(CONFIG_OFFSETS.registryEpoch)), planHash,
    le(8, sourceData.readBigUInt64LE(SOURCE_OFFSETS.sourceConfigRevision)),
    le(8, sourceData.readBigUInt64LE(SOURCE_OFFSETS.sourceSetRevision)),
    le(8, 445230614n), Buffer.from([SOURCE_TEMPORAL_POLICY_VERSION]),
  ])).digest();
  sourceTemporalModule.set(contextHash, tail.contextHashOffset);

  const addressOf = (key: PublicKey) => address(key.toBase58());
  const programAddress = addressOf(MIMIR_PROGRAM_ID);
  const payer = addressOf(Keypair.generate().publicKey);
  const siblings = membershipProof;
  const tag77 = await buildMimirBetaLiveRefreshInstruction({
    programId: programAddress,
    payer,
    sourceRing: addressOf(onlyBRingPda),
    sourceConfig: addressOf(sourceConfigPda),
    feedConfig: addressOf(feedConfigPda),
    sourcingPlan: addressOf(sourcingPlanPda),
    registry: addressOf(oracleRegistryPda),
    adapterType: SourceAdapterType.MeteoraDammV2,
    adapterVersion: 0,
    adapterAccounts: [baseVaultKey, quoteVaultKey, poolKey].map(addressOf),
    sourceTemporalRoles: { module: addressOf(sourceTemporalModulePda), sourceProgram: addressOf(sourceProgram),
      sourceProgramData: addressOf(sourceProgramData) },
    refresh: { feedId: Uint8Array.from(TEST_FEED_ID), sourceIndex: 0, ringVersion: 1, minSlotGap: 1,
      expectedSourceConfigRevision: 1n, expectedSourceSetRevision: 1n, expectedPrevNewestSlot: 0n, expectedPlanHash: planHash },
    sourceSetSiblings: siblings.sourceSetSiblings.map((value) => Uint8Array.from(value)),
    accountsSiblings: siblings.accountsSiblings.map((value) => Uint8Array.from(value)),
  });
  const ordinaryTag77 = await buildMimirBetaLiveRefreshInstruction({
    programId: programAddress, payer, sourceRing: addressOf(onlyBRingPda), sourceConfig: addressOf(sourceConfigPda),
    feedConfig: addressOf(feedConfigPda), sourcingPlan: addressOf(sourcingPlanPda), registry: addressOf(oracleRegistryPda),
    adapterType: SourceAdapterType.MeteoraDammV2, adapterVersion: 0,
    adapterAccounts: [baseVaultKey, quoteVaultKey, poolKey].map(addressOf),
    refresh: { feedId: Uint8Array.from(TEST_FEED_ID), sourceIndex: 0, ringVersion: 1, minSlotGap: 1,
      expectedSourceConfigRevision: 1n, expectedSourceSetRevision: 1n, expectedPrevNewestSlot: 0n, expectedPlanHash: planHash },
    sourceSetSiblings: siblings.sourceSetSiblings.map((value) => Uint8Array.from(value)),
    accountsSiblings: siblings.accountsSiblings.map((value) => Uint8Array.from(value)),
  });
  assert.equal(ordinaryTag77.accounts.length, 10);
  assert.equal(tag77.accounts.length, 13);
  assert.deepEqual(tag77.accounts.slice(9, 12).map(({ address: key, isSigner, isWritable }) => [key, isSigner, isWritable]), [
    [addressOf(sourceTemporalModulePda), false, true], [addressOf(sourceProgram), false, false],
    [addressOf(sourceProgramData), false, false],
  ]);
  const tag82 = buildMimirBetaClassicAtomicLiteSnapshotInstruction({
    programId: programAddress, snapshot: addressOf(feedSnapshotPda), feedConfig: addressOf(feedConfigPda),
    registry: addressOf(oracleRegistryPda), sourcingPlan: addressOf(sourcingPlanPda),
    sources: [{ sourceConfig: addressOf(sourceConfigPda), sourceRing: addressOf(onlyBRingPda) }],
    feedId: Uint8Array.from(TEST_FEED_ID), maxObservationAgeSlots: 5,
    previousSnapshotRevision: 0n, nextSnapshotRevision: 1n, expectedSourceSetRevision: 1n, expectedPlanHash: planHash,
  });
  const ownerAccount = (data: Buffer, owner = MIMIR_PROGRAM_ID) => ({ owner: addressOf(owner), data });
  const moduleAccount = (data: Buffer, owner: PublicKey) => ({ owner: addressOf(owner), executable: false, data });
  const systemOwner = new PublicKey("11111111111111111111111111111111");
  const loaderProgramBytes = Buffer.alloc(36);
  loaderProgramBytes.writeUInt32LE(2, 0);
  sourceProgramData.toBuffer().copy(loaderProgramBytes, 4);
  const loaderProgramDataBytes = Buffer.alloc(45);
  loaderProgramDataBytes.writeUInt32LE(3, 0);
  loaderProgramDataBytes.writeBigUInt64LE(445230614n, 4);
  const sourceProgramGeneration = { address: addressOf(sourceProgram), owner: addressOf(upgradeableLoader),
    executable: true, data: loaderProgramBytes };
  const sourceProgramDataGeneration = { address: addressOf(sourceProgramData), owner: addressOf(upgradeableLoader),
    executable: false, data: loaderProgramDataBytes };
  const twap = before.accounts.get(feedTwapPda.toBase58())!.data;
  const poolAccount = { owner: addressOf(sourceProgram), data: poolData };
  const clockData = Buffer.alloc(40);
  clockData.writeBigUInt64LE(clockSlot, 0);
  clockData.writeBigInt64LE(clockUnixTs, 32);
  const pda = (key: PublicKey, bump: number) => [addressOf(key), bump] as const;
  const evidence = {
    programId: programAddress, payer, feedId: Uint8Array.from(TEST_FEED_ID), twapVersion: TEST_TWAP_VERSION,
    proofMode: "damm-onlyb-interval-v1" as const, simulationContextSlot: clockSlot, tag77, tag82,
    expectedSiblings: [...siblings.sourceSetSiblings, ...siblings.accountsSiblings].map((value) => Uint8Array.from(value)),
    accounts: { feedSnapshot: addressOf(feedSnapshotPda), feedConfig: addressOf(feedConfigPda), registry: addressOf(oracleRegistryPda),
      sourcingPlan: addressOf(sourcingPlanPda), feedTwap: addressOf(feedTwapPda), sourceConfig: addressOf(sourceConfigPda),
      sourceRing: addressOf(onlyBRingPda), baseVault: addressOf(baseVaultKey), quoteVault: addressOf(quoteVaultKey),
      poolOrMarket: addressOf(poolKey), sourceTemporalModule: addressOf(sourceTemporalModulePda),
      sourceProgram: addressOf(sourceProgram), sourceProgramData: addressOf(sourceProgramData) },
    previous: { snapshot: ownerAccount(before.accounts.get(feedSnapshotPda.toBase58())!.data),
      twap: ownerAccount(twap), sourceRing: ownerAccount(before.accounts.get(onlyBRingPda.toBase58())!.data),
      sourceTemporalModule: moduleAccount(Buffer.alloc(0), systemOwner) },
    post: { snapshot: ownerAccount(snapshot), twap: ownerAccount(twap), sourceRing: ownerAccount(sourceRing),
      sourceTemporalModule: moduleAccount(sourceTemporalModule, MIMIR_PROGRAM_ID) },
    feedConfigAccount: ownerAccount(before.accounts.get(feedConfigPda.toBase58())!.data),
    planAccount: ownerAccount(planData), sourceAccount: ownerAccount(sourceData),
    registryAccount: ownerAccount(before.accounts.get(oracleRegistryPda.toBase58())!.data),
    pool: poolAccount, clockData,
    temporalGeneration: { sourceProgram: sourceProgramGeneration, sourceProgramData: sourceProgramDataGeneration },
    pdas: { snapshot: pda(feedSnapshotPda, findFeedSnapshotPda(TEST_FEED_ID)[1]),
      feed: pda(feedConfigPda, findFeedConfigPda(TEST_FEED_ID)[1]),
      registry: pda(oracleRegistryPda, findOracleRegistryPda(0)[1]),
      twap: pda(feedTwapPda, findFeedTwapPda(TEST_FEED_ID, TEST_TWAP_VERSION)[1]),
      plan: pda(sourcingPlanPda, findSourcingPlanPda(TEST_FEED_ID, TEST_PLAN_ID, TEST_PLAN_VERSION)[1]),
      source: pda(sourceConfigPda, findSourceConfigPda(TEST_FEED_ID, 0)[1]),
      ring: pda(onlyBRingPda, findSourceRingPda(TEST_FEED_ID, 0, 1)[1]),
      temporalModule: pda(sourceTemporalModulePda, findSourceTemporalPda(TEST_FEED_ID, 0, 1)[1]) },
  };
  {
    const { buildMimirSpotIntervalLiveRefreshPlanFromEvidence } = await import("../src/liveRefresh.js");
    const { findOnlyBWitnessPda } = await import("../src/pda.js");
    const { predictStrongOnlyBPostImage, initOnlyBWitness } = await import("../src/frontier.js");
    const { createInitOnlyBWitnessV1Instruction } = await import("../src/instructions.js");
    const feedConfigData = before.accounts.get(feedConfigPda.toBase58())!.data;
    const [witness, witnessBump] = findOnlyBWitnessPda(TEST_FEED_ID, MIMIR_PROGRAM_ID);
    const strong = predictStrongOnlyBPostImage({ legacySnapshot: snapshot, feedConfig: feedConfigData, sourcingPlan: planData,
      sourceConfig: sourceData, module: sourceTemporalModule, wireAge: 5, witness: initOnlyBWitness(witnessBump) });
    const row = (key: PublicKey, data: Uint8Array, owner = MIMIR_PROGRAM_ID) =>
      ({ address: addressOf(key), owner: addressOf(owner), executable: false, data });
    const witnessInit = createInitOnlyBWitnessV1Instruction({ payer: new PublicKey(payer), feedId: TEST_FEED_ID, programId: MIMIR_PROGRAM_ID });
    const ix85 = { programAddress: programAddress, data: Uint8Array.from(witnessInit.data), accounts: witnessInit.keys.map((k) =>
      ({ address: addressOf(k.pubkey), isSigner: k.isSigner, isWritable: k.isWritable })) };
    const strongTag82 = { ...tag82, accounts: [...tag82.accounts, { address: addressOf(sourceTemporalModulePda), isSigner: false, isWritable: false },
      { address: addressOf(witness), isSigner: false, isWritable: true }] };
    const cohort = (previousWitness: ReturnType<typeof row> | null, init: typeof ix85 | null): any => ({
      ...evidence, sourceSetSiblings: siblings.sourceSetSiblings, accountsSiblings: siblings.accountsSiblings,
      instructions: [tag77, strongTag82],
      clock: row(SYSVAR_CLOCK_PUBKEY, clockData, new PublicKey("Sysvar1111111111111111111111111111111111111")),
      feedConfig: row(feedConfigPda, feedConfigData), sourcingPlan: row(sourcingPlanPda, planData),
      sourceConfig: row(sourceConfigPda, sourceData), registry: row(oracleRegistryPda, evidence.registryAccount.data),
      previous: { ...evidence.previous, snapshot: row(feedSnapshotPda, evidence.previous.snapshot.data),
        twap: row(feedTwapPda, evidence.previous.twap.data), sourceRing: row(onlyBRingPda, evidence.previous.sourceRing.data) },
      post: { ...evidence.post, snapshot: row(feedSnapshotPda, strong.snapshot), twap: row(feedTwapPda, twap),
        sourceRing: row(onlyBRingPda, sourceRing), sourceTemporalModule: row(sourceTemporalModulePda, sourceTemporalModule) },
      strongOnlyB: { witnessInit: init, previousWitness, witness: row(witness, strong.witness) },
    });
    const plan = (c: any) => buildMimirSpotIntervalLiveRefreshPlanFromEvidence({ proofRequirement: "damm-onlyb-interval-v1",
      cohort: c, payer: new PublicKey(payer), clock: { slot: clockSlot, unixTs: clockUnixTs }, maxObservationAgeSlots: 5,
      maxTwapAgeSlots: 5, profile: resolveMimirProgramProfile({ cluster: "localnet", programId: MIMIR_PROGRAM_ID }) });
    const cold = plan(cohort(null, ix85));
    const coldAuthority = captureAuthenticatedMimirLiveRefreshPlan(cold);
    for (const view of [cold, coldAuthority]) {
      assert.deepEqual(view.instructions.map((ix) => ix.data[0]), [85, 77, 82]);
      assert.deepEqual(view.instructionRoles, ["init-onlyb-witness-v1", "damm-onlyb-interval-v1", "atomic-lite-spot-snapshot"]);
      assert.equal(view.proof.mimirRefreshInstructionOffset, 1);
      assert.equal((view.proof as any).mimirSpotSnapshotInstructionOffset, 2);
      assert.ok(view.instructions[0]!.keys.every((k, i) => k.pubkey.equals(witnessInit.keys[i]!.pubkey) &&
        k.isSigner === witnessInit.keys[i]!.isSigner && k.isWritable === witnessInit.keys[i]!.isWritable));
    }
    const warm = plan(cohort(row(witness, initOnlyBWitness(witnessBump)), null));
    const warmAuthority = captureAuthenticatedMimirLiveRefreshPlan(warm);
    for (const view of [warm, warmAuthority]) {
      assert.deepEqual(view.instructions.map((ix) => ix.data[0]), [77, 82]);
      assert.deepEqual(view.instructionRoles, ["damm-onlyb-interval-v1", "atomic-lite-spot-snapshot"]);
      assert.equal(view.proof.mimirRefreshInstructionOffset, 0);
    }
    assert.throws(() => plan(cohort(null, null)), /InvalidMimirMonoPoolRefreshReadBundle/);
    assert.throws(() => plan(cohort(null, { ...ix85, accounts: ix85.accounts.map((a, i) => i === 0 ? { ...a, isWritable: false } : a) })),
      /InvalidMimirMonoPoolRefreshReadBundle/);
  }
  const verified = verifyMimirMonoPoolRefreshCore(evidence);
  {
    const { unwrapMimirStrongOnlyB } = await import("../src/beta/live.js");
    const { predictStrongOnlyBPostImage, initOnlyBWitness } = await import("../src/frontier.js");
    const { findOnlyBWitnessPda } = await import("../src/pda.js");
    const [witnessPda, bump] = findOnlyBWitnessPda(TEST_FEED_ID);
    const strongTag82 = { ...tag82, accounts: [...tag82.accounts, { address: addressOf(sourceTemporalModulePda), isSigner: false, isWritable: false },
      { address: addressOf(witnessPda), isSigner: false, isWritable: true }] };
    const feedData = before.accounts.get(feedConfigPda.toBase58())!.data;
    const expected = predictStrongOnlyBPostImage({ legacySnapshot: snapshot, feedConfig: feedData, sourcingPlan: planData,
      sourceConfig: sourceData, module: sourceTemporalModule, wireAge: 5, witness: initOnlyBWitness(bump) });
    assert.equal(expected.snapshot[184], 0x82);
    const account = (key: PublicKey, data: Uint8Array) => ({ address: addressOf(key), owner: programAddress, executable: false, lamports: 1n, data }) as any;
    const strongArgs = { programId: programAddress, tag82: strongTag82, module: addressOf(sourceTemporalModulePda),
      witnessPda: [addressOf(witnessPda), bump] as const, postSnapshot: account(feedSnapshotPda, expected.snapshot), feedConfig: feedData,
      sourcingPlan: planData, sourceConfig: sourceData, moduleData: sourceTemporalModule, wireAge: 5, previousWitness: null,
      witness: account(witnessPda, expected.witness) };
    const unwrapped = unwrapMimirStrongOnlyB(strongArgs);
    assert.deepEqual(Buffer.from(unwrapped.postSnapshot.data), Buffer.from(snapshot));
    verifyMimirMonoPoolRefreshCore({ ...evidence, tag82: unwrapped.tag82,
      post: { ...evidence.post, snapshot: ownerAccount(Buffer.from(unwrapped.postSnapshot.data)) } });
    const tampered = expected.witness.slice(); tampered[30]! ^= 1;
    assert.throws(() => unwrapMimirStrongOnlyB({ ...strongArgs, witness: account(witnessPda, tampered) }), /post-image mismatch/);
    const wrongAge = expected.snapshot.slice(); wrongAge[172]! ^= 1;
    assert.throws(() => unwrapMimirStrongOnlyB({ ...strongArgs, postSnapshot: account(feedSnapshotPda, wrongAge) }), /post-image mismatch/);
    assert.throws(() => unwrapMimirStrongOnlyB({ ...strongArgs, tag82 }), /account vector/);
  }
  assert.deepEqual([verified.previousTwapRevision, verified.nextTwapRevision, verified.actualTwapRevision,
    verified.previousSnapshotRevision, verified.nextSnapshotRevision, verified.actualSnapshotRevision],
  [0n, 0n, 0n, 0n, 1n, 1n]);
  assert.equal(verified.dammOnlyBTail?.publication?.revision, 800n);
  assert.equal(verified.snapshot.snapshotSource, SnapshotSource.AtomicLite);
  assert.deepEqual(evidence.previous.twap.data, evidence.post.twap.data);

  const storedClock = Buffer.from(clockData);
  const storedSnapshot = Buffer.from(snapshot);
  const storedRegistry = Buffer.from(before.accounts.get(oracleRegistryPda.toBase58())!.data);
  const toShell = (key: PublicKey, owner: PublicKey, data: Uint8Array) => ({
    address: key, owner, executable: false, data: Uint8Array.from(data),
  });
  const betaAccount = (role: "pool" | "base-mint" | "quote-mint" | "base-vault" | "quote-vault") =>
    betaCapture.fixtureAccounts.find((entry) => entry.fixtureRole === role)!;
  const externalShell = (role: "pool" | "base-mint" | "quote-mint" | "base-vault" | "quote-vault") => {
    const entry = betaAccount(role);
    return toShell(new PublicKey(entry.address), new PublicKey(entry.owner), entry.data);
  };
  const clockKey = new PublicKey("SysvarC1ock11111111111111111111111111111111");
  const clockOwner = new PublicKey("Sysvar1111111111111111111111111111111111111");
  const storedProgram = { ...toShell(sourceProgram, upgradeableLoader, loaderProgramBytes), executable: true };
  const storedProgramData = toShell(sourceProgramData, upgradeableLoader, loaderProgramDataBytes);
  const storedReadArgs = {
    profile: resolveMimirProgramProfile({ cluster: "localnet", programId: MIMIR_PROGRAM_ID }),
    expectedFeedId: Uint8Array.from(TEST_FEED_ID), contextSlot: clockSlot,
    clock: toShell(clockKey, clockOwner, storedClock),
    registry: toShell(oracleRegistryPda, MIMIR_PROGRAM_ID, storedRegistry),
    feedConfig: toShell(feedConfigPda, MIMIR_PROGRAM_ID, feedConfigData),
    sourcingPlan: toShell(sourcingPlanPda, MIMIR_PROGRAM_ID, planData),
    feedTwap: toShell(feedTwapPda, MIMIR_PROGRAM_ID, twap),
    feedSnapshot: toShell(feedSnapshotPda, MIMIR_PROGRAM_ID, storedSnapshot),
    sourceConfig: toShell(sourceConfigPda, MIMIR_PROGRAM_ID, sourceData),
    sourceRing: toShell(onlyBRingPda, MIMIR_PROGRAM_ID, sourceRing),
    sourceTemporalModule: toShell(sourceTemporalModulePda, MIMIR_PROGRAM_ID, sourceTemporalModule),
    sourceProgram: storedProgram, sourceProgramData: storedProgramData,
    pool: externalShell("pool"), baseMint: externalShell("base-mint"), quoteMint: externalShell("quote-mint"),
    baseVault: externalShell("base-vault"), quoteVault: externalShell("quote-vault"),
  };
  const stored = await inspectMimirDammOnlyBStoredReadV1(storedReadArgs);
  assert.equal(stored.binding, "matched");
  assert.equal(stored.status, "stored-fresh");
  assert.equal(stored.q?.revision, 800n);
  assert.equal(stored.q?.freshness, "fresh");
  assert.equal(stored.publication?.freshness, "fresh");
  assert.equal(stored.authority, "advisory");
  assert.equal(stored.temporalModuleCurrent, true);
  assert.equal(stored.lastModuleRefreshSlot, 800n);
  assert.equal(stored.executableGenerationSupported, true);
  assert.equal(sourceRing.length, 544);
  assert.equal(sourceTemporalModule.length, SOURCE_TEMPORAL_MODULE_V1_LEN);
assert.equal(contextHash.toString("hex"), "430a336185176cc74a7c44baa744d0737d3225b300a1a168724a3c4e75165ac4");

  const staleModule = Buffer.from(sourceTemporalModule);
  staleModule.writeBigUInt64LE(799n, 8);
  const staleModuleRead = await inspectMimirDammOnlyBStoredReadV1({ ...storedReadArgs,
    sourceTemporalModule: toShell(sourceTemporalModulePda, MIMIR_PROGRAM_ID, staleModule) });
  assert.equal(staleModuleRead.temporalModuleCurrent, false);
  assert.equal(staleModuleRead.q, null);
  assert.equal(staleModuleRead.status, "refresh-required");
  const absentModuleRead = await inspectMimirDammOnlyBStoredReadV1({ ...storedReadArgs,
    sourceTemporalModule: toShell(sourceTemporalModulePda, systemOwner, Buffer.alloc(0)) });
  assert.equal(absentModuleRead.q, null);
  const revokedGeneration = Buffer.from(loaderProgramDataBytes);
  revokedGeneration.writeBigUInt64LE(445230615n, 4);
  const revokedGenerationRead = await inspectMimirDammOnlyBStoredReadV1({ ...storedReadArgs,
    sourceProgramData: toShell(sourceProgramData, upgradeableLoader, revokedGeneration) });
  assert.equal(revokedGenerationRead.executableGenerationSupported, false);
  assert.equal(revokedGenerationRead.q, null);
  assert.equal(revokedGenerationRead.status, "unsupported");

  const readAtUnix = (unixTs: bigint, sourceRingData = sourceRing, snapshotData = storedSnapshot,
    feedConfigBytes = feedConfigData, registryBytes = storedRegistry,
    sourceTemporalModuleData = sourceTemporalModule) => {
    const clock = Buffer.from(storedClock);
    clock.writeBigInt64LE(unixTs, 32);
    return inspectMimirDammOnlyBStoredReadV1({ ...storedReadArgs,
      clock: toShell(clockKey, clockOwner, clock), sourceRing: toShell(onlyBRingPda, MIMIR_PROGRAM_ID, sourceRingData),
      feedSnapshot: toShell(feedSnapshotPda, MIMIR_PROGRAM_ID, snapshotData),
      feedConfig: toShell(feedConfigPda, MIMIR_PROGRAM_ID, feedConfigBytes),
      registry: toShell(oracleRegistryPda, MIMIR_PROGRAM_ID, registryBytes),
      sourceTemporalModule: toShell(sourceTemporalModulePda, MIMIR_PROGRAM_ID, sourceTemporalModuleData),
    });
  };
  const qAt60 = await readAtUnix(clockUnixTs + 60n);
  const qAt61 = await readAtUnix(clockUnixTs + 61n);
  assert.equal(qAt60.q?.freshness, "fresh");
  assert.equal(qAt61.q?.freshness, "stale");
  const aOnlyModule = Buffer.from(sourceTemporalModule);
  aOnlyModule.writeUInt16LE(tail.presenceA, tail.flagsOffset);
  aOnlyModule.fill(0, tail.lowerX64Offset, SOURCE_TEMPORAL_MODULE_V1_LEN);
  aOnlyModule.writeBigInt64LE(clockUnixTs - 1n, tail.lastObservationUnixTsOffset);
  const aOnlySnapshot = Buffer.from(storedSnapshot);
  aOnlySnapshot.writeBigInt64LE(clockUnixTs - 1n, OFFSETS.snapshotUnixTs);
  const aAt119 = await readAtUnix(clockUnixTs - 1n, sourceRing, aOnlySnapshot, feedConfigData, storedRegistry, aOnlyModule);
  const aAt120 = await readAtUnix(clockUnixTs, sourceRing, storedSnapshot, feedConfigData, storedRegistry, aOnlyModule);
  assert.deepEqual([aAt119.status, aAt119.remainingWarmupSeconds], ["warming", 1n]);
  assert.equal(aAt120.status, "refresh-required");
  const independentlyAdvancedSnapshot = Buffer.from(storedSnapshot);
  independentlyAdvancedSnapshot.writeBigUInt64LE(2n, OFFSETS.snapshotRevision);
  const independent = await readAtUnix(clockUnixTs, sourceRing, independentlyAdvancedSnapshot);
  assert.equal(independent.publication?.snapshotRevision, 2n);
  assert.equal(independent.q?.revision, stored.q?.revision);
  const changedContextConfig = Buffer.from(feedConfigData);
  changedContextConfig.writeBigUInt64LE(2n, CONFIG_OFFSETS.registryEpoch);
  const changedContextRegistry = Buffer.from(storedRegistry);
  changedContextRegistry.writeBigUInt64LE(2n, REGISTRY_OFFSETS.registryEpoch);
  const changedContextSnapshot = Buffer.from(storedSnapshot);
  changedContextSnapshot.writeBigUInt64LE(2n, OFFSETS.registryEpoch);
  const wrongContext = await readAtUnix(clockUnixTs, sourceRing, changedContextSnapshot, changedContextConfig, changedContextRegistry);
  assert.equal(wrongContext.binding, "context-mismatch");
  assert.equal(wrongContext.status, "context-mismatch");

  const wrongIdentity = Buffer.from(evidence.feedConfigAccount.data);
  wrongIdentity.fill(0, FEED_CONFIG_IDENTITY_ASSET_OFFSET, FEED_CONFIG_IDENTITY_ASSET_OFFSET + 32);
  assert.throws(() => verifyMimirMonoPoolRefreshCore({ ...evidence,
    feedConfigAccount: ownerAccount(wrongIdentity) }), /InvalidMimirMonoPoolRefreshReadBundle/);
  const forgedQ = Buffer.from(sourceRing);
  writeU128(forgedQ, tail.lowerX64Offset, spotX64 + intervalDelta + 1n);
  assert.throws(() => verifyMimirMonoPoolRefreshCore({ ...evidence,
    post: { ...evidence.post, sourceRing: ownerAccount(forgedQ) } }), /InvalidMimirMonoPoolRefreshReadBundle/);
  assert.equal(sourceData.length, 384);
  assert.equal(evidence.feedConfigAccount.data.length, 352);
}
{
  const { getCompiledTransactionMessageEncoder } = await import("@solana/transaction-messages");
  const { simulateExactPostAccounts } = await import("../src/beta/live.js");
  const { MIMIR_NATIVE_CLOCK_ADDRESS } = await import("../src/internal/nativeMonoRefreshCore.js");
  const payer = "11111111111111111111111111111112", program = "11111111111111111111111111111111";
  const wireFor = (staticAccounts: string[]) => getCompiledTransactionMessageEncoder().encode({ version: 0,
    header: { numSignerAccounts: 1, numReadonlySignerAccounts: 0, numReadonlyNonSignerAccounts: staticAccounts.length - 1 },
    staticAccounts, lifetimeToken: program, instructions: [] } as never) as Uint8Array;
  const rpcAccount = { lamports: 1, owner: program, executable: false, rentEpoch: 0, data: ["AQ==", "base64"] };
  const requested: unknown[] = [];
  const rpc = { simulateTransaction: (_wire: string, config: { accounts: { addresses: string[] } }) => ({ send: async () => {
    requested.push(config.accounts.addresses);
    return { context: { slot: 9 }, value: { err: null, logs: [], accounts: config.accounts.addresses.map(() => rpcAccount) } };
  } }), getMultipleAccounts: () => { throw new Error("Clock must not be read outside the simulation"); } } as never;
  const result = await simulateExactPostAccounts(rpc, wireFor([payer, program]), 5n, program as never,
    [payer, MIMIR_NATIVE_CLOCK_ADDRESS] as never, "confirmed");
  assert.deepEqual(requested, [[payer, MIMIR_NATIVE_CLOCK_ADDRESS]]);
  assert.equal(result.accounts[1]!.address, MIMIR_NATIVE_CLOCK_ADDRESS);
  assert.equal(result.simulation.contextSlot, 9n);
  await assert.rejects(simulateExactPostAccounts(rpc, wireFor([payer]), 5n, program as never,
    [payer, MIMIR_NATIVE_CLOCK_ADDRESS] as never, "confirmed"), /exceeds message account-key count/);
  assert.equal(requested.length, 1);
  const extra = "SysvarRent111111111111111111111111111111111";
  const reads: string[][] = [];
  const overflowRpc = { simulateTransaction: (rpc as { simulateTransaction: unknown }).simulateTransaction,
    getMultipleAccounts: (addresses: string[], config: { minContextSlot: bigint }) => ({ send: async () => {
      reads.push(addresses);
      assert.equal(config.minContextSlot, 9n);
      return { context: { slot: 12 }, value: addresses.map(() => rpcAccount) };
    } }) } as never;
  const overflow = await simulateExactPostAccounts(overflowRpc, wireFor([payer, program]), 5n, program as never,
    [extra, payer, MIMIR_NATIVE_CLOCK_ADDRESS] as never, "confirmed");
  assert.deepEqual(requested.at(-1), [payer, MIMIR_NATIVE_CLOCK_ADDRESS]);
  assert.deepEqual(reads, [[extra]]);
  assert.deepEqual([...overflow.outsideSimulation], [extra]);
  assert.deepEqual(overflow.accounts.map((account) => account.address), [extra, payer, MIMIR_NATIVE_CLOCK_ADDRESS]);
}
{
  const { readFileSync } = await import("node:fs");
  const { simulateExactPostAccounts } = await import("../src/beta/live.js");
  const { MIMIR_BETA_HEADER_ONLY_PROGRAM_DATA } = await import("../src/beta/rpc.js");
  const c09 = JSON.parse(readFileSync(new URL("./fixtures/c09-post-accounts.json", import.meta.url), "utf8")) as {
    wire: string; minContextSlot: number; simulationSlot: number; postAddresses: string[];
    usdcMint: { lamports: number; owner: string; executable: boolean; rentEpoch: number; data: [string, string] } };
  const wire = Uint8Array.from(Buffer.from(c09.wire, "base64"));
  const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const filler = { lamports: 1, owner: "11111111111111111111111111111111", executable: false, rentEpoch: 0, data: ["AQ==", "base64"] };
  const run = async (mintDrift: boolean) => {
    const requests: string[][] = [];
    const rpc = { simulateTransaction: (encoded: string, config: { accounts: { addresses: string[] } }) => ({ send: async () => {
      assert.equal(encoded, c09.wire);
      requests.push(config.accounts.addresses);
      return { context: { slot: c09.simulationSlot }, value: { err: null, logs: [],
        accounts: config.accounts.addresses.map((entry) => entry === usdc ? c09.usdcMint : filler) } };
    } }), getMultipleAccounts: (addresses: string[]) => ({ send: async () => {
      assert.ok(!addresses.includes("SysvarC1ock11111111111111111111111111111111"));
      const mint = Buffer.from(c09.usdcMint.data[0], "base64");
      if (mintDrift) mint.writeBigUInt64LE(mint.readBigUInt64LE(36) + 1n, 36);
      return { context: { slot: c09.simulationSlot + 3 }, value: addresses.map((entry) =>
        entry === usdc ? { ...c09.usdcMint, data: [mint.toString("base64"), "base64"] } : filler) };
    } }) } as never;
    const result = await simulateExactPostAccounts(rpc, wire, BigInt(c09.minContextSlot), "TYo5SEVfHyFzpjsbFVzNFKTnmLdBvdYjLxmnv32iQ9r" as never,
      c09.postAddresses as never, "confirmed");
    assert.equal(requests.length, 1);
    const header = c09.postAddresses.filter((entry) => MIMIR_BETA_HEADER_ONLY_PROGRAM_DATA.has(entry as never));
    assert.equal(header.length, 1);
    assert.deepEqual(new Set(requests[0]), new Set(c09.postAddresses.filter((entry) => !header.includes(entry))));
    assert.deepEqual([...result.outsideSimulation], header);
    assert.equal(result.simulation.contextSlot, BigInt(c09.simulationSlot));
    return Buffer.from(result.accounts[c09.postAddresses.indexOf(usdc)]!.data).toString("hex");
  };
  assert.equal(await run(true), await run(false));
}
process.stdout.write("liveRefresh tests passed\n");

{
  const { buildMimirExistingFeedLiveRefreshEnvelope } = await import("../src/liveRefresh.js");
  const { PublicKey: Key } = await import("@solana/web3.js");
  let calls = 0;
  const controller = new AbortController(); controller.abort();
  await assert.rejects(buildMimirExistingFeedLiveRefreshEnvelope({ connection: { _rpcRequest: async () => { calls += 1; } } as never,
    profile: { cluster: "localnet", programId: Key.default } as never, payer: Key.default, signal: controller.signal,
    feeds: [{ feedId: new Uint8Array(32) }] }), (error: unknown) => (error as Error).name === "AbortError");
  assert.equal(calls, 0);
}
