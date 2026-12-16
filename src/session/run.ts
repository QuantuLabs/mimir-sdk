import bs58 from "bs58";
import { deserializeAssetV1, Key } from "@metaplex-foundation/mpl-core";
import { lamports as umiLamports, publicKey as umiKey } from "@metaplex-foundation/umi";
import { getAddressEncoder, getAddressFromPublicKey, getProgramDerivedAddress, isOffCurveAddress, type Address } from "@solana/kit";
import { MimirError, planAgainWhileBusy } from "../easy/error.js";
import type { SessionArgs } from "../mimir.js";
import { base64, fromBase64 } from "../beta/bytes.js";
import { compileMimirBetaTransactionV1, MIMIR_BETA_TRANSACTION_V1_MIN_PRIORITY_FEE_LAMPORTS, partiallySignMimirBetaTransactionV1 } from "../beta/transactionV1.js";
import { LIGHTHOUSE_ASSERTION_PROGRAM } from "../beta/callerPrefixIsolation.js";
import type { MimirBetaUnsignedTransaction } from "../beta/review.js";
import type { MimirBetaInstruction } from "../beta/types.js";
import { decodeV1ClassicFeed, decodeV1CompositeFeed } from "../v1/decoders.js";
import * as K from "../v1/layout/classic.js";
import { decodePrice } from "../easy/price.js";
import { MIMIR_MAINNET_COLLATERAL_MINT, MIMIR_MAINNET_DEPLOYMENT } from "../create/policy.js";
import { readRentExemptLamports, SOL_QUOTE_MINT } from "../create/helpers.js";
import { quoteTxV1Fee } from "../create/txv1-fee.js";
import { LegacyFailure, shownError, type MimirSigner } from "../wallet.js";
import type * as Facade from "../create/facade.js";
import { facadeRpc, jupiterSwapBuild, shownWarnings, submit } from "../create/facade.js";
import { brokenInvariant, cleanupActions, ONE_SOL, decide, decodeTokenAccount, deposit, firstTransferLamports, RETURN_FEE, STEP_SLACK, type Action, type CleanupAction, type FeedFacts, type Snap, type TokenAccount } from "./rules.js";
import { unavailable, type SessionCause, type SessionOutcome, type SessionRecord, type SessionStore } from "./store.js";
import { transferFeedInstructions } from "./transfer.js";
import { accounts, addressOk, evidence, fence, fenced, statuses, u64Ok, type Evidence } from "./evidence.js";

type Plan = Facade.FeedPlan | Facade.CompositePlan;
type Created = { state: "ready"; ticker: string; feed: string; signatures: unknown[]; cost: { sol: string; lamports: bigint } } & Record<string, unknown>;
/** `warnings` (fund prepared): the plan's pools not used, reduced security and a first price not checked, once each. */
export type SessionEvent = { kind: "fund" | "transfer" | "return"; state: "prepared" | "signed" | "sent" | "finalized"; signature?: string; lamports?: bigint; to?: string; retry?: true; warnings?: string[] }
  | { kind: Facade.StepEvent["kind"]; state: "waiting"; reason: "unpriceable"; attempt: number };
export type Returned = { lamports: bigint; colaRaw: bigint; burnedColaRaw: bigint; left: string[] };
/** What `Mimir` lends the session runner: planning and today's `#run`, with the session as payer. */
export type SessionHost = {
  rpcUrl: string; wsUrl?: string; rebroadcastMs: number; unpriceableWaitMs?: number; fundOutageMs?: number; store: SessionStore; wallet?: MimirSigner; buildSwap?: Facade.FeedArgs["buildSwap"];
  onStep?: (event: (Facade.StepEvent | SessionEvent) & { session?: string; feed?: string }) => unknown; agentUri?: (feed: string) => Promise<string>; mediaSha?: string;
  plan(record: SessionRecord, extra: object): Promise<Plan>;
  create(record: SessionRecord, plan: () => Promise<Plan>, sign: Facade.SignStep, onStep: (event: Facade.StepEvent) => unknown, after: SessionRecord["after"]): Promise<Created>;
};

const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", CORE = "CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d", ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL", SYSTEM = "11111111111111111111111111111111";
const enc = getAddressEncoder();
const COLA_DECIMALS = 9;
const big = (s: string | undefined) => BigInt(s ?? "0");
type Account = { lamports: bigint; owner: string; data: Uint8Array } | null;

export async function ata(owner: string, mint: string, tokenProgram = TOKEN): Promise<string> {
  return (await getProgramDerivedAddress({ programAddress: ATA_PROGRAM as Address, seeds: [enc.encode(owner as Address), enc.encode(tokenProgram as Address), enc.encode(mint as Address)] }))[0];
}
const rpcOf = (host: Pick<SessionHost, "rpcUrl">) => facadeRpc(host.rpcUrl);
type Rpc = ReturnType<typeof rpcOf>;
async function read(rpc: Rpc, addresses: string[], commitment: "confirmed" | "finalized" = "confirmed"): Promise<Account[]> {
  const out: Account[] = [];
  for (let i = 0; i < addresses.length; i += 100) {
    const v = (await rpc.getMultipleAccounts(addresses.slice(i, i + 100) as Address[], { commitment, encoding: "base64" }).send()).value;
    out.push(...v.map((a) => a ? { lamports: BigInt(a.lamports), owner: a.owner as string, data: fromBase64(a.data[0]) } : null));
  }
  return out;
}
const snap = (a: Account): Snap => a ? { lamports: a.lamports, owner: a.owner, dataLength: a.data.length } : null;
const token = (address: string, a: Account) => a && a.owner === TOKEN ? decodeTokenAccount(address, a.data, a.lamports, bs58.encode) : null;
const sessionToken = (address: string, a: Account, owner: string, mint: string) => { const t = token(address, a); return t && t.owner === owner && t.mint === mint ? t : null; };
const height = async (rpc: Rpc) => BigInt(await rpc.getBlockHeight({ commitment: "confirmed" }).send());
const signatureOf = (t: MimirBetaUnsignedTransaction, wire: Uint8Array) => bs58.encode(wire.subarray(t.serializedMessage.length, t.serializedMessage.length + 64));

/** A complete classic SPL Token Mint: 82 bytes, canonical COption tags, initialized, non-executable. Its decimals, else undefined. */
export function mintDecimals(m: Evidence): number | undefined {
  if (!m || m.owner !== TOKEN || m.executable) return undefined;
  const d = m.data, tag = (o: number) => (d[o] === 0 || d[o] === 1) && d[o + 1] === 0 && d[o + 2] === 0 && d[o + 3] === 0;
  return d.length === 82 && tag(0) && tag(46) && d[45] === 1 ? d[44] : undefined;
}
/** The session's own token accounts: its WSOL and COLA ATAs (the COLA token program read from the mint, SOL-013). */
async function sessionAtas(rpc: Rpc, session: string, S?: bigint) {
  S ??= fence(await rpc.getLatestBlockhash({ commitment: "finalized" }).send()).S;
  const mint = await account(rpc, MIMIR_MAINNET_COLLATERAL_MINT, "finalized", S);
  if (mintDecimals(mint) !== COLA_DECIMALS) throw new MimirError("RPC", "the collateral mint is not readable at the finalized fence", "later");
  return { wsol: await ata(session, SOL_QUOTE_MINT), cola: await ata(session, MIMIR_MAINNET_COLLATERAL_MINT), S };
}

/** Sends one signed wire until finalized or expired, after the record holds its signature. */
async function land(host: SessionHost, rpc: Rpc, rec: SessionRecord, kind: string, t: MimirBetaUnsignedTransaction, wire: Uint8Array) {
  const signature = signatureOf(t, wire);
  rec.after.push({ kind, signature, lastValidBlockHeight: String(t.lastValidBlockHeight) });
  await host.store.put(rec);
  await host.onStep?.({ kind: kind as "transfer", state: "signed", signature });
  const { outcome } = await submit(rpc, host.wsUrl ?? host.rpcUrl.replace(/^http/, "ws"), wire, signature, t.lastValidBlockHeight, undefined, host.rebroadcastMs,
    () => host.onStep?.({ kind: kind as "transfer", state: "sent", signature }));
  if (outcome !== "confirmed") throw new MimirError(outcome === "expired" ? "EXPIRED" : outcome === "failed" ? "UNKNOWN" : "PENDING", `${kind} ${signature} ${outcome}`, outcome === "failed" ? "never" : "later");
  await host.onStep?.({ kind: kind as "transfer", state: "finalized", signature });
  return signature;
}

async function compile(rpc: Rpc, payer: string, instructions: readonly MimirBetaInstruction[]) {
  const block = (await rpc.getLatestBlockhash({ commitment: "confirmed" }).send()).value;
  return compileMimirBetaTransactionV1({ feePayer: payer as Address, recentBlockhash: block.blockhash, lastValidBlockHeight: BigInt(block.lastValidBlockHeight), instructions });
}
async function simulate(rpc: Rpc, t: MimirBetaUnsignedTransaction, addresses: string[]) {
  const sim = await rpc.simulateTransaction(base64(t.serializedTransaction) as never, { encoding: "base64", sigVerify: false, replaceRecentBlockhash: false, commitment: "confirmed",
    accounts: { encoding: "base64", addresses } } as never).send() as unknown as { value: { err: unknown; accounts?: ({ lamports: number | bigint; owner: string; data: [string, string] } | null)[] } };
  const v = (sim as { value?: unknown } | null | undefined)?.value as typeof sim.value | null | undefined, bad = () => new MimirError("RPC", "the simulation did not return the requested accounts", "later");
  if (!v || typeof v !== "object" || !(v.err === null || (typeof v.err === "string" && v.err.length > 0) || (!!v.err && typeof v.err === "object" && !Array.isArray(v.err)))) throw bad();
  if (v.err !== null) return { err: v.err, accounts: [] as Account[] };
  if (!Array.isArray(v.accounts) || v.accounts.length !== addresses.length) throw bad();
  return { err: null, accounts: v.accounts.map((a): Account => {
    if (a === null) return null;
    if (!a || typeof a !== "object" || !u64Ok(a.lamports) || !addressOk(a.owner) || !Array.isArray(a.data) || a.data.length !== 2 || typeof a.data[0] !== "string" || a.data[1] !== "base64") throw bad();
    try { return { lamports: BigInt(a.lamports), owner: a.owner, data: fromBase64(a.data[0]) }; } catch { throw bad(); }
  }) };
}
const refuse = (step: string, why: string): never => { throw new MimirError("REVIEW_CHANGED", `session guard refused ${step}: ${why}; nothing was signed`, "never"); };
/** Every session error names its session and points to `resumeSessions()`, never to a new createFeed. */
const sessionError = (address: string, e: unknown) => MimirError.from(e).code === "INSUFFICIENT_SOL" ? MimirError.from(e) : Object.assign(MimirError.from(e), { session: address, hint: `Session ${address}: call resumeSessions() to finish or refund it.` });
const errJson = (e: unknown) => JSON.stringify(e, (_k, v) => typeof v === "bigint" ? Number(v) : v);
const canon = (v: unknown) => JSON.stringify(v, (_k, x) => typeof x === "bigint" ? `${x}n` : x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : x);
/** The creation identity, the same as the app's: media and description excluded, the default variant explicit. */
const creationId = (kind: string, args: Record<string, unknown>) => { const a = args as { pools?: unknown[] };
  return canon([kind, args.mint ?? null, args.ticker ?? null, args.quote ?? null, [...(a.pools ?? [])].map(String).sort(), args.components ?? null, args.variant ?? "default"]); };
