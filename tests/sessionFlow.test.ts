// Session executor on a small fake chain: write-before-act, the run, the guard, resume (§5) after an abort at each step, and the clean-up (§3.1).
import assert from "node:assert/strict";
import bs58 from "bs58";
import { MimirError } from "../src/easy/error.js";
import type { Mimir, SessionCause, SessionError } from "../src/root.js";
import {
  accountJson, amountOf, apply, assetData, assertDestinations, ata, ATA_P, chainFacts, COLA, compileMimirBetaTransactionV1,
  CREATE_DEBIT, drain, FAKE, FEED, feedData, feedOf, host, idOf, isolate, logged, MIMIR, OWNER, patchSend, previewSession,
  rent, reset, resetDials, resumeSession, resumeSessions, rpc, s, sessionOf, startSession, store, SYSTEM, TARIFF, TOKEN,
  tokenData, tokensOf, wallet, wrap, WSOL, type Acc, type Ev,
} from "./support/sessionFlowHarness.js";

// The planner always plans a full purchase first (fullCollateralPurchase); the run skips it when `after` holds a landed buy (F10: decided from the COLA balance).
// 1. The whole run: one prompt, creator = session, Core owner = the owner, session at exactly 0, nothing left, conservation to the lamport.
reset();
const ownerBefore = s.chain.get(OWNER)!.lamports;
const done = await startSession(host({}, { cap: 7n, step: 7n, warnings: [] }), "feed", { mint: "M" });
const S1 = await sessionOf();
assert.deepEqual(s.landed, ["buy-cola", "create+price", "transfer", "return"]);
assert.equal(s.fundCalls, 1, "one prompt");
assert.equal(s.chain.has(S1), false, "the session ends at exactly 0 lamports");
assert.equal(tokensOf(S1), 0, "no session token account left");
const f1 = feedOf(s.chain.get(FEED)!.data), asset = s.chain.get(f1.identityAsset)!;
assert.equal(f1.creator, S1, "creator = session");
assert.equal(bs58.encode(asset.data.subarray(1, 33)), OWNER, "Core owner = the user's wallet");
const used = 5_000n + 6_000_000n /* buy */ + 5_000n + CREATE_DEBIT - 10_000n /* create */ + 10_000n + 7_000_000n /* transfer */ + 5_000n /* return */;
assert.equal(ownerBefore - s.chain.get(OWNER)!.lamports, 5_000n + used, "conservation to the lamport: deposit − returned = fees + rent + COLA + NFT");
assert.equal((done.returned as { burnedColaRaw: bigint }).burnedColaRaw, 50_000n, "the 50,000 raw crumb (worth < an account) is burned");
assert.ok(s.events.includes("fund:prepared") && s.events.includes("transfer:finalized") && s.events.includes("return:finalized"));

// 2. F3: a rejected fund keeps the key; deletion only from chain state once every stored height is past.
reset(); s.rejectFund = true;
await assert.rejects(startSession(host(), "feed", { mint: "M" }), (e: MimirError) => e.code === "WALLET_REJECTED");
s.rejectFund = false;
const S2 = await sessionOf(), r2 = await store.get(S2);
assert.ok(r2 && BigInt(r2.fund.deadlineHeight!) >= s.height + 300n, "deadline = max(lvbh, height + 300), written after the prompt");
assert.deepEqual((await resumeSessions(host())).filter((x) => x.address === S2).map((x) => x.action), ["empty"], "a settled rejected attempt holds nothing: no wait, no deletion");
s.height += 400n;
assert.deepEqual((await resumeSessions(host())).filter((x) => x.address === S2).map((x) => x.action), ["empty"]);
assert.ok((await store.get(S2))?.key, "the key is never deleted");
for (const r of await store.list()) await store.delete(r.address);

// 3. The guard: an injected delegate on the session COLA account is refused before signing; nothing was created, so everything is refunded.
reset(); s.evil = "create";
await assert.rejects(startSession(host(), "feed", { mint: "M" }), (e: MimirError & { returnedLamports?: bigint }) => e.code === "SESSION_REFUNDED" && (e.returnedLamports ?? 0n) > 0n && Array.isArray((e as any).left) && typeof (e as any).burnedColaRaw === "bigint");
s.evil = undefined;
const S3 = await sessionOf();
assert.deepEqual(s.landed, ["buy-cola", "return"], "the create was never signed");
assert.equal(s.chain.has(S3), false); assert.equal(tokensOf(S3), 0);
const ownerCola = s.chain.get(await ata(OWNER, COLA));
assert.equal(ownerCola && amountOf(ownerCola), 1_050_000n, "a full refund without an owner ATA opens it and sends the COLA");
s.height += 400n; await resumeSessions(host()); for (const r of await store.list()) await store.delete(r.address);

// 4. One abort after each step, then resumeSessions: exactly one buy, one CREATE, one transfer, one clean-up.
for (const at of ["buy-cola:signed", "buy-cola:finalized", "create+price:signed", "create+price:finalized", "transfer:signed", "transfer:finalized", "return:prepared"]) {
  reset(); s.abortAt = at;
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/, at);
  const S = await sessionOf();
  for (let i = 0; i < 4 && (s.chain.has(S) || tokensOf(S)); i++) { await resumeSessions(host()); s.height += 200n; }
  assert.deepEqual(s.landed, ["buy-cola", "create+price", "transfer", "return"], at);
  assert.equal(s.chain.has(S), false, at); assert.equal(tokensOf(S), 0, at);
  s.height += 400n; await resumeSessions(host());
  assert.ok((await store.get(S))?.key, `${at}: the key is never deleted`);
}

// 5. F2: an unpriced own feed gets its first price before the transfer. F1: a FEED_EXISTS naming the session's own feed is never a refund.
reset(); s.abortAt = "create+price:prepared";
await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
const S5 = await sessionOf(), rec5 = (await store.get(S5))!;
s.chain = apply(s.chain, (await (async () => { const { compileMimirBetaTransactionV1 } = await import("../src/beta/transactionV1.js"); const t = await compileMimirBetaTransactionV1({ feePayer: S5 as never, recentBlockhash: "B", lastValidBlockHeight: 0n,
  instructions: [{ programAddress: FAKE as never, accounts: [{ address: S5 as never, isSigner: true, isWritable: true }, { address: (await ata(S5, WSOL)) as never, isSigner: false, isWritable: true }, { address: (await ata(S5, COLA)) as never, isSigner: false, isWritable: true }], data: new TextEncoder().encode(JSON.stringify({ debit: 14_000_000, burn: 1_000_000, feed: "unpriced" })) }] }); return idOf(t.serializedTransaction); })()));
delete rec5.sessionApproval; // a legacy record, with a landed CREATE
s.existing = [{ feed: FEED, creator: S5 }];
for (const cap of [7n, 0n]) {
  const retry = await resumeSession(host({}, { cap, step: 7n, warnings: [] }), S5);
  assert.equal(retry.error?.code, "REVIEW_CHANGED", "neither the replan nor the separate first price can raise the legacy cap");
  assert.deepEqual(s.landed, ["buy-cola"]);
}
delete rec5.feed; await store.put(rec5);
const r5 = await resumeSessions(host());
assert.equal(r5.find((x) => x.address === S5)?.action, "price");
assert.deepEqual(s.landed, ["buy-cola", "first-price", "transfer", "return"], "first price, then transfer, then clean-up");
assert.equal(feedOf(s.chain.get(FEED)!.data).priced, true);
s.height += 400n; await resumeSessions(host());

// 6. Clean-up matrix through the executor: a frozen owner account (SOL still returned), a foreign mint (left), exact fee → 0.
reset(); s.abortAt = "return:prepared";
await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
const S6 = await sessionOf(), XM = bs58.encode(new Uint8Array(32).fill(77)), foreign = bs58.encode(new Uint8Array(32).fill(78));
s.chain.set(foreign, { lamports: rent(165), owner: TOKEN, data: tokenData(XM, S6, 5n) });
s.chain.set(await ata(OWNER, COLA), { lamports: rent(165), owner: TOKEN, data: tokenData(COLA, OWNER, 0n, true) });
const rec6 = (await store.get(S6))!; rec6.after.push({ kind: "spam", signature: "x", lastValidBlockHeight: "0" }); await store.put(rec6);
const { getSignaturesForAddress } = rpc;
rpc.getSignaturesForAddress = () => ({ send: async () => [{ signature: "credit" }] }) as never;
rpc.getTransaction = (() => ({ send: async () => ({ transaction: { message: { accountKeys: [foreign] } }, meta: { postTokenBalances: [{ accountIndex: 0, owner: S6 }] } }) })) as never;
const r6 = await resumeSessions(host());
rpc.getSignaturesForAddress = getSignaturesForAddress; rpc.getTransaction = () => ({ send: async () => null }) as never;
assert.equal(r6.find((x) => x.address === S6)?.action, "cleanup");
assert.equal(s.chain.has(S6), false, "SOL is never held back by a token: the session ends at exactly 0");
assert.ok(s.chain.has(foreign), "a foreign mint without an owner ATA is left");
assert.equal(amountOf(s.chain.get(await ata(S6, COLA))!), 50_000n, "the COLA crumb stays while the owner account is frozen");

// 7. D4: a foreign token left at the clean-up does not pin the record; it is deleted once every height is past.
reset(); s.abortAt = "return:prepared";
await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
const S7 = await sessionOf(), foreign7 = bs58.encode(new Uint8Array(32).fill(79));
s.chain.set(foreign7, { lamports: rent(165), owner: TOKEN, data: tokenData(XM, S7, 5n) });
rpc.getSignaturesForAddress = () => ({ send: async () => [{ signature: "credit" }] }) as never;
rpc.getTransaction = (() => ({ send: async () => ({ transaction: { message: { accountKeys: [foreign7] } }, meta: { postTokenBalances: [{ accountIndex: 0, owner: S7 }] } }) })) as never;
await resumeSessions(host());
rpc.getSignaturesForAddress = getSignaturesForAddress; rpc.getTransaction = () => ({ send: async () => null }) as never;
assert.ok(s.chain.has(foreign7) && !s.chain.has(S7));
s.height += 400n;
assert.equal((await resumeSessions(host())).find((x) => x.address === S7)?.action, "empty", "D4: a foreign token left never pins the record");
for (const r of await store.list()) await store.delete(r.address);

// 8. D1: a COLA rate move beyond the 5% buffer raises the cap (written before the prompt) and asks one top-up.
reset(); s.quoteIn = 6_000_000n; s.rateMove = true; let calls = s.fundBase = s.fundCalls;
const d8 = await startSession(host(), "feed", { mint: "M" });
assert.equal(s.fundCalls - calls, 2, "one top-up prompt"); assert.equal(d8.state, "ready");
assert.deepEqual(s.landed, ["buy-cola", "create+price", "transfer", "return"]);
assert.equal(s.chain.has(await sessionOf()), false);
// the top-up rejected: full refund.
reset(); s.quoteIn = 6_000_000n; s.rejectSecond = true; calls = s.fundBase = s.fundCalls;
await assert.rejects(startSession(host(), "feed", { mint: "M" }), (e: MimirError) => e.code === "SESSION_REFUNDED");
assert.equal(s.fundCalls - calls, 2); assert.equal(s.chain.has(await sessionOf()), false); assert.deepEqual(s.landed, ["return"]);
s.rejectSecond = false; s.rateMove = false;
// on a resume without the user: a clear refund, no prompt.
reset(); s.quoteIn = 6_000_000n; s.abortAt = "fund:finalized"; calls = s.fundCalls;
await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
const S8 = await sessionOf(); s.quoteIn = 8_000_000n;
const r8 = (await resumeSessions(host())).find((x) => x.address === S8)!;
assert.equal(s.fundCalls - calls, 1, "no prompt on resume");
assert.ok(Array.isArray(r8.left) && typeof r8.burnedColaRaw === "bigint", "refund left reported"); assert.ok(r8.error?.code === "SESSION_REFUNDED" && /cannot ask the wallet/.test(r8.error.message), r8.error?.message);
assert.equal(s.chain.has(S8), false); s.quoteIn = 6_000_000n;
s.height += 400n; await resumeSessions(host());

// 9. H3: a wallet's fee-only rewrite (ComputeBudget, new blockhash) is accepted; any other change is refused.
reset(); s.signedMode = "fee";
assert.equal((await startSession(host(), "feed", { mint: "M" })).state, "ready", "a fee-only rewrite is accepted");
assert.ok((await store.get(await sessionOf()))?.fund.signature, "the returned signature is stored");
reset(); s.signedMode = "guard";
assert.equal((await startSession(host(), "feed", { mint: "M" })).state, "ready", "Solflare's ComputeBudget x2 and payer assertion are not moves");
reset(); s.signedMode = "evil";
await assert.rejects(startSession(host(), "feed", { mint: "M" }), (e: MimirError) => e.code === "REVIEW_CHANGED");
s.signedMode = "";
s.height += 400n; await resumeSessions(host());

// 10. H2: an Associated Token instruction is only the owner's canonical CreateIdempotent, paid by the session.
const R = { address: bs58.encode(new Uint8Array(32).fill(5)), owner: OWNER }, canon = await ata(OWNER, COLA), stranger = bs58.encode(new Uint8Array(32).fill(6));
const ataIx = (accs: string[], tag = 1) => ({ programAddress: ATA_P, accounts: accs.map((address) => ({ address, isSigner: false, isWritable: true })), data: Uint8Array.of(tag) });
const chk = (i: unknown) => () => assertDestinations({ instructions: [i] } as never, R, { [COLA]: { address: canon } });
chk(ataIx([R.address, canon, OWNER, COLA, SYSTEM, TOKEN]))();
for (const [bad, why] of [[ataIx([R.address, canon, OWNER, COLA, SYSTEM, TOKEN], 0), "Create"], [ataIx([R.address, canon, OWNER, COLA, SYSTEM, TOKEN], 2), "RecoverNested"],
  [ataIx([stranger, canon, OWNER, COLA, SYSTEM, TOKEN]), "payer"], [ataIx([R.address, canon, stranger, COLA, SYSTEM, TOKEN]), "wallet"], [ataIx([R.address, stranger, OWNER, COLA, SYSTEM, TOKEN]), "ata"]] as const)
  assert.throws(chk(bad), (e: MimirError) => e.code === "REVIEW_CHANGED", why);
