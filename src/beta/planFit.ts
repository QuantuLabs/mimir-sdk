import type { Address } from "@solana/kit";
import type { MimirBetaAccount } from "./types.js";
import { mimirBetaEligiblePoolConditions, assessMimirBetaCurrentPointProfile, type MimirBetaEligiblePool } from "./discovery.js";
import { mimirBetaSourceQualityFloorBps } from "./creation.js";
import { mimirAutoClassicPolicy, mimirAgeSlots, MIMIR_PARAM_MARGINS } from "./params.js";
import { deriveMimirClassicRecipe } from "./classicExecution.js";
import { lifecycleDomain } from "./abi.js";
import { mimirAuthenticClockUnix, mimirClassicIntervalRow, mimirClassicNativeRowReadiness, mimirClassicNativeTail, isMimirClassicIntervalRecipe, type MimirClassicRowRecipe,
  type MimirClassicNativeReadiness } from "./live.js";
import { conservativeMintOracleSourceConfigFloor, meteoraDlmmPriceFromCumulativeBinX64, meteoraDlmmPriceFromIdX64 } from "../math.js";
import { mimirCurrentPointAdmitted } from "../internal/currentPointCore.js";
import { decodeFeedSnapshotHeader, extractMeteoraDlmmNativeTwapSample, mimirNativeLagEnvelope, MIMIR_NATIVE_CLOCK_ADDRESS, type MimirGenerationCluster } from "../internal/nativeMonoRefreshCore.js";
import { findMimirV1SolFeedPda } from "../v1/composite.js";
import { decodeV1ClassicFeed } from "../v1/decoders.js";
import { MIMIR_V1_FEED_IMAGE_LEN, MIMIR_V1_PLAN_IMAGE_LEN } from "../v1/build.js";
import { CFG_OFFSET_QUOTE_MINT, CLASSIC_OWNER, RING_OFFSET_LAST_CONFIDENCE_BPS } from "../v1/layout/classic.js";
import { MIMIR_MAINNET_CLASSIC_POLICY } from "../create/policy.js";
import { addressBytes, bytesEqual } from "./bytes.js";
import { marketFit, type MarketFitCohort, type MarketFitDefinition, type MarketFitIntent, type MarketFitRow, type MarketFitVerdict } from "../easy/marketFit.js";
import { MARKET_RULES, type MarketRules } from "../easy/marketRules.js";

const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" as Address;

/** What the V1 create path would seal: pools in row order, one recipe each (null = spot), quote and variant. */
export type PlanFitPlan = Readonly<{
  pools: readonly MimirBetaEligiblePool[];
  recipes?: readonly (MimirClassicRowRecipe | null)[];
  quote: "USDC" | "SOL" | string;
  programId: Address;
  /** `"new"` = the first free variant ≥ 1 (the V1 create default). */
  variant: number | "new";
  cluster?: MimirGenerationCluster;
}>;

export type PlanFitResult = Readonly<{
  definition: MarketFitDefinition; cohort: MarketFitCohort;
  intents: Readonly<{ default: MarketFitIntent; other: MarketFitIntent }>;
  asOfSlot: bigint;
}>;

const solFeed = (programId: Address) => findMimirV1SolFeedPda(programId, USDC_MINT).then(([x]) => x);
const recipesOf = (plan: PlanFitPlan) => plan.pools.map((_, i) => plan.recipes?.[i] ?? "spot");

async function observationOf(pool: MimirBetaEligiblePool): Promise<Address | undefined> {
  if (pool.creation.adapterType === 2) return pool.creation.observationState ?? undefined;
  return (await mimirClassicNativeTail(pool))[0];
}

/** Accounts the verdict needs beyond the pool accounts: native observations, the SOL converter feed (SOL quote) and the Clock. */
export async function planFitReads(plan: PlanFitPlan): Promise<Address[]> {
  const recipes = recipesOf(plan);
  const obs = await Promise.all(plan.pools.map((p, i) => recipes[i] === "native-bounded" ? observationOf(p) : undefined));
  return [...new Set([...obs.filter((x): x is Address => !!x), ...(plan.quote === "SOL" ? [await solFeed(plan.programId)] : []), MIMIR_NATIVE_CLOCK_ADDRESS])];
}

