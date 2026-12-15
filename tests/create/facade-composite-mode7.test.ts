// An index over multi-row classics through the facade: snapshot components, CREATE alone, then one child-price step per child group and the
// first price; the resume path plans the same steps; the journey's verdict on its components reaches the plan and each paid step.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock } from 'node:test';
import { getAddressDecoder, getAddressEncoder, type Address } from '@solana/kit';
import * as Purchase from '../../src/create/collateral-purchase.js';
import { InsufficientSolError, UnpriceableFeedError } from '../../src/create/errors.js';
import * as V1Create from '../../src/create/v1-create.js';
import * as Decoders from '../../src/v1/decoders.js';
import * as K from '../../src/v1/layout/classic.js';
import { MimirBetaCollateralRequiredError } from '../../src/beta/errors.js';

const payer = '6Ba7yenKXHuauCn451XN8UotWgKtZyvxPMFwcPZza2Kz', composite = 'Bb4vQ7vh6ftkZqHpZ7zFNu3eDeGHQzVdcBbSxLfzNJ2E';
const feeds: Record<string, string> = { AAA: 'So11111111111111111111111111111111111111112', BBB: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', CCC: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' };
const rows: Record<string, number> = { [feeds.AAA!]: 3, [feeds.BBB!]: 1, [feeds.CCC!]: 2 };
const pointRows = new Set<string>(), inactiveDual = new Set<string>();
mock.module(new URL('../../src/v1/decoders.ts', import.meta.url).href, { namedExports: { ...Decoders, decodeV1ClassicFeed: (data: Uint8Array, address: Address) => {
  const v1 = Decoders.decodeV1ClassicFeed(data, address), dual = inactiveDual.has(address);
  const point = pointRows.has(address) || dual ? [{ ...v1.rows[0]!, descriptor: { ...v1.rows[0]!.descriptor, ...(dual ? { temporalKind: 6 } : { mode: 5 }) } }, ...v1.rows.slice(1)] : v1.rows;
  return rows[address] ? { ...v1, rows: point, header: { ...v1.header, n: rows[address]!, ...(dual ? { status: 0 } : {}) }, owner: { ...v1.owner, identityAsset: null } } : v1;
} } });
let journeys = 0, idxIx: unknown, simErr: unknown = null, rootStep: object | null = null;
/** The journey's latest verdict: a refusal it throws, or the reason it gave none. */
let verdict: { refused?: Error; unchecked?: string } = {};
mock.module(new URL('../../src/create/v1-create.ts', import.meta.url).href, { namedExports: { ...V1Create,
  compositeFit: async () => ({ createAndPrice: 40, refresh: 0, limit: 64, mode: 'split', limits: { maxComponentConfidenceBps: 1_000, maxComponentDispersionBps: 2_000 }, refreshInstruction: idxIx }),
  prepareV1CompositeFeedJourney: async () => { journeys++;
    if (verdict.refused) throw verdict.refused;
    if (rootStep) return { root: { feed: composite, feedId: payer }, next: { operationId: 'root', preparedStep: rootStep } } as never;
    throw new MimirBetaCollateralRequiredError({ authority: payer, mint: 'CoLAyH8CRuBLyr2BRDozka3dJ5XH97BSa6WpZL9NAqWL',
    tokenAccount: payer, decimals: 6, requiredAmountRaw: 1n, balanceRaw: 0n, shortfallRaw: 1n, accountMissing: false, draftHash: 'd', maxRefreshFeeLamports: 30n, refreshRows: 3,
    fundingCosts: { totalLamports: 1_000n, protocolFeeLamports: 0n }, compositeJourney: { root: { feed: composite, feedId: payer } }, ...(verdict.unchecked ? { unchecked: verdict.unchecked } : {}) } as never); } } });
mock.module(new URL('../../src/create/collateral-purchase.ts', import.meta.url).href, { namedExports: { ...Purchase, prepareCollateralPurchase: async () => {
  if (simErr) throw new InsufficientSolError(1n, 0n);
  return { transaction: { messageHash: 'h', config: { computeUnitLimit: 1 }, serializedTransaction: new Uint8Array(1) }, inputLamports: 1n, networkFeeLamports: 1n,
    ataRentLamports: 0n, simulationSlot: 1n, minimumOutputRaw: 1n };
} } });
const key = (i: number) => getAddressDecoder().decode(Uint8Array.from({ length: 32 }, (_, j) => j < 2 ? (i >> (8 * j)) & 0xff : 7));
const ix = (tag: number, feed: string, base: number, width = 40) => ({ programAddress: 'hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR', data: Uint8Array.of(tag),
  accounts: [feed, ...Array.from({ length: width }, (_, i) => key(base + i))].map((address) => ({ address, isSigner: false, isWritable: false })) });
