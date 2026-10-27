import { DEFAULT_API, DEFAULT_RPC, MimirError } from "./easy/error.js";
import type { Price } from "./easy/price.js";
import { api, priceFromJson } from "./api/client.js";
import { normaliseWallet, type MimirSigner, type WalletInput } from "./wallet.js";
import type * as Facade from "./create/facade.js";
import type { BuildSwap } from "./create/collateral-quote.js";
import type { RecommendRequire } from "./create/recommend.js";

export type MimirOptions = {
  /** Signs the create steps; omit for read-only. */
  wallet?: WalletInput;
  /** Your RPC: every read and transaction goes there, nothing to the Mimir API. Without it, reads use the Mimir API and transactions Solana's public RPC. */
  rpc?: string;
  cluster?: "mainnet" | "devnet";
  /** @advanced The Mimir API base, for self-hosting or tests. */
  api?: string;
  /** @advanced The COLA swap route; default Jupiter's keyless build. */
  buildSwap?: BuildSwap;
};
export type StepKind = Facade.StepKind;
export type CreateEvent = Facade.StepEvent;
export type CreatedFeed = { state: "ready"; ticker: string; feed: string; price: Price;
  signatures: { kind: StepKind; signature: string; slot: bigint }[]; cost: { sol: string; lamports: bigint } };
export type CreateFeedArgs = {
  /** The token mint to price. */
  mint: string;
  /** Override; default the token's symbol, first free of SYMBOL, SYMBOL1 … SYMBOL19. */
  ticker?: string;
  /** Force the quote pools; default the recommender's pick (prices are returned in USDC either way). */
  quote?: "USDC" | "SOL";
  pools?: string[];
  recipe?: Facade.Recipe | Facade.Recipe[];
  require?: RecommendRequire;
  /** "new": create another feed when one exists for this token. */
  variant?: "new";
  onStep?: (event: CreateEvent) => unknown;
};
export type FeedPlan = Facade.FeedPlan & { symbol: string };
export type IndexArgs = { ticker: string; components: Record<string, number | string> | Facade.CompositeComponent[]; quote?: "USDC" | "SOL"; onStep?: (event: CreateEvent) => unknown };
export type StepReceiptJson = { kind: StepKind; signature: string; slot: string };
/** The next unsigned step of a server-built creation, JSON-safe: no secret, no RPC URL. */
export type UnsignedStep = { kind: StepKind; index: number; of: number; payer: string; feed: string; transaction: string; lastValidBlockHeight: string;
  review: { debitSol: string; networkFeeSol: string; colaMinOutRaw?: string; firstPrice: boolean; reviewHash: string } };
export type ServerStep = { state: "sign"; step: UnsignedStep; after: StepReceiptJson[] }
  | { state: "ready"; ticker: string; feed: string; price: PriceJson; signatures: StepReceiptJson[]; cost: { sol: string }; after: StepReceiptJson[] };
export type PriceJson = Record<string, string | number | boolean | null | object>;
type SplitArgs = { skipSend: true; payer: string; resume?: ServerStep; signed?: string };

