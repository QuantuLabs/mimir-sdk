import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Address } from "@solana/kit";
import { bytesAddress, canonicalJson, domainHash } from "../src/beta/bytes.js";
import { decodeMimirBetaCaptureCandidate, deriveMimirBetaCaptureReadPlan, mimirBetaCapturePoolCoreLayout,
  mimirBetaCaptureScanDescriptors, orcaSqrtPriceX64FromTickIndex, raydiumSqrtPriceX64FromTickIndex, revalidateMimirBetaCapture,
  revalidateMimirBetaCaptureCandidate, selectMimirBetaCaptureCohort } from "../src/beta/capture.js";
import { MIMIR_BETA_MPL_CORE_PROGRAM_ID, MIMIR_BETA_SYSTEM_PROGRAM_ID } from "../src/beta/deployment.js";
import { createInjectedPoolDiscovery } from "../src/beta/discovery.js";
import { depthUsdc } from "../src/create/recommend.js";
import { makeBetaCaptureFixture } from "./fixtures/betaCaptureFixtures.js";

const snapshot = JSON.parse(readFileSync(new URL("./fixtures/orcaJupsolDepthSnapshot.json", import.meta.url), "utf8")) as
  { slot: number; accounts: { address: Address; owner: Address; executable: boolean; data: string }[] };
const rows = new Map(snapshot.accounts.map((row) => [row.address, { ...row, data: new Uint8Array(Buffer.from(row.data, "base64")) }]));
const POOL = "DtYKbQELgMZ3ihFUrCcCs9gy4djcUuhwgR7UpxVpP2Tg" as Address, CLOCK = "SysvarC1ock11111111111111111111111111111111" as Address;
const SOL = "So11111111111111111111111111111111111111112" as Address, JUPSOL = "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v" as Address;
const unix = new DataView(rows.get(CLOCK)!.data.buffer).getBigInt64(32, true);
const context = { observedSlot: BigInt(snapshot.slot), observedUnixTimestamp: unix };
const descriptor = mimirBetaCaptureScanDescriptors("mainnet-beta").find((d) => d.family === "orca-whirlpool")!;
const near = (actual: bigint, sol: number, label: string) => {
  const relative = Math.abs(Number(actual) / 1e9 / sol - 1);
  console.log(`${label}: ${actual} lamports, expected ${sol} SOL, off ${(relative * 100).toFixed(5)} %`);
  assert.ok(relative <= 1e-4, label);
};
const pair = { baseMint: JUPSOL, quoteMint: SOL };
const plan = deriveMimirBetaCaptureReadPlan({ descriptor, primary: rows.get(POOL)!, pair, context });
const candidate = await decodeMimirBetaCaptureCandidate({ descriptor, pair, context, expectedPlan: plan, accounts: plan.allAddresses.map((a) => rows.get(a)!) });
assert.equal(candidate.minDepthTo50BpsNative, 1_536_979_874n);
near(candidate.depthTo50BpsEstimateNative!, 457.873562, "estimate");