const { planMimirV1ChildFirstRefresh } = await import('../../src/v1/build.js');
let child: Record<string, ReturnType<typeof ix>> = {};
const shape = (width: number, indexWidth: number) => { child = { [feeds.AAA!]: ix(89, feeds.AAA!, 100, width), [feeds.BBB!]: ix(89, feeds.BBB!, 200, width), [feeds.CCC!]: ix(89, feeds.CCC!, 300, width) };
  idxIx = ix(87, composite, 400, indexWidth); };
shape(40, 10);
// Execution: the snapshot children in row order (ascending feed id: AAA, CCC) grouped with the index refresh.
const index = () => { const groups = planMimirV1ChildFirstRefresh([[child[feeds.AAA!]!], [child[feeds.CCC!]!]] as never, [idxIx] as never, payer as never, 64, [],
  [pointRows.has(feeds.AAA!), pointRows.has(feeds.CCC!)]);
  return { instructions: groups.at(-1)!, refreshFeeLamports: 9n, computeUnitLimit: 300_000, ...(groups.length > 1 ? { pre: groups.slice(0, -1), preRefreshFeeLamports: groups.slice(0, -1).map((g) => 5n * BigInt(g.length)) } : {}) }; };
mock.module(new URL('../../src/easy/refresh.ts', import.meta.url).href, { namedExports: { refreshInstructions: async (feed: string) => !child[feed] ? index()
  : { instructions: [child[feed]], refreshFeeLamports: 5n, computeUnitLimit: 100_000 } } });
const Price = await import('../../src/easy/price.js');
const ONE = 1n << 64n;
mock.module(new URL('../../src/easy/price.ts', import.meta.url).href, { namedExports: { ...Price,
  decodePrice: async () => !priced ? { status: 'none' } : { status: 'fresh', confidenceBps: 50, dispersionBps: 0, slot: 1n, priceX64: ONE, lowerX64: ONE, upperX64: ONE } } });
let priced = true;
const { planComposite, prepareComposite } = await import('../../src/create/facade.js');
const { findMimirV1TickerClaimPda, findMimirV1AdminConfigPda, findMimirV1RegistryPda } = await import('../../src/v1/build.js');
const program = 'hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR' as never, enc = getAddressEncoder();
const classic = (address: string, id: number) => { const b = new Uint8Array(readFileSync('tests/fixtures/layout_v1/classic/reference_usdc_cpmm_m0.bin'));
  b.set(enc.encode(address as never), 48); b.fill(id, K.OFFSET_FEED_ID, K.OFFSET_FEED_ID + 32); return b; };
const claimOf = (feed: string) => { const b = new Uint8Array(43); b.set(new TextEncoder().encode('MIMIRTIK')); b.set([1, 2, 255], 8); b.set(enc.encode(feed as never), 11); return b; };
const accounts = new Map<string, Uint8Array>(Object.values(feeds).map((f, i) => [f, classic(f, i + 1)]));
for (const [t, f] of Object.entries(feeds)) accounts.set((await findMimirV1TickerClaimPda(program, t))[0], claimOf(f));
const wire = (data?: Uint8Array) => data ? { owner: program, executable: false, lamports: 1, rentEpoch: 0, space: data.length, data: [Buffer.from(data).toString('base64'), 'base64'] } : null;
const methods: string[] = [];
globalThis.fetch = (async (_u: unknown, init: { body: string }) => { const { id, method, params } = JSON.parse(init.body); methods.push(method);
  const value = method === 'getFeeForMessage' ? 5000 : method === 'getLatestBlockhash' ? { blockhash: '11111111111111111111111111111111', lastValidBlockHeight: 99 }
    : method === 'simulateTransaction' ? { err: simErr, unitsConsumed: 1000, accounts: (params[1].accounts?.addresses ?? []).map((a: string) => wire(accounts.get(a) ?? new Uint8Array(8))) }
    : method === 'getMultipleAccounts' ? params[0].map((a: string) => wire(accounts.get(a))) : wire(accounts.get(params[0]));
  return Response.json({ jsonrpc: '2.0', id, result: { context: { slot: 1 }, value } }); }) as never;
