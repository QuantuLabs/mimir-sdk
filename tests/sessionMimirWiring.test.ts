// Mimir wiring for the session route: wsUrl reaches every confirming run, the session PENDING never points to after: error.signatures,
// the session dry run goes through previewSession, and a failing WebSocket falls back to polling.
import assert from "node:assert/strict";
import { mock } from "node:test";
import { MimirError } from "../src/easy/error.js";

const PAYER = "6Ba7yenKXHuauCn451XN8UotWgKtZyvxPMFwcPZza2Kz", FEED = "Feed111111111111111111111111111111111111111", MINT = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
let failNext: MimirError | undefined, existing: { feed: string; ticker: string; quote: string; creator: string; priced: boolean }[] = [];
const runOpts: Record<string, unknown>[] = [], hosts: Record<string, unknown>[] = [];
mock.module(new URL("../src/create/token.ts", import.meta.url).href, { namedExports: {
  resolveToken: async (mint: string) => ({ mint, symbol: "WIF", verified: true, warnings: [] }), existingFeeds: async () => existing, autoTicker: async () => "WIF" } });
mock.module(new URL("../src/create/facade.ts", import.meta.url).href, { namedExports: { facadeRpc: () => ({}), typed: (e: unknown) => { throw e; },
  prepareFeed: async (args: Record<string, unknown>) => ({ kind: "feed", args, feed: FEED, ticker: "WIF", steps: [], totalLamports: 1n, warnings: [], tariffColaRaw: 0n }),
  createFeed: async (_p: unknown, opts: Record<string, unknown>) => {
    runOpts.push(opts);
    if (failNext) { const error = failNext; failNext = undefined; return { state: "failed", feed: FEED, signatures: [], price: null, error }; }
    return { state: "pending", feed: FEED, signatures: [], price: null,
      error: new MimirError("RPC", "X was sent; its outcome is unknown. Call createFeed again with after: error.signatures: the COLA already bought is reused", "later") };
  } } });
mock.module(new URL("../src/session/run.ts", import.meta.url).href, { namedExports: {
  startSession: async (host: { create: (...a: unknown[]) => Promise<unknown> } & Record<string, unknown>, kind: string, args: unknown) => {
    hosts.push(host);
    (host.onStep as ((e: object) => unknown) | undefined)?.({ kind: "fund", state: "prepared", feed: FEED });
    return host.create({ kind, args, address: "S" }, async () => ({ kind: "feed", feed: FEED, ticker: "WIF", steps: [] }), async () => new Uint8Array(), () => undefined, []);
  },
  previewSession: async (host: Record<string, unknown>, kind: string, args: Record<string, unknown>) => { hosts.push(host); return { kind, args, session: { depositLamports: 7n, terms: {} } }; },
  resumeSessions: async (host: Record<string, unknown>) => { hosts.push(host); return []; } } });
const { Mimir } = await import("../src/mimir.js");
const { memorySessionStore } = await import("../src/session/store.js");
const WS = "wss://relay.example/v1/rpc-ws";
const m = new Mimir({ wallet: { address: PAYER, sign: async () => new Uint8Array() }, rpc: "http://127.0.0.1:1", wsUrl: WS, sessionStore: memorySessionStore() });

const e = await m.createFeed({ mint: MINT, pools: ["P1"], via: "session" }).catch((x) => x) as MimirError;
assert.equal(e.code, "PENDING");
assert.doesNotMatch(e.message, /after: error\.signatures/, "the session route never points to after: error.signatures");
assert.equal(runOpts[0]!.wsUrl, WS, "#run gets wsUrl");
assert.equal(hosts[0]!.wsUrl, WS, "the session host gets wsUrl");
// The session plan stays bound to the session address: the owner's own unpriced feed is not resumed, and the owner only pays the simulation.
existing = [{ feed: FEED, ticker: "WIF", quote: "USDC", creator: PAYER, priced: false }];
const sessionPlan = await (hosts[0] as { plan: (rec: object, extra: object) => Promise<{ args: Record<string, unknown> }> })
  .plan({ kind: "feed", args: { mint: MINT, pools: ["P1"], variant: "new" }, address: "S" }, { simulation: { payer: PAYER, lamports: 5n } });
