import type { Address } from "@solana/kit";
import { listV1ClassicFeeds, listV1Composites } from "../v1/discovery.js";
import type { MimirBetaProgramAccountsRpc } from "../beta/pairFeeds.js";
import { decodePrice, MimirError, MIMIR_PROGRAM_IDS, readFeeds, rpcCall, type PriceOptions } from "./price.js";

/**
 * Every Mimir feed: address, ticker and kind. Needs an RPC that allows `getProgramAccounts` (Solana's public RPC does not):
 * pass `{ rpc }`.
 */
export async function listFeeds(opts: PriceOptions & { rpc: string }): Promise<{ feed: string; ticker: string; kind: "token" | "index" }[]> {
  const program = (opts.program ?? MIMIR_PROGRAM_IDS.mainnet) as Address;
  const gpa = { getProgramAccounts: (p: string, cfg: object) => ({ send: () =>
    rpcCall(opts.rpc, "getProgramAccounts", [p, JSON.parse(JSON.stringify(cfg, (_, v) => (typeof v === "bigint" ? Number(v) : v)))]) }) };
  const rows = await Promise.all([listV1ClassicFeeds, listV1Composites].map((list) =>
    list(gpa as unknown as MimirBetaProgramAccountsRpc, program).catch((e) => { throw MimirError.from(e, { program }); })));
  const addresses = rows.flat().map((r) => r.address as string);
  if (!addresses.length) return [];
  const read = await readFeeds(addresses, { ...opts, program });
  const out = await Promise.all(read.accounts.map((a) => decodePrice(a, { slot: read.slot, program }).then(
    (p) => ({ feed: p.feed, ticker: p.ticker, kind: p.kind }), () => null)));
  return out.filter((x) => x !== null);
}
