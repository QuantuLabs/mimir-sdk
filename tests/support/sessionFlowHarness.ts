// Shared fake-chain session harness for sessionFlow*.test.ts.
import assert from "node:assert/strict";
import { mock } from "node:test";
import bs58 from "bs58";
import { MimirError } from "../../src/easy/error.js";
import { LegacyFailure } from "../../src/wallet.js";
import { shownWarnings } from "../../src/create/facade.js";
import type { SessionRecord } from "../../src/session/store.js";

export const MIMIR = "hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR", CORE = "CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d", REG = "8oo4dC4JvBLwy5tGgiH3WwK4B9PWxL9Z4XjA2jzkQMbQ";
export const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", ATA_P = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL", SYSTEM = "11111111111111111111111111111111";
export const COLA = "CoLAyH8CRuBLyr2BRDozka3dJ5XH97BSa6WpZL9NAqWL", WSOL = "So11111111111111111111111111111111111111112", FAKE = "Fake111111111111111111111111111111111111111";
export const OWNER_KEY = (await import("@solana/web3.js")).Keypair.generate(), OWNER = OWNER_KEY.publicKey.toBase58(), FEED = bs58.encode(new Uint8Array(32).fill(200));
export const rent = (n: bigint | number) => (128n + BigInt(n)) * 6_960n;
export const TARIFF = 1_000_000n, CREATE_DEBIT = 15_000_000n;

export type Acc = { lamports: bigint; owner: string; data: Uint8Array };
export type Ev = { kind: string; state: string; signature?: string };

type Tx = { payer: string; signers: string[]; instructions: { programAddress: string; accounts: { address: string; isSigner: boolean; isWritable: boolean }[]; data: Uint8Array }[]; lvbh: bigint; kind?: string };
const txs = new Map<number, Tx>();
/** Real Transaction V1 wires (compiled by the real compiler) and what each does on this chain: signed by the real signer, applied like the fake ones. */
const reals: { message: Uint8Array; tx: Tx }[] = [];
export const realTx = (message: Uint8Array, tx: Tx) => { reals.push({ message, tx }); };
const realOf = (wire: Uint8Array) => reals.find((r) => wire.length >= r.message.length && r.message.every((b, i) => wire[i] === b))?.tx;
export const tokenData = (mint: string, owner: string, amount: bigint, frozen = false) => {
  const d = new Uint8Array(165), v = new DataView(d.buffer);
  d.set(bs58.decode(mint), 0); d.set(bs58.decode(owner), 32); v.setBigUint64(64, amount, true); d[108] = frozen ? 2 : 1; if (mint === WSOL) v.setUint32(109, 1, true);
  return d;
};
export const amountOf = (a: Acc) => new DataView(a.data.buffer, a.data.byteOffset).getBigUint64(64, true);
export const setAmount = (a: Acc, n: bigint) => new DataView(a.data.buffer, a.data.byteOffset).setBigUint64(64, n, true);
export const feedData = (f: { creator: string; identityAsset: string | null; priced: boolean }) => new TextEncoder().encode(JSON.stringify(f));
export const feedOf = (d: Uint8Array) => JSON.parse(new TextDecoder().decode(d));
export const idOf = (wire: Uint8Array) => new DataView(wire.buffer, wire.byteOffset).getUint32(0, true);
export const accountJson = (a: Acc | undefined) => a ? { lamports: a.lamports, owner: a.owner, executable: false, space: BigInt(a.data.length), data: [Buffer.from(a.data).toString("base64"), "base64"] } : null;
/** A complete Core AssetV1 base: key, owner, update authority None, empty name and uri, no seq. */
export const assetData = (owner: string) => Uint8Array.of(1, ...bs58.decode(owner), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);