const args = { payer, ticker: 'MYIDX', quote: 'USDC' as const, rpc: 'http://127.0.0.1:1/',
  components: [{ feed: 'AAA', quantity: '1' }, { feed: 'BBB', quantity: '1' }, { feed: 'CCC', quantity: '1' }] };

// Two snapshot children that do not fit one transaction with the index: buy, CREATE alone, one child group, then the first price.
const plan = await planComposite(args);
assert.deepEqual(plan.components.map((c) => [c.feed, c.snapshot ?? false]), [[feeds.AAA, true], [feeds.BBB, false], [feeds.CCC, true]]);
assert.deepEqual([plan.steps.map((s) => s.kind), plan.prompts], [['buy-cola', 'create', 'child-price', 'first-price'], 4]);
assert.equal(plan.totalLamports, plan.steps.reduce((sum, s) => sum + s.costLamports, 0n));
assert.equal(plan.steps[2]!.costLamports, 19_000n + 5n);
console.log('mode-7 plan: ok');

// Each child group is its own just-in-time step, simulated, its children fresh; the first price follows.
const step = await prepareComposite(plan, 2);
assert.deepEqual([step.kind, step.review.maxRefreshFeeLamports, step.review.firstPrice], ['child-price', 5n, true]);
const last = await prepareComposite(plan, 3);
assert.deepEqual([last.kind, last.review.maxRefreshFeeLamports], ['first-price', 9n]);
console.log('mode-7 child-price then first-price: ok');

// Children that fit one transaction together but not with the index refresh keys: one more child-price step, planned as executed.
for (const components of [args.components, [...args.components].reverse()]) {
  shape(20, 30);
  const p = await planComposite({ ...args, components });
  assert.deepEqual([p.steps.map((s) => s.kind), p.prompts], [['buy-cola', 'create', 'child-price', 'first-price'], 4]);
  assert.equal(p.totalLamports, p.steps.reduce((sum, s) => sum + s.costLamports, 0n));
  assert.equal(p.steps.reduce((sum, s) => sum + (s.maxRefreshFeeLamports ?? 0n), 0n), p.maxRefreshFeeLamports);
  for (const i of [2, 3]) assert.equal((await prepareComposite(p, i)).kind, p.steps[i]!.kind);
}
shape(40, 10);
console.log('mode-7 child groups planned with the index refresh keys, in row order: ok');

// A current-point child refreshes in the index's own transaction (its first price), in either component order; two that cannot fit there
// with the index are refused by name before any purchase.
shape(20, 30); pointRows.add(feeds.CCC!);
for (const components of [args.components, [...args.components].reverse()]) {
  const p = await planComposite({ ...args, components });
  assert.deepEqual(p.components.filter((c) => c.point).map((c) => c.feed), [feeds.CCC]);
  assert.deepEqual([p.steps.map((s) => s.kind), p.steps.map((s) => s.maxRefreshFeeLamports)],
    [['buy-cola', 'create', 'child-price', 'first-price'], [undefined, undefined, 5n, 25n]]);
  for (const i of [2, 3]) assert.equal((await prepareComposite(p, i)).kind, p.steps[i]!.kind);
}
pointRows.add(feeds.AAA!); methods.length = 0;
await assert.rejects(planComposite(args), (e: { code?: string; message: string; components?: string[]; size?: { keys: number; maxKeys: number; maxBytes: number } }) =>
  e.code === 'TRANSACTION_TOO_LARGE' && e.message.includes(feeds.AAA!) && e.message.includes(feeds.CCC!) && /a transaction allows 64/.test(e.message)
  && JSON.stringify(e.components) === JSON.stringify([feeds.AAA, feeds.CCC]) && e.size!.keys > 64 && e.size!.maxKeys === 64 && e.size!.maxBytes === 4096);
assert.ok(!methods.includes('sendTransaction'));
pointRows.clear(); shape(40, 10);
console.log('mode-7 point children in the index transaction: ok');

// A one-row DUAL child beside multi-row children is read through its published price too: not active, it is refused by name before any purchase.
inactiveDual.add(feeds.BBB!); methods.length = 0;
await assert.rejects(planComposite(args), (e: { code?: string; message: string; components?: string[]; cause?: unknown }) => e.code === 'COMPOSITE_CHILD_MULTI_ROW'
  && e.message === `BBB: feed ${feeds.BBB} cannot be read as a snapshot: it is not active` && JSON.stringify(e.components) === JSON.stringify([feeds.BBB])
  && e.cause === 'it is not active');