assert.deepEqual([sessionPlan.args.payer, sessionPlan.args.pools, sessionPlan.args.simulation], ["S", ["P1"], { payer: PAYER, lamports: 5n }]);
existing = [];
failNext = new MimirError("UNPRICEABLE", "WIF exists without a price yet: its first price fails ({\"Custom\":3}). Call again with after: error.signatures to retry it; nothing is bought or created again.", "later");
const fp = await m.createFeed({ mint: MINT, pools: ["P1"], via: "session" }).catch((x) => x) as MimirError;
assert.equal(fp.code, "UNPRICEABLE");
assert.doesNotMatch(fp.message, /after:/, "fix4 F7a: the first-price advice never reaches a session caller");
// A session run (its own sign) refused PLAN_STALE is not rebuilt inside #run: the session runner owns its rebuilds.
const runs = runOpts.length;
failNext = new MimirError("PLAN_STALE", "create+price: the signed transaction no longer simulates; nothing was sent", "now");
const stale = await m.createFeed({ mint: MINT, pools: ["P1"], via: "session" }).catch((x) => x) as MimirError;
assert.deepEqual([stale.code, runOpts.length - runs], ["PLAN_STALE", 1]);
const { typed } = await import("../src/create/facade.ts?real" as string) as typeof import("../src/create/facade.js");
const kept = (() => { try { return typed(Object.assign(new MimirError("PENDING", "x", "later"), { session: "S1" }), [{ kind: "create", signature: "sig" }] as never); } catch (x) { return x; } })() as MimirError & { session?: string };
assert.equal(kept.session, "S1", "fix4 F7a: typed keeps session with a legacy after");
assert.ok(kept.signatures?.length, "the legacy after is still applied");
const p = await m.createFeed({ mint: MINT, pools: ["P1"], via: "session", dryRun: true });
assert.equal(p.session.depositLamports, 7n, "the session dry run is previewSession");
assert.equal((p as unknown as { args: Record<string, unknown> }).args.dryRun, undefined, "dryRun is not part of the session args");
const noStore = new Mimir({ wallet: { address: PAYER, sign: async () => new Uint8Array() }, rpc: "http://127.0.0.1:1" });
assert.equal((await noStore.createFeed({ mint: MINT, pools: ["P1"], via: "session", dryRun: true })).session.depositLamports, 7n, "session dry run needs no sessionStore");
await m.resumeSessions();
assert.equal(hosts.at(-1)!.wsUrl, WS, "resumeSessions gets wsUrl");
const plain = new Mimir({ wallet: { address: PAYER, sign: async () => new Uint8Array() }, rpc: "http://127.0.0.1:1", sessionStore: memorySessionStore() });
await plain.createFeed({ mint: MINT, pools: ["P1"] }).catch(() => undefined);
assert.equal("wsUrl" in runOpts.at(-1)!, false, "no wsUrl option: the run options are unchanged");

// A WebSocket that fails (the relay answers 404 on the upgrade) falls back to polling: the step confirms.
const { confirmSignature } = await import("../src/create/confirm-signature.js");
let polls = 0;
const out = await confirmSignature({ wsUrl: WS, signature: "sig", commitment: "finalized", pollMs: 1, timeoutMs: 5_000,
  socketFactory: () => { const s = { onerror: null as null | (() => void), onclose: null, onmessage: null, onopen: null, send() {}, close() {} }; setTimeout(() => s.onerror?.(), 1); return s as never; },
  getStatus: async () => (++polls > 2 ? { err: null, confirmationStatus: "finalized", slot: 5 } : null) as never, expired: async () => false });
assert.equal(out, "confirmed", "WS failure → polling → confirmed");
console.log("sessionMimirWiring ok");

let fundFeed: string | undefined;
await m.createFeed({ mint: MINT, pools: ['P1'], via: 'session', onStep: e => { if (e.kind === 'fund') fundFeed = e.feed; } }).catch(() => undefined);
assert.equal(fundFeed, FEED);