/** One creation's identity: owner + creation id, hashed, as a store lock name. */
const identity = async (owner: string, kind: string, args: Record<string, unknown>) =>
  `create:${Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${owner}|${creationId(kind, args)}`))).toString("hex")}`;

/** §6: the only code that signs with a session key. Simulates the exact bytes and checks the post-state before signing. */
async function guarded(rpc: Rpc, rec: SessionRecord, step: string, t: MimirBetaUnsignedTransaction, o: { bound: bigint; reserve: bigint;
    extra?: string[]; shortfall?: bigint; asset?: { address: string; key: CryptoKeyPair }; feed?: string }) {
  const { wsol, cola } = await sessionAtas(rpc, rec.address);
  const head = [rec.address, wsol, cola, ...(o.asset && o.feed ? [o.asset.address, o.feed] : [])];
  const addresses = [...head, ...(o.extra ?? []).filter((a) => !head.includes(a))];
  let [before, sim] = await Promise.all([read(rpc, addresses), simulate(rpc, t, addresses)]);
  for (let attempt = 1; attempt < 3 && (sim.err === "AccountInUse" || sim.err === "BlockhashNotFound"); attempt++) {
    await new Promise((r) => setTimeout(r, 500 * attempt));
    [before, sim] = await Promise.all([read(rpc, addresses), simulate(rpc, t, addresses)]);
  }
  if (sim.err !== null) throw Object.assign(new MimirError("REVIEW_CHANGED", `session guard refused ${step}: its simulation fails (${errJson(sim.err)}); nothing was signed`, "never"), { onChain: true });
  const after = sim.accounts, tokens = [token(wsol, after[1]!), token(cola, after[2]!)], tokensBefore = [token(wsol, before[1]!), token(cola, before[2]!)];
  if ([before[1], before[2], after[1], after[2]].some((a) => a && a.lamports > 0n && !token("", a))) refuse(step, "a present session token account is not decodable");
  let asset;
  if (o.asset && o.feed) {
    const a = after[3], f = after[4];
    const feedRec = f ? feedFactsOf(f.data, o.feed) : null;
    asset = { asset: o.asset.address, owner: rec.owner, coreOwner: a && a.data[0] === 1 ? bs58.encode(a.data.subarray(1, 33)) : null, identityAsset: feedRec?.identityAsset ?? null };
  }
  const broken = brokenInvariant({ step, session: snap(after[0]!), sessionBefore: snap(before[0]!), tokens, tokensBefore, sessionAddress: rec.address,
    mints: [SOL_QUOTE_MINT, MIMIR_MAINNET_COLLATERAL_MINT], reserve: o.reserve, bound: o.bound, signers: [...t.requiredSigners] as string[],
    allowedSigners: [rec.address, ...(o.asset ? [o.asset.address] : [])],
    ...(o.shortfall !== undefined ? { colaGained: { gained: (tokens[1]?.amount ?? 0n) - (tokensBefore[1]?.amount ?? 0n), shortfall: o.shortfall } } : {}),
    ...(asset ? { asset } : {}) });
  if (broken) refuse(step, broken);
  let wire = (await partiallySignMimirBetaTransactionV1({ transaction: t, signerAddress: rec.address as Address, keyPair: rec.key })).serializedTransaction;
  if (o.asset) wire = (await partiallySignMimirBetaTransactionV1({ transaction: { ...t, serializedTransaction: wire }, signerAddress: o.asset.address as Address, keyPair: o.asset.key })).serializedTransaction;
  return wire;
}

function feedFactsOf(data: Uint8Array, feed: string) {
  try { const v = decodeV1ClassicFeed(data, feed as Address); return { creator: v.owner.creator as string | null, identityAsset: v.owner.identityAsset as string | null, priced: ((v.proof?.flags ?? 0) & K.PROOF_FLAG_VALID) !== 0, composite: false }; } catch { /* composite */ }
  try { const v = decodeV1CompositeFeed(data, feed as Address); return { creator: v.config.creator as string, identityAsset: v.owner.identityAsset as string | null, priced: false, composite: true }; } catch { return null; }
}
/** One account at `commitment`; with S, a read fenced at S. Always strict evidence. */
async function account(rpc: Rpc, address: string, commitment: "confirmed" | "finalized", S?: bigint) {
  const read = rpc.getAccountInfo(address as Address, { commitment, encoding: "base64", ...(S !== undefined ? { minContextSlot: S } : {}) } as never).send();
  return evidence(S !== undefined ? await fenced(read, S) : (await read as { value?: unknown } | null)?.value);
}
async function feedFacts(rpc: Rpc, rec: SessionRecord, rpcUrl: string, commitment: "confirmed" | "finalized" = "finalized", S?: bigint): Promise<FeedFacts> {
  const feed = rec.feed ?? await ownFeed(rpc, rec, rpcUrl, commitment, S);
  if (!feed) return null;
  if (!rec.feed) rec.feed = feed;
  const raw = await account(rpc, feed, commitment, S);
  if (!raw || raw.owner !== MIMIR_MAINNET_DEPLOYMENT.mimirProgramId) return null;
  const f = feedFactsOf(raw.data, feed);
  if (!f) throw new MimirError("RPC", "the session's feed account is not decodable", "later");
  const priced = f.composite ? (await decodePrice({ address: feed, owner: raw.owner, executable: raw.executable, data: raw.data }, { slot: 0n })).status !== "none" : f.priced;
  return { creatorIsSession: f.creator === rec.address, priced, attached: f.identityAsset !== null, identityAsset: f.identityAsset };
}
/** C: the feed when its finalized identity asset is one the session signed a transfer for, or a complete Core asset the owner holds, or the session's recorded transfer is finalized-success; else undefined. */
async function finished(rpc: Rpc, rec: SessionRecord, rpcUrl: string): Promise<string | undefined> {
  const { S } = fence(await rpc.getLatestBlockhash({ commitment: "finalized" }).send());
  const f = await feedFacts(rpc, rec, rpcUrl, "finalized", S);
  if (!f?.creatorIsSession || !f.identityAsset) return undefined;
  if (rec.transferAssets?.includes(f.identityAsset)) return rec.feed;
  const a = await account(rpc, f.identityAsset, "finalized", S);
  if (!a || a.owner !== CORE || a.executable) return undefined;
  let holder: string;
  try { const v = deserializeAssetV1({ publicKey: umiKey(f.identityAsset), owner: umiKey(CORE), executable: false, lamports: umiLamports(a.lamports), data: a.data }); if (v.key !== Key.AssetV1) return undefined; holder = String(v.owner); } catch { return undefined; }
  if (holder === rec.owner) return rec.feed;
  const sent = rec.after.filter((x) => x.kind === "transfer");
  if (!sent.length) return undefined;
  const st = await statuses(rpc.getSignatureStatuses(sent.map((x) => x.signature) as never, { searchTransactionHistory: true }).send(), sent.length, S);
  return st.some((x) => x?.confirmationStatus === "finalized" && x.err === null) ? rec.feed : undefined;
}
/** The session's own feed for its args: by mint (classic), by ticker claim (index). */
async function ownFeed(rpc: Rpc, rec: SessionRecord, rpcUrl: string, commitment: "confirmed" | "finalized" = "confirmed", S?: bigint): Promise<string | undefined> {
  if (rec.kind === "feed") {
    const { existingFeeds } = await import("../create/token.js");
    const found = (await existingFeeds(String(rec.args.mint), rpcUrl)).find((e) => e.creator === rec.address)?.feed;
    if (found || S === undefined || !rec.after.some((a) => a.kind !== "buy-cola" && a.kind !== "return" && a.kind !== "transfer")) return found;
    const keys = await classicKeys(rec);
    return (await accounts(rpc.getMultipleAccounts(keys as Address[], { commitment: "finalized", encoding: "base64", minContextSlot: S } as never).send(), keys.length, S))
      .map((f, i) => strictOwn(rec, f, keys[i]!)).find(Boolean);
  }
  const { findMimirV1TickerClaimPda } = await import("../v1/build.js"), { decodeMimirTickerClaim } = await import("../beta/codecs.js");
  const [claim] = await findMimirV1TickerClaimPda(MIMIR_MAINNET_DEPLOYMENT.mimirProgramId, String(rec.args.ticker).toUpperCase());
  const held = await account(rpc, claim, commitment, S);
  if (!held || held.owner !== MIMIR_MAINNET_DEPLOYMENT.mimirProgramId) return undefined;
  const feed = decodeMimirTickerClaim(held.data).config as string;
  const f = await account(rpc, feed, commitment, S);
  if (S !== undefined) return strictOwn(rec, f, feed);
  return f && f.owner === MIMIR_MAINNET_DEPLOYMENT.mimirProgramId && feedFactsOf(f.data, feed)?.creator === rec.address ? feed : undefined;
}
/** A Mimir-owned candidate that fails both feed decoders is never absence: RPC, later. */
function strictOwn(rec: SessionRecord, f: Evidence, feed: string) {
  if (!f || f.owner !== MIMIR_MAINNET_DEPLOYMENT.mimirProgramId) return undefined;
  const facts = feedFactsOf(f.data, feed);
  if (!facts) throw new MimirError("RPC", "a Mimir account for the session's creation is not decodable", "later");
  return facts.creator === rec.address ? feed : undefined;
}
async function classicKeys(rec: SessionRecord) {
  const { deriveMimirV1ClassicFeedId, findMimirV1ClassicFeedPda } = await import("../v1/build.js");
  return Promise.all([SOL_QUOTE_MINT, "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"].flatMap((q) => Array.from({ length: 17 }, async (_, v) =>
    (await findMimirV1ClassicFeedPda(MIMIR_MAINNET_DEPLOYMENT.mimirProgramId, await deriveMimirV1ClassicFeedId(String(rec.args.mint) as Address, q as Address, v)))[0] as string)));
}

const reducedSecurity = (p: Plan) => p.warnings?.some((w) => w.startsWith("reduced security:")) ?? false;
function reviewChanged(why: string): never {
  const hint = "Review the first-price fee and security in a new session preview before approving.";
  throw new MimirError("REVIEW_CHANGED", `${why}. ${hint}`, "never", { hint });
}
function approval(cap: unknown, reducedSecurity: unknown, tariffColaRaw?: unknown) {
  if (typeof cap !== "bigint" || cap < 0n || typeof reducedSecurity !== "boolean"
    || (tariffColaRaw !== undefined && (typeof tariffColaRaw !== "bigint" || tariffColaRaw < 0n))) reviewChanged("Invalid session approval");
  return { maxRefreshFeeLamports: String(cap), reducedSecurity, ...(tariffColaRaw !== undefined ? { tariffColaRaw: String(tariffColaRaw) } : {}) };
}
/** Deposit slack never authorizes a fee or tariff increase. Preparation can also switch to spot after planning. */
function reviewedPlan(rec: SessionRecord, plan: Plan, step?: Facade.StepToSign) {
  const terms = rec.sessionApproval;
  if (terms && (typeof terms.maxRefreshFeeLamports !== "string" || !/^\d+$/.test(terms.maxRefreshFeeLamports) || typeof terms.reducedSecurity !== "boolean"
    || (terms.tariffColaRaw !== undefined && (typeof terms.tariffColaRaw !== "string" || !/^\d+$/.test(terms.tariffColaRaw)))))
    reviewChanged("Invalid stored session approval");
  const limit = big(terms?.maxRefreshFeeLamports), cap = plan.maxRefreshFeeLamports;
  const check = (fee: unknown) => {
    if (typeof fee !== "bigint" || fee < 0n || fee > limit) reviewChanged(`First-price fee is unknown or exceeds the approved ${limit} lamports`);
  };
  // Facade plans always carry args and an explicit cap, including zero.
  if (plan.args || cap !== undefined) check(cap);
  const tariffLimit = big(terms?.tariffColaRaw), tariff = plan.tariffColaRaw;
  if (typeof tariff !== "bigint" || tariff < 0n || tariff > tariffLimit) reviewChanged(`Ticker tariff is unknown or exceeds the approved ${tariffLimit} COLA raw`);
  if (reducedSecurity(plan) && !terms?.reducedSecurity) reviewChanged("The session did not approve reduced security");
  sameSelection(rec, plan);
  if (step && (step.review.maxRefreshFeeLamports !== undefined || step.review.firstPrice ||
    (cap !== undefined && (step.kind === "first-price" || step.kind === "create+price")))) check(step.review.maxRefreshFeeLamports);
  return plan;
}

/** Steps 1–2: a fresh session, sized, written, funded by the user's one legacy transfer. Then the rest of the run. */
export async function startSession(host: SessionHost, kind: "feed" | "index", { sessionApproval, ...args }: Record<string, unknown> & Pick<SessionArgs, "sessionApproval">): Promise<Created & { returnedLamports: bigint }> {
  const shown = sessionApproval?.selection;
  if (shown !== undefined && (typeof shown !== "object" || shown === null)) reviewChanged("Invalid session approval");
  const reviewed = sessionApproval === undefined ? undefined : { ...approval(sessionApproval?.maxRefreshFeeLamports, sessionApproval?.reducedSecurity, sessionApproval?.tariffColaRaw),
    ...shown ? { selection: selectionOf(shown) } : {} };
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) unavailable("no WebCrypto");
  const wallet = host.wallet?.legacy ? host.wallet : unavailable("the wallet cannot sign a legacy transaction");
  const owner = wallet.address() ?? (() => { throw new MimirError("NO_WALLET", "the wallet is not connected", "never"); })();
  const pending = (address?: string) => Object.assign(new MimirError("PENDING", `session ${address ?? "(starting)"} for the same creation is not finished`, "later"),
    address ? { session: address, hint: `Session ${address}: call resumeSessions() to finish or refund it.` } : { hint: "The same creation is starting in another tab: call resumeSessions() later." });
  const id = creationId(kind, args);
  const out = await host.store.lock(await identity(owner, kind, args), async () => {
    const end = Date.now() + (host.fundOutageMs ?? FUND_OUTAGE_MS), left = () => end - Date.now();
    for (const same of (await host.store.list()).filter((r) => !r.done && r.owner === owner && r.kind === kind && creationId(r.kind, r.args) === id))
      if (!same.fund.superseded && !await timed(onlyReturnLeft(host, same), left()).catch(() => false) && !await supersede(host, same, left())) throw pending(same.address);
    return startLocked(host, kind, args, owner, subtle, reviewed);
  });
  return out ?? (() => { throw pending(); })();
}
const deadlineOf = (r: SessionRecord) => big(r.fund.deadlineHeight ?? r.fund.lastValidBlockHeight);
/** A funding attempt that can still land by its persisted, non-zero deadline. A failed read throws. */
const liveAttempt = async (rpc: Rpc, r: SessionRecord, ms: number) => !r.fund.settled && deadlineOf(r) > 0n && await timed(height(rpc), ms) <= deadlineOf(r);
/** No live attempt and no creation step: a new session takes over, and this record is only swept. Any failed read keeps it blocking. */
async function supersede(host: SessionHost, r: SessionRecord, ms: number) {
  return await host.store.lock(r.address, async () => {
    const rec = await host.store.get(r.address);
    if (!rec || rec.after.length || await liveAttempt(rpcOf(host), rec, ms).catch(() => true)) return false;
    rec.fund.superseded = true;
    await host.store.put(rec);
    return true;
  }) === true;
}
/** E: a record whose only unfinished part is its return: its last step is a signed return, no CREATE may land, and its feed is absent or attached at finalized. */
async function onlyReturnLeft(host: SessionHost, r: SessionRecord) {
  if (r.after.at(-1)?.kind !== "return" || r.fund.open) return false;
  const rpc = rpcOf(host);
  try {
    if (!await mayHaveCreated(rpc, r, host.rpcUrl)) return true;
    const { S } = fence(await rpc.getLatestBlockhash({ commitment: "finalized" }).send());
    return !!(await feedFacts(rpc, { ...r }, host.rpcUrl, "finalized", S))?.attached;
  } catch { return false; }
}
async function startLocked(host: SessionHost, kind: "feed" | "index", args: Record<string, unknown>, owner: string, subtle: SubtleCrypto, reviewed?: SessionRecord["sessionApproval"]): Promise<Created & { returnedLamports: bigint }> {
  const key = await subtle.generateKey("Ed25519", false, ["sign", "verify"]).catch(() => unavailable("no Ed25519 in WebCrypto")) as CryptoKeyPair;
  const address = await getAddressFromPublicKey(key.publicKey);
  if (isOffCurveAddress(owner as Address) || owner === address) throw new MimirError("INVALID_INPUT", "the owner must be a wallet address", "never");
  const rec: SessionRecord = { v: 1, address, key, owner, kind, args, colaCap: "0", firstTransfer: "0", fund: { lastValidBlockHeight: "0" }, after: [], createdAt: Date.now() };
  const untagged = host;
  host = tagged(host, address);
  const out = await host.store.lock(address, async () => {
    const rpc = rpcOf(host);
    const d = await checkedDeposit(host, rpc, rec, owner);
    host = tagged(untagged, address, d.plan.feed);
    const initial = approval(d.plan.maxRefreshFeeLamports ?? 0n, reducedSecurity(d.plan), d.plan.tariffColaRaw);
    rec.sessionApproval = { ...reviewed ? { ...reviewed, tariffColaRaw: reviewed.tariffColaRaw ?? initial.tariffColaRaw } : initial,
      selection: reviewed?.selection ?? selectionOf(d.first ?? d.plan) };
    reviewedPlan(rec, d.plan);
    rec.colaCap = String(d.colaCap); rec.firstTransfer = String(d.terms.firstTransfer);
    if (d.rate) rec.rate = d.rate;
    await fund(host, rpc, rec, d.lamports, 0n, shownWarnings(d.plan.warnings));
    return continueSession(host, rec, true);
  }).catch((e) => {
    if (!rec.fund.want) throw e;
    throw sessionError(address, e);
  });
  return out ?? unavailable("the session is locked by another run");
}

/** §4 sizing, shared by the run and the dry run: the plan with this payer, a live COLA quote, the one deposit. */
export async function sizeDeposit(host: Pick<SessionHost, "plan" | "buildSwap">, rpc: Rpc, rec: Pick<SessionRecord, "address" | "kind" | "args"> & Partial<SessionRecord>, extra: object = {}) {
  const plan = await planAgainWhileBusy(() => host.plan(rec as SessionRecord, extra));
  const rent = (n: bigint) => readRentExemptLamports(rpc as never, n);
  const [rent0, rent165] = await Promise.all([rent(0n), rent(165n)]);
  const firstTransfer = firstTransferLamports((n) => rent0 + n * ((rent165 - rent0) / 165n));
  let colaIn = 0n, rate: SessionRecord["rate"];
  if (plan.tariffColaRaw > 0n) {
    const { sizeCollateralPurchaseQuote } = await import("../create/collateral-quote.js");
    const route = await sizeCollateralPurchaseQuote({ buildSwap: host.buildSwap ?? jupiterSwapBuild(), authority: rec.address as Address, collateralMint: MIMIR_MAINNET_COLLATERAL_MINT,
      collateralTokenAccount: (await sessionAtas(rpc, rec.address)).cola as Address, shortfallRaw: plan.tariffColaRaw, maxInputLamports: 1_000_000_000n });
    colaIn = route?.inputLamports ?? 0n;
    if (route) rate = { lamports: String(route.inputLamports), raw: String(route.minimumOutputRaw) };
  }
  const terms = { planLamports: plan.totalLamports, tokenAccountRent: plan.tariffColaRaw > 0n ? rent165 : 0n, rentMin0: rent0, colaIn, firstTransfer };
  return { plan, terms, rate, ...deposit(terms) };
}
/** The sizing of a session address without SOL: its first price is simulated with `owner` paying the fee and lending the deposit; `first`, the plan before. */
async function checkedDeposit(host: Pick<SessionHost, "plan" | "buildSwap">, rpc: Rpc, rec: Pick<SessionRecord, "address" | "kind" | "args">, owner?: string) {
  const d = await sizeDeposit(host, rpc, rec);
  return d.plan.unchecked && owner ? { ...await sizeDeposit(host, rpc, rec, { simulation: { payer: owner, lamports: d.lamports } }), first: d.plan } : { ...d, first: undefined };
}
type Selection = NonNullable<SessionRecord["sessionApproval"]>["selection"];
/** What a plan (or a preview) selects: an index's components, else each pool with its recipe. */
function selectionOf(p: unknown): NonNullable<Selection> {
  const { args, components } = p as { args?: { pools?: unknown; recipe?: unknown }; components?: unknown };
  if (Array.isArray(components)) return { components: components.map((c) => String((c as { feed?: unknown } | undefined)?.feed)) };
  const pools = Array.isArray(args?.pools) ? args.pools.map(String) : [], recipe = args?.recipe;
  return { pools, recipe: pools.map((_, i) => String(Array.isArray(recipe) ? recipe[i] : recipe ?? "default")) };
}
/** A plan that creates selects what the session was shown: the same components, else the same pools with the same recipes, or the shown
 *  recipes' own fallback to spot (approved apart, `reducedSecurity`). */
function sameSelection(rec: SessionRecord, plan: Plan) {
  const shown = rec.sessionApproval?.selection;
  if (!shown || plan.steps?.every((x) => x.kind !== "create" && x.kind !== "create+price")) return;
  const got = selectionOf(plan), text = (xs?: readonly string[]) => xs?.length ? xs.join(", ") : "none";
  const sorted = (xs?: readonly string[]) => JSON.stringify(Array.isArray(xs) ? [...xs].sort() : []);
  const pairs = (x: NonNullable<Selection>) => sorted(x.pools?.map((pool, i) => `${pool} ${x.recipe?.[i]}`));
  const spot = reducedSecurity(plan) && !!got.recipe?.every((r) => r === "default");
  const changed = [...JSON.stringify(got.components ?? []) !== JSON.stringify(shown.components ?? []) ? [`components ${text(got.components)} instead of ${text(shown.components)}`] : [],
    ...sorted(got.pools) !== sorted(shown.pools) ? [`pools ${text(got.pools)} instead of ${text(shown.pools)}`]
      : !spot && pairs(got) !== pairs(shown) ? [`recipes ${text(got.recipe)} instead of ${text(shown.recipe)}`] : []];
  if (changed.length) reviewChanged(`Since the selection shown, the plan selects ${changed.join(" and ")}${rec.fund.want ? "" : "; nothing was funded"
  }. Pass the pools and recipes to keep, or approve the new selection`);
}
/** Sizes the deposit and checks the first price with the owner lending; the start checks the exact deposit again. */
export async function previewSession(host: Pick<SessionHost, "rpcUrl" | "plan" | "buildSwap" | "wallet">, kind: "feed" | "index", args: Record<string, unknown>) {
  const address = bs58.encode(globalThis.crypto.getRandomValues(new Uint8Array(32)));
  const rpc = rpcOf(host), owner = host.wallet?.address();
  let lamports = 0n;
  if (owner) {
    const [[account], rent0] = await Promise.all([read(rpc, [owner]), readRentExemptLamports(rpc, 0n)]);
    const available = (account?.lamports ?? 0n) - rent0 - 3n * FUND_FEE - MIMIR_BETA_TRANSACTION_V1_MIN_PRIORITY_FEE_LAMPORTS;
    lamports = available < ONE_SOL ? available : ONE_SOL;
  }
  const d = await sizeDeposit(host, rpc, { address, kind, args }, owner && lamports > 0n ? { simulation: { payer: owner, lamports } } : {});
  return { ...d.plan, session: { depositLamports: d.lamports, terms: d.terms } };
}

/** Step 2: one legacy SystemProgram.transfer(owner → session). The prompt opens right after the blockhash; one more prompt only when the first cannot land: a sign-only call that threw, or our signed wire proven excluded. */
async function fund(host: SessionHost, rpc: Rpc, rec: SessionRecord, lamports: bigint, have: bigint, warnings: string[] = []) {
  const web3 = await import("@solana/web3.js");
  for (let attempt = 0; ; attempt++) if (await fundOnce(host, rpc, rec, lamports, have, web3, attempt > 0, warnings) === "landed") return;
}
const expiryError = (e: unknown) => /blockhash|block height|expired/i.test(String((e as Error)?.message ?? e));
const FUND_OUTAGE_MS = 150_000;
/** Rejects after `ms`: an RPC that never answers counts as a failed read. */
function timed<T>(work: PromiseLike<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(reject, Math.max(ms, 0), new Error("the RPC did not answer")); })]).finally(() => clearTimeout(timer));
}
const FUND_FEE = 5_000n;
/** A funding attempt that has not landed and is not proven unable to land. Older records carry no `want`: their first landing shows in `after`. */
const fundUnresolved = (r: SessionRecord) => !r.fund.settled && (r.fund.want !== undefined || !!r.fund.open || (!r.after.length && big(r.fund.lastValidBlockHeight) > 0n));
async function fundOnce(host: SessionHost, rpc: Rpc, rec: SessionRecord, lamports: bigint, have: bigint, web3: typeof import("@solana/web3.js"), retry: boolean, warnings: string[]): Promise<"landed" | "retry"> {
  const { Transaction, SystemProgram, PublicKey, ComputeBudgetProgram } = web3;
  if (big(rec.funded) + lamports > ONE_SOL) throw new MimirError("SESSION_UNAVAILABLE", `the session's payments would reach ${big(rec.funded) + lamports} lamports, above 1 SOL`, "never");
  const outage = host.fundOutageMs ?? FUND_OUTAGE_MS, want = have + lamports, prior = retry ? big(rec.fund.deadlineHeight) : undefined;
  const owned = await timed(read(rpc, [rec.owner]), outage).catch(() => undefined);
  if (owned && (owned[0]?.lamports ?? 0n) < lamports + FUND_FEE) throw new MimirError("INSUFFICIENT_SOL", `the wallet holds ${owned[0]?.lamports ?? 0n} lamports; this step needs ${lamports + FUND_FEE}`, "never", { hint: "Add SOL to the wallet, then try again. Nothing was signed." });
  rec.fund = { ...rec.fund, settled: false, reached: false, open: true, openedAt: Date.now(), want: String(want) };
  await host.store.put(rec);
  const back = await host.store.get(rec.address);
  if (back?.address !== rec.address || !back.fund.open) unavailable("the session store did not keep the record");
  await (globalThis as { navigator?: { storage?: { persist?: () => Promise<boolean> } } }).navigator?.storage?.persist?.().catch(() => false);
  let block: { blockhash: string; lastValidBlockHeight: bigint | number };
  try {
    await host.onStep?.({ kind: "fund", state: "prepared", lamports, to: rec.address, ...(retry ? { retry: true as const } : {}), ...(warnings.length ? { warnings } : {}) });
    block = (await rpc.getLatestBlockhash({ commitment: "confirmed" }).send()).value;
  } catch (e) {
    rec.fund.settled = true; delete rec.fund.open; delete rec.fund.openedAt;
    await host.store.put(rec);
    throw e;
  }
  const lvbh = BigInt(block.lastValidBlockHeight);
  rec.fund = { lastValidBlockHeight: String(block.lastValidBlockHeight), deadlineHeight: String(lvbh + 150n), open: true, openedAt: rec.fund.openedAt!, want: String(want) };
  rec.funded = String(big(rec.funded) + lamports);
  await host.store.put(rec);
  const wire = new Transaction({ feePayer: new PublicKey(rec.owner), blockhash: block.blockhash, lastValidBlockHeight: Number(block.lastValidBlockHeight) })
    .add(SystemProgram.transfer({ fromPubkey: new PublicKey(rec.owner), toPubkey: new PublicKey(rec.address), lamports })).serialize({ requireAllSignatures: false, verifySignatures: false });
  let since = Date.now();
  const left = () => outage - (Date.now() - since);
  const settle = async () => { rec.fund.settled = true; await host.store.put(rec); };
  /** The attempt cannot land: one more prompt, only while the saved deadline holds. */
  const again = async () => {
    rec.funded = String(big(rec.funded) - lamports); await settle();
    const h = await timed(height(rpc), left()).catch(() => undefined);
    if (h === undefined) throw new MimirError("PENDING", "the fund deadline cannot be checked while the RPC is failing", "later");
    if (h > big(rec.fund.deadlineHeight)) throw new MimirError("EXPIRED", "the fund transfer did not land by its deadline", "now");
    return "retry" as const;
  };
  if (prior !== undefined) {
    const h = await timed(height(rpc), outage).catch(() => undefined);
    if (h === undefined || h > prior) {
      rec.funded = String(big(rec.funded) - lamports); rec.fund.settled = true; delete rec.fund.open; delete rec.fund.openedAt;
      await host.store.put(rec);
      throw h === undefined ? new MimirError("PENDING", "the fund deadline cannot be checked while the RPC is failing", "later") : new MimirError("EXPIRED", "the fund transfer did not land by its deadline", "now");
    }
  }
  let out: { signature?: string; signed?: Uint8Array } = {}, unsent = false;
  try { out = await host.wallet!.legacy!(wire); } catch (e) {
    const cause = e instanceof LegacyFailure ? e.cause : e;
    if (e instanceof LegacyFailure ? e.unsent : e instanceof MimirError && e.code === "NO_WALLET") {
      rec.fund.settled = true;
      if (!(e instanceof LegacyFailure) || e.route !== "sign" || retry || !expiryError(cause)) throw shownError(cause);
      unsent = true;
    }
  } finally { since = Date.now(); await closeFund(host, rpc, rec, lvbh, left); }
  if (unsent) return again();
  let signature = out.signature, ours = false;
  const rebroadcast = () => timed(rpc.sendTransaction(base64(out.signed!) as never, { encoding: "base64", preflightCommitment: "confirmed" } as never).send(), left()).catch(() => undefined);
  if (out.signed) {
    const changed = async () => { await settle(); return new MimirError("REVIEW_CHANGED", "the wallet changed the fund transaction; the SDK did not send it", "never"); };
    let signed: InstanceType<typeof Transaction>;
    try { signed = Transaction.from(out.signed); } catch { throw await changed(); }
    const moves = signed.instructions.filter((i) => !i.programId.equals(ComputeBudgetProgram.programId) && i.programId.toBase58() !== LIGHTHOUSE_ASSERTION_PROGRAM), m = moves[0];
    const exact = moves.length === 1 && m!.programId.equals(SystemProgram.programId) && m!.data.length === 12 && m!.data.readUInt32LE(0) === 2 && m!.data.readBigUInt64LE(4) === lamports
      && m!.keys.length === 2 && m!.keys[0]!.pubkey.toBase58() === rec.owner && m!.keys[1]!.pubkey.toBase58() === rec.address && signed.feePayer?.toBase58() === rec.owner;
    if (!exact || !signed.signature) throw await changed();
    signature = bs58.encode(signed.signature); ours = signed.recentBlockhash === block.blockhash;
    rec.fund.signature = signature; rec.fund.ours = ours;
    await host.store.put(rec);
    await rebroadcast();
  } else if (signature) { rec.fund.signature = signature; await host.store.put(rec); }
  await host.onStep?.({ kind: "fund", state: "sent", ...(signature ? { signature } : {}) });
  let seen = -1n;
  for (;;) {
    const [[s], h] = await Promise.all([timed(read(rpc, [rec.address], "finalized"), left()).catch(() => [undefined]), timed(height(rpc), left()).catch(() => undefined)]);
    if (s !== undefined && (s?.lamports ?? 0n) >= want) break;
    if (h !== undefined && h > big(rec.fund.deadlineHeight)) throw new MimirError("EXPIRED", "the fund transfer did not land by its deadline", "now");
    let healthy = s !== undefined && h !== undefined && seen >= 0n && h > seen;
    if (s !== undefined && h !== undefined && !retry && ours && h > lvbh) {
      const excluded = await timed(fundExcluded(rpc, rec, signature, lvbh, want), left()).catch(() => undefined);
      if (excluded) return again();
      if (excluded === undefined) healthy = false;
    }
    if (h !== undefined && h > seen) seen = h;
    if (healthy) since = Date.now();
    else if (left() <= 0) throw new MimirError("PENDING", "the fund transfer cannot be checked while the RPC is failing", "later");
    if (out.signed) await rebroadcast();
    await new Promise((r) => setTimeout(r, host.rebroadcastMs));
  }
  rec.fund.reached = true; await host.store.put(rec);
  await host.onStep?.({ kind: "fund", state: "finalized", ...(signature ? { signature } : {}) });
  return "landed";
}
/** The wire can no longer land: a finalized fence past its height, then a null status (when its signature is known) and a short balance, both at or after that fence. */
async function fundExcluded(rpc: Rpc, rec: SessionRecord, signature: string | undefined, lost: bigint, want: bigint) {
  const { S, h } = fence(await rpc.getLatestBlockhash({ commitment: "finalized" }).send());
  if (h <= lost) return false;
  if (signature) {
    const [st] = await statuses(rpc.getSignatureStatuses([signature] as never, { searchTransactionHistory: true }).send(), 1, S);
    if (st !== null) return false;
  }
  const [s] = await accounts(rpc.getMultipleAccounts([rec.address] as Address[], { commitment: "finalized", encoding: "base64", minContextSlot: S } as never).send(), 1, S);
  return (s?.lamports ?? 0n) < want;
}
/** Right after the prompt: deadline = max(lvbh, height + 300); the open marker goes. */
async function closeFund(host: SessionHost, rpc: Rpc, rec: SessionRecord, lvbh: bigint, left: () => number) {
  const h = await timed(height(rpc), left()).catch(() => lvbh);
  rec.fund.deadlineHeight = String(h + 300n > lvbh ? h + 300n : lvbh);
  delete rec.fund.open;
  await host.store.put(rec);
}