assert.ok(!methods.includes('sendTransaction'));
inactiveDual.clear();
console.log('mode-7 one-row snapshot child checked: ok');

// One fee cap per step: a tariff that doubles between the plan and a child step is refused before signing.
{
  const p = await planComposite(args);
  const doubled = { ...p, steps: p.steps.map((s) => s.kind === 'child-price' ? { ...s, maxRefreshFeeLamports: 2n } : s) };
  await assert.rejects(prepareComposite(doubled, 2), (e: { code?: string }) => e.code === 'REVIEW_CHANGED');
  assert.equal((await prepareComposite(p, 2)).kind, 'child-price');
  console.log('mode-7 step fee cap: ok');
}

// Resume (index created, not priced): the same child-price and first-price steps.
{
  const idx = new Uint8Array(readFileSync('tests/fixtures/layout_v1/composite/two_comp_reuse.bin')), at = getAddressDecoder().decode(idx.subarray(48, 80));
  const { decodeV1CompositeFeed } = await import('../../src/v1/decoders.js');
  const X = await import('../../src/v1/layout/composite.js'), C = await import('../../src/v1/layout/common.js');
  idx[X.ROWS_AT_FIXED + X.ROWS_AT_PER_COMPONENT * 2 + C.ROW_DESCRIPTOR + C.D_MODE] = C.MODE_CHILD_SNAPSHOT;
  const { v1RegistryAccount } = await import('../helpers/staticConnection.js');
  const fixture = JSON.parse(readFileSync('tests/fixtures/v1Refresh/composite_n2.json', 'utf8'));
  accounts.set((await findMimirV1TickerClaimPda(program, 'MYIDX'))[0], claimOf(at)); accounts.set(at, idx);
  accounts.set((await findMimirV1AdminConfigPda(program))[0], Buffer.from(fixture.accounts[(await findMimirV1AdminConfigPda(fixture.programId))[0]].data, 'base64'));
  accounts.set((await findMimirV1RegistryPda(program))[0], Buffer.from(v1RegistryAccount(7).data, 'base64'));
  priced = false;
  const resume = await planComposite({ ...args, payer: decodeV1CompositeFeed(idx, at).config.creator });
  assert.deepEqual([resume.feed, resume.steps.map((s) => s.kind), resume.prompts, resume.maxRefreshFeeLamports], [at, ['child-price', 'first-price'], 2, 14n]);
  accounts.delete((await findMimirV1TickerClaimPda(program, 'MYIDX'))[0]); accounts.delete(at); priced = true;
  console.log('mode-7 resume: ok');
}

// The journey judges the components (v1-create): its refusal reaches the plan and each paid step with its components and retry, words unchanged.
for (const retry of [undefined, 'now'] as const) {
  const words = `AAA: its confidence 1001 bps is above the index limit 1000 bps, so MYIDX would get no first price. Choose other components. Nothing was sent.`;
  verdict = { refused: new UnpriceableFeedError(words, { components: [feeds.AAA!], ...(retry ? { retry } : {}) }) }; methods.length = 0;
  const p = await planComposite(args).catch((e) => e);
  assert.deepEqual([p.code, p.retry, p.message, p.components], ['UNPRICEABLE', retry ?? 'never', words, [feeds.AAA]]);
  assert.ok(!methods.includes('sendTransaction'));
}
verdict = {};
console.log('mode-7 component refusal mapped with its components: ok');

// A child-price step that fails in simulation names its component by address.
{
  const p = await planComposite(args);
  simErr = { InstructionError: [1, { Custom: 15 }] };
  const e = await prepareComposite(p, 2).catch((x) => x);
  assert.deepEqual([e.code, e.retry, e.components, /its component \S+ fails \(StaleSourceActivity\)/.test(e.message)], ['UNPRICEABLE', 'now', [feeds.AAA], true]);
  simErr = null;
  console.log('mode-7 child-price failure names its component: ok');
}

