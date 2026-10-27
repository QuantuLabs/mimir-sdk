import assert from "node:assert/strict";
import { mock } from "node:test";
import { rpcCall } from "../../src/easy/price.js";
import { MimirError } from "../../src/easy/index.js";

// Retry-After honoured on 429 under mocked timers: seconds, HTTP-date, absent, and longer than the 20 s budget.
mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_800_000_000_000 });
const run = async (after: (now: number) => string | null) => {
  const at: number[] = [];
  globalThis.fetch = (async () => {
    at.push(Date.now());
    if (at.length === 3) return new Response(JSON.stringify({ result: 7 }));
    const h = after(Date.now());
    return new Response("", { status: 429, headers: h === null ? {} : { "retry-after": h } });
  }) as typeof fetch;
  const p = rpcCall<number>("http://rpc", "getSlot", []).then((v) => v, (e) => e);
  for (let i = 0; i < 50; i++) { await new Promise((r) => setImmediate(r)); mock.timers.tick(500); }
  return { gaps: at.slice(1).map((t, i) => t - at[i]!), result: await p };
};
const long = await run(() => "30");
assert.deepEqual(long.gaps, []);
assert.ok(long.result instanceof MimirError && long.result.code === "RPC" && long.result.retry === "later" && /30 s/.test(long.result.hint));
assert.deepEqual(await run(() => "5"), { gaps: [5000, 5000], result: 7 });
const dated = await run((now) => new Date(now + 3000).toUTCString());
assert.ok(dated.result === 7 && dated.gaps.every((g) => g >= 2000 && g <= 3500), String(dated.gaps));
assert.deepEqual(await run(() => null), { gaps: [1000, 2000], result: 7 });
console.log("easy retry: ok");
