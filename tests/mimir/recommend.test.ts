// The recommender (the app's pool-score.ts, moved): USDC unless SOL scores at least 5 higher, depth through Mimir's SOL price, require filters.
import assert from 'node:assert/strict';
import { recommend, depthUsdc, recipeMode, CONF_BPS, scoreInput, autoChoice } from '../../src/create/recommend.js';
import { scoreFeed } from '../../src/easy/feedInfo.js';
import { SOL_MINT, USDC_MINT } from './fixtures.js';

const SOL_X64 = BigInt(150) << 64n;
const pool = (pool: string, family: string, quoteMint: string, depthNative: bigint, adapterType = 2) =>
  ({ pool, family, quoteMint, minDepthTo50BpsNative: depthNative, creation: { adapterType, adapterVersion: 1 } }) as never;
const usdc = pool('U1', 'raydium-cpmm', USDC_MINT, 20_000n * 10n ** 6n), sol = (lamports: bigint) => pool('S1', 'orca-whirlpool', SOL_MINT, lamports, 0);

assert.equal(depthUsdc(usdc, USDC_MINT), 20_000);
assert.equal(depthUsdc(sol(10n ** 9n * 100n), USDC_MINT, SOL_X64), 15_000);
assert.equal(depthUsdc(sol(1n), USDC_MINT), null, 'no SOL price: SOL depth unknown');
assert.deepEqual([recipeMode(undefined), recipeMode('native-bounded'), recipeMode('current-point'), recipeMode('orca-marker-quiet')], [0, 2, 5, 3]);
assert.deepEqual(CONF_BPS, { 0: 5, 1: 5, 2: 1, 4: 1, 6: 1, 7: 5 });

const onlyUsdc = recommend([usdc], { usdcMint: USDC_MINT, solUsdcX64: SOL_X64 })!;
assert.deepEqual(onlyUsdc.pools.map((p) => p.pool), ['U1']);
const rule = (solPool: never) => {
  const both = recommend([usdc, solPool], { usdcMint: USDC_MINT, solUsdcX64: SOL_X64 })!;
  const ranked = (p: never) => { const { mode: _, ...rest } = scoreInput(p, autoChoice(p), USDC_MINT, SOL_X64); return scoreFeed({ pools: [rest] })!.score; };
  const u = ranked(usdc), s = ranked(solPool);
  assert.equal(both.pools[0]!.pool, s >= u + 5 ? 'S1' : 'U1', `SOL only at +5 (usdc ${u}, sol ${s})`);
  return s - u;
};
const gaps = [1n, 10n, 150n, 10_000n, 1_000_000n].map((k) => rule(sol(10n ** 9n * k)));
assert.ok(gaps.some((g) => g < 5) && gaps.some((g) => g >= 5), `both sides of the +5 rule exercised: ${gaps}`);
{
  const thin = (usdcDepth: bigint, lamports: bigint) => recommend([pool('U0', 'meteora-dlmm', USDC_MINT, usdcDepth, 3), pool('S0', 'raydium-amm-v4', SOL_MINT, lamports, 4)],
    { usdcMint: USDC_MINT, solUsdcX64: SOL_X64, single: true })!.pools[0]!.pool;
  assert.equal(thin(0n, 5n * 10n ** 8n), 'S0', 'a USDC pool with no depth yields to a deeper SOL pool at the same score');
  assert.equal(thin(50n * 10n ** 6n, 10n ** 8n), 'U0', 'the deeper USDC pool keeps the pick');
}
assert.equal(recommend([sol(10n ** 12n)], { usdcMint: USDC_MINT }), null, 'SOL depth unknown without the SOL price');
assert.equal(recommend([], { usdcMint: USDC_MINT }), null);
assert.deepEqual(recommend([usdc], { usdcMint: USDC_MINT, require: 'market-grade' })?.choices, { U1: { recipe: 'native-bounded', routeable: false } }, 'a single CPMM pool, native-bounded by default, is market-grade');
// Ordinary DLMM stays on Default so quiet pools can still publish. Native is an explicit choice.
const [dlmm, cpmm, clmm] = [3, 2, 1].map((t) => pool(`A${t}`, t === 3 ? 'meteora-dlmm' : t === 2 ? 'raydium-cpmm' : 'raydium-clmm', USDC_MINT, 20_000n * 10n ** 6n, t));
const native = { recipe: 'native-bounded', routeable: false };
assert.deepEqual([autoChoice(dlmm), autoChoice(cpmm), autoChoice(clmm)], [null, native, native], 'DLMM Default, CPMM and CLMM native-bounded:direct');
assert.equal(autoChoice(sol(1n)), null, 'Orca: Default');
assert.deepEqual(recommend([dlmm], { usdcMint: USDC_MINT })!.choices, {}, 'ordinary DLMM uses Default');
assert.deepEqual(recommend([clmm], { usdcMint: USDC_MINT })!.choices, { A1: { recipe: 'native-bounded', routeable: false } });
assert.deepEqual([scoreInput(dlmm, null, USDC_MINT).adapterType, scoreInput(clmm, autoChoice(clmm), USDC_MINT).mode], [3, 2], 'scoreInput passes the adapter type');
assert.equal(recommend([usdc], { usdcMint: USDC_MINT, require: { minScore: 101 } }), null);
// One recipe class per set: CLMM native beside a Default Orca would be a bounded minority the program refuses, so the set seals Default.
const mixed = recommend([clmm, pool('O1', 'orca-whirlpool', USDC_MINT, 20_000n * 10n ** 6n, 0)], { usdcMint: USDC_MINT })!;
assert.ok(mixed.pools.length < 2 || Object.keys(mixed.choices).length === 0, 'a mixed set seals Default on every pool');

