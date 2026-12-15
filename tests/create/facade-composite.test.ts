// The composite facade: plan shape and costs, a stable review hash, the 429-proof wait, and components refused before any purchase.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock } from 'node:test';
import { v1RegistryAccount } from '../helpers/staticConnection.js';
import { getAddressDecoder, getAddressEncoder } from '@solana/kit';
import * as V1Create from '../../src/create/v1-create.js';
import { MimirBetaCollateralRequiredError, MimirBetaError } from '../../src/beta/errors.js';
import { UnpriceableFeedError } from '../../src/create/errors.js';
import * as K from '../../src/v1/layout/classic.js';

const payer = '6Ba7yenKXHuauCn451XN8UotWgKtZyvxPMFwcPZza2Kz', composite = 'Bb4vQ7vh6ftkZqHpZ7zFNu3eDeGHQzVdcBbSxLfzNJ2E';
const feeds: Record<string, string> = { AAA: 'So11111111111111111111111111111111111111112', BBB: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' };
let journeys = 0, outcome: () => unknown, fit: () => unknown = () => ({ createAndPrice: 40, refresh: 30, limit: 64, mode: 'single' });
mock.module(new URL('../../src/create/v1-create.ts', import.meta.url).href, { namedExports: { ...V1Create,
  prepareV1CompositeFeedJourney: async () => { journeys++; return outcome(); }, observeV1Operation: async () => undefined, compositeFit: async () => fit() } });
let refreshQuote: { refreshFeeLamports?: bigint; computeUnitLimit?: number; pre?: unknown[][]; preRefreshFeeLamports?: bigint[] } = {};
mock.module(new URL('../../src/easy/refresh.ts', import.meta.url).href, { namedExports: { refreshInstructions: async () => ({ ...refreshQuote, instructions: [{ programAddress: 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr', accounts: [], data: Uint8Array.of(1) }] }) } });
const Price = await import('../../src/easy/price.js');
let priced = false, forced: string | undefined, landedRead: { status: string; validUntilSlot: bigint } | undefined;
mock.module(new URL('../../src/easy/price.ts', import.meta.url).href, { namedExports: { ...Price,
  decodePrice: async (a: never, o: never) => landedRead ?? (forced ? { status: forced } : priced ? { feed: composite, ticker: 'MYIDX', status: 'fresh' } : Price.decodePrice(a, o)) } });
const Review = await import('../../src/beta/review.js');
mock.module(new URL('../../src/beta/review.ts', import.meta.url).href, { namedExports: { ...Review, createMimirBetaStageReceipt: () => ({}) } });
const { planComposite, prepareComposite, createComposite, keyPairSigner } = await import('../../src/create/facade.js');
const { findMimirV1TickerClaimPda, findMimirV1AdminConfigPda, findMimirV1RegistryPda } = await import('../../src/v1/build.js');
const program = 'hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR' as never, enc = getAddressEncoder();

const classic = (address: string, id: number) => { const b = new Uint8Array(readFileSync('tests/fixtures/layout_v1/classic/reference_usdc_cpmm_m0.bin'));
  b.set(enc.encode(address as never), 48); b.fill(id, K.OFFSET_FEED_ID, K.OFFSET_FEED_ID + 32); return b; };
const claimOf = (feed: string) => { const b = new Uint8Array(43); b.set(new TextEncoder().encode('MIMIRTIK')); b.set([1, 2, 255], 8); b.set(enc.encode(feed as never), 11); return b; };
const claims = new Map<string, Uint8Array>();
for (const [t, f] of Object.entries(feeds)) claims.set((await findMimirV1TickerClaimPda(program, t))[0], claimOf(f));
const accounts = new Map<string, Uint8Array>([...claims, [feeds.AAA!, classic(feeds.AAA!, 1)], [feeds.BBB!, classic(feeds.BBB!, 2)]]);
const wire = (data?: Uint8Array) => data ? { owner: program, executable: false, lamports: 1, rentEpoch: 0, space: data.length, data: [Buffer.from(data).toString('base64'), 'base64'] } : null;
const fetched = globalThis.fetch;
const reads = (async (_u: unknown, init: { body: string }) => { const { id, method, params } = JSON.parse(init.body);
  const value = method === 'getFeeForMessage' ? 5000 : method === 'getMultipleAccounts' ? params[0].map((a: string) => wire(accounts.get(a))) : wire(accounts.get(params[0]));
  return Response.json({ jsonrpc: '2.0', id, result: { context: { slot: 1 }, value } }); }) as never;
globalThis.fetch = reads;
const args = { payer, ticker: 'MYIDX', quote: 'USDC' as const, rpc: 'http://127.0.0.1:1/?key=SECRET', components: [{ feed: 'AAA', quantity: '1' }, { feed: 'BBB', quantity: '0.5' }] };

// Invalid components are refused before the journey (so before any purchase).
for (const [bad, code] of [[[{ feed: 'AAA', quantity: '0' }, { feed: 'BBB', quantity: '1' }], 'INVALID_INPUT'], [[], 'INVALID_INPUT'], [Array(6).fill({ feed: 'AAA', quantity: '1' }), 'INVALID_INPUT'],
  [[{ feed: 'NOPE', quantity: '1' }, { feed: 'BBB', quantity: '1' }], 'NOT_FOUND'], [[{ feed: composite, quantity: '1' }, { feed: 'BBB', quantity: '1' }], 'INVALID_INPUT'], [[{ feed: 'AAA', quantity: '1' }, { feed: 'AAA', quantity: '2' }], 'INVALID_INPUT']] as const) {
  await assert.rejects(planComposite({ ...args, components: bad as never }), (e: { code?: string }) => e.code === code, JSON.stringify(bad));
}
assert.equal(journeys, 0);

// A rate-limited RPC is retried, then surfaces as MimirError RPC "later", never a raw SolanaError.
let hits = 0;
globalThis.fetch = (async () => { hits++; return new Response('busy', { status: 429, headers: { 'retry-after': '0' } }); }) as never;
await assert.rejects(planComposite(args), (e: { code?: string; retry?: string; name?: string }) => e.code === 'RPC' && e.retry === 'later');
assert.equal(hits, 3);
globalThis.fetch = reads;
assert.equal((await planComposite({ ...args, ticker: 'x-y' }).catch((e) => e)).hint.startsWith('Fix this input: ticker'), true);

// Plan shape and costs: buy-cola, then CREATE_COMPOSITE + first price carrying the activation fee; the plan holds no RPC URL.
const fundingCosts = { observedSlot: 1n, identityLamports: 0n, accountRentLamports: 20_000_000n, networkFeeLamports: 10_000n, protocolFeeLamports: 3_200_000n, totalLamports: 23_210_000n };
outcome = () => { throw new MimirBetaCollateralRequiredError({ authority: payer, mint: 'CoLAyH8CRuBLyr2BRDozka3dJ5XH97BSa6WpZL9NAqWL', tokenAccount: payer, decimals: 6,
  requiredAmountRaw: 4_000_000_000n, balanceRaw: 0n, shortfallRaw: 1n, accountMissing: false, draftHash: 'd', fundingCosts, compositeJourney: { root: { feed: composite, feedId: payer } } } as never); };
const plan = await planComposite(args);
assert.deepEqual([plan.kind, plan.feed, plan.feedId, plan.steps.map((s) => s.kind), plan.prompts, plan.activationFeeLamports, plan.components.map((c) => c.quantityX64)],
  ['composite', composite, payer, ['buy-cola', 'create+price'], 2, 3_200_000n, [1n << 64n, 1n << 63n]]);
assert.ok(plan.steps[1]!.costLamports > fundingCosts.totalLamports && plan.totalLamports === plan.steps[0]!.costLamports + plan.steps[1]!.costLamports);
assert.deepEqual([plan.tariffColaRaw, plan.tariffCola], [4_000_000_000n, '4000']);
assert.deepEqual(plan.accounts, { createAndPrice: 40, refresh: 30, limit: 64, mode: 'single' });
assert.doesNotMatch(JSON.stringify(plan, (_k, v) => typeof v === 'bigint' ? String(v) : v), /SECRET|127\.0\.0\.1/);
// Tickers are case-insensitive: the plan's ticker and component tickers come back upper-cased.
const lower = await planComposite({ ...args, ticker: 'myidx', components: [{ feed: 'aaa', quantity: '1' }, { feed: 'bbb', quantity: '0.5' }] });
assert.deepEqual([lower.args.ticker, lower.args.components.map((c) => c.feed), lower.feed], ['MYIDX', ['AAA', 'BBB'], composite]);
// One component is an index too (tag 95 takes 1 to 5): planned with its feed and quantity.
const one = await planComposite({ ...args, components: [{ feed: 'BBB', quantity: '2' }] });
assert.deepEqual([one.steps.map((s) => s.kind), one.components.map((c) => [c.feed, c.quantityX64])], [['buy-cola', 'create+price'], [[feeds.BBB, 2n << 64n]]]);
// Dust SOL on an unclaimed composite ticker PDA (System-owned, 0 bytes) is treated as unclaimed, not ACCOUNT_MALFORMED.
const [idxClaim] = await findMimirV1TickerClaimPda(program, 'MYIDX');
globalThis.fetch = (async (u: unknown, init: { body: string }) => {
  const { id, method, params } = JSON.parse(init.body);
  if (method === 'getAccountInfo' && params[0] === idxClaim) return Response.json({ jsonrpc: '2.0', id, result: { context: { slot: 1 }, value: { owner: '11111111111111111111111111111111', executable: false, lamports: 1, rentEpoch: 0, space: 0, data: ['', 'base64'] } } });
  return (reads as typeof fetch)(u as never, init as never);
}) as never;
assert.equal((await planComposite(args)).feed, composite);
globalThis.fetch = reads;
console.log('composite plan: ok');

// The CREATE step: its review hash is the journey's, stable across rebuilds; another composite is PLAN_STALE.
const { createKeyPairFromPrivateKeyBytes } = await import('@solana/keys');
const { compileMimirBetaTransactionV1 } = await import('../../src/beta/transactionV1.js');
const pair = await createKeyPairFromPrivateKeyBytes(new Uint8Array(32).fill(3)), signer = await (await import('@solana/kit')).getAddressFromPublicKey(pair.publicKey);
const transaction = await compileMimirBetaTransactionV1({ feePayer: signer, recentBlockhash: '11111111111111111111111111111111', lastValidBlockHeight: 9n,
  instructions: [{ programAddress: feeds.AAA as never, accounts: [{ address: signer, isSigner: true, isWritable: true }], data: Uint8Array.of(1) }] });
const step = { transaction, reviewHash: 'h1', review: { firstPrice: { instructionCount: 1 }, expectedWrites: [], simulation: { contextSlot: 1n, unitsConsumed: 1n } } };
let root = composite;
outcome = () => ({ root: { feed: root, feedId: payer }, next: { operationId: 'root', preparedStep: step } });
const createOnly = { ...plan, steps: [plan.steps[1]!] };
const [a, b] = [await prepareComposite(createOnly, 0), await prepareComposite(createOnly, 0)];
assert.deepEqual([a.kind, a.review.reviewHash, b.review.reviewHash, a.review.firstPrice], ['create+price', 'h1', 'h1', true]);
assert.deepEqual([a.review.networkFeeLamports, a.review.debitLamports], [5_000n + transaction.config.priorityFeeLamports!, 5_000n + transaction.config.priorityFeeLamports!]);
root = payer;
await assert.rejects(prepareComposite(createOnly, 0), (e: { code?: string }) => e.code === 'PLAN_STALE');
root = composite;
// One fee quote per review, at or after the reviewed simulation slot; a quote from an older bank is refused as retryable.
{
  let feeCalls = 0, feeSlot = 1;
  const configs: { minContextSlot?: number }[] = [];
  globalThis.fetch = (async (u: unknown, init: { body: string }) => { const { id, method, params } = JSON.parse(init.body);
    if (method !== 'getFeeForMessage') return (reads as typeof fetch)(u as never, init as never);
    configs.push(params[1]);
    return Response.json({ jsonrpc: '2.0', id, result: { context: { slot: feeSlot }, value: feeCalls++ ? 8000 : 5000 } }); }) as never;
  const once = await prepareComposite(createOnly, 0);
  assert.deepEqual([feeCalls, once.review.debitLamports === once.review.networkFeeLamports, Number(configs[0]!.minContextSlot)], [1, true, 1]);
  feeSlot = 0;
  await assert.rejects(prepareComposite(createOnly, 0), (e: { code?: string; retry?: string }) => e.code === 'RPC' && e.retry === 'later');
  globalThis.fetch = reads;
}
console.log('composite review hash: ok');

// A 429 burst after send still resolves the step; no RPC is refused before anything is signed.
let limited = 0;
globalThis.fetch = (async (u: unknown, init: { body: string }) => {
  const { id, method } = JSON.parse(init.body);
  if (method === 'simulateTransaction') return Response.json({ jsonrpc: '2.0', id, result: { context: { slot: 1 }, value: { err: null } } });
  if (method === 'sendTransaction') return Response.json({ jsonrpc: '2.0', id, result: '1'.repeat(64) });
  if (method === 'getSignatureStatuses' && limited++ < 3) return new Response('busy', { status: 429, headers: { 'retry-after': '1' } });
  if (method === 'getSignatureStatuses') return Response.json({ jsonrpc: '2.0', id, result: { context: { slot: 9 }, value: [{ slot: 9, err: null, confirmationStatus: 'finalized', confirmations: null }] } });
  if (method === 'getBlockHeight') return new Response('busy', { status: 429 });
  return (reads as typeof fetch)(u as never, init as never);
}) as never;
const events: string[] = [];
const landed = await createComposite({ ...createOnly, args: { ...createOnly.args, payer: signer } }, { sign: await keyPairSigner(pair), rpc: 'http://127.0.0.1:1', onStep: (e) => events.push(e.state) });
assert.ok(limited > 3);
assert.deepEqual([events, landed.signatures.length, landed.state === 'pending'], [['prepared', 'signed', 'sent', 'finalized'], 1, false]);
globalThis.fetch = fetched;
const noRpc = await createComposite({ ...createOnly, args: { ...createOnly.args } }, { sign: await keyPairSigner(pair) });
assert.equal(noRpc.error?.code, 'INVALID_INPUT');
console.log('composite 429 wait: ok');

// A composite CREATE without the fused first price: create, then the first-price step from its own builder, then ready.
outcome = () => ({ root: { feed: composite, feedId: payer }, next: { operationId: 'root', preparedStep: { ...step, review: { ...step.review, firstPrice: null } } } });
let checks = 0, sends = 0, signedPrice: unknown = { err: null };
globalThis.fetch = (async (u: unknown, init: { body: string }) => {
  const { id, method, params } = JSON.parse(init.body), ok = (result: unknown) => Response.json({ jsonrpc: '2.0', id, result });
  if (method === 'getLatestBlockhash') return ok({ context: { slot: 9 }, value: { blockhash: '11111111111111111111111111111111', lastValidBlockHeight: 99 } });
  if (method === 'simulateTransaction' && params[1].sigVerify && ++checks === 2) {
    if (signedPrice instanceof Error) throw signedPrice;
    return ok({ context: { slot: 9 }, value: signedPrice });
  }
  if (method === 'simulateTransaction') return ok({ context: { slot: 9 }, value: { err: null, unitsConsumed: 1000, logs: [], accounts: params[1].accounts?.addresses.map(() => wire(new Uint8Array(8))) } });
  if (method === 'sendTransaction') { sends++; return ok('1'.repeat(64)); }
  if (method === 'getSignatureStatuses') return ok({ context: { slot: 9 }, value: [{ slot: 9, err: null, confirmationStatus: 'finalized', confirmations: null }] });
  if (method === 'getBlockHeight') return ok(1);
  if (method === 'getFeeForMessage') return ok({ context: { slot: 9 }, value: 5000 });
  if (method === 'getAccountInfo' && JSON.parse(init.body).params[0] === composite) return ok({ context: { slot: 9 }, value: wire(new Uint8Array(8)) });
  return (reads as typeof fetch)(u as never, init as never);
}) as never;
priced = true;
const split = await Promise.race([createComposite({ ...createOnly, args: { ...createOnly.args, payer: signer } }, { sign: await keyPairSigner(pair), rpc: 'http://127.0.0.1:1' }),
  new Promise<never>((_, no) => setTimeout(() => no(new Error('createComposite did not finish in 10 s')), 10_000).unref())]);
assert.deepEqual([split.state, split.signatures.map((x) => x.kind)], ['ready', ['create', 'first-price']], String(split.error?.message));
// A price valid only in its own slot is past its window at the finalized read: ready when it was valid at the landing slot (9), failed when older.
for (const [validUntilSlot, state] of [[9n, 'ready'], [8n, 'failed']] as const) {
  const run = await createComposite({ ...createOnly, args: { ...createOnly.args, payer: signer } }, { sign: await keyPairSigner(pair), rpc: 'http://127.0.0.1:1',
    onStep: (e) => { if (e.kind === 'first-price' && e.state === 'finalized') landedRead = { status: 'needs-refresh', validUntilSlot }; } });
  landedRead = undefined;
  assert.equal(run.state, state, String(run.error?.message));
  assert.deepEqual([run.error?.code, run.error?.retry, /^MYIDX exists without a fresh price: after its last step it is needs-refresh\. Call createComposite again with after: error\.signatures/.test(String(run.error?.message))],
    state === 'failed' ? ['UNPRICEABLE', 'later', true] : [undefined, undefined, false]);
}
// A failed signed preflight keeps the finalized CREATE but never journals or sends the first price.
for (const [value, code] of [[new TypeError('offline'), 'RPC'], [{}, 'RPC'], [{ err: false }, 'RPC'], [{ err: 'AccountNotFound' }, 'PLAN_STALE']] as const) {
  signedPrice = value;
  checks = sends = 0;
  const states: string[] = [];
  const run = await createComposite({ ...createOnly, args: { ...createOnly.args, payer: signer } }, { sign: await keyPairSigner(pair), rpc: args.rpc,
    onStep: (e) => { if (e.kind === 'first-price') states.push(e.state); } });
  assert.deepEqual([run.state, run.error?.code, run.error?.retry, run.signatures, states, checks, sends],
    ['failed', code, code === 'RPC' ? 'later' : 'now', split.signatures.slice(0, 1), ['prepared'], 2, 1]);
}
globalThis.fetch = fetched;
console.log('composite create then first-price: ok');

// Above 64 accounts fused: CREATE, then the first price, one more approval, decided before any purchase.
{
  fit = () => ({ createAndPrice: 67, refresh: 54, limit: 64, mode: 'split' });
  let fresh = 'fresh';
  /** The journey's gate: a component whose refresh fails is refused by address before any paid step. */
  const gate = () => { if (fresh === 'fails') throw new UnpriceableFeedError('AAA: its first price fails (InvalidSourceConfig), so MYIDX would get no first price. Choose other components. Nothing was sent.', { components: [feeds.AAA!] }); };
  outcome = () => { gate(); throw new MimirBetaCollateralRequiredError({ authority: payer, mint: 'CoLAyH8CRuBLyr2BRDozka3dJ5XH97BSa6WpZL9NAqWL', tokenAccount: payer, decimals: 6,
    requiredAmountRaw: 4_000_000_000n, balanceRaw: 0n, shortfallRaw: 1n, accountMissing: false, draftHash: 'd', fundingCosts, compositeJourney: { root: { feed: composite, feedId: payer } } } as never); };
  globalThis.fetch = (async (u: unknown, init: { body: string }) => {
    const { id, method } = JSON.parse(init.body), ok = (result: unknown) => Response.json({ jsonrpc: '2.0', id, result });
    if (method === 'getLatestBlockhash') return ok({ context: { slot: 9 }, value: { blockhash: '11111111111111111111111111111111', lastValidBlockHeight: 99 } });
    if (method === 'simulateTransaction') return ok({ context: { slot: 9 }, value: fresh === 'unfunded' ? { err: 'AccountNotFound' } : fresh === 'fails' ? { err: { InstructionError: [0, { Custom: 46 }] } }
      : { err: null, accounts: [{ owner: program, data: [Buffer.from(classic(feeds.AAA!, 1)).toString('base64'), 'base64'] }] } });
    return (reads as typeof fetch)(u as never, init as never);
  }) as never;
  priced = true;
  const s = await planComposite(args);
  assert.deepEqual([s.steps.map((x) => x.kind), s.prompts, s.accounts?.mode, s.totalLamports === s.steps.reduce((t, x) => t + x.costLamports, 0n)],
    [['buy-cola', 'create', 'first-price'], 3, 'split', true]);
  fresh = 'unfunded';
  assert.equal((await planComposite(args)).accounts?.mode, 'split');
  fresh = 'fails';
  await assert.rejects(planComposite(args), (e: { code?: string; message?: string; components?: string[] }) => e.code === 'UNPRICEABLE' && /Nothing was sent/.test(e.message!)
    && JSON.stringify(e.components) === JSON.stringify([feeds.AAA]));
  // A refresh above the limit: refused before any purchase, in plain words.
  fit = () => { throw new MimirBetaError('TRANSACTION_TOO_LARGE', 'This index needs 71 accounts to refresh; a transaction allows 64. Remove a component or pick pools on fewer accounts.', undefined,
    { size: { keys: 71, bytes: null, maxKeys: 64, maxBytes: 4_096 } }); };
  const before = journeys;
  await assert.rejects(planComposite(args), (e: { code?: string; message?: string; size?: { keys: number } }) => e.code === 'TRANSACTION_TOO_LARGE' && e.message!.startsWith('This index needs 71 accounts to refresh') && e.size?.keys === 71);
  assert.equal(journeys, before);
  // The planned create step is not doubled at run time: create, first-price, ready.
  fit = () => ({ createAndPrice: 67, refresh: 54, limit: 64, mode: 'split' });
  fresh = 'fresh';
  outcome = () => { gate(); return { root: { feed: composite, feedId: payer }, next: { operationId: 'root', preparedStep: { ...step, review: { ...step.review, firstPrice: null } } } }; };
  const own = await planComposite({ ...args, payer: signer });
  assert.deepEqual(own.steps.map((x) => x.kind), ['create', 'first-price']);
  let sent = 0;
  globalThis.fetch = (async (u: unknown, init: { body: string }) => {
    const { id, method, params } = JSON.parse(init.body), ok = (result: unknown) => Response.json({ jsonrpc: '2.0', id, result });
    if (method === 'getLatestBlockhash') return ok({ context: { slot: 9 }, value: { blockhash: '11111111111111111111111111111111', lastValidBlockHeight: 99 } });
    if (method === 'simulateTransaction') return ok({ context: { slot: 9 }, value: { err: fresh === 'fails' && params[1].accounts ? { InstructionError: [0, { Custom: 46 }] } : null,
      unitsConsumed: 1000, logs: [], ...(params[1].accounts ? { accounts: [{ owner: program, executable: false, data: [Buffer.from(classic(feeds.AAA!, 1)).toString('base64'), 'base64'] }] } : {}) } });
    if (method === 'sendTransaction') { sent++; return ok('1'.repeat(64)); }
    if (method === 'getSignatureStatuses') return ok({ context: { slot: 9 }, value: [{ slot: 9, err: null, confirmationStatus: 'finalized', confirmations: null }] });
    if (method === 'getBlockHeight') return ok(1);
    if (method === 'getFeeForMessage') return ok({ context: { slot: 9 }, value: 5000 });
    if (method === 'getAccountInfo' && JSON.parse(init.body).params[0] === composite) return ok({ context: { slot: 9 }, value: wire(new Uint8Array(8)) });
    return (reads as typeof fetch)(u as never, init as never);
  }) as never;
  // A component no longer fresh at CREATE (after the plan): refused before that paid step, nothing sent.
  fresh = 'fails';
  const stale = await createComposite(own, { sign: await keyPairSigner(pair), rpc: 'http://127.0.0.1:1' });
  assert.deepEqual([stale.state, stale.error?.code, stale.signatures.length, sent], ['failed', 'UNPRICEABLE', 0, 0], String(stale.error?.message));
  fresh = 'fresh';
  const seen: string[] = [];
  const run = await createComposite(own, { sign: await keyPairSigner(pair), rpc: 'http://127.0.0.1:1', onStep: (e) => { if (e.state === 'prepared') seen.push(`${e.kind} ${e.index}/${e.of}`); } });
  assert.deepEqual([run.state, run.signatures.map((x) => x.kind), seen], ['ready', ['create', 'first-price'], ['create 1/2', 'first-price 2/2']], String(run.error?.message));
  globalThis.fetch = fetched;
  console.log('composite split mode: ok');
}

// Resume after CREATE landed (after: error.signatures): the payer's own index without a price plans its first price only; another payer gets TICKER_TAKEN.
{
  const idx = new Uint8Array(readFileSync('tests/fixtures/layout_v1/composite/two_comp_reuse.bin')), at = getAddressDecoder().decode(idx.subarray(48, 80));
  const [claim] = await findMimirV1TickerClaimPda(program, 'MYIDX');
  const { decodeV1CompositeFeed } = await import('../../src/v1/decoders.js');
  accounts.set(claim, claimOf(at)); accounts.set(at, idx); forced = 'none'; globalThis.fetch = reads;
  const owner = decodeV1CompositeFeed(idx, at).config.creator;
  const fixture = JSON.parse(readFileSync('tests/fixtures/v1Refresh/composite_n2.json', 'utf8'));
  const config = fixture.accounts[(await findMimirV1AdminConfigPda(fixture.programId))[0]];
  accounts.set((await findMimirV1AdminConfigPda(program))[0], Buffer.from(config.data, 'base64'));
  accounts.set((await findMimirV1RegistryPda(program))[0], Buffer.from(v1RegistryAccount(7).data, 'base64'));
  const r = await planComposite({ ...args, payer: owner });
  assert.deepEqual([r.feed, r.steps.map((x) => x.kind), r.prompts], [at, ['first-price'], 1]);
  assert.equal(r.maxRefreshFeeLamports, 14n);

  // The held index reuses two children. Tag 87 itself is free, both child refreshes are paid.
  const X = await import('../../src/v1/layout/composite.js'), C = await import('../../src/v1/layout/common.js');
  const stride = decodeV1CompositeFeed(idx, at).header.rowFormat === X.ROW_FORMAT_FULL ? X.ROW_FULL_LEN : X.ROW_COMPACT_LEN;
  for (const i of [0, 1]) idx[X.ROWS_AT_FIXED + X.ROWS_AT_PER_COMPONENT * 2 + i * stride + C.ROW_DESCRIPTOR + C.D_MODE] = C.MODE_CHILD_SNAPSHOT;
  refreshQuote = { refreshFeeLamports: 14n, computeUnitLimit: 720_000 };
  const retry = await planComposite({ ...args, payer: owner });
  assert.deepEqual([retry.prompts, retry.maxRefreshFeeLamports, retry.totalLamports], [1, 14n, 12_214n]);
  // Children that do not fit the index transaction: one child-price step per group, then the first price; a plan with another count is stale.
  refreshQuote.pre = [[]]; refreshQuote.preRefreshFeeLamports = [3n];
  const split = await planComposite({ ...args, payer: owner });
  assert.deepEqual([split.steps.map((x) => x.kind), split.prompts, split.maxRefreshFeeLamports], [['child-price', 'first-price'], 2, 17n]);
  await assert.rejects(prepareComposite(retry, 0), (e: { code?: string }) => e.code === 'PLAN_STALE');
  refreshQuote = {};
  await assert.rejects(planComposite(args), (e: { code?: string }) => e.code === 'TICKER_TAKEN');
  forced = 'fresh';
  await assert.rejects(planComposite({ ...args, payer: owner }), (e: { code?: string }) => e.code === 'TICKER_TAKEN');
  accounts.delete(claim); accounts.delete(at); forced = undefined; globalThis.fetch = fetched;
  console.log('composite resume first price: ok');
}
