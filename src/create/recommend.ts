import { recommendPools, scoreFeed, type FeedScore, type ScorePool } from "../easy/feedInfo.js";
import type { MimirBetaEligiblePool } from "../beta/discovery.js";
import { mimirCurrentPointAdmitted } from "../internal/currentPointCore.js";
import { autoChoice, selectedRecipes, type RowChoice, type RowRecipe } from "./recipes.js";
import { lifecycleDomain, mimirV1Token2022MixRefusal } from "../beta/abi.js";
import { mimirV1NormalizedWeights, mimirV1PricingWeights, mimirV1ProofKind, mimirV1QualifiedShare } from "../beta/classicExecution.js";
import type { Recipe } from "./facade.js";
export { autoChoice };
import { SOL_QUOTE_MINT } from "./helpers.js";

export type ScoredPool = ScorePool & { readonly pool: MimirBetaEligiblePool; readonly choice: RowChoice | null };
export type Recommendation = { pools: MimirBetaEligiblePool[]; choices: Record<string, RowChoice>; score: FeedScore };
export type RecommendRequire = "market-grade" | { minScore?: number; marketGrade?: boolean };

const Q64 = 2 ** 64;
const venueDomain = (family: string) => family.startsWith("raydium-") ? "raydium" : family.startsWith("meteora-") ? "meteora" : family;

/** A pool whose Default row seals current-point (PumpSwap, Raydium AMM v4). */
export const isCurrentPointPool = (pool: MimirBetaEligiblePool) =>
  pool.creation !== undefined && pool.creation.adapterType !== 3 && mimirCurrentPointAdmitted(pool.creation.adapterType, pool.creation.adapterVersion);

/** Row mode the recipe seals: Default spot 0 (current-point 5 on AMM v4/PumpSwap), native-bounded 2, interval 3, current-point 5. */
export function recipeMode(recipe: RowRecipe | "spot" | "dual-native-point" | undefined, pool?: MimirBetaEligiblePool): number {
  return !recipe || recipe === "spot" ? (pool && isCurrentPointPool(pool) ? 5 : 0) : recipe === "native-bounded" || recipe === "dual-native-point" ? 2 : recipe === "current-point" ? 5 : 3;
}

/** Search depth to 50 bps in USDC; SOL-quoted depth goes through Mimir's own SOL/USDC price. */
export function depthUsdc(pool: MimirBetaEligiblePool, usdcMint: string, solUsdcX64?: bigint): number | null {
  if (typeof pool.minDepthTo50BpsNative !== "bigint") return null;
  const estimate = pool.depthTo50BpsEstimateNative;
  const native = Number(typeof estimate === "bigint" && estimate >= 0n ? estimate : pool.minDepthTo50BpsNative);
  const usdc = pool.quoteMint === usdcMint ? native / 1e6 : pool.quoteMint === SOL_QUOTE_MINT && solUsdcX64 ? native / 1e9 * Number(solUsdcX64) / Q64 : null;
  return Number.isFinite(usdc) ? usdc : null;
}

/** Program-fixed pool confidence: CPMM family 1, Orca/CLMM/DAMM 5; DLMM (bin step) is not on the search result. */
export const CONF_BPS: Readonly<Record<number, number>> = { 0: 5, 1: 5, 2: 1, 4: 1, 6: 1, 7: 5 };

export function scoreInput(pool: MimirBetaEligiblePool, choice: RowChoice | null, usdcMint: string, solUsdcX64?: bigint): ScoredPool {
  const confBps = pool.creation ? CONF_BPS[pool.creation.adapterType] : undefined;
  return { pool, choice, exchange: venueDomain(pool.family ?? ""), depth50Usdc: depthUsdc(pool, usdcMint, solUsdcX64), mode: recipeMode(choice?.recipe ?? undefined, pool),
    ...(pool.creation ? { adapterType: pool.creation.adapterType } : {}), ...(choice?.recipe === "dual-native-point" ? { temporalKind: 6 } : {}), ...(confBps === undefined ? {} : { confBps }) };
}

export const passes = (score: FeedScore, require?: RecommendRequire) => {
  if (!require) return true;
  const r = require === "market-grade" ? { marketGrade: true } : require;
  const m = score.marketFit;
  const grade = m.fit !== false && m.eligible === true && m.confFloorBps !== null && m.confFloorBps <= score.fitVerdict.limits.parentMaxConfBps;
  return (!r.marketGrade || grade) && score.score >= (r.minScore ?? 0);
};


const rowChoice = (recipe: Recipe): RowChoice | null => recipe === "default" ? null : { recipe, routeable: false };

/** The set as the V1 program reads it: each pool's proof kind (0 spot, 1 bounded, 9 sampled, 10 current point) and correlation domain. */
export function mimirV1SetShape(pools: readonly MimirBetaEligiblePool[], recipes: readonly Recipe[]) {
  return { kinds: pools.map((pool, i) => mimirV1ProofKind(recipeMode(recipes[i] === "default" ? undefined : recipes[i] as RowRecipe, pool))),
    domains: pools.map((pool) => lifecycleDomain(pool.creation.adapterType)) };
}

