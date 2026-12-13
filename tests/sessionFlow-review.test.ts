// Review-driven sessionFlow regressions: OBSERVED-only unpriced feed, terminal refund shapes, history binding, and round-2 edge cases.
import assert from "node:assert/strict";
import bs58 from "bs58";
import { PROOF_FLAG_OBSERVED } from "../src/v1/layout/classic.js";
import {
  apply, ata, COLA, compileMimirBetaTransactionV1, FAKE, FEED, feedOf, host, idOf, isolate, logged, OWNER, reset, resetDials,
  resumeSession, resumeSessions, rpc, s, sessionOf, startSession, store, SYSTEM, WSOL,
} from "./support/sessionFlowHarness.js";

let failed = 0;
const check = async (name: string, fn: () => Promise<void>) => {
  try { await fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}: ${(e as Error).message}`); }
  await resetDials();
};

await check("OBSERVED-only own feed gets its first price before transfer", async () => {
  await isolate(); reset(); s.unpricedProofFlags = PROOF_FLAG_OBSERVED; s.abortAt = "create+price:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S5 = await sessionOf(), rec5 = (await store.get(S5))!;
  const t = await compileMimirBetaTransactionV1({ feePayer: S5 as never, recentBlockhash: "B", lastValidBlockHeight: 0n,
    instructions: [{ programAddress: FAKE as never, accounts: [{ address: S5 as never, isSigner: true, isWritable: true }, { address: (await ata(S5, WSOL)) as never, isSigner: false, isWritable: true }, { address: (await ata(S5, COLA)) as never, isSigner: false, isWritable: true }], data: new TextEncoder().encode(JSON.stringify({ debit: 14_000_000, burn: 1_000_000, feed: "unpriced" })) }] });
  s.chain = apply(s.chain, idOf(t.serializedTransaction));
  delete rec5.feed; await store.put(rec5); s.existing = [{ feed: FEED, creator: S5 }];
  const r5 = await resumeSessions(host());
  assert.equal(r5.find((x) => x.address === S5)?.action, "price");
  assert.deepEqual(s.landed, ["buy-cola", "first-price", "transfer", "return"], "first price, then transfer, then clean-up");
  assert.equal(feedOf(s.chain.get(FEED)!.data).priced, true);
});

await check("review B04: return-only duplicate cleanup must expose a terminal refund shape", async () => {
  await isolate(); reset(); s.dropKind = { kind: "return", mode: "expire" }; s.evil = "create";
  await startSession(host(), "feed", { mint: "G6-review" }).catch((x) => x);
  s.evil = undefined; s.dropKind = undefined;
  const old = await sessionOf();
  s.dropKind = { kind: "create+price", mode: "nonfinal" };
  await startSession(host(), "feed", { mint: "G6-review" }).catch((x) => x);
  s.dropKind = undefined; s.height += 400n;
  const result = await resumeSession(host(), old);
  assert.equal(result.action, "cleanup"); assert.equal(result.finished, false); assert.equal(s.chain.has(old), false);
  assert.equal((await store.get(old))?.done, true);
  console.log("review shape", JSON.stringify(result, (_k, v) => typeof v === "bigint" ? String(v) : v));
  assert.ok(result.error?.code === "SESSION_REFUNDED" || result.history?.action === "refund", "actual terminal return lacks every refund discriminator accepted by app");
});

await check("review Low: stored history feed/owner substitution must not authenticate under another record", async () => {
  await isolate(); reset(); await startSession(host(), "feed", { mint: "M" });
  const S = await sessionOf(), r = (await store.get(S))!;
  const forged = bs58.encode(new Uint8Array(32).fill(71));
  r.outcome = { ...r.outcome!, owner: "wrong", feed: forged }; await store.put(r);
  const out = await resumeSession(host(), S);
  assert.notEqual(out.history?.feed, forged, "history is not bound to record owner/feed or current proof");
});

await check("round2 E01: a held identity lock returns unnamed PENDING before funding", async () => {
  await isolate(); reset(); const before = s.fundCalls;
  const h = host({ store: { ...logged, lock: async () => undefined } } as never);
  const e = await startSession(h, "feed", { mint: "M" }).catch((e) => e);
  assert.equal(e.code, "PENDING"); assert.equal(e.session, undefined); assert.equal(s.fundCalls, before);
  console.log("round2 unnamed PENDING", e.code, "no session field; no funding");
});

await check("round2 B11: rejected unfunded session is empty after its bound, its key kept", async () => {
  await isolate(); reset(); s.rejectFund = true;
  try { await assert.rejects(startSession(host(), "feed", { mint: "M" }), (e: any) => e.code === "WALLET_REJECTED"); }
  finally { s.rejectFund = false; }
  const S = await sessionOf(); assert.equal(s.chain.has(S), false);
  s.height += 400n;
  assert.equal((await resumeSession(host(), S)).action, "empty");
  assert.ok((await store.get(S))?.key);
});

await check("round2 B01/R: a done refund with late funds is swept, without another owner prompt", async () => {
  await isolate(); reset(); s.evil = "create";
  await startSession(host(), "feed", { mint: "M" }).catch((e) => e); s.evil = undefined;
  const S = await sessionOf(); assert.equal((await store.get(S))?.outcome?.action, "refund");
  const before = s.fundCalls;
  s.chain.get(OWNER)!.lamports -= 80_000_000n;
  s.chain.set(S, { lamports: 80_000_000n, owner: SYSTEM, data: new Uint8Array() });
  const r = await resumeSession(host(), S);
  console.log("round2 late-refund result", r.action, r.finished, r.feed === FEED, "extra prompts", s.fundCalls - before);
  assert.equal(r.error?.code, "SESSION_REFUNDED"); assert.equal(s.chain.has(S), false); assert.equal(s.fundCalls, before);
});

await check("round2 B14/D: failed late return yields current wait with the old delivered history", async () => {
  await isolate(); reset(); await startSession(host(), "feed", { mint: "M" });
  const S = await sessionOf(); s.chain.get(OWNER)!.lamports -= 1_000_000n;
  s.chain.set(S, { lamports: 1_000_000n, owner: SYSTEM, data: new Uint8Array() });
  s.dropKind = { kind: "return", mode: "nonfinal" };
  const first = await resumeSession(host(), S); s.dropKind = undefined;
  const next = await resumeSession(host(), S);
  console.log("round2 late-return result", first.action, first.error?.code, next.action, next.history?.finished, "still holds", s.chain.get(S)?.lamports?.toString());
  assert.ok(first.error); assert.equal(next.action, "wait"); assert.equal(next.history?.finished, true); assert.ok(s.chain.has(S));
});

await check("round2 Low: history must not authenticate a different stored creation identity", async () => {
  await isolate(); reset(); await startSession(host(), "feed", { mint: "original" });
  const S = await sessionOf(), rec = (await store.get(S))!;
  rec.args = { mint: "different" }; await store.put(rec);
  const r = await resumeSession(host(), S);
  console.log("round2 identity substitution", r.action, r.history?.finished, r.history?.feed === FEED);
  assert.notEqual(r.history?.finished, true, "unbound outcome still claims a different mint was created");
});

await check("round2 B16: failed completion reads must not reappear as proven-false history", async () => {
  await isolate(); reset(); s.dropKind = { kind: "return", mode: "expire" }; s.evil = "create";
  await startSession(host(), "feed", { mint: "G6-round2" }).catch((e) => e); s.evil = undefined; s.dropKind = undefined;
  const old = await sessionOf();
  s.dropKind = { kind: "create+price", mode: "nonfinal" };
  await startSession(host(), "feed", { mint: "G6-round2" }).catch((e) => e); s.dropKind = undefined; s.height += 400n;
  let down = false; const original = rpc.getLatestBlockhash;
  rpc.getLatestBlockhash = (() => down ? { send: async () => { throw new Error("completion offline"); } } : original()) as typeof original;
  const h = host();
  // Start the failure only after cleanup's finalized zero-inventory fence, before its completion read.
  const origMultiple = rpc.getMultipleAccounts;
  rpc.getMultipleAccounts = ((keys: any, cfg: any) => { const call = origMultiple(keys, cfg); return { send: async () => { const out = await call.send(); if (keys[0] === old && keys.length === 3 && !s.chain.has(old)) down = true; return out; } }; }) as typeof origMultiple;
  let first; try { first = await resumeSession(h, old); } finally { rpc.getLatestBlockhash = original; rpc.getMultipleAccounts = origMultiple; }
  console.log("round2 unknown-completion shape", first.action, first.finished, first.error?.code, (await store.get(old))?.outcome);
  assert.equal(first.action, "cleanup", "precondition: real cleanup completed"); assert.equal((await store.get(old))?.done, true, "precondition: outcome persisted"); assert.equal(first.finished, undefined, "test precondition: completion remained unproven");
  const again = await resumeSession(host(), old);
  console.log("round2 unknown-completion replay", again.action, again.history);
  assert.notEqual(again.history?.finished, false, "failed read must not be persisted as a false verdict");
});

assert.equal(failed, 0, `${failed} checks failed`);
console.log("sessionFlow-review ok");
