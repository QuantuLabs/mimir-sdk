import type { Address } from "@solana/kit";
import bs58 from "bs58";
import { decodeV1ClassicFeed, decodeV1CompositeFeed } from "../v1/decoders.js";
import * as K from "../v1/layout/classic.js";
import { decodePrice, MimirError, readFeeds, type MimirAccount, type PriceOptions } from "./price.js";
import { getPrice } from "./refresh.js";

const FAMILY = ["orca-whirlpool", "raydium-clmm", "raydium-cpmm", "meteora-dlmm", "raydium-amm-v4", undefined, "pumpswap", "meteora-damm-v2"] as const;
const VENUE: Record<string, string> = { "orca-whirlpool": "Orca Whirlpool", "raydium-clmm": "Raydium CLMM", "raydium-cpmm": "Raydium CPMM",
  "meteora-dlmm": "Meteora DLMM", "meteora-damm-v2": "Meteora DAMM v2", pumpswap: "PumpSwap", "raydium-amm-v4": "Raydium AMM v4" };
const EXCHANGE: Record<string, string> = { "orca-whirlpool": "Orca", "raydium-clmm": "Raydium", "raydium-cpmm": "Raydium",
  "raydium-amm-v4": "Raydium", "meteora-dlmm": "Meteora", "meteora-damm-v2": "Meteora", pumpswap: "PumpSwap" };

/** Venue label of an adapter family slug ("orca-whirlpool" → "Orca Whirlpool"). */
export const venueLabel = (family: string): string => VENUE[family] ?? family;

export type FeedPool = {
  pool: string;
  /** Venue label, e.g. "Orca Whirlpool". */
  venue: string;
  /** Exchange group: pools on the same exchange count once ("Orca", "Raydium", "Meteora", "PumpSwap"). */
  exchange: string;
  adapterType: number;
  /** Quote needed to move this pool 50 bps (ring completed window), in USDC. Null when unknown (empty ring, or a SOL quote with no SOL price). */
  depth50Usdc: number | null;
};

export type FeedInfo = {
  feed: string;
  ticker: string;
  kind: "token" | "index";
  quote: "USDC" | "SOL" | string;
  generation: bigint;
  creator: string;
  /** Token feeds: the primary source rows. Empty for an index. */
  pools: FeedPool[];
  /** Indexes only. */
  components: { feed: string; quantity: number }[];
  /** Sealed dispersion cap (an index: its component cap). */
  maxDispersionBps: number;
};

const u16 = (b: Uint8Array, at: number) => b[at]! | b[at + 1]! << 8;
const u128 = (b: Uint8Array, at: number) => { let v = 0n; for (let i = 15; i >= 0; i--) v = v << 8n | BigInt(b[at + i]!); return v; };

/** Decodes a feed account read by the caller. `solUsdc` converts a SOL-quoted feed's depth to USDC (Mimir's own SOL price). */
export async function decodeFeedInfo(account: MimirAccount, ctx: PriceOptions & { slot: bigint | number; solUsdc?: number | null }): Promise<FeedInfo> {
  const price = await decodePrice(account, { slot: ctx.slot, program: ctx.program });
  const base = { feed: price.feed, ticker: price.ticker, kind: price.kind, quote: price.quote };
  if (price.kind === "index") {
    const c = decodeV1CompositeFeed(account.data, account.address as Address);
    return { ...base, generation: c.owner.generation, creator: c.config.creator, pools: [],
      components: (price.components ?? []).map(({ feed, quantity }) => ({ feed, quantity })), maxDispersionBps: c.config.maxComponentDispersionBps };
  }
  const f = decodeV1ClassicFeed(account.data, account.address as Address);
  const image = f.definition.feedImage;
  const unit = 10 ** image[K.CFG_OFFSET_QUOTE_DECIMALS]!;
  const toUsdc = price.quote === "USDC" ? 1 : price.quote === "SOL" ? ctx.solUsdc ?? null : null;
  return { ...base, generation: f.owner.generation, creator: f.owner.creator as string, components: [],
    maxDispersionBps: u16(image, K.CFG_OFFSET_MAX_DISPERSION_BPS),
    pools: f.rows.map((row) => {
      const adapterType = row.source[K.SRC_OFFSET_ADAPTER_TYPE]!;
      const family = FAMILY[adapterType] ?? String(adapterType);
      const native = u128(row.ring, K.RING_OFFSET_COMPLETED_MIN_DEPTH_TO_50BPS_NATIVE);
      return { pool: bs58.encode(row.source.subarray(K.SRC_OFFSET_POOL_OR_MARKET, K.SRC_OFFSET_POOL_OR_MARKET + 32)), venue: venueLabel(family),
        exchange: EXCHANGE[family] ?? family, adapterType, depth50Usdc: native === 0n || toUsdc === null ? null : Number(native) / unit * toUsdc };
    }) };
}

/** Feed robustness inputs, read from chain: pools with their depth in USDC, components, the sealed dispersion cap. Read only. */
export async function getFeedInfo(feedOrTicker: string, opts: PriceOptions = {}): Promise<FeedInfo> {
  const read = await readFeeds([feedOrTicker], opts);
  const account = read.accounts[0]!;
  const info = await decodeFeedInfo(account, { ...opts, slot: read.slot });
  if (read.tickers[0] !== null && info.ticker !== read.tickers[0]) {
    throw new MimirError("TICKER_MISMATCH", `ticker ${read.tickers[0]} points at ${account.address} (${info.ticker})`, "never");
  }
  if (info.quote !== "SOL" || info.kind !== "token") return info;
  const sol = await getPrice("SOL", { ...opts, live: false }).then((p) => p.price, () => null);
  return decodeFeedInfo(account, { ...opts, slot: read.slot, solUsdc: sol });
}

