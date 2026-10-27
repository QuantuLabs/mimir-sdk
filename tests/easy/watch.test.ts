import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock } from "node:test";
import { watchPrices } from "../../src/easy/index.js";

// watchPrices: a poll at once, then one per interval (fake timers); unsubscribe stops it.
const fx = JSON.parse(readFileSync(new URL("../fixtures/hbyr/accounts.json", import.meta.url), "utf8")) as {
  slot: number; accounts: Record<string, { owner: string; executable: boolean; data: string }> };
const SOL = "F5fXuWuVFwBF3eBVtFkxXS5PMY651uVQ1bL4W4mse5Qj";
globalThis.fetch = (async (_: unknown, init: { body: string }) => {
  const { params } = JSON.parse(init.body);
  return new Response(JSON.stringify({ result: { context: { slot: fx.slot }, value: params[0].map((k: string) => ({ ...fx.accounts[k], data: [fx.accounts[k]!.data, "base64"] })) } }));
}) as typeof fetch;
mock.timers.enable({ apis: ["setTimeout"] });
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const seen: string[] = [];
const stop = watchPrices([SOL], (p) => seen.push(p.ticker), { rpc: "http://rpc", live: false, intervalMs: 1000 });
await flush();
mock.timers.tick(1000); await flush();
assert.deepEqual(seen, ["SOL", "SOL"]);
stop();
mock.timers.tick(5000); await flush();
assert.equal(seen.length, 2);
console.log("easy watch: ok");
