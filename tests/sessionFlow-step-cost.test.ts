// Two child-price steps of different cost: each is bounded by its own cost.
import assert from "node:assert/strict";
import { Transaction } from "@solana/web3.js";
import { fx, host, land, reset, rpc, sign, signer, startSession } from "./support/sessionFundFixture.js";

reset();
rpc.sendTransaction = (w) => ({ send: async () => land(Buffer.from(w, "base64")) });
const wallet = signer(async ({ transaction }) => [{ signedTransaction: sign(Transaction.from(transaction)) }]);
const base = host({ wallet }) as unknown as { plan: (rec: unknown) => Promise<{ steps: { kind: string; costLamports: bigint }[]; totalLamports: bigint }>; create: (...a: unknown[]) => Promise<unknown> };
const plan = async (rec: unknown) => {
  const p = await base.plan(rec), steps = [p.steps[0]!, { kind: "child-price", costLamports: 10_000n }, { kind: "child-price", costLamports: 2_000_000n }, ...p.steps.slice(1)];
  return { ...p, steps, totalLamports: steps.reduce((s, x) => s + x.costLamports, 0n) };
};
const bounds: string[] = [];
const create = async (rec: { address: string }, planned: () => Promise<{ steps: { kind: string }[] }>, signStep: (s: unknown) => Promise<Uint8Array>, ...rest: unknown[]) => {
  const { compileMimirBetaTransactionV1 } = await import("../src/beta/transactionV1.js"), p = await planned();
  await base.create(rec, async () => ({ ...p, steps: p.steps.slice(0, 1) }), signStep, ...rest);
  for (const index of [1, 2]) {
    const debit = index === 1 ? 5_000 : 1_900_000;
    const t = await compileMimirBetaTransactionV1({ feePayer: rec.address as never, recentBlockhash: "B", lastValidBlockHeight: fx.height + 150n,
      instructions: [{ programAddress: "Fake111111111111111111111111111111111111111" as never, accounts: [{ address: rec.address as never, isSigner: true, isWritable: true }], data: new TextEncoder().encode(JSON.stringify({ debit })) }] });
    await signStep({ kind: "child-price", index, transaction: t, review: { debitLamports: BigInt(debit), networkFeeLamports: 5_000n } });
    bounds.push(`child-price ${index} signed`);
  }
  return base.create(rec, async () => ({ ...p, steps: p.steps.slice(3) }), signStep, ...rest);
};
const r = await startSession(host({ wallet, plan, create }), "feed", { mint: "step-cost" }) as { state: string };
assert.deepEqual(bounds, ["child-price 1 signed", "child-price 2 signed"], "the second child-price is bounded by its own cost + slack");
assert.equal(r.state, "ready");
console.log("sessionFlow-step-cost ok");
