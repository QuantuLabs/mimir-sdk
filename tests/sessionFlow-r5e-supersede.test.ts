// An attempt past its deadline gives way to a new session; late money in the old one only refunds.
import assert from "node:assert/strict";
import bs58 from "bs58";
import { Transaction } from "@solana/web3.js";
import { FEED, OWNER, fx, host, land, reset, resumeSession, rpc, sender, sessionOf, sign, signer, startSession, store } from "./support/sessionFundFixture.js";

const expire = () => { fx.height = 1_001n; fx.heightTick = 50n; };
const honest = () => signer(async ({ transaction }) => { const w = sign(Transaction.from(transaction)); land(w); return [{ signedTransaction: w }]; });

for (const mode of ["signature", "reject"] as const) {
  reset();
  const args = { mint: `r5e-${mode}` };
  let wire: Uint8Array | undefined, old = "", prompts = 0;
  const first = sender(async ({ transaction }) => {
    prompts++; old = sessionOf(transaction); wire = sign(Transaction.from(transaction)); expire();
    if (mode === "reject") throw new Error("User rejected the request");
    return [{ signature: bs58.decode(bs58.encode(Transaction.from(wire).signature!)) }];
  });
  const e = await startSession(host({ wallet: first }), "feed", args).catch((x) => x);
  assert.equal(e.code, "EXPIRED", e.message); assert.equal(prompts, 1);
  fx.heightTick = 0n; fx.height = 5_000n;
  const watched = await resumeSession(host(), old);
  assert.equal(watched.action, "empty", mode); assert.equal(watched.retired, true, mode);

  // A new click: a new session, one prompt, the old record and key kept.
  const before = fx.chain.get(OWNER)!.lamports;
  let fresh = 0, plans = 0;
  const made = await startSession(host({ wallet: signer(async ({ transaction }) => { fresh++; assert.notEqual(sessionOf(transaction), old); const w = sign(Transaction.from(transaction)); land(w); return [{ signedTransaction: w }]; }) }), "feed", args);
  assert.equal(fresh, 1, mode); assert.equal(made.feed, FEED);
  const kept = await store.get(old);
  assert.ok(kept?.key, mode); assert.equal(kept?.fund.superseded, true);
  assert.equal((await resumeSession(host(), old)).action, "empty", "still watched");

  // The old wire lands: a refund in full minus the fee, no second creation, the key gone only after.
  const spent = before - fx.chain.get(OWNER)!.lamports, heldBefore = fx.chain.get(OWNER)!.lamports;
  land(wire!);
  const paid = heldBefore - fx.chain.get(OWNER)!.lamports;
  let keyAtReturn = false;
  const r = await resumeSession(host({ plan: async () => { plans++; throw new Error("no re-plan"); }, onStep: async (x: { kind: string; state: string }) => { if (x.kind === "return" && x.state === "prepared") keyAtReturn = !!(await store.get(old))?.key; } }), old);
  assert.equal(r.action, "cleanup", `${r.action} ${r.error?.message}`); assert.equal(r.finished, false); assert.equal(r.error?.code, "SESSION_REFUNDED");
  assert.equal(plans, 0, "never plans a creation"); assert.ok(keyAtReturn, "key held until the return");
  assert.equal(r.returnedLamports, paid - 5_000n - 5_000n, `${mode}: amount minus both fees`);
  assert.equal(fx.chain.has(old), false); assert.ok(spent > 0n);
  assert.ok((await store.get(old))?.key, "key kept while the return may still be re-read");
  fx.height += 400n;
  assert.equal((await resumeSession(host(), old)).action, "empty");
  assert.ok((await store.get(old))?.key, "the key is never deleted");
}

// Inside the deadline, or an unreadable height: still blocking, no prompt. Past it, status or money do not block: the old record is swept.
{
  reset();
  const args = { mint: "r5e-block" };
  let wire: Uint8Array | undefined, old = "";
  await startSession(host({ wallet: sender(async ({ transaction }) => { old = sessionOf(transaction); wire = sign(Transaction.from(transaction)); fx.height = 1_001n; fx.heightTick = 50n; return [{ signature: bs58.decode(bs58.encode(Transaction.from(wire).signature!)) }]; }) }), "feed", args).catch((x) => x);
  fx.heightTick = 0n;
  const deadline = BigInt((await store.get(old))!.fund.deadlineHeight!);
  const tryAgain = () => startSession(host({ wallet: honest() }), "feed", args).catch((x) => x);
  fx.height = deadline;
  let e = await tryAgain();
  assert.equal(e.code, "PENDING"); assert.equal(e.session, old);
  fx.height = deadline + 1n;
  const h = rpc.getBlockHeight;
  rpc.getBlockHeight = () => ({ send: async () => { throw new Error("down"); } });
  e = await tryAgain(); assert.equal(e.session, old, "unreadable height");
  rpc.getBlockHeight = h;
  assert.equal((await store.get(old))?.fund.superseded, undefined);
  land(wire!);
  const made = await tryAgain();
  assert.equal(made.feed, FEED, "no live attempt: replaced even with landed money");
  assert.equal((await store.get(old))?.fund.superseded, true);
  assert.equal((await resumeSession(host(), old)).error?.code, "SESSION_REFUNDED");
}

// A retired attempt never blocks a landed sibling.
{
  reset();
  const args = { mint: "r5e-sibling" };
  let old = "", second = "", wire: Uint8Array | undefined;
  const stuck = (save: (s: string, w: Uint8Array) => void) => sender(async ({ transaction }) => { const w = sign(Transaction.from(transaction)); save(sessionOf(transaction), w); fx.height += 1n; fx.heightTick = 50n; return [{ signature: bs58.decode(bs58.encode(Transaction.from(w).signature!)) }]; });
  await startSession(host({ wallet: stuck((s) => { old = s; }) }), "feed", args).catch((x) => x);
  fx.heightTick = 0n; fx.height += 1_000n;
  await startSession(host({ wallet: stuck((s, w) => { second = s; wire = w; }) }), "feed", args).catch((x) => x);
  fx.heightTick = 0n; fx.height += 1_000n;
  assert.notEqual(old, second);
  land(wire!);
  const done = await resumeSession(host(), second);
  assert.equal(done.finished, true, `${done.action} ${done.error?.message}`);
}
console.log("sessionFlow-r5e-supersede ok");
