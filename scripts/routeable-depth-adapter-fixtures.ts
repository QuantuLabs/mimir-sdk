import {
  mkdir,
  writeFile } from "node:fs/promises";
import path from "node:path";
import { PublicKey } from "@solana/web3.js";
import {
  MIMIR_PROGRAM_ID,
  buildRouteableDepthEvidenceFromDecodedLevels,
  computeMeteoraDlmmRouteableSourceAccountsHash,
  computeOpenBookRouteableSourceAccountsHash,
  computeOrcaWhirlpoolRouteableSourceAccountsHash,
  computeRaydiumClmmRouteableSourceAccountsHash,
  computeRouteableDepthAdapterFixtureHash,
  computeRouteableDepthAdapterFixtureSetHash,
  computeRouteableDepthAccountBundleSetHash,
  computeRouteableDepthTraversalHash,
  computeRouteableDepthTraversalSetHash,
  decodeSourceConfigHeader,
  evaluateRouteableDepthEvidence,
  fetchRouteableDepthAccountBundle,
  findSourceConfigPda,
  METEORA_DLMM_PROGRAM_ID,
  OPENBOOK_V2_BOOK_SIDE_LEN,
  OPENBOOK_V2_EVENT_HEAP_LEN,
  OPENBOOK_V2_MARKET_LEN,
  OPENBOOK_V2_PROGRAM_ID,
  ORCA_WHIRLPOOLS_CONFIG_MAINNET,
  ORCA_WHIRLPOOL_PROGRAM_ID,
  RAYDIUM_CLMM_MAINNET_PROGRAM_ID,
  ROUTEABLE_DEPTH_ACCOUNT_BUNDLE_HASH_DOMAIN,
  ROUTEABLE_DEPTH_ACCOUNT_BUNDLE_SET_HASH_DOMAIN,
  ROUTEABLE_DEPTH_ACCOUNT_DATA_HASH_DOMAIN,
  ROUTEABLE_DEPTH_ADAPTER_FIXTURE_HASH_DOMAIN,
  ROUTEABLE_DEPTH_ADAPTER_FIXTURE_SET_HASH_DOMAIN,
  ROUTEABLE_DEPTH_TRAVERSAL_HASH_DOMAIN,
  ROUTEABLE_DEPTH_TRAVERSAL_SET_HASH_DOMAIN,
  SourceAdapterType,
  SOURCE_CONFIG_HEADER_LEN,
  stringifyRouteableDepthRangeEvidenceReport,
  SPL_TOKEN_PROGRAM_ID,
  type BuiltRouteableDepthEvidence,
  type RouteableDepthAccountRequest,
  type RouteableDepthFetchedAccountInfo,
  type RouteableDepthAdapterFixture,
  type RouteableDepthRangeEvidence,
  type RouteableDepthTraversalResult
} from "../src/index.js";
import {
  buildTestMeteoraDlmmSourceConfigHeader,
  buildTestOpenBookSourceConfigHeader,
  buildTestOrcaWhirlpoolSourceConfigHeader,
  buildTestRaydiumClmmSourceConfigHeader,
  TEST_FEED_ID
} from "../src/fixtures.js";

const REPORT_PATH =
  process.env.MIMIR_ROUTEABLE_DEPTH_ADAPTER_FIXTURES_REPORT ??
  path.join("reports", "routeable-depth-adapter-fixtures-latest.json");
const TARGET_CLUSTER =
  process.env.MIMIR_ROUTEABLE_DEPTH_TARGET_CLUSTER ?? "mainnet-beta";

