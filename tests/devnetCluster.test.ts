import assert from "node:assert/strict";
import { PublicKey } from "@solana/web3.js";
import type { Address } from "@solana/kit";
import { createInjectedPoolDiscovery, type CreateInjectedPoolDiscoveryConfig, type MimirBetaEligiblePool } from "../src/beta/discovery.js";
import { decodeMimirBetaCaptureCandidate, mimirBetaCapturePoolCoreLayout, mimirBetaCaptureScanDescriptors,
  MIMIR_BETA_ORCA_WHIRLPOOLS_CONFIG_MAINNET, type MimirBetaCapturedAccount } from "../src/beta/capture.js";
import { MIMIR_BETA_CLUSTER_TABLES, MIMIR_BETA_DEVNET_CUSDC_V2, mimirBetaVenueProgram } from "../src/beta/cluster.js";
import { MIMIR_BETA_MPL_CORE_PROGRAM_ID, MIMIR_BETA_SYSTEM_PROGRAM_ID, validateMimirBetaDeployment } from "../src/beta/deployment.js";
import { freshAdapterAccounts } from "../src/beta/live.js";
import { addressBytes, bytesAddress } from "../src/beta/bytes.js";
import { isMimirAdmittedFeedCreationCollateralMint, isMimirAdmittedQuoteMint, isMimirClassicFeedQuoteMint,
  resolveMimirProgramProfile } from "../src/constants.js";
import { fixtureAddress, makeBetaCaptureFixture, type BetaCaptureFixture } from "./fixtures/betaCaptureFixtures.js";

const DEVNET_MIMIR = "4kxKWPhWUZMj1x2D2BaCBW9BfeBZ6po4WagfzkUCsAt4" as Address;
const CLOCK = "SysvarC1ock11111111111111111111111111111111" as Address;

// Profile validation.
const addr = (byte: number) => bytesAddress(Uint8Array.from({ length: 32 }, () => byte));
const deployment = validateMimirBetaDeployment({ cluster: "devnet", mimirProgramId: DEVNET_MIMIR,
  agentRegistryProgramId: "8oo4J9tBB3Hna1jRQ3rWvJjojqM5DYTDJo5cejUuJy3C" as Address, mplCoreProgramId: MIMIR_BETA_MPL_CORE_PROGRAM_ID,
  systemProgramId: MIMIR_BETA_SYSTEM_PROGRAM_ID, physicalCollection: addr(7), collectionPointer: "c1:abc" });
assert.equal(deployment.cluster, "devnet");
assert.throws(() => validateMimirBetaDeployment({ ...deployment, cluster: "testnet" as never }), /unsupported beta cluster/);
assert.equal(resolveMimirProgramProfile({ cluster: "devnet", programId: DEVNET_MIMIR }).cluster, "devnet");
const cusdcV2 = new PublicKey(MIMIR_BETA_DEVNET_CUSDC_V2);
const cusdcV1 = new PublicKey("5W1Mg5LYmczXTGAqjSoTeMi7tXUQx3bfXsLr1MKvV1Tk");
const mainnetUsdc = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const sol = new PublicKey("So11111111111111111111111111111111111111112");
assert(isMimirAdmittedQuoteMint(cusdcV2, "devnet") && isMimirAdmittedQuoteMint(cusdcV1, "devnet") && isMimirAdmittedQuoteMint(sol, "devnet"));
assert(isMimirClassicFeedQuoteMint(cusdcV2, "devnet") && !isMimirClassicFeedQuoteMint(sol, "devnet"));
assert(!isMimirAdmittedQuoteMint(mainnetUsdc, "devnet") && !isMimirAdmittedQuoteMint(cusdcV2, "mainnet"));
assert(isMimirAdmittedFeedCreationCollateralMint(new PublicKey("ADb8dPPZK2LU3BVyuEfwGbQ1FujEAtRDxdhaTreLV9ij"), "devnet"));

