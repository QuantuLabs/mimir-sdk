// The facade's plan binding: a CREATE rebuilt for another variant than the planned feed is PLAN_STALE before any prompt.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import type { FeedArgs } from '../../src/create/facade.js';
import { v1RegistryAccount } from '../helpers/staticConnection.js';
import * as Discovery from '../../src/create/discovery.js';
import * as V1Create from '../../src/create/v1-create.js';
const payer = '6Ba7yenKXHuauCn451XN8UotWgKtZyvxPMFwcPZza2Kz', other = 'So11111111111111111111111111111111111111112';
const built = { plan: { feedId: payer, feed: payer }, next: {} };
const eligible = async () => [{ pool: other, family: 'raydium-clmm', creation: { adapterType: 1, adapterVersion: 0 } }];
let split: (...args: never[]) => Promise<unknown[]> = eligible;
mock.module(new URL('../../src/create/discovery.ts', import.meta.url).href, { namedExports: { ...Discovery, resolveEligiblePools: eligible, resolveEligiblePoolsSplit: (...args: never[]) => split(...args) } });
const preparedArgs: { weights?: number[] }[] = [], preparedDeps: { simulation?: unknown }[] = [];
let refuse: unknown = null;
mock.module(new URL('../../src/create/v1-create.ts', import.meta.url).href, { namedExports: { ...V1Create, prepareV1SimpleFeed: async (d: { simulation?: unknown }, a: { weights?: number[] }) => { preparedArgs.push(a); preparedDeps.push(d); if (refuse) throw refuse; return built; }, observeV1Operation: async () => undefined } });
const Review = await import('../../src/beta/review.js');
mock.module(new URL('../../src/beta/review.ts', import.meta.url).href, { namedExports: { ...Review, createMimirBetaStageReceipt: () => ({}) } });
const { prepareStep } = await import('../../src/create/facade.js');
const plan = { kind: 'feed', args: { payer, ticker: 'ABC', baseMint: other, quote: 'USDC', pools: [other], recipe: ['native-bounded'], rpc: 'http://127.0.0.1:1' },
  feed: payer, feedId: other, ticker: 'ABC', pools: [], steps: [{ kind: 'create+price', costLamports: 0n }], prompts: 1, totalLamports: 0n, warnings: [] } as never;
await assert.rejects(prepareStep(plan, 0), (e: { code?: string }) => e.code === 'PLAN_STALE');
console.log('create facade plan: ok');

// Blocker 7: createFeed runs without the Node Buffer global (browser): it reaches the RPC instead of failing at the wire encoding.
const { createKeyPairFromPrivateKeyBytes } = await import('@solana/keys');
const { compileMimirBetaTransactionV1 } = await import('../../src/beta/transactionV1.js');
const { createFeed, keyPairSigner } = await import('../../src/create/facade.js');
const pair = await createKeyPairFromPrivateKeyBytes(new Uint8Array(32).fill(3)), signer = (await import('@solana/kit')).getAddressFromPublicKey(pair.publicKey);
const transaction = await compileMimirBetaTransactionV1({ feePayer: await signer, recentBlockhash: '11111111111111111111111111111111', lastValidBlockHeight: 9n,
  instructions: [{ programAddress: other as never, accounts: [{ address: await signer, isSigner: true, isWritable: true }], data: Uint8Array.of(1) }] });
Object.assign(built, { plan: { feedId: other, feed: payer }, next: { transaction, reviewHash: 'h', review: { firstPrice: { instructionCount: 1 }, expectedWrites: [], simulation: { contextSlot: 1n, unitsConsumed: 1n } } } });
const saved = globalThis.Buffer, fetched = globalThis.fetch, headers = new Headers(); delete (globalThis as { Buffer?: unknown }).Buffer;
globalThis.fetch = (async (_url: unknown, init: { body: string }) => {
  const body = JSON.parse(init.body);
  if (body.method !== 'getFeeForMessage') throw new Error('offline');
  const text = JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { context: { slot: 1 }, value: 5000 } });
  return { ok: true, status: 200, headers, text: async () => text, json: async () => JSON.parse(text) };
}) as unknown as typeof fetch;
const receipt = await createFeed({ ...(plan as object), args: { ...(plan as { args: object }).args, payer: await signer } } as never, { sign: await keyPairSigner(pair) })
  .finally(() => { globalThis.Buffer = saved; globalThis.fetch = fetched; });
