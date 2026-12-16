import { rpcHttpStatus } from "./error.js";

export const READ_RETRY_BUDGET_MS = 65_000;
export const retryAfter = (e: unknown): number | undefined => {
  const h = (e as { context?: { headers?: Headers | Record<string, string> } })?.context?.headers;
  const v = h ? (typeof (h as Headers).get === "function" ? (h as Headers).get("retry-after") : (h as Record<string, string>)["retry-after"]) : null;
  if (v == null) return undefined;
  const n = Number(v), delay = Number.isFinite(n) ? n * 1_000 : Date.parse(v) - Date.now();
  return Number.isFinite(delay) ? Math.max(0, delay) : undefined;
};
/** Two retries, bounded by cumulative waiting time. */
export async function limited<T>(send: () => Promise<T>, budget: number): Promise<T> {
  for (let attempt = 0, waited = 0; ; attempt++) {
    try { return await send(); } catch (e) {
      const status = rpcHttpStatus(e), delay = retryAfter(e) ?? 1_000 * 2 ** attempt;
      if (attempt >= 2 || (status !== 429 && status !== 503) || waited + delay > budget) throw e;
      await new Promise((r) => setTimeout(r, delay));
      waited += delay;
    }
  }
}
