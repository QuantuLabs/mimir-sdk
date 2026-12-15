// Index components: a ticker or a feed designates its feed as is (several rows: a snapshot child); a mint resolves to its one-row classic
// (composite quote, then SOL), else its first multi-row classic. A multi-row feed with a sampled row is COMPOSITE_CHILD_MULTI_ROW before any write.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock } from 'node:test';
import { getAddressEncoder, type Address } from '@solana/kit';
import * as V1Create from '../../src/create/v1-create.js';
import * as Decoders from '../../src/v1/decoders.js';
import * as K from '../../src/v1/layout/classic.js';
import * as C from '../../src/v1/layout/common.js';
import { MimirBetaCollateralRequiredError } from '../../src/beta/errors.js';

const payer = '6Ba7yenKXHuauCn451XN8UotWgKtZyvxPMFwcPZza2Kz', composite = 'Bb4vQ7vh6ftkZqHpZ7zFNu3eDeGHQzVdcBbSxLfzNJ2E';
const SOL = 'So11111111111111111111111111111111111111112', CBBTC = 'cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij', USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const LONE = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const shape = new Map<string, { n: number; base: string; asset?: string; point?: boolean; native?: boolean; dual?: boolean; sampled?: boolean }>();
let journeys = 0;
mock.module(new URL('../../src/v1/decoders.ts', import.meta.url).href, { namedExports: { ...Decoders, decodeV1ClassicFeed: (data: Uint8Array, address: Address) => {
  const v1 = Decoders.decodeV1ClassicFeed(data, address), s = shape.get(address);
  if (!s) return v1;
  const image = new Uint8Array(v1.definition.feedImage); image.set(getAddressEncoder().encode(s.base as Address), K.CFG_OFFSET_BASE_MINT);
  const rows = s.point || s.native || s.dual || s.sampled ? [{ ...v1.rows[0]!, descriptor: { ...v1.rows[0]!.descriptor,
    mode: s.point ? C.MODE_CURRENT_POINT : s.sampled ? C.MODE_SAMPLED_INTERVAL : C.MODE_NATIVE_BOUNDED, ...(s.dual ? { temporalKind: C.TEMPORAL_DUAL_NATIVE_POINT_V1 } : {}) } }] : v1.rows;
  return { ...v1, rows, header: { ...v1.header, n: s.n }, owner: { ...v1.owner, identityAsset: (s.asset ?? null) as never }, definition: { ...v1.definition, feedImage: image } };
} } });
mock.module(new URL('../../src/create/v1-create.ts', import.meta.url).href, { namedExports: { ...V1Create,
  compositeFit: async () => ({ createAndPrice: 40, refresh: 30, limit: 64, mode: 'single' }),
  prepareV1CompositeFeedJourney: async () => { journeys++; throw new MimirBetaCollateralRequiredError({ authority: payer, mint: 'CoLAyH8CRuBLyr2BRDozka3dJ5XH97BSa6WpZL9NAqWL',
    tokenAccount: payer, decimals: 6, requiredAmountRaw: 1n, balanceRaw: 0n, shortfallRaw: 1n, accountMissing: false, draftHash: 'd',
    fundingCosts: { totalLamports: 1n, protocolFeeLamports: 0n }, compositeJourney: { root: { feed: composite, feedId: payer } } } as never); } } });
const { planComposite } = await import('../../src/create/facade.js');
const { deriveMimirV1ClassicFeedId, findMimirV1ClassicFeedPda, findMimirV1TickerClaimPda } = await import('../../src/v1/build.js');
const program = 'hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR' as never, enc = getAddressEncoder();

const classic = (address: string, id: number) => { const b = new Uint8Array(readFileSync('tests/fixtures/layout_v1/classic/reference_usdc_cpmm_m0.bin'));
  b.set(enc.encode(address as never), 48); b.fill(id, K.OFFSET_FEED_ID, K.OFFSET_FEED_ID + 32); return b; };
const claimOf = (feed: string) => { const b = new Uint8Array(43); b.set(new TextEncoder().encode('MIMIRTIK')); b.set([1, 2, 255], 8); b.set(enc.encode(feed as never), 11); return b; };
const variant = async (mint: string, quote: string, v: number) => (await findMimirV1ClassicFeedPda(program, await deriveMimirV1ClassicFeedId(mint as Address, quote as Address, v)))[0];
const accounts = new Map<string, Uint8Array>();
const put = (address: string, id: number, n: number, base: string) => { accounts.set(address, classic(address, id)); shape.set(address, { n, base }); };
// SOL: the ticker feed is « SOL Multi-venue » (n = 3, variant 0); its one-row classic is variant 2, USDC-quoted.
const solMulti = await variant(SOL, USDC, 0), solOne = await variant(SOL, USDC, 2);
put(solMulti, 1, 3, SOL); put(solOne, 2, 1, SOL);
// BTC: the ticker feed is n = 2; the only one-row classic is SOL-quoted (the converter carries it).
const btcMulti = await variant(CBBTC, USDC, 0), btcOne = await variant(CBBTC, SOL, 1);
put(btcMulti, 3, 2, CBBTC); put(btcOne, 4, 1, CBBTC);
// LONE: a token whose only feed is multi-row.
const loneMulti = await variant(LONE, USDC, 0); put(loneMulti, 5, 4, LONE);
for (const [t, f] of [['SOL', solMulti], ['BTC', btcMulti], ['LONE', loneMulti]]) accounts.set((await findMimirV1TickerClaimPda(program, t!))[0], claimOf(f!));
// An explicit multi-row feed id (its PDA holds an n = 3 classic).
const explicitId = 'GDLMMyfxmhaASE4pQw63yYqMqSxCQzZRmpanmUxgyLmm', explicitFeed = (await findMimirV1ClassicFeedPda(program, explicitId as Address))[0];
put(explicitFeed, 6, 3, SOL);

