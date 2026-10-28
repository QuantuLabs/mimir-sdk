// The SDK contract with the Mimir API: every read route, input order, chunks of 30, USDC with the native quote, errors and Retry-After, watch polling.
import assert from 'node:assert/strict';
import { mockApi, FEEDS } from './fixtures.js';
import { Mimir, MimirError } from '../../src/root.js';
import { searchTokens, poolCandidates } from '../../src/publicApi.js';

const api = await mockApi();
try {
  const mimir = new Mimir({ api: api.url });
  assert.equal(mimir.mode, 'api');
  const sol = await mimir.price('sol');
  assert.deepEqual([sol.ticker, sol.price, sol.quote, sol.status, sol.source, sol.native], ['SOL', 182.41, 'USDC', 'fresh', 'shadow', undefined]);
  assert.equal(typeof sol.priceX64, 'bigint'); assert.equal(sol.slot, 462179898n);
  assert.equal(api.requests.at(-1), 'POST /v1/feeds {"feeds":["sol"]}');

  const [wif, again] = await mimir.prices(['WIF', FEEDS.SOL!.feed]);
  assert.deepEqual([wif!.price, wif!.quote, wif!.native?.price, wif!.native?.quote, wif!.priceX64, typeof wif!.native?.priceX64], [0.7479, 'USDC', 0.0041, 'SOL', null, 'bigint'], 'converted: exact fields only under native');
  assert.equal(again!.ticker, 'SOL');
  // A SOL-quoted feed without the API's usdc field is converted through Mimir's own SOL feed (one more batch request).
  const before = api.requests.length;
  const cola = await mimir.price('COLA');
  assert.deepEqual([cola.quote, cola.native?.quote, Math.abs(cola.price! - 0.0001 * 182.41) < 1e-12], ['USDC', 'SOL', true]);
  assert.deepEqual(api.requests.slice(before), ['POST /v1/feeds {"feeds":["COLA"]}', 'POST /v1/feeds {"feeds":["SOL"]}']);

  const many = [...Array.from({ length: 30 }, (_, i) => (i % 2 ? 'SOL' : 'sol')), 'WIF', ...Object.values(FEEDS).map((f) => f.feed)];
  const n = api.requests.length;
  const got = await mimir.prices(many);
  assert.deepEqual([got.length, got[30]!.ticker, got[31]!.ticker], [34, 'WIF', 'SOL']);
  assert.equal(api.requests.length - n, 1, 'deduplicated to 6 inputs: one batch');

  for (let i = 0; i < 31; i++) FEEDS[`T${i}`] = { ...FEEDS.SOL!, ticker: `T${i}`, feed: `${FEEDS.SOL!.feed.slice(0, -2)}${String.fromCharCode(65 + (i >> 4), 65 + (i & 15))}` };
  const m = api.requests.length;
  assert.equal((await mimir.prices(Array.from({ length: 31 }, (_, i) => `T${i}`))).at(-1)!.ticker, 'T30');
  assert.equal(api.requests.length - m, 2, 'chunks of 30');
  await assert.rejects(mimir.price('NOPE'), (e: MimirError) => e instanceof MimirError && e.code === 'NOT_FOUND' && e.retry === 'never');
  api.limitOnce(1);
  const t0 = Date.now();
  assert.equal((await mimir.price('SOL')).ticker, 'SOL');
  assert.ok(Date.now() - t0 >= 950, 'Retry-After honoured');
  api.limitOnce(30);
  await assert.rejects(mimir.price('SOL'), (e: MimirError) => e.code === 'RATE_LIMITED' && e.retry === 'later' && /Retry-After 30/.test(e.message));

  assert.deepEqual((await searchTokens('WIF', { api: api.url })).map((t) => [t.symbol, t.verified]), [['$WIF', true], ['WIF', false]]);
  const pools = await poolCandidates(FEEDS.WIF ? 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' : '', 'USDC', { api: api.url });
  assert.deepEqual([pools.length, pools[0]!.quoteReserveRaw, pools[0]!.origin], [1, 453_520_000n, 'chain']);

  // watch: one batch request per tick, never faster than 2 s; a "never" error stops it.
  const seen: string[] = [], start = api.requests.length;
  const stop = mimir.watch(['SOL', 'WIF'], (p) => seen.push(p.ticker), undefined, { intervalMs: 10 });
  await new Promise((r) => setTimeout(r, 2_300));
  stop();
  const ticks = api.requests.slice(start).filter((r) => r.startsWith('POST /v1/feeds {"feeds":["SOL","WIF"]'));
  assert.equal(ticks.length, 2, `two ticks in 2.3 s at the 2 s minimum, got ${ticks.length}`);
  assert.deepEqual(seen, ['SOL', 'WIF', 'SOL', 'WIF']);
  const nan = api.requests.length, stopNaN = mimir.watch(['SOL'], () => {}, undefined, { intervalMs: NaN });
  await new Promise((r) => setTimeout(r, 300)); stopNaN();
  assert.equal(api.requests.length - nan, 1, 'a NaN interval falls back to the default');
  const errors: MimirError[] = [];
  const stop2 = mimir.watch(['NOPE'], () => {}, (e) => errors.push(e));
  await new Promise((r) => setTimeout(r, 300)); stop2();
  assert.deepEqual(errors.map((e) => e.code), ['NOT_FOUND']);
  console.log('mimir api contract: ok');
} finally { await api.close(); }
