import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeFeedInfo, recommendPools, scoreFeed, type ScorePool } from "../../src/easy/index.js";

// Spec v1 CHECK cases (recommender-audit calib/run.mjs).
const pool = (exchange: string, depth50Usdc: number): ScorePool => ({ exchange, depth50Usdc, trades24h: 2000, lastTradeMin: 1 });
const A = pool("Orca", 100_000);
assert.deepEqual([scoreFeed({ pools: [A] }).score, scoreFeed({ pools: [A] }).band, scoreFeed({ pools: [A] }).pauseCost], [78, "Strong", null]);
assert.equal(scoreFeed({ pools: [A, pool("Orca", 1000)] }).score, 53, "a same-exchange thin pool lowers the score");
assert.equal(scoreFeed({ pools: [A, pool("Meteora", 100_000)] }).score, 86);
assert.equal(scoreFeed({ pools: [A, pool("Meteora", 100_000), pool("Raydium", 100_000)] }).score, 89);
assert.equal(scoreFeed({ pools: [pool("Meteora", 18)] }).band, "Thin");

// Auto keeps two exchanges for HYPE (SOL): 108,144 + 53,429 → 74; unknown activity = 0.5.
const hype = [{ exchange: "Orca", depth50Usdc: 108_144 }, { exchange: "Raydium", depth50Usdc: 53_429 }, { exchange: "Orca", depth50Usdc: 900 }];
const auto = recommendPools(hype)!;
assert.deepEqual([auto.pools, auto.score.score, auto.score.factors.activity], [hype.slice(0, 2), 74, 0.5]);
assert.equal(auto.deltas[0]! < 0 && auto.deltas[1]! < 0 && auto.deltas[2]! < 0, true);
assert.equal(recommendPools([]), null);

// Captured hBYr accounts: COLA is one Meteora DAMM v2 pool; SOL-quoted depth needs a SOL price; an index has components.
const fx = JSON.parse(readFileSync(new URL("../fixtures/hbyr/accounts.json", import.meta.url), "utf8")) as {
  slot: number; accounts: Record<string, { owner: string; executable: boolean; data: string }> };
const account = (address: string) => { const a = fx.accounts[address]!; return { address, owner: a.owner, executable: a.executable, data: Buffer.from(a.data, "base64") }; };
const all = await Promise.all(Object.keys(fx.accounts).filter((k) => /^MIMIRSNP|^MIMIRCSP/.test(Buffer.from(fx.accounts[k]!.data, "base64").subarray(0, 8).toString()))
  .map((k) => decodeFeedInfo(account(k), { slot: fx.slot })));
const COLA = all.find((i) => i.ticker === "COLA")!.feed;
const cola = await decodeFeedInfo(account(COLA), { slot: fx.slot });
assert.deepEqual([cola.ticker, cola.kind, cola.quote, cola.maxDispersionBps, cola.components], ["COLA", "token", "SOL", 100, []]);
assert.deepEqual(cola.pools, [{ pool: "67MdiDhic5bNb1Y6TX2EZyViGwdoQxFEVz5rr6SKSSXh", venue: "Meteora DAMM v2", exchange: "Meteora", adapterType: 7, depth50Usdc: null }]);
assert.ok((await decodeFeedInfo(account(COLA), { slot: fx.slot, solUsdc: 100 })).pools[0]!.depth50Usdc! > 0);
const sol = await decodeFeedInfo(account("F5fXuWuVFwBF3eBVtFkxXS5PMY651uVQ1bL4W4mse5Qj"), { slot: fx.slot });
assert.deepEqual([sol.ticker, sol.quote, sol.pools.map((p) => [p.venue, Math.round(p.depth50Usdc!)])], ["SOL", "USDC", [["Meteora DLMM", 1075]]]);
const index = await decodeFeedInfo(account("EjccovzYj9TW7xAYRV13TLPdqzFtfBgpprshXos2T6J1"), { slot: fx.slot });
assert.deepEqual([index.kind, index.pools.length, index.components.length], ["index", 0, 3]);
console.log("feedInfo OK");
