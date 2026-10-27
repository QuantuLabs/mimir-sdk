import { api, type TokenItem } from "./client.js";

/** Token search on the Mimir API (Jupiter-verified flag included), ≤ 8 ranked items. A UI helper: creation takes the mint. */
export const searchTokens = (q: string, opts: { api?: string } = {}): Promise<TokenItem[]> => api.tokens(opts.api, q);