const ACCEPTED_NOTIONAL = 10_000n;
const TARGET_BPS = 50;
const MIN_LIQUIDITY_AGE_SLOTS = 64n;
const MANIPULATION_SAFETY_FACTOR = 10;
const CURRENT_SLOT = 1_000n;
const ACCOUNT_ACQUISITION_COMMITMENT = "confirmed" as const;
const HISTORICAL_OPENBOOK_ADAPTER_BYTE = 4;
const OPENBOOK_PRODUCTION_PRIORITY_BLOCKING_REASONS = [
  "openbook-live-trade-flow-proof-missing",
  "openbook-positive-live-turnover-proof-missing",
  "openbook-two-sided-depth-proof-missing",
  "openbook-liquidity-age-calibration-missing",
  "openbook-manipulation-cost-calibration-missing",
] as const;

function assertTargetCluster(cluster: string): "mainnet-beta" {
  if (cluster === "mainnet-beta") return cluster;
  throw new Error("InvalidRouteableDepthTargetCluster");
}

const ROUTEABLE_DEPTH_TARGET_CLUSTER = assertTargetCluster(TARGET_CLUSTER);
function resolveTargetProgramId(): PublicKey {
  const explicit = process.env.MIMIR_ROUTEABLE_DEPTH_TARGET_PROGRAM_ID;
  if (explicit) {
    return new PublicKey(explicit);
  }
  return MIMIR_PROGRAM_ID;
}

const TARGET_PROGRAM_ID = resolveTargetProgramId();
const ROUTEABLE_DEPTH_ORCA_WHIRLPOOLS_CONFIG = ORCA_WHIRLPOOLS_CONFIG_MAINNET;
const ROUTEABLE_DEPTH_RAYDIUM_CLMM_PROGRAM_ID = RAYDIUM_CLMM_MAINNET_PROGRAM_ID;

type DecodedLevelInput = Omit<
  RouteableDepthRangeEvidence,
  "liquidityAgeSlots"
> & {
  observedSlot: bigint;
};

function pubkey(fill: number): PublicKey {
  return new PublicKey(new Uint8Array(32).fill(fill));
}

interface MockAccountRequestPlan
  extends Omit<RouteableDepthAccountRequest, "expectedOwnerProgramId"> {
  expectedOwnerProgramId: PublicKey;
  dataFill: number;
}

function mockAccountInfo(
  plan: MockAccountRequestPlan,
): RouteableDepthFetchedAccountInfo {
  return {
    data: Buffer.alloc(plan.minDataLength ?? 1, plan.dataFill),
    owner: plan.expectedOwnerProgramId,
    executable: false,
  };
}

async function buildMockAccountBundle(
  fixtureId: string,
  requests: readonly MockAccountRequestPlan[],
) {
  return fetchRouteableDepthAccountBundle({
    fixtureId,
    commitment: ACCOUNT_ACQUISITION_COMMITMENT,
    requests,
    connection: {
      async getMultipleAccountsInfo(publicKeys, commitment) {
        if (commitment !== ACCOUNT_ACQUISITION_COMMITMENT) {
          throw new Error("UnexpectedCommitment");
        }
        if (publicKeys.length !== requests.length) {
          throw new Error("UnexpectedAccountRequestCount");
        }
        return requests.map((request, index) => {
          if (!publicKeys[index]?.equals(request.publicKey)) {
            throw new Error("UnexpectedAccountRequestOrder");
          }
          return mockAccountInfo(request);
        });
      },
    },
  });
}

function accountPlan(args: {
  role: string;
  publicKey: PublicKey;
  expectedOwnerProgramId: PublicKey;
  minDataLength: number;
  dataFill: number;
}): MockAccountRequestPlan {
  return {
    role: args.role,
    publicKey: args.publicKey,
    expectedOwnerProgramId: args.expectedOwnerProgramId,
    minDataLength: args.minDataLength,
    maxDataLength: args.minDataLength,
    allowExecutable: false,
    dataFill: args.dataFill,
  };
}