/** Applies one transaction to a copy of the chain (fee first); throws like a failed simulation. */
export function apply(c: Map<string, Acc>, id: number | Tx) {
  const tx = typeof id === "number" ? txs.get(id)! : id, next = new Map([...c].map(([k, v]) => [k, { ...v, data: v.data.slice() }]));
  const get = (k: string) => next.get(k) ?? (() => { throw new Error(`missing ${k}`); })();
  const debit = (k: string, n: bigint) => { const a = get(k); if (a.lamports < n) throw new Error("insufficient"); a.lamports -= n; if (a.lamports === 0n && a.owner === SYSTEM) next.delete(k); };
  const credit = (k: string, n: bigint) => { const a = next.get(k) ?? { lamports: 0n, owner: SYSTEM, data: new Uint8Array() }; a.lamports += n; next.set(k, a); };
  debit(tx.payer, 5_000n * BigInt(tx.signers.length));
  for (const i of tx.instructions) {
    const at = (k: number) => i.accounts[k]!.address, p = i.programAddress, v = new DataView(i.data.buffer, i.data.byteOffset, i.data.byteLength);
    if (p === SYSTEM && i.data[0] === 2) { const n = v.getBigUint64(4, true); debit(at(0), n); credit(at(1), n); }
    else if (p === TOKEN && i.data[0] === 9) { const a = get(at(0)); next.delete(at(0)); credit(at(1), a.lamports); }
    else if (p === TOKEN && i.data[0] === 8) { const a = get(at(0)); setAmount(a, amountOf(a) - v.getBigUint64(1, true)); }
    else if (p === TOKEN && i.data[0] === 12) {
      const from = get(at(0)), to = get(at(2)), n = v.getBigUint64(1, true);
      if (to.data[108] === 2) throw new Error("frozen");
      setAmount(from, amountOf(from) - n); setAmount(to, amountOf(to) + n);
    } else if (p === ATA_P) { debit(at(0), rent(165)); next.set(at(1), { lamports: rent(165), owner: TOKEN, data: tokenData(at(3), at(2), 0n) }); }
    else if (p === FAKE) {
      const f = JSON.parse(new TextDecoder().decode(i.data));
      debit(at(0), BigInt(f.debit));
      if (f.wsol) next.set(at(1), { lamports: rent(165), owner: TOKEN, data: tokenData(WSOL, at(0), 0n) });
      if (f.cola) { const a = next.get(at(2)) ?? { lamports: rent(165), owner: TOKEN, data: tokenData(COLA, at(0), 0n) }; setAmount(a, amountOf(a) + BigInt(f.cola)); next.set(at(2), a); }
      if (f.burn) { const a = get(at(2)); setAmount(a, amountOf(a) - BigInt(f.burn)); }
      if (f.delegate) { const a = get(at(2)); new DataView(a.data.buffer).setUint32(72, 1, true); }
      if (f.feed) next.set(FEED, { lamports: 1n, owner: MIMIR, data: feedData({ creator: at(0), identityAsset: null, priced: f.feed === "priced" }) });
      if (f.price) { const a = get(FEED); a.data = feedData({ ...feedOf(a.data), priced: true }); }
    } else if (p === REG && i.accounts.length === 8) { debit(at(5), 7_000_000n); next.set(at(3), { lamports: 1n, owner: CORE, data: assetData(at(5)) }); }
    else if (p === MIMIR && i.data[0] === 96) { const a = get(at(1)); a.data = feedData({ ...feedOf(a.data), identityAsset: at(3) }); }
    else if (p === CORE) { const a = get(at(0)); a.data = assetData(at(4)); }
  }
  return next;
}

/** Mutable chain & fault-injection dials shared by the sessionFlow suites. */
export const s = {
  chain: new Map<string, Acc>(),
  height: 1_000n,
  landed: [] as string[],
  statuses: new Map<string, string>(),
  sendCfgs: [] as { skipPreflight?: boolean }[],
  sigCfg: undefined as unknown,
  fenceSlot: 1n,
  ctxSlot: 1n,
  simNull: false,
  failFinalBalance: false,
  fencedShape: undefined as "missing" | "malformed" | undefined,
  statusShape: undefined as unknown,
  fakeConfirm: undefined as string | undefined,
  quoteIn: 6_000_000n,
  tariff: TARIFF,
  buyInputLamports: undefined as bigint | undefined,
  truncateSim: false,
  compileFail: false,
  dropKind: undefined as { kind: string; mode: "fail" | "expire" | "nonfinal" } | undefined,
  heightTick: 0n,
  simPatch: undefined as ((v: { err: unknown; accounts: unknown[] }) => unknown) | undefined,
  heldCreate: undefined as { id: number; signature: string } | undefined,
  /** Per prompt: "ok" lands; "throw" answers a blockhash error; "lost" returns a signature that never lands; "signed-lost" returns our signed tx that never lands; "late" lands the previous lost one too. */
  fundScript: [] as ("ok" | "throw" | "lost" | "signed-lost" | "late")[],
  lostFund: undefined as bigint | undefined,
  existing: [] as { feed: string; creator: string }[],
  events: [] as string[],
  abortAt: undefined as string | undefined,
  rejectFund: false,
  rejectSecond: false,
  rateMove: false,
  signedMode: "" as "" | "fee" | "evil" | "guard",
  puts: [] as { fund?: string; after: number }[],
  fundCalls: 0,
  fundBase: 0,
  dieFund: false,
  died: undefined as SessionRecord | undefined,
  evil: undefined as string | undefined,
  unpriceable: 0,
  unpriceableRetry: "never" as "never" | "later" | "now",
  unpricedProofFlags: undefined as number | undefined,
};

