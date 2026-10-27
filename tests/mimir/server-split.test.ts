// skipSend: 3 JSON-round-tripped POSTs → ready; a lying `after` and a tampered `signed` are refused with 0 sends; a re-POST re-sends the same signature.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { WIF_MINT, USDC_MINT } from './fixtures.js';
import * as Facade from '../../src/create/facade.js';
import { compileMimirBetaTransactionV1 } from '../../src/beta/transactionV1.js';
import type { MimirError } from '../../src/easy/price.js';

const kp = Keypair.fromSeed(new Uint8Array(32).fill(9)), PAYER = kp.publicKey.toBase58(), FEED = 'Feed111111111111111111111111111111111111111';
const landed = new Map<string, number>(), sends: string[] = [];
let bought = false, created = false;
mock.module(new URL('../../src/create/token.ts', import.meta.url).href, { namedExports: {
  resolveToken: async (mint: string) => ({ mint, symbol: 'WIF', verified: true, warnings: [] }), existingFeeds: async () => [], autoTicker: async () => 'WIF' } });
mock.module(new URL('../../src/create/candidates.ts', import.meta.url).href, { namedExports: { poolCandidates: async (_m: string, q: string) => q === 'USDC' ? [{ pool: 'P1' }] : [] } });
mock.module(new URL('../../src/create/discovery.ts', import.meta.url).href, { namedExports: { resolveEligiblePoolsSplit: async () => [{ pool: 'P1', quoteMint: USDC_MINT }] } });
mock.module(new URL('../../src/create/recommend.ts', import.meta.url).href, { namedExports: { recommend: (pools: unknown[]) => ({ pools, choices: {}, score: {} }) } });
mock.module(new URL('../../src/easy/refresh.ts', import.meta.url).href, { namedExports: { getPrice: async () => ({ feed: FEED, ticker: 'WIF', price: 0.75, quote: 'USDC', status: 'fresh', slot: 3n, generation: 1n }) } });
const tx = (memo: number) => compileMimirBetaTransactionV1({ feePayer: PAYER as never, recentBlockhash: '11111111111111111111111111111111', lastValidBlockHeight: 99n,
  instructions: [{ programAddress: (memo === 3 ? 'Vote111111111111111111111111111111111111111' : 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr') as never, accounts: [{ address: PAYER as never, isSigner: true, isWritable: true }], data: Uint8Array.of(memo) }] });
mock.module(new URL('../../src/create/facade.ts', import.meta.url).href, { namedExports: { ...Facade,
  createdAndPriced: async (_r: unknown, feed: string, payer: string) => created && feed === FEED && payer === PAYER,
  facadeRpc: () => ({ getSignatureStatuses: ([s]: string[]) => ({ send: async () => ({ value: [landed.has(s) ? { slot: landed.get(s), err: null, confirmationStatus: 'finalized' } : null] }) }) }),
  submit: async (_r: unknown, _w: string, _signed: Uint8Array, signature: string) => { sends.push(signature); landed.set(signature, 5); if (bought) created = true; bought = true; return { outcome: 'confirmed', slot: 5n }; },
  prepareFeed: async (args: Facade.FeedArgs) => { const steps = bought ? [{ kind: 'create+price', costLamports: 2n }] : [{ kind: 'buy-cola', costLamports: 1n }, { kind: 'create+price', costLamports: 2n }];
    return { kind: 'feed', args, feed: FEED, feedId: FEED, ticker: args.ticker, pools: [], steps, prompts: steps.length, totalLamports: 3n, warnings: [], tariffColaRaw: 0n, tariffCola: '0' }; },
  prepareStep: async (plan: Facade.FeedPlan, i: number) => ({ kind: plan.steps[i]!.kind, index: i, transaction: await tx(plan.steps[i]!.kind === 'buy-cola' ? 1 : 2),
    review: { debitLamports: 1_000_000n, networkFeeLamports: 5_000n, writes: [], firstPrice: plan.steps[i]!.kind !== 'buy-cola', reviewHash: 'h', simulation: {} } }) } });
const { Mimir } = await import('../../src/mimir.js');
const server = new Mimir({ rpc: 'http://127.0.0.1:1/?api-key=SEKRET' }), browser = new Mimir({ wallet: kp });
const post = async (body: object) => { const text = JSON.stringify(await server.createFeed(JSON.parse(JSON.stringify(body))));
  assert.ok(!/SEKRET|127\.0\.0\.1/.test(text), 'a ServerStep holds no RPC URL'); return JSON.parse(text); };

let r = await post({ mint: WIF_MINT, skipSend: true, payer: browser.address });
assert.deepEqual([r.state, r.step.kind, r.step.index, r.step.of, r.after], ['sign', 'buy-cola', 1, 2, []]);
assert.equal(typeof r.step.transaction, 'string');
const first = r, signed1 = await browser.sign(r.step);
const tampered = Buffer.from(signed1, 'base64'); tampered[tampered.length - 70] ^= 1;
await assert.rejects(post({ mint: WIF_MINT, skipSend: true, payer: browser.address, resume: first, signed: tampered.toString('base64') }), (e: MimirError) => e.code === 'REVIEW_CHANGED');
assert.equal(sends.length, 0, 'a tampered wire is never sent');
r = await post({ mint: WIF_MINT, skipSend: true, payer: browser.address, resume: first, signed: signed1 });
assert.deepEqual([r.state, r.step.kind, r.step.index, r.step.of, r.after.map((a: { kind: string }) => a.kind)], ['sign', 'create+price', 2, 2, ['buy-cola']]);
const again = await post({ mint: WIF_MINT, skipSend: true, payer: browser.address, resume: first, signed: signed1 });
assert.deepEqual([sends.length, again.step.kind], [1, 'create+price'], 'a re-POST of a landed buy-cola re-plans and is not sent again');
await assert.rejects(post({ mint: WIF_MINT, skipSend: true, payer: browser.address, resume: { ...r, after: [{ kind: 'buy-cola', signature: 'lie', slot: '1' }] }, signed: await browser.sign(r.step) }),
  (e: MimirError) => e.code === 'INVALID_INPUT' && /not a finalized success/.test(e.message));
await assert.rejects(new Mimir({ wallet: Keypair.generate() }).sign(r.step), (e: MimirError) => e.code === 'INVALID_INPUT', 'another wallet cannot sign this step');
const foreign = await post({ mint: WIF_MINT, skipSend: true, payer: browser.address, resume: { state: 'ready', feed: 'Other11111111111111111111111111111111111111', after: [{ kind: 'create+price', signature: sends[0], slot: '5' }] } });
assert.equal(foreign.state, 'sign', 'a finalized foreign signature labelled create+price does not give ready');
const evil = await tx(3), evilWire = Buffer.from(evil.serializedTransaction).toString('base64');
await assert.rejects(post({ mint: WIF_MINT, skipSend: true, payer: browser.address, resume: { ...r, step: { ...r.step, transaction: evilWire } }, signed: evilWire }),
  (e: MimirError) => e.code === 'INVALID_INPUT' && /calls/.test(e.message));
r = await post({ mint: WIF_MINT, skipSend: true, payer: browser.address, resume: r, signed: await browser.sign(r.step) });
assert.deepEqual([r.state, r.ticker, r.feed, r.price.price, r.signatures.map((s: { kind: string }) => s.kind)], ['ready', 'WIF', FEED, 0.75, ['buy-cola', 'create+price']]);
console.log('mimir server split: ok');