function withObservedSlot(
  levels: readonly RouteableDepthRangeEvidence[],
): DecodedLevelInput[] {
  return levels.map((level) => {
    if (level.liquidityAgeSlots == null) {
      throw new Error("MissingLiquidityAgeSlots");
    }
    const liquidityAgeSlots =
      typeof level.liquidityAgeSlots === "bigint"
        ? level.liquidityAgeSlots
        : BigInt(level.liquidityAgeSlots);
    const { liquidityAgeSlots: _liquidityAgeSlots, ...rest } = level;
    return { ...rest, observedSlot: CURRENT_SLOT - liquidityAgeSlots };
  });
}

function buildTraversal(
  up: readonly RouteableDepthRangeEvidence[],
  down: readonly RouteableDepthRangeEvidence[],
): RouteableDepthTraversalResult {
  return buildRouteableDepthEvidenceFromDecodedLevels({
    currentSlot: CURRENT_SLOT,
    targetBps: TARGET_BPS,
    sides: [
      { side: "up", levels: withObservedSlot(up) },
      { side: "down", levels: withObservedSlot(down) },
    ],
  });
}

function buildFixture(args: {
  fixtureId: string;
  adapterName: string;
  adapterType: number;
  sourceLayout: string;
  executableOnchainAdapter: boolean;
  productionPriorityEligible: boolean;
  productionPriorityBlockingReasons?: readonly string[];
  accountGraphHash?: Buffer | null;
  rangeEvidence: BuiltRouteableDepthEvidence;
  notes?: readonly string[];
}): RouteableDepthAdapterFixture {
  const evaluation = evaluateRouteableDepthEvidence({
    ...args.rangeEvidence,
    acceptedNotional: ACCEPTED_NOTIONAL,
    manipulationSafetyFactor: MANIPULATION_SAFETY_FACTOR,
    minLiquidityAgeSlots: MIN_LIQUIDITY_AGE_SLOTS,
  });
  return {
    fixtureId: args.fixtureId,
    adapterName: args.adapterName,
    adapterType: args.adapterType,
    sourceLayout: args.sourceLayout,
    executableOnchainAdapter: args.executableOnchainAdapter,
    productionPriorityEligible: args.productionPriorityEligible,
    productionPriorityBlockingReasons: args.productionPriorityBlockingReasons ?? [],
    accountGraphHash: args.accountGraphHash?.toString("hex") ?? null,
    rangeEvidence: args.rangeEvidence,
    evaluation,
    notes: args.notes,
  };
}