const extraOf = (host: SessionHost, rec: SessionRecord) => ({ session: { keptLamports: big(rec.firstTransfer) + RETURN_FEE, maxInputLamports: big(rec.colaCap) },
  ...(host.mediaSha ?? rec.args.mediaSha ? { mediaMemoSha: host.mediaSha ?? String(rec.args.mediaSha) } : {}) });

/** Steps 3–6: re-plan (one more fund only while the user is here), today's run signed by the guard, the transfer, the clean-up. */
async function continueSession(host: SessionHost, rec: SessionRecord, live: boolean): Promise<Created & { returnedLamports: bigint }> {
  const rpc = rpcOf(host);
  let extra = extraOf(host, rec), plan!: Plan, waits = 0, rebuilds = 0, step: Facade.StepEvent["kind"] = "create+price", stopped = false;
  const pause = () => new Promise((r) => setTimeout(r, host.unpriceableWaitMs ?? 10_000));
  /** A: UNPRICEABLE (not `now`) before any CREATE may land waits for the pool, at most 8 times over the whole continuation. */
  const waitPool = async (e: unknown) => {
    if (!(e instanceof MimirError) || e.code !== "UNPRICEABLE" || e.retry === "now" || waits >= UNPRICEABLE_RETRIES || await mayHaveCreated(rpc, rec, host.rpcUrl)) return false;
    try { await host.onStep?.({ kind: step, state: "waiting", reason: "unpriceable", attempt: ++waits }); } catch (error) { stopped = true; throw error; }
    await pause();
    return true;
  };
  /** A `now` error rebuilds from fresh reads, a temporary one after a pause, at most REBUILDS times over the whole continuation; then the
   *  session refunds, or after a temporary one stays pending for resumeSessions(). */
  const rebuild = async (e: unknown) => {
    if (!(e instanceof MimirError) || (e.retry !== "now" && !temporary(e)) || rebuilds++ >= REBUILDS) return false;
    if (e.retry !== "now") await pause();
    return true;
  };
  const replan = async () => { for (;;) try { plan = reviewedPlan(rec, await host.plan(rec, extra)); return; } catch (e) { if (!await waitPool(e) && !await rebuild(e)) throw e; } };
  const planFailed = (e: unknown) => stopped ? Promise.reject(e) : e instanceof MimirError && e.code === "UNPRICEABLE" ? refund(host, rpc, rec, e) : replanFailed(host, rpc, rec, e);
  try { await replan(); } catch (e) { return planFailed(e); }
  const [rent0, rent165, [s]] = await Promise.all([readRentExemptLamports(rpc as never, 0n), readRentExemptLamports(rpc as never, 165n), read(rpc, [rec.address])]);
  const held = plan.tariffColaRaw > 0n ? await colaBalance(rpc, rec) : 0n;
  let reuse = plan.steps[0]?.kind === "buy-cola" && plan.tariffColaRaw > 0n && held < plan.tariffColaRaw ? await landedBuys(rpc, rec, plan.tariffColaRaw) : [];
  if (!reuse.length) plan = await noBuy(rpc, rec, plan, held);
  const buys = plan.steps.some((x) => x.kind === "buy-cola") && !reuse.length;
  const skipped = reuse.length ? plan.steps.filter((x) => x.kind === "buy-cola").reduce((n, x) => n + x.costLamports, 0n) : 0n;
  const needOf = (p: Plan, capLamports: bigint) => p.totalLamports - skipped + (buys ? rent165 + capLamports : 0n) + rent0 + big(rec.firstTransfer) + RETURN_FEE;
  const have = s?.lamports ?? 0n;
  let raisedCap: bigint | undefined;
  const capMoved = (cap: bigint) => refund(host, rpc, rec, new MimirError("REVIEW_CHANGED", `COLA purchase cap rose from ${rec.colaCap} to ${cap} lamports, above the approved cap`, "never"));
  const cantFund = (n: bigint) => refund(host, rpc, rec, new MimirError("SESSION_UNAVAILABLE", `the plan now needs ${n} lamports, above the session's ${have}, and a resume cannot ask the wallet for more`, "never"));
  if (buys && plan.tariffColaRaw > held) {
    const { sizeCollateralPurchaseQuote } = await import("../create/collateral-quote.js");
    const route = await sizeCollateralPurchaseQuote({ buildSwap: host.buildSwap ?? jupiterSwapBuild(), authority: rec.address as Address, collateralMint: MIMIR_MAINNET_COLLATERAL_MINT,
      collateralTokenAccount: (await sessionAtas(rpc, rec.address)).cola as Address, shortfallRaw: plan.tariffColaRaw - held, maxInputLamports: 1_000_000_000n }).catch(() => undefined);
    const cap = route ? (route.inputLamports * 105n + 99n) / 100n : 0n;
    if (cap > big(rec.colaCap)) {
      const nextNeed = needOf(plan, cap);
      if (nextNeed <= have) return capMoved(cap);
      if (!live) return cantFund(nextNeed);
      raisedCap = cap;
      extra = extraOf(host, { ...rec, colaCap: String(cap) });
      try { await replan(); } catch (e) { return planFailed(e); }
    }
  }
  const need = needOf(plan, raisedCap ?? big(rec.colaCap));
  if (raisedCap !== undefined && need <= have) return capMoved(raisedCap);
  if (need > have) {
    if (!live) return cantFund(need);
    const prevCap = rec.colaCap;
    if (raisedCap !== undefined) { rec.colaCap = String(raisedCap); await host.store.put(rec); }
    try { await fund(host, rpc, rec, need - have, have, shownWarnings(plan.warnings)); } catch (e) {
      if (e instanceof MimirError && e.code === "PENDING") throw e;
      if (raisedCap !== undefined) { rec.colaCap = prevCap; await host.store.put(rec); }
      if (e instanceof MimirError && e.code === "EXPIRED") throw e;
      return refund(host, rpc, rec, e);
    }
  }
  const planned = { current: plan };
  let first: Plan | undefined = plan, signed: SessionRecord["after"][number] | undefined;
  const sign: Facade.SignStep = async (step) => {
    const p = reviewedPlan(rec, planned.current, step), cost = (p.steps[step.index]?.kind === step.kind ? p.steps[step.index] : p.steps.find((x) => x.kind === step.kind))?.costLamports ?? step.review.debitLamports;
    const reserve = rent0 + big(rec.firstTransfer) + RETURN_FEE;
    const shortfall = step.kind === "buy-cola" ? p.tariffColaRaw - await colaBalance(rpc, rec) : 0n;
    if (step.kind === "buy-cola" && shortfall <= 0n) throw new MimirError("PENDING", "the session already holds the tariff's COLA; nothing was signed", "later");
    const o = step.kind === "buy-cola" ? { bound: big(rec.colaCap) + step.review.networkFeeLamports + 2n * rent165, reserve, shortfall } : { bound: cost + STEP_SLACK, reserve };
    if (step.review.cola && step.review.cola.inputLamports > big(rec.colaCap)) refuse(step.kind, "the purchase input is above the session cap");
    const wire = await guarded(rpc, rec, step.kind, step.transaction, o);
    signed = { kind: step.kind, signature: signatureOf(step.transaction, wire), lastValidBlockHeight: String(step.transaction.lastValidBlockHeight) };
    return wire;
  };
  const onStep = async (e: Facade.StepEvent) => {
    if (e.state === "prepared" && e.kind !== "buy-cola") { step = e.kind; rec.feed = planned.current.feed; rec.ticker = planned.current.ticker; await host.store.put(rec); }
    if (e.state === "signed" && signed) { rec.after.push(signed); signed = undefined; await host.store.put(rec); }
    try { await host.onStep?.(e); } catch (error) { stopped = true; throw error; }
  };
  let created: Created | undefined;
  // A: a CREATE step refused UNPRICEABLE before any CREATE may land waits for the pool (the landed buy reused), then refunds.
  while (!created) {
    try {
      created = await host.create(rec, async () => { if (first) { const p = first; first = undefined; return p; } return planned.current = await noBuy(rpc, rec, reviewedPlan(rec, await host.plan(rec, extra))); }, sign, onStep, reuse);
    } catch (e) {
      if (stopped || !(e instanceof MimirError) || e.code === "PENDING") throw e;
      if (await waitPool(e) || await rebuild(e)) { reuse = await landedBuys(rpc, rec); continue; }
      if (temporary(e)) throw paused(e);
      if (e.retry !== "never" && e.retry !== "now" && e.code !== "UNPRICEABLE") throw e;
      return refund(host, rpc, rec, e);
    }
  }
  const S = (created.signatures.at(-1) as { slot?: bigint } | undefined)?.slot;
  await transfer(host, rpc, rec, S ? BigInt(S) : undefined);
  const returned = await cleanup(host, rpc, rec, { action: "transfer", finished: true });
  return { ...created, returnedLamports: returned.lamports, returned };
}
const UNPRICEABLE_RETRIES = 8, REBUILDS = 3;
/** A failure that passes (RPC, a signed simulation not answered): nothing was sent, the same step can be rebuilt later. */
const temporary = (e: MimirError) => e.retry === "later" && e.code !== "UNPRICEABLE" && e.code !== "INSUFFICIENT_SOL" && e.code !== "PENDING";
const paused = (e: MimirError) => new MimirError("PENDING", `the session's run paused on a temporary failure (${e.message})`, "later", { cause: e });
/** The session's own landed purchases, from strict evidence at one finalized fence: every recorded buy finalized or expired, and (with a tariff) a finalized COLA balance covering it.
 * Short, stale, malformed or unresolved evidence throws (keep): never an empty reuse list that would buy again. */
