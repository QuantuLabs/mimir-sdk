import { decodeMimirBetaAdminContext, decodeMimirBetaRegistryContext } from '../beta/context.js';
import type { MimirBetaInstruction } from '../beta/types.js';
import { createSolanaRpc, getAddressDecoder, getAddressEncoder, getAddressFromPublicKey, isAddress, type Address } from '@solana/kit';
import { decodeMimirTickerClaim } from '../beta/codecs.js';
import { decodeMimirBetaTicker } from '../beta/abi.js';
import { decodeV1ClassicFeed, decodeV1CompositeFeed } from '../v1/decoders.js';
import * as K from '../v1/layout/classic.js';
import { MODE_CHILD_SNAPSHOT } from '../v1/layout/common.js';
import { getCompiledTransactionMessageDecoder } from '@solana/transaction-messages';
import { MimirError, DEFAULT_RPC, decodePrice, type MimirErrorCode, type Price } from '../easy/price.js';
import { refreshInstructions } from '../easy/refresh.js';
import { base64, fromBase64 } from '../beta/bytes.js';
import { MimirBetaCollateralRequiredError, MimirBetaError, mimirBetaSimulationFailure } from '../beta/errors.js';
import { MIMIR_ERROR_NAMES } from '../errorNames.js';
import { HINTS, planAgainWhileBusy, retryOfProgramCode } from '../easy/error.js';
import { compileMimirBetaTransactionV1, admitMimirBetaWalletSignedTransactionV1, partiallySignMimirBetaTransactionV1 } from '../beta/transactionV1.js';
import { createMimirBetaStageReceipt, type MimirBetaExpectedWrite, type MimirBetaPreparedStep, type MimirBetaUnsignedTransaction } from '../beta/review.js';
import { buildMimirBetaComputeUnitLimitInstruction } from '../beta/liveAbi.js';
import { isMimirClassicIntervalRecipe, type MimirClassicRowRecipe } from '../beta/live.js';
import type { MimirBetaEligiblePool } from '../beta/discovery.js';
import { deriveMimirV1ClassicFeedId, findMimirV1AdminConfigPda, findMimirV1AssociatedTokenAddress, findMimirV1ClassicFeedPda, findMimirV1RegistryPda, findMimirV1SourceConfigAddress, findMimirV1TickerClaimPda, mimirV1CompositeRefreshFeeCap, mimirV1PointChild, planMimirV1ChildFirstRefresh } from '../v1/build.js';
import { mimirV1RefreshComputeUnitLimit } from '../v1/cost.js';
import { mimirV1SnapshotChildren } from '../v1/composite.js';
import { mimirV1Mode7ChildRefusal } from '../v1/mode7.js';
import { MIMIR_FUSED_CLASSIC_TAG } from '../beta/classicExecution.js';
import { compositeFit, noPriceWords, prepareV1SimpleFeed, prepareV1CompositeFeedJourney, observeV1Operation, PAYER_WITHOUT_SOL, type V1CreationDependencies } from './v1-create.js';
import { prepareCollateralPurchase } from './collateral-purchase.js';
import { quoteTxV1Fee } from './txv1-fee.js';
import { buildQuote, type BuildSwap } from './collateral-quote.js';
import { confirmSignature, statusOf } from './confirm-signature.js';
import { admittedRecipes, marketEligible, selectedRecipes } from './recipes.js';
import type { RecommendRequire } from './recommend.js';
import { CompositeExistsError, exactSol, InsufficientSolError, ReviewIntentChangedError, UnpriceableFeedError } from './errors.js';
import { readRentExemptLamports, SOL_QUOTE_MINT, tightComputeUnitLimit, USDC_QUOTE_MINT, venueLabel } from './helpers.js';
import { candidatePools, describePoolStatus, plannedPools, type PoolStatus } from './pools.js';
export type { PoolStatus } from './pools.js';
import { resolveEligiblePoolsSplit } from './discovery.js';
import { poolCandidates } from './candidates.js';
export { transferFeedInstructions } from '../session/transfer.js';
import { MIMIR_MAINNET_CLASSIC_POLICY, MIMIR_MAINNET_COLLATERAL_MINT, MIMIR_MAINNET_COMPOSITE_POLICY, MIMIR_MAINNET_DEPLOYMENT, MIMIR_MAINNET_SOL_CONVERSION_SOURCE_CONFIG } from './policy.js';

/** Sealing recipe of one pool row. "default" = spot (current-point on PumpSwap / Raydium AMM v4). */
export type Recipe = 'default' | 'native-bounded' | 'current-point'
  | 'orca-marker-quiet' | 'cpmm-quiet-interval-v2' | 'damm-onlyb-interval-v1' | 'damm-reserve-interval-v3';
/** The trade-off of one recipe on one pool. A native row may pause on a sharp jump; spot never does. */
export type RecipeChoice = { recipe: Recipe; marketEligible: boolean; mimirTransactions: 1 | 2 | 3; firstPriceAfterSeconds: number; supported: boolean };
export type PoolChoice = { pool: string; venue: string; recipes: RecipeChoice[] };
/** Without `pools`, candidates come from the Mimir API (`api`, default) or a bounded scan of the venue programs on `rpc` (`discovery: 'rpc'`). */
export type FeedArgs = { payer: string; ticker: string; baseMint: string; quote: 'USDC' | 'SOL'; pools?: string[]; recipe?: Recipe | Recipe[];
  /**
   * One weight per pool, 1 to 10,000 (the program normalizes them to 10,000 bps). Default: an equal share, or, when that would not publish a
   * mixed feed, 10,000 for each bounded, sampled or current-point pool and an equal 1/d share for each spot pool (d correlation domains).
   */
  weights?: number[];
  rpc?: string; wsUrl?: string; buildSwap?: BuildSwap; api?: string; discovery?: 'api' | 'rpc'; mediaMemoSha?: string; session?: PurchaseSession;
  /** `recipe` is the per-family default (not the caller's): a native default that cannot publish a Fresh first price falls back to spot. */
  autoRecipe?: boolean;
  require?: RecommendRequire;
  /** @internal Reuse discovery's SOL conversion when scoring the authenticated rows. */
  solUsdcX64?: bigint;
  /** @internal Recomputed before funding on each authenticated set. */
  spotMeetsRequire?: boolean; simulation?: SimulationPayer };
/** @internal The session route's planning: `payer` pays the first-price simulation's fee and lends `lamports` to the plan's payer. Never signed or sent. */
export type SimulationPayer = { payer: string; lamports: bigint };
/** @internal Session route: the purchase keeps `keptLamports` more and spends at most `maxInputLamports`. */
export type PurchaseSession = { keptLamports: bigint; maxInputLamports: bigint };
/** `child-price`: one group of an index's snapshot children refreshed before its first price, in its own transaction. */
export type StepKind = 'buy-cola' | 'create+price' | 'create' | 'child-price' | 'first-price';
export type PlannedStep = { kind: StepKind; costLamports: bigint; maxRefreshFeeLamports?: bigint };
/** Ticker tariff in COLA (AdminConfig), burned at CREATE; `totalLamports` excludes it: the buy-cola step buys it with SOL and its review shows the SOL amount. */
export type Tariff = { tariffColaRaw: bigint; tariffCola: string };
/**
 * The set as the program reads it: distinct exchanges and correlation domains, each pool's weight in bps after the program's normalization,
 * and the lowest share its bounded, sampled or current-point pools hold over every choice of one pool per domain (a feed mixing them with
 * spot pools publishes only above 5000 bps).
 */
export type PoolMix = { venues: number; domains: number; weightsBps: number[]; qualifiedBps: number };
/**
 * `poolStatus`: every pool listed or found, eligible or why not; `pools` are the ones the feed uses. `unchecked`: its payer has no SOL to
 * simulate the first price, so the plan has no verdict yet (plan again once funded; the session route asks its owner's wallet). Any other
 * missing verdict is named in `warnings`.
 */
export type FeedPlan = { kind: 'feed'; args: FeedArgs; feed: string; feedId: string; ticker: string; pools: PoolChoice[]; mix?: PoolMix; poolStatus?: PoolStatus[]; steps: PlannedStep[];
  prompts: number; totalLamports: bigint; maxRefreshFeeLamports?: bigint; warnings: string[]; unchecked?: string } & Tariff;
/** A first price carries its cap. The merged debit already includes the simulated fee. */
export type StepReview = { debitLamports: bigint; networkFeeLamports: bigint; maxRefreshFeeLamports?: bigint; writes: readonly MimirBetaExpectedWrite[];
  simulation: { slot: bigint; unitsConsumed: bigint | null; computeUnitLimit: number; bytes: number };
  cola?: { minimumOutRaw: bigint; inputLamports: bigint }; firstPrice: boolean; reviewHash: string };
/** `unchecked`: the latest first-price check the step made: why none gave a verdict, `null` when one did; absent when it made none. */
export type StepToSign = { kind: StepKind; index: number; transaction: MimirBetaUnsignedTransaction; review: StepReview; unchecked?: string | null };
type PreparedStep = StepToSign & { prepared?: MimirBetaPreparedStep; remainingFirstPriceLamports?: bigint };
export type SignStep = (step: StepToSign) => Promise<Uint8Array>;
/** A landed step reports the commitment it was awaited at: `confirmed` for a `child-price` step (the index follows within its component window), else `finalized`. */
/** `warnings` (prepared): the plan's pools not used, reduced security and a first price not checked before payment, once each. */
export type StepEvent = { kind: StepKind; state: 'prepared' | 'signed' | 'sent' | 'expired'; signature?: string; index?: number; of?: number; warnings?: string[] }
  | { kind: StepKind; state: 'confirmed' | 'finalized'; signature: string; slot: bigint; index?: number; of?: number };
/** `pending`: a step was sent but its outcome is unknown (RPC unreachable); call `planFeed` again later to resume. `signatures` holds every sent step (slot 0n: not confirmed).
 *  `warnings` (ready): those shown before each signed step, once each. */
export type FeedReceipt = { state: 'ready' | 'failed' | 'pending'; feed: string; signatures: { kind: StepKind; signature: string; slot: bigint; lastValidBlockHeight?: string; sentSlot?: string }[]; price: Price | null; error?: MimirError;
  warnings?: string[] };

const fail = (code: MimirErrorCode, message: string, cause?: unknown, retry: 'never' | 'later' | 'now' = code === 'PLAN_STALE' || code === 'EXPIRED' ? 'now' : 'never'): never => { throw new MimirError(code, message, retry, { cause }); };
const SIGNATURE_FEE = 5_000n, PRIORITY_MICRO_LAMPORTS = 10_000n;
const networkFee = (cu: number, signatures = 1) => SIGNATURE_FEE * BigInt(signatures) + BigInt(cu) * PRIORITY_MICRO_LAMPORTS / 1_000_000n;
const NO_TARIFF: Tariff = { tariffColaRaw: 0n, tariffCola: '0' };
const FIRST_PRICE_ESTIMATE = 'totalLamports includes the first-price fee cap and estimated network fees. Check the step review before signing.';
const firstPriceCost = (rows: number, cap: bigint) => networkFee(mimirV1RefreshComputeUnitLimit(rows)) + cap;
const creationSteps = (costLamports: bigint, firstPrice: bigint, merged: boolean): PlannedStep[] => merged
  ? [{ kind: 'create+price', costLamports: costLamports + firstPrice }]
  : [{ kind: 'create', costLamports }, { kind: 'first-price', costLamports: firstPrice }];
function checkRefreshFee(plan: FeedPlan | CompositePlan, fee: bigint, cap = plan.maxRefreshFeeLamports) {
  if (cap !== undefined && fee > cap) {
    throw new MimirError('REVIEW_CHANGED', `${plan.ticker}: the first-price fee rose from ${cap} to ${fee} lamports`, 'never',
      { hint: 'Review a new plan before continuing. Pass after: error.signatures to reuse a completed purchase.' });
  }
}
const tariffOf = (e: MimirBetaCollateralRequiredError): Tariff => {
  const raw = e.requiredAmountRaw, unit = 10n ** BigInt(e.decimals), frac = (raw % unit).toString().padStart(e.decimals, '0').replace(/0+$/, '');
  return { tariffColaRaw: raw, tariffCola: `${raw / unit}${frac ? `.${frac}` : ''}` };
};
const INTERVAL: readonly Recipe[] = ['orca-marker-quiet', 'cpmm-quiet-interval-v2', 'damm-onlyb-interval-v1', 'damm-reserve-interval-v3'];

/** Jupiter's keyless `GET /swap/v2/build` (public default, rate-limited: 0.5 RPS keyless, 1 RPS with a free key). Never a paid API. */
export function jupiterSwapBuild(opts: { apiKey?: string } = {}): BuildSwap {
  return (q) => buildQuote({ url: new URL('https://api.jup.ag/swap/v2/build'), envelope: false, ...(opts.apiKey ? { headers: { 'x-api-key': opts.apiKey } } : {}),
    authority: q.taker as Address, collateralMint: q.outputMint as Address, amount: q.amount, ...(q.signal ? { signal: q.signal } : {}), ...(q.failFast ? { failFast: true } : {}) });
}

/** Node/bot signer over `partiallySignMimirBetaTransactionV1`. */
export async function keyPairSigner(keyPair: CryptoKeyPair): Promise<SignStep> {
  const signerAddress = await getAddressFromPublicKey(keyPair.publicKey);
  return async (step) => (await partiallySignMimirBetaTransactionV1({ transaction: step.transaction, signerAddress, keyPair })).serializedTransaction;
}

