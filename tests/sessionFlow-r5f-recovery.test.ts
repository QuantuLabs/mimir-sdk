// Recovery v2: no key deletion, stray money swept, a superseded session never creates. Ported from the R5DE counterexamples.
import assert from "node:assert/strict";
import bs58 from "bs58";
import { Transaction } from "@solana/web3.js";
import { amountIn, fx, host, land, OWNER, renewedHash, reset, resumeSession, rpc, sender, sessionOf, sign, signer, startSession, store, SYSTEM } from "./support/sessionFundFixture.js";
import type { SessionRecord, SessionStore } from "../src/session/store.js";

const sigOf = (w: Uint8Array) => bs58.decode(bs58.encode(Transaction.from(w).signature!));
const honest = () => signer(async ({ transaction }) => { const w = sign(Transaction.from(transaction)); land(w); return [{ signedTransaction: w }]; });
const reject = () => sender(async () => { throw Object.assign(new Error("declined"), { code: 4001 }); });

// R5DE-01 threshold: an unrelated credit settles nothing; the key stays; the late wire is swept.
{
  reset();
  const args = { mint: "threshold" };
  let held: Uint8Array | undefined, old = "", amount = 0n;
  const first = sender(async ({ transaction }) => { old = sessionOf(transaction); amount = amountIn(transaction); const t = Transaction.from(transaction); t.recentBlockhash = renewedHash; held = sign(t); fx.height = 1001n; fx.heightTick = 50n; return [{ signature: sigOf(held) }]; });
  const e = await startSession(host({ wallet: first }), "feed", args).catch((x) => x);
  fx.heightTick = 0n; assert.equal(e.code, "EXPIRED"); fx.height = 1500n;
  assert.equal((await startSession(host({ wallet: honest() }), "feed", args)).state, "ready");
  assert.equal((await store.get(old))?.fund.superseded, true);
  fx.chain.set(old, { lamports: amount, owner: SYSTEM, data: new Uint8Array() });
  const swept = await resumeSession(host(), old);
  assert.equal(swept.error?.code, "SESSION_REFUNDED", swept.error?.message);
  assert.notEqual((await store.get(old))?.fund.settled, true, "a credit never settles the attempt");
  fx.height += 400n;
  assert.equal((await resumeSession(host(), old)).action, "empty");
  assert.ok((await store.get(old))?.key);
  land(held!);
  assert.equal((await resumeSession(host(), old)).error?.code, "SESSION_REFUNDED");
  assert.equal(fx.chain.has(old), false, "the late wire is swept");
  assert.ok((await store.get(old))?.key);
}

// R5DE-02 legacy done: the key stays and the late landing is swept, without creating.
{
  reset();
  const args = { mint: "legacy-done" };
  let prompts = 0, old = "", held: Uint8Array | undefined;
  rpc.sendTransaction = () => ({ send: async () => "queued" });
  const wallet = sender(async ({ transaction }) => { prompts++; old = sessionOf(transaction); const t = Transaction.from(transaction);
    if (prompts === 1) return [{ signature: bs58.decode(land(sign(t))) }];
    t.recentBlockhash = renewedHash; held = sign(t); fx.heightTick = 50n; throw new Error("RPC rejected response after broadcast"); });
  const onStep = (e: { kind: string; state: string }) => { if (e.kind === "fund" && e.state === "finalized") fx.quoteIn = 8_000_000n; };
  assert.equal((await startSession(host({ wallet, onStep }), "feed", args).catch((x) => x)).code, "EXPIRED");
  fx.heightTick = 0n;
  const rec = (await store.get(old))!, paid = fx.chain.get(old)!.lamports;
  fx.chain.get(OWNER)!.lamports += paid - 5_000n; fx.chain.delete(old);
  delete rec.fund.want; delete rec.fund.settled; delete rec.fund.ours; delete rec.fund.signature; delete rec.fund.reached;
  const ret = bs58.encode(new Uint8Array(64).fill(3));
  rec.after.push({ kind: "return", signature: ret, lastValidBlockHeight: "1200" }); fx.statuses.set(ret, "ok"); rec.done = true;
  rec.outcome = { action: "refund", address: old, owner: rec.owner, kind: rec.kind, id: JSON.stringify(args), finished: false, returnedLamports: String(paid - 5_000n), at: 1 };
  await store.put(rec);
  fx.height = 5000n;
  assert.equal((await resumeSession(host(), old)).action, "empty");
  assert.ok((await store.get(old))?.key);
  land(held!);
  let plans = 0;
  const r = await resumeSession(host({ plan: async () => { plans++; throw new Error("no plan"); } }), old);
  assert.equal(r.error?.code, "SESSION_REFUNDED", r.error?.message); assert.equal(plans, 0); assert.equal(fx.chain.has(old), false);
  assert.ok((await store.get(old))?.key);
}