async function main(): Promise<void> {
  const orcaSourceConfig = decodeSourceConfigHeader(
    buildTestOrcaWhirlpoolSourceConfigHeader(0),
  );
  const raydiumSourceConfig = decodeSourceConfigHeader(
    buildTestRaydiumClmmSourceConfigHeader(1),
  );
  const meteoraSourceConfig = decodeSourceConfigHeader(
    buildTestMeteoraDlmmSourceConfigHeader(2),
  );
  const openBookSourceConfig = decodeSourceConfigHeader(
    buildTestOpenBookSourceConfigHeader(3),
  );

  const orcaTraversal = buildTraversal(
    [
      {
        lowerBps: 0,
        upperBps: 10,
        capitalRequired: 25_000n,
        economicLoss: 24_000n,
        liquidityAgeSlots: 160n,
      },
      {
        lowerBps: 10,
        upperBps: 30,
        capitalRequired: 45_000n,
        economicLoss: 42_000n,
        liquidityAgeSlots: 144n,
      },
      {
        lowerBps: 30,
        upperBps: 50,
        capitalRequired: 60_000n,
        economicLoss: 55_000n,
        liquidityAgeSlots: 128n,
      },
    ],
    [
      {
        lowerBps: 0,
        upperBps: 20,
        capitalRequired: 50_000n,
        economicLoss: 48_000n,
        liquidityAgeSlots: 152n,
      },
      {
        lowerBps: 20,
        upperBps: 50,
        capitalRequired: 85_000n,
        economicLoss: 80_000n,
        liquidityAgeSlots: 136n,
      },
    ],
  );
  const raydiumTraversal = buildTraversal(
    [
      {
        lowerBps: 0,
        upperBps: 25,
        capitalRequired: 70_000n,
        economicLoss: 60_000n,
        liquidityAgeSlots: 120n,
      },
      {
        lowerBps: 25,
        upperBps: 50,
        capitalRequired: 72_000n,
        economicLoss: 62_000n,
        liquidityAgeSlots: 112n,
      },
    ],
    [
      {
        lowerBps: 0,
        upperBps: 15,
        capitalRequired: 35_000n,
        economicLoss: 34_000n,
        liquidityAgeSlots: 140n,
      },
      {
        lowerBps: 15,
        upperBps: 50,
        capitalRequired: 105_000n,
        economicLoss: 91_000n,
        liquidityAgeSlots: 118n,
      },
    ],
  );
  const meteoraTraversal = buildTraversal(
    [
      {
        lowerBps: 0,
        upperBps: 15,
        capitalRequired: 30_000n,
        economicLoss: 30_000n,
        liquidityAgeSlots: 128n,
      },
      {
        lowerBps: 15,
        upperBps: 35,
        capitalRequired: 40_000n,
        economicLoss: 35_000n,
        liquidityAgeSlots: 110n,
      },
      {
        lowerBps: 35,
        upperBps: 50,
        capitalRequired: 50_000n,
        economicLoss: 45_000n,
        liquidityAgeSlots: 96n,
      },
    ],
    [
      {
        lowerBps: 0,
        upperBps: 20,
        capitalRequired: 45_000n,
        economicLoss: 40_000n,
        liquidityAgeSlots: 144n,
      },
      {
        lowerBps: 20,
        upperBps: 50,
        capitalRequired: 85_000n,
        economicLoss: 75_000n,
        liquidityAgeSlots: 120n,
      },
    ],
  );
  const openBookTraversal = buildTraversal(
    [
      {
        lowerBps: 0,
        upperBps: 20,
        capitalRequired: 60_000n,
        economicLoss: 55_000n,
        liquidityAgeSlots: 96n,
      },
      {
        lowerBps: 20,
        upperBps: 50,
        capitalRequired: 75_000n,
        economicLoss: 65_000n,
        liquidityAgeSlots: 96n,
      },
    ],
    [
      {
        lowerBps: 0,
        upperBps: 25,
        capitalRequired: 62_000n,
        economicLoss: 56_000n,
        liquidityAgeSlots: 96n,
      },
      {
        lowerBps: 25,
        upperBps: 50,
        capitalRequired: 70_000n,
        economicLoss: 60_000n,
        liquidityAgeSlots: 96n,
      },
    ],
  );

  const fixtures = [
    buildFixture({
      fixtureId: "orca-whirlpool-tick-array-v1",
      adapterName: "Orca Whirlpool",
      adapterType: SourceAdapterType.OrcaWhirlpool,
      sourceLayout: "orca-whirlpool-pool-plus-tick-arrays-v1",
      executableOnchainAdapter: true,
      productionPriorityEligible: true,
      accountGraphHash: computeOrcaWhirlpoolRouteableSourceAccountsHash({
        sourceConfigAddress: findSourceConfigPda(
          TEST_FEED_ID,
          0,
          TARGET_PROGRAM_ID,
        )[0],
        sourceConfig: orcaSourceConfig,
        poolOrMarket: pubkey(41),
        baseVault: pubkey(42),
        quoteVault: pubkey(43),
        whirlpoolsConfig: ROUTEABLE_DEPTH_ORCA_WHIRLPOOLS_CONFIG,
        lowerTickArray: pubkey(44),
        activeTickArray: pubkey(45),
        upperTickArray: pubkey(46),
      }),
      rangeEvidence: orcaTraversal.rangeEvidence,
      notes: [
        "On-chain Orca path validates lower/active/upper tick arrays and computes conservative 50 bps CLMM depth.",
      ],
    }),
    buildFixture({
      fixtureId: "raydium-clmm-tick-array-v1",
      adapterName: "Raydium CLMM",
      adapterType: SourceAdapterType.RaydiumClmm,
      sourceLayout: "raydium-clmm-pool-plus-tick-arrays-v1",
      executableOnchainAdapter: true,
      productionPriorityEligible: true,
      accountGraphHash: computeRaydiumClmmRouteableSourceAccountsHash({
        sourceConfigAddress: findSourceConfigPda(
          TEST_FEED_ID,
          1,
          TARGET_PROGRAM_ID,
        )[0],
        sourceConfig: raydiumSourceConfig,
        poolOrMarket: pubkey(61),
        baseVault: pubkey(62),
        quoteVault: pubkey(63),
        lowerTickArray: pubkey(64),
        activeTickArray: pubkey(65),
        upperTickArray: pubkey(66),
      }),
      rangeEvidence: raydiumTraversal.rangeEvidence,
      notes: [
        "Matches the current bounded lower/active/upper TickArray account-graph shape.",
      ],
    }),
    buildFixture({
      fixtureId: "meteora-dlmm-three-bin-array-v1",
      adapterName: "Meteora DLMM",
      adapterType: SourceAdapterType.MeteoraDlmm,
      sourceLayout: "meteora-dlmm-lower-active-upper-bin-arrays-v1",
      executableOnchainAdapter: true,
      productionPriorityEligible: true,
      accountGraphHash: computeMeteoraDlmmRouteableSourceAccountsHash({
        sourceConfigAddress: findSourceConfigPda(
          TEST_FEED_ID,
          2,
          TARGET_PROGRAM_ID,
        )[0],
        sourceConfig: meteoraSourceConfig,
        poolOrMarket: pubkey(51),
        baseVault: pubkey(52),
        quoteVault: pubkey(53),
        lowerBinArray: pubkey(55),
        activeBinArray: pubkey(54),
        upperBinArray: pubkey(56),
      }),
      rangeEvidence: meteoraTraversal.rangeEvidence,
      notes: [
        "Matches the current bounded lower/active/upper BinArray account-graph shape.",
      ],
    }),
    buildFixture({
      fixtureId: "openbook-l2-book-v1",
      adapterName: "OpenBook",
      adapterType: HISTORICAL_OPENBOOK_ADAPTER_BYTE,
      sourceLayout: "openbook-l2-book-levels-v1",
      executableOnchainAdapter: false,
      productionPriorityEligible: false,
      productionPriorityBlockingReasons:
        OPENBOOK_PRODUCTION_PRIORITY_BLOCKING_REASONS,
      accountGraphHash: computeOpenBookRouteableSourceAccountsHash({
        sourceConfigAddress: findSourceConfigPda(
          TEST_FEED_ID,
          3,
          TARGET_PROGRAM_ID,
        )[0],
        sourceConfig: openBookSourceConfig,
        market: pubkey(91),
        bids: pubkey(92),
        asks: pubkey(93),
        eventHeap: pubkey(94),
      }),
      rangeEvidence: openBookTraversal.rangeEvidence,
      notes: [
        "Matches the current fixed-order OpenBook v2 market, bids, asks, and event-heap account-graph shape.",
        "Support-only until non-dust turnover, live flow, depth, liquidity age, and manipulation-cost proof.",
      ],
    }),
  ];
  const fixtureHashes = fixtures.map((fixture) => ({
    fixtureId: fixture.fixtureId,
    fixtureHash: computeRouteableDepthAdapterFixtureHash(fixture),
    eligible: fixture.evaluation.eligible,
  }));
  const fixtureSetHash = computeRouteableDepthAdapterFixtureSetHash(fixtures);
  const traversals = [
    {
      fixtureId: "orca-whirlpool-tick-array-v1",
      sourceLayout: "orca-whirlpool-pool-plus-tick-arrays-v1",
      traversal: orcaTraversal,
    },
    {
      fixtureId: "raydium-clmm-tick-array-v1",
      sourceLayout: "raydium-clmm-pool-plus-tick-arrays-v1",
      traversal: raydiumTraversal,
    },
    {
      fixtureId: "meteora-dlmm-three-bin-array-v1",
      sourceLayout: "meteora-dlmm-lower-active-upper-bin-arrays-v1",
      traversal: meteoraTraversal,
    },
    {
      fixtureId: "openbook-l2-book-v1",
      sourceLayout: "openbook-l2-book-levels-v1",
      traversal: openBookTraversal,
    },
  ].map((entry) => {
    const traversalHash = computeRouteableDepthTraversalHash(entry);
    return { ...entry, traversalHash };
  });
  const traversalHashes = traversals.map((entry) => ({
    fixtureId: entry.fixtureId,
    traversalHash: entry.traversalHash,
  }));
  const traversalSetHash =
    computeRouteableDepthTraversalSetHash(traversalHashes);
  const accountBundles = await Promise.all([
    buildMockAccountBundle("orca-whirlpool-tick-array-v1", [
      accountPlan({
        role: "source-config",
        publicKey: findSourceConfigPda(TEST_FEED_ID, 0, TARGET_PROGRAM_ID)[0],
        expectedOwnerProgramId: TARGET_PROGRAM_ID,
        minDataLength: 384,
        dataFill: 10,
      }),
      accountPlan({
        role: "pool",
        publicKey: pubkey(41),
        expectedOwnerProgramId: ORCA_WHIRLPOOL_PROGRAM_ID,
        minDataLength: 512,
        dataFill: 11,
      }),
      accountPlan({
        role: "whirlpools-config",
        publicKey: ROUTEABLE_DEPTH_ORCA_WHIRLPOOLS_CONFIG,
        expectedOwnerProgramId: ORCA_WHIRLPOOL_PROGRAM_ID,
        minDataLength: 128,
        dataFill: 12,
      }),
      accountPlan({
        role: "base-vault",
        publicKey: pubkey(42),
        expectedOwnerProgramId: SPL_TOKEN_PROGRAM_ID,
        minDataLength: 165,
        dataFill: 13,
      }),
      accountPlan({
        role: "quote-vault",
        publicKey: pubkey(43),
        expectedOwnerProgramId: SPL_TOKEN_PROGRAM_ID,
        minDataLength: 165,
        dataFill: 14,
      }),
      accountPlan({
        role: "tick-array-lower",
        publicKey: pubkey(44),
        expectedOwnerProgramId: ORCA_WHIRLPOOL_PROGRAM_ID,
        minDataLength: 512,
        dataFill: 15,
      }),
      accountPlan({
        role: "tick-array-active",
        publicKey: pubkey(45),
        expectedOwnerProgramId: ORCA_WHIRLPOOL_PROGRAM_ID,
        minDataLength: 512,
        dataFill: 16,
      }),
      accountPlan({
        role: "tick-array-upper",
        publicKey: pubkey(46),
        expectedOwnerProgramId: ORCA_WHIRLPOOL_PROGRAM_ID,
        minDataLength: 512,
        dataFill: 17,
      }),
    ]),
    buildMockAccountBundle("raydium-clmm-tick-array-v1", [
      accountPlan({
        role: "source-config",
        publicKey: findSourceConfigPda(TEST_FEED_ID, 1, TARGET_PROGRAM_ID)[0],
        expectedOwnerProgramId: TARGET_PROGRAM_ID,
        minDataLength: 384,
        dataFill: 20,
      }),
      accountPlan({
        role: "pool",
        publicKey: pubkey(61),
        expectedOwnerProgramId: ROUTEABLE_DEPTH_RAYDIUM_CLMM_PROGRAM_ID,
        minDataLength: 1_544,
        dataFill: 21,
      }),
      accountPlan({
        role: "base-vault",
        publicKey: pubkey(62),
        expectedOwnerProgramId: SPL_TOKEN_PROGRAM_ID,
        minDataLength: 165,
        dataFill: 22,
      }),
      accountPlan({
        role: "quote-vault",
        publicKey: pubkey(63),
        expectedOwnerProgramId: SPL_TOKEN_PROGRAM_ID,
        minDataLength: 165,
        dataFill: 23,
      }),
      accountPlan({
        role: "tick-array-lower",
        publicKey: pubkey(64),
        expectedOwnerProgramId: ROUTEABLE_DEPTH_RAYDIUM_CLMM_PROGRAM_ID,
        minDataLength: 10_240,
        dataFill: 24,
      }),
      accountPlan({
        role: "tick-array-active",
        publicKey: pubkey(65),
        expectedOwnerProgramId: ROUTEABLE_DEPTH_RAYDIUM_CLMM_PROGRAM_ID,
        minDataLength: 10_240,
        dataFill: 25,
      }),
      accountPlan({
        role: "tick-array-upper",
        publicKey: pubkey(66),
        expectedOwnerProgramId: ROUTEABLE_DEPTH_RAYDIUM_CLMM_PROGRAM_ID,
        minDataLength: 10_240,
        dataFill: 26,
      }),
    ]),
    buildMockAccountBundle("meteora-dlmm-three-bin-array-v1", [
      accountPlan({
        role: "source-config",
        publicKey: findSourceConfigPda(TEST_FEED_ID, 2, TARGET_PROGRAM_ID)[0],
        expectedOwnerProgramId: TARGET_PROGRAM_ID,
        minDataLength: 384,
        dataFill: 30,
      }),
      accountPlan({
        role: "lb-pair",
        publicKey: pubkey(51),
        expectedOwnerProgramId: METEORA_DLMM_PROGRAM_ID,
        minDataLength: 512,
        dataFill: 31,
      }),
      accountPlan({
        role: "base-vault",
        publicKey: pubkey(52),
        expectedOwnerProgramId: SPL_TOKEN_PROGRAM_ID,
        minDataLength: 165,
        dataFill: 32,
      }),
      accountPlan({
        role: "quote-vault",
        publicKey: pubkey(53),
        expectedOwnerProgramId: SPL_TOKEN_PROGRAM_ID,
        minDataLength: 165,
        dataFill: 33,
      }),
      accountPlan({
        role: "lower-bin-array",
        publicKey: pubkey(55),
        expectedOwnerProgramId: METEORA_DLMM_PROGRAM_ID,
        minDataLength: 512,
        dataFill: 34,
      }),
      accountPlan({
        role: "active-bin-array",
        publicKey: pubkey(54),
        expectedOwnerProgramId: METEORA_DLMM_PROGRAM_ID,
        minDataLength: 512,
        dataFill: 35,
      }),
      accountPlan({
        role: "upper-bin-array",
        publicKey: pubkey(56),
        expectedOwnerProgramId: METEORA_DLMM_PROGRAM_ID,
        minDataLength: 512,
        dataFill: 36,
      }),
    ]),
    buildMockAccountBundle("openbook-l2-book-v1", [
      accountPlan({
        role: "source-config",
        publicKey: findSourceConfigPda(TEST_FEED_ID, 3, TARGET_PROGRAM_ID)[0],
        expectedOwnerProgramId: TARGET_PROGRAM_ID,
        minDataLength: SOURCE_CONFIG_HEADER_LEN,
        dataFill: 40,
      }),
      accountPlan({
        role: "market",
        publicKey: pubkey(91),
        expectedOwnerProgramId: OPENBOOK_V2_PROGRAM_ID,
        minDataLength: OPENBOOK_V2_MARKET_LEN,
        dataFill: 41,
      }),
      accountPlan({
        role: "bids",
        publicKey: pubkey(92),
        expectedOwnerProgramId: OPENBOOK_V2_PROGRAM_ID,
        minDataLength: OPENBOOK_V2_BOOK_SIDE_LEN,
        dataFill: 42,
      }),
      accountPlan({
        role: "asks",
        publicKey: pubkey(93),
        expectedOwnerProgramId: OPENBOOK_V2_PROGRAM_ID,
        minDataLength: OPENBOOK_V2_BOOK_SIDE_LEN,
        dataFill: 43,
      }),
      accountPlan({
        role: "event-heap",
        publicKey: pubkey(94),
        expectedOwnerProgramId: OPENBOOK_V2_PROGRAM_ID,
        minDataLength: OPENBOOK_V2_EVENT_HEAP_LEN,
        dataFill: 44,
      }),
    ]),
  ]);
  const accountBundleHashes = accountBundles.map((bundle) => ({
    fixtureId: bundle.fixtureId,
    accountCount: bundle.accountCount,
    bundleHash: bundle.bundleHash,
  }));
  const accountBundleSetHash = computeRouteableDepthAccountBundleSetHash(
    accountBundleHashes.map((entry) => ({
      fixtureId: entry.fixtureId,
      bundleHash: entry.bundleHash,
    })),
  );
  const report = {
    schema: "mimir-routeable-depth-adapter-fixtures-report-v1",
    mode: "offline-pinned-adapter-fixtures",
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      note:
        "Offline SDK decoded-level traversal and fixture hashing only; no live account acquisition, provider parser, CPI, signature, transaction, or on-chain admission path.",
    },
    hashDomains: {
      fixture: ROUTEABLE_DEPTH_ADAPTER_FIXTURE_HASH_DOMAIN,
      fixtureSet: ROUTEABLE_DEPTH_ADAPTER_FIXTURE_SET_HASH_DOMAIN,
      traversal: ROUTEABLE_DEPTH_TRAVERSAL_HASH_DOMAIN,
      traversalSet: ROUTEABLE_DEPTH_TRAVERSAL_SET_HASH_DOMAIN,
      accountData: ROUTEABLE_DEPTH_ACCOUNT_DATA_HASH_DOMAIN,
      accountBundle: ROUTEABLE_DEPTH_ACCOUNT_BUNDLE_HASH_DOMAIN,
      accountBundleSet: ROUTEABLE_DEPTH_ACCOUNT_BUNDLE_SET_HASH_DOMAIN,
    },
    fixtureSetHash,
    traversalSetHash,
    accountBundleSetHash,
    config: {
      targetCluster: ROUTEABLE_DEPTH_TARGET_CLUSTER,
      targetProgramId: TARGET_PROGRAM_ID.toBase58(),
      sourceConfigFeedIdHex: Buffer.from(TEST_FEED_ID).toString("hex"),
      targetBps: TARGET_BPS,
      acceptedNotional: ACCEPTED_NOTIONAL,
      manipulationSafetyFactor: MANIPULATION_SAFETY_FACTOR,
      minLiquidityAgeSlots: MIN_LIQUIDITY_AGE_SLOTS,
      traversalCurrentSlot: CURRENT_SLOT,
      accountAcquisitionCommitment: ACCOUNT_ACQUISITION_COMMITMENT,
    },
    fixtureHashes,
    traversalHashes,
    traversals,
    accountBundleHashes,
    accountBundles,
    fixtures,
    remainingGates: [
      "live CLMM/DLMM/book account acquisition for production markets",
      "aged production liquidity calibration",
      "on-chain TierA admission proof wiring",
    ],
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, stringifyRouteableDepthRangeEvidenceReport(report));
  console.log(`routeable depth adapter fixtures report: ${REPORT_PATH}`);
  console.log(`fixture set hash: ${fixtureSetHash}`);
  console.log(`eligible fixtures: ${fixtureHashes.filter((entry) => entry.eligible).length}/${fixtures.length}`);
  if (!fixtures.every((fixture) => fixture.evaluation.eligible)) {
    process.exitCode = 2;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
