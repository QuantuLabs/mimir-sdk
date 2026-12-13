// The wallet renewed the blockhash: its wire's end is unknown to the SDK, so no second prompt, whether it returned a signature or signed bytes.
import assert from "node:assert/strict";
import { Transaction } from "@solana/web3.js";
import { amountIn, fx, heard, host, land, renewedHash, reset, rpc, sender, sessionOf, sign, signer, startSession, store } from "./support/sessionFundFixture.js";

for (const mode of ["signature", "signed"] as const) for (const lands of [1_300n, undefined]) {
  reset(); heard.clear();
  let prompts = 0, wire: Uint8Array | undefined, session = "", amount = 0n, statusReads = 0, fences = 0, sends = 0;
  const height = rpc.getBlockHeight, statuses = rpc.getSignatureStatuses, fence = rpc.getLatestBlockhash;
  rpc.getBlockHeight = () => ({ send: async () => { const h = await height().send(); if (lands !== undefined && wire && h >= lands) { land(wire); fx.heightTick = 0n; } return h; } });
  rpc.getSignatureStatuses = (sigs, cfg) => { if (wire && fx.chain.has(session) === false) statusReads++; return statuses(sigs, cfg); };
  rpc.getLatestBlockhash = (cfg) => { if (wire && !fx.chain.has(session) && cfg?.commitment === "finalized") fences++; return fence(cfg); };
  rpc.sendTransaction = (w) => ({ send: async () => { assert.ok(Buffer.from(w, "base64").equals(wire!), "the same wire"); sends++; return "held"; } });
  const perform = async ({ transaction }: { transaction: Uint8Array }) => {
    prompts++; session = sessionOf(transaction); amount = amountIn(transaction);
    const t = Transaction.from(transaction); t.recentBlockhash = renewedHash; wire = sign(t);
    fx.height = 1_161n; fx.heightTick = 3n;
    return mode === "signed" ? [{ signedTransaction: wire }] : [{ signature: new Uint8Array(t.signature!) }];
  };
  const r = await startSession(host({ wallet: mode === "signed" ? signer(perform) : sender(perform) }), "feed", { mint: `renewed-${mode}-${lands}` }).catch((x) => x);
  fx.heightTick = 0n;
  assert.equal(prompts, 1, mode);
  if (mode === "signed") assert.ok(sends > 1, "rebroadcast"); else assert.equal(sends, 0, "the wallet sent it");
  if (lands) { assert.equal(r.state, "ready", r.message); assert.equal(heard.size, 1); continue; }
  assert.equal(r.code, "EXPIRED", r.message);
  assert.equal(statusReads, 0, "no exclusion attempt");
  assert.equal(fences, 0, "no exclusion attempt");
  const rec = (await store.get(session))!;
  assert.equal(BigInt(rec.funded!), amount);
  assert.equal(rec.fund.deadlineHeight, String(1_161n + 300n + 3n));
}
console.log("sessionFlow-r5b-reblockhash ok");