// A payer without SOL when the plan is made: the plan says so (`unchecked`, a warning); any other missing verdict is a warning only. Still
// unfunded, a paid step fails on its own funding; once funded, each paid step is built from the journey's latest verdict.
{
  verdict = { unchecked: 'MYIDX: its payer has no SOL to simulate it' };
  const p = await planComposite(args);
  verdict = { unchecked: 'AAA: its refresh is too large to simulate' };
  const blind = await planComposite(args);
  const warned = (x: { warnings: string[] }, why: string) => x.warnings.includes(`first price not checked before payment: ${why}`);
  assert.deepEqual([p.unchecked, warned(p, 'MYIDX: its payer has no SOL to simulate it'), blind.unchecked, warned(blind, 'AAA: its refresh is too large to simulate'), p.steps.slice(0, 2).map((s) => s.kind)],
    ['MYIDX: its payer has no SOL to simulate it', true, undefined, true, ['buy-cola', 'create']]);
  simErr = 'AccountNotFound';
  await assert.rejects(prepareComposite(p, 0), (e: { code?: string }) => e.code === 'INSUFFICIENT_SOL');
  simErr = null; verdict = {};
  assert.equal((await prepareComposite(p, 0)).kind, 'buy-cola');
  const { compileMimirBetaTransactionV1 } = await import('../../src/beta/transactionV1.js');
  rootStep = { transaction: await compileMimirBetaTransactionV1({ feePayer: payer as Address, recentBlockhash: '11111111111111111111111111111111', lastValidBlockHeight: 99n,
    instructions: [{ programAddress: program, accounts: [{ address: payer as Address, isSigner: true, isWritable: true }], data: Uint8Array.of(1) }] }),
    review: { simulation: { contextSlot: 1n, unitsConsumed: 1n }, expectedWrites: [] }, reviewHash: 'r' };
  assert.equal((await prepareComposite(p, 1)).kind, 'create');
  verdict = { refused: new UnpriceableFeedError('BBB: pool paused, so MYIDX would get no first price. Choose other components. Nothing was sent.', { components: [feeds.BBB!] }) };
  const e = await prepareComposite(p, 1).catch((x) => x);
  assert.deepEqual([e.code, e.components], ['UNPRICEABLE', [feeds.BBB]]);
  rootStep = null; verdict = {};
}
console.log('mode-7 paid steps built from the latest verdict: ok');

// runPlan: a child-price step lands at `confirmed` (the index must follow within K slots), every other step at `finalized`.
{
  const { runPlan, keyPairSigner } = await import('../../src/create/facade.js');
  const { compileMimirBetaTransactionV1 } = await import('../../src/beta/transactionV1.js');
  const { createKeyPairFromPrivateKeyBytes, getAddressFromPublicKey } = await import('@solana/kit');
  const pair = await createKeyPairFromPrivateKeyBytes(new Uint8Array(32).fill(4)), signer = await getAddressFromPublicKey(pair.publicKey);
  const tx = (tag: number) => compileMimirBetaTransactionV1({ feePayer: signer, recentBlockhash: '11111111111111111111111111111111', lastValidBlockHeight: 9n,
    instructions: [{ programAddress: 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr' as Address, accounts: [{ address: signer, isSigner: true, isWritable: true }], data: Uint8Array.of(tag) }] });
  const txs = [await tx(1), await tx(2)], polls = new Map<string, number>(), landedAt: string[] = [];
  let last = '';
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => { const { id, method, params } = JSON.parse(init.body);
    let value: unknown = null;
    if (method === 'simulateTransaction') value = { err: null, logs: [] };
    else if (method === 'getSignatureStatuses') {
      const n = (polls.get(params[0][0]) ?? 0) + 1; polls.set(params[0][0], n);
      last = n === 1 ? 'confirmed' : 'finalized';
      value = [{ slot: 5, confirmations: null, err: null, confirmationStatus: last }];
    }
    return Response.json({ jsonrpc: '2.0', id, result: method === 'sendTransaction' ? params[0].slice(0, 8) : method === 'getSlot' || method === 'getBlockHeight' ? 1 : { context: { slot: 5 }, value } }); }) as never;
  const steps = [{ kind: 'child-price', costLamports: 1n }, { kind: 'first-price', costLamports: 1n }];
  const r = await runPlan({ feed: signer, args: { payer: signer, rpc: 'http://127.0.0.1:1' }, steps } as never,
    async (_p, index) => ({ kind: steps[index]!.kind, index, transaction: txs[index]!, review: {} as never }) as never,
    { sign: await keyPairSigner(pair), rebroadcastMs: 60_000, onStep: (e) => { if (e.state === 'confirmed' || e.state === 'finalized') landedAt.push(`${e.kind}:${e.state}:${last}`); } }, ['createComposite', 'planComposite']);
  assert.deepEqual([r.signatures.map((s) => s.kind), landedAt], [['child-price', 'first-price'], ['child-price:confirmed:confirmed', 'first-price:finalized:finalized']]);
  console.log('mode-7 child-price awaited at confirmed, others at finalized: ok');
}
