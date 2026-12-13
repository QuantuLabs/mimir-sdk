// One elapsed budget across closeFund, reads, proofs and rebroadcasts; a healthy wait is no outage.
import assert from "node:assert/strict";
import { Transaction } from "@solana/web3.js";
import { fx, host, reset, resumeSession, rpc, sender, sessionOf, sign, signer, startSession, store } from "./support/sessionFundFixture.js";

const BOUND = 80;
const hang = () => ({ send: () => new Promise<never>(() => {}) });

// A hanging height spans closeFund and the loop: PENDING after one budget.
{
  reset(); let session = "", thrownAt = 0;
  const wallet = sender(async ({ transaction }) => { session = sessionOf(transaction); rpc.getBlockHeight = hang as never; thrownAt = Date.now(); throw new Error("send uncertain"); });
  const e = await startSession(host({ wallet, fundOutageMs: BOUND }), "feed", { mint: "budget-close" }).catch((x) => x);
  const took = Date.now() - thrownAt;
  assert.equal(e.code, "PENDING", e.message); assert.ok(took < BOUND * 1.6, `one budget: ${took} ms`);
  assert.ok((await store.get(session))?.key);
  assert.equal((await resumeSession(host({ fundOutageMs: BOUND }), session)).action, "wait", "lock released");
}

// Reads answer, the height stands past lvbh, the exclusion proof never answers: PENDING, not a held lock.
{
  reset(); let session = "", armed = false, thrownAt = 0;
  const latest = rpc.getLatestBlockhash;
  rpc.getLatestBlockhash = (cfg) => armed && cfg?.commitment === "finalized" ? hang() as never : latest(cfg);
  rpc.sendTransaction = () => ({ send: async () => { fx.height = 1_200n; return "held"; } });
  const wallet = signer(async ({ transaction }) => { session = sessionOf(transaction); armed = true; thrownAt = Date.now(); return [{ signedTransaction: sign(Transaction.from(transaction)) }]; });
  const e = await startSession(host({ wallet, fundOutageMs: BOUND }), "feed", { mint: "budget-proof" }).catch((x) => x);
  const took = Date.now() - thrownAt;
  assert.equal(e.code, "PENDING", e.message); assert.ok(took < BOUND * 1.6, `one budget: ${took} ms`);
  armed = false;
  assert.notEqual((await resumeSession(host({ fundOutageMs: BOUND }), session)).action, "busy");
}

// A rebroadcast that never answers shares the budget.
{
  reset();
  let thrownAt = 0;
  rpc.sendTransaction = hang as never;
  const wallet = signer(async ({ transaction }) => { thrownAt = Date.now(); return [{ signedTransaction: sign(Transaction.from(transaction)) }]; });
  const e = await startSession(host({ wallet, fundOutageMs: BOUND }), "feed", { mint: "budget-send" }).catch((x) => x);
  const took = Date.now() - thrownAt;
  assert.equal(e.code, "PENDING", e.message); assert.ok(took < BOUND * 1.6, `one budget: ${took} ms`);
}

// Reads succeed and the height advances for longer than the budget: no PENDING, the deadline decides.
{
  reset();
  const height = rpc.getBlockHeight;
  let on = false, startedAt = 0;
  rpc.getBlockHeight = () => ({ send: async () => { if (on) { await new Promise((r) => setTimeout(r, 2)); fx.height += 1n; } return height().send(); } });
  const wallet = sender(async () => { on = true; startedAt = Date.now(); throw new Error("send uncertain"); });
  const e = await startSession(host({ wallet, fundOutageMs: BOUND }), "feed", { mint: "budget-healthy" }).catch((x) => x);
  assert.equal(e.code, "EXPIRED", e.message); assert.ok(Date.now() - startedAt > BOUND, "outlived one budget");
}
console.log("sessionFlow-r5d-budget ok");