type Rpc = ReturnType<typeof createSolanaRpc>;
const FENCED = new Set(['getAccountInfo', 'getMultipleAccounts', 'getLatestBlockhash', 'simulateTransaction', 'getSlot', 'getBalance', 'getBlockHeight']);
const CONFIG_AT: Record<string, number> = { getLatestBlockhash: 0, getSlot: 0, getBlockHeight: 0 };
const COMMITMENTS = ['processed', 'confirmed', 'finalized'];
/**
 * A load-balanced RPC never answers behind a slot it already showed at the same or a stronger commitment: each read carries `minContextSlot` =
 * the highest context seen at its commitment (Kit's default: confirmed) or a stronger one, and a node that has not reached it (-32016) is asked
 * again at once, a bounded number of times.
 */
function monotonic(rpc: Rpc): Rpc {
  const seen = COMMITMENTS.map(() => 0n);
  return new Proxy(rpc, { get: (target, method: string) => {
    const raw = (target as unknown as Record<string, (...a: unknown[]) => { send(): Promise<unknown> }>)[method]!;
    const call = (...a: unknown[]) => ({ send: () => limited(() => raw(...a).send()) });
    if (!FENCED.has(method)) return call;
    return (...args: unknown[]) => ({ send: async () => {
      for (let attempt = 1; ; attempt++) {
        const a = [...args], at = CONFIG_AT[method] ?? 1, config = (a[at] ?? {}) as { minContextSlot?: bigint; commitment?: string };
        const level = Math.max(0, COMMITMENTS.indexOf(config.commitment ?? 'confirmed')), floor = seen[level]!;
        if (floor > 0n && (config.minContextSlot ?? 0n) < floor) a[at] = { ...config, minContextSlot: floor };
        try {
          const result = await call(...a).send() as { context?: { slot?: bigint } };
          if (method !== 'getSlot' && method !== 'getBlockHeight' && result?.context !== undefined) {
            const c = result.context?.slot as unknown;
            if (!(typeof c === 'bigint' ? c >= 0n && c < 1n << 64n : Number.isSafeInteger(c) && (c as number) >= 0)) throw new MimirError('RPC', `${method} returned an invalid context slot`, 'later');
            const min = (a[at] as { minContextSlot?: bigint } | undefined)?.minContextSlot;
            if (min !== undefined && BigInt(c as bigint) < BigInt(min)) throw new Error('Minimum context slot has not been reached (answer below the requested minContextSlot)');
          }
          const slot = method === 'getSlot' ? BigInt(result as unknown as bigint) : result?.context?.slot;
          if (slot !== undefined) for (let l = 0; l <= level; l++) if (BigInt(slot) > seen[l]!) seen[l] = BigInt(slot);
          return result;
        } catch (e) {
          if (attempt >= 30 || !/Minimum context slot has not been reached/.test(String((e as Error)?.message))) throw e;
        }
      }
    } });
  } });
}
/** HTTP 429/503 retried twice, after Retry-After or 1 s then 2 s, within 20 s, like the price path. */
async function limited<T>(send: () => Promise<T>): Promise<T> {
  for (let attempt = 0, waited = 0; ; attempt++) {
    try { return await send(); } catch (e) {
      const status = (e as { context?: { statusCode?: number } })?.context?.statusCode ?? Number(/HTTP error \((\d+)\)/.exec(String((e as Error)?.message))?.[1]);
      const delay = retryAfter(e) ?? 1_000 * 2 ** attempt;
      if (attempt >= 2 || (status !== 429 && status !== 503) || waited + delay > 20_000) throw e;
      await new Promise((r) => setTimeout(r, delay));
      waited += delay;
    }
  }
}
type Context = { rpc: Rpc; rpcUrl: string; deps: V1CreationDependencies; base: Parameters<typeof prepareV1SimpleFeed>[1]; pools: MimirBetaEligiblePool[]; recipes: Recipe[];
  mix: PoolMix; autoWeights?: number[]; weights?: number[]; statuses: PoolStatus[];
  /** Each pool's index in the listed pools. */
  indexes: number[] };

/** The plan carries no RPC URL (it may hold a key): it stays here, bound to the plan's args. */
type Endpoints = { rpc?: string; wsUrl?: string; api?: string };
const endpoints = new WeakMap<object, Endpoints>();
const rpcOf = (args: Endpoints) => endpoints.get(args)?.rpc ?? args.rpc;
function planArgs<A extends Endpoints>(args: A, extra: Partial<A>): A {
  const { rpc, wsUrl, api, simulation: _, ...rest } = args as A & { simulation?: unknown }, bound = endpoints.get(args), out = { ...rest, ...extra } as A;
  endpoints.set(out, { ...bound, ...(rpc ? { rpc } : {}), ...(wsUrl ? { wsUrl } : {}), ...(api ? { api } : {}) });
  return out;
}
const simulationOf = (args: { simulation?: SimulationPayer }) => args.simulation ? { simulation: { payer: args.simulation.payer as Address, lamports: args.simulation.lamports } } : {};
/** `out`, bound to the endpoints of `args`. */
function withEndpoints<A extends object>(args: object, out: A): A {
  const bound = endpoints.get(args);
  if (bound) endpoints.set(out, bound);
  return out;
}
/** Tickers are case-insensitive like `getPrice`: upper-cased, keeping the args' bound endpoints. */
const tickerCase = /^[a-z0-9]{1,12}$/i;
function upperTickers<A extends Endpoints & { ticker: string; components?: CompositeComponent[] }>(args: A): A {
  return withEndpoints(args, { ...args, ticker: typeof args.ticker === 'string' ? args.ticker.toUpperCase() : args.ticker,
    ...(Array.isArray(args.components) ? { components: args.components.map((c) => typeof c?.feed === 'string' && tickerCase.test(c.feed) ? { ...c, feed: c.feed.toUpperCase() } : c) } : {}) });
}

const rowVectorsOf = (rpcUrl: string): V1CreationDependencies['rowVectors'] => async (rows, memberships, opts) => {
  const [{ Connection }, { mimirV1RowVectors }] = await Promise.all([import('@solana/web3.js'), import('../v1/refresh.js')]);
  return mimirV1RowVectors(new Connection(rpcUrl, 'confirmed'), rows, memberships, opts);
};

/** The RPC alone, no pool discovery: the own-unpriced resume and its first price need nothing else. */
const lightContext = (args: FeedArgs) => { const rpcUrl = rpcOf(args) ?? DEFAULT_RPC; return { rpc: monotonic(createSolanaRpc(rpcUrl)), rpcUrl }; };
async function context(args: FeedArgs): Promise<Context> {
  if (!/^[A-Z0-9]{1,12}$/.test(args.ticker)) fail('INVALID_INPUT', 'ticker must be 1-12 of A-Z0-9');
  const rpcUrl = rpcOf(args) ?? DEFAULT_RPC, rpc = monotonic(createSolanaRpc(rpcUrl));
  const quoteMint = args.quote === 'SOL' ? SOL_QUOTE_MINT : USDC_QUOTE_MINT, authority = args.payer as Address;
  const found = args.pools ? { wanted: args.pools, statuses: [] } : candidatePools(await poolCandidates(args.baseMint, args.quote, args.discovery === 'rpc' ? { rpc: rpcUrl } : { ...(endpoints.get(args)?.api ?? args.api ? { api: endpoints.get(args)?.api ?? args.api! } : {}) }).catch((e) => {
    throw rpcOf(args) && e instanceof MimirError && e.hint.includes('new Mimir({ rpc })') ? new MimirError(e.code, e.message, e.retry, { cause: e, hint: "Retry in a few seconds, or discover pools on your rpc: discovery: 'rpc'." }) : e; }));
  if (!found.wanted.length && !found.statuses.length) fail('NO_POOL', `no eligible pool for ${args.baseMint}/${args.quote}`);
  const statuses: PoolStatus[] = [];
  const eligible = await fresh(() => { statuses.length = 0; return resolveEligiblePoolsSplit(rpc as never, args.baseMint as Address, quoteMint, found.wanted as Address[], statuses); }, 10);
  statuses.push(...found.statuses);
  const usable = plannedPools(eligible, statuses, !!args.pools, `${args.baseMint}/${args.quote}`), pools = args.pools ? usable : usable.slice(0, 1);
  // Positional arrays follow the listed pools: each kept pool takes its own entry.
  const listed = args.pools ?? pools.map((p) => p.pool), at = pools.map((p) => listed.indexOf(p.pool));
  if (Array.isArray(args.recipe) && args.recipe.length !== listed.length) fail('INVALID_INPUT', `Provide one recipe for all pools or one recipe per listed pool, ${listed.length} here.`);
  const chosen = selectedRecipes(pools, Array.isArray(args.recipe) ? at.map((i) => args.recipe![i] as Recipe) : args.recipe);
  const bad = chosen.find((r) => INTERVAL.includes(r));
  if (bad) fail('NOT_SUPPORTED', `${bad}: interval recipes are not supported yet in @quantulabs/mimir-sdk/create; use default, native-bounded or current-point`);
  if (args.require) {
    const { scoreRecipes } = await import('./recommend.js');
    const scoring = { usdcMint: USDC_QUOTE_MINT, solUsdcX64: args.solUsdcX64, require: args.require };
    if (!scoreRecipes(pools, chosen, scoring)) fail('NO_POOL', 'The selected recipes cannot meet the requested market grade or minimum score.');
    if ((args.recipe === undefined || args.autoRecipe) && chosen.includes('native-bounded')) {
      args.spotMeetsRequire = !!scoreRecipes(pools, undefined, scoring);
    }
  }
  if (args.weights !== undefined && (!Array.isArray(args.weights) || args.weights.length !== listed.length || args.weights.some((w) => !Number.isInteger(w) || w < 1 || w > 10_000))) {
    fail('INVALID_INPUT', `weights takes one integer from 1 to 10000 per listed pool, ${listed.length} here`);
  }
  const given = args.weights && at.map((i) => args.weights![i]!);
  const { mimirV1SetWeights, mimirV1SetMix } = await import('./recommend.js');
  const equal = pools.map(() => Math.ceil(10_000 / pools.length)), auto = given ? null : mimirV1SetWeights(pools, chosen);
  const autoWeights = auto?.some((w, i) => w !== equal[i]) ? auto : undefined, weights = given ?? autoWeights;
  const recipes = chosen.map((r) => r === 'default' ? null : r as MimirClassicRowRecipe);
  const deps = { deployment: MIMIR_MAINNET_DEPLOYMENT, rpc, rpcUrl, rowVectors: rowVectorsOf(rpcUrl), isTransportError, ...simulationOf(args) } as unknown as V1CreationDependencies;
  const [ata] = await findMimirV1AssociatedTokenAddress(authority, MIMIR_MAINNET_COLLATERAL_MINT);
  const base = { authority, ticker: args.ticker, baseMint: args.baseMint as Address, quoteMint, pools, policy: MIMIR_MAINNET_CLASSIC_POLICY,
    identity: { asset: authority, agentUri: '' } as never, creatorCollateralTokenAccount: ata, variant: 'new' as const, ...(args.mediaMemoSha ? { mediaMemoSha: args.mediaMemoSha } : {}),
    ...(recipes.some((r) => r !== null) ? { recipes } : {}), ...(weights ? { weights } : {}), ...(quoteMint === SOL_QUOTE_MINT ? { solConversionSourceConfig: MIMIR_MAINNET_SOL_CONVERSION_SOURCE_CONFIG } : {}) };
  return { rpc, rpcUrl, deps, base: base as never, pools, recipes: chosen, mix: mimirV1SetMix(pools, chosen, weights ?? equal), ...(autoWeights ? { autoWeights } : {}), ...(given ? { weights: given } : {}), statuses, indexes: at };
}

const TOKEN_PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];
/** The base mint is a mint account, and every given pool holds it: typed before pool resolution. */
async function checkMint(rpc: Rpc, mint: string, pools?: readonly string[]) {
  if (typeof mint !== 'string' || !isAddress(mint)) fail('INVALID_INPUT', `${mint}: baseMint is not a valid mint address`);
  if (pools?.some((p) => typeof p !== 'string' || !isAddress(p))) fail('INVALID_INPUT', 'pools must be pool addresses');
  const read = (await rpc.getMultipleAccounts([mint, ...pools ?? []] as Address[], { commitment: 'confirmed', encoding: 'base64' }).send()).value;
  const m = read[0], data = m ? fromBase64(m.data[0]) : null;
  if (!m || !TOKEN_PROGRAMS.includes(m.owner) || !(data!.length === 82 || (m.owner === TOKEN_PROGRAMS[1] && data!.length > 165 && data![165] === 1))) fail('NOT_FOUND', `${mint} is not a token mint`);
  const key = getAddressEncoder().encode(mint as Address);
  const wrong = (pools ?? []).find((_, i) => { const d = read[i + 1] ? fromBase64(read[i + 1]!.data[0]) : null; return !d || !d.some((_, at) => key.every((b, j) => d[at + j] === b)); });
  if (wrong) fail('NOT_FOUND', `${wrong} is not a pool of ${mint}`);
}

