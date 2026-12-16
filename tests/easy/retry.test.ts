import assert from "node:assert/strict";
import { mock } from "node:test";
import { rpcCall } from "../../src/easy/price.js";
import { readFileSync } from "node:fs";
import { MimirError, refreshInstructions } from "../../src/easy/index.js";
import { betaError } from "../../src/beta/errors.js";
import { COHORT_NOT_CONVERGED } from "../../src/chunkedAccounts.js";

// Retry-After honoured on 429 under mocked timers: seconds, HTTP-date, absent, and longer than the 65 s budget.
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
const long = await run(() => "66");
assert.deepEqual(long.gaps, []);
assert.ok(long.result instanceof MimirError && long.result.code === "RPC" && long.result.retry === "later" && /66 s/.test(long.result.hint));
assert.deepEqual(await run(() => "5"), { gaps: [5000, 5000], result: 7 });
const dated = await run((now) => new Date(now + 3000).toUTCString());
assert.ok(dated.result === 7 && dated.gaps.every((g) => g >= 2000 && g <= 3500), String(dated.gaps));
assert.deepEqual(await run(() => null), { gaps: [1000, 2000], result: 7 });
mock.timers.reset();

// Never an RPC URL (keys) in an error: host only.
globalThis.fetch = (async () => new Response("", { status: 403 })) as typeof fetch;
await assert.rejects(rpcCall("https://x.test/v2/SECRET?key=SECRET", "getSlot", []),
  (e: unknown) => e instanceof MimirError && !e.message.includes("SECRET") && e.message.includes("x.test"));

// Cohort not converged (load-balanced RPC): one retry of the refresh planning, then MimirError RPC "now".
const fx = JSON.parse(readFileSync(new URL("../fixtures/hbyr/accounts.json", import.meta.url), "utf8")) as {
  slot: number; accounts: Record<string, { owner: string; executable: boolean; data: string }> };
const SOL = "F5fXuWuVFwBF3eBVtFkxXS5PMY651uVQ1bL4W4mse5Qj", PAYER = "11111111111111111111111111111112";
const refreshUrl = new URL("../../src/v1/refresh.ts", import.meta.url), refresh = await import(refreshUrl.href);
let failures = 0;
const prepared = async () => {
  if (failures-- > 0) betaError("RPC_CONTEXT_MISMATCH", COHORT_NOT_CONVERGED);
  return { instruction: { programAddress: fx.accounts[SOL]!.owner, accounts: [], data: Uint8Array.of(89) }, computeUnitLimit: 300_000, contextSlot: 1n };
};
mock.module(refreshUrl.href, { namedExports: { ...refresh, prepareMimirV1ClassicRefresh: prepared, prepareMimirV1CompositeRefresh: prepared } });
globalThis.fetch = (async (_: unknown, init: { body: string }) => {
  const { params } = JSON.parse(init.body);
  return new Response(JSON.stringify({ result: { context: { slot: fx.slot }, value: params[0].map((k: string) => ({ ...fx.accounts[k], data: [fx.accounts[k]!.data, "base64"] })) } }));
}) as typeof fetch;
failures = 1;
assert.equal((await refreshInstructions(SOL, { rpc: "http://rpc", payer: PAYER })).instructions.length, 1);
failures = 99;
await assert.rejects(refreshInstructions(SOL, { rpc: "http://rpc", payer: PAYER }), (e: unknown) => e instanceof MimirError && e.code === "RPC" && e.retry === "now");
console.log("easy retry: ok");

// Both clients replay the same request, with one full relay window available to reads.
const { rpcConnection } = await import('../../src/easy/rpc-connection.js');
const { facadeRpc } = await import('../../src/create/facade.js');
mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 });
const consoleErrors: unknown[][] = [];
const originalError = console.error;
console.error = (...args) => { consoleErrors.push(args); };
async function transport(status: number, after: string, kit = false, send = false) {
  const calls: { at: number; body: string }[] = [];
  globalThis.fetch = async (_url, init) => {
    const body = String(init?.body); calls.push({ at: Date.now(), body });
    if (calls.length === 1) return new Response('busy', { status, headers: { 'retry-after': after } });
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: JSON.parse(body).id, result: 7 }));
  };
  const rpc = facadeRpc('http://rpc');
  const pending = (kit ? send ? rpc.sendTransaction('wire' as never).send() : rpc.getSlot().send() : rpcConnection('http://rpc').getSlot()).catch(e => e);
  for (let i = 0; i < 140; i++) { await new Promise(r => setImmediate(r)); mock.timers.tick(500); }
  return { calls, result: await pending };
}
try {
  for (const kit of [false, true]) {
    const ok = await transport(429, '45', kit);
    assert.equal(Number(ok.result), 7);
    assert.equal(ok.calls[1]!.at - ok.calls[0]!.at, 45_000);
    if (!kit) assert.equal(ok.calls[0]!.body, ok.calls[1]!.body);
    const refused = await transport(429, '66', kit);
    assert.equal(refused.calls.length, 1);
    assert.equal(refused.result.context.statusCode, 429);
    assert.equal(refused.result.context.headers.get('retry-after'), '66');
  }
  const send = await transport(429, '45', true, true);
  assert.equal(send.calls.length, 1);
  const bad = await transport(502, '1');
  assert.equal(bad.calls.length, 1);
  assert.deepEqual([MimirError.from(bad.result).code, MimirError.from(bad.result).retry], ['RPC', 'later']);
  assert.equal(consoleErrors.some(args => args.some(v => String(v).includes('Retrying after'))), false);
} finally { console.error = originalError; mock.timers.reset(); }