/**
 * Weights with which the V1 program publishes this set at its first refresh, or null: its Token-2022 venues mix
 * (`mimirV1Token2022MixRefusal`) and, when it mixes spot with bounded, sampled or current-point pools, those hold more than 5000 bps for
 * every choice of correlation representative. An equal share when it does, else 10,000 per non-spot pool and 1/d per spot pool (d domains).
 */
export function mimirV1SetWeights(pools: readonly MimirBetaEligiblePool[], recipes: readonly Recipe[]): number[] | null {
  if (mimirV1Token2022MixRefusal(pools)) return null;
  const { kinds, domains } = mimirV1SetShape(pools, recipes);
  return mimirV1PricingWeights(kinds, domains, pools.map(() => Math.ceil(10_000 / pools.length)));
}

/** A pool set the V1 program prices with these recipes at its first refresh (`mimirV1SetWeights`). */
export function mimirV1SetPrices(pools: readonly MimirBetaEligiblePool[], recipes: readonly Recipe[]): boolean {
  if (!pools.every((pool) => pool.creation)) return true;
  return recipes.length !== pools.length || mimirV1SetWeights(pools, recipes) !== null;
}

/** The plan's report on a set: distinct exchanges and correlation domains, weights in bps as the program normalizes them, and the lowest non-spot share. */
export function mimirV1SetMix(pools: readonly MimirBetaEligiblePool[], recipes: readonly Recipe[], weights: readonly number[]) {
  const { kinds, domains } = mimirV1SetShape(pools, recipes);
  return { venues: new Set(pools.map((pool) => pool.family)).size, domains: new Set(domains).size, weightsBps: mimirV1NormalizedWeights(weights),
    qualifiedBps: mimirV1QualifiedShare(kinds, domains, weights).minBps };
}
type Scoring = { usdcMint: string; solUsdcX64?: bigint; require?: RecommendRequire };

/** @internal Omitted recipes score the Default fallback on exactly these pools. */
export function scoreRecipes(pools: readonly MimirBetaEligiblePool[], recipes: readonly Recipe[] | undefined, opts: Scoring): FeedScore | null {
  const score = scoreFeed({ pools: pools.map((pool, i) => scoreInput(pool, recipes ? rowChoice(recipes[i]!) : null, opts.usdcMint, opts.solUsdcX64)) });
  return score && passes(score, opts.require) ? score : null;
}

/**
 * The pools a new feed should use, the same pick as the Mimir App: per quote the best-scoring set, USDC unless SOL scores at least 5
 * higher, or costs more to move while the USDC set's depth is under the score's scale. `require` keeps only sets that are market-grade or reach `minScore`; `admit` keeps only the sets it accepts. Null when no set qualifies.
 */
export function recommend(pools: readonly MimirBetaEligiblePool[], opts: Scoring & { single?: boolean; recipe?: Recipe | Recipe[];
  admit?: (pools: readonly MimirBetaEligiblePool[]) => boolean }): Recommendation | null {
  const admit = (set: readonly MimirBetaEligiblePool[]) => (opts.admit?.(set) ?? true) && mimirV1SetPrices(set, selectedRecipes(set, opts.recipe));
  const { usdcMint, solUsdcX64, single = false } = opts;
  const pick = (quote: string) => {
    const candidates = pools.filter((pool) => pool.quoteMint === quote && pool.family && typeof pool.minDepthTo50BpsNative === "bigint")
      .map((pool) => { const { mode: _, ...rest } = scoreInput(pool, null, usdcMint, solUsdcX64); return rest as ScoredPool; });
    type Set = { pools: ScoredPool[]; score: FeedScore };
    const singles = candidates.map((candidate) => ({ pools: [candidate], score: scoreFeed({ pools: [candidate] }) }))
      .filter((e): e is Set => e.score !== null).sort((a, b) => b.score.score - a.score.score);
    const sets = single ? singles : [recommendPools(candidates, undefined, (set) => admit(set.map((e) => e.pool))), ...(opts.require ? singles : [])].filter((e): e is Set => !!e);
    for (const set of sets) {
      const selected = set.pools.map((e) => e.pool);
      if (!admit(selected)) continue;
      const recipes = selectedRecipes(selected, opts.recipe);
      if (recipes.length !== selected.length) continue;
      const score = scoreRecipes(selected, single ? undefined : recipes, opts);
      if (score) return { pools: selected, recipes, score, rank: set.score.score };
    }
    return null;
  };
  const usdc = pick(usdcMint), sol = pick(SOL_QUOTE_MINT);
  const chosen = sol && (!usdc || sol.rank >= usdc.rank + 5 || (usdc.score.factors.depth === 0 && sol.score.costToMove > usdc.score.costToMove)) ? sol : usdc;
  if (!chosen) return null;
  const choices = Object.fromEntries(chosen.pools.flatMap((pool, i) => {
    const choice = rowChoice(chosen.recipes[i]!);
    return choice ? [[pool.pool, choice]] : [];
  }));
  return { pools: chosen.pools, choices, score: chosen.score };
}
