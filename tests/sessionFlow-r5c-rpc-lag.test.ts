// Our RPC lags the wallet's: the wire stays valid past what we can see, so one prompt, never two landed transfers.
import assert from "node:assert/strict";
import { Transaction } from "@solana/web3.js";
import { amountIn, fx, heard, host, land, renewedHash, reset, resumeSession, rpc, sender, sessionOf, sign, signer, startSession, store } from "./support/sessionFundFixture.js";

const LANDS_AT = 1193n;
for (const mode of ["signature", "signed", "error"] as const) {
  for (const lands of [true, false]) {
    reset(); heard.clear();
    const fence = rpc.getLatestBlockhash, balance = rpc.getMultipleAccounts, confirmed = rpc.getBlockHeight;
    rpc.getLatestBlockhash = (cfg) => cfg?.commitment !== "finalized" ? fence() : ({ send: async () => {
      const f = fx.height - 32n; return { context: { slot: f + 1n }, value: { blockhash: renewedHash, lastValidBlockHeight: f + 150n } }; } });
    rpc.getMultipleAccounts = (keys, cfg) => { const q = balance(keys, cfg); return { send: async () => { const v = await q.send(); if (cfg?.commitment === "finalized") v.context.slot = fx.height - 31n; return v; } }; };
    let prompts = 0, first: Uint8Array | undefined, amount = 0n, session = "";
    rpc.getBlockHeight = () => ({ send: async () => { const h = await confirmed().send(); if (lands && first && h >= LANDS_AT) { land(first); fx.heightTick = 0n; } return h; } });
    rpc.sendTransaction = (wire) => ({ send: async () => (Transaction.from(Buffer.from(wire, "base64")), "held") });
    const perform = async ({ transaction }: { transaction: Uint8Array }) => {
      prompts++;
      assert.equal(prompts, 1, "a second prompt while the wire may land");
      session = sessionOf(transaction); amount = amountIn(transaction);
      const t = Transaction.from(transaction); t.recentBlockhash = renewedHash; first = sign(t);
      fx.height = 1001n; fx.heightTick = 3n;
      if (mode === "error") throw new Error("block height expired after send");
      return mode === "signed" ? [{ signedTransaction: first }] : [{ signature: new Uint8Array(Transaction.from(first).signature!) }];
    };
    const wallet = mode === "signed" ? signer(perform) : sender(perform);
    const run = await startSession(host({ wallet, extra: 500_000_000n }), "feed", { mint: `lag-${mode}-${lands}` }).then((x) => x, (e) => e);
    fx.heightTick = 0n;
    assert.equal(prompts, 1, mode);
    assert.ok(amount > 500_000_000n, mode);
    if (lands) {
      assert.equal(run.state, "ready", `${mode}: ${run.message}`);
      assert.equal(heard.size, 1, `${mode}: one transfer`);
      assert.equal(fx.chain.has(session), false, `${mode}: session emptied`);
    } else {
      assert.equal(run.code, "EXPIRED", `${mode}: ${run.message}`);
      const rec = (await store.get(session))!;
      assert.equal(BigInt(rec.funded!), amount, `${mode}: the reservation stays`);
      assert.ok(rec.key, `${mode}: the key stays`);
      land(first!);
      const resumed = await resumeSession(host({ wallet, extra: 500_000_000n }), session);
      assert.equal(resumed.finished, true, `${mode}: a late landing finishes on resume: ${resumed.action} ${resumed.error?.message}`);
      assert.equal(fx.chain.has(session), false, mode);
    }
  }
}
console.log("sessionFlow-r5c-rpc-lag ok");