const fencedOut = (cfg: { minContextSlot?: unknown } | undefined, value: unknown) => !cfg?.minContextSlot || !s.fencedShape ? { context: { slot: s.height + s.ctxSlot }, value }
  : s.fencedShape === "missing" ? { context: { slot: s.height + s.ctxSlot } } : { context: { slot: s.height + s.ctxSlot }, value: Array.isArray(value) ? value.map(() => ({ owner: 1 })) : { owner: 1 } };

export const rpc = {
  getMultipleAccounts: (keys: string[], cfg?: { commitment?: string; minContextSlot?: unknown }) => ({ send: async () => {
    if (s.failFinalBalance && keys.length === 1 && cfg?.commitment === "finalized") throw new Error("balance read failed");
    return fencedOut(cfg, keys.map((k) => accountJson(s.chain.get(k)))); } }),
  getAccountInfo: (k: string, cfg?: { minContextSlot?: unknown }) => ({ send: async () => fencedOut(cfg, accountJson(s.chain.get(k))) }),
  getBlockHeight: () => ({ send: async () => (s.height += s.heightTick) }),
  getLatestBlockhash: () => ({ send: async () => ({ context: { slot: s.height + s.fenceSlot }, value: { blockhash: bs58.encode(new Uint8Array(32).fill(Number(s.height % 250n))), lastValidBlockHeight: s.height + 150n } }) }),
  simulateTransaction: (b64: string, cfg: { accounts: { addresses: string[] } }) => ({ send: async () => {
    try { const wire = Buffer.from(b64, "base64"), n = apply(s.chain, realOf(wire) ?? idOf(wire)), value = { err: null, accounts: s.truncateSim ? [] : cfg.accounts.addresses.map((k) => accountJson(n.get(k))) }; return s.simNull ? null : { context: { slot: 1n }, value: s.simPatch ? s.simPatch(value) : value }; }
    catch (e) { return { context: { slot: 1n }, value: { err: String((e as Error).message), accounts: null } }; } } }),
  getSignatureStatuses: (sigs: string[]) => ({ send: async () => ({ context: { slot: s.height + s.ctxSlot }, value: sigs.map((sig) => s.statusShape ? s.statusShape : s.statuses.has(sig) ? { slot: s.height, confirmations: s.statuses.get(sig) === "nonfinal" ? 1 : null,
    confirmationStatus: s.statuses.get(sig) === "nonfinal" ? "confirmed" : "finalized", err: s.statuses.get(sig) === "ok" ? null : {}, status: s.statuses.get(sig) === "ok" ? { Ok: null } : { Err: {} } } : null) }) }),
  getSignaturesForAddress: (_a: string, cfg: unknown) => { s.sigCfg = cfg; return { send: async () => [] }; },
  getTransaction: () => ({ send: async () => null }),
  sendTransaction: (_w: string, cfg: { skipPreflight?: boolean }) => { s.sendCfgs.push(cfg); return { send: async () => "x" }; },
};

