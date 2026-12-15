// The real session runner on a small fake chain, for the fund-prompt tests.
import { mock } from "node:test";
import bs58 from "bs58";
import { Keypair, Transaction } from "@solana/web3.js";
import { shownWarnings } from "../../src/create/facade.js";

const MIMIR = "hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR", CORE = "CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d", REG = "8oo4dC4JvBLwy5tGgiH3WwK4B9PWxL9Z4XjA2jzkQMbQ";
const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", ATA_P = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
export const SYSTEM = "11111111111111111111111111111111";
const COLA = "CoLAyH8CRuBLyr2BRDozka3dJ5XH97BSa6WpZL9NAqWL", WSOL = "So11111111111111111111111111111111111111112", FAKE = "Fake111111111111111111111111111111111111111";
export const OWNER_KEY = Keypair.generate(), OWNER = OWNER_KEY.publicKey.toBase58(), FEED = bs58.encode(new Uint8Array(32).fill(200));
const rent = (n: bigint | number) => (128n + BigInt(n)) * 6_960n;
const TARIFF = 1_000_000n, CREATE_DEBIT = 15_000_000n;

type Acc = { lamports: bigint; owner: string; data: Uint8Array };
type Tx = { payer: string; signers: string[]; instructions: { programAddress: string; accounts: { address: string; isSigner: boolean; isWritable: boolean }[]; data: Uint8Array }[]; kind?: string };
/** The chain and its dials; tests set them directly. `heightTick` advances the height on each confirmed height read. */
export const fx = { chain: new Map<string, Acc>(), height: 1_000n, heightTick: 0n, statuses: new Map<string, string>(), quoteIn: 6_000_000n };
const txs = new Map<number, Tx>();
const tokenData = (mint: string, owner: string, amount: bigint) => {
  const d = new Uint8Array(165), v = new DataView(d.buffer);
  d.set(bs58.decode(mint), 0); d.set(bs58.decode(owner), 32); v.setBigUint64(64, amount, true); d[108] = 1; if (mint === WSOL) v.setUint32(109, 1, true);
  return d;
};
const amountOf = (a: Acc) => new DataView(a.data.buffer, a.data.byteOffset).getBigUint64(64, true);
const setAmount = (a: Acc, n: bigint) => new DataView(a.data.buffer, a.data.byteOffset).setBigUint64(64, n, true);
const feedData = (f: { creator: string; identityAsset: string | null; priced: boolean }) => new TextEncoder().encode(JSON.stringify(f));
const feedOf = (d: Uint8Array) => JSON.parse(new TextDecoder().decode(d));
const assetData = (owner: string) => Uint8Array.of(1, ...bs58.decode(owner), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);