assert.equal(receipt.state, 'failed');
assert.match(String((receipt.error?.cause as Error)?.message ?? receipt.error?.message), /offline/);
assert.equal(receipt.error?.code, 'RPC');
console.log('create facade browser globals: ok');

// Blocker 9: the payer's own claimed feed without a price resumes as [first-price]; anyone else's claim stays TICKER_TAKEN.
const { readFileSync } = await import('node:fs');
const C = await import('../../src/v1/layout/common.js'), K = await import('../../src/v1/layout/classic.js');
const { getAddressEncoder } = await import('@solana/kit');
const { prepareFeed } = await import('../../src/create/facade.js');
const mine = 'Bb4vQ7vh6ftkZqHpZ7zFNu3eDeGHQzVdcBbSxLfzNJ2E', enc = getAddressEncoder();
const unpriced = (creator: string) => { const b = new Uint8Array(readFileSync('tests/fixtures/layout_v1/classic/reference_usdc_cpmm_m0.bin'));
  b.set(enc.encode(mine as never), 48); b.set(enc.encode(creator as never), K.CLASSIC_OWNER + C.OWNER_CLASSIC_CREATOR); b.fill(0, K.CLASSIC_PROOF, K.CLASSIC_PROOF + K.PROOF_LEN); return b; };
const claimBytes = new Uint8Array(43); claimBytes.set(new TextEncoder().encode('MIMIRTIK')); claimBytes.set([1, 2, 255], 8); claimBytes.set(enc.encode(mine as never), 11);
const account = (data: Uint8Array) => ({ owner: 'hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR', executable: false, lamports: 1, rentEpoch: 0, space: data.length, data: [Buffer.from(data).toString('base64'), 'base64'] });
let throttle = false;
const resume = async (creator: string, fee = 0, require?: FeedArgs['require'], data = unpriced(creator), ticker = 'ABC') => {
  const claim = claimBytes.slice();
  claim.set(data.subarray(C.PREFIX_SELF_ADDRESS, C.PREFIX_SELF_ADDRESS + 32), 11);
  let reads = 0;
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => { const { id, method, params } = JSON.parse(init.body);
    reads++;
    if (throttle && reads > 2) return new Response('rate limited', { status: 429 });
    const value = method === 'getMultipleAccounts' ? [account(data), account(Buffer.from(v1RegistryAccount(fee).data, 'base64'))].slice(0, params[0].length) : account(claim);
    return Response.json({ jsonrpc: '2.0', id, result: { context: { slot: 460423183 }, value } }); }) as never;
  return prepareFeed({ payer, ticker, baseMint: other, quote: 'USDC', pools: [other], recipe: 'native-bounded', require, rpc: 'http://127.0.0.1:1' })
    .finally(() => { globalThis.fetch = fetched; if (!require) assert.equal(reads, 2); });
};
const resumed = await resume(payer);
assert.deepEqual([resumed.feed, resumed.steps.map((s) => s.kind)], [mine, ['first-price']]);
assert.equal(resumed.maxRefreshFeeLamports, 0n);
assert.equal((await resume(payer, 7)).totalLamports, resumed.totalLamports + 7n);
await assert.rejects(resume(other), (e: { code?: string }) => e.code === 'TICKER_TAKEN');
await assert.rejects(resume(payer, 7, 'market-grade'), { code: 'NO_POOL' });
await assert.rejects(resume(payer, 7, { minScore: 101 }), { code: 'NO_POOL' });