const at = (path: string) => new URL(`../../src/${path}`, import.meta.url).href;
const real_decoders = await import("../../src/v1/decoders.ts?real" as string);
let nextId = 1;
mock.module(at("create/facade.ts"), { namedExports: { facadeRpc: () => rpc, jupiterSwapBuild: () => async () => ({}), shownWarnings,
  submit: async (_r: unknown, _w: string, wire: Uint8Array, signature: string) => {
    const id = idOf(wire);
    if (s.fakeConfirm === txs.get(id)!.kind) { s.statuses.set(signature, "ok"); return { outcome: "confirmed", slot: 1n }; }
    if (s.dropKind && txs.get(id)!.kind === s.dropKind.kind) {
      if (s.dropKind.mode === "nonfinal") { s.statuses.set(signature, "nonfinal"); s.heldCreate = { id, signature }; return { outcome: "failed", slot: 0n }; }
      if (s.dropKind.mode === "fail") { s.statuses.set(signature, "err"); return { outcome: "failed", slot: 0n }; } return { outcome: "expired", slot: 0n }; }
    try { s.chain = apply(s.chain, id); } catch { s.statuses.set(signature, "err"); return { outcome: "failed", slot: 0n }; }
    s.statuses.set(signature, "ok"); s.landed.push(txs.get(id)!.kind ?? "?"); return { outcome: "confirmed", slot: 1n };
  } } });
mock.module(at("v1/decoders.ts"), { namedExports: { ...real_decoders,
  decodeV1ClassicFeed: (d: Uint8Array) => { const f = feedOf(d); return { owner: { creator: f.creator, identityAsset: f.identityAsset }, proof: f.priced ? { flags: 1 } : s.unpricedProofFlags === undefined ? null : { flags: s.unpricedProofFlags } }; },
  decodeV1CompositeFeed: () => { throw new Error("not composite"); } } });
const real_transactionV1 = await import("../../src/beta/transactionV1.ts?real" as string);
mock.module(at("beta/transactionV1.ts"), { namedExports: { ...real_transactionV1,
  compileMimirBetaTransactionV1: async (a: { feePayer: string; lastValidBlockHeight: bigint; recentBlockhash: string; instructions: { programAddress: string; accounts: { address: string; isSigner: boolean }[]; data: Uint8Array }[] }) => {
    const id = nextId++, instructions = a.instructions.filter((i) => !String(i.programAddress).startsWith("ComputeBudget"));
    if (new Set([a.feePayer, ...a.instructions.flatMap((i) => [i.programAddress, ...i.accounts.map((x) => x.address)])]).size > 64) throw new Error("transaction too large: 64 accounts");
    if (s.compileFail && instructions.some((i) => i.programAddress === TOKEN)) throw new Error("compile failed");
    const signers = [a.feePayer, ...new Set(instructions.flatMap((i) => i.accounts.filter((x) => x.isSigner).map((x) => x.address)).filter((x) => x !== a.feePayer))];
    const kind = instructions.some((i) => i.programAddress === CORE) ? "transfer" : instructions.every((i) => i.programAddress === SYSTEM || i.programAddress === TOKEN || i.programAddress === ATA_P) ? "return" : undefined;
    txs.set(id, { payer: a.feePayer, signers, instructions: instructions as never, lvbh: a.lastValidBlockHeight, ...(kind ? { kind } : {}) });
    const message = new Uint8Array(16); new DataView(message.buffer).setUint32(0, id, true);
    const wire = new Uint8Array(16 + 64 * signers.length); wire.set(message);
    return { feePayer: a.feePayer, recentBlockhash: a.recentBlockhash, lastValidBlockHeight: a.lastValidBlockHeight, instructions: a.instructions, requiredSigners: signers,
      serializedMessage: message, serializedTransaction: wire, messageHash: String(id), config: { computeUnitLimit: 200_000 } };
  },
  partiallySignMimirBetaTransactionV1: async (a: { transaction: { serializedTransaction: Uint8Array; requiredSigners: string[]; serializedMessage: Uint8Array }; signerAddress: string }) => {
    if (realOf(a.transaction.serializedTransaction)) return real_transactionV1.partiallySignMimirBetaTransactionV1(a);
    const wire = a.transaction.serializedTransaction.slice(), i = a.transaction.requiredSigners.indexOf(a.signerAddress), id = idOf(wire);
    if (i < 0) throw new Error("not a signer");
    const sig = new Uint8Array(64).fill(0xaa); new DataView(sig.buffer).setUint32(0, id, true); sig[4] = i + 1;
    wire.set(sig, 16 + 64 * i);
    return { serializedTransaction: wire };
  } } });
