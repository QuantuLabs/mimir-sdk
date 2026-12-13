// The 1 SOL cap: a proven-excluded wire leaves the counter; a signature-only wire never does, and recovery waits then deletes.
import assert from "node:assert/strict";
import { Transaction } from "@solana/web3.js";
import { amountIn, fx, heard, host, land, reset, resumeSession, rpc, sender, sessionOf, sign, signer, startSession, store } from "./support/sessionFundFixture.js";

const EXTRA = 500_000_000n;
// Case B: both prompts above 0.5 SOL, one landed, within the cap.
{
  reset(); heard.clear();
  let prompts = 0, between = false, amount = 0n, fenced = 0;
  const balance = rpc.getMultipleAccounts;
  rpc.getMultipleAccounts = (keys, cfg) => { if (between && cfg?.minContextSlot !== undefined) fenced++; return balance(keys, cfg); };
  rpc.sendTransaction = (w) => ({ send: async () => { if (between) { fx.height = 1_151n; return "held"; } return land(Buffer.from(w, "base64")); } });
  const wallet = signer(async ({ transaction }) => {
    prompts++; amount = amountIn(transaction);
    between = prompts === 1;
    return [{ signedTransaction: sign(Transaction.from(transaction)) }];
  });
  const r = await startSession(host({ wallet, extra: EXTRA }), "feed", { mint: "cap-excluded" });
  assert.ok(amount > EXTRA && amount <= 1_000_000_000n);
  assert.equal(r.state, "ready"); assert.equal(prompts, 2); assert.equal(heard.size, 1); assert.ok(fenced > 0);
}

// Signature only: no subtraction, EXPIRED, resume waits inside the deadline and deletes the empty session past it.
{
  reset();
  let prompts = 0, session = "", amount = 0n;
  const wallet = sender(async ({ transaction }) => {
    prompts++; session = sessionOf(transaction); amount = amountIn(transaction); fx.heightTick = 50n;
    return [{ signature: new Uint8Array(Transaction.from(sign(Transaction.from(transaction))).signature!) }];
  });
  const e = await startSession(host({ wallet, extra: EXTRA }), "feed", { mint: "cap-signature" }).catch((x) => x);
  fx.heightTick = 0n;
  assert.equal(prompts, 1); assert.equal(e.code, "EXPIRED", e.message);
  const rec = (await store.get(session))!;
  assert.equal(BigInt(rec.funded!), amount, "the reservation stays");
  fx.height = BigInt(rec.fund.deadlineHeight!);
  assert.equal((await resumeSession(host(), session)).action, "wait");
  fx.height += 1n;
  assert.equal((await resumeSession(host(), session)).action, "empty", "past the deadline nothing is live; the attempt stays unsettled and the key stays");
  assert.ok((await store.get(session))?.key);
}
console.log("sessionFlow-r5b-expired-cap ok");
