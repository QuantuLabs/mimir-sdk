// A wallet error: only a sign-only call proves nothing was sent.
import assert from "node:assert/strict";
import { Transaction } from "@solana/web3.js";
import { amountIn, fx, heard, host, land, OWNER, reset, rpc, sender, sessionOf, sign, signer, startSession, store } from "./support/sessionFundFixture.js";

const heldUntil = (at: bigint | undefined, held: () => Uint8Array | undefined) => {
  const height = rpc.getBlockHeight;
  rpc.getBlockHeight = () => ({ send: async () => { const h = await height().send(); if (at !== undefined && h >= at && held()) { land(held()!); fx.heightTick = 0n; } return h; } });
};

// signAndSend submitted the wire, then threw: it lands late, one prompt.
for (const lands of [1_140n, undefined]) {
  reset(); heard.clear();
  let prompts = 0, submitted: Uint8Array | undefined, session = "", amount = 0n, sends = 0;
  rpc.sendTransaction = () => ({ send: async () => { sends++; return "queued"; } });
  heldUntil(lands, () => submitted);
  const wallet = sender(async ({ transaction }) => {
    prompts++; session = sessionOf(transaction); amount = amountIn(transaction);
    submitted = sign(Transaction.from(transaction)); fx.height = 1_001n; fx.heightTick = 2n;
    await rpc.sendTransaction(Buffer.from(submitted).toString("base64")).send();
    throw new Error("block height expired while waiting for wallet confirmation");
  });
  const r = await startSession(host({ wallet }), "feed", { mint: `send-error-${lands}` }).catch((x) => x);
  fx.heightTick = 0n;
  assert.equal(prompts, 1); assert.equal(sends, 1, "the wallet submitted before it threw");
  if (lands) { assert.equal(r.state, "ready", r.message); assert.equal(heard.size, 1); }
  else { assert.equal(r.code, "EXPIRED", r.message); assert.equal(BigInt((await store.get(session))!.funded!), amount); assert.equal(fx.chain.has(session), false); }
}

// signTransaction threw an expiry answer: nothing exists to land, one more prompt, no chain wait.
{
  reset(); heard.clear();
  let prompts = 0, recorded = 0n, amount = 0n, session = "", statusReads = 0;
  const statuses = rpc.getSignatureStatuses;
  rpc.getSignatureStatuses = (sigs, cfg) => { if (prompts === 1) statusReads++; return statuses(sigs, cfg); };
  rpc.sendTransaction = (wire) => ({ send: async () => land(Buffer.from(wire, "base64")) });
  const wallet = signer(async ({ transaction }) => {
    prompts++; session = sessionOf(transaction); amount = amountIn(transaction);
    if (prompts === 1) throw new Error("block height expired while waiting for wallet confirmation");
    recorded = BigInt((await store.get(session))!.funded!);
    return [{ signedTransaction: sign(Transaction.from(transaction)) }];
  });
  const r = await startSession(host({ wallet }), "feed", { mint: "sign-error" });
  assert.equal(r.state, "ready"); assert.equal(prompts, 2); assert.equal(heard.size, 1);
  assert.equal(recorded, amount, "the unsent attempt left the counter");
  assert.equal(statusReads, 0);
}

// A sign-only call that expires twice stops at two prompts; any other sign-only error stops at one.
for (const [message, expected] of [["blockhash expired", 2], ["wallet crashed", 1]] as const) {
  reset();
  let prompts = 0;
  const wallet = signer(async () => { prompts++; throw new Error(message); });
  await assert.rejects(startSession(host({ wallet }), "feed", { mint: `sign-${message}` }), new RegExp(message));
  assert.equal(prompts, expected, message);
}

// An error object the SDK cannot mark, and a mock without the marker, are unknown: no second prompt.
for (const thrown of ["block height expired", Object.freeze(new Error("block height expired"))]) {
  reset();
  let prompts = 0;
  const e = await startSession(host({ wallet: { address: () => OWNER, prompts: true, sign: async () => new Uint8Array(), legacy: async () => { prompts++; fx.heightTick = 50n; throw thrown; } } }), "feed", { mint: `unknown-${typeof thrown}` }).catch((x) => x);
  assert.equal(prompts, 1); assert.equal(e.code, "EXPIRED", e.message);
}
console.log("sessionFlow-r5b-wallet-error ok");