async function landedBuys(rpc: Rpc, rec: SessionRecord, tariff?: bigint) {
  const buys = rec.after.filter((a) => a.kind === "buy-cola");
  if (!buys.length) return [];
  const { S, h } = fence(await rpc.getLatestBlockhash({ commitment: "finalized" }).send());
  const s = await statuses(rpc.getSignatureStatuses(buys.map((b) => b.signature) as never, { searchTransactionHistory: true }).send(), buys.length, S);
  if (buys.some((b, i) => s[i] ? s[i]!.confirmationStatus !== "finalized" : h <= big(b.lastValidBlockHeight))) throw new MimirError("PENDING", "the session's purchase is not finalized yet", "later");
  const ok = buys.filter((_, i) => s[i] && s[i]!.err === null);
  if (!ok.length || tariff === undefined) return ok;
  const { cola } = await sessionAtas(rpc, rec.address, S), [c] = await accounts(rpc.getMultipleAccounts([cola] as Address[], { commitment: "finalized", encoding: "base64", minContextSlot: S } as never).send(), 1, S);
  const held = c ? sessionToken(cola, c, rec.address, MIMIR_MAINNET_COLLATERAL_MINT)?.amount : 0n;
  if (held === undefined) throw new MimirError("RPC", `the session token account ${cola} is not decodable`, "later");
  return held >= tariff ? ok : [];
}
/** « A CREATE may have landed » unless every CREATE-family signature is finalized failed or finalized expired and the own-feed read at finalized is negative. Read errors throw (keep). */
async function mayHaveCreated(rpc: Rpc, rec: SessionRecord, rpcUrl: string) {
  const creates = rec.after.filter((a) => a.kind !== "buy-cola" && a.kind !== "return" && a.kind !== "transfer");
  // One finalized answer gives both the fence slot S and its block height (lastValidBlockHeight = height + 150).
  const { S, h } = fence(await rpc.getLatestBlockhash({ commitment: "finalized" }).send());
  if (creates.length) {
    const s = await statuses(rpc.getSignatureStatuses(creates.map((a) => a.signature) as never, { searchTransactionHistory: true }).send(), creates.length, S);
    if (creates.some((a, i) => s[i] ? !(s[i]!.err !== null && s[i]!.confirmationStatus === "finalized") : h <= big(a.lastValidBlockHeight))) return true;
  }
  if (rec.feed) return !!strictOwn(rec, await account(rpc, rec.feed, "finalized", S), rec.feed);
  return creates.length > 0 && !!await ownFeed(rpc, rec, rpcUrl, "finalized", S);
}
/** The session's COLA, strictly at a finalized fence; short, stale or undecodable throws (keep). */
async function colaBalance(rpc: Rpc, rec: SessionRecord) {
  const { cola, S } = await sessionAtas(rpc, rec.address), [a] = await accounts(rpc.getMultipleAccounts([cola] as Address[], { commitment: "finalized", encoding: "base64", minContextSlot: S } as never).send(), 1, S);
  const held = a ? sessionToken(cola, a, rec.address, MIMIR_MAINNET_COLLATERAL_MINT)?.amount : 0n;
  if (held === undefined) throw new MimirError("RPC", `the session token account ${cola} is not decodable`, "later");
  return held;
}
/** A plan whose buy the session's own finalized COLA already covers: the same plan without the buy. */
async function noBuy(rpc: Rpc, rec: SessionRecord, p: Plan, held?: bigint): Promise<Plan> {
  if (p.tariffColaRaw <= 0n || !p.steps.some((x) => x.kind === "buy-cola") || (held ?? await colaBalance(rpc, rec)) < p.tariffColaRaw) return p;
  const steps = p.steps.filter((x) => x.kind !== "buy-cola");
  return { ...p, steps, prompts: steps.length, totalLamports: steps.reduce((n, x) => n + x.costLamports, 0n) } as Plan;
}