// Uniform liquidity: estimate and floor agree to rounding, in both orientations.
for (const family of ["orca-whirlpool", "raydium-clmm"] as const) for (const reverse of [false, true]) {
  const f = await makeBetaCaptureFixture(family, { seed: 20, reverseStorage: reverse });
  const c = await decodeMimirBetaCaptureCandidate(f.input);
  const off = c.depthTo50BpsEstimateNative! - c.minDepthTo50BpsNative;
  assert.ok(c.minDepthTo50BpsNative > 0n && off >= 0n && off <= 2n, `${family} ${reverse}: ${off}`);
}
// Synthetic tick walls against the exact quote-per-base path, both venues and both storage orders.
const put128 = (bytes: Uint8Array, offset: number, value: bigint) => {
  const v = BigInt.asUintN(128, value), view = new DataView(bytes.buffer, bytes.byteOffset);
  view.setBigUint64(offset, v & ((1n << 64n) - 1n), true); view.setBigUint64(offset + 8, v >> 64n, true);
};
const withTicks = async (family: "orca-whirlpool" | "raydium-clmm", currentTick: number, liquidity: bigint, reverse: boolean,
  nets: readonly (readonly [number, bigint])[], baseDecimals = 6, sqrtOffset?: bigint) => {
  const orca = family === "orca-whirlpool", big = 100_000_000_000_000_000n;
  const f = await makeBetaCaptureFixture(family, { seed: 28, reverseStorage: reverse, currentTick, tickSpacing: 1, curveLiquidity: liquidity,
    baseDecimals, baseAmount: big, quoteAmount: big });
  const tickToSqrt = orca ? orcaSqrtPriceX64FromTickIndex : raydiumSqrtPriceX64FromTickIndex;
  const accounts = f.input.accounts.map((row) => ({ ...row, data: row.data.slice() }));
  const primary = accounts.find((row) => row.address === f.input.expectedPlan.pool)!;
  put128(primary.data, orca ? 65 : 253, sqrtOffset === undefined ? tickToSqrt(currentTick) : tickToSqrt(currentTick + 1) - sqrtOffset);
  for (const row of accounts) if (row.data.length === 82) new DataView(row.data.buffer).setBigUint64(36, big * 10n, true);
  for (const [tick, net] of nets) {
    const span = orca ? 88 : 60, start = Math.floor(tick / span) * span;
    const array = accounts.find((row) => row.address === f.fixtureAccounts.find((a) => a.fixtureIndex === start)!.address)!.data;
    const offset = orca ? 12 + (tick - start) * 113 : 44 + (tick - start) * 168;
    if (orca) array[offset] = 1; else new DataView(array.buffer).setInt32(offset, tick, true);
    put128(array, offset + (orca ? 1 : 4), net); put128(array, offset + (orca ? 17 : 20), net < 0n ? -net : net);
  }
  const expectedPlan = deriveMimirBetaCaptureReadPlan({ descriptor: f.input.descriptor, primary, pair: f.input.pair, context: f.input.context });
  return decodeMimirBetaCaptureCandidate({ ...f.input, accounts, expectedPlan });
};
const L = 1_000_000_000_000n, WALL = 10n ** 18n;
for (const family of ["orca-whirlpool", "raydium-clmm"] as const) {
  const wall = await withTicks(family, 0, L, true, [[-55, 999n * L], [0, -999n * L], [50, WALL], [55, -WALL]]);
  const over = await withTicks(family, 0, L, true, [[-55, WALL], [-50, -WALL], [1, 999n * L], [55, -999n * L]]);
  const past = await withTicks(family, 0, L, true, [[-55, 999n * L], [0, -999n * L], [51, WALL], [55, -WALL]], 6, 1n);
  const small = await withTicks(family, 184_216, 10_000_000n, false, Array.from({ length: 50 }, (_, i) => [184_216 - i, i % 2 === 0 ? 1n : -1n] as const), 0);
  console.log(family, ...[wall, over, past, small].map((c) => `${c.minDepthTo50BpsNative}/${c.depthTo50BpsEstimateNative}`));
  assert.equal(wall.depthTo50BpsEstimateNative, 2_496_882_788_171n);
  assert.equal(over.depthTo50BpsEstimateNative, 2_496_882_788n);
  assert.ok(past.depthTo50BpsEstimateNative! > 2_400_000_000_000n);
  assert.equal(small.minDepthTo50BpsNative, 199_999_647n);
  assert.ok(small.depthTo50BpsEstimateNative! >= 249_688_057n && small.depthTo50BpsEstimateNative! <= 249_688_060n);
  for (const c of [wall, over, past, small]) assert.ok(c.depthTo50BpsEstimateNative! >= c.minDepthTo50BpsNative);
}
const f = await makeBetaCaptureFixture("orca-whirlpool", { seed: 21, currentTick: 443_600 });
const edgeRows = f.input.accounts.map((row) => ({ ...row, data: row.data.slice() }));
const edgePool = edgeRows.find((row) => row.address === f.input.expectedPlan.pool)!, sqrt = orcaSqrtPriceX64FromTickIndex(443_600);
new DataView(edgePool.data.buffer).setBigUint64(65, sqrt & ((1n << 64n) - 1n), true);
new DataView(edgePool.data.buffer).setBigUint64(73, sqrt >> 64n, true);
const edgePlan = deriveMimirBetaCaptureReadPlan({ descriptor: f.input.descriptor, primary: edgePool, pair: f.input.pair, context: f.input.context });
const edge = await decodeMimirBetaCaptureCandidate({ ...f.input, accounts: edgeRows, expectedPlan: edgePlan });
assert.deepEqual([edge.minDepthTo50BpsNative, edge.depthTo50BpsEstimateNative], [0n, 0n]);

