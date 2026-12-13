// The SDK RPC passed the local deadline while the wallet's own wire may still land: the key stays, resume recovers.
import assert from "node:assert/strict";
import bs58 from "bs58";
import { Transaction } from "@solana/web3.js";
import { amountIn, fx, host, land, renewedHash, reset, resumeSession, rpc, sender, sessionOf, sign, signer, startSession, store } from "./support/sessionFundFixture.js";

for (const mode of ["signature", "signed", "error"] as const) {
  reset();
  let wire: Uint8Array | undefined, session = "", amount = 0n, prompts = 0, sends = 0, reads = 0;
  rpc.sendTransaction = () => ({ send: async () => { sends++; return "queued-not-landed"; } });
  const perform = async ({ transaction }: { transaction: Uint8Array }) => {
    prompts++; session = sessionOf(transaction); amount = amountIn(transaction);
    const t = Transaction.from(transaction); t.recentBlockhash = renewedHash; wire = sign(t);
    fx.height = 1_001n; fx.heightTick = 50n;
    if (mode === "signed") return [{ signedTransaction: wire }];
    await rpc.sendTransaction(Buffer.from(wire).toString("base64")).send();
    if (mode === "error") throw new Error("block height expired after submission");
    return [{ signature: bs58.decode(bs58.encode(Transaction.from(wire).signature!)) }];
  };
  const e = await startSession(host({ wallet: mode === "signed" ? signer(perform) : sender(perform) }), "feed", { mint: `late-${mode}` }).catch((x) => x);
  fx.heightTick = 0n;
  assert.equal(prompts, 1, mode); assert.equal(e.code, "EXPIRED", e.message); assert.ok(sends > 0, mode);
  fx.height = 5_000n;
  const accounts = rpc.getMultipleAccounts, info = rpc.getAccountInfo;
  rpc.getMultipleAccounts = (k, c) => { reads++; return accounts(k, c); };
  rpc.getAccountInfo = (k, c) => { reads++; return info(k, c); };
  const resumed = await resumeSession(host(), session);
  assert.equal(resumed.action, "empty", mode); assert.ok(reads > 0);
  assert.equal(BigInt((await store.get(session))!.funded!), amount); assert.ok((await store.get(session))?.key, mode);
  rpc.getMultipleAccounts = accounts; rpc.getAccountInfo = info;
  land(wire!);
  const done = await resumeSession(host(), session);
  assert.equal(done.finished, true, `${mode}: ${done.action} ${done.error?.message}`);
}

// A wallet-signature attempt that finalized as failed is settled: its empty record is settled; the key stays.
{
  reset();
  let session = "", sig = "";
  const wallet = sender(async ({ transaction }) => { session = sessionOf(transaction); const w = sign(Transaction.from(transaction)); sig = bs58.encode(Transaction.from(w).signature!); fx.heightTick = 50n; return [{ signature: bs58.decode(sig) }]; });
  await startSession(host({ wallet }), "feed", { mint: "failed-final" }).catch((x) => x);
  fx.heightTick = 0n; fx.height = 5_000n;
  assert.equal((await resumeSession(host(), session)).action, "empty");
  fx.statuses.set(sig, "err");
  assert.equal((await resumeSession(host(), session)).action, "empty");
}
console.log("sessionFlow-r5d-late-landing ok");