/** (mode, temporal kind) from the SDK recipe table: the arms over every external width must agree on the class (spot / other). */
function tupleOf(pool: MimirBetaEligiblePool, recipe: MimirClassicRowRecipe, point: boolean, cluster: MimirGenerationCluster) {
  const t = pool.creation.adapterType, v = pool.creation.adapterVersion;
  const tm = isMimirClassicIntervalRecipe(recipe) ? mimirClassicIntervalRow({ adapterType: t, adapterVersion: v, adapterAccounts: [], recipe, cluster }).temporal?.version
    : point ? 4 : undefined;
  const found = new Map<string, { mode: number; temporalKind: number }>();
  for (let e = 1; e <= 12; e++) {
    try {
      const r = deriveMimirClassicRecipe({ role: "primary", adapterType: t, adapterVersion: v, externalWidth: e, ...(tm !== undefined ? { temporalModuleVersion: tm } : {}),
        currentPoint: point, minSlotGap: point ? 0 : 1, ...(recipe === "dual-native-point" ? { dual: true } : {}) });
      if (recipe === "native-bounded" && r.mode !== 2) continue;
      if (recipe === "spot" && !point && ![0, 1, 6].includes(r.mode)) continue;
      found.set(`${[0, 1, 6].includes(r.mode) ? "spot" : r.mode}/${r.temporalKind}`, { mode: r.mode, temporalKind: r.temporalKind });
    } catch { /* no arm at this width */ }
  }
  return found.size === 1 ? [...found.values()][0]! : undefined;
}

/** DLMM native quality from the same oracle read: bin step, widened by the lag envelope when spot is > 50 bps off the window mean. */
function dlmmNativeConfBps(pool: Uint8Array, oracle: Uint8Array, nowUnix: bigint, cluster: MimirGenerationCluster): number {
  const s = extractMeteoraDlmmNativeTwapSample({ oracleData: oracle, currentTimestamp: nowUnix, cluster });
  const v = new DataView(pool.buffer, pool.byteOffset, pool.byteLength), step = v.getUint16(80, true);
  const mean = meteoraDlmmPriceFromCumulativeBinX64(s.newCumulativeBin - s.oldCumulativeBin, s.newTimestamp - s.oldTimestamp, step);
  return mimirNativeLagEnvelope(mean, meteoraDlmmPriceFromIdX64(v.getInt32(76, true), step), Math.min(step, 10_000), 0xffff)?.confidenceBps ?? Math.min(step, 10_000);
}

/**
 * Builds the market-fit definition, cohort and intents from a V1 create plan and one batched read (`planFitReads` + pool accounts).
 * Pure (no RPC). `accounts` undefined = the read failed (facts MISSING); an address read as null = known absent (FAIL where it matters).
 */