/** One pool of `scoreFeed`. `exchange` groups pools (same exchange counts once); `getFeedInfo` pools fit as is. */
export type ScorePool = { exchange: string; depth50Usdc: number | null; trades24h?: number | null; lastTradeMin?: number | null; feePpm?: number };

export type FeedScore = {
  /** 0–100. Information only: it never refuses anything. */
  score: number;
  band: "Excellent" | "Strong" | "Good" | "Fair" | "Thin";
  /** USDC to move the feed 50 bps. */
  costToMove: number;
  /** USDC to force Degraded on the default spot path; null with one exchange (no dispersion pause). */
  pauseCost: number | null;
  exchanges: number;
  /** Each in [0, 1]. */
  factors: { depth: number; stays: number; exchanges: number; activity: number };
};

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const logScale = (usdc: number) => clamp(Math.log10(Math.max(usdc, 1) / 100) / 4);
const band = (s: number): FeedScore["band"] => s >= 80 ? "Excellent" : s >= 65 ? "Strong" : s >= 50 ? "Good" : s >= 35 ? "Fair" : "Thin";
const activityOf = (p: ScorePool) => {
  if (p.trades24h == null) return 0.5;
  const t = clamp(Math.log10(1 + p.trades24h) / 3);
  return p.lastTradeMin != null && p.lastTradeMin > 60 ? t * 0.5 : t;
};

/** Feed score v1: depth 50%, then (gated until 1,000 USDC to move) stays priced 20%, exchanges 15%, activity 15% (unknown = 0.5). */
export function scoreFeed(input: { pools: readonly ScorePool[]; capBps?: number }): FeedScore {
  const pools = input.pools;
  const capBps = input.capBps ?? (pools.length > 1 ? 200 : 100);
  const d = (p: ScorePool) => p.depth50Usdc ?? 0;
  const byGroup = new Map<string, ScorePool>();
  for (const p of pools) {
    const cur = byGroup.get(p.exchange);
    const k = d(p) * (p.feePpm ?? 1), kc = cur && d(cur) * (cur.feePpm ?? 1);
    if (!cur || k < kc! || (k === kc && d(p) < d(cur))) byGroup.set(p.exchange, p);
  }
  const reps = [...byGroup.values()].map(d).sort((a, b) => a - b);
  const G = reps.length;
  const sum = (k: number) => reps.slice(0, k).reduce((a, b) => a + b, 0);
  const M = G % 2 ? sum((G + 1) / 2) : Math.min(2 * sum(G / 2), sum(G / 2 + 1));
  const P = G === 1 ? Infinity : reps[0]! * (G === 2 ? 2 : 1) * capBps / 50;
  const factors = { depth: logScale(M), stays: G === 1 ? 1 : logScale(P), exchanges: Math.min(G, 3) / 3, activity: Math.min(...pools.map(activityOf)) };
  const gate = clamp(factors.depth / 0.25);
  const score = Math.round(100 * (0.5 * factors.depth + gate * (0.2 * factors.stays + 0.15 * factors.exchanges + 0.15 * factors.activity)));
  return { score, band: band(score), costToMove: M, pauseCost: Number.isFinite(P) ? P : null, exchanges: G, factors };
}

/**
 * Auto pick: the deepest pool per exchange, the best-scoring subset; within 1 point, fewer pools. `deltas[i]` is what the score
 * becomes minus the chosen score if `candidates[i]` is added to (or removed from) the chosen set; null when not comparable. Pure: the
 * caller checks the SDK admits the set.
 */
export function recommendPools<T extends ScorePool>(candidates: readonly T[], capBpsFor: (pools: readonly T[]) => number | undefined = () => undefined) {
  const score = (set: readonly T[]) => scoreFeed({ pools: set, capBps: capBpsFor(set) });
  const best = new Map<string, T>();
  for (const p of candidates) { const cur = best.get(p.exchange); if (!cur || (p.depth50Usdc ?? 0) > (cur.depth50Usdc ?? 0)) best.set(p.exchange, p); }
  const tops = [...best.values()];
  let pick: { pools: T[]; score: FeedScore } | null = null;
  for (let mask = 1; mask < 1 << tops.length; mask++) {
    const set = tops.filter((_, i) => mask & (1 << i)); const e = score(set);
    if (!pick || e.score > pick.score.score + 1 || (Math.abs(e.score - pick.score.score) <= 1 && set.length < pick.pools.length)
        || (e.score === pick.score.score && set.length === pick.pools.length && e.costToMove > pick.score.costToMove)) pick = { pools: set, score: e };
  }
  if (!pick) return null;
  const chosen = pick;
  const deltas = candidates.map((c) => {
    const set = chosen.pools.includes(c) ? chosen.pools.filter((p) => p !== c) : [...chosen.pools, c];
    return set.length ? score(set).score - chosen.score.score : null;
  });
  return { ...chosen, deltas };
}