function apply(c: Map<string, Acc>, id: number) {
  const tx = txs.get(id)!, next = new Map([...c].map(([k, v]) => [k, { ...v, data: v.data.slice() }]));
  const get = (k: string) => next.get(k) ?? (() => { throw new Error(`missing ${k}`); })();
  const debit = (k: string, n: bigint) => { const a = get(k); if (a.lamports < n) throw new Error("insufficient"); a.lamports -= n; if (a.lamports === 0n && a.owner === SYSTEM) next.delete(k); };
  const credit = (k: string, n: bigint) => { const a = next.get(k) ?? { lamports: 0n, owner: SYSTEM, data: new Uint8Array() }; a.lamports += n; next.set(k, a); };
  debit(tx.payer, 5_000n * BigInt(tx.signers.length));
  for (const i of tx.instructions) {
    const at = (k: number) => i.accounts[k]!.address, p = i.programAddress, v = new DataView(i.data.buffer, i.data.byteOffset, i.data.byteLength);
    if (p === SYSTEM && i.data[0] === 2) { const n = v.getBigUint64(4, true); debit(at(0), n); credit(at(1), n); }
    else if (p === TOKEN && i.data[0] === 9) { const a = get(at(0)); next.delete(at(0)); credit(at(1), a.lamports); }
    else if (p === TOKEN && i.data[0] === 8) { const a = get(at(0)); setAmount(a, amountOf(a) - v.getBigUint64(1, true)); }
    else if (p === TOKEN && i.data[0] === 12) { const from = get(at(0)), to = get(at(2)), n = v.getBigUint64(1, true); setAmount(from, amountOf(from) - n); setAmount(to, amountOf(to) + n); }
    else if (p === ATA_P) { debit(at(0), rent(165)); next.set(at(1), { lamports: rent(165), owner: TOKEN, data: tokenData(at(3), at(2), 0n) }); }
    else if (p === FAKE) {
      const f = JSON.parse(new TextDecoder().decode(i.data));
      debit(at(0), BigInt(f.debit));
      if (f.wsol) next.set(at(1), { lamports: rent(165), owner: TOKEN, data: tokenData(WSOL, at(0), 0n) });
      if (f.cola) { const a = next.get(at(2)) ?? { lamports: rent(165), owner: TOKEN, data: tokenData(COLA, at(0), 0n) }; setAmount(a, amountOf(a) + BigInt(f.cola)); next.set(at(2), a); }
      if (f.burn) { const a = get(at(2)); setAmount(a, amountOf(a) - BigInt(f.burn)); }
      if (f.feed) next.set(FEED, { lamports: 1n, owner: MIMIR, data: feedData({ creator: at(0), identityAsset: null, priced: true }) });
    } else if (p === REG && i.accounts.length === 8) { debit(at(5), 7_000_000n); next.set(at(3), { lamports: 1n, owner: CORE, data: assetData(at(5)) }); }
    else if (p === MIMIR && i.data[0] === 96) { const a = get(at(1)); a.data = feedData({ ...feedOf(a.data), identityAsset: at(3) }); }
    else if (p === CORE) { const a = get(at(0)); a.data = assetData(at(4)); }
  }
  return next;
}
const idOf = (wire: Uint8Array) => new DataView(wire.buffer, wire.byteOffset).getUint32(0, true);
const accountJson = (a: Acc | undefined) => a ? { lamports: a.lamports, owner: a.owner, executable: false, space: BigInt(a.data.length), data: [Buffer.from(a.data).toString("base64"), "base64"] } : null;
const finalizedStatus = (s: string) => ({ slot: fx.height, confirmations: null, confirmationStatus: "finalized", err: s === "ok" ? null : {}, status: s === "ok" ? { Ok: null } : { Err: {} } });
/** Tests replace methods to count reads, lag heights or fail reads; `restore` puts the originals back. */
export const rpc = {
  getMultipleAccounts: (keys: string[], _cfg?: { commitment?: string; minContextSlot?: unknown }) => ({ send: async () => ({ context: { slot: fx.height + 1n }, value: keys.map((k) => accountJson(fx.chain.get(k))) }) }),
  getAccountInfo: (k: string, _cfg?: unknown) => ({ send: async () => ({ context: { slot: fx.height + 1n }, value: accountJson(fx.chain.get(k)) }) }),
  getBlockHeight: (_cfg?: unknown): { send: () => Promise<bigint> } => ({ send: async () => (fx.height += fx.heightTick) }),
  getLatestBlockhash: (_cfg?: { commitment?: string }) => ({ send: async () => ({ context: { slot: fx.height + 1n }, value: { blockhash: bs58.encode(new Uint8Array(32).fill(Number(fx.height % 250n))), lastValidBlockHeight: fx.height + 150n } }) }),
  simulateTransaction: (b64: string, cfg: { accounts: { addresses: string[] } }) => ({ send: async () => {
    try { const n = apply(fx.chain, idOf(Buffer.from(b64, "base64"))); return { context: { slot: 1n }, value: { err: null, accounts: cfg.accounts.addresses.map((k) => accountJson(n.get(k))) } }; }
    catch (e) { return { context: { slot: 1n }, value: { err: String((e as Error).message), accounts: null } }; } } }),
  getSignatureStatuses: (sigs: string[], _cfg?: unknown) => ({ send: async () => ({ context: { slot: fx.height + 1n }, value: sigs.map((s) => fx.statuses.has(s) ? finalizedStatus(fx.statuses.get(s)!) : null) }) }),
  getSignaturesForAddress: () => ({ send: async () => [] }), getTransaction: () => ({ send: async () => null }),
  sendTransaction: (_wire: string, _cfg?: unknown): { send: () => Promise<string> } => ({ send: async () => "x" }),
};
const originals = { ...rpc };
const real_decoders = await import("../../src/v1/decoders.ts?real" as string);
const real_transactionV1 = await import("../../src/beta/transactionV1.ts?real" as string);
const submitFake = async (_r: unknown, _w: string, wire: Uint8Array, signature: string) => {
  try { fx.chain = apply(fx.chain, idOf(wire)); } catch { fx.statuses.set(signature, "err"); return { outcome: "failed", slot: 0n }; }
  fx.statuses.set(signature, "ok"); return { outcome: "confirmed", slot: 1n };
};
const at = (path: string) => new URL(`../../src/${path}`, import.meta.url).href;
mock.module(at("create/facade.ts"), { namedExports: { facadeRpc: () => rpc, jupiterSwapBuild: () => async () => ({}), shownWarnings, submit: submitFake } });
mock.module(at("v1/decoders.ts"), { namedExports: { ...real_decoders,
  decodeV1ClassicFeed: (d: Uint8Array) => { const f = feedOf(d); return { owner: { creator: f.creator, identityAsset: f.identityAsset }, proof: f.priced ? { flags: 1 } : null }; },
  decodeV1CompositeFeed: () => { throw new Error("not composite"); } } });
