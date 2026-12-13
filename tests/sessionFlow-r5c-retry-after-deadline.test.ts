// The deadline comes first: a height past it opens no prompt, whatever the wallet answered.
import assert from "node:assert/strict";
import { Transaction } from "@solana/web3.js";
import { amountIn, fx, host, reset, rpc, sender, sessionOf, sign, signer, startSession, store } from "./support/sessionFundFixture.js";

for (const mode of ["wallet-error", "signed-original"] as const) {
  reset();
  const height = rpc.getBlockHeight;
  let prompts = 0, session = "", amount = 0n, reads = 0, after = false;
  rpc.getBlockHeight = () => ({ send: async () => { if (after && ++reads > 1) fx.height = 1_400n; return height().send(); } });
  const perform = async ({ transaction }: { transaction: Uint8Array }) => {
    prompts++; session = sessionOf(transaction); amount = amountIn(transaction); after = true;
    if (mode === "wallet-error") throw new Error("block height expired");
    return [{ signedTransaction: sign(Transaction.from(transaction)) }];
  };
  const e = await startSession(host({ wallet: mode === "wallet-error" ? sender(perform) : signer(perform) }), "feed", { mint: mode }).catch((x) => x);
  assert.equal(prompts, 1, mode);
  assert.equal(e.code, "EXPIRED", `${mode}: ${e.message}`);
  const rec = (await store.get(session))!;
  assert.equal(rec.fund.deadlineHeight, "1300");
  assert.equal(BigInt(rec.funded!), amount, `${mode}: no subtraction`);
  assert.ok(rec.key, mode);
}
console.log("sessionFlow-r5c-retry-after-deadline ok");