export async function planFit(plan: PlanFitPlan & Readonly<{ accounts: ReadonlyMap<string, MimirBetaAccount | null> | undefined; slot: bigint;
  slotMs?: number; rules?: MarketRules }>): Promise<PlanFitResult> {
  const rules = plan.rules ?? MARKET_RULES, cluster = plan.cluster ?? "mainnet", acc = plan.accounts;
  const recipes = recipesOf(plan), n = plan.pools.length, sol = plan.quote === "SOL";
  const nowUnix = (() => { try { return acc && mimirAuthenticClockUnix(acc.get(MIMIR_NATIVE_CLOCK_ADDRESS), plan.slot, "Clock"); } catch { return undefined; } })();
  const pointPlan = recipes.includes("current-point") || plan.pools.some((p) => p.creation.adapterType !== 3 && mimirCurrentPointAdmitted(p.creation.adapterType, p.creation.adapterVersion));
  const points = plan.pools.map((p, i) => recipes[i] === "current-point" || (pointPlan && recipes[i] === "spot" && p.creation.adapterType !== 3
    && mimirCurrentPointAdmitted(p.creation.adapterType, p.creation.adapterVersion)));
  const floorConf = (p: MimirBetaEligiblePool) => { try { return mimirBetaSourceQualityFloorBps(p.family, acc?.get(p.pool)?.data).confidenceBps; } catch { return undefined; } };

  const rows: MarketFitRow[] = plan.pools.map((p, i) => {
    const tuple = tupleOf(p, recipes[i]!, points[i]!, cluster);
    return { ...(tuple ?? {}), adapterType: p.creation.adapterType, confBps: floorConf(p), depthNative: p.minDepthTo50BpsNative,
      floorNative: conservativeMintOracleSourceConfigFloor(p.minDepthTo50BpsNative, MIMIR_PARAM_MARGINS.depthFloorBps),
      liquidity: p.minLiquidityNative, condition: mimirBetaEligiblePoolConditions(p) };
  });
  const variant = plan.variant === "new" ? 1 : plan.variant;
  const definition: MarketFitDefinition = { kind: "classic", quote: plan.quote, rows, variant };

  // Native rows: readiness from the observation in the same read; not read → MISSING.
  const native: { ready: MimirClassicNativeReadiness | null; conf?: number }[] = [];
  let nativeMissing = false;
  for (const [i, p] of plan.pools.entries()) {
    if (rows[i]!.mode !== 2 || rows[i]!.temporalKind === 6) continue;
    const obs = await observationOf(p).catch(() => undefined);
    if (!acc || nowUnix === undefined || !obs || !acc.has(obs) || !acc.get(p.pool)) { nativeMissing = true; continue; }
    let ready: MimirClassicNativeReadiness | null = null;
    try { ready = mimirClassicNativeRowReadiness({ row: i, pool: p, poolAccount: acc.get(p.pool), observation: obs, observationAccount: acc.get(obs), nowUnix, cluster }); }
    catch { /* identity changed or unsound: the row cannot prove */ }
    let conf: number | undefined;
    if (ready?.ready && p.creation.adapterType === 3) { try { conf = dlmmNativeConfBps(acc.get(p.pool)!.data, acc.get(obs)!.data, nowUnix, cluster); } catch { /* no window */ } }
    // ponytail: CLMM/CPMM native confidence is not projected here (MISSING_BOUNDS); add their quality calls when needed.
    native.push({ ready, ...(conf !== undefined ? { conf } : {}) });
  }
  const support = (r: MimirClassicNativeReadiness | null) => r?.ready && r.maxEligibleSpanSecs != null ? Number(r.maxEligibleSpanSecs) : 0;
  const modes = rows.map((r) => r.mode);
  const history: MarketFitCohort["history"] = modes.some((m) => m === 3 || m === 4) ? { afterCreation: true }
    : native.length && !nativeMissing ? { supportSec: Math.min(...native.map((x) => support(x.ready))), rawSpanSec: Math.min(...native.map((x) => support(x.ready))) }
    : undefined;

  // Converter (SOL quote).
  let converter: MarketFitCohort["converter"], solLowerX64: bigint | undefined;
  if (sol && acc) {
    const address = await solFeed(plan.programId), a = acc.get(address);
    if (!acc.has(address)) converter = undefined;
    else if (!a) converter = null;
    else {
      try {
        const f = decodeV1ClassicFeed(a.data, address), h = decodeFeedSnapshotHeader(f.prefix);
        const usdc = bytesEqual(f.definition.feedImage.subarray(CFG_OFFSET_QUOTE_MINT, CFG_OFFSET_QUOTE_MINT + 32), addressBytes(USDC_MINT));
        const recipeOk = f.rows.every((r) => rules.converterRecipes.some((x) => x.adapterType === r.descriptor.adapterType
          && x.adapterVersion === r.descriptor.adapterVersion && x.mode === r.descriptor.mode));
        const p = h.priceX64, lo = h.priceLowerX64, hi = h.priceUpperX64;
        const stored = p && lo && hi ? Number(((p - lo > hi - p ? p - lo : hi - p) * 10_000n + p - 1n) / p) : undefined;
        const confs = [stored, ...f.rows.map((r) => r.ring[RING_OFFSET_LAST_CONFIDENCE_BPS]! | r.ring[RING_OFFSET_LAST_CONFIDENCE_BPS + 1]! << 8)].filter((x): x is number => x !== undefined);
        converter = { valid: a.owner === plan.programId && !a.executable && recipeOk && usdc, ...(confs.length ? { confBps: Math.max(...confs) } : {}) };
        solLowerX64 = lo || undefined;
      } catch { converter = { valid: false }; }
    }
  }

  // Publication: one row is refreshed in the trade transaction (age 0); several rows have no projectable aggregate.
  const single = n === 1, spot = single && [0, 1, 6].includes(modes[0] ?? -1);
  const venues = new Set(plan.pools.map((p) => { try { return lifecycleDomain(p.creation.adapterType); } catch { return -1; } })).size;
  const proofValid = single ? (modes[0] === 2 && rows[0]!.temporalKind !== 6 ? (native[0] ? native[0].ready !== null && native[0].ready.ready : undefined) : true) : undefined;
  const pubConf = single ? (points[0] ? rows[0]!.confBps : native[0]?.conf) : undefined;
  const publication: MarketFitCohort["publication"] = { qualifiedSources: n, qualifiedVenues: venues, coverageBps: 10_000, ageSlots: 0, stored: false,
    ...(single ? { dispersionBps: 0 } : {}), ...(pubConf !== undefined ? { confBps: pubConf } : {}), ...(proofValid !== undefined && !spot ? { proofValid } : {}) };

  // Point capacity: the SDK's own point assessment (SOL quote at the converter's lower bound).
  let capacity: MarketFitCohort["capacity"];
  if (points.some(Boolean)) {
    try {
      const a = assessMimirBetaCurrentPointProfile(plan.pools, { quoteDecimals: sol ? 9 : 6, ...(sol && solLowerX64 ? { quoteToUsdcLowerX64: solLowerX64 } : {}) });
      if (a.caps) capacity = { positionUsdc6: a.caps.positionUsdc6, marketUsdc6: a.caps.sharedUsdc6 };
    } catch { /* SOL quote without a converter price: MISSING_CAPACITY */ }
  }

  const cohort: MarketFitCohort = {
    target: { program: plan.programId === rules.mimirProgram, lifecycle: true,
      layout: rules.layout.configImageBytes === MIMIR_V1_FEED_IMAGE_LEN && rules.layout.planImageBytes === MIMIR_V1_PLAN_IMAGE_LEN && rules.layout.prefixBytes === CLASSIC_OWNER },
    existing: false, ...(variant !== 0 ? { feedOi: { admitted: false } } : {}),
    ...(converter !== undefined ? { converter } : {}), ...(history ? { history } : {}), publication, ...(capacity ? { capacity } : {}),
  };

  // Intent: the auto policy the create path seals, with the market's single-proof clamp.
  let policy: MarketFitIntent["policy"];
  try {
    const sealed = mimirAutoClassicPolicy({ rows: plan.pools.map((p, i) => ({ family: p.family, pool: p.pool, poolData: acc?.get(p.pool)?.data, recipe: recipes[i] })),
      slotMs: plan.slotMs ?? 400, base: MIMIR_MAINNET_CLASSIC_POLICY as never }).policy;
    const proof = single && modes[0] === 2 && rows[0]!.temporalKind !== 6;
    policy = { feedMaxConfBps: sealed.maxConfidenceBps,
      maxDispersionBps: proof ? Math.min(sealed.maxDispersionBps, rules.singleProof.maxDispersionBps) : sealed.maxDispersionBps,
      minCoverageBps: proof ? Math.max(sealed.minCoverageRatioBps, rules.singleProof.minCoverageBps) : sealed.minCoverageRatioBps,
      deviationBps: rules.deviationBps.market, minSources: n, minVenues: venues, ageSlots: sealed.maxSnapshotAgeSlots ?? mimirAgeSlots(plan.slotMs ?? 400) };
  } catch { policy = undefined; }
  const pointTerms = points.some(Boolean) || modes.includes(4) || rows.some((r) => r.temporalKind === 6), terms = pointTerms ? rules.terms.point : rules.terms.band;
  // Point markets activate at min(cap, smallest trade).
  const intent = (profile: "stable" | "volatile"): MarketFitIntent => ({ profile: { ...rules.profiles[profile], ...(pointTerms ? { minActivationUsdc: terms.tradeUsdc } : {}) },
    ...(policy ? { policy } : {}), ...terms, usedMarketUsdc: 0 });
  return { definition, cohort, intents: { default: intent(sol ? "volatile" : "stable"), other: intent(sol ? "stable" : "volatile") }, asOfSlot: plan.slot };
}

/** One-call verdict on the reference profile (collateral = the feed's quote), plus the other collateral's. */
export function marketFitForPlan(fit: PlanFitResult, rules: MarketRules = MARKET_RULES): Readonly<{ verdict: MarketFitVerdict; other: MarketFitVerdict }> {
  return { verdict: marketFit(fit.definition, fit.cohort, fit.intents.default, rules), other: marketFit(fit.definition, fit.cohort, fit.intents.other, rules) };
}