// Venue resolution per cluster.
assert.equal(mimirBetaVenueProgram("devnet", "raydium-cpmm"), "DRaycpLY18LhpbydsBWbVJtxpNv9oXPgjRSfpF2bWpYb");
assert.equal(mimirBetaVenueProgram("devnet", "raydium-clmm"), "DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH");
assert.equal(mimirBetaVenueProgram("devnet", "orca-whirlpool"), "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc");
for (const family of ["meteora-dlmm", "meteora-damm-v2", "raydium-amm-v4", "pumpswap"] as const) {
  assert.equal(mimirBetaVenueProgram("devnet", family), null);
}
assert.equal(mimirBetaVenueProgram("mainnet-beta", "raydium-cpmm"), "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C");
assert.equal(MIMIR_BETA_CLUSTER_TABLES.devnet.orcaWhirlpoolsConfig, "FcrweFY1G9HJAHG5inkGB6pKg1HZ6x9UC2WioAfWrGkR");
assert.equal(MIMIR_BETA_CLUSTER_TABLES.devnet.twapMinCoverageBps, 1_000);
assert.equal(MIMIR_BETA_CLUSTER_TABLES["mainnet-beta"].twapMinCoverageBps, 9_000);
assert.equal(MIMIR_BETA_CLUSTER_TABLES.devnet.raydiumCpmmPoolStateLength, 637);
const devnetDescriptors = mimirBetaCaptureScanDescriptors("devnet");
const mainnetDescriptors = mimirBetaCaptureScanDescriptors();
assert.deepEqual(new Set(devnetDescriptors.map((entry) => entry.family)), new Set(["orca-whirlpool", "raydium-clmm", "raydium-cpmm"]));
assert.deepEqual(mimirBetaCaptureScanDescriptors("localnet"), mainnetDescriptors);
assert.deepEqual(mimirBetaCaptureScanDescriptors("mainnet-beta"), mainnetDescriptors);
const devnetHashes = new Set(devnetDescriptors.map((entry) => entry.descriptorHash));
assert(mainnetDescriptors.every((entry) => !devnetHashes.has(entry.descriptorHash)));
assert.equal(devnetDescriptors.find((entry) => entry.family === "raydium-cpmm")!.allocationSize, 637);

// Devnet discovery: CPMM with a cUSDC v2 quote, an Orca feed, and a K=2 cohort.
function config(cluster: "devnet" | "mainnet-beta", fixtures: readonly BetaCaptureFixture[], layoutCluster = cluster): CreateInjectedPoolDiscoveryConfig {
  const byAddress = new Map<Address, MimirBetaCapturedAccount>(fixtures.flatMap((fixture) => fixture.input.accounts.map((row) => [row.address, row] as const)));
  return {
    cluster, evidenceTtlSlots: 5n, maxScanResultsPerFamily: 5,
    sources: fixtures.map((fixture) => ({
      layouts: mimirBetaCaptureScanDescriptors(layoutCluster).filter((entry) => entry.family === fixture.input.descriptor.family)
        .map(mimirBetaCapturePoolCoreLayout),
      loadProgram: async () => ({ executable: true }), scan: async () => [fixture.poolAccount],
    })),
    getContext: async () => ({ slot: 10n, unixTimestamp: 20n }),
    loadCapturePlanAccounts: async (request) => {
      const requested = [...new Set(request.plans.flatMap((plan) => [...plan.addresses]))];
      const rows = requested.flatMap((value) => {
        if (value !== CLOCK) return [byAddress.get(value) ?? []].flat();
        const data = new Uint8Array(40); const view = new DataView(data.buffer); view.setBigUint64(0, 12n, true); view.setBigInt64(32, 20n, true);
        return [{ address: CLOCK, owner: "Sysvar1111111111111111111111111111111111111" as Address, executable: false, data }];
      });
      return { contextSlot: 12n, accounts: rows };
    },
  };
}
const baseMint = fixtureAddress(31);
const cpmm = await makeBetaCaptureFixture("raydium-cpmm", { cluster: "devnet", seed: 51, baseMint, quoteMint: MIMIR_BETA_DEVNET_CUSDC_V2,
  baseAmount: 1_000_000_000_000_000n, quoteAmount: 1_000_000_000_000_000n });