mock.module(at("create/txv1-fee.ts"), { namedExports: { quoteTxV1Fee: async (_r: unknown, t: { requiredSigners: string[] }) => ({ context: { slot: 1n }, value: 5_000n * BigInt(t.requiredSigners.length) }) } });
const { MEDIA_MEMO_PROGRAM } = await import("../../src/create/helpers.ts?real" as string);
mock.module(at("create/helpers.ts"), { namedExports: { readRentExemptLamports: async (_r: unknown, n: bigint) => rent(n), SOL_QUOTE_MINT: WSOL, MEDIA_MEMO_PROGRAM } });
mock.module(at("create/collateral-quote.ts"), { namedExports: { sizeCollateralPurchaseQuote: async () => ({ inputLamports: s.quoteIn, minimumOutputRaw: s.tariff, instructions: [] }) } });
mock.module(at("create/token.ts"), { namedExports: { existingFeeds: async () => s.existing } });

export const { startSession, resumeSessions, resumeSession, previewSession, chainFacts, assertDestinations, ata } = await import("../../src/session/run.js");
export const { memorySessionStore } = await import("../../src/session/store.js");
export const { compileMimirBetaTransactionV1 } = await import("../../src/beta/transactionV1.js");

export const store = memorySessionStore();
export const logged = { ...store, put: async (r: Parameters<typeof store.put>[0]) => { s.puts.push({ fund: r.fund.lastValidBlockHeight, after: r.after.length }); return store.put(r); } };

export const reset = (ownerAta?: { frozen?: boolean }) => {
  s.chain = new Map([[OWNER, { lamports: 1_000_000_000n, owner: SYSTEM, data: new Uint8Array() }], [COLA, { lamports: 1n, owner: TOKEN, data: Object.assign(new Uint8Array(82), { 44: 9, 45: 1 }) }], [WSOL, { lamports: 1n, owner: TOKEN, data: Object.assign(new Uint8Array(82), { 44: 9, 45: 1 }) }]]);
  s.landed = []; s.statuses = new Map(); s.existing = []; s.tariff = TARIFF; s.buyInputLamports = undefined;
  return ownerAta;
};

export const wallet = { address: () => OWNER, prompts: true, sign: async () => new Uint8Array(), signsV1: () => false,
  legacy: async (wire: Uint8Array) => {
    s.fundCalls++;
    const rec = (await store.list()).at(-1)!;
    assert.ok(BigInt(rec.fund.lastValidBlockHeight) > 0n, "write before act: the fund blockhash height is stored before the prompt");
    if (s.dieFund) { s.died = { ...rec, fund: { ...rec.fund }, after: [...rec.after] }; throw new LegacyFailure("sign", true, new Error("page died")); }
    if (s.rejectFund || (s.rejectSecond && s.fundCalls === s.fundBase + 2)) throw new LegacyFailure("sign", true, new MimirError("WALLET_REJECTED", "declined", "now"));
    if (s.rateMove && s.fundCalls === s.fundBase + 2) assert.equal(rec.colaCap, "8400000", "the raised cap is written before the top-up prompt");
    const { Transaction, ComputeBudgetProgram, TransactionInstruction, PublicKey } = await import("@solana/web3.js");
    const t = Transaction.from(wire), ix = t.instructions[0]!, n = ix.data.readBigUInt64LE(4);
    const mode = s.fundScript.shift();
    if (mode === "throw") throw new LegacyFailure("sign", true, new Error("Transaction simulation failed: Blockhash not found"));
    if (mode === "lost") { s.lostFund = n; return { signature: bs58.encode(new Uint8Array(64).fill(200 + s.fundCalls % 50)) }; }
    if (mode === "signed-lost") { s.lostFund = n; t.sign(OWNER_KEY); return { signed: t.serialize() }; }
    if (mode === "late") { s.chain.get(OWNER)!.lamports -= s.lostFund! + 5_000n; s.chain.get(rec.address) ? s.chain.get(rec.address)!.lamports += s.lostFund! : s.chain.set(rec.address, { lamports: s.lostFund!, owner: SYSTEM, data: new Uint8Array() }); }
    if (s.signedMode) {
      if (s.signedMode === "evil") ix.data.writeBigUInt64LE(n + 1n, 4);
      const re = new Transaction({ feePayer: OWNER_KEY.publicKey, blockhash: bs58.encode(new Uint8Array(32).fill(9)), lastValidBlockHeight: 1 })
        .add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1 }), ComputeBudgetProgram.setComputeUnitLimit({ units: 600 }), ix);
      re.sign(OWNER_KEY);
      if (s.signedMode === "evil") return { signed: re.serialize() };
    }
    s.chain.get(OWNER)!.lamports -= n + 5_000n;
    const to = ix.keys[1]!.pubkey.toBase58(), a = s.chain.get(to) ?? { lamports: 0n, owner: SYSTEM, data: new Uint8Array() }; a.lamports += n; s.chain.set(to, a);
    // "guard": Solflare's legacy enrichment on mainnet, ComputeBudget x2 and the payer assertion of tests/fixtures/solflareGuardOneSignerV1.json.
    const guard = s.signedMode === "guard" ? [new TransactionInstruction({ programId: new PublicKey("L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95"),
      keys: [{ pubkey: OWNER_KEY.publicKey, isSigner: false, isWritable: false }], data: Buffer.from("06050300c6698523000000000403000001000000000000000000", "hex") })] : [];
    return s.signedMode ? { signed: (() => { const re = new Transaction({ feePayer: OWNER_KEY.publicKey, blockhash: bs58.encode(new Uint8Array(32).fill(9)), lastValidBlockHeight: 1 })
      .add(...(guard.length ? [ComputeBudgetProgram.setComputeUnitLimit({ units: 600 })] : []), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1 }), ix, ...guard);
      re.sign(OWNER_KEY); return re.serialize(); })() } : { signature: bs58.encode(new Uint8Array(64).fill(s.fundCalls)) };
  } };