function recipesOf(pool: MimirBetaEligiblePool, poolCount: number): RecipeChoice[] {
  return admittedRecipes(pool.creation.adapterType, pool.creation.adapterVersion).map((r) => {
    const recipe = (r ?? 'default') as Recipe, interval = INTERVAL.includes(recipe);
    return { recipe, marketEligible: marketEligible(r, pool.creation, poolCount), supported: !interval,
      mimirTransactions: !interval ? 1 : recipe === 'orca-marker-quiet' ? 2 : 3, firstPriceAfterSeconds: interval ? 120 : 0 };
  });
}

/** A load-balanced RPC answers a node or a slot behind the frame: re-run from fresh reads, a bounded few times, no wait. */
const lagging = (e: unknown) => e instanceof ReviewIntentChangedError && (e.refusal as { origin?: string } | undefined)?.origin === 'context-regression'
  || /Minimum context slot has not been reached|context regressed|RPC_CONTEXT_MISMATCH|not authentic for the context slot/.test(String((e as Error)?.message ?? e));
async function fresh<T>(run: () => Promise<T>, attempts = 6): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await run(); } catch (e) { if (i >= attempts || !lagging(e)) throw e; }
  }
}

/** `typedError`, keeping a resume call's `after` on an error raised before any step was sent. */
export const typed = (error: unknown, after?: CreateOptions['after']): never => {
  try { return typedError(error); } catch (e) {
    throw Array.isArray(after) && after.length && e instanceof MimirError && !e.signatures ? Object.assign(withSignatures(e, after.filter((r) => r && typeof r === 'object').map((r) => ({ slot: '0', ...r, kind: r.kind as StepKind }))),
      'session' in e ? { session: (e as { session: unknown }).session } : {}) : e;
  }
};
/** `e` with `signatures`, its other fields kept; a bare `now` hint becomes its code's own. */
export const withSignatures = (e: MimirError, signatures: NonNullable<MimirError['signatures']>) => new MimirError(e.code, e.message, e.retry, { name: e.name,
  hint: e.hint === HINTS.now ? undefined : e.hint,
  cause: e.cause ?? e, candidates: e.candidates, feeds: e.feeds, components: e.components, pools: e.pools, size: e.size, rows: e.rows, signatures });