const i8 = (a: string) => bs58.decode(a)[0]! ^ 1;
// R2 batch: each check reports on its own so a before-fix run shows every failure.
let failed = 0;
const check = async (name: string, fn: () => Promise<void>) => {
  try { await fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}: ${(e as Error).message}`); }
  await resetDials();
};

await check("R2-F1 page dies during the fund prompt, the wallet broadcasts later", async () => {
  reset(); s.dieFund = true;
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /page died/);
  s.dieFund = false;
  await store.put(s.died!);
  const S = s.died!.address;
  s.height += 400n;
  const r = (await resumeSessions(host())).find((x) => x.address === S);
  assert.equal(r?.action, "empty", "an old open prompt past its deadline holds nothing: kept");
  assert.ok(await store.get(S), "the record is kept");
  s.chain.get(OWNER)!.lamports -= 40_000_000n; s.chain.set(S, { lamports: 40_000_000n, owner: SYSTEM, data: new Uint8Array() });
  await drain(S);
  assert.deepEqual(s.landed, ["buy-cola", "create+price", "transfer", "return"]);
  assert.equal(s.chain.has(S), false, "the late fund is handled like any funded session");
});

await check("R2-F2 CREATE failed, ticker taken by a rival: refund", async () => {
  for (const mode of ["fail", "expire"] as const) {
    reset(); s.dropKind = { kind: "create+price", mode };
    let taken = false;
    const h = host({ plan: async (rec: never) => { if (taken) throw new MimirError("TICKER_TAKEN", "WIF is taken", "never"); return (host() as unknown as { plan: (r: never) => Promise<unknown> }).plan(rec); } } as never);
    const e = await startSession(h, "feed", { mint: "M" }).catch((x) => x);
    const S = await sessionOf(); taken = true; s.dropKind = undefined;
    if (e.code !== "SESSION_REFUNDED") { s.height += 400n; for (let i = 0; i < 3 && s.chain.has(S); i++) { await resumeSessions(h); s.height += 200n; } }
    assert.equal(s.chain.has(S), false, `${mode}: the session is at 0`);
    assert.equal(tokensOf(S), 0, mode);
    assert.ok(!s.landed.includes("create+price"), mode);
  }
});

await check("R2-F3 index ticker claimed by a rival: refund, not a loop", async () => {
  reset();
  const { findMimirV1TickerClaimPda } = await import("../src/v1/build.js");
  const [claim] = await findMimirV1TickerClaimPda(MIMIR as never, "CHIPS"), RIVAL = bs58.encode(new Uint8Array(32).fill(91)), RF = bs58.encode(new Uint8Array(32).fill(92));
  let calls = 0;
  const h = host({ plan: async (rec: never) => { if (calls++ > 0) throw new MimirError("TICKER_TAKEN", "CHIPS is taken", "never"); return (host() as unknown as { plan: (r: never) => Promise<unknown> }).plan(rec); } } as never);
  const orig = wallet.legacy;
  wallet.legacy = async (w: Uint8Array) => { const out = await orig(w);
    s.chain.set(claim, { lamports: 1n, owner: MIMIR, data: Uint8Array.of(...new TextEncoder().encode("MIMIRTIK"), 1, 2, 255, ...bs58.decode(RF)) });
    s.chain.set(RF, { lamports: 1n, owner: MIMIR, data: feedData({ creator: RIVAL, identityAsset: null, priced: false }) }); return out; };
  const e = await startSession(h, "index", { ticker: "CHIPS", components: [] }).catch((x) => x);
  wallet.legacy = orig;
  const S = await sessionOf();
  assert.equal(e.code, "SESSION_REFUNDED", e.message);
  assert.equal(s.chain.has(S), false);
});

await check("R2-F4 70 stranger token accounts never block the exit", async () => {
  reset(); s.abortAt = "return:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(), spam = Array.from({ length: 70 }, (_, i) => bs58.encode(new Uint8Array(32).fill(i + 100)));
  for (const a of spam) s.chain.set(a, { lamports: rent(165), owner: TOKEN, data: tokenData(bs58.encode(new Uint8Array(32).fill(i8(a))), S, 0n) });
  rpc.getSignaturesForAddress = () => ({ send: async () => [{ signature: "spam" }] }) as never;
  rpc.getTransaction = (() => ({ send: async () => ({ transaction: { message: { accountKeys: spam } }, meta: { postTokenBalances: spam.map((_, i) => ({ accountIndex: i, owner: S })) } }) })) as never;
  try { await drain(S, 2); } finally { rpc.getSignaturesForAddress = () => ({ send: async () => [] }) as never; rpc.getTransaction = () => ({ send: async () => null }) as never; }
  assert.equal(s.chain.has(S), false, "session at 0");
  assert.equal(tokensOf(S), 70, "only the 70 foreign accounts remain, untouched; the derived ATAs are closed");
});

await check("R2-F4 a combined-return compile error keeps the session; it never falls back to SOL only", async () => {
  reset(); s.abortAt = "return:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(), colaAta = await ata(S, COLA); s.compileFail = true;
  await resumeSessions(host());
  assert.ok(!s.landed.includes("return"), "no SOL-only return"); assert.ok(s.chain.has(S) && s.chain.has(colaAta), "kept");
  s.compileFail = false; await drain(S); assert.equal(s.chain.has(S), false); assert.equal(s.chain.has(colaAta), false);
});

await check("R2-F5 a truncated simulation is an RPC error, never zero", async () => {
  reset(); s.abortAt = "return:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(); s.truncateSim = true;
  const r = (await resumeSessions(host())).find((x) => x.address === S);
  assert.equal(r?.error?.code, "RPC", r?.error?.message);
  assert.ok(!s.landed.includes("return"), "nothing signed");
  s.truncateSim = false; await drain(S); assert.equal(s.chain.has(S), false);
});

await check("R2-F7 session errors name the session and point to resumeSessions()", async () => {
  reset(); s.rejectFund = true;
  const e = await startSession(host(), "feed", { mint: "M" }).catch((x) => x) as MimirError & { session?: string };
  s.rejectFund = false;
  const S = await sessionOf();
  assert.equal(e.session, S); assert.match(e.hint, /resumeSessions\(\)/); assert.doesNotMatch(e.hint, /after: error\.signatures/);
  assert.doesNotMatch(e.message + e.hint, /nothing was sent/i);
  await store.delete(S);
  reset(); s.abortAt = "return:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S2 = await sessionOf(); s.truncateSim = true;
  const r = (await resumeSessions(host())).find((x) => x.address === S2)!;
  assert.equal((r.error as MimirError & { session?: string })?.session, S2); assert.match(r.error!.hint, /resumeSessions\(\)/);
  s.truncateSim = false; await drain(S2);
});

await check("cumulative cap: a top-up above 1 SOL in total is refused and refunded", async () => {
  reset(); const before = s.fundCalls;
  const orig = (host() as unknown as { onStep: (e: Ev) => Promise<void> }).onStep;
  const e = await startSession(host({ onStep: async (x: Ev) => { await orig(x); if (x.kind === "fund" && x.state === "finalized") s.quoteIn = 960_000_000n; } } as never), "feed", { mint: "M" }).catch((x) => x);
  assert.equal(s.fundCalls - before, 1, "no second prompt");
  assert.equal(e.code, "SESSION_REFUNDED", e.message);
  assert.equal(s.chain.has(await sessionOf()), false);
});

await check("fix3-1 slow approval: a sign-only expiry answer, our signed tx lost → exactly one more prompt, then success", async () => {
  for (const first of ["throw", "signed-lost"] as const) {
    reset(); s.heightTick = 5n; s.fundScript = [first, "ok"]; const before = s.fundCalls, ownerBefore = s.chain.get(OWNER)!.lamports; s.events.length = 0;
    const out = await startSession(host(), "feed", { mint: "M" });
    s.heightTick = 0n;
    assert.equal(s.fundCalls - before, 2, `${first}: exactly 2 prompts`);
    assert.equal(out.state, "ready", first);
    const S = await sessionOf(), rec = (await store.get(S))!;
    assert.equal(s.chain.has(S), false, `${first}: session 0`);
    assert.ok(s.events.filter((e) => e === "fund:prepared").length === 2, first);
    assert.equal(ownerBefore - s.chain.get(OWNER)!.lamports, 5_000n + used, `${first}: conservation exact`);
  }
});

await check("fix3-1 never more than 2 prompts; the retry carries retry: true", async () => {
  reset(); s.heightTick = 5n; s.fundScript = ["signed-lost", "signed-lost"]; const before = s.fundCalls; const seen: unknown[] = [];
  const e = await startSession(host({ onStep: async (x: Ev) => { seen.push(x); } } as never), "feed", { mint: "M" }).catch((x) => x);
  s.heightTick = 0n;
  assert.equal(s.fundCalls - before, 2, "2 prompts max");
  assert.equal(e.code, "EXPIRED", e.message);
  assert.deepEqual(seen.filter((x) => (x as Ev).kind === "fund" && (x as Ev).state === "prepared").map((x) => (x as { retry?: boolean }).retry), [undefined, true]);
  const rec = (await store.get(await sessionOf()))!;
  assert.equal(BigInt(rec.funded!), (seen.find((x) => (x as Ev).state === "prepared") as { lamports: bigint }).lamports, "the cap counts only the wire not proven excluded");
});

await check("fix3-1 a lost signature: one prompt, EXPIRED, the late landing finishes on resume", async () => {
  reset(); s.heightTick = 5n; s.fundScript = ["lost"]; const before = s.fundCalls, ownerBefore = s.chain.get(OWNER)!.lamports;
  const e = await startSession(host(), "feed", { mint: "M" }).catch((x) => x);
  s.heightTick = 0n;
  assert.equal(s.fundCalls - before, 1); assert.equal(e.code, "EXPIRED", e.message);
  const S = await sessionOf(), rec = (await store.get(S))!;
  assert.equal(BigInt(rec.funded!), s.lostFund, "the reservation stays");
  s.chain.get(OWNER)!.lamports -= s.lostFund! + 5_000n; s.chain.set(S, { lamports: s.lostFund!, owner: SYSTEM, data: new Uint8Array() });
  const r = (await resumeSessions(host())).find((x) => x.address === S);
  assert.equal(r?.finished, true);
  assert.equal(s.chain.has(S), false, "session 0");
  assert.equal(ownerBefore - s.chain.get(OWNER)!.lamports, 5_000n + used, "one payment");
});

await check("fix3-3 the dry run's deposit equals the run's first fund at the same state", async () => {
  const { previewSession } = await import("../src/session/run.js");
  for (const q of [6_000_000n, 9_000_000n]) {
    reset(); s.quoteIn = q; const n = (await store.list()).length, before = s.fundCalls;
    const p = await previewSession(host(), "feed", { mint: "M" });
    assert.equal((await store.list()).length, n, "nothing stored"); assert.equal(s.fundCalls, before, "nothing signed");
    let first: bigint | undefined;
    await startSession(host({ onStep: async (x: Ev & { lamports?: bigint }) => { if (x.kind === "fund" && x.state === "prepared") first ??= x.lamports; } } as never), "feed", { mint: "M" });
    assert.equal(first, p.session.depositLamports, `quote ${q}`);
    assert.equal(p.ticker, "WIF");
  }
});

await check("fix3-4 R2b-N1: a non-final CREATE failure never refunds; the CREATE lands, the transfer happens", async () => {
  reset(); s.dropKind = { kind: "create+price", mode: "nonfinal" };
  const e = await startSession(host(), "feed", { mint: "M" }).catch((x) => x);
  s.dropKind = undefined;
  const S = await sessionOf();
  assert.notEqual(e.code, "SESSION_REFUNDED", e.message);
  assert.ok(s.chain.has(S), "kept");
  s.chain = apply(s.chain, s.heldCreate!.id); s.statuses.set(s.heldCreate!.signature, "ok"); s.landed.push("create+price");
  await drain(S);
  assert.deepEqual(s.landed, ["buy-cola", "create+price", "transfer", "return"]);
  assert.equal(s.chain.has(S), false);
});

await check("fix3-4 R2-F5: only err === null is success; missing or malformed → RPC", async () => {
  for (const [name, patch, code] of [["err 0", (v: object) => ({ ...v, err: 0 }), "RPC"], ["err ''", (v: object) => ({ ...v, err: "" }), "RPC"],
    ["err missing", (v: { err: unknown }) => { const { err: _e, ...rest } = v; return rest; }, "RPC"],
    ["malformed entry", (v: { accounts: unknown[] }) => ({ ...v, accounts: v.accounts.map((a) => a && { ...(a as object), lamports: 1.5 }) }), "RPC"],
    ...([["owner ''", { owner: "" }], ["owner 31 bytes", { owner: bs58.encode(new Uint8Array(31).fill(1)) }], ["lamports -1", { lamports: -1n }], ["lamports > u64", { lamports: 1n << 64n }],
      ["lamports unsafe number", { lamports: 2 ** 53 }], ["data 3 items", { data: ["", "base64", "x"] }], ["data not base64", { data: ["", "base58"] }]] as const).map(([n, p]) =>
      [`fix4 ${n}`, (v: { accounts: unknown[] }) => ({ ...v, accounts: v.accounts.map((a) => a && { ...(a as object), ...p }) }), "RPC"] as const),
    ["fix4 value null", () => null, "RPC"], ["fix4 outer null", "outer", "RPC"]] as const) {
    reset(); s.abortAt = "return:prepared";
    await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
    const S = await sessionOf(); if (patch === "outer") s.simNull = true; else s.simPatch = patch as never;
    const r = (await resumeSessions(host())).find((x) => x.address === S);
    s.simPatch = undefined; s.simNull = false;
    assert.equal(r?.error?.code, code, `${name}: ${r?.error?.message}`);
    assert.ok(!s.landed.includes("return"), `${name}: nothing signed`);
    await drain(S); assert.equal(s.chain.has(S), false);
  }
});

await check("fix3-4 R2-F7: a second createFeed while the first is pending → PENDING, no new key, no prompt", async () => {
  reset(); s.dropKind = { kind: "create+price", mode: "expire" };
  await startSession(host(), "feed", { mint: "M" }).catch((x) => x);
  s.dropKind = undefined;
  const S = await sessionOf(), n = (await store.list()).length, before = s.fundCalls;
  const e = await startSession(host(), "feed", { mint: "M" }).catch((x) => x) as MimirError & { session?: string };
  assert.equal(e.code, "PENDING"); assert.equal(e.session, S); assert.match(e.hint, /resumeSessions\(\)/);
  assert.equal((await store.list()).length, n, "no new key"); assert.equal(s.fundCalls, before, "no prompt");
  s.height += 400n; await drain(S); assert.equal(s.chain.has(S), false);
});

await check("fix4 F2: a stale node answering « absent » below the finalized fence never refunds", async () => {
  for (const known of [true, false]) {
    reset(); s.dropKind = { kind: "create+price", mode: "expire" };
    let taken = false;
    const h = host({ plan: async (rec: never) => { if (taken) throw new MimirError("TICKER_TAKEN", "WIF is taken", "never"); return (host() as unknown as { plan: (r: never) => Promise<unknown> }).plan(rec); } } as never);
    await startSession(h, "feed", { mint: bs58.encode(new Uint8Array(32).fill(7)) }).catch((x) => x);
    const S = await sessionOf(); taken = true; s.dropKind = undefined;
    if (!known) { const r = (await store.get(S))!; delete r.feed; await store.put(r); }
    s.height += 400n; s.fenceSlot = 5n; s.ctxSlot = 1n;
    const r = (await resumeSessions(h)).find((x) => x.address === S);
    assert.notEqual(r?.error?.code, "SESSION_REFUNDED", `known feed ${known}: ${r?.error?.message}`);
    assert.equal(r?.error?.code, "RPC", `known feed ${known}: keep and retry`);
    assert.ok(s.chain.has(S), `known feed ${known}: kept`);
    s.fenceSlot = 1n;
    for (let i = 0; i < 3 && s.chain.has(S); i++) { await resumeSessions(h); s.height += 200n; }
    assert.equal(s.chain.has(S), false, `known feed ${known}: refunded once the reads reach the fence`);
  }
});

await check("R2d F2: a fenced refund read with no value or a malformed account keeps the session", async () => {
  for (const shape of ["missing", "malformed"] as const) for (const known of [true, false]) {
    reset(); s.dropKind = { kind: "create+price", mode: "expire" };
    let taken = false;
    const h = host({ plan: async (rec: never) => { if (taken) throw new MimirError("TICKER_TAKEN", "WIF is taken", "never"); return (host() as unknown as { plan: (r: never) => Promise<unknown> }).plan(rec); } } as never);
    await startSession(h, "feed", { mint: bs58.encode(new Uint8Array(32).fill(7)) }).catch((x) => x);
    const S = await sessionOf(); taken = true; s.dropKind = undefined;
    if (!known) { const r = (await store.get(S))!; delete r.feed; await store.put(r); }
    s.height += 400n; s.fencedShape = shape;
    const r = (await resumeSessions(h)).find((x) => x.address === S);
    assert.notEqual(r?.error?.code, "SESSION_REFUNDED", `${shape}/${known}: ${r?.error?.message}`);
    assert.equal(r?.error?.code, "RPC", `${shape}/${known}: keep and retry`);
    assert.ok(s.chain.has(S), `${shape}/${known}: kept`);
    s.fencedShape = undefined;
    for (let i = 0; i < 3 && s.chain.has(S); i++) { await resumeSessions(h); s.height += 200n; }
    assert.equal(s.chain.has(S), false, `${shape}/${known}: refunded once the evidence is complete`);
  }
});

await check("R2e F2: a malformed signature status is never a finalized failure", async () => {
  for (const shape of [{ err: false, confirmationStatus: "finalized" }, { err: 0, confirmationStatus: "finalized" }, { err: "", confirmationStatus: "finalized" },
    { err: {}, confirmationStatus: "bogus" }, { confirmationStatus: "finalized" }, 7]) {
    reset(); s.dropKind = { kind: "create+price", mode: "expire" };
    let taken = false;
    const h = host({ plan: async (rec: never) => { if (taken) throw new MimirError("TICKER_TAKEN", "WIF is taken", "never"); return (host() as unknown as { plan: (r: never) => Promise<unknown> }).plan(rec); } } as never);
    await startSession(h, "feed", { mint: bs58.encode(new Uint8Array(32).fill(7)) }).catch((x) => x);
    const S = await sessionOf(); taken = true; s.dropKind = undefined;
    s.statusShape = shape; // the CREATE may still land (height not past its lvbh); a malformed status must not read as a finalized failure
    const r = (await resumeSessions(h)).find((x) => x.address === S);
    const tag = `${JSON.stringify(shape)} (got ${r?.action} ${r?.error?.code} ${r?.error?.message})`;
    assert.notEqual(r?.error?.code, "SESSION_REFUNDED", tag);
    assert.ok(r?.error?.code === "RPC" || r?.action === "wait", `keep: ${tag}`);
    assert.ok(s.chain.has(S), `kept: ${tag}`);
    s.statusShape = undefined; s.height += 400n;
    for (let i = 0; i < 3 && s.chain.has(S); i++) { await resumeSessions(h); s.height += 200n; }
    assert.equal(s.chain.has(S), false, `${JSON.stringify(shape)}: refunded once the statuses are well-formed and the CREATE expired`);
  }
});

await check("fix4 F7b+c: reordered args and two concurrent starts → one session, PENDING for the other", async () => {
  reset(); s.dropKind = { kind: "create+price", mode: "expire" };
  await startSession(host(), "feed", { mint: "M", pools: ["P"] }).catch((x) => x);
  s.dropKind = undefined;
  const S = await sessionOf(), n = (await store.list()).length, before = s.fundCalls;
  const e = await startSession(host(), "feed", { pools: ["P"], mint: "M" }).catch((x) => x) as MimirError & { session?: string };
  assert.equal(e.code, "PENDING", e.message); assert.equal(e.session, S);
  assert.equal((await store.list()).length, n, "no new key"); assert.equal(s.fundCalls, before, "no prompt");
  s.height += 400n; await drain(S); assert.equal(s.chain.has(S), false);
  reset(); const n2 = (await store.list()).length, before2 = s.fundCalls;
  const both = await Promise.allSettled([startSession(host(), "feed", { mint: "C", pools: ["P"] }), startSession(host(), "feed", { pools: ["P"], mint: "C" })]);
  assert.equal(both.filter((x) => x.status === "rejected" && (x.reason as MimirError).code === "PENDING").length, 1, "one start is refused");
  assert.equal(both.filter((x) => x.status === "fulfilled").length, 1, "one start runs");
  assert.equal((await store.list()).length, n2 + 1, "one key"); assert.equal(s.fundCalls - before2, 1, "one prompt");
});

await check("fix4 F7d: a done record with late money is swept, never re-enters creation, and does not block a new start", async () => {
  reset(); s.evil = "create";
  await startSession(host(), "feed", { mint: "D" }).catch((x) => x);
  s.evil = undefined;
  const S = await sessionOf();
  assert.equal((await store.get(S))!.done, true, "refunded: done");
  s.chain.get(OWNER)!.lamports -= 40_000_000n; s.chain.set(S, { lamports: 40_000_000n, owner: SYSTEM, data: new Uint8Array() });
  const r = (await resumeSessions(host())).find((x) => x.address === S);
  assert.equal(r?.error?.code, "SESSION_REFUNDED", r?.error?.message);
  assert.equal((await store.get(S))!.done, true); assert.ok((await store.get(S))!.key);
  await drain(S); assert.equal(s.chain.has(S), false);
  assert.equal((await store.get(S))!.done, true, "done again once the session is verified at 0");
});

await check("fix4 R2c-N1: a failed balance read never opens a second prompt", async () => {
  reset(); s.heightTick = 5n; s.fundScript = ["lost", "ok"]; s.failFinalBalance = true; const before = s.fundCalls;
  const e = await startSession(host(), "feed", { mint: "M" }).catch((x) => x);
  s.heightTick = 0n; s.failFinalBalance = false;
  assert.equal(s.fundCalls - before, 1, "one prompt only");
  assert.equal(e.code, "EXPIRED", e.message);
});


// fix5: each fails before the fix.
const fast = (extra: object = {}) => host({ unpriceableWaitMs: 1, ...extra } as never);
await check("fix5 A: UNPRICEABLE after the buy waits for the pool, one prompt, the buy reused", async () => {
  reset(); s.unpriceable = 3; const before = s.fundCalls, seen: unknown[] = [];
  const orig = (fast() as unknown as { onStep: (e: Ev) => Promise<void> }).onStep;
  const out = await startSession(fast({ onStep: async (x: Ev) => { seen.push(x); await orig(x); } }), "feed", { mint: "M" });
  s.unpriceable = 0;
  assert.equal(out.state, "ready"); assert.equal(s.fundCalls - before, 1, "one prompt");
  assert.deepEqual(s.landed, ["buy-cola", "create+price", "transfer", "return"], "one buy");
  const S = await sessionOf(); assert.deepEqual(seen.filter((x) => (x as Ev).state === "waiting"), [1, 2, 3].map((attempt) => ({ kind: "create+price", state: "waiting", reason: "unpriceable", attempt, session: S, feed: FEED })));
  assert.equal(s.chain.has(await sessionOf()), false);
});
await check("fix5 A+B: still UNPRICEABLE after 8 waits → refund, cause carried", async () => {
  reset(); s.unpriceable = 99; const seen: unknown[] = [];
  const e = await startSession(fast({ onStep: async (x: Ev) => { seen.push(x); } }), "feed", { mint: "M" }).catch((x) => x);
  s.unpriceable = 0;
  assert.equal(e.code, "SESSION_REFUNDED", e.message);
  assert.deepEqual(e.cause, { code: "UNPRICEABLE", message: "the pool cannot price now" }); assert.equal(e.finished, false);
  assert.equal(seen.filter((x) => (x as Ev).state === "waiting").length, 8);
  assert.deepEqual(s.landed, ["buy-cola", "return"]); assert.equal(s.chain.has(await sessionOf()), false);
});
await check("fix5 A resume: the same bounded wait, then success", async () => {
  reset(); s.abortAt = "buy-cola:finalized";
  await assert.rejects(startSession(fast(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(); s.unpriceable = 2;
  const r = (await resumeSessions(fast())).find((x) => x.address === S);
  s.unpriceable = 0;
  assert.equal(r?.action, "replan", r?.error?.message);
  assert.deepEqual(s.landed, ["buy-cola", "create+price", "transfer", "return"]); assert.equal(s.chain.has(S), false);
});
await check("fix5 B: a resume refund carries finished: false and its cause", async () => {
  reset(); s.abortAt = "fund:finalized";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(); s.quoteIn = 8_000_000n;
  const r = (await resumeSessions(host())).find((x) => x.address === S)!;
  assert.equal(r.action, "cleanup"); assert.equal(r.finished, false);
  assert.equal(r.cause?.code, "SESSION_UNAVAILABLE"); assert.match(r.cause!.message, /cannot ask the wallet/);
});
await check("fix5 C: a clean-up after the transfer landed is finished, with the feed", async () => {
  for (const at of ["transfer:finalized", "return:prepared", "transfer:signed"]) {
    reset(); s.abortAt = at;
    await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
    const S = await sessionOf();
    const r = (await drain(S)).find((x) => x.action === "cleanup" || x.action === "transfer");
    assert.equal(r?.finished, true, `${at}: ${JSON.stringify(r, (_k, v) => typeof v === "bigint" ? String(v) : v)}`); assert.equal(r?.feed, FEED, at);
  }
});
await check("fix5 E: a record whose only unfinished part is its return never blocks a new start", async () => {
  for (const refundFirst of [false, true]) {
    reset(); s.dropKind = { kind: "return", mode: "expire" }; if (refundFirst) s.evil = "create";
    await startSession(host(), "feed", { mint: "E" }).catch((x) => x);
    s.evil = undefined; s.dropKind = undefined;
    const old = await sessionOf();
    assert.ok(s.chain.has(old), "the old session still holds its funds");
    const out = await startSession(host(), "feed", { mint: "E" });
    assert.equal(out.state, "ready", `refund first ${refundFirst}`);
    assert.notEqual(await sessionOf(), old);
    await drain(old); assert.equal(s.chain.has(old), false, "the old session's funds went back");
  }
});
/** A refund-shaped resume (CREATE expired, ticker taken by a rival) under `arm`: kept, then refunded once the evidence is well-formed. */
const refundCase = async (tag: string, arm: () => void, disarm: () => void, past = true, unknown = false) => {
  reset(); s.dropKind = { kind: "create+price", mode: "expire" };
  let taken = false;
  const h = host({ plan: async (rec: never) => { if (taken) throw new MimirError("TICKER_TAKEN", "WIF is taken", "never"); return (host() as unknown as { plan: (r: never) => Promise<unknown> }).plan(rec); } } as never);
  await startSession(h, "feed", { mint: bs58.encode(new Uint8Array(32).fill(7)) }).catch((x) => x);
  const S = await sessionOf(); taken = true; s.dropKind = undefined;
  if (unknown) { const x = (await store.get(S))!; delete x.feed; await store.put(x); }
  if (past) s.height += 400n;
  arm();
  let r;
  try { r = (await resumeSessions(h)).find((x) => x.address === S); } finally { disarm(); }
  assert.notEqual(r?.error?.code, "SESSION_REFUNDED", `${tag}: ${r?.error?.message}`);
  assert.ok(s.chain.has(S), `${tag}: kept`);
  s.height += 400n;
  for (let i = 0; i < 3 && s.chain.has(S); i++) { await resumeSessions(h); s.height += 200n; }
  assert.equal(s.chain.has(S), false, `${tag}: refunded once the evidence is well-formed`);
};
await check("fix5 P1: slots, heights and contexts outside u64 or impossible never refund", async () => {
  const ahead = wrap("getBlockHeight", () => () => ({ send: async () => s.height + 400n }));
  for (const [tag, [on, off]] of [
    ["latest lv 2^64", patchSend("getLatestBlockhash", (r) => ({ ...r, value: { ...r.value, lastValidBlockHeight: 1n << 64n } }))],
    ["latest slot -1", patchSend("getLatestBlockhash", (r) => ({ ...r, context: { slot: -1 } }))],
    ["latest h > S", patchSend("getLatestBlockhash", (r) => ({ ...r, context: { slot: 5 } }))],
    ["status context 2^64", patchSend("getSignatureStatuses", (r) => ({ ...r, context: { slot: 1n << 64n } }))],
    ["account context 2^64", patchSend("getAccountInfo", (r, a) => a[1]?.minContextSlot !== undefined ? { ...r, context: { slot: 1n << 64n } } : r)],
    ["accounts context unsafe", patchSend("getMultipleAccounts", (r, a) => a[1]?.minContextSlot !== undefined ? { ...r, context: { slot: 2 ** 60 } } : r)],
  ] as const) await refundCase(tag, () => { ahead[0](); on(); }, () => { off(); ahead[1](); }, tag !== "latest lv 2^64");
});
await check("fix5 P2: an array-shaped err is never a finalized failure", async () => {
  for (const err of [[], [0], ["not-an-error"]]) await refundCase(`err ${JSON.stringify(err)}`, () => { s.statusShape = { err, confirmationStatus: "finalized", slot: 1, confirmations: null }; }, () => { s.statusShape = undefined; }, false);
});
await check("fix5 P3: an undecodable foreign account never counts as absent", async () => {
  const junk = { lamports: 1, owner: SYSTEM, executable: false, data: ["!!!!", "base64"] };
  await refundCase("known feed", ...patchSend("getAccountInfo", (r, a) => a[0] === FEED && a[1]?.minContextSlot !== undefined ? { ...r, value: junk } : r));
  await refundCase("classic vector", ...patchSend("getMultipleAccounts", (r, a) => a[0].length === 34 ? { ...r, value: [junk, ...r.value.slice(1)] } : r), true, true);
});
await check("fix5 P4: malformed resume facts never clean up or delete", async () => {
  // a positive feed without lamports, or below the fence, never selects the clean-up
  for (const [tag, p] of [["no lamports", (r: any) => ({ ...r, value: r.value && { ...r.value, lamports: undefined } })], ["context 1", (r: any) => ({ ...r, context: { slot: 1 } })]] as const) {
    reset(); s.abortAt = "return:prepared";
    await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
    const S = await sessionOf(), [on, off] = patchSend("getAccountInfo", (r, a) => a[0] === FEED && a[1]?.commitment === "finalized" ? p(r) : r);
    on(); let r; try { r = (await resumeSessions(host())).find((x) => x.address === S); } finally { off(); }
    assert.equal(r?.action, "unknown", `${tag}: ${r?.action} ${r?.error?.message}`); assert.ok(s.chain.has(S), tag);
    await drain(S); assert.equal(s.chain.has(S), false);
  }
  // malformed or short statuses never clear pending
  const { chainFacts } = await import("../src/session/run.js");
  for (const [tag, on, off] of [["no err", () => { s.statusShape = { confirmationStatus: "finalized" }; }, () => { s.statusShape = undefined; }], ["err false", () => { s.statusShape = { confirmationStatus: "finalized", err: false }; }, () => { s.statusShape = undefined; }],
    ["short list", ...patchSend("getSignatureStatuses", (r) => ({ ...r, value: [] }))]] as const) {
    reset(); s.abortAt = "transfer:signed";
    await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
    const S = await sessionOf(), rec = (await store.get(S))!;
    on(); try { await assert.rejects(chainFacts(rpc as never, rec, "http://x"), (e: MimirError) => e.code === "RPC", tag); } finally { off(); }
    await drain(S); assert.equal(s.chain.has(S), false);
  }
  // an empty inventory never deletes a funded session's key
  reset(); s.abortAt = "fund:finalized";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(); s.height += 400n;
  const [on, off] = patchSend("getMultipleAccounts", (r, a) => a[1]?.commitment === "finalized" && a[0].length === 3 ? { ...r, value: [] } : r);
  on(); let r; try { r = (await resumeSessions(host())).find((x) => x.address === S); } finally { off(); }
  assert.notEqual(r?.action, "empty"); assert.ok(await store.get(S), "the key is kept");
  await drain(S); assert.equal(s.chain.has(S), false);
});
await check("fix5 P5: a confirmed attachment without the finalized one never completes the transfer", async () => {
  reset(); s.abortAt = "transfer:finalized";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(), attached = s.chain.get(FEED)!, lagging = { ...attached, data: feedData({ ...feedOf(attached.data), identityAsset: null }) };
  const [on, off] = patchSend("getAccountInfo", (r, a) => a[0] === FEED && a[1]?.commitment === "finalized" ? { ...r, value: accountJson(lagging) } : r);
  on(); let r; try { r = (await resumeSessions(host())).find((x) => x.address === S); } finally { off(); }
  assert.equal(r?.action, "error", `${r?.action} ${r?.error?.message}`); assert.equal(r?.error?.code, "PENDING");
  assert.ok(s.chain.has(S), "nothing returned"); assert.ok(!s.landed.includes("return"));
  const d = (await drain(S)).find((x) => x.action === "cleanup");
  assert.equal(d?.finished, true); assert.equal(s.chain.has(S), false);
});

// fix6: each fails before the fix.
await check("fix6 G1: partial fence, status and account fields never refund", async () => {
  await refundCase("blockhash !!!!", ...patchSend("getLatestBlockhash", (r) => ({ ...r, value: { ...r.value, blockhash: "!!!!" } })));
  const partial = { confirmationStatus: "finalized", err: { InstructionError: [0, "InvalidArgument"] } };
  await refundCase("history without slot/confirmations/status", () => { s.statusShape = partial; }, () => { s.statusShape = undefined; }, false);
  await refundCase("status slot above context", ...patchSend("getSignatureStatuses", (r) => ({ ...r, value: r.value.map((v: any) => v && { ...v, slot: Number(r.context.slot) + 1000 }) })), false);
  await refundCase("confirmations -1", ...patchSend("getSignatureStatuses", (r) => ({ ...r, value: r.value.map((v: any) => v && { ...v, confirmations: -1 }) })), false);
  for (const [tag, v] of [["no executable/space", { lamports: 1, owner: SYSTEM, data: ["", "base64"] }], ["space 165 vs 0 bytes", { lamports: 1, owner: SYSTEM, executable: false, space: 165, data: ["", "base64"] }]] as const)
    await refundCase(tag, ...patchSend("getAccountInfo", (r, a) => a[0] === FEED && a[1]?.minContextSlot !== undefined ? { ...r, value: v } : r));
});
await check("fix6 G3: undecodable expected state never deletes", async () => {
  const { chainFacts } = await import("../src/session/run.js");
  const { decide } = await import("../src/session/rules.js");
  // 1. a token-program ATA that is short, or a Token-2022 ATA with an invalid account-type suffix
  for (const [tag, acc] of [["short token account", { lamports: rent(165), owner: TOKEN, data: new Uint8Array() }],
    ["bad Token-2022 type", { lamports: rent(166), owner: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", data: Uint8Array.from([...tokenData(COLA, OWNER, 0n), 7]) }]] as const) {
    reset(); s.rejectFund = true;
    await assert.rejects(startSession(host(), "feed", { mint: "M" }), (e: MimirError) => e.code === "WALLET_REJECTED");
    s.rejectFund = false;
    const S = await sessionOf(); s.height += 400n;
    s.chain.set(await ata(S, WSOL), acc as Acc);
    const r = (await resumeSessions(host())).find((x) => x.address === S);
    assert.notEqual(r?.action, "empty", tag); assert.ok(await store.get(S), `${tag}: the key is kept`);
    s.chain.delete(await ata(S, WSOL)); await store.delete(S);
  }
  // 2. an index record without a feed pointer: its claim points to a Mimir feed that fails both decoders
  reset();
  const { findMimirV1TickerClaimPda } = await import("../src/v1/build.js");
  const [claim] = await findMimirV1TickerClaimPda(MIMIR as never, "ZZQ"), junkFeed = bs58.encode(new Uint8Array(32).fill(91));
  s.chain.set(claim, { lamports: 1n, owner: MIMIR, data: Uint8Array.from([...new TextEncoder().encode("MIMIRTIK"), 1, 2, 255, ...bs58.decode(junkFeed)]) });
  s.chain.set(junkFeed, { lamports: 1n, owner: MIMIR, data: new Uint8Array(40).fill(3) });
  const sig = bs58.encode(new Uint8Array(64).fill(92)); s.statuses.set(sig, "ok");
  const rec = { v: 1, address: bs58.encode(new Uint8Array(32).fill(93)), key: undefined, owner: OWNER, kind: "index", args: { ticker: "ZZQ" }, colaCap: "0", firstTransfer: "0",
    fund: { lastValidBlockHeight: "0" }, after: [{ kind: "create+price", signature: sig, lastValidBlockHeight: "0" }] } as never;
  const facts = await chainFacts(rpc as never, rec, "http://x").then((f) => decide(f as never), (e) => (e as MimirError).code);
  assert.equal(facts, "RPC", `unknown index feed: ${facts}`);
  // 3. the collateral mint is missing at the finalized fence: no default token program at a deletion boundary
  reset(); s.rejectFund = true;
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), (e: MimirError) => e.code === "WALLET_REJECTED");
  s.rejectFund = false;
  const S = await sessionOf(), r3 = (await store.get(S))!; s.height += 400n;
  const [on, off] = patchSend("getAccountInfo", (r, a) => a[0] === COLA && a[1]?.minContextSlot !== undefined ? { ...r, value: null } : r);
  on(); let e3; try { e3 = await chainFacts(rpc as never, r3, "http://x").then(() => "admitted", (e) => (e as MimirError).code); } finally { off(); }
  assert.equal(e3, "RPC", "missing mint");
});
await check("fix6 G5: finished needs a full Core asset; replan/price resumes report it", async () => {
  for (const [tag, mut] of [["truncated Core", (a: Acc) => ({ ...a, data: a.data.subarray(0, 33) })], ["System-owned", (a: Acc) => ({ ...a, owner: SYSTEM })]] as const) {
    reset(); s.abortAt = "return:prepared";
    await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
    const S = await sessionOf(), asset = feedOf(s.chain.get(FEED)!.data).identityAsset;
    const rec = (await store.get(S))!; delete rec.transferAssets; await store.put(rec);
    const [on, off] = patchSend("getAccountInfo", (r, a) => a[0] === asset && a[1]?.minContextSlot !== undefined ? { ...r, value: accountJson(mut(s.chain.get(asset)!)) } : r);
    on(); let r; try { r = (await resumeSessions(host())).find((x) => x.address === S); } finally { off(); }
    assert.notEqual(r?.action, "cleanup", tag); assert.notEqual(r?.finished, true, tag); assert.ok(!s.landed.includes("return") && s.chain.has(S), `${tag}: no clean-up before the Core proof`);
    await drain(S); assert.equal(s.chain.has(S), false);
  }
  reset(); s.abortAt = "buy-cola:finalized";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(), r = (await resumeSessions(host())).find((x) => x.address === S);
  assert.equal(r?.action, "replan"); assert.equal(r?.finished, true, "replan resume"); assert.equal(r?.feed, FEED);
});
await check("fix6 G6: an old return-only session never re-creates while a new one may land", async () => {
  reset(); s.dropKind = { kind: "return", mode: "expire" }; s.evil = "create";
  await startSession(host(), "feed", { mint: "G6" }).catch((x) => x);
  s.evil = undefined; s.dropKind = undefined;
  const R = await sessionOf(); assert.ok(s.chain.has(R), "R still funded");
  s.dropKind = { kind: "create+price", mode: "nonfinal" };
  await startSession(host(), "feed", { mint: "G6" }).catch((x) => x);
  s.dropKind = undefined;
  const N = await sessionOf(); assert.notEqual(N, R); s.landed = []; s.height += 400n;
  const out = await resumeSessions(host());
  assert.ok(!s.landed.includes("buy-cola") && !s.landed.includes("create+price"), `R re-created: ${s.landed}`);
  assert.equal(out.find((x) => x.address === N)?.action, "wait", "N stays the only possible creator");
  assert.ok(out.filter((x) => x.address === R && x.action === "cleanup").every((x) => x.finished === false), "E clean-up reports finished: false");
  assert.equal(s.chain.has(R), false, `R drained: ${JSON.stringify(out.find((x) => x.address === R), (_k, v) => typeof v === "bigint" ? String(v) : v)} ${s.landed}`);
  s.statuses.set(s.heldCreate!.signature, "err"); s.heldCreate = undefined;
  await drain(N);
});
await check("fix6 G7: a plan-thrown UNPRICEABLE on resume waits; UNPRICEABLE/later refunds after 8 waits", async () => {
  reset(); s.abortAt = "buy-cola:finalized";
  await assert.rejects(startSession(fast(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(); let seen = 0, throws = 99;
  const base = fast() as unknown as { plan: (r: never, x: never) => Promise<unknown>; onStep: (e: Ev) => Promise<void> };
  const h = fast({ plan: async (r: never, x: never) => { if (throws-- > 0) throw new MimirError("UNPRICEABLE", "first price refused", "never"); return base.plan(r, x); },
    onStep: async (e: Ev) => { if (e.state === "waiting") seen++; await base.onStep(e); } });
  const r = (await resumeSessions(h)).find((x) => x.address === S);
  assert.equal(seen, 8, "8 waits"); assert.equal(r?.error?.code, "SESSION_REFUNDED", r?.error?.message); assert.equal(s.chain.has(S), false);
  reset(); s.unpriceable = 99; s.unpriceableRetry = "later"; seen = 0;
  const e = await startSession(fast({ onStep: async (x: Ev) => { if (x.state === "waiting") seen++; } }), "feed", { mint: "M" }).catch((x) => x);
  s.unpriceable = 0; s.unpriceableRetry = "never";
  assert.equal(seen, 8); assert.equal(e.code, "SESSION_REFUNDED", e.message); assert.equal(s.chain.has(await sessionOf()), false);
});

// fix7: each fails before the fix.
await check("fix7 H1b: a false « transfer finalized » never cleans up; resume finishes on the finalized Core proof", async () => {
  reset(); s.fakeConfirm = "transfer";
  const e = await startSession(host(), "feed", { mint: "M" }).catch((x) => x);
  s.fakeConfirm = undefined;
  const S = await sessionOf();
  assert.equal(e.code, "PENDING", e.message); assert.ok(!s.landed.includes("return"), `cleaned up: ${s.landed}`); assert.ok(s.chain.has(S), "kept"); assert.ok(!(await store.get(S))!.done);
  const d = (await drain(S)).find((x) => x.action === "cleanup" || x.action === "transfer");
  assert.equal(d?.finished, true); assert.equal(s.chain.has(S), false);
});
await check("fix7 H1b: a false « return finalized » with a stale finalized read never marks done", async () => {
  reset(); s.fakeConfirm = "return"; let armed = false;
  const base = host() as unknown as { onStep: (e: Ev) => Promise<void> };
  const [on, off] = patchSend("getMultipleAccounts", (r, a) => armed && a[1]?.commitment === "finalized" && a[0].length === 1 ? { ...r, value: [null] } : r);
  on(); let e; try { e = await startSession(host({ onStep: async (x: Ev) => { if (x.kind === "return" && x.state === "finalized") armed = true; await base.onStep(x); } } as never), "feed", { mint: "M" }).catch((x) => x); }
  finally { off(); s.fakeConfirm = undefined; }
  const S = await sessionOf();
  assert.equal(e?.code, "PENDING", e?.message); assert.ok(s.chain.has(S)); assert.notEqual((await store.get(S))?.done, true, "not done");
  await drain(S); assert.equal(s.chain.has(S), false);
});
await check("fix7 H1a: a contradictory or non-canonical status never refunds", async () => {
  const E = { InstructionError: [0, "InvalidArgument"] };
  for (const [tag, err, status] of [["Ok:7", E, { Ok: 7 }], ["Ok+Err", E, { Ok: null, Err: E }], ["Ok:null with err", E, { Ok: null }], ["Err:null", E, { Err: null }],
    ["Err ≠ err", E, { Err: { InstructionError: [1, "Custom"] } }], ["Err with err null", null, { Err: E }], ["empty", E, {}]] as const)
    await refundCase(tag, () => { s.statusShape = { slot: 0, confirmations: null, confirmationStatus: "finalized", err, status }; }, () => { s.statusShape = undefined; }, false);
});
await check("fix7 H3: a Token-owned undecodable collateral mint never deletes", async () => {
  for (const [tag, data] of [["empty", new Uint8Array()], ["uninitialized", Object.assign(new Uint8Array(82), { 44: 9 })], ["decimals 6", Object.assign(new Uint8Array(82), { 44: 6, 45: 1 })]] as const) {
    reset(); s.rejectFund = true;
    await assert.rejects(startSession(host(), "feed", { mint: "M" }), (e: MimirError) => e.code === "WALLET_REJECTED");
    s.rejectFund = false;
    const S = await sessionOf(); s.height += 400n;
    const [on, off] = patchSend("getAccountInfo", (r, a) => a[0] === COLA && a[1]?.minContextSlot !== undefined ? { ...r, value: accountJson({ lamports: 1n, owner: TOKEN, data }) } : r);
    on(); let r; try { r = (await resumeSessions(host())).find((x) => x.address === S); } finally { off(); }
    assert.ok(await store.get(S), `${tag}: kept`);
    await store.delete(S);
  }
});
await check("fix7 H4: a failed return-only recheck keeps the old record; it never re-creates", async () => {
  reset(); s.dropKind = { kind: "return", mode: "expire" }; s.evil = "create";
  await startSession(host(), "feed", { mint: "H4" }).catch((x) => x);
  s.evil = undefined; s.dropKind = undefined;
  const R = await sessionOf();
  s.dropKind = { kind: "create+price", mode: "nonfinal" };
  await startSession(host(), "feed", { mint: "H4" }).catch((x) => x);
  s.dropKind = undefined;
  const N = await sessionOf(); s.landed = []; s.height += 400n;
  let inIdentity = false;
  const h = host({ store: { ...logged, lock: async (name: string, fn: () => Promise<unknown>) => logged.lock(name, async () => {
    if (!name.startsWith("create:")) return fn(); inIdentity = true; try { return await fn(); } finally { inIdentity = false; } }) } } as never);
  const [on, off] = wrap("getLatestBlockhash", (orig) => ((cfg?: { commitment?: string }) => inIdentity && cfg?.commitment === "finalized" ? { send: async () => { throw new Error("fence read failed"); } } : orig()) as never);
  on(); let out; try { out = await resumeSessions(h); } finally { off(); }
  assert.ok(!s.landed.includes("buy-cola") && !s.landed.includes("create+price"), `R re-created: ${s.landed}`);
  assert.equal(out.find((x) => x.address === R)?.action, "keep"); assert.ok(s.chain.has(R), "R kept");
  s.statuses.set(s.heldCreate!.signature, "err"); s.heldCreate = undefined;
  await drain(R); await drain(N);
});
await check("fix7 H5: a throw from onStep during a plan wait is an interruption, never a refund", async () => {
  reset(); s.abortAt = "buy-cola:finalized";
  await assert.rejects(startSession(fast(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(), base = fast() as unknown as { plan: (r: never, x: never) => Promise<unknown> };
  const h = fast({ plan: async () => { throw new MimirError("UNPRICEABLE", "first price refused", "never"); }, onStep: async (e: Ev) => { if (e.state === "waiting") throw new Error("STOP_WAIT"); } });
  const r = (await resumeSessions(h)).find((x) => x.address === S);
  assert.notEqual(r?.error?.code, "SESSION_REFUNDED", r?.error?.message); assert.match(String(r?.error?.message), /STOP_WAIT/);
  assert.ok(!s.landed.includes("return"), `refunded: ${s.landed}`); assert.ok(s.chain.has(S)); void base;
  await drain(S); assert.equal(s.chain.has(S), false);
});
await check("fix7 H6: short buy statuses or a stale COLA balance never buy again", async () => {
  for (const tag of ["short statuses", "stale balance"]) {
    reset(); s.abortAt = "buy-cola:finalized";
    await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
    const S = await sessionOf(), colaAta = await ata(S, COLA);
    let n = 0;
    const [on, off] = tag === "short statuses" ? patchSend("getSignatureStatuses", (r) => n++ ? { ...r, value: [] } : r)
      : patchSend("getMultipleAccounts", (r, a) => a[0].length === 1 && a[0][0] === colaAta ? a[1]?.minContextSlot !== undefined ? { ...r, context: { slot: 1 } } : { ...r, value: [null] } : r);
    on(); let r; try { r = (await resumeSessions(host())).find((x) => x.address === S); } finally { off(); }
    assert.equal(s.landed.filter((k) => k === "buy-cola").length, 1, `${tag}: second buy ${s.landed}`); if (tag === "stale balance") assert.ok(s.chain.has(S), `${tag}: kept ${s.landed}`); void r;
    await drain(S); assert.equal(s.landed.filter((k) => k === "buy-cola").length, 1, `${tag}: one buy in total`); assert.equal(s.chain.has(S), false);
  }
});
const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
await check("fix8 H6: an expired-null recorded buy with enough COLA held never buys again; CREATE proceeds", async () => {
  reset(); s.abortAt = "buy-cola:finalized";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(), buy = (await store.get(S))!.after.find((a) => a.kind === "buy-cola")!;
  s.statuses.delete(buy.signature); s.height += 400n;
  await resumeSessions(host());
  assert.equal(s.landed.filter((k) => k === "buy-cola").length, 1, `second buy: ${s.landed}`); assert.ok(s.landed.includes("create+price"), `CREATE: ${s.landed}`);
  await drain(S); assert.equal(s.chain.has(S), false);
});
await check("fix8 R2i-1a: a short inventory read never returns SOL only; the next resume returns COLA and SOL", async () => {
  reset(); s.abortAt = "return:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(), colaAta = await ata(S, COLA), ownerCola = await ata(OWNER, COLA);
  assert.ok(s.chain.has(colaAta) && amountOf(s.chain.get(colaAta)!) > 0n, "real COLA held");
  let n = 0;
  const [on, off] = patchSend("getMultipleAccounts", (r, a) => a[0].length === 3 && a[0][0] === S && n++ ? { ...r, value: r.value?.slice(0, 2) } : r);
  on(); try { await resumeSessions(host()); } finally { off(); }
  assert.ok(!s.landed.includes("return"), `SOL-only return: ${s.landed}`); assert.ok(s.chain.has(S) && s.chain.has(colaAta), "kept");
  const out = await drain(S);
  assert.equal(s.chain.has(S), false); assert.equal(s.chain.has(colaAta), false, "COLA handled"); assert.ok(s.landed.includes("return")); void ownerCola; void out;
});
await check("fix8 R2i-1b: a malformed mint read never cleans up a guessed ATA nor marks done", async () => {
  reset();
  let armed = false;
  const bad = { lamports: 1n, owner: TOKEN_2022, data: new Uint8Array() };
  const [on1, off1] = patchSend("getAccountInfo", (r, a) => armed && a[0] === COLA ? { ...r, value: accountJson(bad) } : r);
  const [on2, off2] = patchSend("getMultipleAccounts", (r, a) => armed && a[0].includes(COLA) ? { ...r, value: a[0].map((k: string) => k === COLA ? accountJson(bad) : accountJson(s.chain.get(k))) } : r);
  const h = host({ onStep: async (e: Ev) => { if (e.kind === "transfer" && e.state === "finalized") armed = true; } } as never);
  on1(); on2(); let e; try { e = await startSession(h, "feed", { mint: "M" }).catch((x) => x); } finally { off1(); off2(); }
  const S = await sessionOf();
  assert.ok(!s.landed.includes("return"), `clean-up on a guessed ATA: ${s.landed}`); assert.ok(!(await store.get(S))?.done, "not done");
  assert.equal(MimirError.from(e).code, "RPC"); assert.equal(MimirError.from(e).retry, "later");
  await drain(S); assert.equal(s.chain.has(S), false);
});
await check("fix8 Core proof: a malformed Core read on the direct resumed clean-up never cleans up", async () => {
  reset(); s.abortAt = "return:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(), asset = feedOf(s.chain.get(FEED)!.data).identityAsset;
  const rec = (await store.get(S))!, recorded = rec.transferAssets; delete rec.transferAssets; await store.put(rec);
  const [on, off] = patchSend("getAccountInfo", (r, a) => a[0] === asset ? { ...r, value: accountJson({ ...s.chain.get(asset)!, data: Uint8Array.of(1, 2, 3) }) } : r);
  on(); let r; try { r = (await resumeSessions(host())).find((x) => x.address === S); } finally { off(); }
  assert.ok(!s.landed.includes("return"), `cleaned up without a recorded asset: ${s.landed}`); assert.notEqual(r?.action, "cleanup"); assert.ok(s.chain.has(S));
  rec.transferAssets = recorded; await store.put(rec);
  on(); try { r = (await resumeSessions(host())).find((x) => x.address === S); } finally { off(); }
  assert.equal(r?.action, "cleanup", "a recorded attached asset proves delivery whatever the Core read"); assert.equal(r?.finished, true); assert.equal(s.chain.has(S), false);
});
await check("fix8 Core proof (unrecorded): a malformed Core read on the direct resumed clean-up never cleans up", async () => {
  reset(); s.abortAt = "return:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(), asset = feedOf(s.chain.get(FEED)!.data).identityAsset;
  const rec = (await store.get(S))!; delete rec.transferAssets; await store.put(rec);
  const [on, off] = patchSend("getAccountInfo", (r, a) => a[0] === asset ? { ...r, value: accountJson({ ...s.chain.get(asset)!, data: Uint8Array.of(1, 2, 3) }) } : r);
  on(); let r; try { r = (await resumeSessions(host())).find((x) => x.address === S); } finally { off(); }
  assert.ok(!s.landed.includes("return"), `cleaned up: ${s.landed}`); assert.notEqual(r?.action, "cleanup"); assert.ok(s.chain.has(S));
  const out = await drain(S); assert.equal(s.chain.has(S), false); assert.ok(out.some((x) => x.finished === true));
});
const fencedRead = (a: any[]) => a[1]?.minContextSlot !== undefined;
for (const at of [0, 46]) await check(`fix9 R2i-1b: a mint with COption tag 2 at byte ${at} never cleans up a guessed ATA, never deletes`, async () => {
  await isolate(); reset();
  let armed = false;
  const bad = () => { const d = s.chain.get(COLA)!.data.slice(); d[at] = 2; return { lamports: 1n, owner: TOKEN_2022, data: d }; };
  const [on1, off1] = patchSend("getAccountInfo", (r, a) => armed && a[0] === COLA ? { ...r, value: accountJson(bad()) } : r);
  const [on2, off2] = patchSend("getMultipleAccounts", (r, a) => armed && a[0].includes(COLA) ? { ...r, value: a[0].map((k: string) => k === COLA ? accountJson(bad()) : accountJson(s.chain.get(k))) } : r);
  const h = host({ onStep: async (e: Ev) => { if (e.kind === "transfer" && e.state === "finalized") armed = true; } } as never);
  on1(); on2(); let e; try {
    e = await startSession(h, "feed", { mint: "M" }).catch((x) => x);
    const S = await sessionOf(); s.height += 400n;
    for (let i = 0; i < 2; i++) { await resumeSessions(host()); s.height += 400n; }
    assert.ok(!s.landed.includes("return"), `clean-up on a guessed ATA: ${s.landed}`); assert.ok(await store.get(S), "record deleted"); assert.ok(!(await store.get(S))?.done, "not done");
  } finally { off1(); off2(); }
  assert.equal(MimirError.from(e).code, "RPC");
  const S = await sessionOf(); await drain(S); assert.equal(s.chain.has(S), false);
});
for (const tag of ["short mint vector", "empty mint data"]) await check(`fix9 R2i-1a: a ${tag} on the secondary read never reaches the SOL-only return`, async () => {
  await isolate(); reset(); s.abortAt = "return:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(), colaAta = await ata(S, COLA);
  const [on, off] = patchSend("getMultipleAccounts", (r, a) => fencedRead(a) && a[0].includes(COLA) && !a[0].includes(S)
    ? tag === "short mint vector" ? { ...r, value: r.value.filter((_: unknown, i: number) => a[0][i] !== COLA) } : { ...r, value: a[0].map((k: string) => k === COLA ? accountJson({ ...s.chain.get(COLA)!, data: new Uint8Array() }) : accountJson(s.chain.get(k))) } : r);
  on(); try { await resumeSessions(host()); } finally { off(); }
  assert.ok(!s.landed.includes("return"), `SOL-only return: ${s.landed}`); assert.ok(s.chain.has(S) && s.chain.has(colaAta), "kept");
  await drain(S); assert.equal(s.chain.has(S), false); assert.equal(s.chain.has(colaAta), false, "COLA handled");
});
await check("fix9 R2i-1a: a simulation { err: false, accounts: null } never reaches the SOL-only return", async () => {
  await isolate(); reset(); s.abortAt = "return:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(), colaAta = await ata(S, COLA);
  let n = 0; s.simPatch = (v) => v.accounts.length === 3 && !n++ ? { err: false, accounts: null } : v;
  try { await resumeSessions(host()); } finally { s.simPatch = undefined; }
  assert.ok(!s.landed.includes("return"), `SOL-only return: ${s.landed}`); assert.ok(s.chain.has(S) && s.chain.has(colaAta), "kept");
  await drain(S); assert.equal(s.chain.has(S), false); assert.equal(s.chain.has(colaAta), false, "COLA handled");
});
await check("fix9 R2j-1: a short owner-ATA read never burns the crumb; the next resume transfers it", async () => {
  await isolate(); reset(); s.abortAt = "return:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(), ownerCola = await ata(OWNER, COLA);
  s.chain.set(ownerCola, { lamports: rent(165), owner: TOKEN, data: tokenData(COLA, OWNER, 0n) });
  const [on, off] = patchSend("getMultipleAccounts", (r, a) => fencedRead(a) && a[0].includes(ownerCola) ? { ...r, value: r.value.filter((_: unknown, i: number) => a[0][i] !== ownerCola) } : r);
  on(); let r; try { r = (await resumeSessions(host())).find((x) => x.address === S); } finally { off(); }
  assert.ok(!s.landed.includes("return"), `burned: ${s.landed}`); assert.ok(s.chain.has(S), "kept"); void r;
  await drain(S); assert.equal(s.chain.has(S), false); assert.equal(amountOf(s.chain.get(ownerCola)!), 50_000n, "crumb transferred");
});
await check("fix9 R2j-2: the owner moved the Core asset on; resume still cleans up with finished: true", async () => {
  await isolate(); reset(); s.abortAt = "return:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(), asset = feedOf(s.chain.get(FEED)!.data).identityAsset, B = bs58.encode(new Uint8Array(32).fill(77));
  s.chain.get(asset)!.data = assetData(B);
  assert.ok(s.chain.get(S)!.lamports > 0n, "the session still holds SOL");
  const out = await drain(S);
  assert.equal(s.chain.has(S), false); assert.ok(out.some((x) => x.action === "cleanup" && x.finished === true), JSON.stringify(out, (_k, v) => typeof v === "bigint" ? `${v}` : v));
});
await check("fix9 R2j-3: covering COLA + a recorded finalized buy + null getTransaction → CREATE, no buy, no PENDING loop", async () => {
  await isolate(); reset(); s.abortAt = "buy-cola:finalized";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf();
  const h = host({ create: async (rec: never, plan: never, sign: never, onStep: never, after: { kind: string }[]) => {
    if (after.some((a) => a.kind === "buy-cola")) throw new MimirError("PENDING", "getTransaction null: buy not readable", "later");
    return ((host() as any).create)(rec, plan, sign, onStep, after); } } as never);
  const r = (await resumeSessions(h)).find((x) => x.address === S);
  assert.equal(s.landed.filter((k) => k === "buy-cola").length, 1, `second buy: ${s.landed}`); assert.ok(s.landed.includes("create+price"), `no CREATE: ${s.landed} ${r?.error?.message}`);
  await drain(S); assert.equal(s.chain.has(S), false);
});
await check("fix10 R2k-1: a malformed extended COLA mint never cleans up a guessed ATA, never deletes", async () => {
  await isolate(); reset();
  let armed = false;
  const bad = () => { const d = new Uint8Array(355); d.set(s.chain.get(COLA)!.data); d[165] = 1; new DataView(d.buffer).setUint16(166, 1, true); new DataView(d.buffer).setUint16(168, 185, true); return { lamports: 1n, owner: TOKEN_2022, data: d }; };
  const [on1, off1] = patchSend("getAccountInfo", (r, a) => armed && a[0] === COLA ? { ...r, value: accountJson(bad()) } : r);
  const [on2, off2] = patchSend("getMultipleAccounts", (r, a) => armed && a[0].includes(COLA) ? { ...r, value: a[0].map((k: string) => k === COLA ? accountJson(bad()) : accountJson(s.chain.get(k))) } : r);
  const h = host({ onStep: async (e: Ev) => { if (e.kind === "transfer" && e.state === "finalized") armed = true; } } as never);
  on1(); on2(); try {
    await startSession(h, "feed", { mint: "M" }).catch((x) => x);
    const S = await sessionOf(); s.height += 400n;
    for (let i = 0; i < 3; i++) { await resumeSessions(host()); s.height += 400n; }
    assert.ok(!s.landed.includes("return"), `clean-up on a guessed ATA: ${s.landed}`); assert.ok(await store.get(S), "record deleted"); assert.ok(!(await store.get(S))?.done, "not done");
  } finally { off1(); off2(); }
  const S = await sessionOf(); await drain(S); assert.equal(s.chain.has(S), false); assert.equal(s.chain.has(await ata(S, COLA)), false, "COLA handled");
});
await check("fix10 R2k-2: an owner COLA ATA with state 7 never reaches a token instruction or the SOL-only return", async () => {
  await isolate(); reset(); s.abortAt = "return:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(), colaAta = await ata(S, COLA), ownerCola = await ata(OWNER, COLA);
  const bad = () => { const d = tokenData(COLA, OWNER, 0n); d[108] = 7; return accountJson({ lamports: rent(165), owner: TOKEN, data: d }); };
  const [on, off] = patchSend("getMultipleAccounts", (r, a) => a[0].includes(ownerCola) ? { ...r, value: a[0].map((k: string) => k === ownerCola ? bad() : accountJson(s.chain.get(k))) } : r);
  on(); try { await resumeSessions(host()); } finally { off(); }
  assert.ok(!s.landed.includes("return"), `SOL-only return: ${s.landed}`); assert.ok(s.chain.has(S) && s.chain.has(colaAta), "kept");
  await drain(S); assert.equal(s.chain.has(S), false); assert.equal(s.chain.has(colaAta), false, "COLA handled");
});
await check("fix10 R2k-3: asset moved to B + no transfer status history → resume cleans up with finished: true, reporting left", async () => {
  await isolate(); reset(); s.abortAt = "return:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(), asset = feedOf(s.chain.get(FEED)!.data).identityAsset, B = bs58.encode(new Uint8Array(32).fill(77));
  s.chain.get(asset)!.data = assetData(B);
  for (const a of (await store.get(S))!.after) if (a.kind === "transfer") s.statuses.delete(a.signature);
  s.height += 400n;
  assert.ok(s.chain.get(S)!.lamports > 0n, "the session still holds SOL");
  const out = await drain(S);
  const c = out.find((x) => x.action === "cleanup") as any;
  assert.equal(s.chain.has(S), false); assert.ok(c?.finished === true, JSON.stringify(out, (_k, v) => typeof v === "bigint" ? `${v}` : v));
  assert.ok(Array.isArray(c.left) && typeof c.burnedColaRaw === "bigint", "left / burnedColaRaw reported");
});
await check("fix11 R2l-1: a present but undecodable WSOL post-state (delegate, state 7) on the first buy is refused, never signed", async () => {
  await isolate(); reset();
  const bad = tokenData(WSOL, OWNER, 0n); bad[72] = 1; bad[108] = 7;
  let armed = true;
  void armed;
  s.simPatch = (v: any) => { if (!armed || v.accounts.length < 3) return v; armed = false; const accounts = [...v.accounts]; accounts[1] = accountJson({ lamports: rent(165), owner: TOKEN, data: bad }); return { ...v, accounts }; };
  let e; try { await startSession(host(), "feed", { mint: "M" }); } catch (x) { e = x as MimirError; } finally { s.simPatch = undefined; }
  assert.equal(e?.code, "SESSION_REFUNDED", String(e?.message)); assert.equal((e as any).cause?.code, "REVIEW_CHANGED"); assert.match(String(e?.message), /not decodable/);
  assert.ok(!s.landed.includes("buy-cola"), `signed: ${s.landed}`);
});
await check("fix11 R2l-2: recorded attached asset burned (Core account absent), session SOL > 0 → resume cleans up with finished: true", async () => {
  await isolate(); reset(); s.abortAt = "return:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(), asset = feedOf(s.chain.get(FEED)!.data).identityAsset;
  s.chain.delete(asset);
  for (const a of (await store.get(S))!.after) if (a.kind === "transfer") s.statuses.delete(a.signature);
  s.height += 400n;
  assert.ok(s.chain.get(S)!.lamports > 0n, "the session still holds SOL");
  const out = await drain(S);
  assert.equal(s.chain.has(S), false); assert.ok(out.some((x) => x.action === "cleanup" && x.finished === true), JSON.stringify(out, (_k, v) => typeof v === "bigint" ? `${v}` : v));
});
await check("fix12: resumeSession acts only on its target; another owner's record is never locked, signed or moved", async () => {
  await isolate(); reset(); s.abortAt = "return:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const A = await sessionOf(), rec = (await store.get(A))!, B = bs58.encode(new Uint8Array(32).fill(66)), other = bs58.encode(new Uint8Array(32).fill(67));
  await store.put({ ...rec, address: B, owner: other, after: [...rec.after] });
  const before = JSON.stringify({ ...(await store.get(B))!, key: 0 }), locked: string[] = [], seen: { session?: string }[] = [];
  const h = host({ store: { ...logged, lock: (a: string, fn: () => Promise<unknown>) => { locked.push(a); return logged.lock(a, fn as never); } }, onStep: async (e: Ev) => { seen.push(e as never); } } as never);
  const r = await resumeSession(h, A);
  assert.equal(r.action, "cleanup"); assert.equal(r.finished, true); assert.equal(r.owner, OWNER); assert.equal(r.kind, "feed");
  assert.ok(!locked.includes(B), `B locked: ${locked}`); assert.equal(JSON.stringify({ ...(await store.get(B))!, key: 0 }), before, "B untouched");
  assert.ok(seen.length > 0 && seen.every((e) => e.session === A), "events carry the session");
  assert.deepEqual(await resumeSession(h, "missing"), { address: "missing", action: "missing" });
  await store.delete(B);
});
await check("coord: a done record decides current chain first; its outcome comes back only as history (transfer / refund), no chain action", async () => {
  await isolate(); reset();
  const seen: { session?: string }[] = [];
  await startSession(host({ onStep: async (e: Ev) => { seen.push(e as never); } } as never), "feed", { mint: "M" });
  const S = await sessionOf(), rec = (await store.get(S))!;
  assert.equal(typeof rec.createdAt, "number", "createdAt");
  assert.ok(seen.length > 0 && seen.every((e) => e.session === S), "startSession events carry the session");
  const n = s.landed.length, t = await resumeSession(host(), S);
  assert.ok(["wait", "keep", "empty"].includes(t.action), t.action); assert.equal(t.finished, undefined); assert.equal(t.history?.action, "transfer"); assert.equal(t.history?.finished, true); assert.equal(t.history?.feed, FEED); assert.equal(s.landed.length, n, "no chain action");
  assert.equal((await resumeSessions(host())).find((x) => x.address === S)?.history?.action, "transfer");
  reset(); s.evil = "create";
  await startSession(host(), "feed", { mint: "D" }).catch((x) => x);
  s.evil = undefined;
  const R = await sessionOf(), f = await resumeSession(host(), R);
  assert.equal(f.history?.action, "refund"); assert.equal(f.history?.finished, false); assert.ok((f.history?.returnedLamports ?? 0n) > 0n);
});
const offline = () => { const original = rpc.getLatestBlockhash; rpc.getLatestBlockhash = (() => ({ send: async () => { throw new Error("offline"); } })) as typeof original; return () => { rpc.getLatestBlockhash = original; }; };
await check("coord §1.1: a failed chain read on a done record gives unknown with its error, never a replay as current state", async () => {
  await isolate(); reset();
  await startSession(host(), "feed", { mint: "M" });
  const S = await sessionOf(), back = offline();
  try { const r = await resumeSession(host(), S); assert.equal(r.action, "unknown"); assert.ok(r.error); assert.equal(r.finished, undefined); assert.equal(r.feed, undefined); assert.equal(r.history, undefined); }
  finally { back(); }
});
await check("coord §1.1: late lamports with a failing chain read give unknown, not a replayed completion", async () => {
  await isolate(); reset();
  await startSession(host(), "feed", { mint: "M" });
  const S = await sessionOf();
  s.chain.set(S, { lamports: 1_000_000n, owner: SYSTEM, data: new Uint8Array() });
  const back = offline();
  try { const r = await resumeSession(host(), S); assert.equal(r.action, "unknown"); assert.ok(r.error); assert.equal(r.finished, undefined); }
  finally { back(); }
});
await check("coord §1.2: finished true survives a failed completion() read after the persisted delivery", async () => {
  await isolate(); reset(); s.abortAt = "return:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(); s.abortAt = undefined;
  let down = false;
  const original = rpc.getLatestBlockhash;
  rpc.getLatestBlockhash = (() => down ? { send: async () => { throw new Error("offline"); } } : original()) as typeof original;
  const h = host({ store: { ...logged, put: async (r: any) => { await logged.put(r); if (r.done) down = true; } } } as never);
  try {
    const r = await resumeSession(h, S);
    assert.equal(r.action, "cleanup"); assert.equal((await store.get(S))?.outcome?.finished, true);
    assert.equal(r.finished, true); assert.equal(r.feed, FEED);
  } finally { rpc.getLatestBlockhash = original; }
});
await check("coord §1.3: a lock held by another runner returns busy, not keep", async () => {
  await isolate(); reset(); s.abortAt = "return:prepared";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(); s.abortAt = undefined;
  const r = await resumeSession(host({ store: { ...logged, lock: async () => undefined } } as never), S);
  assert.deepEqual(r, { address: S, action: "busy" });
});
await check("coord §1.3: a real refund persists its cause and amount; the history replay keeps them", async () => {
  await isolate(); reset(); s.abortAt = "fund:finalized";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(); s.abortAt = undefined; s.quoteIn = 8_000_000n;
  const first = await resumeSession(host(), S);
  assert.equal(first.action, "cleanup"); assert.equal(first.error?.code, "SESSION_REFUNDED"); assert.equal(first.finished, false); assert.ok(first.cause?.code);
  const stored = (await store.get(S))?.outcome;
  assert.deepEqual(stored?.cause, first.cause); assert.equal(stored?.returnedLamports, String(first.returnedLamports));
  const again = await resumeSession(host(), S);
  assert.equal(again.history?.action, "refund"); assert.equal(again.history?.finished, false);
  assert.deepEqual(again.history?.cause, first.cause); assert.equal(again.history?.returnedLamports, first.returnedLamports);
});
await check("R4-03: a numeric program error refunds with a string live cause code, equal to the stored one", async () => {
  await isolate(); reset(); s.abortAt = "fund:finalized";
  await assert.rejects(startSession(host(), "feed", { mint: "numeric-cause" }), /tab killed/);
  const S = await sessionOf(); s.abortAt = undefined;
  const r = await resumeSession(host({ plan: async () => { throw new MimirError(6001 as never, "program rejected", "never"); } } as never), S);
  assert.equal(r.error?.code, "SESSION_REFUNDED");
  assert.equal(typeof r.cause?.code, "string"); assert.deepEqual(r.cause, (await store.get(S))?.outcome?.cause);
});
await check("R4-06: a sign-only funding wire is sent with preflight", async () => {
  await isolate(); reset(); s.signedMode = "fee"; s.sendCfgs.length = 0;
  try { await startSession(host(), "feed", { mint: "M" }); } finally { s.signedMode = ""; }
  assert.ok(s.sendCfgs.length > 0); assert.ok(s.sendCfgs.every((c) => c.skipPreflight !== true), JSON.stringify(s.sendCfgs));
});
await check("a busy plan before the deposit is planned again silently, 3 times in all; still busy, it keeps now and names no session to resume", async () => {
  await isolate(); reset();
  const base = host() as unknown as { plan: (...a: unknown[]) => Promise<unknown> }, busy = (n: number) => { let calls = 0; return { ...base, calls: () => calls, plan: async (...a: unknown[]) => {
    calls++;
    if (n-- > 0) throw new MimirError("UNPRICEABLE", "WIF: its first price fails (StaleSourceActivity). Choose other pools. Nothing was sent.", "now");
    return base.plan(...a);
  } }; };
  assert.equal((await startSession(busy(1) as never, "feed", { mint: "M" })).state, "ready");
  reset();
  const always = busy(99), funds = s.fundCalls, stored = (await store.list()).length;
  const e = await startSession(always as never, "feed", { mint: "M" }).then(() => null, (x: SessionError) => x);
  assert.deepEqual([e?.code, e?.retry, e?.session, /resume/i.test(e?.hint ?? ""), always.calls(), s.fundCalls - funds, (await store.list()).length - stored],
    ["UNPRICEABLE", "now", undefined, false, 3, 0, 0]);
});
const reduced = "reduced security: native fallback to spot";
const sessionApproval = { maxRefreshFeeLamports: 0n, reducedSecurity: false };
/** A session preview, of a feed or of an index, fills `sessionApproval.selection` as it is (types only). */
const approvedFromPreview = async (m: Mimir) => {
  const feed = await m.createFeed({ mint: "M", via: "session", dryRun: true }), index = await m.createIndex({ ticker: "PAIR", components: { WIF: 1 }, via: "session", dryRun: true });
  const terms = (p: { maxRefreshFeeLamports?: bigint; tariffColaRaw: bigint }) => ({ maxRefreshFeeLamports: p.maxRefreshFeeLamports ?? 0n, reducedSecurity: false, tariffColaRaw: p.tariffColaRaw });
  await m.createFeed({ mint: "M", via: "session", sessionApproval: { ...terms(feed), selection: feed } });
  await m.createIndex({ ticker: "PAIR", components: { WIF: 1 }, via: "session", sessionApproval: { ...terms(index), selection: index } });
};
void approvedFromPreview;
await check("session preview terms are checked before the first payment", async () => {
  await isolate(); reset(); const before = s.fundCalls;
  for (const price of [{ cap: 7n, step: 7n, warnings: [] }, { cap: 0n, step: 0n, warnings: [reduced] }])
    await assert.rejects(startSession(host({}, price), "feed", { mint: "M", sessionApproval }), (e: MimirError) => e.code === "REVIEW_CHANGED" && /review/i.test(e.message));
  assert.equal(s.fundCalls, before); assert.deepEqual(s.landed, []);
});
for (const change of ["replan", "retry", "merged", "autoSpot"]) await check(`session refuses ${change} drift before another payment or signature`, async () => {
  await isolate(); reset(); const before = s.fundCalls, price = { cap: 0n, step: 0n, warnings: [] as string[] };
  if (change === "retry") s.unpriceable = 1;
  const h = host({ unpriceableWaitMs: 1, onStep: (e) => {
    if (change === "replan" && e.kind === "fund" && e.state === "finalized") { price.cap = 7n; s.quoteIn = 8_000_000n; }
    if (e.state === "waiting") price.cap = 7n;
    if (e.kind === "create+price" && e.state === "prepared") {
      if (change === "merged") price.step = 7n;
      if (change === "autoSpot") price.warnings.push(reduced);
    }
  } }, price);
  const e = await startSession(h, "feed", { mint: "M" }).catch((x) => x);
  assert.equal(e.code, "SESSION_REFUNDED"); assert.equal(e.cause.code, "REVIEW_CHANGED");
  assert.equal(s.fundCalls - before, 1); assert.deepEqual(s.landed, change === "replan" ? ["return"] : ["buy-cola", "return"]);
});
await check("approved fee and reduced security survive one payment and a reload", async () => {
  await isolate(); reset(); const before = s.fundCalls;
  s.abortAt = "fund:finalized";
  await assert.rejects(startSession(host(), "feed", { mint: "M", sessionApproval: { maxRefreshFeeLamports: 7n, reducedSecurity: true } }), /tab killed/);
  const address = await sessionOf(), rec = (await store.get(address))!;
  assert.doesNotThrow(() => JSON.stringify(rec));
  assert.equal((await resumeSession(host({}, { cap: 7n, step: 7n, warnings: [reduced] }), address)).finished, true);
  assert.equal(s.fundCalls - before, 1); assert.deepEqual(s.landed, ["buy-cola", "create+price", "transfer", "return"]);
});
await check("Finding 3: tariff increase rejected before funding when preview pins tariffColaRaw", async () => {
  await isolate(); reset(); const before = s.fundCalls;
  await assert.rejects(startSession(host({}, { tariff: TARIFF + 1n }), "feed", { mint: "M", sessionApproval: { maxRefreshFeeLamports: 0n, reducedSecurity: false, tariffColaRaw: TARIFF } }),
    (e: MimirError) => e.code === "REVIEW_CHANGED" && /tariff/i.test(e.message));
  assert.equal(s.fundCalls, before); assert.deepEqual(s.landed, []);
});
for (const live of [true, false]) await check(`Finding 3: tariff or COLA-price increase inside FEE_BUFFER never spends silently (live=${live})`, async () => {
  for (const kind of ["tariff", "colaPrice"] as const) {
    await isolate(); reset(); const before = s.fundCalls;
    const bump = () => { if (kind === "tariff") s.tariff = TARIFF + 50_000n; else { s.quoteIn = 6_200_000n; s.buyInputLamports = 6_200_000n; } };
    let res: { error?: MimirError; cause?: { code: string } };
    if (live) {
      const e = await startSession(host({ onStep: (ev) => { if (ev.kind === "fund" && ev.state === "finalized") bump(); } }), "feed", { mint: "M" }).catch((x) => x);
      res = { error: e, cause: e.cause };
    } else {
      s.abortAt = "fund:finalized";
      await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
      const S = await sessionOf(); bump();
      res = await resumeSession(host(), S);
    }
    const S = await sessionOf();
    assert.equal(res.error?.code, "SESSION_REFUNDED", `${kind}/live=${live}: ${res.error?.message}`);
    assert.equal(res.cause?.code, "REVIEW_CHANGED", `${kind}/live=${live}`);
    assert.equal((await store.get(S))?.colaCap, "6300000", `${kind}/live=${live}: colaCap never silently raised`);
    assert.equal(s.fundCalls - before, 1, `${kind}/live=${live}: no extra prompt`);
    assert.deepEqual(s.landed, ["return"], `${kind}/live=${live}: buy-cola never signed`);
    assert.equal(s.chain.has(S), false);
    await resetDials();
  }
});
await check("Finding 3: resume with large COLA jump refunds without mutating stored colaCap", async () => {
  await isolate(); reset(); s.abortAt = "fund:finalized";
  await assert.rejects(startSession(host(), "feed", { mint: "M" }), /tab killed/);
  const S = await sessionOf(); s.quoteIn = 8_000_000n;
  const r = await resumeSession(host(), S);
  assert.equal(r.error?.code, "SESSION_REFUNDED");
  assert.equal(r.cause?.code, "SESSION_UNAVAILABLE");
  assert.equal((await store.get(S))?.colaCap, "6300000", "resume never overwrites colaCap");
  assert.equal(s.chain.has(S), false);
});
await check("a pre-sign simulation answering AccountInUse or BlockhashNotFound once is simulated again before any refund; lasting, the session refunds as before", async () => {
  for (const err of ["AccountInUse", "BlockhashNotFound"]) {
    await isolate(); reset();
    let n = 1;
    s.simPatch = (v: any) => v.accounts.length >= 3 && n-- > 0 ? { err, accounts: null } : v;
    const r = await startSession(host(), "feed", { mint: "M" }).finally(() => { s.simPatch = undefined; });
    assert.deepEqual([r.state, s.landed], ["ready", ["buy-cola", "create+price", "transfer", "return"]], err);
  }
  await isolate(); reset();
  const from = s.events.length;
  s.simPatch = (v: any) => v.accounts.length >= 3 && !s.events.slice(from).includes("return:prepared") ? { err: "AccountInUse", accounts: null } : v;
  const e = await startSession(host(), "feed", { mint: "M" }).then(() => null, (x: MimirError) => x).finally(() => { s.simPatch = undefined; });
  assert.deepEqual([e?.code, (e as any)?.cause?.code, s.landed], ["SESSION_REFUNDED", "REVIEW_CHANGED", ["return"]]);
});
assert.equal(failed, 0, `${failed} R2 checks failed`);

// A plan without a first-price verdict (the session address holds no SOL yet) is made again for the session address, the owner's wallet
// only paying the simulation and lending the deposit, before any deposit: a refusal there stops the run with nothing funded or stored;
// the checked plan (here a spot fallback) sets the approval and the deposit; an approval it exceeds goes back to review unfunded.
{
  type Sim = { payer: string; lamports: bigint };
  const base = host({}, { cap: 7n, step: 7n, warnings: [] }) as unknown as { plan: (rec: { address: string }) => Promise<{ warnings: string[] }> }, planned: { address: string; simulation?: Sim }[] = [];
  const judged = (checked: (plan: { warnings: string[] }) => object) => ({ ...base, plan: async (rec: { address: string }, extra: { simulation?: Sim }) => {
    planned.push({ address: rec.address, ...(extra.simulation ? { simulation: extra.simulation } : {}) });
    const plan = await base.plan(rec);
    return extra.simulation || s.chain.has(rec.address) ? checked(plan) : { ...plan, unchecked: "WIF: its payer has no SOL to simulate it" };
  } });
  const sessionOnly = () => planned.every((p) => p.address === planned[0]!.address && p.address !== OWNER);
  reset(); planned.length = 0;
  let funds = s.fundCalls;
  await assert.rejects(startSession(judged(() => { throw new MimirError("UNPRICEABLE", "WIF · Orca pool abcd…wxyz: pool paused. Choose other pools. Nothing was sent.", "never"); }) as never, "feed", { mint: "M" }),
    (e: MimirError) => e.code === "UNPRICEABLE" && /pool paused/.test(e.message));
  assert.deepEqual([planned.length, sessionOnly(), planned[1]?.simulation?.payer, (planned[1]?.simulation?.lamports ?? 0n) > 0n, s.fundCalls - funds, s.landed, await store.get(planned[0]!.address)],
    [2, true, OWNER, true, 0, [], undefined]);
  const spot = (plan: { warnings: string[] }) => ({ ...plan, warnings: [...plan.warnings, "reduced security: WIF of Orca cannot publish a Fresh native first price; spot instead"] });
  reset(); planned.length = 0; funds = s.fundCalls;
  const done = await startSession(judged(spot) as never, "feed", { mint: "M" });
  assert.deepEqual([done.state, s.landed, s.fundCalls - funds, sessionOnly(), (await store.get(planned[0]!.address))?.sessionApproval?.reducedSecurity],
    ["ready", ["buy-cola", "create+price", "transfer", "return"], 1, true, true]);
  reset(); planned.length = 0; funds = s.fundCalls;
  await assert.rejects(startSession(judged(spot) as never, "feed", { mint: "M", sessionApproval: { maxRefreshFeeLamports: 7n, reducedSecurity: false, tariffColaRaw: TARIFF } }),
    (e: MimirError) => e.code === "REVIEW_CHANGED" && /reduced security/.test(e.message));
  assert.deepEqual([s.fundCalls - funds, s.landed, await store.get(planned[0]!.address)], [0, [], undefined]);
  // The deposit prompt shows the checked plan's warnings, once each.
  const missing = "first price not checked before payment: WIF: its simulation returned no account", prompts: unknown[] = [];
  const warned = { ...judged((plan) => ({ ...plan, warnings: [...plan.warnings, missing, "totalLamports excludes the ticker tariff (tariffCola); the buy-cola review shows its SOL amount", missing] })),
    onStep: async (e: { kind: string; state: string; warnings?: string[] }) => { if (e.kind === "fund" && e.state === "prepared") prompts.push(e.warnings); } };
  reset(); planned.length = 0;
  assert.deepEqual([(await startSession(warned as never, "feed", { mint: "M" })).state, prompts], ["ready", [[missing]]]);
  // A checked plan that selects other pools or recipes goes back to review, unfunded; a fallback to spot is approved apart.
  const selecting = (checked: object, warnings: string[] = []) => ({ ...base, plan: async (rec: { address: string }, extra: { simulation?: Sim }) => {
    planned.push({ address: rec.address });
    const plan = { ...await base.plan(rec), args: { pools: ["P1"], recipe: ["native-bounded"] } };
    return extra.simulation || s.chain.has(rec.address) ? { ...plan, args: { ...plan.args, ...checked }, warnings: [...plan.warnings, ...warnings] } : { ...plan, unchecked: "WIF: its payer has no SOL to simulate it" };
  } });
  for (const [checked, words] of [[{ pools: ["P2"] }, "pools P2 instead of P1"], [{ recipe: ["current-point"] }, "recipes current-point instead of native-bounded"]] as const) {
    reset(); planned.length = 0; funds = s.fundCalls;
    await assert.rejects(startSession(selecting(checked) as never, "feed", { mint: "M" }), (e: MimirError) => e.code === "REVIEW_CHANGED" && e.message.includes(`the plan selects ${words}; nothing was funded`));
    assert.deepEqual([s.fundCalls - funds, s.landed, await store.get(planned[0]!.address)], [0, [], undefined], words);
  }
  reset(); planned.length = 0;
  assert.equal((await startSession(selecting({ recipe: ["default"] }, ["reduced security: WIF of Orca cannot publish a Fresh native first price; spot instead"]) as never, "feed", { mint: "M" })).state, "ready");
  // The session acts on the selection its preview showed, passed back with its terms: a run whose checked plan selects another stops before the
  // deposit; one whose checked plan selects what was shown passes, whatever its first plan selected; after the deposit, another selection refunds.
  const spotWords = "reduced security: WIF of Orca cannot publish a Fresh native first price; spot instead";
  /** Plans selecting each of `choices` in turn (the last one after), unchecked before the session address can pay its simulation. */
  const choosing = (choices: readonly (readonly [string, string, boolean?])[], kind: "feed" | "index" = "feed") => { let at = 0; return { ...base, plan: async (rec: { address: string }, extra: { simulation?: Sim }) => {
    const [pool, recipe, spot] = choices[Math.min(at++, choices.length - 1)]!, plan = await base.plan(rec);
    const chosen = { ...plan, ...kind === "feed" ? { args: { pools: [pool], recipe: [recipe] } } : { components: [{ feed: pool }] }, warnings: [...plan.warnings, ...spot ? [spotWords] : []] };
    return extra.simulation || s.chain.has(rec.address) ? chosen : { ...chosen, unchecked: "WIF: its payer has no SOL to simulate it" };
  } }; };
  const approved = (selection: unknown, reducedSecurity = false) => ({ mint: "M", sessionApproval: { maxRefreshFeeLamports: 7n, reducedSecurity, tariffColaRaw: TARIFF, selection } });
  const A = ["A", "native-bounded"] as const, B = ["B", "native-bounded"] as const;
  reset(); funds = s.fundCalls;
  const previewA = await previewSession(choosing([A, A]) as never, "feed", { mint: "M" });
  await assert.rejects(startSession(choosing([B, B]) as never, "feed", approved(previewA) as never),
    (e: MimirError) => e.code === "REVIEW_CHANGED" && e.message.includes("the plan selects pools B instead of A; nothing was funded"));
  assert.deepEqual([s.fundCalls - funds, s.landed], [0, []]);
  // A plan that does not list its steps is compared all the same.
  const stepless = (h: { plan: (...a: never[]) => Promise<object> }) => ({ ...h, plan: async (...a: never[]) => ({ ...await h.plan(...a), steps: undefined }) });
  reset(); funds = s.fundCalls;
  await assert.rejects(startSession(stepless(choosing([B, B])) as never, "feed", approved(previewA) as never), (e: MimirError) => e.code === "REVIEW_CHANGED");
  assert.equal(s.fundCalls - funds, 0);
  reset();
  const previewB = await previewSession(choosing([B]) as never, "feed", { mint: "M" });
  assert.equal((await startSession(choosing([A, B]) as never, "feed", approved(previewB) as never)).state, "ready");
  reset(); funds = s.fundCalls;
  const moved = await startSession(choosing([A, A, B]) as never, "feed", approved(previewA) as never).catch((x) => x);
  assert.deepEqual([moved.code, moved.cause?.code, s.fundCalls - funds, s.landed], ["SESSION_REFUNDED", "REVIEW_CHANGED", 1, ["return"]]);
  // The shown recipe's own fallback to spot passes once approved; a shown spot selection does not turn into another recipe.
  reset();
  assert.equal((await startSession(choosing([A, A, ["A", "default", true]]) as never, "feed", approved(previewA, true) as never)).state, "ready");
  reset();
  const previewSpot = await previewSession(choosing([["A", "default", true]]) as never, "feed", { mint: "M" });
  await assert.rejects(startSession(choosing([A]) as never, "feed", approved(previewSpot, true) as never),
    (e: MimirError) => e.code === "REVIEW_CHANGED" && e.message.includes("the plan selects recipes native-bounded instead of default"));
  // An index's components are its selection.
  reset();
  const previewIndex = await previewSession(choosing([A], "index") as never, "index", { mint: "M" });
  await assert.rejects(startSession(choosing([B], "index") as never, "index", approved(previewIndex) as never),
    (e: MimirError) => e.code === "REVIEW_CHANGED" && e.message.includes("the plan selects components B instead of A"));
  for (const r of await store.list()) await store.delete(r.address);
}
// A step signed by the session, then refused PLAN_STALE (retry now) by the facade's signed simulation, was never sent: it is rebuilt
// (the purchase too, with a landed purchase as `after`), a bounded number of times; past the bound the session refunds, so no SOL or
// bought COLA waits in it without the runner acting.
for (const [kind, stale, landedKinds, code] of [["create+price", 1, ["buy-cola", "create+price", "transfer", "return"], null], ["create+price", 99, ["buy-cola", "return"], "SESSION_REFUNDED"],
  ["buy-cola", 1, ["buy-cola", "create+price", "transfer", "return"], null]] as const) {
  reset();
  let left: number = stale;
  const base = host({}, { cap: 7n, step: 7n, warnings: [] }) as unknown as { create: (...a: unknown[]) => Promise<unknown> };
  const flaky = { ...base, create: (rec: unknown, plan: unknown, sign: (step: { kind: string }) => Promise<Uint8Array>, onStep: unknown, after: unknown) =>
    base.create(rec, plan, async (step: { kind: string }) => {
      const wire = await sign(step);
      if (step.kind === kind && left-- > 0) throw new MimirError("PLAN_STALE", `${kind}: the signed transaction no longer simulates; nothing was sent`, "now");
      return wire;
    }, onStep, after) };
  const out = await startSession(flaky as never, "feed", { mint: "M" }).then(() => null, (e: MimirError) => e.code);
  const S = await sessionOf();
  assert.deepEqual([out, s.landed, s.chain.has(S), tokensOf(S)], [code, landedKinds, false, 0], `${kind} stale ${stale}`);
  for (const r of await store.list()) await store.delete(r.address);
}
// An index component refused before the deposit keeps its code, component and cause; refused after it, the refund's cause keeps them too, with
// the refusal's own diagnostic once, stored as well; an app reads them through the public types, live, resumed and stored alike.
{
  reset();
  const child = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", refusal = () => new MimirError("COMPOSITE_CHILD_MULTI_ROW",
    `CCC: feed ${child} cannot be read as a snapshot: it is not active`, "never", { cause: "it is not active", components: [child] });
  const base = host({}, { cap: 7n, step: 7n, warnings: [] }) as unknown as { create: (...a: unknown[]) => Promise<unknown> };
  await assert.rejects(startSession({ ...base, plan: async () => { throw refusal(); } } as never, "index", { ticker: "IDX", components: [] }),
    (e: MimirError) => e.code === "COMPOSITE_CHILD_MULTI_ROW" && JSON.stringify(e.components) === JSON.stringify([child]) && e.cause === "it is not active");
  const late = { ...base, create: () => Promise.reject(refusal()) };
  const e = await startSession(late as never, "feed", { mint: "M" }).then(() => null, (x: SessionError) => x);
  assert.deepEqual([e?.code, e?.cause?.code, e?.cause?.components, e?.cause?.detail], ["SESSION_REFUNDED", "COMPOSITE_CHILD_MULTI_ROW", [child], "it is not active"]);
  const stored: SessionCause | undefined = (await store.get(await sessionOf()))?.outcome?.cause;
  assert.deepEqual(stored, e?.cause);
  const resumed: Awaited<ReturnType<Mimir["resumeSession"]>> = await resumeSession(host(), await sessionOf()), again = resumed.cause ?? resumed.history?.cause;
  assert.deepEqual([again?.code, again?.components, again?.pools, again?.size, again?.rows, again?.detail], ["COMPOSITE_CHILD_MULTI_ROW", [child], undefined, undefined, undefined, "it is not active"]);
  for (const r of await store.list()) await store.delete(r.address);
  // A size refusal keeps its measured size and the pool to remove; a refused mix keeps its rows.
  const size = { keys: 69, bytes: null, maxKeys: 64, maxBytes: 4096 }, rows = [{ index: 1, pool: "P2", recipe: "current-point", shareBps: 5000 }];
  for (const [code, named] of [["TRANSACTION_TOO_LARGE", { pools: ["P2"], size }], ["CLASSIC_BOUNDED_WEIGHT_INSUFFICIENT", { rows }]] as const) {
    reset();
    const refused = { ...base, create: () => Promise.reject(new MimirError(code, "refused", "never", named)) };
    const f = await startSession(refused as never, "feed", { mint: "M" }).then(() => null, (x: SessionError) => x);
    assert.deepEqual([f?.code, f?.cause, f?.cause?.pools, f?.cause?.size, f?.cause?.rows], ["SESSION_REFUNDED", { code, message: "refused", ...named },
      "pools" in named ? named.pools : undefined, "size" in named ? named.size : undefined, "rows" in named ? named.rows : undefined]);
    assert.deepEqual((await store.get(await sessionOf()))?.outcome?.cause, f?.cause);
    for (const r of await store.list()) await store.delete(r.address);
  }
}
// The session alone owns its three rebuilds: an UNPRICEABLE that answers `now` is one of them, never a pool wait; then the session refunds.
{
  reset(); s.unpriceable = 99; s.unpriceableRetry = "now";
  const seen: Ev[] = [];
  const e = await startSession(fast({ onStep: async (x: Ev) => { seen.push(x); } }), "feed", { mint: "M" }).catch((x) => x);
  s.unpriceable = 0; s.unpriceableRetry = "never";
  assert.deepEqual([e.code, e.cause?.code, seen.filter((x) => x.state === "waiting").length, seen.filter((x) => x.kind === "create+price" && x.state === "prepared").length, s.landed],
    ["SESSION_REFUNDED", "UNPRICEABLE", 0, 4, ["buy-cola", "return"]]);
  for (const r of await store.list()) await store.delete(r.address);
}
// A temporary failure after the buy (the signed simulation not answered; nothing sent) is rebuilt after a pause within the same three;
// past them the run stops PENDING with its session, which keeps its SOL and bought COLA, and resumeSessions() finishes it.
for (const times of [1, 99]) {
  reset();
  let left = times;
  const base = fast() as unknown as { create: (...a: unknown[]) => Promise<unknown> };
  const flaky = { ...base, create: (rec: unknown, plan: unknown, sign: (step: { kind: string }) => Promise<Uint8Array>, onStep: unknown, after: unknown) =>
    base.create(rec, plan, async (step: { kind: string }) => {
      const wire = await sign(step);
      if (step.kind === "create+price" && left-- > 0) throw new MimirError("RPC", "create+price: signed simulation unavailable. This step was not sent.", "later");
      return wire;
    }, onStep, after) };
  const e = await startSession(flaky as never, "feed", { mint: "M" }).then(() => null, (x: MimirError & { session?: string }) => x);
  const S = await sessionOf();
  if (times === 1) assert.deepEqual([e, s.landed], [null, ["buy-cola", "create+price", "transfer", "return"]]);
  else {
    assert.deepEqual([e?.code, e?.retry, e?.session, s.landed, !!(await store.get(S))?.done, tokensOf(S) > 0, left], ["PENDING", "later", S, ["buy-cola"], false, true, 95]);
    await resumeSessions(fast());
    assert.deepEqual([s.landed, s.chain.has(S), tokensOf(S)], [["buy-cola", "create+price", "transfer", "return"], false, 0]);
  }
  for (const r of await store.list()) await store.delete(r.address);
}
console.log("sessionFlow ok");

// Preview plans once; only start repeats with the exact deposit loan.
reset();
const { MIMIR_BETA_TRANSACTION_V1_MIN_PRIORITY_FEE_LAMPORTS: PRIORITY, compileMimirBetaTransactionV1: compileV1 } = await import("../src/beta/transactionV1.ts?real" as string) as typeof import("../src/beta/transactionV1.js");
const signer = () => bs58.encode(globalThis.crypto.getRandomValues(new Uint8Array(32)));
const threeSigners = await compileV1({ feePayer: OWNER as never, recentBlockhash: SYSTEM, lastValidBlockHeight: 0n,
  instructions: [{ programAddress: SYSTEM as never, accounts: [OWNER, signer(), signer()].map((address) => ({ address: address as never, isSigner: true, isWritable: true })), data: new Uint8Array() }] });
const simulationFee = BigInt(threeSigners.requiredSigners.length) * 5_000n + threeSigners.config.priorityFeeLamports!;
for (const balance of [2_000_000_000n, 100_000_000n, 0n]) {
  s.chain.get(OWNER)!.lamports = balance;
  const base = host() as unknown as import("../src/session/run.js").SessionHost, extras: object[] = [];
  await previewSession({ ...base, plan: async (rec, extra) => { extras.push(extra); return base.plan(rec, extra); } }, 'feed', { mint: 'M' });
  const available = balance - rent(0) - 15_000n - PRIORITY;
  assert.deepEqual(extras, [available > 0n ? { simulation: { payer: OWNER, lamports: available < 1_000_000_000n ? available : 1_000_000_000n } } : {}]);
  const loan = (extras[0] as { simulation?: { lamports: bigint } }).simulation?.lamports;
  if (loan !== undefined) assert.ok(balance - loan - simulationFee >= rent(0), "the owner stays rent-exempt after lending and paying a three-signer simulation");
}
{
  const base = host() as unknown as import("../src/session/run.js").SessionHost, extras: object[] = [];
  await previewSession({ ...base, wallet: undefined, plan: async (rec, extra) => { extras.push(extra); return base.plan(rec, extra); } }, 'feed', {});
  assert.deepEqual(extras, [{}]);
}
reset();
{
  const base = host() as unknown as import("../src/session/run.js").SessionHost, extras: object[] = [];
  let first: { kind: string; feed?: string; lamports?: bigint } | undefined;
  await startSession({ ...base, plan: async (rec, extra) => { extras.push(extra); return { ...await base.plan(rec, extra), unchecked: 'simulation' in extra ? undefined : 'no simulation' }; },
    onStep: e => { first ??= e; } }, 'feed', { mint: 'M' });
  assert.deepEqual(extras[0], {});
  assert.deepEqual(extras[1], { simulation: { payer: OWNER, lamports: first!.lamports } });
  assert.equal(first!.kind, 'fund');
  assert.equal(first!.feed, FEED);
}
