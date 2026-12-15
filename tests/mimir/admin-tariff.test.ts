// The tariff follows AdminConfig: each plan reads it; a revision change before the first signature re-plans once, after a signature it is a typed error.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { WIF_MINT } from './fixtures.js';
import * as Facade from '../../src/create/facade.js';
import { MimirError } from '../../src/easy/price.js';
import { computeMimirV1TickerTariff } from '../../src/v1/build.js';

const admin = { rev: 6, base: 15_000_000_000n, tiers: [100, 15, 3, 2] };
let plans = 0, buys = 0, bumpAfter: 'plan' | 'buy' | null = null, planWarnings: string[] = [], refused: MimirError | null = null, shown: string[] | undefined;
mock.module(new URL('../../src/create/token.ts', import.meta.url).href, { namedExports: {
  resolveToken: async (mint: string) => ({ mint, symbol: 'WIF', verified: true, warnings: [] }), existingFeeds: async () => [], autoTicker: async () => 'WIF' } });
mock.module(new URL('../../src/create/facade.ts', import.meta.url).href, { namedExports: { ...Facade,
  prepareFeed: async (args: Facade.FeedArgs) => {
    plans++;
    const raw = computeMimirV1TickerTariff(admin.base, args.ticker, admin.tiers), steps = [{ kind: 'buy-cola', costLamports: 1n }, { kind: 'create+price', costLamports: 1n }];
    const plan = { kind: 'feed', args, feed: 'F', feedId: `rev${admin.rev}`, ticker: args.ticker, pools: [], steps, prompts: 2, totalLamports: 2n, warnings: planWarnings, tariffColaRaw: raw, tariffCola: String(raw / 1_000_000n) };
    if (bumpAfter === 'plan') { admin.rev++; bumpAfter = null; }
    return plan;
  },
  createFeed: async (plan: Facade.FeedPlan, opts: Facade.CreateOptions) => {
    const signatures: Facade.FeedReceipt['signatures'] = [];
    for (const s of plan.steps) {
      if (plan.feedId !== `rev${admin.rev}`) return { state: 'failed', feed: plan.feed, signatures, price: null, error: new MimirError('PLAN_STALE', 'AdminConfig revision changed', 'never') };
      if (refused && s.kind !== 'buy-cola') return { state: 'failed', feed: plan.feed, signatures, price: null, error: refused };
      await opts.sign({ kind: s.kind, index: 0, transaction: {}, review: { debitLamports: 0n } } as never);
      if (s.kind === 'buy-cola') buys++;
      signatures.push({ kind: s.kind, signature: `sig-${s.kind}`, slot: 1n });
      if (bumpAfter === 'buy') { admin.rev++; bumpAfter = null; }
    }
    return { state: 'ready', feed: plan.feed, signatures, price: { ticker: plan.ticker, price: 1, quote: 'USDC', status: 'fresh' } as never, ...(shown ? { warnings: shown } : {}) };
  } } });
const { Mimir } = await import('../../src/mimir.js');
const mimir = new Mimir({ wallet: { address: '6Ba7yenKXHuauCn451XN8UotWgKtZyvxPMFwcPZza2Kz', sign: async () => new Uint8Array(0) }, api: 'http://127.0.0.1:1', rpc: 'http://127.0.0.1:1' });
const dry = (): Promise<Facade.FeedPlan> => mimir.createFeed({ mint: WIF_MINT, pools: ['P1'], dryRun: true });

assert.equal((await dry()).tariffCola, '22500');
Object.assign(admin, { rev: 7, base: 20_000_000_000n, tiers: [150, 30, 5, 2] });
assert.equal((await dry()).tariffCola, '60000', 'the next plan uses the new AdminConfig');

plans = 0; buys = 0; bumpAfter = 'plan';
await mimir.createFeed({ mint: WIF_MINT, pools: ['P1'] });
assert.deepEqual([plans, buys], [2, 1], 'a revision change before the first signature re-plans exactly once');

plans = 0; buys = 0; bumpAfter = 'buy';
await assert.rejects(mimir.createFeed({ mint: WIF_MINT, pools: ['P1'] }), (e: MimirError) => e.code === 'PLAN_STALE' && e.signatures!.length === 1);
assert.deepEqual([plans, buys], [1, 1], 'after a signature: a typed error, no second purchase');

// The created feed's result names the listed pools it does not use beside a spot fallback and a first price not checked, once each; plan-only notes stay in the plan.
planWarnings = ['not used: CNTP…nMue (Orca Whirlpool): no liquidity now', 'totalLamports excludes the ticker tariff (tariffCola); the buy-cola review shows its SOL amount',
  'reduced security: the native price cannot publish a Fresh first price now (x); the feed is created as spot',
  'first price not checked before payment: no COLA holder to lend', 'not used: CNTP…nMue (Orca Whirlpool): no liquidity now'];
assert.deepEqual((await mimir.createFeed({ mint: WIF_MINT, pools: ['P1', 'P2'] })).warnings, [planWarnings[0], planWarnings[2], planWarnings[3]]);
// The run's own warnings (each step's latest check, as signed) replace the plan's.
shown = [planWarnings[0]!, 'first price not checked before payment: WIF: its simulation returned no account'];
assert.deepEqual((await mimir.createFeed({ mint: WIF_MINT, pools: ['P1', 'P2'] })).warnings, shown);
shown = undefined;

// A refusal raised at a step keeps its typed fields through the public client.
const rows = [{ index: 1, pool: 'P2', recipe: 'current-point', shareBps: 5_000 }], size = { keys: 70, bytes: null, maxKeys: 64, maxBytes: 4_096 };
refused = new MimirError('CLASSIC_BOUNDED_WEIGHT_INSUFFICIENT' as never, 'the bounded rows hold 5000 bps', 'never', { rows, pools: ['P2'], components: ['C1'], size });
await assert.rejects(mimir.createFeed({ mint: WIF_MINT, pools: ['P1', 'P2'] }), (e: MimirError) => e.code === 'CLASSIC_BOUNDED_WEIGHT_INSUFFICIENT'
  && JSON.stringify([e.rows, e.pools, e.components, e.size]) === JSON.stringify([rows, ['P2'], ['C1'], size]) && e.signatures!.length === 1);
refused = null;
console.log('admin tariff follows AdminConfig: ok');