let nextId = 1;
mock.module(at("beta/transactionV1.ts"), { namedExports: { ...real_transactionV1,
  compileMimirBetaTransactionV1: async (a: { feePayer: string; lastValidBlockHeight: bigint; recentBlockhash: string; instructions: Tx["instructions"] }) => {
    const id = nextId++, instructions = a.instructions.filter((i) => !String(i.programAddress).startsWith("ComputeBudget"));
    const signers = [a.feePayer, ...new Set(instructions.flatMap((i) => i.accounts.filter((x) => x.isSigner).map((x) => x.address)).filter((x) => x !== a.feePayer))];
    txs.set(id, { payer: a.feePayer, signers, instructions });
    const message = new Uint8Array(16); new DataView(message.buffer).setUint32(0, id, true);
    const wire = new Uint8Array(16 + 64 * signers.length); wire.set(message);
    return { feePayer: a.feePayer, recentBlockhash: a.recentBlockhash, lastValidBlockHeight: a.lastValidBlockHeight, instructions: a.instructions, requiredSigners: signers,
      serializedMessage: message, serializedTransaction: wire, messageHash: String(id), config: { computeUnitLimit: 200_000 } };
  },
  partiallySignMimirBetaTransactionV1: async (a: { transaction: { serializedTransaction: Uint8Array; requiredSigners: string[] }; signerAddress: string }) => {
    const wire = a.transaction.serializedTransaction.slice(), i = a.transaction.requiredSigners.indexOf(a.signerAddress);
    if (i < 0) throw new Error("not a signer");
    const sig = new Uint8Array(64).fill(0xaa); new DataView(sig.buffer).setUint32(0, idOf(wire), true); sig[4] = i + 1;
    wire.set(sig, 16 + 64 * i);
    return { serializedTransaction: wire };
  } } });
mock.module(at("create/txv1-fee.ts"), { namedExports: { quoteTxV1Fee: async (_r: unknown, t: { requiredSigners: string[] }) => ({ context: { slot: 1n }, value: 5_000n * BigInt(t.requiredSigners.length) }) } });
const { MEDIA_MEMO_PROGRAM } = await import("../../src/create/helpers.ts?real" as string);
mock.module(at("create/helpers.ts"), { namedExports: { readRentExemptLamports: async (_r: unknown, n: bigint) => rent(n), SOL_QUOTE_MINT: WSOL, MEDIA_MEMO_PROGRAM } });
mock.module(at("create/collateral-quote.ts"), { namedExports: { sizeCollateralPurchaseQuote: async () => ({ inputLamports: fx.quoteIn, minimumOutputRaw: 1_000_000n, instructions: [] }) } });
mock.module(at("create/token.ts"), { namedExports: { existingFeeds: async () => [] } });

export const { startSession, resumeSession, ata } = await import("../../src/session/run.js");
export const { normaliseWallet } = await import("../../src/wallet.js");
const { memorySessionStore } = await import("../../src/session/store.js");
export const store = memorySessionStore();