// R5DE-03 open crash: the deadline is durable before the wallet opens; a reload does not supersede.
{
  reset();
  const args = { mint: "open-crash" };
  const durable = new Map<string, SessionRecord>();
  const makeStore = (initial: Map<string, SessionRecord>, gate: boolean): SessionStore => {
    const records = new Map([...initial].map(([k, v]) => [k, structuredClone(v)])), locks = new Set<string>();
    return { get: async (k) => { const r = records.get(k); return r && structuredClone(r); },
      put: async (r) => { records.set(r.address, structuredClone(r)); if (gate) durable.set(r.address, structuredClone(r)); },
      delete: async (k) => { records.delete(k); }, list: async () => [...records.values()].map((r) => structuredClone(r)),
      lock: async (k, fn) => { if (locks.has(k)) return undefined; locks.add(k); try { return await fn(); } finally { locks.delete(k); } } };
  };
  let old = "", at: SessionRecord | undefined, opened!: () => void;
  const open = new Promise<void>((r) => { opened = r; });
  const first = sender(async ({ transaction }) => { old = sessionOf(transaction); at = structuredClone(durable.get(old)); opened(); return new Promise(() => {}); });
  void startSession(host({ wallet: first, store: makeStore(new Map(), true), fundOutageMs: 200 }), "feed", args).catch(() => {});
  await open;
  assert.ok(at?.fund.open); assert.ok(BigInt(at!.fund.deadlineHeight!) >= BigInt(at!.fund.lastValidBlockHeight), "the deadline is saved before the prompt");
  const reopened = makeStore(new Map([[old, at!]]), false);
  let prompts = 0;
  const r = await startSession(host({ wallet: sender(async () => { prompts++; throw new Error("no prompt"); }), store: reopened }), "feed", args).catch((x) => x);
  assert.equal(r.code, "PENDING"); assert.equal(prompts, 0); assert.notEqual((await reopened.get(old))?.fund.superseded, true);
  // A record that never reached a saved deadline never prompted: not live.
  const never = structuredClone(at!); never.fund = { lastValidBlockHeight: "0", open: true, want: "1" };
  await reopened.put(never);
  assert.equal((await startSession(host({ wallet: reject(), store: reopened }), "feed", args).catch((x) => x)).code, "WALLET_REJECTED");
  assert.equal((await reopened.get(old))?.fund.superseded, true);
}

// R5DE-04 media identity: one identity; the old confirmed attempt is superseded and never creates.
{
  reset();
  const a = { mint: "media", variant: "new", mediaSha: "first-image" }, b = { ...a, mediaSha: "second-image" };
  let old = "", held: Uint8Array | undefined;
  rpc.sendTransaction = () => ({ send: async () => "queued" });
  const first = sender(async ({ transaction }) => { old = sessionOf(transaction); const t = Transaction.from(transaction); t.recentBlockhash = renewedHash; held = sign(t); fx.heightTick = 50n; return [{ signature: sigOf(held) }]; });
  await startSession(host({ wallet: first }), "feed", a).catch((x) => x);
  fx.heightTick = 0n; fx.height = 5000n;
  assert.equal((await startSession(host({ wallet: honest() }), "feed", b)).state, "ready");
  assert.equal((await store.get(old))?.fund.superseded, true, "the same creation despite another image");
  land(held!);
  let creates = 0;
  const base = host() as unknown as { create: (...x: unknown[]) => unknown };
  const r = await resumeSession(host({ create: async (...x: unknown[]) => { creates++; return base.create(...x); } }), old);
  assert.equal(creates, 0, "the old record never creates"); assert.equal(r.error?.code, "SESSION_REFUNDED", r.error?.message);
}

// R5DE-05 top-up + superseded: the first deposit is swept, the key stays.
{
  reset();
  const args = { mint: "topup" };
  let prompts = 0, old = "", wire: Uint8Array | undefined;
  rpc.sendTransaction = () => ({ send: async () => "queued" });
  const wallet = sender(async ({ transaction }) => { prompts++; old = sessionOf(transaction); const t = Transaction.from(transaction);
    if (prompts === 1) return [{ signature: bs58.decode(land(sign(t))) }];
    t.recentBlockhash = renewedHash; wire = sign(t); fx.heightTick = 50n; throw new Error("RPC rejected after broadcast"); });
  const onStep = (e: { kind: string; state: string }) => { if (e.kind === "fund" && e.state === "finalized") fx.quoteIn = 8_000_000n; };
  assert.equal((await startSession(host({ wallet, onStep }), "feed", args).catch((x) => x)).code, "EXPIRED");
  fx.heightTick = 0n; fx.height = 5000n;
  await startSession(host({ wallet: reject() }), "feed", args).catch((x) => x);
  assert.equal((await store.get(old))?.fund.superseded, true);
  assert.equal((await resumeSession(host(), old)).error?.code, "SESSION_REFUNDED");
  assert.equal(fx.chain.has(old), false); assert.ok((await store.get(old))?.key); assert.ok(wire);
  fx.height += 400n; land(wire!);
  assert.equal((await resumeSession(host(), old)).error?.code, "SESSION_REFUNDED", "a later arrival is swept too");
}

