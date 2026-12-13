// What a wallet error proves is bound to that call: only a sign-only error or 4001 before a signature is non-send.
import assert from "node:assert/strict";
import { Transaction } from "@solana/web3.js";
import { MimirError } from "../src/easy/error.js";
import { amountIn, fx, heard, host, land, OWNER, renewedHash, reset, resumeSession, rpc, sender, sessionOf, sign, signer, startSession, store } from "./support/sessionFundFixture.js";

// One frozen Error, used first on a sign-only call, then thrown after a live send: one prompt, the cap counts it.
{
  reset(); heard.clear();
  const reused = Object.freeze(new Error("blockhash expired"));
  let warm = 0;
  const warmError = await startSession(host({ wallet: signer(async () => { warm++; throw reused; }) }), "feed", { mint: "marker-warm" }).catch((e) => e);
  assert.strictEqual(warmError.cause, reused); assert.equal(warm, 2);
  let prompts = 0, session = "", amount = 0n;
  const wallet = sender(async ({ transaction }) => {
    prompts++; session = sessionOf(transaction); amount = amountIn(transaction); sign(Transaction.from(transaction));
    fx.heightTick = 50n; throw reused;
  });
  const e = await startSession(host({ wallet, extra: 500_000_000n }), "feed", { mint: "marker-reuse" }).catch((x) => x);
  fx.heightTick = 0n;
  assert.equal(prompts, 1); assert.equal(e.code, "EXPIRED", e.message);
  const rec = (await store.get(session))!;
  assert.equal(BigInt(rec.funded!), amount); assert.ok(rec.key);
}

// « rejected » after a broadcast: no refund while the top-up is live; its late landing is recovered.
{
  reset(); heard.clear();
  let prompts = 0, session = "", held: Uint8Array | undefined, submitted = 0;
  rpc.sendTransaction = () => ({ send: async () => { submitted++; return "queued"; } });
  const wallet = sender(async ({ transaction }) => {
    prompts++; session = sessionOf(transaction);
    const t = Transaction.from(transaction);
    if (prompts === 1) { const sig = land(sign(t)); return [{ signature: Buffer.from((await import("bs58")).default.decode(sig)) }]; }
    t.recentBlockhash = renewedHash; held = sign(t);
    await rpc.sendTransaction(Buffer.from(held).toString("base64")).send();
    fx.heightTick = 50n;
    throw new Error("RPC rejected response after broadcast");
  });
  const onStep = (e: { kind: string; state: string }) => { if (e.kind === "fund" && e.state === "finalized") fx.quoteIn = 8_000_000n; };
  const e = await startSession(host({ wallet, onStep }), "feed", { mint: "rejected-after-send" }).catch((x) => x);
  fx.heightTick = 0n;
  assert.equal(e.code, "EXPIRED", e.message); assert.equal(prompts, 2); assert.equal(submitted, 1);
  const deposit = fx.chain.get(session)!.lamports;
  assert.ok(deposit > 0n, "no refund");
  assert.equal((await resumeSession(host({ onStep }), session)).action, "cleanup");
  assert.equal(fx.chain.has(session), false, "the available deposit is swept");
  land(held!);
  const done = await resumeSession(host(), session);
  assert.equal(done.error?.code, "SESSION_REFUNDED", `${done.action} ${done.error?.message}`);
  assert.equal(fx.chain.has(session), false, "the late top-up is swept");
  assert.ok((await store.get(session))?.key);
}

// A native MimirError from the send route is unresolved as well.
{
  reset();
  let prompts = 0, session = "";
  const wallet = sender(async ({ transaction }) => { prompts++; session = sessionOf(transaction); fx.heightTick = 50n; throw new MimirError("WALLET_REJECTED", "after the broadcast", "now"); });
  const e = await startSession(host({ wallet }), "feed", { mint: "native-send" }).catch((x) => x);
  fx.heightTick = 0n;
  assert.equal(prompts, 1); assert.equal(e.code, "EXPIRED", e.message);
  assert.equal((await resumeSession(host(), session)).action, "empty");
}

// 4001 from the send route: nothing was sent, at once, and the empty record can go after its deadline.
{
  reset();
  let prompts = 0, session = "", sent = false;
  const wallet = sender(async ({ transaction }) => { prompts++; session = sessionOf(transaction); throw Object.assign(new Error("User rejected"), { code: 4001 }); });
  const e = await startSession(host({ wallet, onStep: (x: { kind: string; state: string }) => { if (x.state === "sent") sent = true; } }), "feed", { mint: "reject-4001" }).catch((x) => x);
  assert.equal(e.code, "WALLET_REJECTED"); assert.equal(prompts, 1); assert.equal(sent, false);
  fx.height = BigInt((await store.get(session))!.fund.deadlineHeight!) + 1n;
  assert.equal((await resumeSession(host(), session)).action, "empty");
}

// Preflight: a short owner opens no prompt and writes no record; a failed read goes on to the prompt.
{
  reset();
  fx.chain.get(OWNER)!.lamports = 1_000n;
  let prompts = 0;
  const before = (await store.list()).length;
  const wallet = sender(async () => { prompts++; throw Object.assign(new Error("declined"), { code: 4001 }); });
  const e = await startSession(host({ wallet }), "feed", { mint: "short" }).catch((x) => x);
  assert.equal(e.code, "INSUFFICIENT_SOL", e.message); assert.ok(/Add SOL/.test(e.hint) || /resumeSessions/.test(e.hint)); assert.equal(prompts, 0);
  assert.equal((await store.list()).length, before);
  const accounts = rpc.getMultipleAccounts;
  rpc.getMultipleAccounts = (keys, cfg) => keys[0] === OWNER ? { send: () => Promise.reject(new Error("down")) } as never : accounts(keys, cfg);
  const e2 = await startSession(host({ wallet }), "feed", { mint: "short-read-failed" }).catch((x) => x);
  assert.equal(e2.code, "WALLET_REJECTED"); assert.equal(prompts, 1);
}
console.log("sessionFlow-r5d-provenance ok");