/** A failed re-plan: FEED_EXISTS of the session's own feed resumes it; a final refusal refunds; anything else keeps the record. */
async function replanFailed(host: SessionHost, rpc: Rpc, rec: SessionRecord, e: unknown): Promise<never> {
  const err = MimirError.from(e);
  if (err.code === "FEED_EXISTS" || err.code === "TICKER_TAKEN") {
    const own = await ownFeed(rpc, rec, host.rpcUrl).catch(() => undefined);
    if (own) { rec.feed = own; await host.store.put(rec); throw Object.assign(new MimirError("PENDING", `the session's own feed ${own} exists: resume finishes it`, "later"), { own: true }); }
  }
  if (err.retry === "never" || err.retry === "now") return refund(host, rpc, rec, err);
  throw temporary(err) ? paused(err) : err;
}

async function refund(host: SessionHost, rpc: Rpc, rec: SessionRecord, cause: unknown): Promise<never> {
  if (await mayHaveCreated(rpc, rec, host.rpcUrl)) throw cause;
  const c = MimirError.from(cause), detail = (() => {
    try { return typeof c.cause === "string" ? c.cause : c.cause instanceof Error ? c.cause.message : c.cause == null ? "" : JSON.stringify(c.cause, (_k, v) => typeof v === "bigint" ? String(v) : v); }
    catch { return ""; }
  })();
  const why: SessionCause = { code: String(c.code), message: c.message, ...(c.components ? { components: c.components } : {}), ...(c.pools ? { pools: c.pools } : {}),
    ...(c.size ? { size: c.size } : {}), ...(c.rows ? { rows: c.rows } : {}), ...(detail && detail !== c.message ? { detail } : {}) };
  const r = await cleanup(host, rpc, rec, { action: "refund", finished: false, cause: why });
  throw Object.assign(new MimirError("SESSION_REFUNDED", `nothing was created; ${r.lamports} lamports went back to ${rec.owner} (${c.message})`, "never", { cause }),
    { returnedLamports: r.lamports, colaRaw: r.colaRaw, burnedColaRaw: r.burnedColaRaw, left: r.left, cause: why, finished: false });
}

