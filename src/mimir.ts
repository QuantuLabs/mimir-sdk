import { DEFAULT_API, DEFAULT_RPC, MimirError, planAgainWhileBusy, type MimirRetry } from "./easy/error.js";
import type { Price as ChainPrice } from "./easy/price.js";
import { api, CODES, fromChain, priceFromJson, retryOf, type Price } from "./api/client.js";
import { normaliseWallet, type MimirSigner, type WalletInput } from "./wallet.js";
import type * as Facade from "./create/facade.js";
import type { BuildSwap } from "./create/collateral-quote.js";
import type { RecommendRequire } from "./create/recommend.js";
import type { SessionCause, SessionStore } from "./session/store.js";
import type { SessionEvent, SessionHost } from "./session/run.js";

export type MimirOptions = {
  /** Signs the create steps; omit for read-only. */
  wallet?: WalletInput;
  /** Your RPC: every read and transaction goes there, nothing to the Mimir API. Without it, reads use the Mimir API and transactions Solana's public RPC. */
  rpc?: string;
  /** The WebSocket for confirmations; default `rpc` with ws(s)://. */
  wsUrl?: string;
  cluster?: "mainnet" | "devnet";
  /** @advanced The Mimir API base, for self-hosting or tests. */
  api?: string;
  /** @advanced The COLA swap route; default Jupiter's keyless build. */
  buildSwap?: BuildSwap;
  /** Where temporary session wallets live (`via: "session"`); default IndexedDB with Web Locks in a browser. */
  sessionStore?: SessionStore;
};
/** Session route only: `via: "session"` forces it; `mediaSha` goes to the CREATE memo; `agentUri(feed)` gives the 8004 link before the transfer. */
export type SessionArgs = { via?: "session"; mediaSha?: string; agentUri?: (feed: string) => Promise<string>;
  /** Terms reviewed in the session dry run. Without a preview the initial deposit plan sets the limits. `selection`: the dry run itself (its
   *  `args.pools` and `args.recipe`, or its `components`), which the session then acts on; without it, the selection of its first check. */
  sessionApproval?: { maxRefreshFeeLamports: bigint; reducedSecurity: boolean; tariffColaRaw?: bigint;
    selection?: { args: { pools?: readonly string[]; recipe?: string | readonly string[] } } | { components: readonly { feed: string }[] } } };
/** The session route's exact first deposit (§4) and its terms. */
export type SessionPreview = { depositLamports: bigint; terms: { planLamports: bigint; tokenAccountRent: bigint; rentMin0: bigint; colaIn: bigint; firstTransfer: bigint } };
export type StepKind = Facade.StepKind;
export type CreateEvent = (Facade.StepEvent | SessionEvent) & { session?: string };
export type CreatedFeed = { state: "ready"; ticker: string; feed: string; price: Price;
  signatures: { kind: StepKind; signature: string; slot: bigint }[];
  /** Sum of the debits reviewed in this call. Includes the separate first-price fee cap when present. Actual charges can differ. */
  cost: { sol: string; lamports: bigint; maxRefreshFeeLamports?: bigint };
  /** Set when a listed pool is not used (« not used: », with its reason) or a native default fell back to spot (« reduced security »). */
  warnings?: string[];
  returnedLamports?: bigint;
  /** Session route: the clean-up's inventory. */
  returned?: { lamports: bigint; colaRaw: bigint; burnedColaRaw: bigint; left: string[] } };
/** Session route errors: `SESSION_REFUNDED` carries the refund's inventory and its cause; others may name the `session`. */
export type SessionError = MimirError & { session?: string; returnedLamports?: bigint; colaRaw?: bigint; burnedColaRaw?: bigint; left?: string[];
  finished?: false; cause?: SessionCause };
export type CreateFeedArgs = {
  /** The token mint to price. */
  mint: string;
  /** Override; default the token's symbol, first free of SYMBOL, SYMBOL1 … SYMBOL19. */
  ticker?: string;
  /** Force the quote pools; default the recommender's pick (prices are returned in USDC either way). */
  quote?: "USDC" | "SOL";
  pools?: string[];
  recipe?: Facade.Recipe | Facade.Recipe[];
  /** One weight per pool of `pools`, 1 to 10,000; default as `FeedArgs.weights`. */
  weights?: number[];
  require?: RecommendRequire;
  /** "new": create another feed when one exists for this token. */
  variant?: "new";
  onStep?: (event: CreateEvent) => unknown;
  /** Resume: the `signatures` of an interrupted run (or its error's); a COLA purchase that landed there is reused, never bought again. */
  after?: Resume;
} & SessionArgs;
export type FeedPlan = Facade.FeedPlan & { symbol: string };
export type IndexArgs = { ticker: string; components: Record<string, number | string> | Facade.CompositeComponent[]; quote?: "USDC" | "SOL"; onStep?: (event: CreateEvent) => unknown; after?: Resume } & SessionArgs;
type Resume = Facade.CreateOptions["after"];
/** `lastValidBlockHeight`: set on a sent step whose outcome is unknown (slot "0"); until the chain passes it, the step may still land. `sentSlot`: a slot before it was signed. */
export type StepReceiptJson = { kind: StepKind; signature: string; slot: string; lastValidBlockHeight?: string; sentSlot?: string };
/** The next unsigned step of a server-built creation, JSON-safe: no secret, no RPC URL. */
export type UnsignedStep = { kind: StepKind; index: number; of: number; payer: string; feed: string; transaction: string; lastValidBlockHeight: string;
  /** For a separate first price, debitSol is the maximum debit including maxRefreshFeeSol. */
  review: { debitSol: string; networkFeeSol: string; maxRefreshFeeSol?: string; colaMinOutRaw?: string; firstPrice: boolean; reviewHash: string } };
