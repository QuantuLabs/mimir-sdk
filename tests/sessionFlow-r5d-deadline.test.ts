// Both re-prompt routes re-check the saved deadline right before admitting the prompt.
import assert from "node:assert/strict";
import { Transaction } from "@solana/web3.js";
import { fx, host, reset, resumeSession, rpc, sessionOf, sign, signer, startSession, store } from "./support/sessionFundFixture.js";

// Case A: sign-only expiry, the chain passes the deadline after closeFund.
{
  reset();
  let prompts = 0, closed = false, session = "";
  const height = rpc.getBlockHeight;
  rpc.getBlockHeight = () => ({ send: async () => { const h = await height().send(); if (prompts && !closed) { closed = true; fx.height = 1_400n; } return h; } });
  const wallet = signer(async ({ transaction }) => { prompts++; session = sessionOf(transaction); throw new Error("block height expired"); });
  const e = await startSession(host({ wallet }), "feed", { mint: "case-a" }).catch((x) => x);
  assert.equal(prompts, 1); assert.equal(e.code, "EXPIRED", e.message);
  assert.equal(BigInt((await store.get(session))!.funded!), 0n, "the unsent attempt left the counter");
  assert.equal((await resumeSession(host(), session)).action, "empty", "nothing can land");
}

// Case B: own wire proven excluded while the proof crosses the deadline.
{
  reset();
  let prompts = 0, session = "";
  const statuses = rpc.getSignatureStatuses;
  rpc.getSignatureStatuses = (sigs, cfg) => ({ send: async () => { fx.height = 1_400n; return statuses(sigs, cfg).send(); } });
  rpc.sendTransaction = () => ({ send: async () => { fx.height = 1_200n; return "held"; } });
  const wallet = signer(async ({ transaction }) => { prompts++; session = sessionOf(transaction); return [{ signedTransaction: sign(Transaction.from(transaction)) }]; });
  const e = await startSession(host({ wallet }), "feed", { mint: "case-b" }).catch((x) => x);
  assert.equal(prompts, 1); assert.equal(e.code, "EXPIRED", e.message);
  rpc.getSignatureStatuses = statuses;
  assert.equal((await resumeSession(host(), session)).action, "empty", "proven excluded");
}

// Own wire past the deadline with no proof taken in the run: resume proves it, then the record goes.
{
  reset();
  let session = "", wire: Uint8Array | undefined;
  const wallet = signer(async ({ transaction }) => { session = sessionOf(transaction); wire = sign(Transaction.from(transaction)); return [{ signedTransaction: wire }]; });
  rpc.sendTransaction = () => ({ send: async () => { fx.height = 1_400n; return "held"; } });
  const e = await startSession(host({ wallet }), "feed", { mint: "case-b-resume" }).catch((x) => x);
  assert.equal(e.code, "EXPIRED", e.message); assert.ok(wire);
  assert.equal((await resumeSession(host(), session)).action, "empty");
}
console.log("sessionFlow-r5d-deadline ok");
