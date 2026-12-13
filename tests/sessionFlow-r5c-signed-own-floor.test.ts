// Case B: our own signed wire is the only returned wire with a provable end. The next prompt needs the finalized fence past its requested height, a null status and a short balance.
import assert from "node:assert/strict";
import { Transaction } from "@solana/web3.js";
import { amountIn, fx, heard, host, land, renewedHash, reset, rpc, sessionOf, sign, signer, startSession, store } from "./support/sessionFundFixture.js";

const scenario = (finalizedLag: bigint) => {
  reset(); heard.clear();
  const fence = rpc.getLatestBlockhash, statuses = rpc.getSignatureStatuses, balance = rpc.getMultipleAccounts;
  const s = { prompts: 0, between: false, fences: 0, statusReads: 0, fencedBalances: [] as unknown[], retryAt: 0n, recorded: 0n, session: "", amount: 0n };
  rpc.getLatestBlockhash = (cfg) => {
    if (s.between && cfg?.commitment === "finalized") s.fences++;
    return cfg?.commitment !== "finalized" ? fence() : { send: async () => { const f = fx.height - finalizedLag; return { context: { slot: f + 1n }, value: { blockhash: renewedHash, lastValidBlockHeight: f + 150n } }; } };
  };
  rpc.getSignatureStatuses = (sigs, cfg) => { if (s.between) s.statusReads++; return statuses(sigs, cfg); };
  rpc.getMultipleAccounts = (keys, cfg) => { if (s.between && cfg?.minContextSlot !== undefined) s.fencedBalances.push(cfg.minContextSlot); return balance(keys, cfg); };
  const wallet = signer(async ({ transaction }) => {
    s.prompts++; s.session = sessionOf(transaction); s.amount = amountIn(transaction);
    if (s.prompts > 1) {
      s.retryAt = fx.height; s.between = false; fx.heightTick = 0n;
      s.recorded = BigInt((await store.get(s.session))!.funded!);
      const again = sign(Transaction.from(transaction)); land(again);
      return [{ signedTransaction: again }];
    }
    s.between = true; fx.height = 1_100n;
    return [{ signedTransaction: sign(Transaction.from(transaction)) }];
  });
  return { s, wallet };
};

// Requested height 1150, returned at 1100: the fence passes 1150 and the next prompt opens with no extra floor.
{
  const { s, wallet } = scenario(0n);
  rpc.sendTransaction = () => ({ send: async () => { if (s.between) fx.height = 1_151n; return "sent"; } });
  const r = await startSession(host({ wallet, extra: 500_000_000n }), "feed", { mint: "own-floor" });
  assert.equal(r.state, "ready"); assert.equal(s.prompts, 2); assert.equal(heard.size, 1);
  assert.equal(s.retryAt, 1_151n);
  assert.equal(s.recorded, s.amount, "the excluded wire left the counter");
  assert.ok(s.fences > 0 && s.statusReads > 0, "fence and status read before the prompt");
  assert.ok(s.fencedBalances.length > 0, "the short balance is read at the fence");
}

// The confirmed height passes 1150 long before the finalized one: no prompt until the fence does.
{
  const { s, wallet } = scenario(32n);
  rpc.sendTransaction = () => ({ send: async () => { if (s.between) fx.heightTick = 2n; return "sent"; } });
  const r = await startSession(host({ wallet }), "feed", { mint: "own-floor-lag" });
  assert.equal(r.state, "ready"); assert.equal(s.prompts, 2);
  assert.ok(s.retryAt - 32n > 1_150n, `prompt at ${s.retryAt}`);
}

// A status appears for the wire: not excluded, no second prompt.
{
  const { s, wallet } = scenario(0n);
  const statuses = rpc.getSignatureStatuses;
  rpc.getSignatureStatuses = (sigs, cfg) => { const q = statuses(sigs, cfg); return { send: async () => ({ ...(await q.send()), value: [{ slot: fx.height, confirmations: 1, confirmationStatus: "confirmed", err: null, status: { Ok: null } }] as never[] }) }; };
  rpc.sendTransaction = () => ({ send: async () => { if (s.between) fx.heightTick = 5n; return "sent"; } });
  const e = await startSession(host({ wallet }), "feed", { mint: "own-floor-status" }).catch((x) => x);
  assert.equal(e.code, "EXPIRED", e.message); assert.equal(s.prompts, 1);
  assert.equal(BigInt((await store.get(s.session))!.funded!), s.amount);
}
console.log("sessionFlow-r5c-signed-own-floor ok");