/** Today's run, step by step as the facade runs it: prepared → sign (the guard) → signed simulation → signed → send → finalized; the plan is decided from chain state. */
export const host = (extra: Partial<Parameters<typeof startSession>[0]> = {}, price: { cap?: bigint; step?: bigint; warnings?: string[]; tariff?: bigint } = {}) => ({ rpcUrl: "http://x", rebroadcastMs: 1, store: logged, wallet: wallet as never,
  onStep: async (e: Ev) => { s.events.push(`${e.kind}:${e.state}`); if (s.rateMove && e.kind === "fund" && e.state === "finalized") s.quoteIn = 8_000_000n; if (s.abortAt === `${e.kind}:${e.state}`) { s.abortAt = undefined; throw new Error("tab killed"); } },
  plan: async (rec: { address: string }) => {
    const f = s.chain.get(FEED), mine = f && feedOf(f.data).creator === rec.address;
    if (mine && feedOf(f!.data).priced) throw new MimirError("FEED_EXISTS", "exists", "never");
    const steps = mine ? [{ kind: "first-price", costLamports: 20_000n }] : [{ kind: "buy-cola", costLamports: 5_000n + rent(165) }, { kind: "create+price", costLamports: CREATE_DEBIT }];
    return { kind: "feed", feed: FEED, ticker: "WIF", steps, maxRefreshFeeLamports: price.cap ?? 0n, warnings: price.warnings ?? [],
      totalLamports: steps.reduce((sum, x) => sum + x.costLamports, 0n), tariffColaRaw: mine ? 0n : (price.tariff ?? s.tariff) } as never;
  },
  create: async (rec: { address: string }, plan: () => Promise<{ steps: { kind: string }[]; tariffColaRaw?: bigint }>, sign: (step: unknown) => Promise<Uint8Array>, onStep: (e: Ev) => unknown, after: { kind: string }[]) => {
    const p = await plan(), { submit } = await import("../../src/create/facade.js");
    const [w, c] = [await ata(rec.address, WSOL), await ata(rec.address, COLA)], tariff = p.tariffColaRaw ?? s.tariff, buyIn = s.buyInputLamports ?? 6_000_000n;
    for (const step of p.steps) {
      if (step.kind === "buy-cola" && after.some((a) => a.kind === "buy-cola")) continue;
      await onStep({ kind: step.kind, state: "prepared" });
      if (step.kind === "create+price" && s.unpriceable > 0) { s.unpriceable--; throw new MimirError("UNPRICEABLE", "the pool cannot price now", s.unpriceableRetry); }
      const data = step.kind === "buy-cola" ? { debit: Number(buyIn) + 2 * Number(rent(165)), wsol: 1, cola: Number(tariff + 50_000n), ...(s.evil === "buy" ? { delegate: 1 } : {}) }
        : step.kind === "first-price" ? { debit: 10_000, price: 1 } : { debit: Number(CREATE_DEBIT) - 10_000, burn: Number(tariff), feed: "priced", ...(s.evil === "create" ? { delegate: 1 } : {}) };
      const t = await compileMimirBetaTransactionV1({ feePayer: rec.address as never, recentBlockhash: "B", lastValidBlockHeight: s.height + 150n,
        instructions: [{ programAddress: FAKE as never, accounts: [{ address: rec.address as never, isSigner: true, isWritable: true }, { address: w as never, isSigner: false, isWritable: true }, { address: c as never, isSigner: false, isWritable: true }], data: new TextEncoder().encode(JSON.stringify(data)) }] });
      txs.get(idOf(t.serializedTransaction))!.kind = step.kind;
      const wire = await sign({ kind: step.kind, index: 0, transaction: t, review: { debitLamports: BigInt(data.debit), networkFeeLamports: 5_000n,
        ...(step.kind === "buy-cola" ? { cola: { inputLamports: buyIn, minimumOutRaw: tariff } } : { firstPrice: true, maxRefreshFeeLamports: price.step ?? 0n }) } });
      const sig = bs58.encode(wire.subarray(16, 80));
      await onStep({ kind: step.kind, state: "signed", signature: sig });
      assert.ok((await store.get(rec.address))!.after.some((a) => a.signature === sig), "write before act: the signature is stored before the send");
      const { outcome } = await submit(rpc as never, "", wire, sig, s.height + 150n) as { outcome: string };
      if (outcome === "failed") throw new MimirError("UNKNOWN", `${step.kind} failed`, "never");
      if (outcome === "expired") throw new MimirError("EXPIRED", `${step.kind} expired`, "now");
      await onStep({ kind: step.kind, state: "finalized" });
    }
    return { state: "ready", ticker: "WIF", feed: FEED, signatures: [], cost: { sol: "0", lamports: 0n } };
  }, ...extra }) as never;