// Token-2022 (program processor.rs `token2022_venue_set`): a Token-2022 base or quote is read by any set of Raydium CLMM, Meteora DLMM and
// PumpSwap pools, PumpSwap only as the base; any other venue in the set is refused, the first such pool named, the others kept.
{
  const { mimirV1Token2022MixRefusal, buildMimirBetaClassicSourceArtifacts } = await import('../../src/beta/abi.js');
  const { mimirV1SetPrices, mimirV1SetWeights } = await import('../../src/create/recommend.js');
  const T22 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', SPL = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', depth = 20_000n * 10n ** 6n;
  const FAMILY: Record<number, string> = { 0: 'orca-whirlpool', 1: 'raydium-clmm', 2: 'raydium-cpmm', 3: 'meteora-dlmm', 4: 'raydium-amm-v4', 6: 'pumpswap', 7: 'meteora-damm-v2' };
  const venue = (t: number, side: 'base' | 'quote' | null) => ({ ...pool(`V${t}`, FAMILY[t]!, USDC_MINT, depth, t) as object, baseMint: 'B',
    creation: { adapterType: t, adapterVersion: side ? 1 : 0, tokenProgramId: side ? T22 : SPL, token2022Mint: side === 'quote' ? USDC_MINT : side ? 'B' : null } }) as never;
  const types = [0, 1, 2, 3, 4, 6, 7];
  let cases = 0;
  for (let mask = 1; mask < 1 << types.length; mask++) {
    const set = types.filter((_, i) => mask >> i & 1);
    for (const side of ['base', 'quote'] as const) {
      const off = set.find((t) => ![1, 3, 6].includes(t) || (t === 6 && side === 'quote'));
      const got = mimirV1Token2022MixRefusal(set.map((t) => venue(t, side)));
      assert.equal(got?.pool ?? null, off === undefined ? null : `V${off}`, `${side} ${set}`);
      if (got) assert.equal(got.reason, off === 6 ? 'PumpSwap reads a Token-2022 token only as the base; Raydium CLMM and Meteora DLMM pools can price it as the quote'
        : 'Mimir reads Token-2022 tokens only from Raydium CLMM, Meteora DLMM and PumpSwap pools');
      cases++;
    }
    assert.equal(mimirV1Token2022MixRefusal(set.map((t) => venue(t, null))), null, `classic SPL pair ${set}`);
  }
  assert.equal(cases, 254);
  const [pump, dlmm, clmm, orca] = [venue(6, 'base'), venue(3, 'base'), venue(1, 'base'), venue(0, 'base')];
  // Recipes that price now: PumpSwap's Default is current point, DLMM and CLMM spot. Equal weights leave the point a minority, so the set
  // takes 10,000 for the point and an equal 1/d share for each spot pool (6000 bps for the point after normalization).
  assert.deepEqual([[pump, dlmm, clmm], [pump, clmm], [pump, dlmm], [dlmm, clmm], [pump]].map((set) => mimirV1SetWeights(set, set.map(() => 'default'))),
    [[10_000, 3_333, 3_333], [10_000, 5_000], [10_000, 5_000], [5_000, 5_000], [10_000]]);
  assert.deepEqual([mimirV1SetPrices([pump, dlmm, clmm], ['default', 'default', 'default']), mimirV1SetPrices([pump, dlmm, orca], ['default', 'default', 'default'])], [true, false]);
  // Raydium AMM v4's current point represents Raydium beside a Raydium CLMM spot pool, in either order: 10,000 for the point, 1/3 per spot pool.
  const [ammV4, orcaSpl, clmmSpl, dlmmSpl] = [venue(4, null), venue(0, null), venue(1, null), venue(3, null)];
  assert.deepEqual([[ammV4, orcaSpl, clmmSpl, dlmmSpl], [clmmSpl, orcaSpl, ammV4, dlmmSpl]].map((set) => mimirV1SetWeights(set, set.map(() => 'default'))),
    [[10_000, 3_333, 3_333, 3_333], [3_333, 3_333, 10_000, 3_333]]);
  const picked = recommend([pump, dlmm, clmm, orca], { usdcMint: USDC_MINT })!;
  assert.ok(picked.pools.length > 1 && !picked.pools.includes(orca), `a priced Token-2022 set without the refused Orca pool: ${picked.pools.map((p) => (p as { pool: string }).pool)}`);
  await assert.rejects(buildMimirBetaClassicSourceArtifacts({ programId: 'P', feedId: 'F', baseMint: 'B', quoteMint: USDC_MINT, pools: [pump, dlmm, orca], physicalAccounts: [] } as never),
    (e: { code?: string; message?: string }) => e.code === 'INVALID_ARGUMENT' && e.message === 'INVALID_ARGUMENT:remove pool V0: Mimir reads Token-2022 tokens only from Raydium CLMM, Meteora DLMM and PumpSwap pools');
}
console.log('mimir recommend: ok');
