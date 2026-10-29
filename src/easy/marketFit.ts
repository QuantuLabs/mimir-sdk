import { MARKET_RULES, MARKET_STANDARD_STABLE, MARKET_STANDARD_VOLATILE, type MarketRules } from "./marketRules.js";

/**
 * Market fit: can this feed back a lending market (matcher/wrapper 87607828) as created, under a named profile?
 * Pure. Each check is PASS, FAIL (a known fact breaks a rule) or MISSING (the fact was not supplied). Any FAIL → "not-as-is";
 * else any MISSING → "unknown"; else "ready". A missing fact is never guessed from a score.
 */

/** Stable reason codes, in decision order. */
export const MARKET_FIT_FAIL = ["TARGET_PROGRAM", "LAYOUT_VERSION", "FEED_KIND", "LIFECYCLE",
  "RECIPE_UNSUPPORTED", "RISK_PROFILE", "POLICY_INVALID",
  "QUOTE_UNSUPPORTED", "CONVERTER_REQUIRED", "CONVERTER_INVALID", "FEED_OI_UNADMITTED",
  "SOURCE_DEPTH", "SOURCE_LIQUIDITY", "SOURCE_CONDITION", "HISTORY_NOT_READY", "QUORUM", "COVERAGE",
  "CONFIDENCE", "DISPERSION", "STALE", "EXPIRED", "PROOF_INVALID", "COMPONENT_SKEW",
  "ACTIVATION_CAPACITY", "TRADE_CAPACITY", "OI_CAPACITY"] as const;
export const MARKET_FIT_MISSING = ["MISSING_TARGET", "MISSING_LAYOUT_PROJECTION",
  "MISSING_RECIPE", "MISSING_POLICY",
  "MISSING_CONVERTER", "MISSING_OI",
  "MISSING_SOURCE_DEPTH", "MISSING_BINDING", "MISSING_HISTORY", "MISSING_PUBLICATION",
  "MISSING_BOUNDS", "MISSING_CLOCK", "MISSING_PROOF",
  "MISSING_MARKET_TERMS", "MISSING_CAPACITY"] as const;
export type MarketFitFailure = typeof MARKET_FIT_FAIL[number];
export type MarketFitMissing = typeof MARKET_FIT_MISSING[number];
export type MarketFitReason = MarketFitFailure | MarketFitMissing | "READY_PROJECTED" | "READY_VERIFIED";

/** Market terms the verdict refers to. */
export type MarketProfile = {
  name: string;
  imBps: number; mmBps: number;
  /** Market max confidence (parent cap = min(feed max, this)). */
  maxConfBps: number;
  stalenessSec: number;
  collateral: "stable" | "volatile";
  /** BAND+VAULT LP cap: floor(equity × min(kappa, maxTraderOi) / 10000), and the policy max position. */
  kappaBps: number; maxTraderOiBps: number; maxPositionUsdc: number;
  minActivationUsdc: number;
};

export { MARKET_STANDARD_STABLE, MARKET_STANDARD_VOLATILE };
export const MARKET_DEFAULT_PROFILE = MARKET_STANDARD_STABLE;

export type MarketFitRow = {
  /** 0/1/6 spot, 2 native-bounded, 3 interval, 4 sampled, 5 point. */
  mode?: number;
  /** 6 = DUAL (with mode 2). */
  temporalKind?: number;
  adapterType?: number;
  /** Row confidence (a lower bound of the publication's when the row is necessarily included). */
  confBps?: number;
  /** Recipe-bound D50 and the sealed source floor, in quote native atoms. */
  depthNative?: bigint; floorNative?: bigint;
  liquidity?: bigint;
  /** Source condition bits; nonzero fails. */
  condition?: number;
};

