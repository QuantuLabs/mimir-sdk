import { DEFAULT_API, MimirError, type MimirErrorCode, type MimirRetry } from "../easy/error.js";
import type { Price } from "../easy/price.js";

const TIMEOUT_MS = 10_000, RETRY_BUDGET_MS = 20_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const CODES = new Set<string>(["NOT_FOUND", "TICKER_NOT_FOUND", "INVALID_INPUT", "RATE_LIMITED", "CAPACITY", "UPSTREAM_UNAVAILABLE", "TOKEN_AMBIGUOUS"]);

/**
 * One GET (or JSON POST) to the Mimir API. HTTP 429/503 is retried twice, never before Retry-After, within 20 s; the error JSON
 * (`{ error: { code, retry, hint } }`) becomes a `MimirError`. No fallback to any RPC.
 */
export async function apiGet<T>(api: string | undefined, path: string, fetcher: typeof fetch = fetch, payload?: unknown): Promise<T> {
  const url = `${(api ?? DEFAULT_API).replace(/\/+$/, "")}${path}`;
  let waited = 0;
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try { res = await fetcher(url, { ...(payload === undefined ? { headers: { accept: "application/json" } } : { method: "POST", headers: { accept: "application/json", "content-type": "application/json" }, body: JSON.stringify(payload) }), redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) }); }
    catch (e) { throw new MimirError("RPC", `the Mimir API is unreachable`, "later", { cause: e, hint: "Retry in a few seconds, or pass your own rpc for on-chain reads and pool discovery: new Mimir({ rpc })." }); }
    if ((res.status === 429 || res.status === 503) && attempt < 2) {
      const h = res.headers.get("retry-after")?.trim() ?? "";
      const delay = /^\d+$/.test(h) ? Number(h) * 1000 : 1000 * 2 ** attempt;
      if (waited + delay <= RETRY_BUDGET_MS) { await sleep(delay); waited += delay; continue; }
    }
    const body = await res.json().catch(() => null) as { error?: { code?: string; message?: string; retry?: MimirRetry; hint?: string } } | null;
    if (res.ok && body) return body as T;
    const e = body?.error, wait = res.headers.get("retry-after");
    const code = (e?.code && CODES.has(e.code) ? e.code : res.status === 404 ? "NOT_FOUND" : res.status === 400 ? "INVALID_INPUT" : res.status === 429 ? "RATE_LIMITED" : "RPC") as MimirErrorCode;
    const retry: MimirRetry = e?.retry ?? (res.status === 429 || res.status >= 500 ? "later" : "never");
    throw new MimirError(code, `${e?.message ?? `the Mimir API answered HTTP ${res.status}`}${wait ? ` (Retry-After ${wait} s)` : ""}`, retry,
      e?.hint ? { hint: e.hint } : retry === "later" ? { hint: `Retry in ${wait ?? "a few"} s, or pass your own rpc: new Mimir({ rpc }).` } : undefined);
  }
}

/** `apiGet` as a POST with a JSON body. */
export const apiPost = <T>(api: string | undefined, path: string, body: unknown, fetcher: typeof fetch = fetch): Promise<T> => apiGet<T>(api, path, fetcher, body);

type PriceJson = Record<string, unknown> & { usdc?: { price: number } | null };
const big = (x: unknown) => (x === null || x === undefined ? null : BigInt(x as string));

/** An API price object (exact integers as decimal strings) as a `Price`, in USDC with the native quote alongside. */
export function priceFromJson(json: PriceJson): Price {
  const p = json as Record<string, any>;
  const price: Price = { feed: p.feed, ticker: p.ticker, kind: p.kind, generation: BigInt(p.generation ?? 0), quote: p.quote, price: p.price ?? null,
    priceX64: big(p.priceX64), lowerX64: big(p.lowerX64), upperX64: big(p.upperX64), mantissa: big(p.mantissa), exponent: Number(p.exponent ?? 0),
    status: p.status, mode: p.mode ?? "standard", live: !!p.live, confidenceBps: Number(p.confidenceBps ?? 0), dispersionBps: Number(p.dispersionBps ?? 0),
    slot: BigInt(p.slot ?? 0), validUntilSlot: BigInt(p.validUntilSlot ?? 0), ageSlots: BigInt(p.ageSlots ?? 0), unixTs: Number(p.unixTs ?? 0),
    source: p.source === "shadow" ? "shadow" : "storage",
    ...(Array.isArray(p.components) ? { components: p.components.map((c: any) => ({ feed: c.feed, quantity: Number(c.quantity), priceX64: BigInt(c.priceX64), slot: BigInt(c.slot) })) } : {}) };
  return json.usdc && price.quote !== "USDC" ? inUsdc(price, json.usdc.price) : price;
}

const RANK: Price["status"][] = ["fresh", "needs-refresh", "degraded", "none"];
/** A price converted to USDC: the exact fields move under `native`; with the SOL feed, the worse status and the older age of the two. */
export function inUsdc(p: Price, usdc: number | null, sol?: Price): Price {
  const { price, quote, priceX64, lowerX64, upperX64, mantissa, exponent } = p;
  return { ...p, price: usdc, quote: "USDC", priceX64: null, lowerX64: null, upperX64: null, mantissa: null,
    ...(sol ? { status: RANK[Math.max(RANK.indexOf(p.status), RANK.indexOf(sol.status))]!, ageSlots: sol.ageSlots > p.ageSlots ? sol.ageSlots : p.ageSlots } : {}),
    native: { price, quote, priceX64, lowerX64, upperX64, mantissa, exponent } };
}

export type TokenItem = { mint: string; symbol: string; name: string; verified: boolean };
export type PoolItem = { pool: string; venue: string; programId: string; quoteReserveRaw: bigint; origin: "chain" | "index" };

/** The API routes the SDK reads: the only place their names and shapes live. */
export const api = {
  prices: async (base: string | undefined, feeds: readonly string[], f?: typeof fetch) =>
    (await apiPost<{ v: 1; observedSlot: string | null; items: ({ input: string; feed: PriceJson } | { input: string; error: { code: string; message?: string; retry?: MimirRetry; hint?: string } })[] }>(
      base, "/v1/feeds", { feeds }, f)).items,
  tokens: async (base: string | undefined, q: string, f?: typeof fetch) =>
    (await apiGet<{ v: 1; items: TokenItem[] }>(base, `/v1/tokens/search?q=${encodeURIComponent(q)}`, f)).items,
  pools: async (base: string | undefined, mint: string, quote: "USDC" | "SOL", f?: typeof fetch): Promise<PoolItem[]> =>
    (await apiGet<{ v: 1; items: (Omit<PoolItem, "quoteReserveRaw"> & { quoteReserveRaw: string })[] }>(base, `/v1/pools?mint=${mint}&quote=${quote}`, f)).items
      .map((x) => ({ ...x, quoteReserveRaw: BigInt(x.quoteReserveRaw) })),
};

/** Token search on the Mimir API (Jupiter-verified flag included), ≤ 8 ranked items. A UI helper: creation takes the mint. */
export const searchTokens = (q: string, opts: { api?: string } = {}): Promise<TokenItem[]> => api.tokens(opts.api, q);