// Captured SOL/USDC with no valid proof. The sealed native DLMM scores 25 at its ring slot.
const capture = JSON.parse(readFileSync('tests/fixtures/hbyr/accounts.json', 'utf8'));
const bounded = Uint8Array.from(Buffer.from(capture.accounts['F5fXuWuVFwBF3eBVtFkxXS5PMY651uVQ1bL4W4mse5Qj'].data, 'base64'));
bounded.set(enc.encode(payer as never), K.CLASSIC_OWNER + C.OWNER_CLASSIC_CREATOR);
bounded.fill(0, K.CLASSIC_PROOF, K.CLASSIC_PROOF + K.PROOF_LEN);
const qualified = await resume(payer, 7, { marketGrade: true, minScore: 25 }, bounded, 'SOL');
assert.deepEqual(qualified.steps.map((s) => s.kind), ['first-price']);
await assert.rejects(resume(payer, 7, { minScore: 26 }, bounded, 'SOL'), { code: 'NO_POOL' });
await assert.rejects(resume(payer, 7, 'market-grade', bounded, 'ABC'), { code: 'NO_POOL' });
bounded[K.CLASSIC_ROWS + C.ROW_DESCRIPTOR + C.D_MODE] = C.MODE_VISIBLE_SPOT;
await assert.rejects(resume(payer, 7, 'market-grade', bounded, 'SOL'), { code: 'NO_POOL' });
bounded.fill(0, K.CLASSIC_ROWS + C.ROW_RING + K.RING_OFFSET_COMPLETED_MIN_DEPTH_TO_50BPS_NATIVE, K.CLASSIC_ROWS + C.ROW_RING + K.RING_OFFSET_COMPLETED_MIN_DEPTH_TO_50BPS_NATIVE + 16);
await assert.rejects(resume(payer, 7, { minScore: 0 }, bounded, 'SOL'), { code: 'NO_POOL' });
throttle = true;
await assert.rejects(resume(payer, 7, { minScore: 0 }, bounded, 'SOL'), (e: { code?: string; retry?: string }) => e.code !== 'NO_POOL' && e.retry === 'later');
throttle = false;
console.log('create facade resume: ok');