const orca = await makeBetaCaptureFixture("orca-whirlpool", { cluster: "devnet", seed: 61, baseMint, quoteMint: MIMIR_BETA_DEVNET_CUSDC_V2 });
assert.equal(cpmm.poolAccount.owner, "DRaycpLY18LhpbydsBWbVJtxpNv9oXPgjRSfpF2bWpYb");
assert.equal(cpmm.poolAccount.data.length, 637);
const pair = { baseMint, quoteMint: MIMIR_BETA_DEVNET_CUSDC_V2 as Address, query: "", maxPools: 5 as never };
const cpmmOnly = await createInjectedPoolDiscovery(config("devnet", [cpmm])).searchSpotPools(pair);
assert.deepEqual(cpmmOnly.recommendedPools.map((pool) => [pool.family, pool.programId, pool.quoteMint]),
  [["raydium-cpmm", "DRaycpLY18LhpbydsBWbVJtxpNv9oXPgjRSfpF2bWpYb", MIMIR_BETA_DEVNET_CUSDC_V2]]);
assert.equal(cpmmOnly.recommendedPools[0]!.creation.adapterType, 2);
const orcaOnly = await createInjectedPoolDiscovery(config("devnet", [orca])).searchSpotPools(pair);
assert.equal(orcaOnly.recommendedPools.length, 1);
const orcaPool = orcaOnly.recommendedPools[0]! as MimirBetaEligiblePool;
assert(orcaPool.readPlan.auxiliary.some((node) => node.role === "whirlpools-config" && node.address === "FcrweFY1G9HJAHG5inkGB6pKg1HZ6x9UC2WioAfWrGkR"));
const composite = await createInjectedPoolDiscovery(config("devnet", [cpmm, orca])).searchSpotPools(pair);
assert.deepEqual(composite.recommendedPools.map((pool) => pool.family).sort(), ["orca-whirlpool", "raydium-cpmm"]);

// Live-refresh planning on devnet: the adapter tail resolves through the devnet descriptor.
const liveRows = new Map(orca.input.accounts.map((row) => [row.address, row] as const)) as never;
const tail = await freshAdapterAccounts(orcaPool, liveRows, true);
assert.deepEqual(tail.slice(0, orcaPool.creation.staticAccounts.length), orcaPool.creation.staticAccounts.map((entry) => entry.address));
assert(orca.fixtureAccounts.filter((row) => row.fixtureRole.startsWith("tick-array")).every((row) => tail.includes(row.address)));

// Cross-cluster refusal.
assert.throws(() => createInjectedPoolDiscovery(config("mainnet-beta", [cpmm], "devnet")), /complete exact exported family descriptor set/);
assert.throws(() => createInjectedPoolDiscovery(config("devnet", [cpmm], "mainnet-beta")), /complete exact exported family descriptor set/);
const mainnetAmm = await makeBetaCaptureFixture("raydium-amm-v4", { seed: 71 });
assert.throws(() => createInjectedPoolDiscovery(config("devnet", [mainnetAmm], "mainnet-beta")), /complete exact exported family descriptor set/);
await assert.rejects(() => createInjectedPoolDiscovery(config("devnet", [{ ...cpmm,
  poolAccount: { ...cpmm.poolAccount, owner: "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C" as Address } }])).searchSpotPools(pair),
  /UNKNOWN_CAPTURE_ALLOCATION/);
const mainnetConfigData = orca.input.accounts[0]!.data.slice(); mainnetConfigData.set(addressBytes(MIMIR_BETA_ORCA_WHIRLPOOLS_CONFIG_MAINNET), 8);
await assert.rejects(() => decodeMimirBetaCaptureCandidate({ ...orca.input,
  accounts: orca.input.accounts.map((row, index) => index === 0 ? { ...row, data: mainnetConfigData } : row) }));
const devnetOrcaOnMainnet = mainnetDescriptors.find((entry) => entry.family === "orca-whirlpool")!;
await assert.rejects(() => decodeMimirBetaCaptureCandidate({ ...orca.input, descriptor: devnetOrcaOnMainnet }));

console.log("devnet cluster tests passed");