// The search carries the estimate; hashes read the floor only; revalidation accepts a pool with or without it.
const provider = createInjectedPoolDiscovery({ cluster: "mainnet-beta", evidenceTtlSlots: 10n, maxScanResultsPerFamily: 8,
  getContext: async () => ({ slot: context.observedSlot, unixTimestamp: unix }),
  sources: [{ layouts: mimirBetaCaptureScanDescriptors("mainnet-beta").filter((d) => d.family === "orca-whirlpool").map(mimirBetaCapturePoolCoreLayout),
    loadProgram: async () => ({ executable: true }), scan: async () => [rows.get(POOL)!].map(({ address, owner, data }) => ({ address, owner, data })) }],
  loadCapturePlanAccounts: async ({ plans }) => ({ contextSlot: context.observedSlot,
    accounts: [...new Set(plans.flatMap((p) => [...p.addresses]))].map((a) => rows.get(a)!).map(({ address, owner, executable, data }) => ({ address, owner, executable, data })) }),
});
const search = await provider.searchSpotPools({ ...pair, query: "", maxPools: 1 });
const pool = search.recommendedPools[0]!;
assert.equal(pool.depthTo50BpsEstimateNative, candidate.depthTo50BpsEstimateNative);
const { depthTo50BpsEstimateNative: _, ...without } = pool;
const { searchHash, ...found } = search, bare = (p: object) => { const { depthTo50BpsEstimateNative: _, ...rest } = p as typeof pool; return rest; };
assert.equal(searchHash, await domainHash("MIMIR_BETA_POOL_SEARCH_V1\0",
  canonicalJson({ ...found, pools: found.pools.map(bare), recommendedPools: found.recommendedPools.map(bare) } as never)));
for (const selected of [pool, without, { ...pool, depthTo50BpsEstimateNative: 10n ** 77n }]) for (const serialized of [false, true]) {
  const args = { pools: [selected], minContextSlot: context.observedSlot };
  const { freshPools, pools } = await provider.revalidateSelectedPools(serialized ? canonicalJson(args as never) as never : args);
  assert.deepEqual([freshPools[0]!.evidenceHash, freshPools[0]!.descriptorId], [pool.evidenceHash, pool.descriptorId]);
  assert.deepEqual([pools[0]!.depthTo50BpsEstimateNative, freshPools[0]!.depthTo50BpsEstimateNative], Array(2).fill(candidate.depthTo50BpsEstimateNative));
  assert.deepEqual(bare(pools[0]!), without);
}
const X64 = 57n << 64n;
assert.equal(depthUsdc(pool, "USDC", X64), Number(pool.depthTo50BpsEstimateNative) / 1e9 * 57);
assert.equal(depthUsdc(without, "USDC", X64), 1.536979874 * 57);
assert.equal(depthUsdc({ ...pool, depthTo50BpsEstimateNative: 10n ** 400n }, "USDC", X64), null);
assert.equal(depthUsdc({ ...pool, depthTo50BpsEstimateNative: 10n ** 400n }, SOL), null);
for (const bad of [-1n, 5, "5", null, {}]) assert.equal(depthUsdc({ ...pool, depthTo50BpsEstimateNative: bad } as never, "USDC", X64), 1.536979874 * 57);
assert.equal(depthUsdc({ ...pool, depthTo50BpsEstimateNative: 0n }, "USDC", X64), 0);