/** Fresh chain, height 1000, original RPC methods. */
export function reset() {
  Object.assign(rpc, originals);
  const mint = () => ({ lamports: 1n, owner: TOKEN, data: Object.assign(new Uint8Array(82), { 44: 9, 45: 1 }) });
  Object.assign(fx, { chain: new Map([[OWNER, { lamports: 3_000_000_000n, owner: SYSTEM, data: new Uint8Array() }], [COLA, mint()], [WSOL, mint()]]), height: 1_000n, heightTick: 0n, statuses: new Map(), quoteIn: 6_000_000n });
}
/** Lands a signed transfer once: the signature is seen by `heard`, repeats change nothing. */
export const heard = new Set<string>();
export function land(wire: Uint8Array) {
  const t = Transaction.from(wire), sig = bs58.encode(t.signature!);
  if (heard.has(sig)) return sig;
  heard.add(sig);
  const ix = t.instructions[0]!, n = ix.data.readBigUInt64LE(4), to = ix.keys[1]!.pubkey.toBase58();
  fx.chain.get(OWNER)!.lamports -= n + 5_000n;
  const a = fx.chain.get(to) ?? { lamports: 0n, owner: SYSTEM, data: new Uint8Array() };
  a.lamports += n; fx.chain.set(to, a); fx.statuses.set(sig, "ok");
  return sig;
}
export const sign = (t: Transaction) => { t.sign(OWNER_KEY); return t.serialize(); };
export const sessionOf = (wire: Uint8Array) => Transaction.from(wire).instructions[0]!.keys[1]!.pubkey.toBase58();
export const amountIn = (wire: Uint8Array) => Transaction.from(wire).instructions[0]!.data.readBigUInt64LE(4);
export const renewedHash = bs58.encode(new Uint8Array(32).fill(50));
type Perform = (a: { transaction: Uint8Array }) => Promise<unknown>;
/** A real normalised Wallet Standard wallet that signs and sends (signature only). */
export const sender = (perform: Perform) => normaliseWallet({ accounts: [{ address: OWNER }], features: { "solana:signAndSendTransaction": { signAndSendTransaction: perform } } });
/** A real normalised Wallet Standard wallet that only signs. */
export const signer = (perform: Perform) => normaliseWallet({ accounts: [{ address: OWNER }], features: { "solana:signTransaction": { signTransaction: perform } } });

type Ev = { kind: string; state: string };
const plan = async (rec: { address: string }, extra = 0n) => {
  const f = fx.chain.get(FEED), mine = f && feedOf(f.data).creator === rec.address;
  const steps = mine ? [] : [{ kind: "buy-cola", costLamports: 5_000n + rent(165) }, { kind: "create+price", costLamports: CREATE_DEBIT + extra }];
  return { kind: "feed", feed: FEED, ticker: "WIF", steps, totalLamports: steps.reduce((s, x) => s + x.costLamports, 0n), tariffColaRaw: mine ? 0n : TARIFF } as never;
};
/** Today's run, step by step, through the real guard. `extra` adds to the plan's cost (above 0.5 SOL for the cap cases). */
export const host = (over: Record<string, unknown> & { extra?: bigint } = {}) => ({ rpcUrl: "http://x", rebroadcastMs: 1, store, plan: (rec: { address: string }) => plan(rec, over.extra ?? 0n),
  create: async (rec: { address: string }, planned: () => Promise<{ steps: { kind: string }[] }>, signStep: (s: unknown) => Promise<Uint8Array>, onStep: (e: Ev) => unknown, after: { kind: string }[]) => {
    const p = await planned(), { compileMimirBetaTransactionV1 } = await import("../../src/beta/transactionV1.js"), { submit } = await import("../../src/create/facade.js");
    const [w, c] = [await ata(rec.address, WSOL), await ata(rec.address, COLA)];
    for (const s of p.steps) {
      if (s.kind === "buy-cola" && after.some((a) => a.kind === "buy-cola")) continue;
      await onStep({ kind: s.kind, state: "prepared" });
      const data = s.kind === "buy-cola" ? { debit: 6_000_000 + 2 * Number(rent(165)), wsol: 1, cola: 1_050_000 } : { debit: Number(CREATE_DEBIT) - 10_000, burn: Number(TARIFF), feed: 1 };
      const t = await compileMimirBetaTransactionV1({ feePayer: rec.address as never, recentBlockhash: "B", lastValidBlockHeight: fx.height + 150n,
        instructions: [{ programAddress: FAKE as never, accounts: [{ address: rec.address as never, isSigner: true, isWritable: true }, { address: w as never, isSigner: false, isWritable: true }, { address: c as never, isSigner: false, isWritable: true }], data: new TextEncoder().encode(JSON.stringify(data)) }] });
      const wire = await signStep({ kind: s.kind, index: 0, transaction: t, review: { debitLamports: BigInt(data.debit), networkFeeLamports: 5_000n, ...(s.kind === "buy-cola" ? { cola: { inputLamports: 6_000_000n, minimumOutRaw: TARIFF } } : {}) } });
      const { outcome } = await (submit as unknown as typeof submitFake)(rpc, "", wire, bs58.encode(wire.subarray(16, 80)));
      if (outcome !== "confirmed") throw new Error(`${s.kind} ${outcome}`);
      await onStep({ kind: s.kind, state: "finalized" });
    }
    return { state: "ready", ticker: "WIF", feed: FEED, signatures: [], cost: { sol: "0", lamports: 0n } };
  }, ...over }) as never;