/** The unsigned fresh-price Transaction v1 of `buildWithFreshPrice`, JSON-safe: sign it with `mimir.sign(step)`, then send the wire through your RPC before `lastValidBlockHeight`. */
export type FreshPriceStep = Omit<UnsignedStep, "kind" | "feed"> & { kind: "fresh-price"; feeds: string[] };
/** `warnings`: set when a listed pool is not used (« not used: », with its reason) or a native default fell back to spot (« reduced security »); show it before the wallet signs. */
export type ServerStep = { state: "sign"; step: UnsignedStep; after: StepReceiptJson[]; warnings?: string[] }
  | { state: "ready"; ticker: string; feed: string; price: PriceJson; signatures: StepReceiptJson[]; cost: { sol: string }; after: StepReceiptJson[]; warnings?: string[] };
export type PriceJson = Record<string, string | number | boolean | null | object>;
type SplitArgs = { skipSend: true; payer: string; resume?: ServerStep; signed?: string };

const SOL = (l: bigint) => { const s = (l < 0n ? -l : l).toString().padStart(10, "0"); return `${l < 0n ? "-" : ""}${s.slice(0, -9)}.${s.slice(-9)}`.replace(/\.?0+$/, ""); };
const facade = () => import("./create/facade.js");
const fail = (code: "RPC" | "TICKER_MISMATCH", message: string): never => { throw new MimirError(code, message, code === "RPC" ? "later" : "never"); };
const MIN_WATCH_MS = 2_000;
/** The session route: drop the wallet route's « again with after: error.signatures » advice; the session error names resumeSessions(). */
const noAfter = (m: string) => m.replace(/\s*[^.;:]*?\bafter: `?error\.signatures`?[^.]*\.?/g, "");

/**
 * The Mimir client. `new Mimir()` reads prices from the free Mimir API; `new Mimir({ rpc })` reads on chain from your RPC only.
 * With a `wallet` it also creates feeds and indexes; transactions go to your `rpc`, else Solana's public RPC.
 */
export class Mimir {
  readonly mode: "api" | "rpc";
  readonly cluster: "mainnet" | "devnet";
  readonly #rpc: string | undefined;
  readonly #wsUrl: string | undefined;
  readonly #api: string;
  readonly #signer: MimirSigner | null;
  readonly #buildSwap: BuildSwap | undefined;
  readonly #sessionStore: SessionStore | undefined;

