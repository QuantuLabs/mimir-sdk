// Session rules: §4 deposit terms, §5 decision table row by row, §3.1 clean-up matrix, §6 post-state invariants.
import assert from "node:assert/strict";
import bs58 from "bs58";
import { brokenInvariant, cleanupActions, decide, decodeTokenAccount, deposit, firstTransferLamports, type GuardInput, type TokenAccount } from "../src/session/rules.js";
import { MimirError } from "../src/easy/error.js";

// §4, the spec example terms (28/10 prices): 15,750,460 + 1,488,440 + 650,240 + 6,277,150 + 9,100,590 + 10,000 + 500,000.
const d = deposit({ planLamports: 15_750_460n, tokenAccountRent: 1_488_440n, rentMin0: 650_240n, colaIn: 5_978_238n, firstTransfer: 9_100_590n });
assert.equal(d.colaCap, 6_277_150n, "colaIn × 1.05, rounded up");
assert.equal(d.lamports, 33_800_000n, "33,776,880 rounded up to 0.0001 SOL");
assert.equal(typeof d.lamports, "bigint");
assert.throws(() => deposit({ planLamports: 1_000_000_000n, tokenAccountRent: 0n, rentMin0: 0n, colaIn: 0n, firstTransfer: 0n }), (e: MimirError) => e.code === "SESSION_UNAVAILABLE");
const rent = (n: bigint) => (128n + n) * 5_080n;
assert.equal(firstTransferLamports(rent), rent(357n) + 1_500_000n + rent(748n) + rent(32n) + 15_000n, "a 250 B link, agent, claim, fees");
assert.ok(firstTransferLamports(rent) >= 7_830_590n, "covers the measured first transfer");

// §5, in order.
const base = { feed: null, pending: false, lamports: 0n, tokenAccounts: 0, height: 100n, heights: [90n] };
const feed = (priced: boolean, attached = false) => ({ creatorIsSession: true, priced, attached });
assert.equal(decide({ ...base, lamports: 5n, feed: feed(false) }), "price", "F2: an unpriced own feed gets its first price before the transfer");
assert.equal(decide({ ...base, lamports: 5n, feed: feed(true) }), "transfer");
assert.equal(decide({ ...base, lamports: 5n, feed: feed(true, true) }), "cleanup", "NFT attached → clean-up");
assert.equal(decide({ ...base, lamports: 5n, pending: true }), "wait", "a signed CREATE within its LVBH: wait, never return SOL");
assert.equal(decide({ ...base, lamports: 5n, feed: feed(true), pending: true }), "wait");
assert.equal(decide({ ...base, lamports: 5n }), "replan", "no feed, lamports: re-plan");
assert.equal(decide({ ...base, heights: [100n] }), "wait", "0 lamports, fund before its deadline: wait");
assert.equal(decide({ ...base, heights: [90n, 120n] }), "wait", "every stored height must be past");
assert.equal(decide(base), "empty", "0 lamports, past every height: nothing to do, the key stays");
assert.equal(decide({ ...base, pending: true }), "wait", "an unresolved funding attempt is never deleted");
assert.equal(decide({ ...base, pending: true, lamports: 5n }), "wait", "nor replanned or refunded while it may still land");
assert.equal(decide({ ...base, tokenAccounts: 1 }), "keep", "a token account left: never delete");
assert.equal(decide({ ...base, feed: feed(true) }), "keep", "a priced feed on an empty session: keep (needs SOL for the transfer)");
assert.equal(decide({ ...base, feed: feed(true, true) }), "empty", "transferred and empty: the key stays");

// §3.1 matrix.
const S = bs58.encode(new Uint8Array(32).fill(7)), COLA = "CoLAyH8CRuBLyr2BRDozka3dJ5XH97BSa6WpZL9NAqWL", WSOL = "So11111111111111111111111111111111111111112", X = "Xmint111111111111111111111111111111111111111";
const acct = (address: string, mint: string, amount: bigint, extra: Partial<TokenAccount> = {}): TokenAccount =>
  ({ address, mint, owner: S, amount, native: mint === WSOL, frozen: false, delegate: false, closeAuthority: false, lamports: 2_039_280n, ...extra });