const typedError = (error: unknown): never => {
  if (error instanceof MimirError) throw error;
  if ((error as Error)?.name === 'SolanaError' || /fetch failed|HTTP error \(/.test(String((error as Error)?.message))) fail('RPC', String((error as Error)?.message ?? error), error, 'later');
  if (error instanceof UnpriceableFeedError) throw new MimirError('UNPRICEABLE', error.message, error.retry ?? 'never', { cause: error, components: error.components });
  if (error instanceof InsufficientSolError) fail('INSUFFICIENT_SOL', error.message, error, 'later');
  if (error instanceof CompositeExistsError) throw new MimirError('FEED_EXISTS', error.message, 'never', { cause: error, hint: 'Read it with mimir.price(), or change a quantity or a component.',
    feeds: [{ feed: error.feed, ticker: error.ticker ?? '', quote: '' }] });
  if (error instanceof MimirBetaError && error.code === 'DLMM_POINT_UNQUALIFIED') {
    throw new MimirError('UNPRICEABLE', error.message.replace(/^DLMM_POINT_UNQUALIFIED:/, ''), 'later', { cause: error,
      hint: 'The pool cannot publish a current point now (market state): retry later, or pass recipe: "native-bounded" or "default".' });
  }
  if (error instanceof MimirBetaError && error.code === 'INVALID_ARGUMENT') {
    const reason = error.message.replace(/^INVALID_ARGUMENT:/, ''), mint = /^(base|quote) mint address invalid$/.exec(reason);
    throw new MimirError('INVALID_INPUT', mint ? `${mint[1]}Mint is not a valid mint address` : reason, 'never', { cause: error, ...error.details });
  }
  throw MimirError.from(error);
};

/**
 * The funding facts the SDK refuses with: feed, variant, exact remaining costs. Builds no transaction for signing. A creation that burns no COLA
 * (a one-character ticker spends its allowance) returns its prepared CREATE instead.
 */
async function fundingFacts(c: Context) {
  const result = await fresh(() => prepareV1SimpleFeed(c.deps, { ...c.base, allowCollateralFunding: true, estimateFundingCosts: true, fullCollateralPurchase: true } as never)
    .then((prepared) => ({ prepared }), (e: unknown) => { if (lagging(e)) throw e; return { error: e }; })).catch((e: unknown) => ({ error: e }));
  if ('prepared' in result) return result.prepared;
  if (!(result.error instanceof MimirBetaCollateralRequiredError)) return typed(result.error);
  return result.error;
}
const collateral = (facts: Awaited<ReturnType<typeof fundingFacts>>) =>
  facts instanceof MimirBetaCollateralRequiredError ? facts : fail('PLAN_STALE', 'this creation burns no COLA: no purchase step');
/** Payer debit of a prepared CREATE: its network fee plus what the program takes from the payer (rent, fees). */
const debitOf = (fee: bigint, next: MimirBetaPreparedStep, payer: string) => {
  const program = next.review.expectedWrites.find((w) => w.address === payer && w.proof.kind === 'lamports')?.proof as { programDeltaLamports?: bigint } | undefined;
  return fee - (program?.programDeltaLamports ?? 0n);
};
/** The confirmed fee of a built step's own message, from a bank at or after `minContextSlot` (its reviewed simulation). */
const exactFee = async (rpc: Rpc, t: MimirBetaUnsignedTransaction, minContextSlot?: bigint) => {
  const quote = await quoteTxV1Fee(rpc as never, t, { commitment: 'confirmed', ...(minContextSlot === undefined ? {} : { minContextSlot }) });
  if (minContextSlot !== undefined && quote.context.slot < minContextSlot) fail('RPC', 'the fee quote is behind the reviewed simulation', undefined, 'later');
  return quote.value ?? fail('PLAN_STALE', 'the step blockhash expired');
};

/** The claimed feed when the payer created it and it was never priced (a CREATE whose separate first price failed), else null. */
async function ownUnpricedFeed(rpc: Rpc, payer: string, claim: Uint8Array, kind: 'feed' | 'composite') {
  const feed = decodeMimirTickerClaim(claim).config, program = MIMIR_MAINNET_DEPLOYMENT.mimirProgramId;
  const [registry] = await findMimirV1RegistryPda(program);
  const admin = kind === 'composite' ? (await findMimirV1AdminConfigPda(program))[0] : undefined;
  const [read, reg, config] = (await rpc.getMultipleAccounts([feed, registry, ...(admin ? [admin] : [])], { commitment: 'confirmed', encoding: 'base64' }).send()).value;
  if (!read || read.owner !== program) return null;
  const data = fromBase64(read.data[0]);
  let id: Uint8Array, rows: number, embeddedRows = 0, hasChildren = false;
  try {
    if (kind === 'feed') {
      const v1 = decodeV1ClassicFeed(data, feed);
      if (v1.owner.creator !== payer || ((v1.proof?.flags ?? 0) & K.PROOF_FLAG_VALID) !== 0) return null;
      id = v1.feedId;
      rows = v1.header.n + v1.header.s;
    } else {
      const v1 = decodeV1CompositeFeed(data, feed);
      if (v1.config.creator !== payer || (await decodePrice({ address: feed, owner: read.owner, executable: read.executable, data }, { slot: 0n })).status !== 'none') return null;
      id = v1.config.feedId;
      rows = v1.rows.length + (v1.converter?.rows.length ?? 0);
      embeddedRows = v1.rows.filter((r) => r.descriptor.mode !== MODE_CHILD_SNAPSHOT).length;
      hasChildren = embeddedRows !== v1.rows.length;
    }
  } catch { return null; }
  if (!reg || reg.owner !== program || reg.executable) return fail('WRONG_OWNER', 'the Mimir registry is missing or foreign');
  const { classicRefreshFeeLamports } = await decodeMimirBetaRegistryContext(registry, fromBase64(reg.data[0]));
  let maxRefreshFeeLamports = BigInt(classicRefreshFeeLamports);
  if (admin) {
    if (!config || config.owner !== program || config.executable) return fail('WRONG_OWNER', 'the Mimir admin config is missing or foreign');
    const { compositeRefreshFeeLamports } = await decodeMimirBetaAdminContext(admin, fromBase64(config.data[0]));
    maxRefreshFeeLamports = mimirV1CompositeRefreshFeeCap({ classicRefreshFeeLamports, compositeRefreshFeeLamports, embeddedRows });
  }
  return { feed, feedId: getAddressDecoder().decode(id) as string, rows, maxRefreshFeeLamports, hasChildren };
}

/** @internal The price of the feed at finalized, read at `slot` or later, when it is a Mimir account created by `payer` and priced, else null: the server split's `ready`, decided from chain state only. */
export async function createdAndPriced(rpc: Rpc, feed: string, payer: string, slot?: bigint): Promise<Price | null> {
  const { context, value: read } = await rpc.getAccountInfo(feed as Address, { commitment: 'finalized', encoding: 'base64', ...(slot ? { minContextSlot: slot } : {}) }).send();
  if (!read || read.owner !== MIMIR_MAINNET_DEPLOYMENT.mimirProgramId) return null;
  const data = fromBase64(read.data[0]), price = () => decodePrice({ address: feed, owner: read.owner, executable: read.executable, data }, { slot: context.slot });
  let classic: ReturnType<typeof decodeV1ClassicFeed> | undefined;
  try { classic = decodeV1ClassicFeed(data, feed as Address); } catch { /* not a classic */ }
  if (classic) return classic.owner.creator === payer && ((classic.proof?.flags ?? 0) & K.PROOF_FLAG_VALID) !== 0 ? price() : null;
  try {
    const p = decodeV1CompositeFeed(data, feed as Address).config.creator === payer ? await price() : null;
    return p && p.status !== 'none' ? p : null;
  } catch { return null; }
}

/** The plan: steps, estimated SOL, prompts, recipe trade-offs and warnings. Builds and signs nothing. */
export function prepareFeed(args: FeedArgs): Promise<FeedPlan> {
  return prepareFeedRaw(upperTickers(args)).catch(typed);
}
async function prepareFeedRaw(args: FeedArgs): Promise<FeedPlan> {
  if (!/^[A-Z0-9]{1,12}$/.test(args.ticker)) fail('INVALID_INPUT', 'ticker must be 1-12 of A-Z0-9');
  const light = lightContext(args);
  const [claim] = await findMimirV1TickerClaimPda(MIMIR_MAINNET_DEPLOYMENT.mimirProgramId, args.ticker);
  const { value: held, context: claimContext } = await light.rpc.getAccountInfo(claim, { commitment: 'confirmed', encoding: 'base64' }).send();
  if (held && held.owner === MIMIR_MAINNET_DEPLOYMENT.mimirProgramId) {
    const own = await ownUnpricedFeed(light.rpc, args.payer, fromBase64(held.data[0]), 'feed')
      ?? fail('TICKER_TAKEN', `${args.ticker} is already claimed (ticker claim ${claim})`);
    if (args.require) {
      // Recovery can only price the sealed rows, regardless of the requested pools or recipes.
      const [{ getFeedInfo, scoreFeed }, { passes }] = await Promise.all([import('../easy/feedInfo.js'), import('./recommend.js')]);
      const info = !held.executable
        ? await getFeedInfo(own.feed, { rpc: light.rpcUrl, payer: args.payer }).catch((error) => {
          const e = MimirError.from(error);
          if (e.retry === 'later') throw e;
          return null;
        }) : null;
      const score = info && !info.untrusted && info.kind === 'token' && info.feed === own.feed && info.creator === args.payer &&
        info.ticker === args.ticker && info.quote === args.quote && info.slot >= claimContext.slot &&
        info.pools.every((p) => p.depthSlot > 0n && p.depthSlot <= info.slot)
        ? scoreFeed({ pools: info.pools, slot: info.slot, quote: info.quote, capBps: info.maxDispersionBps }) : null;
      if (!score || !passes(score, args.require)) fail('NO_POOL', 'The sealed pools cannot verify the requested market grade or minimum score.');
    }
    const steps: PlannedStep[] = [{ kind: 'first-price', costLamports: firstPriceCost(own.rows, own.maxRefreshFeeLamports) }];
    return { kind: 'feed', args: planArgs(args, {}), feed: own.feed, feedId: own.feedId, ticker: args.ticker, pools: [], steps,
      prompts: 1, totalLamports: steps[0]!.costLamports, maxRefreshFeeLamports: own.maxRefreshFeeLamports, warnings: [`${args.ticker} is your feed without a price yet: only its first price remains`, FIRST_PRICE_ESTIMATE], ...NO_TARIFF };
  }
  await checkMint(light.rpc, args.baseMint, args.pools);
  const c = await context(args);
  const pools = c.pools.map((p) => ({ pool: p.pool, venue: venueLabel(p.family), recipes: recipesOf(p, c.pools.length) }));
  const unused = args.pools ? c.statuses.filter((s) => s.status !== 'eligible').map((s) => `not used: ${describePoolStatus(s)}`) : [];
  const mixed = [...unused, ...c.autoWeights ? [`weights ${c.autoWeights.join(', ')}: the bounded, sampled or current-point pools hold at least ${c.mix.qualifiedBps} bps, above the 5000 bps Mimir needs to publish a mixed feed`] : []];
  const chosen = c.recipes, auto = (args.recipe === undefined || !!args.autoRecipe) && chosen.includes('native-bounded');
  const facts = await fundingFacts(c).catch(async (e: unknown) => {
    if (!nativeFallback(args, chosen, e)) throw withRows(c, e);
    return { fallback: await prepareFeedRaw(withEndpoints(args, { ...args, recipe: 'default', autoRecipe: false })), reason: e.message };
  });
  if ('fallback' in facts) return { ...facts.fallback, warnings: [...facts.fallback.warnings, reducedSecurity(` of ${pools.map((p) => p.venue).join(', ')}`, facts.reason)] };
  const maxRefreshFeeLamports = facts.maxRefreshFeeLamports ?? 0n;
  const firstPrice = firstPriceCost(facts.refreshRows ?? c.pools.length, maxRefreshFeeLamports);
  mixed.push(...unverified(facts.unchecked));
  const payerless = facts.unchecked?.includes(PAYER_WITHOUT_SOL) ? { unchecked: facts.unchecked } : {};
  if (!(facts instanceof MimirBetaCollateralRequiredError)) {
    const next = facts.next ?? fail('PLAN_STALE', `${args.ticker} is already created`);
    const steps = creationSteps(debitOf(await exactFee(c.rpc, next.transaction), next, args.payer), next.review.firstPrice ? 0n : firstPrice, !!next.review.firstPrice);
    return { kind: 'feed', args: planArgs(args, { pools: c.pools.map((p) => p.pool), recipe: chosen, ...(c.weights ? { weights: c.weights } : {}), ...(auto ? { autoRecipe: true } : {}) }), feed: facts.plan.feed, feedId: facts.plan.feedId, ticker: args.ticker, pools, mix: c.mix, poolStatus: c.statuses, steps,
      prompts: steps.length, totalLamports: steps.reduce((s, x) => s + x.costLamports, 0n), maxRefreshFeeLamports, warnings: [...mixed, ...next.review.firstPrice ? [] : [FIRST_PRICE_ESTIMATE]], ...payerless, ...NO_TARIFF };
  }
  const feedId = facts.feedId!, [feed] = await findMimirV1ClassicFeedPda(MIMIR_MAINNET_DEPLOYMENT.mimirProgramId, feedId);
  const ataRent = facts.accountMissing ? await readRentExemptLamports(c.rpc as never, 165n) : 0n;
  const steps: PlannedStep[] = [{ kind: 'buy-cola', costLamports: networkFee(49_000) + ataRent },
    ...creationSteps(facts.fundingCosts?.totalLamports ?? 0n, firstPrice, !facts.splitFirstPrice)];
  const warnings = [...mixed, ...pools.flatMap((p, i) => p.recipes.find((r) => r.recipe === chosen[i])?.marketEligible ? []
      : [`${p.venue} ${p.pool}: ${chosen[i]} is not market-eligible (a 1-pool spot feed); native-bounded is, but may pause on a sharp jump`]),
    'totalLamports excludes the ticker tariff (tariffCola); the buy-cola review shows its SOL amount', FIRST_PRICE_ESTIMATE];
  return { kind: 'feed', args: planArgs(args, { pools: c.pools.map((p) => p.pool), recipe: chosen, ...(c.weights ? { weights: c.weights } : {}), ...(auto ? { autoRecipe: true } : {}) }), feed, feedId, ticker: args.ticker, pools, mix: c.mix, poolStatus: c.statuses, steps,
    prompts: steps.length, totalLamports: steps.reduce((s, x) => s + x.costLamports, 0n), maxRefreshFeeLamports, warnings, ...payerless, ...tariffOf(facts) };
}
/** A refused mix names every pool: its index in the listed pools, its recipe and its share of the weight. */
const withRows = (c: Context, e: unknown) => {
  if ((e as { code?: unknown })?.code !== 'CLASSIC_BOUNDED_WEIGHT_INSUFFICIENT') return e;
  const m = MimirError.from(e);
  return new MimirError(m.code, m.message, m.retry, { cause: m.cause ?? e, hint: m.hint,
    rows: c.pools.map((p, i) => ({ index: c.indexes[i]!, pool: p.pool, recipe: c.recipes[i]!, shareBps: c.mix.weightsBps[i]! })) });
};
/** A missing first-price verdict, named for the plan's warnings. */
const NOT_CHECKED = 'first price not checked before payment: ';
const unverified = (unchecked?: string) => unchecked ? [`${NOT_CHECKED}${unchecked}`] : [];
/** The warnings shown before a signature and at completion: pools not used, reduced security, a first price not checked; once each. */
export const shownWarnings = (warnings: readonly string[] = []) =>
  [...new Set(warnings.filter((w) => w.startsWith('not used:') || w.startsWith('reduced security') || w.startsWith(NOT_CHECKED)))];
/** `warnings` with their first-price verdict replaced by a step's latest check, when it made one. */
export const checkedWarnings = (warnings: readonly string[] = [], unchecked?: string | null) =>
  unchecked === undefined ? warnings : [...warnings.filter((w) => !w.startsWith(NOT_CHECKED)), ...unverified(unchecked ?? undefined)];

/** Another creator took the planned variant since: the SDK would now build a different feed. */
const samePlan = (plan: FeedPlan, feedId: string | undefined, feed = plan.feed) => {
  if (feedId !== plan.feedId || feed !== plan.feed) fail('PLAN_STALE', `${plan.ticker}: the planned feed ${plan.feed} is no longer the next free variant; prepare a new plan`);
};

/** Builds step `index` just in time with its exact simulation. Internal to `createFeed` and the simulate-only smoke. */
export function prepareStep(plan: FeedPlan, index: number): Promise<PreparedStep> {
  return prepareStepRaw(plan, index).catch(typed);
}
/** A native default that cannot publish a Fresh first price now (oracle not ready, first price not Fresh): it falls back to spot, labelled. A refusal to rebuild now is not one. */
const nativeFallback = (args: FeedArgs, recipes: readonly Recipe[], e: unknown): e is MimirError => {
  if ((args.recipe !== undefined && !args.autoRecipe) || !recipes.includes('native-bounded') ||
      !(e instanceof MimirError) || (e.code !== 'CLASSIC_NATIVE_NOT_READY' && e.code !== 'UNPRICEABLE') || e.retry === 'now') return false;
  if (args.require && !args.spotMeetsRequire) throw new MimirError('NO_POOL', 'Native pricing is unavailable and the spot fallback fails the requested market-grade or minimum score requirement.', 'never',
    { cause: e, hint: 'Wait for native pricing to recover. If you already bought COLA, pass after: error.signatures to reuse it.' });
  return true;
};
const reducedSecurity = (of: string, reason: string) => `reduced security: the native price${of} cannot publish a Fresh first price now (${reason}); the feed is created as spot`;
/** A native default refused at a later step: the plan turns to spot, labelled, and the step is rebuilt. */
const autoSpot = (plan: FeedPlan, e: unknown) => {
  const recipes = [plan.args.recipe ?? []].flat();
  if (!nativeFallback(plan.args, recipes, e)) return false;
  plan.args.recipe = recipes.map(() => 'default' as const); plan.args.autoRecipe = false;
  plan.warnings.push(reducedSecurity('', e.message));
  return true;
};
async function prepareStepRaw(plan: FeedPlan, index: number): Promise<PreparedStep> {
  // A landed feed has already sealed its recipe. Retrying its price cannot switch it to spot.
  return prepareStepOnce(plan, index).catch((e: unknown) => plan.steps[index]!.kind !== 'first-price' && autoSpot(plan, e) ? prepareStepOnce(plan, index) : Promise.reject(e));
}
async function prepareStepOnce(plan: FeedPlan, index: number): Promise<PreparedStep> {
  const kind = plan.steps[index]!.kind;
  if (kind === 'first-price') {
    const step = await firstPriceStep(lightContext(plan.args), plan, index);
    checkRefreshFee(plan, step.review.maxRefreshFeeLamports ?? 0n);
    return step;
  }
  const c = await context(plan.args);
  if (kind === 'buy-cola') {
    let unchecked: string | undefined;
    const purchase = await fresh(async () => {
      const e = collateral(await fundingFacts(c));
      unchecked = e.unchecked;
      samePlan(plan, e.feedId);
      checkRefreshFee(plan, e.maxRefreshFeeLamports ?? 0n);
      return prepareCollateralPurchase({ cluster: 'mainnet-beta', rpc: c.rpc as never, authority: e.authority, collateralMint: e.mint,
      collateralTokenAccount: e.tokenAccount, decimals: e.decimals, shortfallRaw: e.shortfallRaw, draftHash: e.draftHash, observedBalanceRaw: e.balanceRaw,
      accountMissing: e.accountMissing, costs: e.fundingCosts!, firstPriceLamports: firstPriceCost(e.refreshRows ?? c.pools.length, e.maxRefreshFeeLamports ?? 0n), fingerprints: plan.feed, buildSwap: plan.args.buildSwap ?? jupiterSwapBuild(),
      ...(plan.args.session ? { session: plan.args.session } : {}) }); }).catch((e: unknown) => typed(withRows(c, e)));
    const t = purchase.transaction;
    return { kind, index, transaction: t, unchecked: unchecked ?? null, review: { debitLamports: purchase.inputLamports + purchase.networkFeeLamports + purchase.ataRentLamports,
      networkFeeLamports: purchase.networkFeeLamports, writes: [], firstPrice: false, reviewHash: t.messageHash,
      simulation: { slot: purchase.simulationSlot, unitsConsumed: null, computeUnitLimit: t.config.computeUnitLimit, bytes: t.serializedTransaction.length },
      cola: { minimumOutRaw: purchase.minimumOutputRaw, inputLamports: purchase.inputLamports } } };
  }
  const prepared = await fresh(() => prepareV1SimpleFeed(c.deps, c.base)).catch((e: unknown) => typed(withRows(c, e)));
  const next = prepared.next ?? fail('PLAN_STALE', `${plan.ticker} is already created`);
  samePlan(plan, prepared.plan.feedId, prepared.plan.feed);
  const maxRefreshFeeLamports = prepared.maxRefreshFeeLamports ?? 0n;
  checkRefreshFee(plan, maxRefreshFeeLamports);
  const t = next.transaction, merged = !!next.review.firstPrice;
  const fee = await exactFee(c.rpc, t, next.review.simulation.contextSlot);
  return { kind: merged ? 'create+price' : 'create', index, transaction: t, prepared: next, unchecked: prepared.unchecked ?? null,
    ...(merged ? {} : { remainingFirstPriceLamports: firstPriceCost(prepared.refreshRows ?? c.pools.length, maxRefreshFeeLamports) }),
    review: { debitLamports: debitOf(fee, next, plan.args.payer), networkFeeLamports: fee,
    writes: next.review.expectedWrites, firstPrice: merged, ...(merged ? { maxRefreshFeeLamports } : {}), reviewHash: next.reviewHash,
    simulation: { slot: next.review.simulation.contextSlot, unitsConsumed: next.review.simulation.unitsConsumed, computeUnitLimit: t.config.computeUnitLimit,
      bytes: t.serializedTransaction.length } } };
}

/**
 * A failed first-price simulation of an existing feed: an unknown blockhash or a locked account is rebuilt now; a payer without SOL is
 * INSUFFICIENT_SOL, later; a program error names the feed or the component whose refresh failed, retried as its program error says, the
 * numbers kept in `cause`.
 */
function firstPriceFailure(ticker: string, children: boolean, tx: MimirBetaUnsignedTransaction, err: unknown, logs: unknown): MimirError {
  const raw = JSON.stringify(err, (_k, v) => typeof v === 'bigint' ? Number(v) : v), plain = JSON.parse(raw) as unknown;
  if (/BlockhashNotFound|AccountInUse/.test(raw)) return new MimirError('PLAN_STALE', `${ticker}: its first-price transaction could not be simulated now (${raw}); nothing was sent, call again`, 'now', { cause: plain });
  if (/AccountNotFound|InsufficientFundsForFee/.test(raw)) return new MimirError('INSUFFICIENT_SOL', `${ticker} exists without a price yet: its payer has no SOL for its first price (${raw}). Fund it, then call again with after: error.signatures; nothing is bought or created again.`, 'later', { cause: plain });
  const program = tx.instructions.at(-1)!.programAddress, why = mimirBetaSimulationFailure(plain, logs, program, tx.instructions);
  const ix = why.instructionIndex === null ? undefined : tx.instructions[why.instructionIndex], mimir = ix?.programAddress === program;
  const words = why.rejection ?? (why.customCode !== null && mimir ? MIMIR_ERROR_NAMES[why.customCode] : null) ?? why.errorKind ?? 'an error';
  const component = mimir && ix!.data[0] === MIMIR_FUSED_CLASSIC_TAG && (children || why.instructionIndex !== tx.instructions.length - 1) ? ix!.accounts[0]!.address : null;
  return new MimirError('UNPRICEABLE', `${ticker} exists without a price yet: ${component ? `its component ${component}` : 'its first price'} fails (${words}). Call again with after: error.signatures to retry it; nothing is bought or created again.`,
    why.customCode !== null && mimir ? retryOfProgramCode(why.customCode) : 'never', { cause: plain, ...(component ? { components: [component] } : {}) });
}

/**
 * The first price of a created, unpriced feed (classic or composite), tight compute-unit limit from its simulation. Each step is one transaction:
 * with `group`, child group `at` of `of` planned child-price steps (`at === of`: the index itself); a different group count is PLAN_STALE.
 */
async function firstPriceStep(c: { rpc: Rpc; rpcUrl: string }, plan: { feed: string; ticker: string; args: { payer: string }; components?: CompositePlan['components'] }, index: number,
  group: { at: number; of: number } = { at: 0, of: 0 }): Promise<StepToSign> {
  const kind = group.at < group.of ? 'child-price' as const : 'first-price' as const;
  const full = await refreshInstructions(plan.feed, { rpc: c.rpcUrl, payer: plan.args.payer });
  if ((full.pre?.length ?? 0) !== group.of) fail('PLAN_STALE', `${plan.ticker}: its first price now needs ${(full.pre?.length ?? 0) + 1} transactions; plan again`);
  const refresh = kind === 'child-price' ? { instructions: full.pre![group.at]!, refreshFeeLamports: full.preRefreshFeeLamports![group.at]!, computeUnitLimit: 1_400_000 } : full;
  const checked = kind === 'child-price' ? refresh.instructions.flatMap((ix) => ix.data[0] === MIMIR_FUSED_CLASSIC_TAG ? [ix.accounts[0]!.address as string] : []) : [plan.feed];
  const maxRefreshFeeLamports = refresh.refreshFeeLamports ?? 0n;
  const block = (await c.rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()).value;
  const compile = (cu: number) => compileMimirBetaTransactionV1({ feePayer: plan.args.payer as Address, recentBlockhash: block.blockhash,
    lastValidBlockHeight: block.lastValidBlockHeight, instructions: [buildMimirBetaComputeUnitLimitInstruction(cu), ...refresh.instructions as never[]], keepComputeUnitLimitInstruction: true });
  const simulate = async (tx: MimirBetaUnsignedTransaction, review = false) => {
    const sim = (await c.rpc.simulateTransaction(base64(tx.serializedTransaction) as never,
      { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: false, commitment: 'confirmed',
        ...(review ? { accounts: { addresses: checked, encoding: 'base64' } } : {}) } as never).send()) as unknown as {
          context: { slot: bigint }; value: { err: unknown; logs?: unknown; unitsConsumed?: bigint; accounts?: ({ owner: string; executable: boolean; data: [string, string] } | null)[] } };
    if (sim.value.err) throw firstPriceFailure(plan.ticker, kind === 'child-price', tx, sim.value.err, sim.value.logs);
    return sim;
  };
  const t = await compile(tightComputeUnitLimit((await simulate(await compile(1_400_000))).value.unitsConsumed, refresh.computeUnitLimit));
  const sim = await simulate(t, true);
  for (const [i, address] of checked.entries()) {
    const account = sim.value.accounts?.[i];
    const data = account?.data?.[1] === 'base64' && account.executable === false ? fromBase64(account.data[0]) : undefined;
    let price: Price | undefined;
    if (data) {
      try {
        price = await decodePrice({ address, owner: account!.owner, executable: false, data }, { slot: sim.context.slot });
      } catch { /* Missing or malformed evidence never authorizes a first price. */ }
    }
    if (price?.status === 'fresh') continue;
    const why = data ? noPriceWords(data, address as Address, plan.components) : null;
    throw new MimirError('UNPRICEABLE', `${plan.ticker} exists without a price yet: ${kind === 'child-price' ? `its component ${price?.ticker || address}` : 'its first price'} would not publish now${why?.words ? ` (${why.words})` : ''
    }. Call again with after: error.signatures to give it its first price; nothing is bought or created again.`, 'later',
      { cause: why?.detail ?? `price ${price?.status ?? 'unverified'}`, ...(kind === 'child-price' ? { components: [address] } : why?.components ? { components: why.components } : {}) });
  }
  const fee = await exactFee(c.rpc, t, BigInt(sim.context.slot));
  return { kind, index, transaction: t, review: { debitLamports: fee + maxRefreshFeeLamports, networkFeeLamports: fee, maxRefreshFeeLamports,
    writes: [], firstPrice: true, reviewHash: t.messageHash,
    simulation: { slot: BigInt(sim.context.slot), unitsConsumed: sim.value.unitsConsumed ?? null, computeUnitLimit: t.config.computeUnitLimit, bytes: t.serializedTransaction.length } } };
}

/**
 * @internal A fresh-price Transaction v1 for `payer`: [compute budget, refreshes, yours], simulated (sigVerify off) on a confirmed blockhash,
 * signed by the payer only. A mode-7 index whose children do not fit adds `pre`: child groups, each simulated now with its own Mimir fee;
 * the last transaction is simulated only once they land (before, it reads its children as stale).
 */
export async function freshPriceTransaction(rpcUrl: string, feeds: string | readonly string[], instructions: readonly unknown[], payer: string) {
  const rpc = facadeRpc(rpcUrl);
  const { withFreshPrice } = await import('../easy/refresh.js');
  const own = instructions.map((ix) => (ix as { programId?: unknown }).programId ? kitOf(ix as never) : ix) as never[];
  const fresh = await withFreshPrice({ feeds, instructions: own, payer, rpc: rpcUrl, simulate: true }), ixs = fresh.instructions;
  const block = (await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()).value;
  const simulate = async (t: MimirBetaUnsignedTransaction) => {
    const sim = (await rpc.simulateTransaction(base64(t.serializedTransaction) as never, { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: false, commitment: 'confirmed' } as never)
      .send()) as unknown as { context: { slot: bigint }; value: { err: unknown; logs?: string[] | null; unitsConsumed?: bigint } };
    if (sim.value.err) throw MimirError.from({ message: JSON.stringify(sim.value.err, (_k, v) => typeof v === 'bigint' ? Number(v) : v), logs: sim.value.logs ?? [] }, { instructions: ixs });
    return sim;
  };
  const compile = (instructions: readonly MimirBetaInstruction[]) => compileMimirBetaTransactionV1({ feePayer: payer as Address, recentBlockhash: block.blockhash,
    lastValidBlockHeight: block.lastValidBlockHeight, instructions: [...instructions], keepComputeUnitLimitInstruction: true }).catch((e) => { throw MimirError.from(e); });
  const t = await compile(ixs);
  if (t.requiredSigners.length !== 1) fail('INVALID_INPUT', `your instructions need ${t.requiredSigners.length - 1} signer(s) besides the payer; sendWithFreshPrice signs with the payer only`);
  if (!fresh.pre) await simulate(t);
  const writesPayer = own.some((ix: { accounts: readonly { address: string; isWritable: boolean }[] }) => ix.accounts.some((a) => a.address === payer && a.isWritable));
  const classicRefreshFeeLamports = fresh.classicRefreshFeeLamports;
  const pre = await Promise.all((fresh.pre ?? []).map(async (group, i) => {
    const p = await compile([buildMimirBetaComputeUnitLimitInstruction(1_400_000), ...group]);
    await simulate(p);
    return Object.assign(p, { mimirFee: { refreshFeeLamports: fresh.preRefreshFeeLamports![i]!, classicRefreshFeeLamports, writesPayer: false } });
  }));
  return Object.assign(t, { mimirFee: { refreshFeeLamports: fresh.refreshFeeLamports, classicRefreshFeeLamports, writesPayer }, pre, childAgeSlots: fresh.childAgeSlots ?? 0 });
}
/** @internal One transaction of `freshPriceTransaction`, the last or a `pre` group. */
export type FreshPriceTx = Pick<MimirBetaUnsignedTransaction, 'requiredSigners' | 'config'> & { mimirFee: { refreshFeeLamports: bigint; classicRefreshFeeLamports: number; writesPayer: boolean } };

/**
 * Tag89 signs the planned Registry fee as its program-enforced cap. This proactive signing check also requires the live fee to match
 * and bounds the simulated payer debit by the network fee plus planned Mimir fees (unless your own instructions write the payer).
 * Returns a refusal message, or null.
 */
export async function freshPriceFeeDrift(t: FreshPriceTx, registryAccount: { address: string; data: Uint8Array } | null, payerBefore: bigint | null, payerAfter: bigint | null): Promise<string | null> {
  const registry = registryAccount && await decodeMimirBetaRegistryContext(registryAccount.address as Address, registryAccount.data).catch(() => null);
  if (!registry) return 'the Mimir registry could not be read at signing';
  const fee = registry.classicRefreshFeeLamports;
  if (fee !== t.mimirFee.classicRefreshFeeLamports) return `the Mimir refresh fee changed from ${t.mimirFee.classicRefreshFeeLamports} to ${fee} lamports`;
  const most = t.mimirFee.refreshFeeLamports + 5_000n * BigInt(t.requiredSigners.length) + (t.config.priorityFeeLamports ?? 0n);
  if (!t.mimirFee.writesPayer && payerBefore !== null && payerAfter !== null && payerBefore - payerAfter > most) {
    return `the payer would pay ${payerBefore - payerAfter} lamports, above the ${most} planned`;
  }
  return null;
}
const kitOf = (ix: { programId: { toBase58(): string }; keys: { pubkey: { toBase58(): string }; isSigner: boolean; isWritable: boolean }[]; data: Uint8Array }) =>
  ({ programAddress: ix.programId.toBase58() as Address, data: Uint8Array.from(ix.data), accounts: ix.keys.map((k) => ({ address: k.pubkey.toBase58() as Address, isSigner: k.isSigner, isWritable: k.isWritable })) });

/** The only programs a creation step calls: Mimir, compute budget, system, SPL Token, Token-2022, associated token, Jupiter, Memo. */
const STEP_PROGRAMS = new Set(["hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR", "ComputeBudget111111111111111111111111111111", "11111111111111111111111111111111",
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
  "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4", "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"]);

/** The TxV1 config compute-unit limit (mask bit 2, after the u64 priority fee); a ComputeBudget SetComputeUnitLimit instruction with another value counts as a change. */
export function computeUnitLimitOf(message: Uint8Array): number | null {
  const m = getCompiledTransactionMessageDecoder().decode(message) as unknown as { version: number; configMask: number; configValues: { value: unknown }[];
    staticAccounts: string[]; instructionHeaders: { programAccountIndex: number }[]; instructionPayloads: { instructionData: Uint8Array }[] };
  if (m.version !== 1 || !(m.configMask & 4)) return null;
  const limit = Number(m.configValues[(m.configMask & 3) === 3 ? 1 : 0]!.value);
  return m.instructionHeaders.some((h, i) => { const d = m.instructionPayloads[i]!.instructionData;
    return m.staticAccounts[h.programAccountIndex] === 'ComputeBudget111111111111111111111111111111' && d[0] === 2
      && (d.length !== 5 || new DataView(d.buffer, d.byteOffset).getUint32(1, true) !== limit); }) ? null : limit;
}

/** The TxV1 config priority fee in lamports (mask bits 0-1, a u64), 0 without one. */
export function priorityFeeOf(message: Uint8Array): bigint {
  const m = getCompiledTransactionMessageDecoder().decode(message) as unknown as { configMask: number; configValues: { value: unknown }[] };
  return (m.configMask & 3) === 3 ? m.configValues[0]!.value as bigint : 0n;
}

/** @internal The wallet admission of a signed step and its fee-payer signature: TxV1 is message-first, the signature slots trail the message. */
export async function admitSigned(transaction: MimirBetaUnsignedTransaction, payer: string, signed: Uint8Array) {
  const m = getCompiledTransactionMessageDecoder().decode(transaction.serializedMessage) as { staticAccounts: readonly Address[]; header: { numSignerAccounts: number; numReadonlyNonSignerAccounts: number } };
  const tokenAccounts = m.staticAccounts.slice(m.header.numSignerAccounts, m.staticAccounts.length - m.header.numReadonlyNonSignerAccounts);
  const admission = await admitMimirBetaWalletSignedTransactionV1({ transaction, walletAddress: payer as Address, walletSignedTransaction: signed, collateralTokenAccount: { tokenAccounts } })
    .catch((e) => fail('REVIEW_CHANGED', 'the wallet changed this transaction beyond the network fee; nothing was sent', e));
  if (computeUnitLimitOf(admission.serializedMessage) !== transaction.config.computeUnitLimit) {
    fail('REVIEW_CHANGED', 'the wallet changed the compute-unit limit; nothing was sent');
  }
  const at = admission.serializedMessage.length;
  return { admission, signature: (await import('bs58')).default.encode(signed.subarray(at, at + 64)) };
}

/** RPC/transport failures (429, 5xx, network), never a program or review refusal. */
function isTransportError(e: unknown): boolean {
  const ctx = (e as { context?: { statusCode?: number } })?.context;
  if (typeof ctx?.statusCode === 'number') return ctx.statusCode === 429 || ctx.statusCode >= 500;
  return e instanceof TypeError || /fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|socket hang up|network|HTTP error \((429|5\d\d)\)/i.test(String((e as Error)?.message ?? e));
}
const retryAfter = (e: unknown) => {
  const h = (e as { context?: { headers?: Headers | Record<string, string> } })?.context?.headers;
  const v = h ? (typeof (h as Headers).get === 'function' ? (h as Headers).get('retry-after') : (h as Record<string, string>)['retry-after']) : null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n * 1_000 : undefined;
};
/** A wait read that rides out 429/transport errors: undefined while backing off (exponential, or Retry-After), so the wait keeps going. */
function backoff() {
  let until = 0, delay = 1_000;
  return async <T>(read: () => Promise<T>): Promise<T | undefined> => {
    if (Date.now() < until) return undefined;
    try { const v = await read(); delay = 1_000; return v; } catch (e) {
      if (!isTransportError(e)) throw e;
      until = Date.now() + (retryAfter(e) ?? delay); delay = Math.min(delay * 2, 16_000);
      return undefined;
    }
  };
}

/** @internal Sends a signed wire (the same bytes rebroadcast until processed or expired) and waits for `finalized`. */
export async function submit(rpc: Rpc, wsUrl: string, signed: Uint8Array, signature: string, lastValidBlockHeight: bigint, patient = backoff(),
  rebroadcastMs = 1_000, sent?: () => unknown, commitment: 'confirmed' | 'finalized' = 'finalized') {
  const wire = base64(signed);
  const send = async () => { await rpc.sendTransaction(wire as never, { encoding: 'base64', skipPreflight: true, maxRetries: 0n } as never).send().catch(() => undefined); };
  await send();
  const hook = await Promise.resolve().then(sent).then(() => undefined, (error: unknown) => ({ error }));
  let slot = 0n, fence = 0n;
  const outcome = await confirmSignature({ wsUrl, signature, commitment, rebroadcast: send, rebroadcastMs, timeoutMs: 120_000, pollMs: 1_000,
    onConfirmedSlot: (at, level) => { if (commitment === 'confirmed' || level === 'finalized') slot = BigInt(at); },
    getStatus: async (s, history) => {
      const read = await patient(() => rpc.getSignatureStatuses([s as never], { searchTransactionHistory: !!history }).send()).catch(() => undefined);
      const got = statusOf(read);
      if (!got) return undefined;
      const status = got.status;
      if (!status && history && got.contextSlot < fence) return undefined;
      if (status?.slot) slot = BigInt(status.slot);
      return status as never;
    },
    expired: async () => {
      const height = await patient(() => rpc.getBlockHeight({ commitment }).send()).catch(() => undefined);
      if (height === undefined || height <= lastValidBlockHeight) return false;
      const at = await patient(() => rpc.getSlot({ commitment }).send()).catch(() => undefined);
      if (at === undefined) return false;
      fence = BigInt(at);
      return true;
    } });
  if (hook) throw hook.error;
  return { outcome, slot };
}
/** @internal A monotonic kit RPC with the facade's 429 handling. */
export const facadeRpc = (url: string) => monotonic(createSolanaRpc(url));

/** Signs, sends (same bytes rebroadcast each second until processed or expired) and waits for `finalized`, step by step. */
export function createFeed(plan: FeedPlan, opts: CreateOptions): Promise<FeedReceipt> {
  return runPlan(plan, prepareStep, opts, ['createFeed', 'planFeed']);
}

/** `onStep` is awaited: a throw on `signed` stops before the send. `rebroadcastMs` (default 1,000) paces the resend of the same wire. */
/** `after`: the signatures of an interrupted run (its receipt's or error's `signatures`); a COLA purchase that landed there is reused, never bought again. */
export type CreateOptions = { sign: SignStep; onStep?: (event: StepEvent) => unknown; rpc?: string; wsUrl?: string; rebroadcastMs?: number;
  after?: readonly { kind: string; signature: string; lastValidBlockHeight?: string; sentSlot?: string }[] };
type RunnablePlan = { feed: string; ticker: string; args: Endpoints & { payer: string }; steps: PlannedStep[]; warnings?: readonly string[] };
/** @internal The shared sign/send/wait loop of `createFeed` and `createComposite`. */
export async function runPlan<P extends RunnablePlan>(plan: P, prepare: (plan: P, index: number) => Promise<PreparedStep>,
  opts: CreateOptions, [create, resume]: [string, string]): Promise<FeedReceipt> {
  const rpcUrl = opts.rpc ?? rpcOf(plan.args);
  if (!rpcUrl) return { state: 'failed', feed: plan.feed, signatures: [], price: null,
    error: new MimirError('INVALID_INPUT', `${create} needs your own RPC (\`rpc\` in ${resume} or ${create}); the public endpoint cannot carry the wait`, 'never') };
  if (opts.rpc) plan = { ...plan, args: planArgs({ ...plan.args, rpc: opts.rpc, ...(opts.wsUrl ? { wsUrl: opts.wsUrl } : {}) }, {}) };
  const rpc = monotonic(createSolanaRpc(rpcUrl)), wsUrl = opts.wsUrl ?? endpoints.get(plan.args)?.wsUrl ?? plan.args.wsUrl ?? rpcUrl.replace(/^http/, 'ws');
  const patient = backoff();
  const signatures: FeedReceipt['signatures'] = [];
  let inFlight: string | undefined, sent: { kind: StepKind; signature: string; lastValidBlockHeight: string; sentSlot?: string } | undefined, checked: string | null | undefined;
  const steps = [...plan.steps], reviewed: string[] = [];
  const reused = opts.after?.length && steps[0]?.kind === 'buy-cola' ? await landedBuy(rpc, opts.after, plan.args.payer).catch((error: MimirError) => error) : undefined;
  if (reused instanceof MimirError) return { state: 'pending', feed: plan.feed, price: null, error: reused,
    signatures: opts.after!.map((r) => ({ kind: r.kind as StepKind, signature: r.signature, slot: 0n, ...(r.lastValidBlockHeight ? { lastValidBlockHeight: r.lastValidBlockHeight } : {}), ...(r.sentSlot ? { sentSlot: r.sentSlot } : {}) })) };
  try {
    if (reused) signatures.push(reused);
    for (let i = reused ? 1 : 0; i < steps.length; i++) {
      const build = () => prepare({ ...plan, steps }, i), step = await (signatures.length ? build() : planAgainWhileBusy(build));
      if (step.kind === 'create' && steps[i]!.kind !== 'create') steps.splice(i, 1,
        ...creationSteps(step.review.debitLamports, step.remainingFirstPriceLamports ?? step.review.networkFeeLamports, false));
      if (step.kind === 'create+price' && steps[i + 1]?.kind === 'first-price') steps.splice(i, 2, { kind: step.kind, costLamports: step.review.debitLamports });
      const at = { index: i + 1, of: steps.length };
      if (step.unchecked !== undefined) checked = step.unchecked;
      const shown = shownWarnings([...reviewed, ...checkedWarnings(plan.warnings, checked)]);
      await opts.onStep?.({ kind: step.kind, state: 'prepared', ...at, ...(shown.length ? { warnings: shown } : {}) });
      const sentSlot = step.kind === 'buy-cola' ? await Promise.resolve().then(() => rpc.getSlot({ commitment: 'confirmed' }).send()).then(String, () => undefined) : undefined;
      const signed = await opts.sign(step);
      reviewed.push(...shown);
      const { admission, signature } = await admitSigned(step.transaction, plan.args.payer, signed);
      const err = (await rpc.simulateTransaction(base64(signed) as never, { encoding: 'base64', sigVerify: true, commitment: 'confirmed' } as never).send()
        .catch((cause) => fail('RPC', `${step.kind}: signed simulation unavailable. This step was not sent.`, cause, 'later')))?.value?.err;
      if (err) fail('PLAN_STALE', `${step.kind}: the signed transaction no longer simulates (${JSON.stringify(err, (_k, v) => typeof v === 'bigint' ? Number(v) : v)}); nothing was sent, call ${create} again`);
      if (err !== null) fail('RPC', `${step.kind}: invalid signed simulation response. This step was not sent.`, undefined, 'later');
      await opts.onStep?.({ kind: step.kind, state: 'signed', signature, ...at });
      inFlight = signature;
      sent = { kind: step.kind, signature, lastValidBlockHeight: String(step.transaction.lastValidBlockHeight), ...(sentSlot ? { sentSlot } : {}) };
      const commitment = step.kind === 'child-price' ? 'confirmed' as const : 'finalized' as const;
      const { outcome, slot } = await submit(rpc, wsUrl, signed, signature, step.transaction.lastValidBlockHeight, patient, opts.rebroadcastMs,
        () => opts.onStep?.({ kind: step.kind, state: 'sent', signature, ...at }), commitment);
      if (outcome === 'timeout') fail('RPC', `${step.kind} ${signature}: outcome unknown`);
      if (outcome !== 'confirmed') inFlight = undefined;
      if (outcome !== 'confirmed') fail(outcome === 'expired' ? 'EXPIRED' : 'RPC', `${step.kind} ${signature} ${outcome}`);
      if (step.prepared) await observeV1Operation(rpc as never, [createMimirBetaStageReceipt({ preparedStep: step.prepared, signature, attempt: 1,
        retryOfSignature: null, signedMessage: admission.serializedMessage })]);
      signatures.push({ kind: step.kind, signature, slot });
      inFlight = sent = undefined;
      await opts.onStep?.({ kind: step.kind, state: commitment, signature, slot, ...at });
    }
    const landed = signatures.at(-1)?.slot ?? 0n;
    const read = await rpc.getAccountInfo(plan.feed as Address, { commitment: 'finalized', encoding: 'base64', ...(landed ? { minContextSlot: landed } : {}) }).send();
    const data = read.value ? fromBase64(read.value.data[0]) : null;
    const price = read.value && data ? await decodePrice({ address: plan.feed, owner: read.value.owner, executable: read.value.executable, data }, { slot: read.context.slot }) : null;
    if (price?.status === 'fresh' || (price?.status === 'needs-refresh' && price.validUntilSlot >= landed)) return { state: 'ready', feed: plan.feed, signatures, price, warnings: shownWarnings(reviewed) };
    const why = data ? noPriceWords(data, plan.feed as Address) : null;
    return { state: 'failed', feed: plan.feed, signatures, price, error: new MimirError('UNPRICEABLE', `${plan.ticker} exists without a fresh price: after its last step it is ${price?.status ?? 'unreadable'}${
      why?.words ? ` (${why.words})` : ''}. Call ${create} again with after: error.signatures to give it its first price; nothing is bought or created again.`, 'later', { cause: why?.detail }) };
  } catch (error) {
    if (sent) signatures.push({ ...sent, slot: 0n });
    if (inFlight) return { state: 'pending', feed: plan.feed, signatures, price: null,
      error: new MimirError('RPC', `${inFlight} was sent; its outcome is unknown. Call ${create} again with after: error.signatures: the COLA already bought is reused`, 'later', { cause: error }) };
    return { state: 'failed', feed: plan.feed, signatures, price: null, error: MimirError.from(error) };
  }
}

/** One index component: an existing classic feed (its ticker or feed id) and its quantity (a decimal, up to 9 places). */
export type CompositeComponent = { feed: string; quantity: string };
export type CompositeArgs = { payer: string; ticker: string; components: CompositeComponent[]; quote: 'USDC' | 'SOL'; displayName?: string;
  rpc?: string; wsUrl?: string; buildSwap?: BuildSwap; mediaMemoSha?: string; session?: PurchaseSession; simulation?: SimulationPayer };
export type CompositePlan = { kind: 'composite'; args: CompositeArgs; feed: string; feedId: string; ticker: string;
  /** `snapshot`: a classic read through its published snapshot (`mimirV1SnapshotChildren`); others embed their one row. `point`: such a
   *  classic with a current-point or DUAL row, refreshed in the index's own transaction (`mimirV1PointChild`). */
  components: { feed: string; feedId: string; ticker: string; quantityX64: bigint; snapshot?: true; point?: true }[]; steps: PlannedStep[]; prompts: number; totalLamports: bigint;
  activationFeeLamports: bigint; maxRefreshFeeLamports?: bigint; warnings: string[]; accounts?: CompositeAccounts;
  /** Its payer has no SOL to simulate the first price, so the plan has no verdict yet (plan again once funded; the session route asks its owner's wallet).
   *  Any other missing verdict is named in `warnings`. */
  unchecked?: string } & Tariff;
/** Accounts locked by CREATE + first price in one transaction and by the refresh alone. `split`: CREATE, then the first price, one more approval.
 *  `limits`: the index's per-component caps. */
export type CompositeAccounts = { createAndPrice: number; refresh: number; limit: number; mode: 'single' | 'split'; limits?: Mode7Limits };

const Q64 = 1n << 64n;
function quantityX64(text: string): bigint {
  const m = /^(0|[1-9][0-9]*)(?:\.([0-9]{1,9}))?$/.exec(text), scale = 10n ** BigInt(m?.[2]?.length ?? 0);
  const value = m && BigInt(m[1]!) < Q64 ? (BigInt(m[1]!) << 64n) + (BigInt(m[2] ?? 0) * Q64 + scale / 2n) / scale : 0n;
  return value || fail('INVALID_INPUT', `quantity ${text}: a number above 0, up to 9 decimals`);
}

type Mode7Limits = { maxComponentConfidenceBps: number; maxComponentDispersionBps: number };
type CompositeContext = { rpc: Rpc; rpcUrl: string; deps: V1CreationDependencies; input: Record<string, unknown>; components: CompositePlan['components'] };

async function compositeContext(args: CompositeArgs): Promise<CompositeContext> {
  if (!/^[A-Z0-9]{1,12}$/.test(args.ticker)) fail('INVALID_INPUT', 'ticker must be 1-12 of A-Z0-9');
  if (!Array.isArray(args.components) || args.components.length < 1 || args.components.length > 5) fail('INVALID_INPUT', 'a composite takes 1 to 5 components');
  const quantities = args.components.map((c) => quantityX64(c.quantity));
  const rpcUrl = rpcOf(args) ?? DEFAULT_RPC, rpc = monotonic(createSolanaRpc(rpcUrl)), program = MIMIR_MAINNET_DEPLOYMENT.mimirProgramId;
  const ticker = (f: string) => /^[A-Z0-9]{1,12}$/.test(f);
  const claims = await Promise.all(args.components.map(async (c) => ticker(c.feed) ? (await findMimirV1TickerClaimPda(program, c.feed))[0] : null));
  const claimed = claims.some(Boolean) ? (await rpc.getMultipleAccounts(claims.filter((x): x is Address => !!x), { commitment: 'confirmed', encoding: 'base64' }).send()).value : [];
  let at = 0;
  const feeds = await Promise.all(args.components.map(async (c, i) => {
    if (!claims[i]) return isAddress(c.feed) ? (await findMimirV1ClassicFeedPda(program, c.feed as Address))[0] : fail('INVALID_INPUT', `${c.feed}: not a ticker, a mint or a feed id`);
    const claim = claimed[at++];
    return claim ? decodeMimirTickerClaim(fromBase64(claim.data[0])).config as Address : fail('NOT_FOUND', `${c.feed}: no feed with this ticker`);
  }));
  const decode = (account: { owner: string; data: [string, string] } | null | undefined, address: Address) => {
    try { return account?.owner === program ? decodeV1ClassicFeed(fromBase64(account.data[0]), address) : undefined; } catch { return undefined; } };
  const direct = args.components.map((c, i) => !claims[i] && isAddress(c.feed) ? c.feed as Address : null).filter((x): x is Address => !!x);
  const both = (await rpc.getMultipleAccounts([...feeds, ...direct], { commitment: 'confirmed', encoding: 'base64' }).send()).value;
  const read = both.slice(0, feeds.length);
  direct.forEach((address, k) => { const i = args.components.findIndex((c) => c.feed === address), account = both[feeds.length + k];
    if (decode(account, address)) { feeds[i] = address; read[i] = account; } });
  const quotes = args.quote === 'SOL' ? [SOL_QUOTE_MINT] : [USDC_QUOTE_MINT, SOL_QUOTE_MINT];
  /** A classic of `mint`, one-row first, else multi-row: the composite quote first, then SOL (the converter). */
  const classicOf = async (mint: Address) => {
    const keys = await Promise.all(quotes.filter((q) => q !== mint).flatMap((q) => Array.from({ length: 17 }, async (_, v) => (await findMimirV1ClassicFeedPda(program, await deriveMimirV1ClassicFeedId(mint, q, v)))[0])));
    const value = (await rpc.getMultipleAccounts(keys, { commitment: 'confirmed', encoding: 'base64' }).send()).value;
    const found = keys.map((k, i) => ({ k, v1: decode(value[i], k) })).filter((x) => x.v1);
    return { pick: found.find((x) => x.v1!.header.n === 1) ?? found[0], data: (k: Address) => fromBase64(value[keys.indexOf(k)]!.data[0]) };
  };
  const quoteMint = args.quote === 'SOL' ? SOL_QUOTE_MINT : USDC_QUOTE_MINT;
  const children = await Promise.all(read.map(async (account, i) => {
    const given = args.components[i]!.feed;
    let v1 = decode(account, feeds[i]!), data = account ? fromBase64(account.data[0]) : undefined;
    if (!v1) {
      const { pick, data: of } = await classicOf(given as Address);
      if (!pick) return fail('INVALID_INPUT', `${given}: not a live classic feed`);
      feeds[i] = pick.k; v1 = pick.v1!; data = of(pick.k);
    }
    return { v1, data: data! };
  }));
  const v1s = children.map((c) => c.v1), snapshot = mimirV1SnapshotChildren(v1s);
  children.forEach(({ v1, data }, i) => {
    const refusal = snapshot[i] ? mimirV1Mode7ChildRefusal(v1, data, quoteMint, quoteMint !== SOL_QUOTE_MINT) : null;
    if (refusal) throw new MimirError('COMPOSITE_CHILD_MULTI_ROW', `${args.components[i]!.feed}: feed ${feeds[i]} ${v1.header.n > 1 ? `has ${v1.header.n} rows and ` : ''}cannot be read as a snapshot: ${refusal}`,
      'never', { cause: refusal, components: [feeds[i]!] });
  });
  const components = v1s.map((v1, i) => ({ feed: feeds[i]! as string, feedId: getAddressDecoder().decode(v1.feedId) as string,
    ticker: (() => { try { return decodeMimirBetaTicker(v1.definition.ticker); } catch { return args.components[i]!.feed; } })(), quantityX64: quantities[i]!,
    ...(snapshot[i] ? { snapshot: true as const, ...(mimirV1PointChild(v1) ? { point: true as const } : {}) } : {}) }));
  if (new Set(components.map((c) => c.feedId)).size !== components.length) fail('INVALID_INPUT', 'a component appears twice');
  const deps = { deployment: MIMIR_MAINNET_DEPLOYMENT, rpc, rpcUrl, rowVectors: rowVectorsOf(rpcUrl), isTransportError, ...simulationOf(args) } as unknown as V1CreationDependencies;
  const authority = args.payer as Address;
  const [ata] = await findMimirV1AssociatedTokenAddress(authority, MIMIR_MAINNET_COLLATERAL_MINT);
  const input = { authority, ticker: args.ticker, displayName: args.displayName ?? args.ticker, quoteMint, identity: { asset: authority, agentUri: '' },
    creatorCollateralTokenAccount: ata, policy: MIMIR_MAINNET_COMPOSITE_POLICY, ...(args.mediaMemoSha ? { mediaMemoSha: args.mediaMemoSha } : {}),
    components: await Promise.all(components.map(async (c) => ({ feedId: c.feedId as Address,
      sourceConfig: (await findMimirV1SourceConfigAddress(program, c.feedId as Address, 0))[0], quantityX64: c.quantityX64 }))) };
  return { rpc, rpcUrl, deps, input, components };
}

const journey = (c: CompositeContext, extra: Record<string, unknown> = {}) =>
  fresh(() => prepareV1CompositeFeedJourney(c.deps, { input: { ...c.input, ...extra } as never }, c.rpc as never));
/** The composite funding facts: the purchase the SDK refuses with, or the journey when no COLA is burned. */
async function compositeFunding(c: CompositeContext) {
  return journey(c, { allowCollateralFunding: true, estimateFundingCosts: true, fullCollateralPurchase: true })
    .catch((e: unknown) => e instanceof MimirBetaCollateralRequiredError ? e : typed(e));
}

/** The composite plan: steps, estimated SOL (activation fee included), prompts and warnings. Builds and signs nothing. */
export function planComposite(args: CompositeArgs): Promise<CompositePlan> {
  return planCompositeRaw(upperTickers(args)).catch(typed);
}
async function planCompositeRaw(args: CompositeArgs): Promise<CompositePlan> {
  const c = await compositeContext(args);
  const [claim] = await findMimirV1TickerClaimPda(MIMIR_MAINNET_DEPLOYMENT.mimirProgramId, args.ticker);
  const held = (await c.rpc.getAccountInfo(claim, { commitment: 'confirmed', encoding: 'base64' }).send()).value;
  let unchecked: string | undefined;
  const plan = (feed: string, feedId: string, steps: PlannedStep[], maxRefreshFeeLamports: bigint, activationFeeLamports: bigint, warnings: string[], tariff = NO_TARIFF, accounts?: CompositeAccounts): CompositePlan => ({ kind: 'composite',
    args: planArgs(args, {}), feed, feedId, ticker: args.ticker, components: c.components, steps, prompts: steps.length,
    totalLamports: steps.reduce((s, x) => s + x.costLamports, 0n), maxRefreshFeeLamports, activationFeeLamports, warnings, ...tariff, ...(accounts ? { accounts } : {}), ...(unchecked ? { unchecked } : {}) });
  if (held && held.owner === MIMIR_MAINNET_DEPLOYMENT.mimirProgramId) {
    const own = await ownUnpricedFeed(c.rpc, args.payer, fromBase64(held.data[0]), 'composite') ?? fail('TICKER_TAKEN', `${args.ticker} is already claimed (ticker claim ${claim})`);
    const group = own.hasChildren ? await refreshInstructions(own.feed, { rpc: c.rpcUrl, payer: args.payer }) : undefined;
    const pre = (group?.pre ?? []).map((_, i): PlannedStep => ({ kind: 'child-price', costLamports: networkFee(1_400_000) + group!.preRefreshFeeLamports![i]!, maxRefreshFeeLamports: group!.preRefreshFeeLamports![i]! }));
    const last = group?.refreshFeeLamports ?? own.maxRefreshFeeLamports, cap = (group?.preRefreshFeeLamports ?? []).reduce((sum, fee) => sum + fee, last);
    const costLamports = group ? networkFee(group.computeUnitLimit) + last : firstPriceCost(own.rows, last);
    return plan(own.feed, own.feedId, [...pre, { kind: 'first-price', costLamports, ...(pre.length ? { maxRefreshFeeLamports: last } : {}) }],
      cap, 0n, [`${args.ticker} is your index without a price yet: only its first price remains`, FIRST_PRICE_ESTIMATE]);
  }
  const { refreshInstruction, ...accounts } = await fresh(() => compositeFit(c.deps, c.input as never)).catch(typed) as CompositeAccounts & { refreshInstruction?: MimirBetaInstruction };
  const facts = await compositeFunding(c);
  const maxRefreshFeeLamports = facts.maxRefreshFeeLamports ?? 0n;
  unchecked = facts.unchecked?.includes(PAYER_WITHOUT_SOL) ? facts.unchecked : undefined;
  const { steps: childSteps, feeLamports: childFees } = accounts.mode === 'split' ? await childPriceSteps(c, args.payer, refreshInstruction) : { steps: [], feeLamports: 0n };
  const firstPrice = firstPriceCost(facts.refreshRows ?? c.components.length, maxRefreshFeeLamports - childFees);
  const indexSteps = (costLamports: bigint, firstPrice: bigint, merged: boolean) => {
    const steps = creationSteps(costLamports, firstPrice, merged);
    return merged ? steps : [steps[0]!, ...childSteps, childSteps.length ? { ...steps[1]!, maxRefreshFeeLamports: maxRefreshFeeLamports - childFees } : steps[1]!];
  };
  if (!(facts instanceof MimirBetaCollateralRequiredError)) {
    const next = facts.next?.operationId === 'root' ? facts.next.preparedStep : fail('PLAN_STALE', `${args.ticker} is already created`);
    const root = facts.root ?? fail('PLAN_STALE', `${args.ticker}: no composite root`);
    const steps = indexSteps(debitOf(await exactFee(c.rpc, next.transaction), next, args.payer), next.review.firstPrice ? 0n : firstPrice, !!next.review.firstPrice);
    return plan(root.feed, root.feedId, steps, maxRefreshFeeLamports,
      facts.fundingCosts?.protocolFeeLamports ?? 0n, [...unverified(facts.unchecked), ...next.review.firstPrice ? [] : [FIRST_PRICE_ESTIMATE]], NO_TARIFF,
      next.review.firstPrice ? accounts : { ...accounts, mode: 'split' });
  }
  const root = facts.compositeJourney?.root ?? fail('PLAN_STALE', `${args.ticker}: no composite root in the funding facts`);
  const ataRent = facts.accountMissing ? await readRentExemptLamports(c.rpc as never, 165n) : 0n, merged = accounts.mode === 'single' && !facts.splitFirstPrice;
  return plan(root.feed, root.feedId, [{ kind: 'buy-cola', costLamports: networkFee(49_000) + ataRent },
    ...indexSteps(facts.fundingCosts?.totalLamports ?? 0n, firstPrice, merged)], maxRefreshFeeLamports,
    facts.fundingCosts?.protocolFeeLamports ?? 0n, [...unverified(facts.unchecked), 'totalLamports excludes the ticker tariff (tariffCola); the buy-cola review shows its SOL amount', FIRST_PRICE_ESTIMATE], tariffOf(facts),
    merged ? accounts : { ...accounts, mode: 'split' });
}

/** The child groups an index refreshes before its first price, its snapshot children in row order (ascending feed id) with the index refresh, as executed. */
async function childPriceSteps(c: CompositeContext, payer: string, index?: MimirBetaInstruction): Promise<{ steps: PlannedStep[]; feeLamports: bigint }> {
  const id = (k: { feedId: string }) => getAddressEncoder().encode(k.feedId as Address), order = (a: { feedId: string }, b: { feedId: string }) => {
    const x = id(a), y = id(b), i = x.findIndex((v, j) => v !== y[j]); return i < 0 ? 0 : x[i]! - y[i]!; };
  const kids = (await Promise.all(c.components.filter((k) => k.snapshot).map(async (k) => ({ ...k, refresh: await refreshInstructions(k.feed, { rpc: c.rpcUrl, payer }) }))))
    .sort(order);
  if (!kids.length) return { steps: [], feeLamports: 0n };
  const fee = new Map(kids.flatMap((k) => k.refresh.instructions.map((ix) => [ix, k.refresh.refreshFeeLamports ?? 0n] as const)));
  const fees = planMimirV1ChildFirstRefresh(kids.map((k) => k.refresh.instructions), index ? [index] : [], payer as Address, 64, [], kids.map((k) => !!k.point)).slice(0, -1)
    .map((group) => group.reduce((sum, ix) => sum + (fee.get(ix) ?? 0n), 0n));
  return { steps: fees.map((f): PlannedStep => ({ kind: 'child-price', costLamports: networkFee(1_400_000) + f, maxRefreshFeeLamports: f })), feeLamports: fees.reduce((sum, f) => sum + f, 0n) };
}

/** Builds composite step `index` just in time with its exact simulation. */
export function prepareComposite(plan: CompositePlan, index: number): Promise<PreparedStep> {
  return prepareCompositeRaw(plan, index).catch(typed);
}
async function prepareCompositeRaw(plan: CompositePlan, index: number): Promise<PreparedStep> {
  if (plan.steps[index]!.kind === 'first-price' || plan.steps[index]!.kind === 'child-price') {
    const children = (to: number) => plan.steps.slice(0, to).filter((s) => s.kind === 'child-price').length;
    const step = await firstPriceStep(lightContext(plan.args as never), plan, index, { at: children(index), of: children(plan.steps.length) });
    checkRefreshFee(plan, step.review.maxRefreshFeeLamports ?? 0n, plan.steps[index]!.maxRefreshFeeLamports);
    return step;
  }
  const c = await compositeContext(plan.args), kind = plan.steps[index]!.kind;
  const same = (feed: string | undefined) => { if (feed !== plan.feed) fail('PLAN_STALE', `${plan.ticker}: the planned composite ${plan.feed} changed; plan again`); };
  if (kind === 'buy-cola') {
    let unchecked: string | undefined;
    const purchase = await fresh(async () => {
      const e = await compositeFunding(c);
      if (!(e instanceof MimirBetaCollateralRequiredError)) return fail('PLAN_STALE', 'this creation burns no COLA: no purchase step');
      unchecked = e.unchecked;
      same(e.compositeJourney?.root.feed);
      checkRefreshFee(plan, e.maxRefreshFeeLamports ?? 0n);
      return prepareCollateralPurchase({ cluster: 'mainnet-beta', rpc: c.rpc as never, authority: e.authority, collateralMint: e.mint,
        collateralTokenAccount: e.tokenAccount, decimals: e.decimals, shortfallRaw: e.shortfallRaw, draftHash: e.draftHash, observedBalanceRaw: e.balanceRaw,
        accountMissing: e.accountMissing, costs: e.fundingCosts!, firstPriceLamports: firstPriceCost(e.refreshRows ?? c.components.length, e.maxRefreshFeeLamports ?? 0n), fingerprints: plan.feed,
        buildSwap: plan.args.buildSwap ?? jupiterSwapBuild(), ...(plan.args.session ? { session: plan.args.session } : {}) });
    }).catch(typed);
    const t = purchase.transaction;
    return { kind, index, transaction: t, unchecked: unchecked ?? null, review: { debitLamports: purchase.inputLamports + purchase.networkFeeLamports + purchase.ataRentLamports,
      networkFeeLamports: purchase.networkFeeLamports, writes: [], firstPrice: false, reviewHash: t.messageHash,
      simulation: { slot: purchase.simulationSlot, unitsConsumed: null, computeUnitLimit: t.config.computeUnitLimit, bytes: t.serializedTransaction.length },
      cola: { minimumOutRaw: purchase.minimumOutputRaw, inputLamports: purchase.inputLamports } } };
  }
  const j = await journey(c).catch(typed);
  same(j.root?.feed);
  const next = j.next?.operationId === 'root' ? j.next.preparedStep : fail('PLAN_STALE', `${plan.ticker} is already created`);
  const maxRefreshFeeLamports = j.maxRefreshFeeLamports ?? 0n;
  checkRefreshFee(plan, maxRefreshFeeLamports);
  const t = next.transaction, merged = !!next.review.firstPrice;
  const fee = await exactFee(c.rpc, t, next.review.simulation.contextSlot);
  return { kind: merged ? 'create+price' : 'create', index, transaction: t, prepared: next, unchecked: j.unchecked ?? null,
    ...(merged ? {} : { remainingFirstPriceLamports: firstPriceCost(j.refreshRows ?? c.components.length, maxRefreshFeeLamports) }),
    review: { debitLamports: debitOf(fee, next, plan.args.payer),
    networkFeeLamports: fee, writes: next.review.expectedWrites, firstPrice: merged, ...(merged ? { maxRefreshFeeLamports } : {}), reviewHash: next.reviewHash,
    simulation: { slot: next.review.simulation.contextSlot, unitsConsumed: next.review.simulation.unitsConsumed, computeUnitLimit: t.config.computeUnitLimit,
      bytes: t.serializedTransaction.length } } };
}

/** Signs, sends and waits for `finalized`, step by step, like `createFeed`. `pending`: call `planComposite` again later to resume. */
export function createComposite(plan: CompositePlan, opts: CreateOptions): Promise<FeedReceipt> {
  return runPlan(plan, prepareComposite, opts, ['createComposite', 'planComposite']);
}

/** @internal The reviewed unsigned transaction behind a JSON step, rebuilt from its wire. */
export async function unsignedFromWire(step: { kind?: string; transaction: string; payer: string; lastValidBlockHeight: string }): Promise<MimirBetaUnsignedTransaction> {
  const { sha256 } = await import("@noble/hashes/sha256");
  const wire = fromBase64(step.transaction);
  let message: Uint8Array, signers: string[], programs: (string | undefined)[];
  try { ({ message, signers, programs } = await wireFacts(wire)); }
  catch (e) { throw new MimirError("INVALID_INPUT", "the step's transaction is not a Transaction v1 wire", "never", { cause: e }); }
  if (wire[0] !== 0x81 || signers[0] !== step.payer) throw new MimirError("INVALID_INPUT", "the step's transaction is not a Transaction v1 paid by its payer", "never");
  const foreign = programs.findIndex((p) => !p || (step.kind !== 'fresh-price' && !STEP_PROGRAMS.has(p)));
  if (foreign >= 0) throw new MimirError("INVALID_INPUT", `the step's transaction calls ${programs[foreign] ?? "an out-of-range program"}, not a Mimir creation program`, "never");
  const cu = computeUnitLimitOf(message);
  if (cu === null) throw new MimirError("INVALID_INPUT", "the step's transaction has no compute-unit limit in its config", "never");
  return { messageVersion: 1, feePayer: step.payer, recentBlockhash: "", lastValidBlockHeight: BigInt(step.lastValidBlockHeight), instructions: [], requiredSigners: signers,
    serializedMessage: message, serializedTransaction: wire, messageHash: Array.from(sha256(message), (b) => b.toString(16).padStart(2, "0")).join(""),
    config: { computeUnitLimit: cu }, packet: {} } as never;
}

/** @internal A wire's message, signers and called programs (undefined: an out-of-range index). */
export async function wireFacts(wire: Uint8Array) {
  const { getTransactionDecoder } = await import("@solana/transactions");
  const message = new Uint8Array(getTransactionDecoder().decode(wire).messageBytes);
  const compiled = getCompiledTransactionMessageDecoder().decode(message) as { staticAccounts: string[]; header: { numSignerAccounts: number }; instructionHeaders: { programAccountIndex: number }[] };
  return { message, signers: compiled.staticAccounts.slice(0, compiled.header.numSignerAccounts),
    programs: compiled.instructionHeaders.map((h) => compiled.staticAccounts[h.programAccountIndex] as string | undefined) };
}

const JUPITER = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4";
/** @internal The finalized transaction `signature` is signed first by `payer` and calls Jupiter: a landed COLA purchase (undefined: not readable yet). Any transaction version, json or jsonParsed. */
export async function boughtBy(rpc: Rpc, signature: string, payer: string): Promise<boolean | undefined> {
  const t = (await rpc.getTransaction(signature as never, { commitment: 'finalized', encoding: 'json', maxSupportedTransactionVersion: 1 } as never).send()) as
    { transaction?: { message?: { accountKeys?: (string | { pubkey?: string })[]; instructions?: { programIdIndex?: number; programId?: string }[] } } } | null;
  const m = t?.transaction?.message;
  if (!Array.isArray(m?.accountKeys) || !Array.isArray(m.instructions)) return undefined;
  const key = (k: unknown) => (typeof k === 'string' ? k : (k as { pubkey?: string } | undefined)?.pubkey);
  return key(m.accountKeys[0]) === payer && m.instructions.some((i) => (i.programId ?? key(m.accountKeys![i.programIdIndex ?? -1])) === JUPITER);
}

type BuyReceipt = { kind: string; signature: string; slot?: string | bigint; lastValidBlockHeight?: string; sentSlot?: string };
/** @internal `payer`'s landed COLA purchase in `after` (finalized success + `boughtBy`); one landed but not finalized yet throws PENDING. */
export async function landedBuy(rpc: Rpc, after: readonly BuyReceipt[], payer: string) {
  try { return await readLandedBuy(rpc, after, payer); } catch (cause) {
    throw cause instanceof MimirError && cause.code === 'PENDING' ? cause : new MimirError('PENDING', 'the COLA purchase in after could not be read; its outcome is unknown', 'later', { cause });
  }
}
// Absent counts as never landed only for an unverified send whose blockhash expired, on a node whose ledger starts at or before its send slot (else its blockhash height, a lower bound).
async function readLandedBuy(rpc: Rpc, after: readonly BuyReceipt[], payer: string) {
  for (const r of after) {
    if (r.kind !== 'buy-cola') continue;
    const status = () => rpc.getSignatureStatuses([r.signature as never], { searchTransactionHistory: true }).send();
    let read = await status();
    if (!read.value[0]) {
      const fence = await rpc.getSlot({ commitment: 'confirmed' }).send().then(BigInt, () => undefined);
      read = await status();
      if (!read.value[0] && (fence === undefined || BigInt(read.context.slot) < fence)) throw new MimirError('PENDING', `buy-cola ${r.signature}: the node is behind, its outcome is unknown`, 'later');
      if (!read.value[0] && r.lastValidBlockHeight && await rpc.getBlockHeight({ commitment: 'confirmed' }).send() <= BigInt(r.lastValidBlockHeight)) throw new MimirError('PENDING', `buy-cola ${r.signature} may still land`, 'later');
      if (!read.value[0]) {
        const start = r.slot !== undefined && String(r.slot) !== '0' || !r.lastValidBlockHeight ? undefined : BigInt(r.sentSlot ?? BigInt(r.lastValidBlockHeight) - 150n);
        const first = start === undefined ? undefined : await Promise.all([rpc.getFirstAvailableBlock().send(), rpc.minimumLedgerSlot().send()])
          .then(([a, b]) => (BigInt(a) > BigInt(b) ? BigInt(a) : BigInt(b)), () => undefined);
        if (start === undefined || first === undefined || first > start) throw new MimirError('PENDING',
          `buy-cola ${r.signature} is not on this node and its ledger does not cover the purchase; resume with an RPC that keeps transaction history`, 'later');
      }
    }
    const s = read.value[0];
    if (!s || s.err) continue;
    if (s.confirmationStatus !== 'finalized') throw new MimirError('PENDING', `buy-cola ${r.signature} landed but is not finalized yet`, 'later');
    const bought = await boughtBy(rpc, r.signature, payer);
    if (bought === undefined) throw new MimirError('PENDING', `buy-cola ${r.signature} is finalized but not readable yet`, 'later');
    if (bought) return { kind: 'buy-cola' as const, signature: r.signature, slot: BigInt(s.slot) };
  }
  return undefined;
}

/** @internal The ticker claim of `ticker` points at `feed` (finalized, read at `slot` or later). */
export async function claimsFeed(rpc: Rpc, ticker: string, feed: string, slot?: bigint): Promise<boolean> {
  const [claim] = await findMimirV1TickerClaimPda(MIMIR_MAINNET_DEPLOYMENT.mimirProgramId, ticker.toUpperCase());
  const held = (await rpc.getAccountInfo(claim, { commitment: 'finalized', encoding: 'base64', ...(slot ? { minContextSlot: slot } : {}) }).send()).value;
  return !!held && held.owner === MIMIR_MAINNET_DEPLOYMENT.mimirProgramId && decodeMimirTickerClaim(fromBase64(held.data[0])).config === feed;
}

/** @internal A prepared step as the server split's JSON-safe `UnsignedStep`: no secret, no RPC URL. */
export const stepJson = (step: StepToSign, p: { feed: string; steps: PlannedStep[] }, done: number, payer: string) => ({ kind: step.kind, index: done + 1, of: done + p.steps.length,
  payer, feed: p.feed, transaction: base64(step.transaction.serializedTransaction), lastValidBlockHeight: String(step.transaction.lastValidBlockHeight),
  review: { debitSol: exactSol(step.review.debitLamports), networkFeeSol: exactSol(step.review.networkFeeLamports), firstPrice: step.review.firstPrice, reviewHash: step.review.reviewHash,
    ...(step.review.maxRefreshFeeLamports !== undefined ? { maxRefreshFeeSol: exactSol(step.review.maxRefreshFeeLamports) } : {}),
    ...(step.review.cola ? { colaMinOutRaw: String(step.review.cola.minimumOutRaw) } : {}) } });