// Candidate and cohort revalidation ignore the estimate and nothing else.
const addr = (i: number) => bytesAddress(new Uint8Array(32).fill(i));
for (const family of ["orca-whirlpool", "raydium-clmm"] as const) {
  const { input } = await makeBetaCaptureFixture(family, { seed: 33 });
  const actual = await decodeMimirBetaCaptureCandidate(input);
  const { depthTo50BpsEstimateNative: _, ...absent } = actual;
  for (const expected of [actual, absent, { ...actual, depthTo50BpsEstimateNative: 123n }]) {
    assert.deepEqual(await revalidateMimirBetaCaptureCandidate({ expected, input }), actual);
    await assert.rejects(revalidateMimirBetaCaptureCandidate({ expected: { ...expected, minDepthTo50BpsNative: 1n }, input }), { code: "POOL_STALE" });
  }
  const cohort = selectMimirBetaCaptureCohort(Array.from({ length: 9 }, (_, i) => {
    const group = i < 5 ? 0 : i - 4, a = addr(90 + group * 2), b = addr(91 + group * 2);
    return { ...actual, pool: addr(1 + i), baseVault: addr(30 + i), quoteVault: addr(50 + i), baseMint: a, quoteMint: b,
      canonicalMint0: a, canonicalMint1: b, canonicalPairKey: `${a}:${b}` };
  }));
  const deployment = { cluster: "localnet", mimirProgramId: addr(200), agentRegistryProgramId: addr(201), mplCoreProgramId: MIMIR_BETA_MPL_CORE_PROGRAM_ID,
    systemProgramId: MIMIR_BETA_SYSTEM_PROGRAM_ID, physicalCollection: addr(202), collectionPointer: "c1:aaa" };
  const inPairs = (change: (c: typeof actual) => object) => revalidateMimirBetaCapture({
    preGma: { cohort: { ...cohort, pairs: cohort.pairs.map((p) => ({ ...p, pools: p.pools.map(change) })) }, selectedPools: [], planAddresses: [], roleGraph: [], programs: [] },
    trust: { deployment }, accounts: [{ address: addr(203), owner: addr(204), data: new Uint8Array(), executable: false, lamports: 0n }] } as never);
  // The empty plan list is the check right after the cohort comparison.
  for (const change of [(c: typeof actual) => c, bare, (c: typeof actual) => ({ ...c, depthTo50BpsEstimateNative: 123n })])
    await assert.rejects(inPairs(change), /selected-pool plan set size differs/);
  await assert.rejects(inPairs((c) => ({ ...c, minDepthTo50BpsNative: 1n })), /not self-consistent/);
}

// A tick entry the floor never reads cannot fail the pool; one it reads still does.
for (const tick of [51, 50]) {
  const { input, fixtureAccounts } = await makeBetaCaptureFixture("raydium-clmm", { seed: 34 });
  const active = fixtureAccounts.find((row) => row.fixtureRole === "tick-array-active")!.address;
  const accounts = input.accounts.map((row) => ({ ...row, data: row.data.slice() }));
  const data = accounts.find((row) => row.address === active)!.data, offset = 44 + tick * 168;
  new DataView(data.buffer).setInt32(offset, 999, true);
  put128(data, offset + 20, 1n);
  const decoded = decodeMimirBetaCaptureCandidate({ ...input, accounts });
  if (tick === 50) await assert.rejects(decoded, /stored tick mismatch/);
  else { const c = await decoded; assert.ok(c.minDepthTo50BpsNative > 0n); assert.equal(c.depthTo50BpsEstimateNative, c.minDepthTo50BpsNative); }
}
console.log("clmmDepthEstimate ok");