const wire = (data?: Uint8Array) => data ? { owner: program, executable: false, lamports: 1, rentEpoch: 0, space: data.length, data: [Buffer.from(data).toString('base64'), 'base64'] } : null;
const methods: string[] = [];
globalThis.fetch = (async (_u: unknown, init: { body: string }) => { const { id, method, params } = JSON.parse(init.body); methods.push(method);
  const value = method === 'getFeeForMessage' ? 5000 : method === 'getMultipleAccounts' ? params[0].map((a: string) => wire(accounts.get(a))) : wire(accounts.get(params[0]));
  return Response.json({ jsonrpc: '2.0', id, result: { context: { slot: 1 }, value } }); }) as never;
const args = { payer, ticker: 'MYIDX', quote: 'USDC' as const, rpc: 'http://127.0.0.1:1/', components: [{ feed: 'SOL', quantity: '1' }, { feed: 'BTC', quantity: '1' }] };

// By ticker: the ticker's feed as is, multi-row ones as snapshot children.
const plan = await planComposite(args);
assert.deepEqual(plan.components.map((c) => [c.feed, c.snapshot ?? false]), [[solMulti, true], [btcMulti, true]]);
// By mint: the one-row classics (composite quote first, then SOL-quoted).
assert.deepEqual((await planComposite({ ...args, components: [{ feed: SOL, quantity: '1' }, { feed: CBBTC, quantity: '1' }] })).components.map((c) => [c.feed, c.snapshot ?? false]),
  [[solOne, false], [btcOne, false]]);
// By feed account address or feed id: the feed itself, one-row embedded, multi-row a snapshot child.
assert.deepEqual((await planComposite({ ...args, components: [{ feed: solOne, quantity: '1' }, { feed: explicitId, quantity: '1' }] })).components.map((c) => [c.feed, c.snapshot ?? false]),
  [[solOne, false], [explicitFeed, true]]);
// A mint with only a multi-row classic: that classic, as a snapshot child.
assert.deepEqual((await planComposite({ ...args, components: [{ feed: LONE, quantity: '1' }, { feed: 'BTC', quantity: '1' }] })).components.map((c) => [c.feed, c.snapshot ?? false]),
  [[loneMulti, true], [btcMulti, true]]);
// A one-row Raydium CPMM native classic: a snapshot child beside a multi-row one, embedded between one-row classics.
shape.set(solOne, { n: 1, base: SOL, native: true });
assert.deepEqual((await planComposite({ ...args, components: [{ feed: solOne, quantity: '1' }, { feed: 'BTC', quantity: '1' }] })).components.map((c) => [c.feed, c.snapshot ?? false]),
  [[solOne, true], [btcMulti, true]]);
assert.deepEqual((await planComposite({ ...args, components: [{ feed: solOne, quantity: '1' }, { feed: btcOne, quantity: '1' }] })).components.map((c) => [c.feed, c.snapshot ?? false]),
  [[solOne, false], [btcOne, false]]);
shape.set(solOne, { n: 1, base: SOL });
console.log('component resolution: ok');

// A multi-row feed transferred to another owner, or with a current-point or DUAL row, is a snapshot child in either component order;
// current-point and DUAL ones are point children.
for (const [extra, point] of [[{ asset: CBBTC }, false], [{ point: true }, true], [{ dual: true }, true]] as const) {
  shape.set(explicitFeed, { n: 3, base: SOL, ...extra });
  for (const order of [[explicitId, 'BTC'], ['BTC', explicitId]]) {
    const plan = await planComposite({ ...args, components: order.map((feed) => ({ feed, quantity: '1' })) });
    assert.deepEqual(plan.components.map((c) => [c.feed, c.snapshot ?? false, c.point ?? false]),
      order.map((feed) => feed === explicitId ? [explicitFeed, true, point] : [btcMulti, true, false]));
  }
}
// A sampled row: COMPOSITE_CHILD_MULTI_ROW naming the feed and the reason, before the journey and any write.
shape.set(explicitFeed, { n: 3, base: SOL, sampled: true });
const before = journeys; methods.length = 0;
await assert.rejects(planComposite({ ...args, components: [{ feed: explicitId, quantity: '1' }, { feed: 'BTC', quantity: '1' }] }),
  (e: { code?: string; message: string; hint: string }) => e.code === 'COMPOSITE_CHILD_MULTI_ROW' && e.message.includes(explicitFeed) && /sampled/.test(e.message) && /createFeed/.test(e.hint));
assert.equal(journeys, before);
assert.ok(methods.every((m) => m === 'getMultipleAccounts' || m === 'getAccountInfo'), methods.join());
shape.set(explicitFeed, { n: 3, base: SOL });
console.log('multi-row components: point, DUAL and transferred accepted, sampled refused: ok');