export type MarketFitDefinition = {
  kind: "classic" | "composite";
  /** Undefined: not known (the converter need is then missing). */
  quote?: string;
  rows: readonly MarketFitRow[];
  /** Classic variant: 0 canonical (permissionless FeedOI), other values are governed. */
  variant?: number;
  /** Composite CFC configured maxima. */
  cfcMaxConfBps?: number; cfcMaxDispersionBps?: number;
};

export type MarketFitCohort = {
  /** Owner/program, wire layout and lifecycle (active CORE, no notice) checks. */
  target?: { program: boolean; layout: boolean; lifecycle: boolean };
  /** True for an existing feed (READY_VERIFIED), else a projection (READY_PROJECTED). */
  existing?: boolean;
  /** Governed variants: admin admission of the FeedOI. */
  feedOi?: { admitted: boolean };
  /** SOL quote: the embedded SOL/USDC converter, or null when none is selected.
   * `valid` = every row in `rules.converterRecipes` ∧ (canonical or admitted FeedOI) ∧ USDC quote. */
  converter?: { valid: boolean; confBps?: number } | null;
  /** Native/interval/sampled support. `rawSpanSec` is the CPMM native opening span. */
  history?: { supportSec?: number; rawSpanSec?: number; records?: number; afterCreation?: true };
  /** Projected (or read) publication. Symmetric bounds. */
  publication?: { qualifiedSources?: number; qualifiedVenues?: number; coverageBps?: number; dispersionBps?: number; confBps?: number;
    ageSlots?: number; stored?: boolean; proofValid?: boolean; componentSkewSlots?: number };
  /** Authenticated capacity in USDC6: point live D50, sampled floor F. */
  /** `positionUsdc6` / `marketUsdc6`: caps already authenticated (e.g. a point assessment); used before the 3× / 10× D50 rule. */
  capacity?: { d50Usdc6?: bigint; floorUsdc6?: bigint; positionUsdc6?: bigint; marketUsdc6?: bigint };
};

export type MarketFitIntent = {
  profile?: Partial<MarketProfile>;
  policy?: { feedMaxConfBps?: number; maxDispersionBps: number; minCoverageBps: number; deviationBps: number;
    minSources: number; minVenues: number; ageSlots: number };
  seedUsdc?: number; tradeUsdc?: number;
  /** Point: market notional already used; sampled: shared notional after the trade. */
  usedMarketUsdc?: number; sharedUsdc?: number;
};

export type MarketFitVerdict = {
  status: "ready" | "not-as-is" | "unknown";
  reason: MarketFitReason;
  failures: MarketFitFailure[];
  missing: MarketFitMissing[];
  profile: MarketProfile;
  /** The rules revision checked against. */
  rules: string;
  limits: { parentMaxConfBps: number; confBps: number | null; activationDepthUsdc6: bigint | null; positionCapUsdc6: bigint | null;
    marketCapUsdc6: bigint | null };
};

const SPOT = new Set([0, 1, 6]);
const ok = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0;
const int = (x: unknown): x is number => ok(x) && Number.isInteger(x);
const money = (x: unknown): x is number => ok(x) && Number.isFinite(x * 1e6);
const usdc6 = (x: number) => BigInt(Math.round(x * 1e6));
const clean = <T extends object>(o: T | null | undefined) =>
  o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "number" && !ok(v) ? undefined : v])) as T;

/** Composed confidence of two symmetric bounds, rounded outward: a + b + ceil(a·b / 10000). */
export const composeConfBps = (a: number, b: number) => a + b + Math.ceil(a * b / 10_000);

/** Native SOL atoms → USDC6 at the converter's lower bound (Q64): floor(native · lower · 1e6 / (10^decimals · 2^64)). */
export const normalizeSolToUsdc6 = (native: bigint, lowerX64: bigint, decimals = 9) =>
  native * lowerX64 * 1_000_000n / (10n ** BigInt(decimals) << 64n);