/** Step 5: 8004 register + pointer + tag 96 + Core TransferV1(→ owner), one TxV1 with a fresh asset key. */
async function transfer(host: SessionHost, rpc: Rpc, rec: SessionRecord, S?: bigint) {
  const facts = await feedFacts(rpc, rec, host.rpcUrl, "confirmed", S);
  if (!facts?.creatorIsSession) throw new MimirError("PENDING", "the session's feed is not readable yet", "later");
  const proven = async () => { if (!await finished(rpc, rec, host.rpcUrl)) throw new MimirError("PENDING", "the session's feed transfer is not finalized yet", "later"); };
  if (facts.attached) return proven();
  if (!facts.priced) throw new MimirError("UNPRICEABLE", "the session's feed has no price yet", "later");
  const key = await crypto.subtle.generateKey("Ed25519", false, ["sign", "verify"]) as CryptoKeyPair, asset = await getAddressFromPublicKey(key.publicKey);
  (rec.transferAssets ??= []).push(asset); await host.store.put(rec);
  const agentUri = host.agentUri ? await host.agentUri(rec.feed!) : "";
  const { buildMimirBetaComputeUnitLimitInstruction } = await import("../beta/liveAbi.js");
  const ixs = await transferFeedInstructions({ deployment: MIMIR_MAINNET_DEPLOYMENT as never, feed: rec.feed! as Address, record: { creator: rec.address as Address, identityAsset: null },
    sender: rec.address as Address, recipient: rec.owner as Address, newAsset: asset, agentUri });
  const t = await compile(rpc, rec.address, [buildMimirBetaComputeUnitLimitInstruction(400_000), ...ixs]);
  await host.onStep?.({ kind: "transfer", state: "prepared" });
  const rent0 = await readRentExemptLamports(rpc as never, 0n);
  const wire = await guarded(rpc, rec, "transfer", t, { bound: big(rec.firstTransfer) + STEP_SLACK, reserve: rent0, asset: { address: asset, key }, feed: rec.feed! });
  await land(host, rpc, rec, "transfer", t, wire);
  await proven();
}

const u64 = (n: bigint) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, n, true); return b; };
const ix = (programAddress: string, accounts: [string, boolean, boolean][], data: Uint8Array): MimirBetaInstruction =>
  ({ programAddress: programAddress as Address, accounts: accounts.map(([address, isWritable, isSigner]) => ({ address: address as Address, isWritable, isSigner })), data }) as MimirBetaInstruction;