  constructor(opts: MimirOptions = {}) {
    if (opts.rpc !== undefined && (typeof opts.rpc !== "string" || !/^https?:\/\//.test(opts.rpc))) throw new MimirError("INVALID_INPUT", "rpc must be an http(s) URL", "never");
    this.cluster = opts.cluster ?? "mainnet";
    if (this.cluster === "devnet" && !opts.rpc) throw new MimirError("INVALID_INPUT", "devnet needs your rpc: the Mimir API serves mainnet", "never", { hint: "Pass new Mimir({ cluster: 'devnet', rpc })." });
    this.mode = opts.rpc ? "rpc" : "api";
    this.#rpc = opts.rpc;
    this.#wsUrl = opts.wsUrl;
    this.#api = opts.api ?? DEFAULT_API;
    this.#signer = opts.wallet === undefined || opts.wallet === null ? null : normaliseWallet(opts.wallet);
    this.#buildSwap = opts.buildSwap;
    this.#sessionStore = opts.sessionStore;
  }

  /** How creation signs: "wallet" (the signer signs Transaction v1), "session" (a temporary session wallet funded by one legacy transfer), or null. */
  get route(): "wallet" | "session" | null { return !this.#signer ? null : this.#signer.signsV1?.() === false ? "session" : "wallet"; }

  /** The wallet's address, or null (read-only or not connected). */
  get address(): string | null { return this.#signer?.address() ?? null; }
  get canWrite(): boolean { return this.#signer !== null; }
  toJSON() { return { mode: this.mode, cluster: this.cluster, address: this.address }; }
  [Symbol.for("nodejs.util.inspect.custom")]() { return `Mimir ${JSON.stringify(this.toJSON())}`; }

  get #txRpc() { return this.#rpc ?? DEFAULT_RPC; }
  #devnet() { if (this.cluster === "devnet") throw new MimirError("NOT_SUPPORTED", "Mimir has no published devnet deployment yet", "never", { hint: "Use cluster: 'mainnet' (the default)." }); }

  /** One price, in USDC. A ticker or a feed address. */
  async price(feedOrTicker: string): Promise<Price> { return (await this.prices([feedOrTicker]))[0]!; }

  /** Several prices in input order, in USDC. API mode: one request per 30 feeds. RPC mode: read in one slot, simulated live when not fresh. */
  async prices(list: readonly string[]): Promise<Price[]> {
    if (!Array.isArray(list) || !list.length || list.some((x) => typeof x !== "string")) throw new MimirError("INVALID_INPUT", "pass one or more tickers or feed addresses", "never");
    this.#devnet();
    let out: Price[];
    if (this.mode === "rpc") {
      const { getPrices } = await import("./easy/refresh.js");
      out = await this.#toUsdc(await getPrices(list, { rpc: this.#rpc! }));
    } else {
      const unique = [...new Set(list)], got = new Map<string, Price>();
      for (let i = 0; i < unique.length; i += 30) {
        for (const item of await api.prices(this.#api, unique.slice(i, i + 30))) {
          if ("error" in item) { const code = item.error.code ?? ""; throw new MimirError(CODES.has(code) ? code as never : "NOT_FOUND", `${item.input}: ${code || "no price"}`, retryOf(code), item.error.hint ? { hint: item.error.hint } : undefined); }
          got.set(item.input, priceFromJson(item.feed));
        }
      }
      out = list.map((x) => {
        const p = got.get(x) ?? fail("RPC", `the Mimir API answered no item for ${x}`);
        if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x) ? p.address !== x : p.ticker !== x.trim().toUpperCase()) fail("TICKER_MISMATCH", `${x} answered ${p.address} (${p.ticker})`);
        return p;
      });
    }
    return out;
  }

  /**
   * Calls `onPrice` with each price every `intervalMs` (default 5,000, minimum 2,000): one batch request per tick in API mode.
   * `onError` gets a `MimirError`; one with `retry: "never"` stops the watch. Returns the unsubscribe function.
   */
  watch(feeds: readonly string[], onPrice: (price: Price) => void, onError?: (error: MimirError) => void, opts: { intervalMs?: number } = {}): () => void {
    let stopped = false, timer: ReturnType<typeof setTimeout> | undefined;
    const every = Number.isFinite(opts.intervalMs) ? Math.min(Math.max(opts.intervalMs!, MIN_WATCH_MS), 2_147_483_647) : 5_000;
    const tick = async () => {
      try { const prices = await this.prices(feeds); if (!stopped) prices.forEach(onPrice); } catch (e) {
        const error = MimirError.from(e);
        if (!stopped) onError?.(error);
        if (error.retry === "never") stopped = true;
      }
      if (!stopped) timer = setTimeout(tick, every);
    };
    void tick();
    return () => { stopped = true; clearTimeout(timer); };
  }

  /** Your instructions behind a fresh Mimir price: [compute budget, refresh(feeds), ...yours]. Same instruction type back (kit or web3.js). */
  async withFreshPrice<I>(feeds: string | readonly string[], instructions: readonly I[], opts: { payer?: string; simulate?: boolean } = {}): Promise<I[]> {
    this.#devnet();
    const payer = opts.payer ?? this.address ?? this.#noWallet("withFreshPrice needs a payer: a wallet, or { payer }");
    const { withFreshPrice } = await import("./easy/refresh.js");
    const fresh = await withFreshPrice({ feeds, instructions: instructions as never[], payer, rpc: this.#txRpc, ...(opts.simulate ? { simulate: true } : {}) });
    if (fresh.pre) throw new MimirError("INVALID_INPUT", `this mode-7 index refresh needs ${fresh.pre.length + 1} transactions (its children do not fit one); use sendWithFreshPrice`, "never");
    return fresh.instructions as I[];
  }

  /**
   * Builds, simulates, signs with the wallet, sends and confirms one Transaction v1: [compute budget, refresh(feeds), ...yours].
   * Fits every feed, indexes included. Prices that move during the approval rebuild it once. Instructions: kit or web3.js.
   * A mode-7 index whose children do not fit one transaction sends child groups first: every transaction is approved up front, each
   * group is re-checked and lands `confirmed`, then yours must land within the index's sealed child age K (64 slots by default for
   * newly created indexes; existing indexes and explicit overrides keep their configured K).
   * A rebuild never re-sends a group whose every feed landed within K; a prompting wallet usually takes longer than K to re-approve, so then it does.
   */
  async sendWithFreshPrice<I>(feeds: string | readonly string[], instructions: readonly I[], opts: { commitment?: "confirmed" | "finalized" } = {}): Promise<{ signature: string; slot: bigint }> {
    this.#devnet();
    const payer = this.#payer(), f = await facade(), rpc = f.facadeRpc(this.#txRpc), ws = this.#wsUrl ?? this.#txRpc.replace(/^http/, "ws"), every = this.#rpc ? 1_000 : 2_000;
    const v1 = await import("./v1/build.js"), [registry] = await v1.findMimirV1RegistryPda(v1.MIMIR_V1_MAINNET_PROGRAM_ID), { base64 } = await import("./beta/bytes.js");
    const json = (v: unknown) => JSON.stringify(v, (_k, x) => typeof x === "bigint" ? Number(x) : x);
    // The signed transaction simulates with the registry fee it was built for and debits the payer at most its own plan, at the priority fee its message carries.
    const refusal = async (t: Facade.FreshPriceTx, signed: Uint8Array, message: Uint8Array): Promise<{ err?: unknown; drift?: string } | null> => {
      const [sim, before, reg] = await Promise.all([
        rpc.simulateTransaction(base64(signed) as never, { encoding: "base64", sigVerify: true, commitment: "confirmed",
          accounts: { encoding: "base64", addresses: [payer] } } as never).send().catch(() => undefined) as Promise<{ value: { err: unknown; accounts?: ({ lamports: number | bigint } | null)[] | null } } | undefined>,
        rpc.getBalance(payer as never, { commitment: "confirmed" } as never).send().then((b) => BigInt((b as { value: number | bigint }).value)).catch(() => null),
        rpc.getAccountInfo(registry, { encoding: "base64", commitment: "confirmed" } as never).send().then((x) => (x as { value: { data: [string, string] } | null }).value).catch(() => null)]);
      if (sim?.value?.err) return { err: sim.value.err };
      const after = sim?.value?.accounts?.[0];
      const drift = await f.freshPriceFeeDrift({ ...t, config: { ...t.config, priorityFeeLamports: f.priorityFeeOf(message) } }, reg ? { address: registry, data: Uint8Array.from(atob(reg.data[0]), (c) => c.charCodeAt(0)) } : null, before, after ? BigInt(after.lamports) : null);
      return drift ? { drift } : null;
    };
    const slotNow = () => rpc.getSlot({ commitment: "confirmed" } as never).send().then(BigInt);
    const mimirId = v1.MIMIR_V1_MAINNET_PROGRAM_ID as string;
    const feedsOf = (tx: { instructions: readonly { programAddress: string; data: Uint8Array; accounts?: readonly { address: string }[] }[] }) =>
      tx.instructions.filter((ix) => ix.programAddress === mimirId && ix.data[0] === 89).map((ix) => ix.accounts![0]!.address);
    const landed = { feeds: new Set<string>(), sigs: [] as string[], slot: null as bigint | null };
    const paid = () => landed.sigs.length ? `; child refreshes ${landed.sigs.join(", ")} landed and were paid` : "";
    let firstCustom: number | undefined;
    attempts: for (let attempt = 0; ; attempt++) {
      const build = () => f.freshPriceTransaction(this.#txRpc, feeds, instructions, payer);
      const t = await (landed.sigs.length ? build().catch((error: unknown) => { const e = MimirError.from(error);
        throw new MimirError(e.code, `${e.message}${paid()}`, e.retry, { name: e.name, hint: e.hint, cause: error }); }) : planAgainWhileBusy(build));
      // A group whose every feed landed within K of now (2 slots kept for the last transaction to land) is not sent again.
      const inK = landed.slot !== null && (await slotNow()) - landed.slot + 2n <= BigInt(t.childAgeSlots);
      if (!inK) Object.assign(landed, { feeds: new Set(), sigs: [], slot: null });
      const txs: (typeof t.pre)[number][] = [...t.pre.filter((g) => !feedsOf(g).every((a) => landed.feeds.has(a)) || !feedsOf(g).length), t];
      const signed: { tx: (typeof txs)[number]; wire: Uint8Array; signature: string; message: Uint8Array }[] = [];
      for (const [i, tx] of txs.entries()) {
        const wire = await this.#signer!.sign(tx, { ...freshStep(tx, payer, feeds, i, txs.length), transaction: tx });
        const { admission, signature } = await f.admitSigned(tx, payer, wire);
        signed.push({ tx, wire, signature, message: admission.serializedMessage });
      }
      for (const [i, { tx, wire, signature, message }] of signed.entries()) {
        const last = i === signed.length - 1, refused = await refusal(tx, wire, message);
        const [at, e] = (refused?.err as { InstructionError?: [number | bigint, { Custom?: number | bigint }] } | undefined)?.InstructionError ?? [];
        const custom = tx.instructions[Number(at ?? -1)]?.programAddress === mimirId && e?.Custom !== undefined ? Number(e.Custom) : undefined;
        if (refused && attempt === 0) { firstCustom = custom; continue attempts; }
        const what = last ? "the signed transaction" : "a signed child refresh";
        if (refused?.err && custom !== undefined && custom === firstCustom && [3, 24, 46].includes(custom))
          throw new MimirError(custom, `${what} is refused again after a rebuild (${(await import("./errorNames.js")).MIMIR_ERROR_NAMES[custom]}); it was not sent${paid()}`, "never", { name: `Custom${custom}`, cause: refused.err,
            hint: "It stays refused while a pool or bin array is writable in your instructions, a Token-2022 fee is above 100 bps, or a tag 91 sits next to a registry writer." });
        if (refused?.err) throw new MimirError("PLAN_STALE", `${what} no longer simulates (${json(refused.err)}); it was not sent${paid()}`, "now");
        if (refused) throw new MimirError("PLAN_STALE", `${refused.drift}; it was not sent${paid()}`, "now");
        const { outcome, slot } = await f.submit(rpc, ws, wire, signature, tx.lastValidBlockHeight, undefined, every, undefined, last ? opts.commitment ?? "confirmed" : "confirmed");
        if (outcome === "confirmed" && !last) {
          feedsOf(tx).forEach((a) => landed.feeds.add(a)); landed.sigs.push(signature); landed.slot ??= slot;
          continue;
        }
        if (outcome === "confirmed") return { signature, slot };
        if (outcome === "expired") throw new MimirError("EXPIRED", `${signature} expired before it landed${paid()}`, "now");
        if (outcome === "failed") throw new MimirError("UNKNOWN", `${signature} landed and failed${paid()}`, "never");
        throw new MimirError("PENDING", `${signature} was sent; its outcome is unknown${paid()}`, "later");
      }
    }
  }

  /** The unsigned `sendWithFreshPrice` transaction for a wallet elsewhere: `mimir.sign(step)` signs it; you send the wire. */
  async buildWithFreshPrice<I>(feeds: string | readonly string[], instructions: readonly I[], opts: { payer?: string } = {}): Promise<FreshPriceStep> {
    this.#devnet();
    const payer = this.#payer(opts.payer);
    const t = await (await facade()).freshPriceTransaction(this.#txRpc, feeds, instructions, payer);
    if (t.pre.length) throw new MimirError("INVALID_INPUT", `this mode-7 index refresh needs ${t.pre.length + 1} transactions (its children do not fit one); use sendWithFreshPrice`, "never");
    return freshStep(t, payer, feeds);
  }

  #noWallet(message = "this needs a wallet"): never {
    throw new MimirError("NO_WALLET", message, "never");
  }
  #payer(explicit?: string): string {
    return explicit ?? this.address ?? this.#noWallet(this.#signer ? "the wallet is not connected" : "creating a feed needs a wallet");
  }
  #sign = (step: Facade.StepToSign) => this.#signer ? this.#signer.sign(step.transaction, step) : this.#noWallet();

  /** The plan to price `mint`: token, pools (checked on chain, the app's recommender), ticker, steps and estimated SOL cost. Signs nothing. */
  async #plan(args: CreateFeedArgs, payer: string, extra: object = {}): Promise<FeedPlan> {
    const [{ resolveToken, existingFeeds, autoTicker }, f] = await Promise.all([import("./create/token.js"), facade()]);
    const rpc = this.#txRpc, token = await resolveToken(args.mint, { rpc, api: this.#api, apiMode: this.mode === "api" });
    const quotes = args.quote ? [args.quote] : (["USDC", "SOL"] as const);
    const existing = (await existingFeeds(args.mint, rpc)).filter((e) => quotes.includes(e.quote));
    const own = existing.find((e) => e.creator === payer && !e.priced);
    if (!own && existing.length && args.variant !== "new") {
      const first = existing[0]!, mine = existing.find((e) => e.creator === payer);
      throw new MimirError("FEED_EXISTS", `${args.mint} already has a Mimir feed: ${existing.map((e) => `${e.ticker} (${e.feed}, ${e.quote})`).join(", ")}`, "never",
        { hint: mine ? `This is your feed: read it with mimir.price('${mine.ticker}').` : `Read it with mimir.price('${first.ticker}'), or pass variant: 'new' to create your own.`, feeds: existing.map(({ feed, ticker, quote }) => ({ feed, ticker, quote })) });
    }
    let quote: "USDC" | "SOL" = args.quote ?? "USDC", pools: string[] | undefined = args.pools, recipe = args.recipe, warnings = [...token.warnings];
    let pick: ((tooLarge: readonly string[]) => void) | undefined, searched: Facade.PoolStatus[] | undefined;
    let solUsdcX64: bigint | undefined;
    const solPriceX64 = async () => {
      const sol = await this.price("SOL").catch(() => null);
      return sol?.price && Number.isFinite(sol.price) && sol.price > 0 ? BigInt(Math.round(sol.price * 2 ** 32)) << 32n : undefined;
    };
    if (own) { quote = own.quote; }
    else if (pools) {
      quote = args.quote ?? "USDC";
      if (args.require && quote === "SOL") solUsdcX64 = await solPriceX64();
    } else {
      const { poolCandidates } = await import("./create/candidates.js");
      const { resolveEligiblePoolsSplit } = await import("./create/discovery.js");
      const { recommend } = await import("./create/recommend.js");
      const [{ candidatePools, plannedPools }, { SOL_QUOTE_MINT, USDC_QUOTE_MINT }] = await Promise.all([import("./create/pools.js"), import("./create/helpers.js")]);
      const kit = f.facadeRpc(rpc), hint = `Mimir prices pools on Orca, Raydium (CLMM, CPMM, AMM v4), Meteora (DLMM, DAMM v2) and PumpSwap; none can price this token${args.quote === "USDC" ? " in USDC: try quote: 'SOL'" : ""}.`;
      const found = await Promise.all(quotes.map(async (q) => {
        const c = candidatePools(await poolCandidates(args.mint, q, this.mode === "rpc" ? { rpc } : { api: this.#api })), statuses: Facade.PoolStatus[] = [];
        const pools = c.wanted.length ? await resolveEligiblePoolsSplit(kit as never, args.mint as never, (q === "SOL" ? SOL_QUOTE_MINT : USDC_QUOTE_MINT), c.wanted as never, statuses) : [];
        return { pools, statuses: [...statuses, ...c.statuses] };
      }));
      searched = found.flatMap((x) => x.statuses);
      const eligible = found.some((x) => x.pools.length || x.statuses.length) ? plannedPools(found.flatMap((x) => x.pools), searched, false, args.mint, hint) : [];
      if (eligible.some((p) => p.quoteMint === SOL_QUOTE_MINT)) solUsdcX64 = await solPriceX64();
      // The best-scoring set whose CREATE fits one transaction: a set the builder measured too large is left out of the ranking.
      pick = (tooLarge) => {
        const rec = recommend(eligible, { usdcMint: USDC_QUOTE_MINT, solUsdcX64, require: args.require, recipe: args.recipe,
          admit: (set) => !tooLarge.includes(set.map((p) => p.pool).join()) });
        if (!rec) throw new MimirError("NO_POOL", eligible.length ? `no pool set of ${args.mint} ${tooLarge.length ? "fits one creation transaction" : args.require ? `meets ${JSON.stringify(args.require)}` : "can be scored"}` : `no eligible pool for ${args.mint}`, "never", { hint });
        quote = rec.pools[0]!.quoteMint === SOL_QUOTE_MINT ? "SOL" : "USDC";
        pools = rec.pools.map((p) => p.pool);
        recipe = args.recipe ?? pools.map((p) => (rec.choices[p]?.recipe ?? "default") as Facade.Recipe);
      };
      pick([]);
    }
    const ticker = (own?.ticker ?? args.ticker ?? await autoTicker(token.symbol, rpc, args.mint)).toUpperCase();
    if (args.weights && !args.pools) throw new MimirError("INVALID_INPUT", "weights needs pools", "never", { hint: "Pass the pools the weights apply to: createFeed({ mint, pools, weights })." });
    const prepare = () => f.prepareFeed({ payer, ticker, baseMint: args.mint, quote, rpc, ...(pools ? { pools } : {}), ...(recipe ? { recipe } : {}), ...(args.weights ? { weights: args.weights } : {}),
      ...(args.recipe === undefined ? { autoRecipe: true } : {}),
      ...(args.require ? { require: args.require, solUsdcX64 } : {}),
      ...(this.mode === "rpc" ? { discovery: "rpc" as const } : { api: this.#api }), ...(this.#buildSwap ? { buildSwap: this.#buildSwap } : {}),
      ...(args.mediaSha ? { mediaMemoSha: args.mediaSha } : {}), ...extra });
    const tooLarge: string[] = [];
    let plan: Awaited<ReturnType<typeof prepare>> | undefined;
    while (!plan) {
      plan = await prepare().catch((e: unknown) => {
        if (!pick || (e as { cause?: { code?: unknown } }).cause?.code !== "CREATION_TOO_LARGE") throw e;
        tooLarge.push(pools!.join());
        pick(tooLarge);
        return undefined;
      });
    }
    if (pick && quote === "SOL") warnings.push("SOL-quoted pools scored best: the feed is SOL-quoted; prices are returned in USDC through Mimir's SOL/USDC feed");
    return { ...plan, symbol: token.symbol, warnings: [...warnings, ...plan.warnings], ...(searched ? { poolStatus: searched } : {}) };
  }

  /**
   * Creates and prices a feed for a token mint: finds and checks its pools, picks a free ticker from its symbol, buys the COLA, creates
   * with the first price and waits for `finalized`. `dryRun` returns the plan and estimated cost (no wallet needed). `skipSend` returns the next
   * unsigned step for a browser wallet (`mimir.sign(step)`), stateless between calls.
   */
  createFeed(args: CreateFeedArgs & { dryRun: true; via: "session" }): Promise<FeedPlan & { session: SessionPreview }>;
  createFeed(args: CreateFeedArgs & { dryRun: true; payer?: string }): Promise<FeedPlan>;
  createFeed(args: CreateFeedArgs & SplitArgs): Promise<ServerStep>;
  createFeed(args: CreateFeedArgs): Promise<CreatedFeed>;
  async createFeed(args: CreateFeedArgs & { dryRun?: boolean; skipSend?: boolean; payer?: string; resume?: ServerStep; signed?: string }): Promise<FeedPlan | ServerStep | CreatedFeed> {
    this.#devnet();
    if (!args || typeof args !== "object" || typeof args.mint !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(args.mint)) throw new MimirError("INVALID_INPUT", "createFeed takes { mint }", "never", { hint: "Pass the token's mint address: createFeed({ mint })." });
    const owner = !args.dryRun && !args.skipSend ? this.#payer() : null;
    if (!this.#rpc) throw new MimirError("INVALID_INPUT", "createFeed needs rpc", "never", { hint: "Pass your RPC: new Mimir({ wallet, rpc }). The dry run needs it too." });
    const f = await facade(), plan = (payer: string) => planAgainWhileBusy(() => this.#plan(args, payer));
    try {
      if (args.dryRun && args.via === "session") return await this.#preview("feed", args) as never;
      if (args.dryRun) return await plan(args.payer ?? this.address ?? await freshPayer());
      if (args.skipSend) return await this.#server(args as CreateFeedArgs & SplitArgs, plan,
        (plan, i) => f.prepareStep(plan as Facade.FeedPlan, i),
        async (feed, payer, slot) => (await (await import("./create/token.js")).existingFeeds(args.mint, this.#txRpc, slot)).some((e) => e.feed === feed && e.creator === payer));
      if (args.via === "session" || this.route === "session") return await this.#session("feed", args, owner!);
      const payer = this.#payer();
      return await this.#run(() => plan(payer), (p, opts) => f.createFeed(p as Facade.FeedPlan, opts), args.onStep, args.after ?? args.resume?.after);
    } catch (e) { return f.typed(e, args.after ?? args.resume?.after); }
  }

  /** Creates and prices an index over existing Mimir feeds: `components` maps a ticker or feed address to a quantity (1–5). */
  createIndex(args: IndexArgs & { dryRun: true; via: "session" }): Promise<Facade.CompositePlan & { session: SessionPreview }>;
  createIndex(args: IndexArgs & { dryRun: true; payer?: string }): Promise<Facade.CompositePlan>;
  createIndex(args: IndexArgs & SplitArgs): Promise<ServerStep>;
  createIndex(args: IndexArgs): Promise<CreatedFeed>;
  async createIndex(args: IndexArgs & { dryRun?: boolean; skipSend?: boolean; payer?: string; resume?: ServerStep; signed?: string }): Promise<Facade.CompositePlan | ServerStep | CreatedFeed> {
    this.#devnet();
    if (!args || typeof args.ticker !== "string" || !args.components) throw new MimirError("INVALID_INPUT", "createIndex takes { ticker, components }", "never");
    const owner = this.address;
    const f = await facade();
    const components = Array.isArray(args.components) ? args.components
      : Object.entries(args.components).map(([feed, q]) => ({ feed, quantity: typeof q === "number" ? q.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 9 }) : q }));
    const plan = (payer: string, extra: object = {}) => planAgainWhileBusy(() => f.planComposite({ payer, ticker: args.ticker, components, quote: args.quote ?? "USDC", rpc: this.#txRpc,
      ...(this.#buildSwap ? { buildSwap: this.#buildSwap } : {}), ...(args.mediaSha ? { mediaMemoSha: args.mediaSha } : {}), ...extra })).catch((e) => {
      if (e instanceof MimirError && e.code === "NOT_FOUND" && /no feed with this ticker/.test(e.message)) {
        throw new MimirError("NOT_FOUND", e.message, "never", { hint: "Create it first: createFeed({ mint, pools: [onePool] })." });
      }
      throw e;
    });
    try {
      if (args.dryRun && args.via === "session") return await this.#preview("index", { ...args, components }) as never;
      if (args.dryRun) return await plan(args.payer ?? this.address ?? await freshPayer());
      if (args.skipSend) return await this.#server(args as IndexArgs & SplitArgs, plan, (p, i) => f.prepareComposite(p as Facade.CompositePlan, i),
        (feed, _payer, slot) => f.claimsFeed(f.facadeRpc(this.#txRpc), args.ticker, feed, slot));
      if (args.via === "session" || this.route === "session") return await this.#session("index", { ...args, components }, owner ?? this.#payer());
      const payer = this.#payer();
      return await this.#run(() => plan(payer), (p, opts) => f.createComposite(p as Facade.CompositePlan, opts), args.onStep, args.after ?? args.resume?.after);
    } catch (e) { return f.typed(e, args.after ?? args.resume?.after); }
  }

  async #run(plan: () => Promise<Facade.FeedPlan | Facade.CompositePlan>, run: (plan: Facade.FeedPlan | Facade.CompositePlan, opts: Facade.CreateOptions) => Promise<Facade.FeedReceipt>,
    onStep?: (event: CreateEvent) => unknown, after?: Resume, sign?: Facade.SignStep): Promise<CreatedFeed> {
    for (let attempt = 0; ; attempt++) {
      const p = await plan();
      let reviewed = 0n, maxRefreshFeeLamports = 0n;
      const receipt = await run(p, { rpc: this.#txRpc, ...(this.#wsUrl ? { wsUrl: this.#wsUrl } : {}), rebroadcastMs: this.#rpc ? 1_000 : 2_000, ...(onStep ? { onStep } : {}), ...(after?.length ? { after } : {}),
        sign: async (step) => {
          const wire = await (sign ?? this.#sign)(step);
          reviewed += step.review.debitLamports;
          maxRefreshFeeLamports += step.review.maxRefreshFeeLamports ?? 0n;
          return wire;
        } });
      const signatures = receipt.signatures;
      if (receipt.state === "ready" && receipt.price) {
        const reduced = receipt.warnings ?? (await facade()).shownWarnings(p.warnings);
        return { state: "ready", ticker: p.ticker, feed: p.feed, price: (await this.#toUsdc([receipt.price]))[0]!, signatures,
          cost: { sol: SOL(reviewed), lamports: reviewed, ...(maxRefreshFeeLamports > 0n ? { maxRefreshFeeLamports } : {}) },
          ...(reduced.length ? { warnings: reduced } : {}) };
      }
      const e = receipt.error ?? new MimirError("UNPRICEABLE", `${p.ticker} was created but has no fresh price yet`, "later");
      if (e.code === "PLAN_STALE" && attempt === 0 && !signatures.length && !sign) continue;
      const sent = [...(after ?? []).filter((a) => !signatures.some((s) => s.signature === a.signature)).map((a) => ({ slot: "0", ...a, kind: a.kind as Facade.StepKind })),
        ...signatures.map((s) => ({ ...s, slot: String(s.slot) }))];
      const message = sign ? noAfter(e.message) : e.code === "UNPRICEABLE" && signatures.length ? e.message.replace(/Nothing was sent\.?/, "The create step was not sent; the COLA bought is kept: pass after: error.signatures to reuse it.") : e.message;
      if (receipt.state === "pending") throw new MimirError("PENDING", message, "later", { cause: e, signatures: sent });
      throw new MimirError(e.code, message, e.retry, { hint: e.code === "RPC" && !this.#rpc ? "Pass your own { rpc } to send transactions: Solana's public RPC refuses browsers and rate-limits." : e.hint, cause: e.cause ?? e, signatures: sent,
        components: e.components, pools: e.pools, size: e.size, rows: e.rows });
    }
  }

  /** The session runner's view of this client: planning and `#run` with the session as payer. */
  async #host(opts: { onStep?: (event: CreateEvent) => unknown; agentUri?: (feed: string) => Promise<string>; mediaSha?: string } = {}, wallet = this.#signer, needStore = true): Promise<SessionHost> {
    const f = await facade();
    const store = needStore ? (this.#sessionStore ?? (await import("./session/store.js")).browserSessionStore() ?? (await import("./session/store.js")).unavailable("no session store (IndexedDB and Web Locks)")) : undefined as never;
    const planOf = (rec: { kind: string; args: Record<string, unknown>; address: string }, extra: object) => rec.kind === "feed"
      ? this.#plan(rec.args as CreateFeedArgs, rec.address, extra)
      : f.planComposite({ payer: rec.address, ticker: String(rec.args.ticker), components: rec.args.components as Facade.CompositeComponent[], quote: (rec.args.quote as "USDC" | "SOL") ?? "USDC",
        rpc: this.#txRpc, ...(this.#buildSwap ? { buildSwap: this.#buildSwap } : {}), ...(rec.args.mediaSha ? { mediaMemoSha: String(rec.args.mediaSha) } : {}), ...extra });
    return { rpcUrl: this.#txRpc, ...(this.#wsUrl ? { wsUrl: this.#wsUrl } : {}), rebroadcastMs: this.#rpc ? 1_000 : 2_000, store, ...(wallet ? { wallet } : {}), ...(this.#buildSwap ? { buildSwap: this.#buildSwap } : {}),
      ...(opts.onStep ? { onStep: opts.onStep } : {}), ...(opts.agentUri ? { agentUri: opts.agentUri } : {}), ...(opts.mediaSha ? { mediaSha: opts.mediaSha } : {}),
      plan: planOf as SessionHost["plan"],
      create: (rec, plan, sign, onStep, after) => this.#run(plan, (p, o) => rec.kind === "feed" ? f.createFeed(p as Facade.FeedPlan, o) : f.createComposite(p as Facade.CompositePlan, o),
        onStep as (event: CreateEvent) => unknown, after.length ? after : undefined, sign) as never };
  }
  #stored(args: Record<string, unknown>) {
    const { onStep: _o, agentUri: _g, after: _a, resume: _r, via: _v, dryRun: _d, ...rest } = args as CreateFeedArgs & { resume?: unknown; dryRun?: unknown };
    return Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== "function"));
  }
  /** `{ via: "session", dryRun: true }`: the plan and `session: { depositLamports, terms }` from the run's own sizing, with a live quote. */
  async #preview(kind: "feed" | "index", args: Record<string, unknown>) {
    return (await import("./session/run.js")).previewSession(await this.#host({}, this.#signer, false), kind, this.#stored(args));
  }
  async #session(kind: "feed" | "index", args: Record<string, unknown>, owner: string): Promise<CreatedFeed> {
    const { onStep, agentUri } = args as CreateFeedArgs;
    const s = this.#signer!, moved = () => new MimirError("NO_WALLET", "the connected wallet account changed", "never", { hint: "Reconnect the account that started this creation." });
    const bound: MimirSigner = { ...s, address: () => owner, sign: async (t, step) => { if (s.address() !== owner) throw moved(); return s.sign(t, step); },
      ...(s.legacy ? { legacy: async (wire: Uint8Array) => { if (s.address() !== owner) throw moved(); return s.legacy!(wire); } } : {}) };
    const stored = this.#stored(args);
    const run = await import("./session/run.js");
    const out = await run.startSession(await this.#host({ ...(onStep ? { onStep } : {}), ...(agentUri ? { agentUri } : {}), ...(args.mediaSha ? { mediaSha: String(args.mediaSha) } : {}) }, bound), kind, stored);
    return out as unknown as CreatedFeed;
  }

  /** Finishes or refunds every interrupted session in this store, each under its lock; refunds need no signature. */
  async resumeSessions(opts: { agentUri?: (feed: string) => Promise<string>; onStep?: (event: CreateEvent) => unknown } = {}) {
    this.#devnet();
    return (await import("./session/run.js")).resumeSessions(await this.#host(opts));
  }
  /** The sessions one batched read shows hold nothing and need no further read. */
  async quietSessions() {
    this.#devnet();
    return (await import("./session/run.js")).quietSessions(await this.#host());
  }
  /** Finishes or refunds only the session `address`, under the same locks; a finished record replays its stored outcome. */
  async resumeSession(address: string, opts: { agentUri?: (feed: string) => Promise<string>; onStep?: (event: CreateEvent) => unknown } = {}) {
    this.#devnet();
    return (await import("./session/run.js")).resumeSession(await this.#host(opts), address);
  }

  /** Onchain prices as `Price`s in USDC, SOL-quoted ones through Mimir's own SOL feed. */
  async #toUsdc(prices: ChainPrice[]): Promise<Price[]> {
    const sol = !prices.some((p) => p.quote === "SOL") ? null : prices.find((p) => p.ticker === "SOL" && p.quote === "USDC") ? fromChain(prices.find((p) => p.ticker === "SOL" && p.quote === "USDC")!) : await this.price("SOL").catch(() => null);
    return prices.map((p) => fromChain(p, sol?.price));
  }

  /** One server call of the split: send the signed step if given, then return the next unsigned step or `ready`. */
  async #server(args: SplitArgs & { onStep?: unknown }, plan: (payer: string) => Promise<Facade.FeedPlan | Facade.CompositePlan>,
    prepare: (plan: Facade.FeedPlan | Facade.CompositePlan, index: number) => Promise<Facade.StepToSign>, bound: (feed: string, payer: string, slot: bigint) => Promise<boolean>): Promise<ServerStep> {
    const payer = args.payer ?? this.#noWallet("skipSend needs payer: the browser wallet's address");
    return (await import("./split.js")).serverStep({ args, payer, rpcUrl: this.#txRpc, ...(this.#wsUrl ? { wsUrl: this.#wsUrl } : {}), rebroadcastMs: this.#rpc ? 1_000 : 2_000, plan, prepare, bound, toUsdc: (p) => this.#toUsdc(p) }) as Promise<ServerStep>;
  }

  /** The browser half of `skipSend`: checks the payer, signs once with the wallet, admits the result, returns the signed wire as base64. */
  async sign(step: UnsignedStep | FreshPriceStep): Promise<string> {
    const payer = this.#payer();
    if (step?.payer !== payer) throw new MimirError("INVALID_INPUT", `this step is for ${step?.payer}, not the wallet ${payer}`, "never");
    const tx = await (await facade()).unsignedFromWire(step);
    const signed = await this.#signer!.sign(tx, { ...step, transaction: tx });
    await (await facade()).admitSigned(tx, payer, signed);
    return (await import("./beta/bytes.js")).base64(signed);
  }
}

const freshStep = (t: Omit<Awaited<ReturnType<typeof Facade.freshPriceTransaction>>, "mimirFee" | "pre" | "childAgeSlots"> & { mimirFee?: { refreshFeeLamports: bigint } }, payer: string,
  feeds: string | readonly string[], index = 0, of = 1): FreshPriceStep => {
  const network = 5_000n * BigInt(t.requiredSigners.length) + (t.config.priorityFeeLamports ?? 0n);
  return { kind: "fresh-price", index: index + 1, of, payer, feeds: typeof feeds === "string" ? [feeds] : [...feeds], transaction: btoa(String.fromCharCode(...t.serializedTransaction)),
    lastValidBlockHeight: String(t.lastValidBlockHeight), review: { debitSol: SOL(network + (t.mimirFee?.refreshFeeLamports ?? 0n)), networkFeeSol: SOL(network), firstPrice: false, reviewHash: t.messageHash } };
};

/** A fresh random planning payer with no SOL, no COLA and no token account: the upper bound of the cost. */
const freshPayer = async () => (await import("bs58")).default.encode(crypto.getRandomValues(new Uint8Array(32)));