export function marketFit(definition: MarketFitDefinition, cohort: MarketFitCohort = {}, intent: MarketFitIntent = {},
  rules: MarketRules = MARKET_RULES): MarketFitVerdict {
  const profile: MarketProfile = { ...rules.profiles.stable, ...intent.profile };
  const fail = new Set<MarketFitFailure>(), miss = new Set<MarketFitMissing>();
  const rows = definition.rows, pol = intent.policy;
  const pub = clean(cohort.publication), h = clean(cohort.history), converter = clean(cohort.converter);
  const profileMax = ok(profile.maxConfBps) ? profile.maxConfBps : 0;
  const parentMaxConfBps = Math.min(ok(pol?.feedMaxConfBps) ? pol.feedMaxConfBps : profileMax, profileMax);
  const limits: MarketFitVerdict["limits"] = { parentMaxConfBps, confBps: null, activationDepthUsdc6: null, positionCapUsdc6: null, marketCapUsdc6: null };

  // 1. Target, layout, kind, lifecycle.
  if (!cohort.target) miss.add("MISSING_TARGET").add("MISSING_LAYOUT_PROJECTION");
  else {
    if (!cohort.target.program) fail.add("TARGET_PROGRAM");
    if (!cohort.target.layout) fail.add("LAYOUT_VERSION");
    if (!cohort.target.lifecycle) fail.add("LIFECYCLE");
  }
  if (rows.length < 1 || rows.length > 5) fail.add("FEED_KIND");

  // 2. Recipe, risk profile, policy.
  const modes = rows.map((r) => r.mode);
  const single = rows.length === 1, m0 = modes[0];
  const point = modes.includes(5), sampled = modes.includes(4);
  const tupleKnown = rows.every((r) => r.mode != null && (r.mode !== 2 || (r.temporalKind != null && r.adapterType != null)));
  const dual = tupleKnown && single && m0 === 2 && rows[0]!.temporalKind === 6;
  const singleProof = tupleKnown && single && m0 === 2 && !dual;
  if (!tupleKnown) miss.add("MISSING_RECIPE");
  else if (single && SPOT.has(m0!)) fail.add("RECIPE_UNSUPPORTED");
  if (rows.some((r) => r.mode != null && (r.mode !== 2 || r.temporalKind != null) && !rules.recipes.some((x) => x.mode === r.mode && (r.temporalKind == null || x.kind === r.temporalKind)
      && (r.adapterType == null || !x.adapters || x.adapters.includes(r.adapterType))))) fail.add("RECIPE_UNSUPPORTED");
  const hr = rules.highRisk;
  if (profile.imBps <= hr.imBps && (profile.maxConfBps > hr.maxConfBps || profile.stalenessSec > hr.maxStalenessSec)) fail.add("RISK_PROFILE");
  const profileOk = profile.maxConfBps > 0 && profile.maxConfBps <= 10_000 && [profile.imBps, profile.stalenessSec].every(ok)
    && [profile.kappaBps, profile.maxTraderOiBps].every(int) && [profile.minActivationUsdc, profile.maxPositionUsdc].every(money);
  if (!profileOk) fail.add("POLICY_INVALID");
  if (definition.kind === "composite") {
    if (!int(definition.cfcMaxConfBps) || (definition.cfcMaxDispersionBps != null && !int(definition.cfcMaxDispersionBps))) miss.add("MISSING_POLICY");
    else if (definition.cfcMaxConfBps > parentMaxConfBps || (pol && (definition.cfcMaxDispersionBps ?? 0) > pol.maxDispersionBps)) fail.add("POLICY_INVALID");
  }
  if (!pol) miss.add("MISSING_POLICY");
  else {
    if (![pol.maxDispersionBps, pol.minCoverageBps, pol.deviationBps, pol.minSources, pol.minVenues, pol.ageSlots].every(int)
        || (pol.feedMaxConfBps != null && !int(pol.feedMaxConfBps))) fail.add("POLICY_INVALID");
    if (pol.deviationBps < rules.deviationBps.min || pol.deviationBps > rules.deviationBps.max || pol.maxDispersionBps <= 0 || pol.ageSlots <= 0 || pol.minCoverageBps > 10_000
        || pol.minSources < 1 || pol.minVenues < 1) fail.add("POLICY_INVALID");
    if (singleProof && (pol.minCoverageBps < rules.singleProof.minCoverageBps
        || pol.maxDispersionBps > rules.singleProof.maxDispersionBps || pol.deviationBps !== rules.singleProof.deviationBps)) fail.add("POLICY_INVALID");
  }

  // 3. Quote, converter, FeedOI.
  const sol = definition.quote === "SOL";
  if (definition.quote == null) miss.add("MISSING_CONVERTER");
  else if (!(definition.kind === "composite" ? rules.quotes.composite : rules.quotes.classic).includes(definition.quote as "USDC")) fail.add("QUOTE_UNSUPPORTED");
  if (sol) {
    if (converter === null) fail.add("CONVERTER_REQUIRED");
    else if (converter === undefined) miss.add("MISSING_CONVERTER");
    else if (!converter.valid) fail.add("CONVERTER_INVALID");
  }
  if (definition.kind === "classic") {
    if (definition.variant == null) miss.add("MISSING_OI");
    else if (definition.variant !== 0 && rules.feedOi.permissionless !== "any") {
      if (!cohort.feedOi) miss.add("MISSING_OI");
      else if (!cohort.feedOi.admitted) fail.add("FEED_OI_UNADMITTED");
    }
  }

  // 4. Sources, history, quorum, coverage.
  for (const r of rows) {
    if (r.depthNative == null || r.floorNative == null) miss.add("MISSING_SOURCE_DEPTH");
    else if (r.depthNative < r.floorNative) fail.add("SOURCE_DEPTH");
    if (r.liquidity === 0n) fail.add("SOURCE_LIQUIDITY");
    if (r.condition != null && r.condition !== 0) fail.add("SOURCE_CONDITION");
  }
  const nativeRows = rows.filter((r) => r.mode === 2 && r.temporalKind !== 6);
  if (nativeRows.length || modes.includes(3) || sampled) {
    const minSupport = rules.history.minSupportSec;
    if (!h || h.supportSec == null || h.afterCreation) miss.add("MISSING_HISTORY");
    else if (h.supportSec < minSupport) fail.add("HISTORY_NOT_READY");
    // CPMM native opening: raw span ≥ support + 14 s (the start shifts 14 s).
    if (!tupleKnown && rows.some((r) => r.mode === 2)) miss.add("MISSING_HISTORY");
    else if (nativeRows.some((r) => r.adapterType === 2)) {
      if (h?.rawSpanSec == null) miss.add("MISSING_HISTORY");
      else if (h.rawSpanSec < minSupport + 14) fail.add("HISTORY_NOT_READY");
    }
    if (sampled) {
      if (h?.records == null) miss.add("MISSING_HISTORY");
      else if (h.records < rules.history.minSampledRecords) fail.add("HISTORY_NOT_READY");
    }
  }
  if (!pub) miss.add("MISSING_PUBLICATION");
  else if (pol) {
    if (pub.qualifiedSources == null || pub.qualifiedVenues == null || pub.coverageBps == null) miss.add("MISSING_PUBLICATION");
    else {
      if (pub.qualifiedSources < pol.minSources || pub.qualifiedVenues < pol.minVenues) fail.add("QUORUM");
      if (pub.coverageBps < pol.minCoverageBps) fail.add("COVERAGE");
    }
  }

  // 5. Confidence, dispersion, freshness, proof.
  let conf = pub?.confBps ?? null;
  if (conf != null && sol && converter) conf = converter.confBps == null ? null : composeConfBps(conf, converter.confBps);
  limits.confBps = conf;
  const confs = rows.map((r) => r.confBps);
  const known = rows.length && confs.every(ok) ? Math.min(...(confs as number[])) : undefined;
  if ((conf != null && conf > parentMaxConfBps) || (ok(known) && known > parentMaxConfBps)) fail.add("CONFIDENCE");
  else if (conf == null) miss.add("MISSING_BOUNDS");
  if (pub?.dispersionBps != null && pol && pub.dispersionBps > pol.maxDispersionBps) fail.add("DISPERSION");
  else if (pub && pub.dispersionBps == null && rows.length > 1) miss.add("MISSING_BOUNDS");
  if (pub) {
    if (pub.ageSlots == null) miss.add("MISSING_CLOCK");
    else if (point ? pub.ageSlots > 0 : pub.ageSlots > Math.min(pol?.ageSlots ?? Infinity, pub.stored ? rules.age.storedSlots : rules.age.liveSlots)) fail.add("STALE");
    if (single && m0 != null && !SPOT.has(m0)) {
      if (pub.proofValid == null) miss.add("MISSING_PROOF");
      else if (!pub.proofValid) fail.add("PROOF_INVALID");
    }
    if (definition.kind === "composite") {
      if (pub.componentSkewSlots == null) miss.add("MISSING_CLOCK");
      else if (pub.componentSkewSlots > rules.age.componentSkewSlots) fail.add("COMPONENT_SKEW");
    }
  }

  // 6. Activation and trade capacity.
  const { seedUsdc, tradeUsdc } = intent;
  const termsOk = money(seedUsdc) && money(tradeUsdc) && [intent.usedMarketUsdc, intent.sharedUsdc].every((x) => x == null || money(x));
  if (!termsOk) miss.add("MISSING_MARKET_TERMS");
  else if (profileOk) {
    const seed = usdc6(seedUsdc), trade = usdc6(tradeUsdc);
    limits.activationDepthUsdc6 = seed / 2n;
    if (seed / 2n < usdc6(profile.minActivationUsdc)) fail.add("ACTIVATION_CAPACITY");
    const lp = seed * BigInt(Math.min(profile.kappaBps, profile.maxTraderOiBps)) / 10_000n;
    let cap = lp < usdc6(profile.maxPositionUsdc) ? lp : usdc6(profile.maxPositionUsdc);
    const c = cohort.capacity;
    if (point || dual) {
      const pos = c?.positionUsdc6 ?? (c?.d50Usdc6 == null ? undefined : 3n * c.d50Usdc6);
      const mkt = c?.marketUsdc6 ?? (c?.d50Usdc6 == null ? undefined : 10n * c.d50Usdc6);
      if (pos == null || (point && mkt == null)) miss.add("MISSING_CAPACITY");
      else {
        if (pos < cap) cap = pos;
        if (point) {
          limits.marketCapUsdc6 = mkt!;
          if (usdc6(intent.usedMarketUsdc ?? 0) + trade > limits.marketCapUsdc6) fail.add("TRADE_CAPACITY");
        }
      }
    } else if (sampled) {
      if (c?.floorUsdc6 == null) miss.add("MISSING_CAPACITY");
      else {
        if (c.floorUsdc6 / 10n < cap) cap = c.floorUsdc6 / 10n;
        limits.marketCapUsdc6 = c.floorUsdc6 / 4n;
        if (usdc6(intent.sharedUsdc ?? tradeUsdc) > limits.marketCapUsdc6) fail.add("OI_CAPACITY");
      }
    }
    limits.positionCapUsdc6 = cap;
    if (trade > cap) fail.add("TRADE_CAPACITY");
  }

  const failures = MARKET_FIT_FAIL.filter((r) => fail.has(r)), missing = MARKET_FIT_MISSING.filter((r) => miss.has(r));
  const status = failures.length ? "not-as-is" : missing.length ? "unknown" : "ready";
  const reason = failures[0] ?? missing[0] ?? (cohort.existing ? "READY_VERIFIED" : "READY_PROJECTED");
  return { status, reason, failures, missing, profile, rules: rules.revision, limits };
}