const c = (accounts: TokenAccount[], ownerAta: Record<string, { address: string; exists: boolean; frozen: boolean }>) =>
  cleanupActions({ accounts, ownerAta, colaMint: COLA, rate: { lamports: 6_000_000n, raw: 1_000_000_000n }, tokenAccountRent: 2_039_280n }).map((a) => a.do);
const ata = (exists: boolean, frozen = false) => ({ address: "OwnerAta1111111111111111111111111111111111", exists, frozen });
assert.deepEqual(c([acct("w", WSOL, 5n)], {}), ["close"], "WSOL: close → owner");
assert.deepEqual(c([acct("e", COLA, 0n)], { [COLA]: ata(false) }), ["close"], "empty: close");
assert.deepEqual(c([acct("k", COLA, 10_000_000n)], { [COLA]: ata(true) }), ["send"], "crumb with an owner ATA: send + close");
assert.deepEqual(c([acct("k", COLA, 10_000_000n)], { [COLA]: ata(false) }), ["burn"], "crumb without an owner ATA (worth 60,000 < rent): burn + close");
assert.deepEqual(c([acct("k", COLA, 1_000_000_000n)], { [COLA]: ata(false) }), ["open+send"], "full refund without an owner ATA: open + send + close");
assert.deepEqual(cleanupActions({ accounts: [acct("k", COLA, 10_000_000n)], ownerAta: { [COLA]: ata(false) }, colaMint: COLA, tokenAccountRent: 2_039_280n }).map((a) => a.do), ["open+send"], "H1: no known rate: never burn, return it");
assert.deepEqual(c([acct("x", X, 7n)], { [X]: ata(false) }), ["leave"], "a foreign mint without an owner ATA: left");
assert.deepEqual(c([acct("x", X, 7n)], { [X]: ata(true) }), ["send"], "a foreign mint with an owner ATA: sent");
assert.deepEqual(c([acct("k", COLA, 1n)], { [COLA]: ata(true, true) }), ["leave"], "a frozen owner account: the token is left, SOL still goes");
assert.deepEqual(c([acct("k", COLA, 1n, { frozen: true })], { [COLA]: ata(true) }), ["leave"]);

// SPL layout.
const data = new Uint8Array(165), v = new DataView(data.buffer);
data.set(bs58.decode(COLA), 0); data.set(bs58.decode(S), 32); v.setBigUint64(64, 42n, true); data[108] = 1;
const t = decodeTokenAccount("a", data, 1n, bs58.encode)!;
assert.deepEqual([t.mint, t.owner, t.amount, t.delegate, t.closeAuthority, t.frozen, t.native], [COLA, S, 42n, false, false, false, false]);
v.setUint32(72, 1, true); v.setUint32(129, 1, true); data[108] = 2;
const t2 = decodeTokenAccount("a", data, 1n, bs58.encode)!;
assert.deepEqual([t2.delegate, t2.closeAuthority, t2.frozen], [true, true, true]);
assert.equal(decodeTokenAccount("a", new Uint8Array(82), 1n, bs58.encode), null);

// §6 invariant matrix.
const SYSTEM = "11111111111111111111111111111111";
const ok: GuardInput = { step: "buy-cola", sessionAddress: S, session: { lamports: 20_000_000n, owner: SYSTEM, dataLength: 0 }, sessionBefore: { lamports: 30_000_000n, owner: SYSTEM, dataLength: 0 },
  tokens: [acct("w", WSOL, 0n), acct("k", COLA, 1_000n)], tokensBefore: [null, null], mints: [WSOL, COLA], reserve: 10_000_000n, bound: 10_000_000n,
  signers: [S], allowedSigners: [S], colaGained: { gained: 1_000n, shortfall: 1_000n } };