export const sessionOf = async () => (await store.list()).at(-1)!.address;
export const tokensOf = (address: string) => [...s.chain.values()].filter((a) => a.owner === TOKEN && a.data.length === 165 && bs58.encode(a.data.subarray(32, 64)) === address).length;
export const isolate = async () => { for (const r of await store.list()) await store.delete(r.address); };
export const drain = async (S: string, n = 4) => { const out = []; for (let i = 0; i < n && s.chain.has(S); i++) { out.push(...(await resumeSessions(host())).filter((x) => x.address === S)); s.height += 200n; } return out; };
export const wrap = <K extends keyof typeof rpc>(k: K, f: (orig: typeof rpc[K]) => typeof rpc[K]) => { const orig = rpc[k]; return [() => { rpc[k] = f(orig); }, () => { rpc[k] = orig; }] as const; };
export const patchSend = <K extends "getLatestBlockhash" | "getSignatureStatuses" | "getAccountInfo" | "getMultipleAccounts">(k: K, p: (r: any, args: any[]) => unknown) =>
  wrap(k, (orig) => ((...args: any[]) => ({ send: async () => p(await (orig as any)(...args).send(), args) })) as never);
export const resetDials = async () => {
  s.dieFund = false; s.truncateSim = false; s.compileFail = false; s.dropKind = undefined; s.heightTick = 0n; s.simPatch = undefined;
  s.fenceSlot = 1n; s.ctxSlot = 1n; s.simNull = false; s.failFinalBalance = false; s.fencedShape = undefined; s.statusShape = undefined;
  s.fundScript = []; s.abortAt = undefined; s.quoteIn = 6_000_000n; s.tariff = TARIFF; s.buyInputLamports = undefined; s.unpricedProofFlags = undefined; s.height += 400n;
  for (const r of await store.list()) if (!s.chain.has(r.address)) await store.delete(r.address);
};