/** §3.1: every token account handled, then all SOL to the owner with the exact fee: the session ends at 0. */
async function cleanup(host: SessionHost, rpc: Rpc, rec: SessionRecord, end: { action: SessionOutcome["action"]; finished?: boolean; cause?: SessionOutcome["cause"] }): Promise<{ lamports: bigint; colaRaw: bigint; burnedColaRaw: bigint; left: string[] }> {
  const { wsol, cola, S: S0 } = await sessionAtas(rpc, rec.address), tokenAtas = [wsol, cola];
  const raw = await accounts(rpc.getMultipleAccounts([rec.address, ...tokenAtas] as Address[], { commitment: "finalized", encoding: "base64", minContextSlot: S0 } as never).send(), 3, S0);
  const expected = [SOL_QUOTE_MINT, MIMIR_MAINNET_COLLATERAL_MINT];
  for (const [i, a] of tokenAtas.entries()) if (raw[i + 1] && !sessionToken(a, raw[i + 1]!, rec.address, expected[i]!)) throw new MimirError("RPC", `the session token account ${a} is not decodable`, "later");
  const tokens = tokenAtas.map((a, i) => ({ t: token(a, raw[i + 1]!), program: TOKEN })).filter((x) => x.t) as { t: TokenAccount; program: string }[];
  const programOf = new Map(tokens.map((x) => [x.t.address, x.program]));
  const mints = [...new Set(tokens.map((x) => x.t.mint))], ownerAtas = await Promise.all(mints.map(async (m) => ata(rec.owner, m, tokens.find((x) => x.t.mint === m)!.program)));
  const strict = async (keys: string[]) => keys.length ? accounts(rpc.getMultipleAccounts(keys as Address[], { commitment: "finalized", encoding: "base64", minContextSlot: S0 } as never).send(), keys.length, S0) : [];
  const [mintReads, ataReads] = await Promise.all([strict(mints), strict(ownerAtas)]);
  const mintDec = mintReads.map((m, i) => { const d = mintDecimals(m); if (d === undefined || (mints[i] === MIMIR_MAINNET_COLLATERAL_MINT && d !== COLA_DECIMALS)) throw new MimirError("RPC", `the mint ${mints[i]} is not a complete mint at the finalized fence`, "later"); return d; });
  const ownerAta = Object.fromEntries(mints.map((m, i) => {
    const e = ataReads[i]!, a = e ? token(ownerAtas[i]!, e) : null;
    if (e && (!a || a.mint !== m || a.owner !== rec.owner)) throw new MimirError("RPC", `the owner's token account ${ownerAtas[i]} is not decodable`, "later");
    return [m, { address: ownerAtas[i]!, exists: !!a, frozen: !!a?.frozen }]; }));
  const rent165 = await readRentExemptLamports(rpc as never, 165n);
  const actions = cleanupActions({ accounts: tokens.map((x) => x.t), ownerAta, colaMint: MIMIR_MAINNET_COLLATERAL_MINT, tokenAccountRent: rent165,
    ...(rec.rate ? { rate: { lamports: big(rec.rate.lamports), raw: big(rec.rate.raw) } } : {}) });
  const decimals = (mint: string) => mintDec[mints.indexOf(mint)]!;
  const tokenIxs = actions.flatMap((a) => tokenInstructions(a, rec, programOf.get(a.account)!, decimals(a.mint)));
  const opened = BigInt(actions.filter((a) => a.do === "open+send").length) * rent165;
  const lamports = raw[0]?.lamports ?? 0n;
  await host.onStep?.({ kind: "return", state: "prepared" });
  const rent0 = await readRentExemptLamports(rpc as never, 0n);
  const sendSol = (n: bigint) => ix(SYSTEM, [[rec.address, true, true], [rec.owner, true, false]], Uint8Array.of(2, 0, 0, 0, ...u64(n)));
  const build = async (withTokens: boolean) => {
    const pre = withTokens ? tokenIxs : [], spare = lamports - (withTokens ? opened : 0n);
    const quote = await compile(rpc, rec.address, [...pre, sendSol(spare)]);
    const fee = (await quoteTxV1Fee(rpc as never, quote, { commitment: "confirmed" })).value;
    if (fee === null) throw new MimirError("RPC", "the return fee is unavailable", "later");
    let sol = spare - BigInt(fee);
    const at = (n: bigint) => compileMimirBetaTransactionV1({ feePayer: rec.address as Address, recentBlockhash: quote.recentBlockhash, lastValidBlockHeight: quote.lastValidBlockHeight,
      instructions: [...pre, ...n > 0n ? [sendSol(n)] : []] });
    if (sol > 2n * rent0) {
      const probe = await simulate(rpc, await at(sol - 2n * rent0), [rec.address]);
      if (probe.err === null) sol = sol - 2n * rent0 + (probe.accounts[0]?.lamports ?? 0n);
    }
    const t = await at(sol);
    assertDestinations(t, rec, ownerAta);
    return { t, sol };
  };
  const attempt = async (withTokens: boolean) => {
    const { t, sol } = await build(withTokens);
    const wire = await guarded(rpc, rec, "return", t, { bound: lamports, reserve: 0n, extra: tokenAtas });
    await land(host, rpc, rec, "return", t, wire).catch((e) => { throw e instanceof MimirError && e.code === "UNKNOWN" ? Object.assign(e, { onChain: true }) : e; });
    return sol;
  };
  let sol: bigint, withTokens = tokenIxs.length > 0;
  if (lamports === 0n) sol = 0n;
  else try { sol = await attempt(withTokens); } catch (e) { if (!withTokens || !(e as { onChain?: boolean }).onChain) throw e; withTokens = false; sol = await attempt(false); }
  const closed = withTokens ? actions.filter((a) => a.do !== "leave").reduce((s, a) => s + (tokens.find((x) => x.t.address === a.account)!.t.lamports), 0n) : 0n;
  const left = actions.filter((a) => !withTokens || a.do === "leave").map((a) => a.account);
  const { S } = fence(await rpc.getLatestBlockhash({ commitment: "finalized" }).send());
  const [after, ...atas] = await accounts(rpc.getMultipleAccounts([rec.address, ...tokenAtas] as Address[], { commitment: "finalized", encoding: "base64", minContextSlot: S } as never).send(), 3, S);
  if ((after?.lamports ?? 0n) !== 0n || atas.some((a, i) => a && !left.includes(tokenAtas[i]!)))
    throw new MimirError("PENDING", "the session still holds lamports or token accounts after the return", "later");
  if (!rec.done) {
    const done = end.finished ?? await finished(rpc, rec, host.rpcUrl).then((f) => !!f, () => undefined);
    rec.outcome = { action: done === false && end.action === "cleanup" ? "refund" : end.action, ...(done && rec.feed ? { feed: rec.feed } : {}), address: rec.address, owner: rec.owner, kind: rec.kind, id: canon(rec.args), ...(done === undefined ? {} : { finished: done }), returnedLamports: String(sol + closed), at: Date.now(), ...(end.cause ? { cause: end.cause } : {}) };
    rec.done = true; await host.store.put(rec);
  }
  const done = withTokens ? actions : [];
  return { lamports: sol + closed, colaRaw: done.filter((a) => a.mint === MIMIR_MAINNET_COLLATERAL_MINT && (a.do === "send" || a.do === "open+send")).reduce((s, a) => s + a.amount, 0n),
    burnedColaRaw: done.filter((a) => a.do === "burn").reduce((s, a) => s + a.amount, 0n),
    left };
}

function tokenInstructions(a: CleanupAction, rec: SessionRecord, program: string, decimals: number): MimirBetaInstruction[] {
  const s = rec.address, close = ix(program, [[a.account, true, false], [rec.owner, true, false], [s, false, true]], Uint8Array.of(9));
  const send = (to: string) => ix(program, [[a.account, true, false], [a.mint, false, false], [to, true, false], [s, false, true]], Uint8Array.of(12, ...u64(a.amount), decimals));
  switch (a.do) {
    case "close": return [close];
    case "send": return [send(a.to!), close];
    case "open+send": return [ix(ATA_PROGRAM, [[s, true, true], [a.to!, true, false], [rec.owner, false, false], [a.mint, false, false], [SYSTEM, false, false], [program, false, false]], Uint8Array.of(1)), send(a.to!), close];
    case "burn": return [ix(program, [[a.account, true, false], [a.mint, true, false], [s, false, true]], Uint8Array.of(8, ...u64(a.amount))), close];
    default: return [];
  }
}
/** §6 return: every Close goes to the owner, every TransferChecked to the owner's canonical ATA, every lamport transfer to the owner. */
export function assertDestinations(t: MimirBetaUnsignedTransaction, rec: { address: string; owner: string }, ownerAta: Record<string, { address: string }>) {
  const atas = new Set(Object.values(ownerAta).map((x) => x.address));
  for (const i of t.instructions as readonly MimirBetaInstruction[]) {
    const p = i.programAddress as string, tag = i.data[0], at = (k: number) => i.accounts[k]?.address as string;
    if (p === SYSTEM && tag === 2 && at(1) !== rec.owner) refuse("return", "a lamport transfer to a stranger");
    if (p === ATA_PROGRAM && (i.data.length !== 1 || tag !== 1 || at(0) !== rec.address || at(2) !== rec.owner || !at(3) || ownerAta[at(3)]?.address !== at(1)))
      refuse("return", "an associated token instruction other than the owner's canonical CreateIdempotent");
    if (p !== SYSTEM && p !== ATA_PROGRAM && !p.startsWith("ComputeBudget")) {
      if (tag === 9 && at(1) !== rec.owner) refuse("return", "a close to a stranger");
      if (tag === 12 && !atas.has(at(2))) refuse("return", "a token transfer to a stranger");
      if (tag !== 9 && tag !== 12 && tag !== 8) refuse("return", `token instruction ${tag}`);
    }
  }
}

/** §5 facts for one record, all from chain; a read error yields "keep". */
export async function chainFacts(rpc: Rpc, rec: SessionRecord, rpcUrl: string) {
  const { S, h } = fence(await rpc.getLatestBlockhash({ commitment: "finalized" }).send());
  const unresolved = fundUnresolved(rec), sigs = [...rec.after.map((a) => a.signature), ...(unresolved && rec.fund.signature ? [rec.fund.signature] : [])];
  const st = sigs.length ? await statuses(rpc.getSignatureStatuses(sigs as never, { searchTransactionHistory: true }).send(), sigs.length, S) : [];
  let settled = false;
  if (unresolved) {
    const [own] = await accounts(rpc.getMultipleAccounts([rec.address] as Address[], { commitment: "finalized", encoding: "base64", minContextSlot: S } as never).send(), 1, S);
    const status = rec.fund.signature ? st[rec.after.length] : undefined, lamports = own?.lamports ?? 0n;
    settled = status?.confirmationStatus === "finalized" || (!!rec.fund.ours && status === null && h > big(rec.fund.lastValidBlockHeight));
    if (!settled && !rec.fund.reached && !rec.done && !rec.fund.superseded && lamports < big(rec.fund.want ?? "1") && deadlineOf(rec) > 0n && h <= deadlineOf(rec))
      return { feed: null, pending: true, lamports, tokenAccounts: 0, height: h, heights: [] };
  }
  // A non-final status stays pending until finalized; an unknown one expires only against the finalized height.
  const pending = rec.after.some((a, i) => st[i] ? st[i]!.confirmationStatus !== "finalized" : h <= big(a.lastValidBlockHeight));
  const { wsol, cola } = await sessionAtas(rpc, rec.address, S);
  const [s, w, c] = await accounts(rpc.getMultipleAccounts([rec.address, wsol, cola] as Address[], { commitment: "finalized", encoding: "base64", minContextSlot: S } as never).send(), 3, S);
  for (const [address, a, mint] of [[wsol, w, SOL_QUOTE_MINT], [cola, c, MIMIR_MAINNET_COLLATERAL_MINT]] as const)
    if (a && !sessionToken(address, a, rec.address, mint)) throw new MimirError("RPC", `the session token account ${address} is not decodable`, "later");
  return { feed: await feedFacts(rpc, rec, rpcUrl, "finalized", S), pending, ...(settled ? { fundSettled: true } : {}), lamports: s?.lamports ?? 0n, tokenAccounts: Number(!!token(wsol, w!)) + Number(!!token(cola, c!)), height: h,
    heights: [...rec.after.map((a) => big(a.lastValidBlockHeight)), ...(rec.fund.settled || settled ? [] : [deadlineOf(rec)])] };
}