const SOL = (l: bigint) => { const s = (l < 0n ? -l : l).toString().padStart(10, "0"); return `${l < 0n ? "-" : ""}${s.slice(0, -9)}.${s.slice(-9)}`.replace(/\.?0+$/, ""); };
const json = <T>(x: T): T => JSON.parse(JSON.stringify(x, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
const facade = () => import("./create/facade.js");
const fail = (code: "RPC" | "TICKER_MISMATCH", message: string): never => { throw new MimirError(code, message, code === "RPC" ? "later" : "never"); };
const MIN_WATCH_MS = 2_000;

/** USDC first: a SOL-quoted price converted through Mimir's own SOL/USDC feed, the native price alongside. */
function inUsdc(p: Price, solUsdc: number | null): Price {
  if (p.quote !== "SOL" || p.native) return p;
  return { ...p, price: p.price === null || solUsdc === null ? null : p.price * solUsdc, quote: solUsdc === null ? p.quote : "USDC", native: { price: p.price, quote: "SOL" } };
}

/**
 * The Mimir client. `new Mimir()` reads prices from the free Mimir API; `new Mimir({ rpc })` reads on chain from your RPC only.
 * With a `wallet` it also creates feeds and indexes; transactions go to your `rpc`, else Solana's public RPC.
 */
export class Mimir {
  readonly mode: "api" | "rpc";
  readonly cluster: "mainnet" | "devnet";
  readonly #rpc: string | undefined;
  readonly #api: string;
  readonly #signer: MimirSigner | null;
  readonly #buildSwap: BuildSwap | undefined;

  constructor(opts: MimirOptions = {}) {
    if (opts.rpc !== undefined && (typeof opts.rpc !== "string" || !/^https?:\/\//.test(opts.rpc))) throw new MimirError("INVALID_INPUT", "rpc must be an http(s) URL", "never");
    this.cluster = opts.cluster ?? "mainnet";
    if (this.cluster === "devnet" && !opts.rpc) throw new MimirError("INVALID_INPUT", "devnet needs your rpc: the Mimir API serves mainnet", "never", { hint: "Pass new Mimir({ cluster: 'devnet', rpc })." });
    this.mode = opts.rpc ? "rpc" : "api";
    this.#rpc = opts.rpc;
    this.#api = opts.api ?? DEFAULT_API;
    this.#signer = opts.wallet === undefined || opts.wallet === null ? null : normaliseWallet(opts.wallet);
    this.#buildSwap = opts.buildSwap;
  }

  /** The wallet's address, or null (read-only or not connected). */
  get address(): string | null { return this.#signer?.address() ?? null; }
  get canWrite(): boolean { return this.#signer !== null; }
  toJSON() { return { mode: this.mode, cluster: this.cluster, address: this.address }; }
  [Symbol.for("nodejs.util.inspect.custom")]() { return `Mimir ${JSON.stringify(this.toJSON())}`; }

  get #txRpc() { return this.#rpc ?? DEFAULT_RPC; }
  #devnet() { if (this.cluster === "devnet") throw new MimirError("NOT_SUPPORTED", "Mimir has no published devnet deployment yet", "never"); }

  /** One price, in USDC (`native` holds a SOL-quoted feed's own price). A ticker or a feed address. */
  async price(feedOrTicker: string): Promise<Price> { return (await this.prices([feedOrTicker]))[0]!; }

  /** Several prices in input order, in USDC. API mode: one request per 30 feeds. RPC mode: read in one slot, simulated live when not fresh. */
  async prices(list: readonly string[]): Promise<Price[]> {
    if (!Array.isArray(list) || !list.length || list.some((x) => typeof x !== "string")) throw new MimirError("INVALID_INPUT", "pass one or more tickers or feed addresses", "never");
    this.#devnet();
    let out: Price[];
    if (this.mode === "rpc") {
      const { getPrices } = await import("./easy/refresh.js");
      out = (await getPrices(list, { rpc: this.#rpc! })).map((p) => ({ ...p, source: p.live ? "simulation" as const : "storage" as const }));
    } else {
      const unique = [...new Set(list)], got = new Map<string, Price>();
      for (let i = 0; i < unique.length; i += 30) {
        for (const item of await api.prices(this.#api, unique.slice(i, i + 30))) {
          if ("error" in item) throw new MimirError((item.error.code as never) ?? "NOT_FOUND", item.error.message ?? `${item.input}: no price`, "never", item.error.hint ? { hint: item.error.hint } : undefined);
          got.set(item.input, priceFromJson(item.price));
        }
      }
      out = list.map((x) => {
        const p = got.get(x) ?? fail("RPC", `the Mimir API answered no item for ${x}`);
        if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x) && p.ticker !== x.trim().toUpperCase()) fail("TICKER_MISMATCH", `ticker ${x} points at ${p.feed} (${p.ticker})`);
        return p;
      });
    }
    if (!out.some((p) => p.quote === "SOL")) return out;
    const sol = out.find((p) => p.ticker === "SOL" && p.quote === "USDC") ?? (await this.prices(["SOL"]))[0]!;
    return out.map((p) => inUsdc(p, sol.quote === "USDC" ? sol.price : null));
  }

  /**
   * Calls `onPrice` with each price every `intervalMs` (default 5,000, minimum 2,000): one batch request per tick in API mode.
   * `onError` gets a `MimirError`; one with `retry: "never"` stops the watch. Returns the unsubscribe function.
   */
  watch(feeds: readonly string[], onPrice: (price: Price) => void, onError?: (error: MimirError) => void, opts: { intervalMs?: number } = {}): () => void {
    let stopped = false, timer: ReturnType<typeof setTimeout> | undefined;
    const every = Math.max(opts.intervalMs ?? 5_000, MIN_WATCH_MS);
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
    return (await withFreshPrice({ feeds, instructions: instructions as never[], payer, rpc: this.#txRpc, ...(opts.simulate ? { simulate: true } : {}) })).instructions as I[];
  }

  #noWallet(message = "this needs a wallet"): never {
    throw new MimirError("NO_WALLET", message, "never");
  }
  #payer(explicit?: string): string {
    return explicit ?? this.address ?? this.#noWallet(this.#signer ? "the wallet is not connected" : "creating a feed needs a wallet");
  }
  #sign = (step: Facade.StepToSign) => this.#signer ? this.#signer.sign(step.transaction, step) : this.#noWallet();

  /** The plan to price `mint`: token, pools (checked on chain, the app's recommender), ticker, steps and full SOL cost. Signs nothing. */
  async #plan(args: CreateFeedArgs, payer: string): Promise<FeedPlan> {
    const [{ resolveToken, existingFeeds, autoTicker }, f] = await Promise.all([import("./create/token.js"), facade()]);
    const rpc = this.#txRpc, token = await resolveToken(args.mint, { rpc, api: this.#api, apiMode: this.mode === "api" });
    const quotes = args.quote ? [args.quote] : (["USDC", "SOL"] as const);
    const existing = (await existingFeeds(args.mint, rpc)).filter((e) => quotes.includes(e.quote));
    const own = existing.find((e) => e.creator === payer && !e.priced);
    if (!own && existing.length && args.variant !== "new") {
      const first = existing[0]!;
      throw new MimirError("FEED_EXISTS", `${args.mint} already has a Mimir feed: ${existing.map((e) => `${e.ticker} (${e.feed}, ${e.quote})`).join(", ")}`, "never",
        { hint: `Read it with mimir.price('${first.ticker}'), or pass variant: 'new' to create your own.`, feeds: existing.map(({ feed, ticker, quote }) => ({ feed, ticker, quote })) });
    }
    let quote: "USDC" | "SOL", pools: string[] | undefined = args.pools, recipe = args.recipe, warnings = [...token.warnings];
    if (own) { quote = own.quote; }
    else if (pools) { quote = args.quote ?? "USDC"; }
    else {
      const { poolCandidates } = await import("./create/candidates.js");
      const { resolveEligiblePoolsSplit } = await import("./create/discovery.js");
      const { recommend } = await import("./create/recommend.js");
      const { SOL_QUOTE_MINT, USDC_QUOTE_MINT } = await import("./create/helpers.js");
      const kit = f.facadeRpc(rpc);
      const eligible = (await Promise.all(quotes.map(async (q) => {
        const c = await poolCandidates(args.mint, q, this.mode === "rpc" ? { rpc } : { api: this.#api });
        return c.length ? resolveEligiblePoolsSplit(kit as never, args.mint as never, (q === "SOL" ? SOL_QUOTE_MINT : USDC_QUOTE_MINT), c.map((x) => x.pool) as never) : [];
      }))).flat();
      const sol = eligible.some((p) => p.quoteMint === SOL_QUOTE_MINT) ? (await this.price("SOL").catch(() => null)) : null;
      const rec = recommend(eligible, { usdcMint: USDC_QUOTE_MINT, ...(sol?.priceX64 ? { solUsdcX64: sol.priceX64 } : {}), ...(args.require ? { require: args.require } : {}) });
      if (!rec) throw new MimirError("NO_POOL", eligible.length ? `no pool set of ${args.mint} meets ${JSON.stringify(args.require)}` : `no eligible pool for ${args.mint}`, "never",
        { hint: `Mimir prices pools on Orca, Raydium (CLMM, CPMM, AMM v4), Meteora (DLMM, DAMM v2) and PumpSwap; none can price this token${args.quote === "USDC" ? " in USDC: try quote: 'SOL'" : ""}.` });
      quote = rec.pools[0]!.quoteMint === SOL_QUOTE_MINT ? "SOL" : "USDC";
      pools = rec.pools.map((p) => p.pool);
      recipe ??= pools.map((p) => (rec.choices[p]?.recipe ?? "default") as Facade.Recipe);
      if (quote === "SOL") warnings.push("SOL-quoted pools scored best: the feed is SOL-quoted; prices are returned in USDC through Mimir's SOL/USDC feed");
    }
    const ticker = (own?.ticker ?? args.ticker ?? await autoTicker(token.symbol, rpc, args.mint)).toUpperCase();
    const plan = await f.prepareFeed({ payer, ticker, baseMint: args.mint, quote, rpc, ...(pools ? { pools } : {}), ...(recipe ? { recipe } : {}),
      ...(this.mode === "rpc" ? { discovery: "rpc" as const } : { api: this.#api }), ...(this.#buildSwap ? { buildSwap: this.#buildSwap } : {}) });
    return { ...plan, symbol: token.symbol, warnings: [...warnings, ...plan.warnings] };
  }

  /**
   * Creates and prices a feed for a token mint: finds and checks its pools, picks a free ticker from its symbol, buys the COLA, creates
   * with the first price and waits for `finalized`. `dryRun` returns the plan and cost (no wallet needed). `skipSend` returns the next
   * unsigned step for a browser wallet (`mimir.sign(step)`), stateless between calls.
   */
  createFeed(args: CreateFeedArgs & { dryRun: true; payer?: string }): Promise<FeedPlan>;
  createFeed(args: CreateFeedArgs & SplitArgs): Promise<ServerStep>;
  createFeed(args: CreateFeedArgs): Promise<CreatedFeed>;
  async createFeed(args: CreateFeedArgs & { dryRun?: boolean; skipSend?: boolean; payer?: string; resume?: ServerStep; signed?: string }): Promise<FeedPlan | ServerStep | CreatedFeed> {
    this.#devnet();
    if (!args || typeof args !== "object" || typeof args.mint !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(args.mint)) throw new MimirError("INVALID_INPUT", "createFeed takes { mint }", "never", { hint: "Pass the token's mint address: createFeed({ mint })." });
    const f = await facade();
    try {
      if (args.dryRun) return await this.#plan(args, args.payer ?? this.address ?? FRESH_PAYER);
      if (args.skipSend) return await this.#server(args as CreateFeedArgs & SplitArgs, (payer) => this.#plan(args, payer),
        (plan, i) => f.prepareStep(plan as Facade.FeedPlan, i));
      const payer = this.#payer();
      return await this.#run(() => this.#plan(args, payer), (plan, opts) => f.createFeed(plan as Facade.FeedPlan, opts), args.onStep);
    } catch (e) { return f.typed(e); }
  }

  /** Creates and prices an index over existing Mimir feeds: `components` maps a ticker or feed address to a quantity (2–5). */
  createIndex(args: IndexArgs & { dryRun: true; payer?: string }): Promise<Facade.CompositePlan>;
  createIndex(args: IndexArgs & SplitArgs): Promise<ServerStep>;
  createIndex(args: IndexArgs): Promise<CreatedFeed>;
  async createIndex(args: IndexArgs & { dryRun?: boolean; skipSend?: boolean; payer?: string; resume?: ServerStep; signed?: string }): Promise<Facade.CompositePlan | ServerStep | CreatedFeed> {
    this.#devnet();
    if (!args || typeof args.ticker !== "string" || !args.components) throw new MimirError("INVALID_INPUT", "createIndex takes { ticker, components }", "never");
    const f = await facade();
    const components = Array.isArray(args.components) ? args.components
      : Object.entries(args.components).map(([feed, q]) => ({ feed, quantity: typeof q === "number" ? q.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 9 }) : q }));
    const plan = (payer: string) => f.planComposite({ payer, ticker: args.ticker, components, quote: args.quote ?? "USDC", rpc: this.#txRpc,
      ...(this.#buildSwap ? { buildSwap: this.#buildSwap } : {}) }).catch((e) => {
      if (e instanceof MimirError && e.code === "NOT_FOUND" && /no feed with this ticker/.test(e.message)) {
        throw new MimirError("NOT_FOUND", e.message, "never", { hint: "Create it first: createFeed({ mint })." });
      }
      throw e;
    });
    try {
      if (args.dryRun) return await plan(args.payer ?? this.address ?? FRESH_PAYER);
      if (args.skipSend) return await this.#server(args as IndexArgs & SplitArgs, plan, (p, i) => f.prepareComposite(p as Facade.CompositePlan, i));
      const payer = this.#payer();
      return await this.#run(() => plan(payer), (p, opts) => f.createComposite(p as Facade.CompositePlan, opts), args.onStep);
    } catch (e) { return f.typed(e); }
  }

  async #run(plan: () => Promise<Facade.FeedPlan | Facade.CompositePlan>, run: (plan: Facade.FeedPlan | Facade.CompositePlan, opts: Facade.CreateOptions) => Promise<Facade.FeedReceipt>,
    onStep?: (event: CreateEvent) => unknown): Promise<CreatedFeed> {
    for (let attempt = 0; ; attempt++) {
      const p = await plan();
      let spent = 0n;
      const receipt = await run(p, { rpc: this.#txRpc, rebroadcastMs: this.#rpc ? 1_000 : 2_000, ...(onStep ? { onStep } : {}),
        sign: async (step) => { const wire = await this.#sign(step); spent += step.review.debitLamports; return wire; } });
      const signatures = receipt.signatures;
      if (receipt.state === "ready" && receipt.price) {
        return { state: "ready", ticker: p.ticker, feed: p.feed, price: (await this.#usdc([receipt.price]))[0]!, signatures, cost: { sol: SOL(spent), lamports: spent } };
      }
      const e = receipt.error ?? new MimirError("UNPRICEABLE", `${p.ticker} was created but has no fresh price yet`, "later");
      if (e.code === "PLAN_STALE" && attempt === 0 && !signatures.length) continue;
      if (receipt.state === "pending") throw new MimirError("PENDING", e.message, "later", { cause: e, signatures });
      throw new MimirError(e.code, e.message, e.retry, { hint: e.code === "RPC" && !this.#rpc ? "Pass your own { rpc } to send transactions: Solana's public RPC refuses browsers and rate-limits." : e.hint, cause: e.cause ?? e, signatures });
    }
  }

  async #usdc(prices: Price[]): Promise<Price[]> {
    if (!prices.some((p) => p.quote === "SOL")) return prices;
    const sol = await this.price("SOL").catch(() => null);
    return prices.map((p) => inUsdc(p, sol?.quote === "USDC" ? sol.price : null));
  }

  /** One server call of the split: send the signed step if given, then return the next unsigned step or `ready`. */
  async #server(args: SplitArgs & { onStep?: unknown }, plan: (payer: string) => Promise<Facade.FeedPlan | Facade.CompositePlan>,
    prepare: (plan: Facade.FeedPlan | Facade.CompositePlan, index: number) => Promise<Facade.StepToSign>): Promise<ServerStep> {
    const { submit, facadeRpc, admitSigned, createdAndPriced } = await facade();
    const { fromBase64 } = await import("./beta/bytes.js");
    const payer = args.payer ?? this.#noWallet("skipSend needs payer: the browser wallet's address");
    const rpc = facadeRpc(this.#txRpc), after: StepReceiptJson[] = [];
    for (const r of args.resume?.after ?? []) {
      const status = (await rpc.getSignatureStatuses([r.signature as never], { searchTransactionHistory: true }).send()).value[0];
      if (!status || status.err || status.confirmationStatus !== "finalized") throw new MimirError("INVALID_INPUT", `receipt ${r.signature} is not a finalized success on chain`, "never");
      after.push({ kind: r.kind, signature: r.signature, slot: String(status.slot) });
    }
    const next = async (p: Facade.FeedPlan | Facade.CompositePlan): Promise<ServerStep> => {
      const step = await prepare(p, 0);
      const { base64 } = await import("./beta/bytes.js");
      return { state: "sign", after, step: { kind: step.kind, index: after.length + 1, of: after.length + p.steps.length, payer, feed: p.feed,
        transaction: base64(step.transaction.serializedTransaction), lastValidBlockHeight: String(step.transaction.lastValidBlockHeight),
        review: { debitSol: SOL(step.review.debitLamports), networkFeeSol: SOL(step.review.networkFeeLamports), firstPrice: step.review.firstPrice, reviewHash: step.review.reviewHash,
          ...(step.review.cola ? { colaMinOutRaw: String(step.review.cola.minimumOutRaw) } : {}) } } };
    };
    if (args.resume?.state === "sign" && args.signed) {
      const step = args.resume.step;
      if (step.payer !== payer) throw new MimirError("INVALID_INPUT", "the step's payer is not this payer", "never");
      if (step.kind === "buy-cola") { const p = await plan(payer); if (!p.steps.some((s) => s.kind === "buy-cola")) return next(p); }
      const tx = await unsignedFromWire(step);
      const signed = fromBase64(args.signed);
      const { signature } = await admitSigned(tx, payer, signed);
      const { outcome, slot } = await submit(rpc, this.#txRpc.replace(/^http/, "ws"), signed, signature, tx.lastValidBlockHeight, undefined, this.#rpc ? 1_000 : 2_000);
      if (outcome === "timeout") throw new MimirError("PENDING", `${step.kind} ${signature} was sent; its outcome is unknown`, "later");
      if (outcome !== "confirmed") throw new MimirError(outcome === "expired" ? "EXPIRED" : "RPC", `${step.kind} ${signature} ${outcome}`, outcome === "expired" ? "now" : "later");
      after.push({ kind: step.kind, signature, slot: String(slot) });
    }
    const feed = args.resume?.state === "sign" ? args.resume.step.feed : args.resume?.state === "ready" ? args.resume.feed : null;
    if (feed && after.some((r) => r.kind === "create+price" || r.kind === "first-price") && await createdAndPriced(rpc, feed, payer)) {
      const { getPrice } = await import("./easy/refresh.js");
      const price = (await this.#usdc([await getPrice(feed, { rpc: this.#txRpc, live: false })]))[0]!;
      return { state: "ready", ticker: price.ticker, feed, price: json(price) as unknown as PriceJson, signatures: after, cost: { sol: "0" }, after };
    }
    return next(await plan(payer));
  }

  /** The browser half of `skipSend`: checks the payer, signs once with the wallet, admits the result, returns the signed wire as base64. */
  async sign(step: UnsignedStep): Promise<string> {
    const payer = this.#payer();
    if (step?.payer !== payer) throw new MimirError("INVALID_INPUT", `this step is for ${step?.payer}, not the wallet ${payer}`, "never");
    const tx = await unsignedFromWire(step);
    const signed = await this.#signer!.sign(tx, { ...step, transaction: tx });
    await (await facade()).admitSigned(tx, payer, signed);
    return (await import("./beta/bytes.js")).base64(signed);
  }
}

/** A planning payer with no SOL, no COLA and no token account: the upper bound of the cost. */
const FRESH_PAYER = "3vmo5mJPU2xkSrFWy6sAnumEs9UmFhCxtFmABhiXtRp4";

/** The only programs a creation step calls: Mimir, compute budget, system, SPL Token, Token-2022, associated token, Jupiter, Memo. */
const STEP_PROGRAMS = new Set(["hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR", "ComputeBudget111111111111111111111111111111", "11111111111111111111111111111111",
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
  "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4", "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"]);

/** The reviewed unsigned transaction behind a JSON step, rebuilt from its wire. */
async function unsignedFromWire(step: UnsignedStep) {
  const [{ fromBase64 }, { getTransactionDecoder }, { getCompiledTransactionMessageDecoder }, { sha256 }, { computeUnitLimitOf }] = await Promise.all([import("./beta/bytes.js"),
    import("@solana/transactions"), import("@solana/transaction-messages"), import("@noble/hashes/sha256"), facade()]);
  const wire = fromBase64(step.transaction);
  let message: Uint8Array, signers: string[], programs: string[];
  try {
    const tx = getTransactionDecoder().decode(wire);
    message = new Uint8Array(tx.messageBytes);
    const compiled = getCompiledTransactionMessageDecoder().decode(message) as { staticAccounts: string[]; header: { numSignerAccounts: number }; instructionHeaders: { programAccountIndex: number }[] };
    signers = compiled.staticAccounts.slice(0, compiled.header.numSignerAccounts);
    programs = compiled.instructionHeaders.map((h) => compiled.staticAccounts[h.programAccountIndex]!);
  } catch (e) { throw new MimirError("INVALID_INPUT", "the step's transaction is not a Transaction v1 wire", "never", { cause: e }); }
  if (wire[0] !== 0x81 || signers[0] !== step.payer) throw new MimirError("INVALID_INPUT", "the step's transaction is not a Transaction v1 paid by its payer", "never");
  const foreign = programs.find((p) => !STEP_PROGRAMS.has(p));
  if (foreign) throw new MimirError("INVALID_INPUT", `the step's transaction calls ${foreign}, not a Mimir creation program`, "never");
  const cu = computeUnitLimitOf(message);
  if (cu === null) throw new MimirError("INVALID_INPUT", "the step's transaction has no compute-unit limit in its config", "never");
  return { messageVersion: 1, feePayer: step.payer, recentBlockhash: "", lastValidBlockHeight: BigInt(step.lastValidBlockHeight), instructions: [], requiredSigners: signers,
    serializedMessage: message, serializedTransaction: wire, messageHash: Array.from(sha256(message), (b) => b.toString(16).padStart(2, "0")).join(""),
    config: { computeUnitLimit: cu }, packet: {} } as never as Facade.StepToSign["transaction"];
}