// The base mint (So11…, an SPL mint) and its pool (the same address here): both hold the mint's key.
const mintRead = (body: string) => { const { id, params } = JSON.parse(body), d = new Uint8Array(82); d.set(enc.encode(other as never));
  return Response.json({ jsonrpc: '2.0', id, result: { context: { slot: 1 }, value: params[0].map(() => ({ ...account(d), owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' })) } }); };

// Blocker 10: a creation that burns no COLA (one-character ticker, tariff 0) plans CREATE alone, no purchase and no refusal.
// Dust SOL on an unclaimed ticker claim PDA (System-owned, 0 bytes) is treated as unclaimed, not ACCOUNT_MALFORMED.
for (const claimValue of [null, { ...account(new Uint8Array(0)), owner: '11111111111111111111111111111111' }]) {
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => JSON.parse(init.body).method === 'getMultipleAccounts' ? mintRead(init.body)
    : Response.json({ jsonrpc: '2.0', id: JSON.parse(init.body).id, result: { context: { slot: 1 }, value: JSON.parse(init.body).method === 'getFeeForMessage' ? 5000 : claimValue } })) as never;
  const oneChar = await prepareFeed({ payer, ticker: 'a', baseMint: other, quote: 'USDC', pools: [other], recipe: 'native-bounded', rpc: 'http://127.0.0.1:1' })
    .finally(() => { globalThis.fetch = fetched; });
  assert.deepEqual([oneChar.ticker, oneChar.feed, oneChar.feedId, oneChar.steps.map((s) => s.kind), oneChar.tariffColaRaw, oneChar.tariffCola], ['A', built.plan.feed, built.plan.feedId, ['create+price'], 0n, '0']);
}
console.log('create facade one-char: ok');

// The post-send wait rides out a 429 burst (Retry-After honoured) and still finalizes; the plan carries no RPC URL.
globalThis.fetch = (async (_u: unknown, init: { body: string }) => JSON.parse(init.body).method === 'getMultipleAccounts' ? mintRead(init.body)
  : Response.json({ jsonrpc: '2.0', id: JSON.parse(init.body).id, result: { context: { slot: 1 }, value: JSON.parse(init.body).method === 'getFeeForMessage' ? 5000 : null } })) as never;
const planned = await prepareFeed({ payer, ticker: 'A', baseMint: other, quote: 'USDC', pools: [other], recipe: 'native-bounded', rpc: 'http://127.0.0.1:1/?key=SECRET' })
  .finally(() => { globalThis.fetch = fetched; });
assert.doesNotMatch(JSON.stringify(planned, (_k, v) => typeof v === 'bigint' ? String(v) : v), /SECRET|127\.0\.0\.1/);
let limited = 0;
globalThis.fetch = (async (_u: unknown, init: { body: string }) => {
  const { id, method } = JSON.parse(init.body);
  if (method === 'simulateTransaction') return Response.json({ jsonrpc: '2.0', id, result: { context: { slot: 9 }, value: { err: null } } });
  if (method === 'sendTransaction') return Response.json({ jsonrpc: '2.0', id, result: '1'.repeat(64) });
  if (method === 'getSignatureStatuses' && limited++ < 3) return new Response('busy', { status: 429, headers: { 'retry-after': '1' } });
  if (method === 'getSignatureStatuses') return Response.json({ jsonrpc: '2.0', id, result: { context: { slot: 9 }, value: [{ slot: 9, err: null, confirmationStatus: 'finalized', confirmations: null }] } });
  if (method === 'getBlockHeight') return new Response('busy', { status: 429 });
  return Response.json({ jsonrpc: '2.0', id, result: { context: { slot: 9 }, value: method === 'getFeeForMessage' ? 5000 : null } });
}) as never;
const events: string[] = [];
const landed = await createFeed({ ...planned, args: { ...planned.args, payer: await signer } }, { sign: await keyPairSigner(pair), rpc: 'http://127.0.0.1:1', onStep: (e) => events.push(e.state) })
  .finally(() => { globalThis.fetch = fetched; });
assert.ok(limited > 3);
assert.deepEqual([events.at(-1), landed.signatures.length, landed.state === 'pending'], ['finalized', 1, false]);
const noRpc = await createFeed({ ...planned, args: { ...planned.args } }, { sign: await keyPairSigner(pair) });
assert.equal(noRpc.error?.code, 'INVALID_INPUT');
console.log('create facade 429 wait + rpc out of plan: ok');

// No candidate from the pool API (a mock answering an empty list) is NO_POOL for the pair, not UNKNOWN.
const before = globalThis.fetch;
globalThis.fetch = (async (_u: unknown, init?: { body?: string }) => init?.body && JSON.parse(init.body).method === 'getMultipleAccounts' ? mintRead(init.body) : new Response(JSON.stringify(init?.body ? { jsonrpc: '2.0', id: JSON.parse(init.body).id, result: { context: { slot: 1 }, value: null } } : { v: 1, items: [] }), { headers: { 'content-type': 'application/json' } })) as typeof fetch;
await assert.rejects(prepareFeed({ payer, ticker: 'ABC', baseMint: other, quote: 'USDC', rpc: 'http://127.0.0.1:1', api: 'http://mock.test' } as never),
  (e: { code?: string; message?: string }) => e.code === 'NO_POOL' && e.message === `no eligible pool for ${other}/USDC`).finally(() => { globalThis.fetch = before; });
console.log('create facade no candidates: ok');

// The base mint is typed before pool resolution, pools given or not: a bad string, a non-mint, a pool of another mint.
const mintCase = (baseMint: string, accounts: (unknown | null)[]) => {
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => { const { id, method } = JSON.parse(init.body);
    return Response.json({ jsonrpc: '2.0', id, result: { context: { slot: 1 }, value: method === 'getMultipleAccounts' ? accounts : null } }); }) as never;
  return prepareFeed({ payer, ticker: 'ABC', baseMint, quote: 'USDC', pools: [other], rpc: 'http://127.0.0.1:1' }).then(() => 'ok', (e) => e.code).finally(() => { globalThis.fetch = before; });
};
const wallet = { ...account(new Uint8Array(0)), owner: '11111111111111111111111111111111' }, mintOnly = { ...account(new Uint8Array(82)), owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' };
assert.deepEqual([await mintCase('not-a-mint', []), await mintCase(payer, [wallet, mintOnly]), await mintCase(other, [mintOnly, mintOnly])], ['INVALID_INPUT', 'NOT_FOUND', 'NOT_FOUND']);
console.log('create facade mint typed before pools: ok');

// Every listed pool keeps its status: the refused ones are reported with venue and reason while the others are planned (a Token-2022 set
// sets aside the venue the program does not read for it); NO_POOL, naming every pool, only when none is left. Never PROGRAM_ABI_MISMATCH.
{
  const listed = ['CNTPTpytHK9txrsPCvaEnc3PoN9ZVWDDcSnFSZZonMue', 'FeRhUAxoURTqJDC5XhW7dHmRr38skVyXMGcuptLBWNaD', 'FnzKY6x7entQ1eR3D225dQyT7ybfka4PskBMQhb8L3CC'];
  const T22 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', t22 = { tokenProgramId: T22, token2022Mint: other };
  const capture = { pool: listed[1], venue: 'Meteora DAMM v2', status: 'refused', reason: 'Mimir reads Token-2022 tokens only from Raydium CLMM, Meteora DLMM and PumpSwap pools' };
  let kept: { pool: string; family: string }[] = [];
  split = async (_r: never, _b: never, _q: never, _pools: never, statuses: unknown[]) => {
    statuses.push(...listed.map((pool) => pool === listed[1] ? capture : kept.find((p) => p.pool === pool) ? { pool, venue: null, status: 'eligible' }
      : { pool, venue: null, status: 'refused', reason: 'not a pool of a supported venue for this pair' }));
    return kept;
  };
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => JSON.parse(init.body).method === 'getMultipleAccounts' ? mintRead(init.body)
    : Response.json({ jsonrpc: '2.0', id: JSON.parse(init.body).id, result: { context: { slot: 1 }, value: JSON.parse(init.body).method === 'getFeeForMessage' ? 5000 : null } })) as never;
  const listedPlan = () => prepareFeed({ payer, ticker: 'ABC', baseMint: other, quote: 'USDC', pools: listed, rpc: 'http://127.0.0.1:1' }).catch((e) => e);
  kept = [{ pool: listed[0], family: 'orca-whirlpool', baseMint: other, creation: { adapterType: 0, adapterVersion: 1, ...t22 } },
    { pool: listed[2], family: 'pumpswap', baseMint: other, creation: { adapterType: 6, adapterVersion: 1, ...t22 } }] as never;
  const some = await listedPlan();
  const orca = 'not used: CNTP…nMue (Orca Whirlpool): Mimir reads Token-2022 tokens only from Raydium CLMM, Meteora DLMM and PumpSwap pools';
  assert.deepEqual([some.pools.map((p: { pool: string }) => p.pool), some.poolStatus.map((x: { status: string }) => x.status), some.warnings.slice(0, 2)],
    [[listed[2]], ['refused', 'refused', 'eligible'], [orca, `not used: FeRh…WNaD (Meteora DAMM v2): ${capture.reason}`]]);
  assert.deepEqual(some.args.pools, [listed[2]], 'the plan binds the pools it uses');
  // Positional weights and recipes follow the listed pools: the kept pool takes its own entry, the others are named in warnings; an array
  // sized for the kept pools alone is refused, never applied to another pool.
  const own = (extra: object) => prepareFeed({ payer, ticker: 'ABC', baseMint: other, quote: 'USDC', pools: listed, rpc: 'http://127.0.0.1:1', ...extra }).catch((e) => e);
  preparedArgs.length = 0;
  const projected = await own({ weights: [1, 2, 3], recipe: ['native-bounded', 'default', 'current-point'] });
  assert.deepEqual([projected.args?.weights, projected.args?.recipe, preparedArgs.at(-1)?.weights, projected.warnings?.slice(0, 2)],
    [[3], ['current-point'], [3], some.warnings.slice(0, 2)]);
  // The session route's simulation payer reaches the creation's dependencies, never the plan it returns.
  const simulated = await own({ simulation: { payer: other, lamports: 7n } });
  assert.deepEqual([preparedDeps.at(-1)?.simulation, 'simulation' in simulated.args], [{ payer: other, lamports: 7n }, false]);
  assert.deepEqual([await own({ weights: [3] }), await own({ recipe: ['current-point'] })].map((e) => [e.code, e.message]), [
    ['INVALID_INPUT', 'weights takes one integer from 1 to 10000 per listed pool, 3 here'],
    ['INVALID_INPUT', 'Provide one recipe for all pools or one recipe per listed pool, 3 here.']]);
  kept = [];
  const none = await listedPlan();
  assert.deepEqual([none.code, none.message], ['NO_POOL', `no pool can price ${other}/USDC: CNTP…nMue: not a pool of a supported venue for this pair; `
    + `FeRh…WNaD (Meteora DAMM v2): ${capture.reason}; FnzK…L3CC: not a pool of a supported venue for this pair`]);
  globalThis.fetch = fetched; split = eligible;
}
console.log('create facade listed pools keep their status: ok');

// A mix the program refuses names each pool it keeps: its index in the listed pools, its recipe and its share of the weight.
{
  const listed = ['CNTPTpytHK9txrsPCvaEnc3PoN9ZVWDDcSnFSZZonMue', 'FeRhUAxoURTqJDC5XhW7dHmRr38skVyXMGcuptLBWNaD', 'FnzKY6x7entQ1eR3D225dQyT7ybfka4PskBMQhb8L3CC'];
  const pools = [{ pool: listed[1], family: 'pumpswap', baseMint: other, creation: { adapterType: 6, adapterVersion: 0 } },
    { pool: listed[2], family: 'meteora-dlmm', baseMint: other, creation: { adapterType: 3, adapterVersion: 0 } }];
  split = async (_r: never, _b: never, _q: never, _p: never, statuses: unknown[]) => {
    statuses.push({ pool: listed[0], venue: null, status: 'refused', reason: 'not a pool of a supported venue for this pair' }, ...pools.map((p) => ({ pool: p.pool, venue: null, status: 'eligible' })));
    return pools;
  };
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => JSON.parse(init.body).method === 'getMultipleAccounts' ? mintRead(init.body)
    : Response.json({ jsonrpc: '2.0', id: JSON.parse(init.body).id, result: { context: { slot: 1 }, value: null } })) as never;
  const { MimirBetaError } = await import('../../src/beta/errors.js');
  refuse = new MimirBetaError('CLASSIC_BOUNDED_WEIGHT_INSUFFICIENT', 'this pool mix never prices: its bounded, sampled or current-point pools hold at most 5000 bps of its weight');
  const e = await prepareFeed({ payer, ticker: 'ABC', baseMint: other, quote: 'USDC', pools: listed, recipe: ['default', 'current-point', 'default'], weights: [9, 5000, 5000],
    rpc: 'http://127.0.0.1:1' }).catch((x) => x);
  assert.deepEqual([e.code, e.retry, e.rows], ['CLASSIC_BOUNDED_WEIGHT_INSUFFICIENT', 'never',
    [{ index: 1, pool: listed[1], recipe: 'current-point', shareBps: 5000 }, { index: 2, pool: listed[2], recipe: 'default', shareBps: 5000 }]]);
  const buy = await prepareStep({ kind: 'feed', args: { payer, ticker: 'ABC', baseMint: other, quote: 'USDC', pools: listed, recipe: ['default', 'current-point', 'default'], weights: [9, 5000, 5000],
    rpc: 'http://127.0.0.1:1' }, feed: payer, feedId: other, ticker: 'ABC', pools: [], steps: [{ kind: 'buy-cola', costLamports: 0n }], prompts: 1, totalLamports: 0n, warnings: [] } as never, 0).catch((x) => x);
  assert.deepEqual([buy.code, buy.rows], [e.code, e.rows]);
  refuse = null; globalThis.fetch = fetched; split = eligible;
}
console.log('create facade refused mix names its rows: ok');

// A refusal resumed after a landed step keeps what it names: components, pools, size, rows and its cause.
{
  const { typed } = await import('../../src/create/facade.js');
  const { MimirError } = await import('../../src/easy/error.js');
  const details = { components: ['C1'], pools: ['P1'], size: { keys: 66, bytes: null, maxKeys: 64, maxBytes: 4096 }, rows: [{ index: 0, pool: 'P1', recipe: 'default', shareBps: 10_000 }] };
  const raw = new Error('raw'), refused = new MimirError('TRANSACTION_TOO_LARGE', 'too large', 'never', { cause: raw, ...details });
  const e = (() => { try { return typed(refused, [{ kind: 'buy-cola', signature: 'S1' }]); } catch (x) { return x as InstanceType<typeof MimirError>; } })();
  assert.deepEqual([e.code, e.retry, e.components, e.pools, e.size, e.rows, e.cause, e.signatures],
    ['TRANSACTION_TOO_LARGE', 'never', details.components, details.pools, details.size, details.rows, raw, [{ kind: 'buy-cola', signature: 'S1', slot: '0' }]]);
}
console.log('create facade resumed refusal keeps its details: ok');

// A paid plan lists the steps the creation signs: CREATE and the first price apart when they do not fit one transaction together.
{
  const listed = ['FeRhUAxoURTqJDC5XhW7dHmRr38skVyXMGcuptLBWNaD', 'FnzKY6x7entQ1eR3D225dQyT7ybfka4PskBMQhb8L3CC'];
  const pools = [{ pool: listed[0], family: 'pumpswap', baseMint: other, creation: { adapterType: 6, adapterVersion: 0 } },
    { pool: listed[1], family: 'meteora-dlmm', baseMint: other, creation: { adapterType: 3, adapterVersion: 0 } }];
  split = async (_r: never, _b: never, _q: never, _p: never, statuses: unknown[]) => { statuses.push(...pools.map((p) => ({ pool: p.pool, venue: null, status: 'eligible' }))); return pools; };
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => JSON.parse(init.body).method === 'getMultipleAccounts' ? mintRead(init.body)
    : Response.json({ jsonrpc: '2.0', id: JSON.parse(init.body).id, result: { context: { slot: 1 }, value: null } })) as never;
  const { MimirBetaCollateralRequiredError } = await import('../../src/beta/errors.js');
  const facts = { authority: payer, mint: other, tokenAccount: payer, decimals: 6, requiredAmountRaw: 15_000_000_000n, balanceRaw: 0n, shortfallRaw: 15_000_000_000n,
    accountMissing: false, observedSlot: 1n, draftHash: 'd', feedId: payer, maxRefreshFeeLamports: 30n, refreshRows: 2,
    fundingCosts: { observedSlot: 1n, identityLamports: 0n, accountRentLamports: 1_000n, networkFeeLamports: 5_000n, protocolFeeLamports: 0n, totalLamports: 6_000n } };
  for (const [apart, kinds] of [[false, ['buy-cola', 'create+price']], [true, ['buy-cola', 'create', 'first-price']]] as const) {
    refuse = new MimirBetaCollateralRequiredError({ ...facts, ...(apart ? { splitFirstPrice: true } : {}) } as never);
    const p = await prepareFeed({ payer, ticker: 'ABC', baseMint: other, quote: 'USDC', pools: listed, rpc: 'http://127.0.0.1:1' });
    assert.deepEqual([p.steps.map((s) => s.kind), p.prompts, p.totalLamports === p.steps.reduce((t, s) => t + s.costLamports, 0n)], [kinds, kinds.length, true]);
  }
  refuse = null; globalThis.fetch = fetched; split = eligible;
}
console.log('create facade paid plan lists the signed steps: ok');

// Raydium AMM v4's current point beside Orca, Raydium CLMM and Meteora DLMM spot pools plans, in either order, with 10,000 for the point
// and 3,333 per spot pool: the point represents Raydium, so it holds 6000 bps of the published cohort.
{
  const four = ['CNTPTpytHK9txrsPCvaEnc3PoN9ZVWDDcSnFSZZonMue', 'FeRhUAxoURTqJDC5XhW7dHmRr38skVyXMGcuptLBWNaD', 'FnzKY6x7entQ1eR3D225dQyT7ybfka4PskBMQhb8L3CC', '7qbRF6YsyGuLUVs6Y1q64bdVrfe4ZcUUz1JRdoVNUJnm'];
  const venues = [['raydium-amm-v4', 4, 0], ['orca-whirlpool', 0, 1], ['raydium-clmm', 1, 0], ['meteora-dlmm', 3, 0]] as const;
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => JSON.parse(init.body).method === 'getMultipleAccounts' ? mintRead(init.body)
    : Response.json({ jsonrpc: '2.0', id: JSON.parse(init.body).id, result: { context: { slot: 1 }, value: JSON.parse(init.body).method === 'getFeeForMessage' ? 5000 : null } })) as never;
  for (const order of [[0, 1, 2, 3], [2, 1, 0, 3]]) {
    const pools = order.map((i) => ({ pool: four[i], family: venues[i]![0], baseMint: other, creation: { adapterType: venues[i]![1], adapterVersion: venues[i]![2] } }));
    split = async (_r: never, _b: never, _q: never, _p: never, statuses: unknown[]) => { statuses.push(...pools.map((p) => ({ pool: p.pool, venue: null, status: 'eligible' }))); return pools; };
    preparedArgs.length = 0;
    const got = await prepareFeed({ payer, ticker: 'ABC', baseMint: other, quote: 'USDC', pools: pools.map((p) => p.pool), rpc: 'http://127.0.0.1:1' });
    const weights = order.map((i) => i === 0 ? 10_000 : 3_333);
    assert.deepEqual([preparedArgs.map((a) => a.weights), got.mix?.qualifiedBps, got.warnings[0]], [preparedArgs.map(() => weights), 6000,
      `weights ${weights.join(', ')}: the bounded, sampled or current-point pools hold at least 6000 bps, above the 5000 bps Mimir needs to publish a mixed feed`]);
  }
  globalThis.fetch = fetched; split = eligible;
}
console.log('create facade AMM v4 point beside CLMM spot: ok');

// A creation whose first price no simulation could judge says so in its warnings; a payer without SOL also sets `unchecked` (plan again once funded).
{
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => JSON.parse(init.body).method === 'getMultipleAccounts' ? mintRead(init.body)
    : Response.json({ jsonrpc: '2.0', id: JSON.parse(init.body).id, result: { context: { slot: 1 }, value: JSON.parse(init.body).method === 'getFeeForMessage' ? 5000 : null } })) as never;
  const verdict = async (unchecked: string) => {
    Object.assign(built, { unchecked });
    return prepareFeed({ payer, ticker: 'A', baseMint: other, quote: 'USDC', pools: [other], recipe: 'native-bounded', rpc: 'http://127.0.0.1:1' }).finally(() => { delete (built as { unchecked?: string }).unchecked; });
  };
  const payerless = await verdict('A: its payer has no SOL to simulate it'), holderless = await verdict('A: its CREATE fails in simulation ({"Custom":1}); no COLA account could lend the tariff to its simulation');
  assert.deepEqual([payerless.unchecked, payerless.warnings.includes('first price not checked before payment: A: its payer has no SOL to simulate it'), holderless.unchecked,
    holderless.warnings.some((w) => w.startsWith('first price not checked before payment: A: its CREATE fails')), holderless.steps.map((x) => x.kind)],
    ['A: its payer has no SOL to simulate it', true, undefined, true, ['create+price']]);
  globalThis.fetch = fetched;
}
console.log('create facade missing verdict named: ok');