/** Finish or refund every session in the store, each under its lock. */
export type Resumed = { address: string; action: Action | "error" | "missing" | "unknown" | "busy"; owner?: string; kind?: "feed" | "index"; returnedLamports?: bigint; error?: MimirError;
  /** Clean-up results: true after the NFT transfer landed (with `feed`), false for a refund (with its `cause`). */
  finished?: boolean; feed?: string; cause?: SessionCause; left?: string[]; burnedColaRaw?: bigint;
  /** This record no longer holds its creation: a click may start a new session. */
  retired?: boolean;
  /** The stored outcome of a finished record, only beside a current-chain decision of wait / keep / delete. */
  history?: SessionHistory };
export type SessionHistory = { action: SessionOutcome["action"]; finished: boolean; returnedLamports: bigint; feed?: string; cause?: SessionCause };
/** A stored outcome counts only when well-formed, bound to its own record's address, owner, kind, creation and feed, and with a proven completion. */
const trusted = (rec: SessionRecord, o: SessionOutcome | undefined): o is SessionOutcome & { finished: boolean } => !!o && typeof o === "object" && ["transfer", "refund", "cleanup"].includes(o.action)
  && o.address === rec.address && o.owner === rec.owner && o.kind === rec.kind && o.id === canon(rec.args) && typeof o.finished === "boolean" && typeof o.returnedLamports === "string" && /^\d+$/.test(o.returnedLamports)
  && (o.feed === undefined || (o.finished && o.feed === rec.feed)) && (o.cause === undefined || (typeof o.cause?.code === "string" && typeof o.cause?.message === "string"));
/** A proven return without a delivered feed: the same SESSION_REFUNDED shape as a refund. */
const refundOf = (rec: SessionRecord, x: { finished?: boolean }) => {
  if (x.finished !== false) return {};
  const cause = trusted(rec, rec.outcome) && rec.outcome.cause ? rec.outcome.cause : { code: "NOT_CREATED", message: "the session returned its funds without a delivered feed" };
  return { cause, error: new MimirError("SESSION_REFUNDED", `nothing was delivered; the session's funds went back to ${rec.owner} (${cause.message})`, "never", { cause }) };
};
const history = (o: SessionOutcome): SessionHistory =>
  ({ action: o.action, finished: o.finished === true, returnedLamports: BigInt(o.returnedLamports), ...(o.feed ? { feed: o.feed } : {}), ...(o.cause ? { cause: o.cause } : {}) });
/** Every event of one session's run names it. */
const tagged = (host: SessionHost, session: string, feed?: string): SessionHost => host.onStep ? { ...host, onStep: (e) => host.onStep!({ ...e, session, ...(feed ? { feed } : {}) }) } : host;
async function resumeOne(host: SessionHost, address: string): Promise<Resumed | undefined> {
  let who: Pick<Resumed, "owner" | "kind"> = {};
  const r = await host.store.lock(address, async (): Promise<Resumed> => {
      const rec = await host.store.get(address);
      if (!rec) return { address, action: "missing" as const };
      who = { owner: rec.owner, kind: rec.kind };
      host = tagged(host, address);
      const past = rec.done && trusted(rec, rec.outcome) ? { history: history(rec.outcome) } : {};
      const rpc = rpcOf(host), prior = rec.outcome, budget = host.fundOutageMs ?? FUND_OUTAGE_MS;
      for (let round = 0; round < 4; round++) {
        let action: Action, attached = false, held = 0n;
        try {
          const f = await timed(chainFacts(rpc, rec, host.rpcUrl), budget);
          held = f.lamports;
          if (f.fundSettled) { rec.fund.settled = true; delete rec.fund.open; delete rec.fund.openedAt; await host.store.put(rec); }
          attached = !!(f.feed?.creatorIsSession && f.feed.attached); action = decide(f);
        } catch (e) { return { address: rec.address, action: "unknown" as const, error: sessionError(rec.address, e) }; }
        try {
          if (action === "wait" || action === "keep" || action === "empty") return { address: rec.address, action, ...past,
            ...(rec.fund.superseded || (!rec.after.length && !await liveAttempt(rpc, rec, budget).catch(() => true)) ? { retired: true } : {}) };
          if (action === "transfer") await transfer(host, rpc, rec);
          else if (action === "cleanup" && attached && !await finished(rpc, rec, host.rpcUrl)) throw new MimirError("PENDING", "the session's feed transfer is not proven at the finalized fence", "later");
          const completion = async () => {
            if (trusted(rec, rec.outcome) && rec.outcome.finished === true) return { finished: true, ...(rec.outcome.feed ? { feed: rec.outcome.feed } : {}) };
            const feed = await finished(rpc, rec, host.rpcUrl).catch(() => null);
            if (feed === null) return rec.outcome !== prior && trusted(rec, rec.outcome) && rec.outcome.finished === false ? { finished: false } : {};
            return { finished: !!feed, ...(feed ? { feed } : {}) }; };
          if (action === "cleanup" || action === "transfer") {
            const x = await timed(cleanup(host, rpc, rec, { action, ...(action === "transfer" || attached ? { finished: true } : {}) }), budget);
            const c = await completion();
            return { address: rec.address, action, returnedLamports: x.lamports, left: x.left, burnedColaRaw: x.burnedColaRaw, ...c, ...(action === "cleanup" ? refundOf(rec, c) : {}) };
          }
          if (rec.done || rec.fund.superseded || (fundUnresolved(rec) && !rec.after.length && held < big(rec.fund.want ?? "1")))
            await timed(refund(host, rpc, rec, new MimirError("SESSION_UNAVAILABLE", "this session no longer creates: its stray funds go back", "never")), budget);
          const done = await host.store.lock(await identity(rec.owner, rec.kind, rec.args), async () => {
            // E: while another same-args creation is active (or unknown), only a proven return-only record may clean up; any other keeps.
            const id = creationId(rec.kind, rec.args);
            for (const other of await host.store.list())
              if (other.address !== rec.address && !other.done && !other.fund.superseded && other.owner === rec.owner && other.kind === rec.kind && creationId(other.kind, other.args) === id && !await onlyReturnLeft(host, other))
                return await onlyReturnLeft(host, rec) ? { cleanup: await cleanup(host, rpc, rec, { action: "cleanup" }) } : undefined;
            return continueSession(host, rec, false);
          });
          if (!done) return { address: rec.address, action: "keep" as const };
          if ("cleanup" in done) { const x = done.cleanup as Returned, c = await completion(); return { address: rec.address, action: "cleanup" as const, returnedLamports: x.lamports, left: x.left, burnedColaRaw: x.burnedColaRaw, ...c, ...refundOf(rec, c) }; }
          return { address: rec.address, action, returnedLamports: done.returnedLamports, ...("returned" in done ? { left: (done.returned as Returned).left, burnedColaRaw: (done.returned as Returned).burnedColaRaw } : {}), ...(rec.feed ? { feed: rec.feed } : {}), ...await completion() };
        } catch (e) {
          if ((e as { own?: boolean }).own) continue;
          const error = sessionError(rec.address, e);
          const refunded = e as { returnedLamports: bigint; cause: { code: string; message: string }; left: string[]; burnedColaRaw: bigint };
          return { address: rec.address, action: error.code === "SESSION_REFUNDED" ? "cleanup" as const : "error" as const, error,
            ...(error.code === "SESSION_REFUNDED" ? { returnedLamports: refunded.returnedLamports, left: refunded.left, burnedColaRaw: refunded.burnedColaRaw, finished: false, cause: refunded.cause } : {}) };
        }
      }
      return { address: rec.address, action: "keep" as const };
      });
  return r && { ...r, ...who };
}
/** One batched read of every session and its token accounts: those holding nothing, with no step or attempt left to reconcile, need no further read. A failed read names none. */
export async function quietSessions(host: SessionHost): Promise<Resumed[]> {
  const all = await host.store.list(), rpc = rpcOf(host);
  if (!all.length) return [];
  const keys = (await Promise.all(all.map(async (r) => [r.address, await ata(r.address, SOL_QUOTE_MINT), await ata(r.address, MIMIR_MAINNET_COLLATERAL_MINT)]))).flat();
  const seen = await timed(Promise.all([read(rpc, keys), height(rpc)]), host.fundOutageMs ?? FUND_OUTAGE_MS).catch(() => undefined);
  if (!seen) return [];
  const [held, h] = seen;
  return all.flatMap((r, i): Resumed[] => held.slice(3 * i, 3 * i + 3).some((a) => a) || !(r.done || (!r.after.length && (r.fund.settled || deadlineOf(r) < h))) ? []
    : [{ address: r.address, action: "empty", owner: r.owner, kind: r.kind, ...(r.done && trusted(r, r.outcome) ? { history: history(r.outcome) } : {}), ...(r.after.length ? {} : { retired: true }) }]);
}
export async function resumeSessions(host: SessionHost): Promise<Resumed[]> {
  const out = await quietSessions(host), quiet = new Set(out.map((r) => r.address));
  for (const listed of await host.store.list()) {
    if (quiet.has(listed.address)) continue;
    const r = await resumeOne(host, listed.address);
    if (r && r.action !== "missing") out.push(r);
  }
  return out;
}
/** Only the record `address`: the same locks and store-wide identity checks as `resumeSessions`. */
export async function resumeSession(host: SessionHost, address: string): Promise<Resumed> {
  return await resumeOne(host, address) ?? { address, action: "busy" };
}
