// A single CPMM qualifies as native, but cannot meet market-grade as spot.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { bytesAddress } from '../../src/beta/bytes.js';
import { MimirBetaCollateralRequiredError } from '../../src/beta/errors.js';
import { HINTS, MimirError } from '../../src/easy/error.js';
import * as V1Create from '../../src/create/v1-create.js';
import { UnpriceableFeedError } from '../../src/create/errors.js';
import { SOL_MINT } from '../mimir/fixtures.js';

const mint = bytesAddress(new Uint8Array(32).fill(1)), pool = bytesAddress(new Uint8Array(32).fill(2)), payer = bytesAddress(new Uint8Array(32).fill(3));
const data = Buffer.alloc(82, 1).toString('base64');
const urls: string[] = [];
mock.method(globalThis, 'fetch', async (url: unknown, init: { body: string }) => {
  urls.push(String(url));
  const { id, method } = JSON.parse(init.body);
  assert.ok(['getAccountInfo', 'getMultipleAccounts'].includes(method), method);
  const value = method === 'getAccountInfo' ? null : [mint, pool].map(() => ({ data: [data, 'base64'], owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' }));
  return Response.json({ jsonrpc: '2.0', id, result: { context: { slot: 1 }, value } });
});
mock.module(new URL('../../src/create/token.ts', import.meta.url).href, { namedExports: {
  resolveToken: async () => ({ symbol: 'ABC', warnings: [] }), existingFeeds: async () => [] } });
mock.module(new URL('../../src/create/candidates.ts', import.meta.url).href, { namedExports: { poolCandidates: async () => [{ pool }] } });
let adapterType = 2;
mock.module(new URL('../../src/create/discovery.ts', import.meta.url).href, { namedExports: {
  resolveEligiblePoolsSplit: async (_rpc: unknown, _mint: string, quoteMint: string) => [{ pool, family: adapterType === 2 ? 'raydium-cpmm' : 'meteora-dlmm', quoteMint,
    minDepthTo50BpsNative: quoteMint === SOL_MINT ? 200n * 10n ** 9n : 20_000n * 10n ** 6n, creation: { adapterType, adapterVersion: 0 } }] } });
let late = false, busy = 0, ready = false, busyAt = 0;
const attempts: string[] = [];
mock.module(new URL('../../src/create/v1-create.ts', import.meta.url).href, { namedExports: { ...V1Create,
  prepareV1SimpleFeed: async (_deps: unknown, args: { recipes?: string[] }) => {
    attempts.push(args.recipes?.[0] ?? 'default');
    // As the first-price simulation refuses a refresh the program answers StaleSourceActivity (15): rebuild now.
    if (args.recipes && (busy > 0 && busy-- || attempts.length === busyAt)) throw new UnpriceableFeedError('ABC: its first price fails (StaleSourceActivity). Choose other pools. Nothing was sent.', { retry: 'now', cause: 15 });
    if (args.recipes && !ready && (!late || attempts.length > 1)) throw new MimirError(late ? 'UNPRICEABLE' : 'CLASSIC_NATIVE_NOT_READY', 'idle pool', 'later');
    throw new MimirBetaCollateralRequiredError({ feedId: payer, requiredAmountRaw: 1n, decimals: 0, accountMissing: false } as never);
  } } });
mock.module(new URL('../../src/create/collateral-purchase.ts', import.meta.url).href, { namedExports: { prepareCollateralPurchase: async () => ({
  inputLamports: 1n, networkFeeLamports: 1n, ataRentLamports: 0n, minimumOutputRaw: 1n, transaction: { config: {}, serializedTransaction: new Uint8Array(1) } }) } });

const { Mimir } = await import('../../src/mimir.js');
const mimir = new Mimir({ rpc: 'http://127.0.0.1:1' });
const args = { mint, payer, ticker: 'ABC', quote: 'USDC', skipSend: true } as const;
const inputs = [{ ...args, pools: [pool] }, args];
for (const input of inputs) {
  for (late of [false, true]) {
    attempts.length = 0;
    await assert.rejects(mimir.createFeed({ ...input, require: late ? { marketGrade: true, minScore: 10 } : 'market-grade' }),
      { code: 'NO_POOL', retry: 'never', message: /spot/ });
    assert.deepEqual(attempts, late ? ['native-bounded', 'native-bounded'] : ['native-bounded']);
    attempts.length = 0;
    const step = await mimir.createFeed(input);
    assert.ok(step.state === 'sign' && step.step.kind === 'buy-cola' && step.warnings?.some((w) => w.startsWith('reduced security')));
  }
  late = false;
  await assert.rejects(mimir.createFeed({ ...input, recipe: 'native-bounded' }), { code: 'CLASSIC_NATIVE_NOT_READY', retry: 'later', hint: /240.*connected history.*one swap/i });
  attempts.length = 0;
  await assert.rejects(mimir.createFeed({ ...input, require: { minScore: 101 } }), { code: 'NO_POOL' });
  await assert.rejects(mimir.createFeed({ ...input, recipe: 'default', require: 'market-grade' }), { code: 'NO_POOL' });
  assert.deepEqual(attempts, [], 'refuse an ineligible selection before funding');
  await mimir.createFeed({ ...input, recipe: 'default', require: { minScore: 50 } });
  assert.deepEqual(attempts, ['default', 'default'], 'score the requested spot row, not the native default');
}
let solPrice: number | null = 100;
const quote = mock.method(mimir, 'price', async () => ({ price: solPrice }));
const supplied = await mimir.createFeed({ ...args, pools: [pool], quote: 'SOL', require: { minScore: 10 } });
assert.ok(supplied.state === 'sign' && supplied.warnings?.some((w) => w.startsWith('reduced security')));
assert.equal(quote.mock.callCount(), 1);
await assert.rejects(mimir.createFeed({ ...args, pools: [pool], quote: 'SOL', require: { minScore: 101 } }), { code: 'NO_POOL' });
assert.equal(quote.mock.callCount(), 2);
solPrice = null;
await assert.rejects(mimir.createFeed({ ...args, pools: [pool], quote: 'SOL', require: { minScore: 10 } }), { code: 'NO_POOL' });
assert.equal(quote.mock.callCount(), 3);
solPrice = 100;
const qualified = await mimir.createFeed({ ...args, quote: 'SOL', require: { minScore: 10 } });
assert.ok(qualified.state === 'sign' && qualified.warnings?.some((w) => w.startsWith('reduced security')));
assert.equal(quote.mock.callCount(), 4);

adapterType = 3;
for (const input of inputs) {
  attempts.length = 0;
  await assert.rejects(mimir.createFeed({ ...input, recipe: 'native-bounded', require: 'market-grade' }), { code: 'NO_POOL' });
  assert.deepEqual(attempts, [], 'no DLMM confidence on search results');
  const step = await mimir.createFeed(input);
  assert.deepEqual(attempts, ['default', 'default']);
  assert.ok(!step.warnings?.some((w) => w.startsWith('reduced security')));
  await assert.rejects(mimir.createFeed({ ...input, recipe: 'native-bounded' }), { code: 'CLASSIC_NATIVE_NOT_READY' });
}

// A re-plan from a plan's own args keeps its RPC through the native fallback to spot.
{
  adapterType = 2; late = true; attempts.length = 0;
  const { prepareFeed } = await import('../../src/create/facade.js');
  const custom = 'http://127.0.0.1:7/';
  const plan = await prepareFeed({ payer, ticker: 'ABC', baseMint: mint, quote: 'USDC', pools: [pool], rpc: custom });
  urls.length = 0;
  const again = await prepareFeed(plan.args);
  assert.deepEqual([attempts, again.warnings.some((w) => w.startsWith('reduced security'))], [['native-bounded', 'native-bounded', 'default'], true]);
  assert.deepEqual([...new Set(urls)], [custom]);
}
// A native first price answering `now` (busy) is not native unavailability: planned or at a later step, explicit, automatic or required
// market-grade, it reaches the caller to rebuild, and the plan keeps its native recipe. Planning asks again silently first, 3 times in all.
{
  adapterType = 2; late = true; attempts.length = 0;
  const { prepareFeed, prepareStep } = await import('../../src/create/facade.js');
  const plan = await prepareFeed({ payer, ticker: 'ABC', baseMint: mint, quote: 'USDC', pools: [pool] });
  assert.deepEqual(plan.args.recipe, ['native-bounded']);
  busy = 99;
  const outcomes: unknown[] = [];
  for (const more of [{ recipe: 'native-bounded' }, {}, { require: 'market-grade' }] as const) {
    attempts.length = 0;
    outcomes.push(await mimir.createFeed({ ...args, pools: [pool], ...more }).then(() => 'planned', (e: MimirError) => [e.code, e.retry, [...attempts]]));
  }
  attempts.length = 0;
  outcomes.push(await prepareStep(plan, 0).then(() => 'built', (e: MimirError) => [e.code, e.retry, [...attempts], plan.args.recipe]));
  busy = 0;
  const now = (n: number) => ['UNPRICEABLE', 'now', Array.from({ length: n }, () => 'native-bounded')];
  assert.deepEqual(outcomes, [now(3), now(3), now(3), [...now(1), ['native-bounded']]]);
}
// The dry run alike: busy once, the next plan prices; busy throughout, the error keeps `now` after 3 plans, its hint pointing to no resume.
{
  adapterType = 2; late = false;
  const dry = async (times: number, more: object) => {
    busy = times; ready = true; attempts.length = 0;
    const out = await mimir.createFeed({ mint, payer, ticker: 'ABC', quote: 'USDC', pools: [pool], dryRun: true, ...more } as never)
      .then((p: { args: { recipe?: unknown } }) => ['planned', p.args.recipe], (e: MimirError) => [e.code, e.retry, e.hint]);
    busy = 0; ready = false;
    return [out, attempts.length];
  };
  const exhausted = [['UNPRICEABLE', 'now', HINTS.now], 3];
  assert.deepEqual([await dry(1, {}), await dry(99, { recipe: 'native-bounded' }), await dry(99, {}), await dry(99, { require: 'market-grade' })],
    [[['planned', ['native-bounded']], 2], exhausted, exhausted, exhausted]);
  // Once something was saved, its receipts attached, that answer keeps its own hint, which points to the resume.
  const { withSignatures } = await import('../../src/create/facade.js');
  busy = 99; ready = true;
  const e = await mimir.createFeed({ mint, payer, ticker: 'ABC', quote: 'USDC', pools: [pool], dryRun: true } as never).then(() => assert.fail('planned'), (x: MimirError) => x);
  busy = 0; ready = false;
  const saved = withSignatures(e, [{ kind: 'buy-cola', signature: 'S', slot: '1' }]);
  assert.deepEqual([e.hint, saved.retry, saved.hint], [HINTS.now, 'now', new MimirError('UNPRICEABLE', e.message, 'now').hint]);
}
// The plan prices; the unsigned step's recheck answers busy (15, now) once. Before anything is sent it is asked again silently: the server
// split returns the step to sign, the direct path reaches the wallet.
{
  adapterType = 2; late = false; ready = true;
  attempts.length = 0; busyAt = 2;
  const split = await mimir.createFeed({ ...args, pools: [pool] }).then((r) => [r.state, r.state === 'sign' && r.step.kind, attempts.length], (e: MimirError) => [e.code, e.retry, attempts.length]);
  const { prepareFeed, createFeed } = await import('../../src/create/facade.js');
  const plan = await prepareFeed({ payer, ticker: 'ABC', baseMint: mint, quote: 'USDC', pools: [pool] });
  attempts.length = 0; busyAt = 1;
  const direct = await createFeed(plan, { rpc: 'http://127.0.0.1:1', sign: async () => { throw new Error('at the wallet'); } })
    .then((r) => [r.state, r.error?.code, r.error?.message, attempts.length]);
  busyAt = 0; ready = false;
  assert.deepEqual([split, direct], [['sign', 'buy-cola', 3], ['failed', 'UNKNOWN', 'at the wallet', 2]]);
}
console.log('auto spot keeps endpoints: ok');
