// The wallet route is unchanged by the session work: same planner args, the step handed to the wallet as is, same events, no store, no new fields.
import assert from "node:assert/strict";
import { mock } from "node:test";
import { shownWarnings } from "../src/create/facade.js";

const PAYER = "6Ba7yenKXHuauCn451XN8UotWgKtZyvxPMFwcPZza2Kz", FEED = "Feed111111111111111111111111111111111111111", MINT = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const planned: unknown[] = [], ran: unknown[] = [];
const tx = { serializedTransaction: Uint8Array.of(1, 2, 3) };
mock.module(new URL("../src/create/token.ts", import.meta.url).href, { namedExports: {
  resolveToken: async (mint: string) => ({ mint, symbol: "WIF", verified: true, warnings: [] }), existingFeeds: async () => [], autoTicker: async () => "WIF" } });
mock.module(new URL("../src/create/facade.ts", import.meta.url).href, { namedExports: { facadeRpc: () => ({}), typed: (e: unknown) => { throw e; }, shownWarnings,
  prepareFeed: async (args: Record<string, unknown>) => { planned.push(args); return { kind: "feed", args, feed: FEED, feedId: FEED, ticker: "WIF", pools: [], steps: [{ kind: "create+price", costLamports: 1n }], prompts: 1, totalLamports: 1n, warnings: [], tariffColaRaw: 0n, tariffCola: "0" }; },
  createFeed: async (plan: unknown, opts: { sign: (s: unknown) => Promise<Uint8Array>; onStep?: (e: unknown) => unknown } & Record<string, unknown>) => {
    ran.push(Object.keys(opts).sort());
    await opts.onStep?.({ kind: "create+price", state: "prepared" });
    const step = { kind: "create+price", index: 0, transaction: tx, review: { debitLamports: 5n } };
    assert.equal(await opts.sign(step), signed);
    return { state: "ready", feed: FEED, signatures: [{ kind: "create+price", signature: "s", slot: 1n }], price: { ticker: "WIF", price: 1, quote: "USDC", status: "fresh" } };
  } } });
const signed = Uint8Array.of(9);
const seen: unknown[] = [];
const { Mimir } = await import("../src/mimir.js");
const m = new Mimir({ wallet: { address: PAYER, sign: async (step: unknown) => { seen.push(step); return signed; } }, rpc: "http://127.0.0.1:1", api: "http://127.0.0.1:1" });
assert.equal(m.route, "wallet");
const events: unknown[] = [];
const out = await m.createFeed({ mint: MINT, pools: ["P1"], onStep: (e) => { events.push(e); } });
assert.deepEqual(Object.keys(planned[0] as object).sort(), ["autoRecipe", "baseMint", "discovery", "payer", "pools", "quote", "rpc", "ticker"], "the planner gets exactly the pre-session args");
assert.deepEqual(planned[0], { payer: PAYER, ticker: "WIF", baseMint: MINT, quote: "USDC", rpc: "http://127.0.0.1:1", pools: ["P1"], autoRecipe: true, discovery: "rpc" });
assert.deepEqual(ran[0], ["onStep", "rebroadcastMs", "rpc", "sign"], "same run options");
assert.equal((seen[0] as { transaction: unknown }).transaction, tx, "the wallet signs the planner's own transaction object");
assert.deepEqual(events, [{ kind: "create+price", state: "prepared" }], "same events, no session kinds");
assert.deepEqual(Object.keys(out).sort(), ["cost", "feed", "price", "signatures", "state", "ticker"], "no returnedLamports on the wallet route");
console.log("sessionWalletRoute ok");