// R5DE-06 retired only allows another creation: a confirmed attempt past its deadline is replaceable and recovery continues.
{
  reset();
  const args = { mint: "retired-live" };
  let old = "", w: Uint8Array | undefined;
  await startSession(host({ wallet: sender(async ({ transaction }) => { old = sessionOf(transaction); w = sign(Transaction.from(transaction)); fx.heightTick = 50n; return [{ signature: sigOf(w) }]; }) }), "feed", args).catch((x) => x);
  fx.heightTick = 0n; fx.height = 5000n;
  assert.equal((await resumeSession(host(), old)).retired, true);
  await startSession(host({ wallet: reject() }), "feed", args).catch((x) => x);
  assert.equal((await store.get(old))?.fund.superseded, true, "retired and supersede agree");
  land(w!);
  assert.equal((await resumeSession(host(), old)).error?.code, "SESSION_REFUNDED");
}

// R5DE-07 hung reads: bounded, PENDING, locks released.
{
  reset();
  const args = { mint: "hung" };
  await startSession(host({ wallet: sender(async ({ transaction }) => { const w = sign(Transaction.from(transaction)); fx.heightTick = 50n; return [{ signature: sigOf(w) }]; }) }), "feed", args).catch((x) => x);
  fx.heightTick = 0n; fx.height = 5000n;
  const h = rpc.getBlockHeight, latest = rpc.getLatestBlockhash;
  rpc.getBlockHeight = () => ({ send: () => new Promise(() => {}) }) as never;
  rpc.getLatestBlockhash = (c) => c?.commitment === "finalized" ? { send: () => new Promise(() => {}) } as never : latest(c);
  const t0 = Date.now();
  const e = await startSession(host({ wallet: reject(), fundOutageMs: 80 }), "feed", args).catch((x) => x);
  assert.equal(e.code, "PENDING"); assert.ok(Date.now() - t0 < 1_000, "bounded");
  rpc.getBlockHeight = h; rpc.getLatestBlockhash = latest;
  assert.equal((await startSession(host({ wallet: reject(), fundOutageMs: 80 }), "feed", args).catch((x) => x)).code, "WALLET_REJECTED", "locks released");
}

// R5DE-08 reprompt: no prompt after the saved deadline, even when height crosses during the preparation.
{
  reset();
  let reads = 0, prompts = 0;
  const readAccounts = rpc.getMultipleAccounts;
  rpc.getMultipleAccounts = (k, c) => { if (k.length === 1 && k[0] === OWNER && ++reads === 2) fx.height = 1400n; return readAccounts(k, c); };
  const e = await startSession(host({ wallet: signer(async () => { prompts++; throw new Error("block height expired"); }) }), "feed", { mint: "reprompt" }).catch((x) => x);
  assert.equal(prompts, 1); assert.equal(e.code, "EXPIRED", e.message);
}

// R5DE-09 insufficient: no session named, no record, an add-SOL hint.
{
  reset();
  fx.chain.get(OWNER)!.lamports = 1000n;
  const before = (await store.list()).length;
  let prompts = 0;
  const e = await startSession(host({ wallet: sender(async () => { prompts++; throw new Error("no"); }) }), "feed", { mint: "short" }).catch((x) => x);
  assert.equal(e.code, "INSUFFICIENT_SOL"); assert.equal(prompts, 0); assert.match(e.hint, /Add SOL/); assert.doesNotMatch(e.hint, /resumeSessions/);
  assert.equal(e.session, undefined); assert.equal((await store.list()).length, before, "no record");
}
// Sweeper: one batched read covers every quiet record; a record holding money still gets swept.
{
  reset();
  const { resumeSessions } = await import("../src/session/run.js");
  const quiet = (await store.list()).filter((r) => r.done || !r.after.length).map((r) => r.address);
  for (const a of quiet) fx.chain.delete(a);
  fx.height = 100_000n;
  const stray = (await store.list()).find((r) => r.done || r.fund.superseded)!.address;
  let batches = 0;
  const read = rpc.getMultipleAccounts;
  rpc.getMultipleAccounts = (k, c) => { batches++; return read(k, c); };
  const all = (await resumeSessions(host())).filter((r) => quiet.includes(r.address));
  assert.equal(all.length, quiet.length); assert.ok(all.every((r) => r.action === "empty")); assert.equal(batches, 1, "one batched read");
  rpc.getMultipleAccounts = read;
  fx.chain.set(stray, { lamports: 50_000_000n, owner: SYSTEM, data: new Uint8Array() });
  const swept = (await resumeSessions(host())).find((r) => r.address === stray);
  assert.equal(swept?.error?.code, "SESSION_REFUNDED", swept?.error?.message); assert.equal(fx.chain.has(stray), false);
  assert.ok((await store.get(stray))?.key);
}
console.log("sessionFlow-r5f-recovery ok");
