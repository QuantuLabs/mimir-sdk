// Height or balance reads keep failing: the wait stops within its bound, the lock goes, nothing is refunded or deleted, and resume reconciles once reads return.
import assert from "node:assert/strict";
import bs58 from "bs58";
import { Transaction } from "@solana/web3.js";
import { fx, host, land, reset, resumeSession, rpc, sender, sessionOf, sign, startSession, store } from "./support/sessionFundFixture.js";

const BOUND = 40;
const opts = { fundOutageMs: BOUND };
const outage = (mode: "throw" | "hang") => () => ({ send: () => mode === "hang" ? new Promise<never>(() => {}) : Promise.reject(new Error("RPC unavailable")) });

// A top-up after a landed deposit: the wallet's error may follow a send, and height reads fail or never answer.
for (const mode of ["throw", "hang"] as const) {
  reset();
  const height = rpc.getBlockHeight;
  let prompts = 0, session = "", failing = false;
  const wallet = sender(async ({ transaction }) => {
    prompts++; session = sessionOf(transaction);
    if (prompts === 1) { const sig = land(sign(Transaction.from(transaction))); return [{ signature: bs58.decode(sig) }]; }
    fx.height = 2_000n; failing = true;
    rpc.getBlockHeight = outage(mode) as never;
    throw new Error("block height expired");
  });
  const onStep = async (e: { kind: string; state: string }) => { if (e.kind === "fund" && e.state === "finalized") fx.quoteIn = 8_000_000n; };
  const started = Date.now();
  const e = await startSession(host({ wallet, onStep, ...opts }), "feed", { mint: `outage-${mode}` }).catch((x) => x);
  const took = Date.now() - started;
  assert.ok(failing, "the top-up reached the outage");
  assert.equal(prompts, 2, mode);
  assert.equal(e.code, "PENDING", `${mode}: ${e.message}`);
  assert.equal(e.session, session, "the error names the session");
  assert.ok(took < BOUND * 10, `${mode}: released within the bound (${took} ms)`);
  const rec = (await store.get(session))!, balance = fx.chain.get(session)!.lamports;
  assert.ok(rec && !rec.done && rec.key && rec.fund.deadlineHeight, "record, key and funding marker kept");
  assert.ok(balance > 0n, "nothing refunded");

  // Every read down: the lock is free and resume keeps everything.
  const fence = rpc.getLatestBlockhash;
  rpc.getLatestBlockhash = outage("throw") as never;
  const during = await resumeSession(host(opts), session);
  assert.equal(during.action, "unknown", "the lock is released, resume runs and keeps");
  assert.equal(fx.chain.get(session)!.lamports, balance);
  assert.ok(await store.get(session));

  // Reads back: the top-up may still land, so the deposit stays.
  rpc.getLatestBlockhash = fence; rpc.getBlockHeight = height;
  const after = await resumeSession(host(opts), session);
  assert.equal(after.action, "cleanup", after.error?.message);
  assert.equal(fx.chain.has(session), false, "past the deadline the available deposit is swept");
  assert.ok((await store.get(session))?.key);
}

// The first deposit, balance reads failing: pending, then resume finishes a transfer that landed meanwhile.
{
  reset();
  const balance = rpc.getMultipleAccounts;
  let wire: Uint8Array | undefined, session = "", prompts = 0;
  rpc.getMultipleAccounts = (keys, cfg) => cfg?.commitment === "finalized" && wire ? outage("throw")() as never : balance(keys, cfg);
  const wallet = sender(async ({ transaction }) => { prompts++; session = sessionOf(transaction); wire = sign(Transaction.from(transaction)); return [{ signature: new Uint8Array(Transaction.from(wire).signature!) }]; });
  const e = await startSession(host({ wallet, ...opts }), "feed", { mint: "outage-first" }).catch((x) => x);
  assert.equal(e.code, "PENDING", e.message);
  assert.equal(prompts, 1);
  rpc.getMultipleAccounts = balance;
  const waiting = await resumeSession(host(opts), session);
  assert.equal(waiting.action, "wait", "an empty session inside its deadline stays");
  land(wire!);
  const done = await resumeSession(host(opts), session);
  assert.equal(done.finished, true, `${done.action} ${done.error?.message}`);
}
console.log("sessionFlow-r5c-height-outage ok");