assert.equal(brokenInvariant(ok), null);
const broke = (g: Partial<GuardInput>, re: RegExp) => assert.match(brokenInvariant({ ...ok, ...g }) ?? "none", re);
broke({ tokens: [acct("w", WSOL, 0n), acct("k", COLA, 1_000n, { delegate: true })] }, /delegate/);
broke({ tokens: [acct("w", WSOL, 0n, { delegate: true }), acct("k", COLA, 1_000n)] }, /delegate/);
broke({ tokens: [acct("w", WSOL, 0n), acct("k", COLA, 1_000n, { closeAuthority: true })] }, /close authority/);
broke({ tokens: [acct("w", WSOL, 0n), acct("k", COLA, 1_000n, { owner: X })] }, /changed owner/);
broke({ tokens: [acct("w", X, 0n), acct("k", COLA, 1_000n)] }, /another mint/);
broke({ session: { lamports: 20_000_000n, owner: "Evil111111111111111111111111111111111111111", dataLength: 0 } }, /plain System/);
broke({ session: { lamports: 20_000_000n, owner: SYSTEM, dataLength: 8 } }, /plain System/);
broke({ session: { lamports: 19_000_000n, owner: SYSTEM, dataLength: 0 } }, /debit 11000000 above/);
broke({ session: { lamports: 20_000_000n, owner: SYSTEM, dataLength: 0 }, reserve: 25_000_000n }, /under its reserve/);
broke({ colaGained: { gained: 999n, shortfall: 1_000n } }, /under the shortfall/);
broke({ signers: [S, X] }, /signer outside/);
broke({ tokens: [null, acct("k", COLA, 1_000n)], tokensBefore: [acct("w", WSOL, 0n), null] }, /was closed/);
assert.equal(brokenInvariant({ ...ok, step: "create+price", colaGained: undefined as never, tokens: [acct("w", WSOL, 0n), null], tokensBefore: [acct("w", WSOL, 0n), acct("k", COLA, 0n)] }), null, "a CREATE may close the burned COLA account");
const tr: GuardInput = { ...ok, step: "transfer", colaGained: undefined as never, allowedSigners: [S, "Asset11111111111111111111111111111111111111"], signers: [S, "Asset11111111111111111111111111111111111111"],
  asset: { asset: "Asset11111111111111111111111111111111111111", owner: "Owner11111111111111111111111111111111111111", coreOwner: "Owner11111111111111111111111111111111111111", identityAsset: "Asset11111111111111111111111111111111111111" } };
delete (tr as { colaGained?: unknown }).colaGained;
assert.equal(brokenInvariant(tr), null);
assert.match(brokenInvariant({ ...tr, asset: { ...tr.asset!, coreOwner: X } })!, /not the owner's/, "a stranger as Core owner");
assert.match(brokenInvariant({ ...tr, asset: { ...tr.asset!, identityAsset: X } })!, /not the owner's/);
const ret: GuardInput = { ...ok, step: "return", session: null, bound: 30_000_000n, reserve: 0n };
assert.equal(brokenInvariant(ret), null, "return: the session ends at 0");
assert.match(brokenInvariant({ ...ret, session: { lamports: 1n, owner: SYSTEM, dataLength: 0 } })!, /keeps lamports/);
// Lock: a second run on the same session skips it (two tabs run once).
const { memorySessionStore } = await import("../src/session/store.js");
const st = memorySessionStore();
let inner: unknown = "unset";
assert.equal(await st.lock("A", async () => { inner = await st.lock("A", async () => "second"); return "first"; }), "first");
assert.equal(inner, undefined, "the second holder skips");
assert.equal(await st.lock("A", async () => "again"), "again", "released after the run");
console.log("sessionRules ok");
