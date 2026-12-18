import { readFileSync, writeFileSync } from 'node:fs';
import { getAddressDecoder, getAddressEncoder, type Address } from '@solana/kit';
import { expect, it, vi } from './vitest.js';
import * as V1 from '../../src/v1/index.js';
import { decodeMimirBetaCaptureCandidate, MIMIR_BETA_SPL_TOKEN_PROGRAM_ID } from '../../src/beta/capture.js';
import { MIMIR_BETA_SYSTEM_PROGRAM_ID } from '../../src/beta/deployment.js';
import type { MimirBetaEligiblePool } from '../../src/beta/discovery.js';
import * as BetaReview from '../../src/beta/review.js';
const { createDraftHash } = BetaReview;
import { MimirBetaError as BetaError } from '../../src/beta/errors.js';
import { mock } from 'node:test';
import { prepareReview as tightReview } from '../../src/create/review.js';
import * as Definition from '../../src/v1/definition.js';
import * as Decoders from '../../src/v1/decoders.js';
import * as K from '../../src/v1/layout/classic.js';
import * as Reconciliation from '../../src/beta/reconciliation.js';
import { fixtureAddress, makeBetaCaptureFixture } from '../fixtures/betaCaptureFixtures.js';
import { withReadyNativeHistory } from '../fixtures/nativeReadyHistory.js';
import { SolCreationContext } from '../../src/create/creation-context.js';
import { USDC_QUOTE_MINT } from '../../src/create/helpers.js';
import { MEDIA_MEMO_PROGRAM } from '../../src/create/helpers.js';
import { ADMIN_CONFIG_OFFSETS } from '../../src/constants.js';
import { firstPriceComposite, firstPriceFeed, freshFirstPrice, MAINNET_RING, ringWith, slotSamples } from './first-price-sim.js';

const seen = { classic: [] as { recipes?: unknown; temporalMode?: unknown }[], composite: undefined as ((data: Uint8Array) => unknown) | undefined, rows: undefined as number | undefined };
let next = 1;
const vectorOpts: ({ dlmmOptionalNeighbours?: boolean } | undefined)[] = [];
const rowVectors = async (rows: readonly { descriptor: { externalWidth: number } }[], _m?: unknown, o?: { dlmmOptionalNeighbours?: boolean }) => (vectorOpts.push(o),
  rows.map((r) => Array.from({ length: r.descriptor.externalWidth }, () => {
    const b = new Uint8Array(32); new DataView(b.buffer).setUint32(0, next++); b[31] = 9; return getAddressDecoder().decode(b); })));
/** The app spied on its `beta` module; here the moved code's review and receipt-chain imports delegate to this object. */
const review = { ...Reconciliation, ...BetaReview, prepareReview: tightReview };
type AnyFn = (...a: any[]) => any;
mock.module(new URL('../../src/beta/review.ts', import.meta.url).href, { namedExports: { ...BetaReview,
  authenticateMimirBetaReviewedStep: (...a: unknown[]) => (review.authenticateMimirBetaReviewedStep as AnyFn)(...a) } });
mock.module(new URL('../../src/create/review.ts', import.meta.url).href, { namedExports: { prepareReview: (...a: unknown[]) => (review.prepareReview as AnyFn)(...a) } });
mock.module(new URL('../../src/beta/reconciliation.ts', import.meta.url).href, { namedExports: { ...Reconciliation,
  observeMimirBetaReceiptChain: (...a: unknown[]) => (review.observeMimirBetaReceiptChain as AnyFn)(...a), observeMimirBetaReceipt: (...a: unknown[]) => (review.observeMimirBetaReceipt as AnyFn)(...a) } });
mock.module(new URL('../../src/v1/definition.ts', import.meta.url).href, { namedExports: { ...Definition, prepareMimirV1ClassicCreation: (...args: Parameters<typeof Definition.prepareMimirV1ClassicCreation>) => {
  seen.classic.push(args[1] as never); return Definition.prepareMimirV1ClassicCreation(...args); } } });
mock.module(new URL('../../src/v1/decoders.ts', import.meta.url).href, { namedExports: { ...Decoders,
  decodeV1CompositeFeed: (...args: Parameters<typeof Decoders.decodeV1CompositeFeed>) => seen.composite ? seen.composite(args[0]) as never : Decoders.decodeV1CompositeFeed(...args),
  decodeV1ClassicFeed: (...args: Parameters<typeof Decoders.decodeV1ClassicFeed>) => { const f = Decoders.decodeV1ClassicFeed(...args); return seen.rows ? { ...f, header: { ...f.header, n: seen.rows } } : f; } } });
const { compositeFit, draftV1Classic, draftV1Composite, prepareV1CompositeFeed, prepareV1CompositeFeedJourney, prepareV1SimpleFeed } = await import('../../src/create/v1-create.js');

const addr = (byte: number): Address => getAddressDecoder().decode(Uint8Array.from({ length: 32 }, () => byte));
const TOKEN = MIMIR_BETA_SPL_TOKEN_PROGRAM_ID as Address;
const programId = V1.MIMIR_V1_MAINNET_PROGRAM_ID as Address, payer = addr(50), cola = addr(51);
const policy = { profile: 0, riskTier: 1, priceExponent: -8, maxDispersionBps: 100, maxSourceActivityAgeSlots: 150, minCoverageRatioBps: 10_000,
  maxConfidenceBps: 500, maxSnapshotAgeSlots: 150, anchorPolicyHash: new Uint8Array(32).fill(7), nativeExceptionHash: new Uint8Array(32).fill(8) };
type Acc = { owner: Address; executable: boolean; data: Uint8Array };
const mint = (decimals: number): Acc => { const d = new Uint8Array(82); d[44] = decimals; d[45] = 1; return { owner: TOKEN, executable: false, data: d }; };

async function chain(store: Map<Address, Acc>) {
  const [admin] = await V1.findMimirV1AdminConfigPda(programId), [registry] = await V1.findMimirV1RegistryPda(programId);
  const a = new Uint8Array(192), av = new DataView(a.buffer);
  a.set(new TextEncoder().encode('MIMIRCFG')); av.setUint16(8, 1, true); av.setUint16(10, 192, true); a[12] = 1; a[13] = 255;
  a.fill(1, 16, 48); a.set(new Uint8Array(32).fill(51), 48); av.setBigUint64(80, 1_000n, true); a[88] = 1; a[89] = 3;
  a.set([150, 30, 5, 2], 116); a.fill(2, 120, 152); av.setBigUint64(152, 1n, true); a.fill(3, 160, 192);
  const r = new Uint8Array(128), rv = new DataView(r.buffer);
  r.set(new TextEncoder().encode('MIMIRREG')); rv.setUint16(10, 128, true); r.fill(4, 16, 48); rv.setBigUint64(96, 3n, true);
  store.set(admin, { owner: programId, executable: false, data: a }); store.set(registry, { owner: programId, executable: false, data: r });
  store.set(cola, mint(6));
  const clockId = 'SysvarC1ock11111111111111111111111111111111' as Address, clock = store.get(clockId)?.data.slice() ?? new Uint8Array(40);
  if (!store.has(clockId)) new DataView(clock.buffer).setBigInt64(32, 20n, true);
  new DataView(clock.buffer).setBigUint64(0, 9n, true);
  store.set(clockId, { owner: 'Sysvar1111111111111111111111111111111111111' as Address, executable: false, data: clock });
  const info = (x: Address) => { const v = store.get(x); return v ? { owner: v.owner, executable: v.executable, lamports: 1n, rentEpoch: 0n,
    space: BigInt(v.data.length), data: [Buffer.from(v.data).toString('base64'), 'base64'] } : null; };
  const ctx = { context: { slot: 9n } };
  return { getSlot: () => ({ send: async () => 9n }), getRecentPerformanceSamples: slotSamples, simulateTransaction: freshFirstPrice, getAccountInfo: (x: Address) => ({ send: async () => ({ ...ctx, value: info(x) }) }),
    getMultipleAccounts: (xs: readonly Address[]) => ({ send: async () => ({ ...ctx, value: xs.map(info) }) }) };
}
const deps = (rpc: object) => ({ deployment: { mimirProgramId: programId, cluster: 'localnet', mplCoreProgramId: V1.MIMIR_V1_MPL_CORE_PROGRAM_ID }, rpc, rpcUrl: 'http://127.0.0.1:8899', rowVectors }) as never;

it('V1 Classic draft is the SDK CREATE_CLASSIC for a captured pool', async () => {
  const fixture = await makeBetaCaptureFixture('raydium-clmm', { seed: 11 });
  const c = await decodeMimirBetaCaptureCandidate(fixture.input);
  const pool = { eligibility: 'eligible', family: 'raydium-clmm', programId: c.programId, pool: c.pool, descriptorId: c.descriptorId,
    descriptorHash: c.descriptorHash, readPlan: fixture.input.expectedPlan, canonicalMint0: c.canonicalMint0, canonicalMint1: c.canonicalMint1,
    canonicalPairKey: c.canonicalPairKey, direction: 'quote-per-base', baseMint: c.baseMint, quoteMint: c.quoteMint, baseVault: c.baseVault,
    quoteVault: c.quoteVault, adapterVersion: c.adapterVersion, token2022Mint: c.token2022Mint, token2022PolicyHash: c.token2022PolicyHash,
    minLiquidityNative: 1n, minDepthTo50BpsNative: 1_000n, observedSlot: 1n, validThroughSlot: 2n, evidenceHash: 'a'.repeat(64), creation: fixture.creation } as MimirBetaEligiblePool;
  const store = new Map<Address, Acc>(fixture.fixtureAccounts.map((x) => [x.address, x]));
  if (!store.has(c.baseMint)) store.set(c.baseMint, mint(9));
  if (!store.has(c.quoteMint)) store.set(c.quoteMint, mint(6));
  const rpc = await chain(store);
  const d = await draftV1Classic(deps(rpc), { authority: payer, ticker: 'SOLX', baseMint: c.baseMint, quoteMint: c.quoteMint, pools: [pool], policy } as never);
  expect(vectorOpts.at(-1)?.dlmmOptionalNeighbours).toBe(undefined);
  const sdk = await V1.prepareMimirV1ClassicCreation(rpc as never, { programId, payer, ticker: 'SOLX', baseMint: c.baseMint, quoteMint: c.quoteMint,
    pools: [pool], policy: d.v1.policy, variant: 'new', cluster: 'localnet' });
  expect(d.core).toHaveLength(1);
  expect(d.core[0]!.data[0]).toBe(93);
  expect([...d.core[0]!.data]).toEqual([...sdk.plan.instructions[0]!.data]);
  expect(d.v1.definition.variant).toBe(1);
  expect(d.v1.feed).toBe((await V1.findMimirV1ClassicFeedPda(programId, d.v1.feedId))[0]);
  expect(d.core[0]!.accounts.filter((m) => m.isSigner).map((m) => m.address)).toEqual([payer]);
  expect(d.specs.map((s) => s.address)).toContain(d.v1.feed);
  await classicAt(store, 'reference_usdc_cpmm_m0', d.v1.feedId);
  const done = await prepareV1SimpleFeed(deps(rpc), { authority: payer, ticker: 'SOLX', baseMint: c.baseMint, quoteMint: c.quoteMint, pools: [pool],
    policy, variant: 1, receipts: [{ signature: 'sig' }] } as never);
  expect(done.plan.feed).toBe(d.v1.feed);
  expect(done.plan.steps.map((s) => [s.stepId, s.requiredSigners])).toEqual([['classic:activate', [payer]]]);
  expect(done.reconciliation.action).toBe('complete');
  expect(done.next).toBeNull();
  const fundingContext = new SolCreationContext();
  fundingContext.creditValidThroughSlot = 8n;
  const [admin] = await V1.findMimirV1AdminConfigPda(programId);
  store.delete(admin); // Terminal completion has no current-admin pricing dependency.
  const restored = await prepareV1SimpleFeed(deps(rpc), { authority: payer, ticker: 'SOLX', baseMint: c.baseMint, quoteMint: c.quoteMint,
    pools: [pool], policy, variant: 1, receipts: [{ signature: 'sig' }], landedSlot: 9n, fundingContext } as never);
  expect(restored.reconciliation.action).toBe('complete');
  expect(fundingContext.slot).toBe(9n);
  expect(() => fundingContext.assertTerms()).toThrow();
});

it('V1 composite draft is one CREATE_COMPOSITE over existing V1 Classics', async () => {
  const data = new Uint8Array(readFileSync('tests/fixtures/layout_v1/classic/reference_usdc_cpmm_m0.bin'));
  const store = new Map<Address, Acc>();
  const ids = [addr(60), addr(61)];
  for (const id of ids) {
    const [feed] = await V1.findMimirV1ClassicFeedPda(programId, id), bytes = data.slice();
    bytes.set(getAddressEncoder().encode(feed), 48);
    bytes.set(getAddressEncoder().encode(id), 16);
    store.set(feed, { owner: programId, executable: false, data: bytes });
  }
  const rpc = await chain(store);
  const d = await draftV1Composite(deps(rpc), { authority: payer, ticker: 'PAIR', quoteMint: USDC_QUOTE_MINT,
    displayName: '', policy: { priceExponent: -8, maxSnapshotAgeSlots: 150, maxComponentSnapshotAgeSlots: 150, maxComponentConfidenceBps: 500,
      maxComponentDispersionBps: 100 }, components: ids.map((feedId) => ({ feedId, quantityX64: 1n << 64n })) } as never);
  const ix = d.core.at(-1)!;
  expect(ix.data[0]).toBe(95);
  expect(d.metas).toHaveLength(2);
  for (const m of d.metas) {
    expect(ix.accounts.map((a) => a.address)).toContain(m.feed);
    if ('ownerDestination' in m) expect(ix.accounts.map((a) => a.address)).toContain(m.ownerDestination);
  }
  expect(d.metas.every((m) => !('ownerDestination' in m) || m.ownerDestination !== payer)).toBe(true);
  expect(ix.accounts.filter((m) => m.isSigner).map((m) => m.address)).toEqual([payer]);
  expect(ix.data[4]).toBe(0);
  expect([ix.data[20], ix.data[21]]).toEqual([0, 4]);
  // I6: CREATE_COMPOSITE + its first tag87 must simulate Fresh; a degraded first price is refused before any approval.
  expect(d.tolerance).toBe(`Tolerance: spread ${d.policy.maxComponentDispersionBps / 100}% · confidence ${d.policy.maxComponentConfidenceBps / 100}%.`);
  const simulate = await d.gate();
  await expect(simulate()).resolves.toMatchObject({ instruction: { data: expect.any(Uint8Array) }, rows: 2 });
  const degraded = firstPriceComposite(d.composite);
  degraded[104] = 1; degraded[319] = 2; new DataView(degraded.buffer).setUint16(314, 4, true);
  (rpc as { simulateTransaction: unknown }).simulateTransaction = () => ({ send: async () => ({ context: { slot: 9n },
    value: { err: null, accounts: [{ data: [Buffer.from(degraded).toString('base64'), 'base64'] }] } }) });
  await expect(simulate()).rejects.toThrow('PAIR: its first price would not be fresh (transfer hook active). Choose other components. Nothing was sent.');
  degraded[318] = 2;
  await expect(simulate()).rejects.toThrow(/^Component 2: transfer hook active\. Choose other components\. Nothing was sent\.$|^\S+: transfer hook active\. Choose other components/);
});

it('a transferred child beside a mode-7 child is accepted: its Core asset owner is the fee destination, also when it aliases another account', async () => {
  const data = new Uint8Array(readFileSync('tests/fixtures/layout_v1/classic/reference_usdc_cpmm_m0.bin'));
  const store = new Map<Address, Acc>();
  const ids = [addr(62), addr(63)], feeds: Address[] = [];
  for (const id of ids) {
    const [feed] = await V1.findMimirV1ClassicFeedPda(programId, id), bytes = data.slice();
    bytes.set(getAddressEncoder().encode(feed), 48);
    bytes.set(getAddressEncoder().encode(id), 16);
    store.set(feed, { owner: programId, executable: false, data: bytes }); feeds.push(feed);
  }
  const rpc = await chain(store);
  await asTreasury(store);
  const [treasury] = await V1.findMimirV1TreasuryPda(programId), asset = V1.decodeV1ClassicFeed(data).owner.identityAsset!;
  const core = (owner: Address) => { const d = new Uint8Array(33); d[0] = 1; d.set(getAddressEncoder().encode(owner), 1);
    return { owner: V1.MIMIR_V1_MPL_CORE_PROGRAM_ID as Address, executable: false, data: d }; };
  const args = { authority: payer, ticker: 'PAIR', quoteMint: USDC_QUOTE_MINT, displayName: '', policy: compositePolicy,
    components: ids.map((feedId) => ({ feedId, quantityX64: 1n << 64n })) };
  seen.rows = 2;
  try {
    // Both children share one Core asset: one destination for two components, then the protocol treasury as that destination.
    for (const destination of [addr(64), treasury]) {
      store.set(asset, core(destination));
      const d = await draftV1Composite(deps(rpc), args as never);
      expect(d.mode7).toBe(true);
      expect(d.metas.map((m) => [m.ownerDestination, m.coreAsset])).toEqual([[destination, asset], [destination, asset]]);
      const accounts = d.core.at(-1)!.accounts;
      expect(accounts.filter((m) => m.address === destination).every((m) => m.isWritable)).toBe(true);
      expect(accounts.filter((m) => m.address === asset)).toHaveLength(2);
    }
    // The low-level planner keeps its refusal of transferred children.
    await expect(V1.planMimirV1Mode7CompositeCreation({ programId, payer, ticker: 'PAIR', quoteMint: USDC_QUOTE_MINT, priceExponent: -8,
      read: async (a) => store.get(a)?.data ?? null, children: feeds.map((feed) => ({ feed, quantityX64: 1n << 64n })) }))
      .rejects.toThrow('owner-transferred children are not supported in a mode-7 index');
  } finally { seen.rows = undefined; }
});

it('a snapshot child the index cannot read is refused by name before any pool is read', async () => {
  const data = new Uint8Array(readFileSync('tests/fixtures/layout_v1/classic/reference_usdc_cpmm_m0.bin'));
  const store = new Map<Address, Acc>(), ids = [addr(62), addr(63)], feeds: Address[] = [];
  for (const id of ids) {
    const [feed] = await V1.findMimirV1ClassicFeedPda(programId, id), bytes = data.slice();
    bytes.set(getAddressEncoder().encode(feed), 48);
    bytes.set(getAddressEncoder().encode(id), 16);
    store.set(feed, { owner: programId, executable: false, data: bytes }); feeds.push(feed);
  }
  const rpc = await chain(store), gma = rpc.getMultipleAccounts, asked: Address[] = [];
  rpc.getMultipleAccounts = (xs: readonly Address[]) => { asked.push(...xs); return gma(xs); };
  seen.rows = 2;
  const error = await draftV1Composite(deps(rpc), { authority: payer, ticker: 'PAIR', quoteMint: SOL, displayName: '', policy: compositePolicy,
    components: ids.map((feedId) => ({ feedId, quantityX64: 1n << 64n })) } as never).then(() => null, (e: Error) => e).finally(() => { seen.rows = undefined; });
  expect(feeds.some((feed) => error?.message.includes(`${feed} cannot be read through its published price: it publishes in ${USDC_QUOTE_MINT}, not the index quote ${SOL}`))).toBe(true);
  expect(asked).not.toContain(cola);
  const named = (error as BetaError | null)?.details?.components ?? [];
  expect([(error as BetaError | null)?.code, named.length, feeds.includes(named[0] as Address), !!error?.message.includes(`${named[0]} cannot be read`)])
    .toEqual(['COMPOSITE_CHILD_MULTI_ROW', 1, true, true]);
  // A legacy source-flag-2 child is refused with its address too.
  const sealed = store.get(feeds[1]!)!.data.slice(), src = Decoders.decodeV1ClassicFeed(sealed, feeds[1]!).rows[0]!.source;
  new DataView(sealed.buffer).setUint32(Buffer.from(sealed).indexOf(Buffer.from(src)) + K.SRC_OFFSET_FLAGS, 2, true);
  store.set(feeds[1]!, { ...store.get(feeds[1]!)!, data: sealed });
  const legacy = await draftV1Composite(deps(rpc), { authority: payer, ticker: 'PAIR', quoteMint: USDC_QUOTE_MINT, displayName: '', policy: compositePolicy,
    components: ids.map((feedId) => ({ feedId, quantityX64: 1n << 64n })) } as never).then(() => null, (e: BetaError) => e);
  expect([legacy?.code, legacy?.details?.components, legacy?.message.includes('legacy source-flag-2')]).toEqual(['INVALID_ARGUMENT', [feeds[1]], true]);
});

const SOL = 'So11111111111111111111111111111111111111112' as Address;
const compositePolicy = { priceExponent: -8, maxSnapshotAgeSlots: 150, maxComponentSnapshotAgeSlots: 150, maxComponentConfidenceBps: 500, maxComponentDispersionBps: 100 };

it('a journey that prepares its index returns the index first-price verdict, from one simulation, with or without funding', async () => {
  const data = new Uint8Array(readFileSync('tests/fixtures/layout_v1/classic/reference_usdc_cpmm_m0.bin'));
  const store = new Map<Address, Acc>(), ids = [addr(60), addr(61)], feeds: Address[] = [];
  for (const id of ids) {
    const [feed] = await V1.findMimirV1ClassicFeedPda(programId, id), bytes = data.slice();
    bytes.set(getAddressEncoder().encode(feed), 48); bytes.set(getAddressEncoder().encode(id), 16);
    store.set(feed, { owner: programId, executable: false, data: bytes }); feeds.push(feed);
  }
  const rpc = await chain(store);
  await asTreasury(store);
  const [ata] = await V1.findMimirV1AssociatedTokenAddress(payer, cola), funded = new Uint8Array(165);
  funded.set(getAddressEncoder().encode(cola)); funded.set(getAddressEncoder().encode(payer), 32); new DataView(funded.buffer).setBigUint64(64, 10n ** 15n, true); funded[108] = 1;
  store.set(ata, { owner: TOKEN, executable: false, data: funded });
  // The index's own simulation returns no account; each component's is Fresh.
  let index = 0;
  rpc.simulateTransaction = ((w: string, c?: { accounts?: { addresses: readonly Address[] } }) => {
    const at = c?.accounts?.addresses[0];
    if (!at || feeds.includes(at)) return freshFirstPrice(w, c);
    index++;
    return { send: async () => ({ context: { slot: 9n }, value: { err: null, logs: [], accounts: [null] } }) };
  }) as never;
  const spy = vi.spyOn(review, 'prepareReview').mockImplementation(async (a) => ({ step: a.step, review: { simulation: { contextSlot: 9n } },
    transaction: { serializedTransaction: new Uint8Array(900), packet: { accountCount: 20, instructionCount: 1, signatureCount: 1 } } }) as never);
  const input = { authority: payer, ticker: 'PAIR', quoteMint: USDC_QUOTE_MINT, displayName: '', policy: compositePolicy, identity: { asset: addr(70), agentUri: '' },
    creatorCollateralTokenAccount: ata, components: await Promise.all(ids.map(async (feedId) => ({ feedId, sourceConfig: (await V1.findMimirV1SourceConfigAddress(programId, feedId, 0))[0], quantityX64: 1n << 64n }))) };
  const run = async (extra: object) => {
    index = 0;
    const j = await prepareV1CompositeFeedJourney(deps(rpc), { input: { ...input, ...extra } } as never, rpc as never);
    return [j.next?.operationId, j.unchecked, index];
  };
  try {
    const none = 'PAIR: its simulation returned no account';
    expect([await run({}), await run({ allowCollateralFunding: true })]).toEqual([['root', none, 1], ['root', none, 1]]);
  } finally { spy.mockRestore(); }
});

it('composite CREATE carries the media memo: the real review simulates [memo, 95, 87] in one wire', async () => {
  const data = new Uint8Array(readFileSync('tests/fixtures/layout_v1/classic/reference_usdc_cpmm_m0.bin'));
  const store = new Map<Address, Acc>();
  const ids = [addr(60), addr(61)];
  for (const id of ids) {
    const [feed] = await V1.findMimirV1ClassicFeedPda(programId, id), bytes = data.slice();
    bytes.set(getAddressEncoder().encode(feed), 48);
    bytes.set(getAddressEncoder().encode(id), 16);
    store.set(feed, { owner: programId, executable: false, data: bytes });
  }
  const rpc = { ...await chain(store), getLatestBlockhash: () => ({ send: async () => ({ context: { slot: 9n }, value: { blockhash: '11111111111111111111111111111111', lastValidBlockHeight: 99n } }) }) };
  const [admin] = await V1.findMimirV1AdminConfigPda(programId), [treasury] = await V1.findMimirV1TreasuryPda(programId);
  store.get(admin)!.data.set(getAddressEncoder().encode(treasury), 120);
  const [ata] = await V1.findMimirV1AssociatedTokenAddress(payer, cola), funded = new Uint8Array(165);
  funded.set(getAddressEncoder().encode(cola)); funded.set(getAddressEncoder().encode(payer), 32); new DataView(funded.buffer).setBigUint64(64, 10n ** 15n, true); funded[108] = 1;
  store.set(ata, { owner: TOKEN, executable: false, data: funded });
  const sha = 'cd'.repeat(32), stop = new Error('simulated');
  let wire: Uint8Array | undefined;
  const gate = rpc.simulateTransaction as (w: string, o: unknown) => { send: () => Promise<unknown> };
  rpc.simulateTransaction = ((w: string, o: unknown) => Buffer.from(w, 'base64').includes(Buffer.from('mimir-media:v1:'))
    ? { send: async () => { wire = Buffer.from(w, 'base64'); throw stop; } } : gate(w, o)) as never;
  const calls: Parameters<typeof review.prepareReview>[0][] = [];
  const spy = vi.spyOn(review, 'prepareReview').mockImplementation(async (a) => { calls.push(a); return tightReview(a); });
  const input = { authority: payer, ticker: 'PAIR', quoteMint: USDC_QUOTE_MINT, displayName: '', policy: compositePolicy,
    components: ids.map((feedId) => ({ feedId, quantityX64: 1n << 64n })), mediaMemoSha: sha };
  await expect(prepareV1CompositeFeed(deps(rpc), input as never).finally(() => spy.mockRestore())).rejects.toBe(stop);
  // The real review passed its prefix guard and simulates one wire: memo, then CREATE_COMPOSITE (95), then the first price (87).
  const [a] = calls, at = (data: Uint8Array) => Buffer.from(wire!).indexOf(Buffer.from(data));
  const memo = a!.callerPrefix!.instructions[0]!, create = a!.instructions.at(-1)!, first = a!.firstPrice!.instructions[0]!;
  expect([calls.length, memo.programAddress, create.data[0], first.data[0]]).toEqual([1, MEDIA_MEMO_PROGRAM, 95, 87]);
  expect(0 <= at(memo.data) && at(memo.data) < at(create.data) && at(create.data) < at(first.data)).toBe(true);
  const burn = a!.specs.find((s) => s.kind === 'spl-token-burn-checked') as { outerInstructionIndex: number } | undefined;
  if (burn) expect(a!.instructions[burn.outerInstructionIndex]!.data[0]).toBe(95);
});
/** A fixture Classic re-addressed under `feedId`; with `base`, re-based (feed image @48) as a CLMM mode-2 converter row. */
async function classicAt(store: Map<Address, Acc>, file: string, feedId: Address, base?: Address) {
  const bytes = new Uint8Array(readFileSync(`tests/fixtures/layout_v1/classic/${file}.bin`));
  const [feed] = await V1.findMimirV1ClassicFeedPda(programId, feedId);
  bytes.set(getAddressEncoder().encode(feed), 48);
  bytes.set(getAddressEncoder().encode(feedId), 16);
  if (base) {
    const image = V1.decodeV1ClassicFeed(bytes).definition.feedImage;
    const at = bytes.findIndex((_, i) => image.every((b, j) => bytes[i + j] === b));
    bytes.set(getAddressEncoder().encode(base), at + 48);
    const d = V1.V1Layout.CLASSIC_ROWS + V1.V1Layout.ROW_DESCRIPTOR;
    bytes[d + V1.V1Layout.D_MODE] = 2; bytes[d + V1.V1Layout.D_ADAPTER_TYPE] = 1; bytes[d + V1.V1Layout.D_ADAPTER_VERSION] = 0;
  }
  store.set(feed, { owner: programId, executable: false, data: bytes });
  return feed;
}

it('V1 composite with a SOL-quoted child carries s >= 1, the SOL feed meta and the exact length; the SOL feed may be a component', async () => {
  const store = new Map<Address, Acc>();
  const solId = await V1.deriveMimirV1ClassicFeedId(SOL, USDC_QUOTE_MINT, 0);
  const solFeed = await classicAt(store, 'reference_usdc_cpmm_m0', solId, SOL);
  expect(solFeed).toBe((await V1.findMimirV1SolFeedPda(programId, USDC_QUOTE_MINT))[0]);
  await classicAt(store, 'sol_quoted_cpmm_m0', addr(62));
  const solSource = V1.decodeV1ClassicFeed(store.get(solFeed)!.data, solFeed).rows[0]!.source, clmmPool = new Uint8Array(237);
  new DataView(clmmPool.buffer).setUint16(235, 1, true);
  store.set(getAddressDecoder().decode(solSource.subarray(V1.V1Layout.SRC_OFFSET_POOL_OR_MARKET, V1.V1Layout.SRC_OFFSET_POOL_OR_MARKET + 32)),
    { owner: programId, executable: false, data: clmmPool });
  const rpc = await chain(store);
  const d = await draftV1Composite(deps(rpc), { authority: payer, ticker: 'SOLB', quoteMint: USDC_QUOTE_MINT, displayName: '', policy: compositePolicy,
    components: [solId, addr(62)].map((feedId) => ({ feedId, quantityX64: 1n << 64n })) } as never);
  const ix = d.core.at(-1)!;
  expect(ix.data[0]).toBe(95);
  expect(ix.data[4]).toBe(1);
  const decoded = await Promise.all([solId, addr(62)].map(async (id) => { const [f] = await V1.findMimirV1ClassicFeedPda(programId, id);
    return { feed: V1.decodeV1ClassicFeed(store.get(f)!.data, f), quantityX64: 1n << 64n }; }));
  expect(d.feedId).toBe(await V1.deriveMimirV1CompositeFeedIdFromFeeds({ programId, creator: payer, quoteMint: USDC_QUOTE_MINT, priceExponent: -8,
    children: decoded, solFeed: decoded[0]!.feed }));
  expect(ix.accounts.filter((m) => m.address === solFeed).length).toBeGreaterThanOrEqual(2);
  const target = d.specs.find((s) => s.kind === 'account' && s.address === d.composite) as { dataLengthAfter: number };
  expect(target.dataLengthAfter).toBeGreaterThan(0);
});

it('V1 all-new composite journey reviews the first child CREATE_CLASSIC and projects the root', async () => {
  const fixture = await makeBetaCaptureFixture('raydium-clmm', { seed: 12, quoteMint: USDC_QUOTE_MINT });
  const c = await decodeMimirBetaCaptureCandidate(fixture.input);
  const pool = { eligibility: 'eligible', family: 'raydium-clmm', programId: c.programId, pool: c.pool, descriptorId: c.descriptorId,
    descriptorHash: c.descriptorHash, readPlan: fixture.input.expectedPlan, canonicalMint0: c.canonicalMint0, canonicalMint1: c.canonicalMint1,
    canonicalPairKey: c.canonicalPairKey, direction: 'quote-per-base', baseMint: c.baseMint, quoteMint: c.quoteMint, baseVault: c.baseVault,
    quoteVault: c.quoteVault, adapterVersion: c.adapterVersion, token2022Mint: c.token2022Mint, token2022PolicyHash: c.token2022PolicyHash,
    minLiquidityNative: 1n, minDepthTo50BpsNative: 1_000n, observedSlot: 1n, validThroughSlot: 2n, evidenceHash: 'a'.repeat(64), creation: fixture.creation } as MimirBetaEligiblePool;
  const store = new Map<Address, Acc>(fixture.fixtureAccounts.map((x) => [x.address, x]));
  if (!store.has(c.baseMint)) store.set(c.baseMint, mint(9));
  if (!store.has(c.quoteMint)) store.set(c.quoteMint, mint(6));
  await classicAt(store, 'reference_usdc_cpmm_m0', addr(63));
  withReadyNativeHistory(store, 9n);
  const rpc = await chain(store);
  const identity = { asset: addr(70), agentUri: '' };
  const input = { authority: payer, ticker: 'NEWB', quoteMint: c.quoteMint, displayName: '', policy: compositePolicy, identity,
    creatorCollateralTokenAccount: addr(71), components: [
      { feedId: addr(64), sourceConfig: addr(65), quantityX64: 1n << 64n, createClassic: { baseMint: c.baseMint, ticker: 'KID', pool, policy,
        identity: { asset: addr(72), agentUri: '' } } },
      { feedId: addr(63), sourceConfig: (await V1.findMimirV1SourceConfigAddress(programId, addr(63), 0))[0], quantityX64: 1n << 64n }] };
  const reviewed: unknown[] = [];
  const spy = vi.spyOn(review, 'prepareReview').mockImplementation(async (a) => { reviewed.push(a); return { step: a.step, review: { simulation: { contextSlot: 9n } },
    transaction: { serializedTransaction: new Uint8Array(900), packet: { accountCount: 20, instructionCount: 1, signatureCount: 1 } } } as never; });
  const j = await prepareV1CompositeFeedJourney(deps(rpc), { input } as never, rpc as never);
  spy.mockRestore();
  expect(j.action).toBe('review-next-step');
  expect(j.next?.operationId).toBe('child:0');
  expect((reviewed[0] as { instructions: { data: Uint8Array }[] }).instructions.at(-1)!.data[0]).toBe(93);
  expect(reviewed[0]).not.toHaveProperty('callerPrefix');
  const named: { callerPrefix?: { instructions: { data: Uint8Array }[] } }[] = [];
  const namedSpy = vi.spyOn(review, 'prepareReview').mockImplementation(async (a) => { named.push(a as never); return { step: a.step, review: { simulation: { contextSlot: 9n } },
    transaction: { serializedTransaction: new Uint8Array(900), packet: { accountCount: 20, instructionCount: 1, signatureCount: 1 } } } as never; });
  await prepareV1CompositeFeedJourney(deps(rpc), { input: { ...input, components: [{ ...input.components[0]!, createClassic: { ...input.components[0]!.createClassic!,
    mediaMemoSha: 'ef'.repeat(32) } }, input.components[1]!] } } as never, rpc as never).finally(() => namedSpy.mockRestore());
  expect(new TextDecoder().decode(named[0]!.callerPrefix!.instructions[0]!.data)).toBe(`mimir-media:v1:${'ef'.repeat(32)}`);

  const sha = 'cd'.repeat(32), memoArgs: { callerPrefix?: { instructions: { programAddress: string; accounts: unknown[]; data: Uint8Array }[]; maxAuthorityDebitLamports: bigint } }[] = [];
  const MimirBetaError = BetaError;
  const memoSpy = vi.spyOn(review, 'prepareReview').mockImplementation(async (a) => {
    memoArgs.push(a as never);
    if (a.callerPrefix && memoArgs.length > 1) throw new MimirBetaError('TRANSACTION_TOO_LARGE', 'too large');
    return { step: a.step, review: { simulation: { contextSlot: 9n } } } as never;
  });
  const classicArgs = { authority: payer, ticker: 'MEMOK', baseMint: c.baseMint, quoteMint: c.quoteMint, pools: [pool], policy, identity: { asset: addr(74), agentUri: '' },
    creatorCollateralTokenAccount: addr(71), mediaMemoSha: sha };
  await prepareV1SimpleFeed(deps(rpc), classicArgs as never);
  await prepareV1SimpleFeed(deps(rpc), classicArgs as never).finally(() => memoSpy.mockRestore());
  const prefix = memoArgs[0]!.callerPrefix!;
  expect([prefix.instructions.length, prefix.instructions[0]!.programAddress, prefix.instructions[0]!.accounts.length, prefix.maxAuthorityDebitLamports])
    .toEqual([1, MEDIA_MEMO_PROGRAM, 0, 0n]);
  expect(new TextDecoder().decode(prefix.instructions[0]!.data)).toBe(`mimir-media:v1:${sha}`);
  // The merged review with the memo is too large: today's path runs unchanged, memo first, then without it.
  const merged = (i: number) => !!(memoArgs[i] as { firstPrice?: object }).firstPrice;
  expect([!!memoArgs[1]!.callerPrefix, merged(1), !!memoArgs[2]!.callerPrefix, merged(2), !!memoArgs[3]!.callerPrefix, merged(3)]).toEqual([true, true, true, false, false, false]);
  expect((memoArgs[3] as { instructions: { data: Uint8Array }[] }).instructions.at(-1)!.data[0]).toBe(93);
  expect(j.state.operations.map((o) => o.operationId)).toEqual(['child:0', 'root']);
  expect(j.root?.stepIds).toEqual(['composite:activate']);
  expect(j.packets.map((p) => p.operationId)).toEqual(['child:0', 'root']);
  await expect(prepareV1CompositeFeedJourney(deps(rpc), { input, state: { ...j.state, intentHash: '0'.repeat(64) } } as never, rpc as never))
    .rejects.toThrow('intent changed');
  expect(seen.classic.at(-1)).not.toHaveProperty('recipes');

  const native = { ...input, componentRecipes: ['native-bounded', null], components: [
    { ...input.components[0]!, createClassic: { ...input.components[0]!.createClassic!, temporalMode: 'sampled-interval' } }, input.components[1]!] };
  seen.classic.length = 0;
  const nativeSpy = vi.spyOn(review, 'prepareReview').mockImplementation(async (a) => ({ step: a.step, review: { simulation: { contextSlot: 9n } },
    transaction: { serializedTransaction: new Uint8Array(900), packet: { accountCount: 20, instructionCount: 1, signatureCount: 1 } } }) as never);
  const nj = await prepareV1CompositeFeedJourney(deps(rpc), { input: native } as never, rpc as never);
  nativeSpy.mockRestore();
  expect(seen.classic[0]).toMatchObject({ recipes: ['native-bounded'], temporalMode: 'sampled-interval' });
  expect(nj.intentHash).not.toBe(j.intentHash);
  expect(nj.state.operations[0]!.definitionHash).not.toBe(j.state.operations[0]!.definitionHash);
});

it('V1 composite journey: a finalized child receipt pins its variant and the root is the next CREATE_COMPOSITE', async () => {
  const fixture = await makeBetaCaptureFixture('raydium-clmm', { seed: 13, quoteMint: USDC_QUOTE_MINT });
  const c = await decodeMimirBetaCaptureCandidate(fixture.input);
  const pool = { eligibility: 'eligible', family: 'raydium-clmm', programId: c.programId, pool: c.pool, descriptorId: c.descriptorId,
    descriptorHash: c.descriptorHash, readPlan: fixture.input.expectedPlan, canonicalMint0: c.canonicalMint0, canonicalMint1: c.canonicalMint1,
    canonicalPairKey: c.canonicalPairKey, direction: 'quote-per-base', baseMint: c.baseMint, quoteMint: c.quoteMint, baseVault: c.baseVault,
    quoteVault: c.quoteVault, adapterVersion: c.adapterVersion, token2022Mint: c.token2022Mint, token2022PolicyHash: c.token2022PolicyHash,
    minLiquidityNative: 1n, minDepthTo50BpsNative: 1_000n, observedSlot: 1n, validThroughSlot: 2n, evidenceHash: 'a'.repeat(64), creation: fixture.creation } as MimirBetaEligiblePool;
  const store = new Map<Address, Acc>(fixture.fixtureAccounts.map((x) => [x.address, x]));
  if (!store.has(c.baseMint)) store.set(c.baseMint, mint(9));
  if (!store.has(c.quoteMint)) store.set(c.quoteMint, mint(6));
  const childId = await V1.deriveMimirV1ClassicFeedId(c.baseMint, c.quoteMint, 3);
  await classicAt(store, 'reference_usdc_cpmm_m0', childId);
  await classicAt(store, 'reference_usdc_cpmm_m0', addr(66));
  const rpc = await chain(store);
  const input = { authority: payer, ticker: 'ROOTB', quoteMint: USDC_QUOTE_MINT, displayName: '', policy: compositePolicy, identity: { asset: addr(73), agentUri: '' },
    creatorCollateralTokenAccount: addr(71), components: [
      { feedId: addr(67), sourceConfig: addr(68), quantityX64: 1n << 64n, createClassic: { baseMint: c.baseMint, ticker: 'KIDB', pool, policy,
        identity: { asset: addr(74), agentUri: '' } } },
      { feedId: addr(66), sourceConfig: (await V1.findMimirV1SourceConfigAddress(programId, addr(66), 0))[0], quantityX64: 1n << 64n }] };
  const first = await (async () => {
    const spy = vi.spyOn(review, 'prepareReview');
    const observe = vi.spyOn(review, 'observeMimirBetaReceiptChain').mockResolvedValue([{ state: 'finalized' }] as never);
    const reviewed: { instructions: { data: Uint8Array }[] }[] = [];
    spy.mockImplementation(async (a) => { reviewed.push(a as never); return { step: a.step, review: { simulation: { contextSlot: 9n } },
      transaction: { serializedTransaction: new Uint8Array(900), packet: { accountCount: 20, instructionCount: 1, signatureCount: 1 } } } as never; });
    const state = { schema: 'mimir-beta-composite-journey-state', version: 1, intentHash: '', inputRevision: 0, operations: [
      { operationId: 'child:0', definitionHash: '', identity: input.components[0]!.createClassic!.identity, canonicalDraftJson: (await review.createDraftHash({ variant: 3 })).canonicalDraftJson,
        receipts: [{ signature: 'sig', stepId: 'classic:activate' }] }] };
    const probe = await prepareV1CompositeFeedJourney(deps(rpc), { input } as never, rpc as never);
    const j = await prepareV1CompositeFeedJourney(deps(rpc), { input, state: { ...state, intentHash: probe?.intentHash ?? '' } } as never, rpc as never);
    spy.mockRestore(); observe.mockRestore();
    return { j, reviewed };
  })();
  expect(first.j.next?.operationId).toBe('root');
  expect(first.reviewed.at(-1)!.instructions.at(-1)!.data[0]).toBe(95);
  expect(first.j.root?.feed).toBe(first.j.next?.plan.feed);
});

it('REVIEW activation-fee revisions bind the CREATE_COMPOSITE signed packet', async () => {
  const store = new Map<Address, Acc>();
  const ids = [addr(60), addr(61)];
  for (const id of ids) await classicAt(store, 'reference_usdc_cpmm_m0', id);
  const rpc = await chain(store);
  const args = { authority: payer, ticker: 'PAIR', quoteMint: USDC_QUOTE_MINT, displayName: '',
    policy: compositePolicy, components: ids.map((feedId) => ({ feedId, quantityX64: 1n << 64n })) } as never;
  const revisionOf = (core: readonly { data: Uint8Array }[]) => { const ix = core.find((x) => x.data[0] === 95)!;
    return new DataView(ix.data.buffer, ix.data.byteOffset, ix.data.byteLength).getBigUint64(74, true); };
  const before = await draftV1Composite(deps(rpc), args);
  const [adminKey] = await V1.findMimirV1AdminConfigPda(programId);
  const data = store.get(adminKey)!.data, view = new DataView(data.buffer);
  for (const at of [104, 108, 112]) view.setUint32(at, 100_000_000, true);
  view.setBigUint64(152, 2n, true);
  const after = await draftV1Composite(deps(rpc), args);
  expect(revisionOf(before.core)).toBe(1n);
  expect(revisionOf(after.core)).toBe(2n);
  expect(after.core).not.toEqual(before.core);
  const pricedAdmin = { configRevision: 1n, collateralAmountRaw: 1_000n, tickerTierTenths: [150, 30, 5, 2] };
  expect(revisionOf((await draftV1Composite(deps(rpc), { ...(args as object), pricedAdmin } as never)).core)).toBe(1n);
});

it('APP15-01 CREATE_COMPOSITE signs the priced revision and tariff, never the newer chain revision', async () => {
  const store = new Map<Address, Acc>();
  const ids = [addr(60), addr(61)];
  for (const id of ids) await classicAt(store, 'reference_usdc_cpmm_m0', id);
  const rpc = await chain(store);
  const [adminKey] = await V1.findMimirV1AdminConfigPda(programId);
  const chainAdmin = new DataView(store.get(adminKey)!.data.buffer); // the chain already moved to revision 2 with new fees and tiers
  chainAdmin.setBigUint64(152, 2n, true);
  for (const at of [104, 108, 112]) chainAdmin.setUint32(at, 100_000_000, true);
  chainAdmin.setUint8(118, 50);
  const pricedAdmin = { configRevision: 1n, collateralAmountRaw: 1_000n, tickerTierTenths: [150, 30, 5, 2] };
  const draft = await draftV1Composite(deps(rpc), { authority: payer, ticker: 'PAIR', quoteMint: USDC_QUOTE_MINT, displayName: '',
    policy: compositePolicy, components: ids.map((feedId) => ({ feedId, quantityX64: 1n << 64n })), pricedAdmin } as never);
  const ix = draft.core.find((i) => i.data[0] === 95)!;
  const v = new DataView(ix.data.buffer, ix.data.byteOffset, ix.data.byteLength);
  expect(v.getBigUint64(74, true)).toBe(1n);
  expect(v.getBigUint64(8, true)).toBe(500n);
});

/** Five new child Classics then the root, driven like the store: each `next` is one wallet prompt, its receipt lands (or, once, is dropped). */
async function fiveChildJourney(opts: { drop?: number; replacementReview?: (r: object) => object; landedDefinition?: (c: object) => object; terminalContext?: boolean; rootConfirmed?: boolean } = {}) {
  const store = new Map<Address, Acc>();
  const pools = await Promise.all([31, 32, 33, 34, 35].map(async (seed) => {
    const fixture = await makeBetaCaptureFixture('raydium-clmm', { seed, baseMint: fixtureAddress(seed + 150), quoteMint: USDC_QUOTE_MINT });
    const c = await decodeMimirBetaCaptureCandidate(fixture.input);
    for (const x of fixture.fixtureAccounts) store.set(x.address, x);
    if (!store.has(c.baseMint)) store.set(c.baseMint, mint(9));
    if (!store.has(c.quoteMint)) store.set(c.quoteMint, mint(6));
    return { eligibility: 'eligible', family: 'raydium-clmm', programId: c.programId, pool: c.pool, descriptorId: c.descriptorId,
      descriptorHash: c.descriptorHash, readPlan: fixture.input.expectedPlan, canonicalMint0: c.canonicalMint0, canonicalMint1: c.canonicalMint1,
      canonicalPairKey: c.canonicalPairKey, direction: 'quote-per-base', baseMint: c.baseMint, quoteMint: c.quoteMint, baseVault: c.baseVault,
      quoteVault: c.quoteVault, adapterVersion: c.adapterVersion, token2022Mint: c.token2022Mint, token2022PolicyHash: c.token2022PolicyHash,
      minLiquidityNative: 1n, minDepthTo50BpsNative: 1_000n, observedSlot: 1n, validThroughSlot: 2n, evidenceHash: 'a'.repeat(64), creation: fixture.creation } as MimirBetaEligiblePool;
  }));
  const base = await chain(store), floors: unknown[] = [];
  const rpc = { ...base, getSignatureStatuses: (signatures: string[]) => ({ send: async () => ({ context: { slot: 10001n }, value: signatures.map(signature => opts.rootConfirmed && signature.startsWith('root') ? { slot: 1526n, err: null, confirmationStatus: 'confirmed' } : null) }) }),
    getMultipleAccounts: (xs: readonly Address[], c?: { minContextSlot?: bigint }) => ({ send: async () => { floors.push(c?.minContextSlot);
      const r = await base.getMultipleAccounts(xs).send(); return { ...r, context: { slot: c?.minContextSlot ?? r.context.slot } }; } }) };
  const input = { authority: payer, ticker: 'MAGF', quoteMint: USDC_QUOTE_MINT, displayName: '', policy: compositePolicy, identity: { asset: addr(80), agentUri: '' },
    creatorCollateralTokenAccount: addr(71), components: pools.map((pool, i) => ({ feedId: addr(90 + i), sourceConfig: addr(95 + i),
      quantityX64: BigInt(i + 1) << 60n, createClassic: { baseMint: pool.baseMint, ticker: `KID${'ABCDE'[i]}`, pool, policy, identity: { asset: addr(81 + i), agentUri: '' } } })) };
  const landed = new Map<string, { state: string; observedSlot: bigint }>();
  const observation = (r: { signature: string; stepId: string }) => ({ ...(opts.rootConfirmed && r.signature.startsWith('root') ? { state: 'pending' } : landed.get(r.signature) ?? { state: 'pending' }), signature: r.signature, stepId: r.stepId });
  const spies = [
    vi.spyOn(review, 'prepareReview').mockImplementation(async (a) => ({ step: a.step, review: { cluster: a.plan.cluster, programId: a.plan.programId,
      authority: a.plan.authority, draftHash: a.draftHash, stepId: a.step.stepId, kind: a.target.kind, feedId: a.target.feedId, feed: a.target.feed,
      identityAsset: a.target.identityAsset, ticker: a.target.ticker, instructions: a.instructions, simulation: { contextSlot: 9n } },
      transaction: { serializedTransaction: new Uint8Array(900), packet: { accountCount: 20, instructionCount: 1, signatureCount: 1 } } }) as never),
    vi.spyOn(review, `authenticateMimirBetaReviewedStep`).mockImplementation(async (r) => ({ review: (r as unknown as { review: object }).review }) as never),
    vi.spyOn(review, 'observeMimirBetaReceiptChain').mockImplementation(async ({ receipts }) => { // the SDK's strict same-hash retry guard
      if (receipts[1] && receipts[1].stepIntentHash !== receipts[0]!.stepIntentHash) throw new Error('RECONCILIATION_CONFLICT:receipt chain retry differs from predecessor');
      return receipts.map(observation) as never; }),
    vi.spyOn(review, 'observeMimirBetaReceipt').mockImplementation(async ({ receipt }) => observation(receipt) as never)];
  let state: unknown, j: Awaited<ReturnType<typeof prepareV1CompositeFeedJourney>> | undefined, slot = 1520n;
  const prompts: string[] = [];
  try {
    for (let n = 0; n < 12; n++) {
      j = await prepareV1CompositeFeedJourney(deps(rpc), { input, ...(state ? { state } : {}) } as never, rpc as never);
      if (!j.next) break;
      const { operationId, preparedStep } = j.next, op = j.state.operations.find((o) => o.operationId === operationId)!, prior = op.receipts.at(-1);
      const attempt = op.receipts.length + 1, signature = `${operationId}-${attempt}`;
      const reviewed = (attempt === 2 && opts.replacementReview ? opts.replacementReview(preparedStep.review) : preparedStep.review) as { feedId: Address; feed: Address };
      prompts.push(signature);
      if (operationId === `child:${opts.drop}` && attempt === 1) landed.set(signature, { state: 'expired', observedSlot: 1243n });
      else {
        landed.set(signature, { state: 'finalized', observedSlot: ++slot });
        if (operationId === 'root') {
          store.set(reviewed.feed, { owner: programId, executable: false, data: new Uint8Array(8) });
          const signed = JSON.parse(j.next.canonicalDraftJson) as { feedId: Address; components: { feedId: Address; quantityX64: string }[] };
          const config = { feedId: getAddressEncoder().encode(signed.feedId), creator: payer, priceExponent: -8,
            components: signed.components.map((c) => ({ feedId: getAddressEncoder().encode(c.feedId), quantityX64: BigInt(c.quantityX64) })) };
          seen.composite = () => ({ config: opts.landedDefinition ? opts.landedDefinition(config) : config });
        } else await classicAt(store, 'reference_usdc_cpmm_m0', reviewed.feedId);
      }
      const receipt = { signature, stepId: preparedStep.step.stepId, attempt, retryOfSignature: prior?.signature ?? null,
        stepIntentHash: signature, expectedWritesHash: signature, review: reviewed };
      state = { ...j.state, operations: j.state.operations.map((o) => o.operationId === operationId ? { ...o, receipts: [...o.receipts, receipt] } : o) };
    }
    const fundingContext = new SolCreationContext();
    fundingContext.creditValidThroughSlot = 8n;
    if (opts.terminalContext) {
      const [admin] = await V1.findMimirV1AdminConfigPda(programId);
      store.delete(admin);
    }
    const restored = await prepareV1CompositeFeedJourney(deps(rpc), {
      input: { ...input, ...(opts.terminalContext ? { fundingContext } : {}) }, state
    } as never, rpc as never);
    if (opts.terminalContext) {
      expect(fundingContext.slot).toBeGreaterThanOrEqual(slot);
      expect(() => fundingContext.assertTerms()).toThrow();
    }
    return { j: j!, restored, prompts, floors, slot, state: state as { operations: { operationId: string; receipts: { signature: string }[] }[] } };
  } finally {
    for (const spy of spies) spy.mockRestore();
    seen.composite = undefined;
  }
}

it('V1 five-new-child composite: six finalized operations, six prompts, complete at the root landed slot', async () => {
  const run = await fiveChildJourney();
  expect(run.prompts).toEqual(['child:0-1', 'child:1-1', 'child:2-1', 'child:3-1', 'child:4-1', 'root-1']);
  expect([run.j.action, run.j.next, run.restored.action, run.restored.next]).toEqual(['complete', null, 'complete', null]);
  expect(run.floors).toContain(run.slot);
});

it('MAG5 recovery: dropped child attempt 1 -> proven expiry -> one replacement -> remaining children and root complete, also after restoration', async () => {
  const run = await fiveChildJourney({ drop: 1 });
  expect(run.prompts).toEqual(['child:0-1', 'child:1-1', 'child:1-2', 'child:2-1', 'child:3-1', 'child:4-1', 'root-1']);
  expect(run.state.operations.find((o) => o.operationId === 'child:1')!.receipts.map((r) => r.signature)).toEqual(['child:1-1', 'child:1-2']);
  expect([run.j.action, run.restored.action, run.restored.next]).toEqual(['complete', 'complete', null]);
  expect(run.restored.remainingCollateralRaw).toBe(0n);
  expect(run.floors).toContain(run.slot);
});

it('MAG5 recovery: a replacement reviewing another target or core CREATE is a new intent and nothing downstream is sent', async () => {
  for (const change of [(r: object) => ({ ...r, feed: addr(99) }), (r: object) => ({ ...r, instructions: [] })]) {
    await expect(fiveChildJourney({ drop: 1, replacementReview: change })).rejects.toThrow('not the same reviewed V1 CREATE');
  }
});

it('MAG5 root: a landed composite whose quantity or exponent differs from the signed intent is never complete', async () => {
  for (const change of [(c: { components: { quantityX64: bigint }[] }) => ({ ...c, components: c.components.map((x, i) => i === 4 ? { ...x, quantityX64: x.quantityX64 + 1n } : x) }),
    (c: object) => ({ ...c, priceExponent: -7 })]) {
    await expect(fiveChildJourney({ landedDefinition: change as never })).rejects.toThrow('does not carry the signed definition');
  }
});

it('paid staged root restores in observer phase after expiry without current admin pricing', async () => {
  const run = await fiveChildJourney({ terminalContext: true });
  expect(run.prompts).toHaveLength(6);
  expect(run.restored).toMatchObject({ action: 'complete', next: null, remainingCollateralRaw: 0n });
});

it('confirmed root observation after expiry never reauthorizes unpaid terms', async () => {
 const run = await fiveChildJourney({ terminalContext: true, rootConfirmed: true });
 expect(run.restored.action).toBe('await-finality');
 expect(run.restored.next).toBeNull();
});

it('J5: an all-new two-child composite never sends the empty getMultipleAccounts the relay refuses', async () => {
  const store = new Map<Address, Acc>();
  await classicAt(store, 'reference_usdc_cpmm_m0', await V1.deriveMimirV1ClassicFeedId(SOL, USDC_QUOTE_MINT, 0), SOL);
  const kids = await Promise.all([SOL, USDC_QUOTE_MINT].map(async (quoteMint, i) => {
    const fixture = await makeBetaCaptureFixture('raydium-clmm', { seed: 14 + i, baseMint: fixtureAddress(181 + i), quoteMint });
    const c = await decodeMimirBetaCaptureCandidate(fixture.input);
    for (const x of fixture.fixtureAccounts) store.set(x.address, x);
    if (!store.has(c.baseMint)) store.set(c.baseMint, mint(9));
    if (!store.has(c.quoteMint)) store.set(c.quoteMint, mint(6));
    return { c, pool: { eligibility: 'eligible', family: 'raydium-clmm', programId: c.programId, pool: c.pool, descriptorId: c.descriptorId,
      descriptorHash: c.descriptorHash, readPlan: fixture.input.expectedPlan, canonicalMint0: c.canonicalMint0, canonicalMint1: c.canonicalMint1,
      canonicalPairKey: c.canonicalPairKey, direction: 'quote-per-base', baseMint: c.baseMint, quoteMint: c.quoteMint, baseVault: c.baseVault,
      quoteVault: c.quoteVault, adapterVersion: c.adapterVersion, token2022Mint: c.token2022Mint, token2022PolicyHash: c.token2022PolicyHash,
      minLiquidityNative: 1n, minDepthTo50BpsNative: 1_000n, observedSlot: 1n, validThroughSlot: 2n, evidenceHash: 'a'.repeat(64), creation: fixture.creation } as MimirBetaEligiblePool };
  }));
  const base = await chain(store), empty: unknown[] = [];
  const rpc = { ...base, getMultipleAccounts: (xs: readonly Address[]) => xs.length ? base.getMultipleAccounts(xs)
    : { send: async () => { empty.push(xs); throw Object.assign(new Error('HTTP error (400)'), { context: { statusCode: 400 } }); } } };
  const input = { authority: payer, ticker: 'CTRU5', quoteMint: USDC_QUOTE_MINT, displayName: '', policy: compositePolicy, identity: { asset: addr(80), agentUri: '' },
    creatorCollateralTokenAccount: addr(71), components: kids.map(({ c, pool }, i) => ({ feedId: addr(81 + i), sourceConfig: addr(83 + i), quantityX64: 1n << 64n,
      createClassic: { baseMint: c.baseMint, ticker: `KID${i}`, pool, policy, identity: { asset: addr(85 + i), agentUri: '' } } })) };
  const spy = vi.spyOn(review, 'prepareReview').mockImplementation(async (a) => ({ step: a.step, review: { simulation: { contextSlot: 9n } },
    transaction: { serializedTransaction: new Uint8Array(900), packet: { accountCount: 20, instructionCount: 1, signatureCount: 1 } } }) as never);
  const j = await prepareV1CompositeFeedJourney(deps(rpc), { input } as never, rpc as never).finally(() => spy.mockRestore());
  expect(empty).toEqual([]);
  expect(j.state.operations.map((o) => o.operationId)).toEqual(['child:0', 'child:1', 'root']);
});

it('D-T20-1: a node without performance samples sizes the Classic draft from the Clock; with neither, the draft refuses with RPC naming the method', async () => {
  const fixture = await makeBetaCaptureFixture('raydium-clmm', { seed: 11 });
  const c = await decodeMimirBetaCaptureCandidate(fixture.input);
  const pool = { eligibility: 'eligible', family: 'raydium-clmm', programId: c.programId, pool: c.pool, descriptorId: c.descriptorId,
    descriptorHash: c.descriptorHash, readPlan: fixture.input.expectedPlan, canonicalMint0: c.canonicalMint0, canonicalMint1: c.canonicalMint1,
    canonicalPairKey: c.canonicalPairKey, direction: 'quote-per-base', baseMint: c.baseMint, quoteMint: c.quoteMint, baseVault: c.baseVault,
    quoteVault: c.quoteVault, adapterVersion: c.adapterVersion, token2022Mint: c.token2022Mint, token2022PolicyHash: c.token2022PolicyHash,
    minLiquidityNative: 1n, minDepthTo50BpsNative: 1_000n, observedSlot: 1n, validThroughSlot: 2n, evidenceHash: 'a'.repeat(64), creation: fixture.creation } as MimirBetaEligiblePool;
  const store = new Map<Address, Acc>(fixture.fixtureAccounts.map((x) => [x.address, x]));
  if (!store.has(c.baseMint)) store.set(c.baseMint, mint(9));
  if (!store.has(c.quoteMint)) store.set(c.quoteMint, mint(6));
  const base = await chain(store);
  const clock = new Uint8Array(40), schedule = new Uint8Array(33);
  new DataView(clock.buffer).setBigUint64(0, 120n, true); new DataView(clock.buffer).setBigInt64(32, 60n, true);
  new DataView(schedule.buffer).setBigUint64(0, 432_000n, true);
  const sysvar = (d: Uint8Array) => ({ owner: 'Sysvar1111111111111111111111111111111111111', executable: false, lamports: 1n, data: [Buffer.from(d).toString('base64'), 'base64'] });
  const rpc = (now: Uint8Array) => ({ ...base, getRecentPerformanceSamples: () => ({ send: async () => [] }),
    getMultipleAccounts: (xs: readonly Address[]) => xs[0] === 'SysvarC1ock11111111111111111111111111111111'
      ? { send: async () => ({ context: { slot: 9n }, value: [sysvar(now), sysvar(schedule)] }) } : base.getMultipleAccounts(xs) });
  const seen: number[] = [];
  const draft = (now: Uint8Array, rpcUrl: string) => draftV1Classic({ ...deps(rpc(now)) as object, rpcUrl, onSlotMs: (ms: number) => seen.push(ms) } as never,
    { authority: payer, ticker: 'SOLX', baseMint: c.baseMint, quoteMint: c.quoteMint, pools: [pool], policy } as never);
  expect((await draft(clock, 'http://127.0.0.1:8898')).core[0]!.data[0]).toBe(93);
  expect(seen).toEqual([500]);
  const young = new Uint8Array(clock);
  new DataView(young.buffer).setBigInt64(32, 59n, true);
  const refused = await draft(young, 'http://127.0.0.1:8897').catch((e) => e);
  expect([refused.code, refused.retry, /getRecentPerformanceSamples/.test(refused.hint)]).toEqual(['RPC', 'later', true]);
});

it('one-character Classic and composite spend the allowance, never a COLA burn, so a wallet without a COLA ATA passes the review guards', async () => {
  const fixture = await makeBetaCaptureFixture('raydium-clmm', { seed: 13 });
  const c = await decodeMimirBetaCaptureCandidate(fixture.input);
  const pool = { eligibility: 'eligible', family: 'raydium-clmm', programId: c.programId, pool: c.pool, descriptorId: c.descriptorId,
    descriptorHash: c.descriptorHash, readPlan: fixture.input.expectedPlan, canonicalMint0: c.canonicalMint0, canonicalMint1: c.canonicalMint1,
    canonicalPairKey: c.canonicalPairKey, direction: 'quote-per-base', baseMint: c.baseMint, quoteMint: c.quoteMint, baseVault: c.baseVault,
    quoteVault: c.quoteVault, adapterVersion: c.adapterVersion, token2022Mint: c.token2022Mint, token2022PolicyHash: c.token2022PolicyHash,
    minLiquidityNative: 1n, minDepthTo50BpsNative: 1_000n, observedSlot: 1n, validThroughSlot: 2n, evidenceHash: 'a'.repeat(64), creation: fixture.creation } as MimirBetaEligiblePool;
  const store = new Map<Address, Acc>(fixture.fixtureAccounts.map((x) => [x.address, x]));
  if (!store.has(c.baseMint)) store.set(c.baseMint, mint(9));
  if (!store.has(c.quoteMint)) store.set(c.quoteMint, mint(6));
  const [allowance, bump] = await V1.findMimirV1OneCharAllowancePda(programId, payer);
  const held = new Uint8Array(26), hv = new DataView(held.buffer);
  held.set(new TextEncoder().encode('MIMIR1CH')); held[8] = 1; held[9] = bump; hv.setBigUint64(10, 3n, true); hv.setBigUint64(18, 1n, true);
  store.set(allowance, { owner: programId, executable: false, data: held });
  const ids = [addr(90), addr(91)];
  for (const id of ids) await classicAt(store, 'reference_usdc_cpmm_m0', id);
  const rpc = Object.assign(await chain(store), { getLatestBlockhash: () => ({ send: async () => ({ context: { slot: 9n },
    value: { blockhash: '11111111111111111111111111111111', lastValidBlockHeight: 100n } }) }) });
  const [ata] = await V1.findMimirV1AssociatedTokenAddress(payer, cola);
  expect(store.has(ata)).toBe(false);
  const spend = { kind: 'account', address: allowance, transition: 'write', ownerAfter: programId, dataLengthAfter: 26,
    description: 'consume one-character ticker allowance', codec: 'one-char-allowance-v1' };
  const colaFree = (specs: readonly { kind: string; address: Address }[]) =>
    expect(specs.filter((s) => s.kind === 'spl-token-burn-checked' || s.address === ata || s.address === cola)).toEqual([]);

  const requests: Parameters<typeof review.prepareReview>[0][] = [];
  const spy = vi.spyOn(review, 'prepareReview').mockImplementation(async (a) => { requests.push(a); return { step: a.step, review: { simulation: { contextSlot: 9n } } } as never; });
  const classic = (ticker: string) => prepareV1SimpleFeed(deps(rpc), { authority: payer, ticker, baseMint: c.baseMint, quoteMint: c.quoteMint, pools: [pool], policy } as never);
  await classic('A');
  await classic('SOLY');
  spy.mockRestore();
  const [one, two] = requests;
  expect(one!.specs.at(-1)).toEqual(spend);
  colaFree(one!.specs);
  expect(two!.specs.filter((s) => s.kind === 'spl-token-burn-checked')).toHaveLength(1);
  if (process.env.ONECHAR_REVIEW_OUT) writeFileSync(process.env.ONECHAR_REVIEW_OUT, JSON.stringify(one, (_, v) =>
    typeof v === 'bigint' ? v.toString() : v instanceof Uint8Array ? Buffer.from(v).toString('base64') : v, 2));

  // The SDK's pre-simulation burn guard: 1-char reaches simulation, 4-char without an ATA is refused before it.
  const reached = new Error('reached simulation');
  (rpc as { simulateTransaction: unknown }).simulateTransaction = () => ({ send: async () => { throw reached; } });
  await expect(review.prepareReview(one!)).rejects.toBe(reached);
  await expect(review.prepareReview(two!)).rejects.toThrow('creator balance cannot cover activation burns');

  const d = await draftV1Composite(deps(rpc), { authority: payer, ticker: 'B', quoteMint: USDC_QUOTE_MINT, displayName: '', policy: compositePolicy,
    components: ids.map((feedId) => ({ feedId, quantityX64: 1n << 64n })) } as never);
  expect(d.core.at(-1)!.accounts.map((m) => m.address)).toContain(allowance);
  expect(d.specs).toContainEqual(spend);
  colaFree(d.specs);
});

const asTreasury = async (store: Map<Address, Acc>) => {
  const [admin] = await V1.findMimirV1AdminConfigPda(programId), [treasury] = await V1.findMimirV1TreasuryPda(programId);
  store.get(admin)!.data.set(getAddressEncoder().encode(treasury), 120);
};
async function multiRow(decimals?: number) {
  const two = JSON.parse(readFileSync('tests/fixtures/v1Refresh/usdc_2src_clmm_orca.json', 'utf8'));
  const raw = Uint8Array.from(Buffer.from(two.accounts[two.request.feed].data, 'base64'));
  const store = new Map<Address, Acc>(), ids = [addr(80), addr(81)], feeds: Address[] = [];
  for (const [a, x] of Object.entries(two.accounts as Record<string, { owner: string; data: string }>)) {
    store.set(a as Address, { owner: x.owner as Address, executable: false, data: Uint8Array.from(Buffer.from(x.data, 'base64')) });
  }
  for (const id of ids) {
    const [feed] = await V1.findMimirV1ClassicFeedPda(programId, id), bytes = raw.slice();
    bytes.set(getAddressEncoder().encode(feed), 48); bytes.set(getAddressEncoder().encode(id), 16);
    store.set(feed, { owner: programId, executable: false, data: bytes }); feeds.push(feed);
  }
  const image = V1.decodeV1ClassicFeed(store.get(feeds[0]!)!.data, feeds[0]!).definition.feedImage;
  if (decimals !== undefined) store.set(getAddressDecoder().decode(image.subarray(V1.V1Layout.CFG_OFFSET_BASE_MINT, V1.V1Layout.CFG_OFFSET_BASE_MINT + 32)), mint(decimals));
  const rpc = await chain(store);
  await asTreasury(store);
  const quoteMint = V1.mimirV1ClassicPublishedQuote(raw);
  const input = { authority: payer, ticker: 'MULTI', quoteMint, displayName: '', policy: compositePolicy, identity: { asset: addr(82), agentUri: '' },
    creatorCollateralTokenAccount: addr(83), components: ids.map((feedId) => ({ feedId, sourceConfig: addr(84), quantityX64: 1n << 64n })) };
  return { store, feeds, rpc, quoteMint, input };
}

it('an index over multi-row classics: draft and journey CREATE equal planMimirV1Mode7CompositeCreation, first price never merged', async () => {
  const { store, feeds, rpc, quoteMint, input } = await multiRow();
  const [admin] = await V1.findMimirV1AdminConfigPda(programId);
  new DataView(store.get(admin)!.data.buffer, store.get(admin)!.data.byteOffset).setBigUint64(ADMIN_CONFIG_OFFSETS.compositeRefreshFeeLamports, 20_000n, true);
  const d = await draftV1Composite(deps(rpc), input as never);
  const plan = await V1.planMimirV1Mode7CompositeCreation({ programId, payer, ticker: 'MULTI', quoteMint,
    read: async (a) => store.get(a)?.data ?? null, children: feeds.map((feed) => ({ feed, quantityX64: 1n << 64n })), ...d.policy });
  expect([d.feedId, d.composite]).toEqual([plan.feedId, plan.composite]);
  expect(d.core).toEqual(plan.instructions);
  expect(d.mode7).toBe(true);
  expect(d.firstPriceCost.maxRefreshFeeLamports).toBe(0n);
  expect([d.policy.maxComponentSnapshotAgeSlots, d.policy.maxComponentConfidenceBps, d.policy.maxComponentDispersionBps]).toEqual([64, 1_000, 2_000]);
  const reviewed: { instructions: unknown[]; firstPrice?: unknown }[] = [];
  const spy = vi.spyOn(review, 'prepareReview').mockImplementation(async (a) => { reviewed.push(a as never); return { step: a.step, review: { simulation: { contextSlot: 9n } },
    transaction: { serializedTransaction: new Uint8Array(900), packet: { accountCount: 20, instructionCount: 1, signatureCount: 1 } } } as never; });
  const j = await prepareV1CompositeFeedJourney(deps(rpc), { input } as never, rpc as never).finally(() => spy.mockRestore());
  expect([j.next?.operationId, j.root?.feed, j.root?.feedId]).toEqual(['root', plan.composite, plan.feedId]);
  expect(reviewed[0]!.instructions.slice(-plan.instructions.length)).toEqual(plan.instructions);
  expect(reviewed[0]!.firstPrice).toBe(undefined);
});

it('a multi-row index: compositeFit counts the refresh keys with each snapshot child, its payer first as the real tag 87, always split', async () => {
  const { feeds, rpc, input, store } = await multiRow();
  const d = await draftV1Composite(deps(rpc), input as never);
  const refresh = (await d.gate()).refresh;
  expect(refresh.accounts[0]).toEqual({ address: payer, isSigner: true, isWritable: true });
  expect(vectorOpts.at(-1)?.dlmmOptionalNeighbours).toBe(undefined);
  expect(refresh.accounts.slice(-feeds.length).map((m) => m.address).sort()).toEqual([...feeds].sort());
  const fit = await compositeFit(deps(rpc), input as never);
  expect(fit.mode).toBe('split');
  const [admin] = await V1.findMimirV1AdminConfigPda(programId), [registry] = await V1.findMimirV1RegistryPda(programId), [treasury] = await V1.findMimirV1TreasuryPda(programId);
  expect(fit.refresh).toBe(new Set([payer, programId, d.composite, registry, admin, treasury, MIMIR_BETA_SYSTEM_PROGRAM_ID, ...feeds]).size);
  expect(fit.limits.maxComponentConfidenceBps).toBe(Math.max(1_000, ...feeds.map((f) => V1.decodeV1ClassicFeed(store.get(f)!.data, f).definition.feedImage).map((image) => new DataView(image.buffer, image.byteOffset).getUint16(V1.V1Layout.CFG_OFFSET_MAX_CONFIDENCE_BPS, true))));
  expect([fit.refreshInstruction.accounts, fit.refreshInstruction.data]).toEqual([refresh.accounts, refresh.data]);
  expect(fit.refreshInstruction.data.length).toBeGreaterThan(0);
});

async function orcaPair(colaAt?: 'base' | 'quote') {
  const f = JSON.parse(readFileSync('tests/fixtures/v1Refresh/sol_quoted_orca.json', 'utf8'));
  const raw = Uint8Array.from(Buffer.from(f.accounts[f.request.feed].data, 'base64'));
  const store = new Map<Address, Acc>(Object.entries(f.accounts as Record<string, { owner: string; data: string }>).map(([a, x]) =>
    [a as Address, { owner: x.owner as Address, executable: false, data: Uint8Array.from(Buffer.from(x.data, 'base64')) }]));
  const ids = [addr(87), addr(88)];
  for (const id of ids) {
    const [feed] = await V1.findMimirV1ClassicFeedPda(programId, id), bytes = raw.slice();
    bytes.set(getAddressEncoder().encode(feed), 48); bytes.set(getAddressEncoder().encode(id), 16);
    store.set(feed, { owner: programId, executable: false, data: bytes });
  }
  const rpc = await chain(store);
  await asTreasury(store);
  if (colaAt) {
    const image = V1.decodeV1ClassicFeed(raw).definition.feedImage, at = colaAt === 'base' ? V1.V1Layout.CFG_OFFSET_BASE_MINT : V1.V1Layout.CFG_OFFSET_QUOTE_MINT;
    const [admin] = await V1.findMimirV1AdminConfigPda(programId);
    store.get(admin)!.data.set(image.subarray(at, at + 32), 48);
  }
  return { rpc, input: { authority: payer, ticker: 'ORCAS', quoteMint: V1.mimirV1ClassicPublishedQuote(raw), displayName: '', policy: compositePolicy,
    components: ids.map((feedId) => ({ feedId, quantityX64: 1n << 64n })) } };
}

it('an all-one-row index of two Orca children sharing their mints drafts', async () => {
  const { rpc, input } = await orcaPair();
  const d = await draftV1Composite(deps(rpc), input as never);
  expect(d.mode7).toBe(false);
  await d.gate();
  expect(vectorOpts.at(-1)?.dlmmOptionalNeighbours).toBe(undefined);
});

it('an index whose Orca child has the COLA mint as a mint drafts', async () => {
  const { rpc, input } = await orcaPair('base');
  expect((await draftV1Composite(deps(rpc), input as never)).mode7).toBe(false);
});

it('a snapshot child with an Orca row is refused when its creator-asserted decimals differ from its mints', async () => {
  const { rpc, input } = await multiRow(3);
  await expect(draftV1Composite(deps(rpc), input as never)).rejects.toThrow('it cannot enter an index');
});

/** A mode-7 index MIXED over a two-row Classic (feeds[0]) and the one-row CLMM native-bounded `sol_usdc_clmm` Classic (or `oneRow`, its bytes `edit`ed), embedded (feeds[1]). */
async function mixedIndex(oneRow = 'sol_usdc_clmm', edit: (bytes: Uint8Array) => void = () => {}) {
  const load = (name: string) => JSON.parse(readFileSync(`tests/fixtures/v1Refresh/${name}.json`, 'utf8'));
  const two = load('usdc_2src_clmm_orca'), one = load(oneRow);
  const bytesOf = (f: { accounts: Record<string, { data: string }>; request: { feed: string } }) => Uint8Array.from(Buffer.from(f.accounts[f.request.feed]!.data, 'base64'));
  const store = new Map<Address, Acc>(Object.entries({ ...two.accounts, ...one.accounts } as Record<string, { owner: string; data: string }>).map(([a, x]) =>
    [a as Address, { owner: x.owner as Address, executable: false, data: Uint8Array.from(Buffer.from(x.data, 'base64')) }]));
  const quoteMint = V1.mimirV1ClassicPublishedQuote(bytesOf(two)), ids = [addr(85), addr(86)], feeds: Address[] = [];
  expect(V1.mimirV1ClassicPublishedQuote(bytesOf(one))).toBe(quoteMint);
  for (const [k, id] of ids.entries()) {
    const [feed] = await V1.findMimirV1ClassicFeedPda(programId, id), bytes = bytesOf(k ? one : two);
    bytes.set(getAddressEncoder().encode(feed), 48); bytes.set(getAddressEncoder().encode(id), 16);
    if (k) edit(bytes);
    store.set(feed, { owner: programId, executable: false, data: bytes }); feeds.push(feed);
  }
  const rpc = await chain(store);
  await asTreasury(store);
  const input = { authority: payer, ticker: 'MIXED', quoteMint, displayName: '', policy: compositePolicy, components: ids.map((feedId) => ({ feedId, quantityX64: 1n << 64n })) };
  const d = await draftV1Composite(deps(rpc), input as never), r = rpc as unknown as { simulateTransaction: unknown };
  /** The next simulations of `target` answer `value`; every other one is a Fresh first price. */
  const answer = (target: Address, value: object) => { r.simulateTransaction = (wire: string, c?: { accounts?: { addresses: readonly Address[] } }) =>
    c?.accounts?.addresses[0] === target ? { send: async () => ({ context: { slot: 9n }, value }) } : freshFirstPrice(wire, c); };
  return { store, quoteMint, feeds, d, simulate: await d.gate(), answer, activity: new DataView(bytesOf(one).buffer).getUint16(V1.V1Layout.CFG_OFFSET_MAX_SOURCE_ACTIVITY_AGE_SLOTS, true) };
}

it('a mixed index (one multi-row, one one-row child) embeds the one-row child as planMimirV1Mode7CompositeCreation does, and its gate judges both', async () => {
  const { store, quoteMint, feeds, d, simulate, answer, activity } = await mixedIndex();
  const policy = d.policy as { maxComponentConfidenceBps: number; maxComponentDispersionBps: number };
  expect(policy.maxComponentConfidenceBps >= 1_000 && policy.maxComponentDispersionBps >= 2_000).toBe(true);
  expect(d.policy.maxComponentSnapshotAgeSlots).toBe(Math.max(64, activity, d.policy.maxSnapshotAgeSlots));
  expect(d.policy.maxComponentSnapshotAgeSlots).toBeGreaterThan(64);
  const plan = await V1.planMimirV1Mode7CompositeCreation({ programId, payer, ticker: 'MIXED', quoteMint, read: async (a) => store.get(a)?.data ?? null,
    children: [{ feed: feeds[0]!, quantityX64: 1n << 64n }, { feed: feeds[1]!, quantityX64: 1n << 64n, embedded: true }], ...d.policy });
  expect([d.feedId, d.core]).toEqual([plan.feedId, plan.instructions]);
  // The gate judges the embedded row through its feed's own refresh, and names a child no simulation could judge instead of passing it.
  answer(feeds[1]!, { err: null, logs: [], accounts: [{ data: [Buffer.from(firstPriceFeed(feeds[1]!, 0n, 1, { cond: 1 })).toString('base64'), 'base64'] }] });
  const embedded = await simulate().then(() => null, (e: Error & { components?: string[] }) => e);
  answer(feeds[0]!, { err: 'AccountNotFound', logs: [] });
  const child = await simulate() as { unchecked?: string } | void;
  expect([/: pool paused, so MIXED would get no first price\. Choose other components\. Nothing was sent\.$/.test(embedded?.message ?? ''), embedded?.components,
    /: its payer has no SOL to simulate it$/.test(child?.unchecked ?? '')]).toEqual([true, [feeds[1]], true]);
});

it('a mixed index judges its embedded row as the index reads it: the feed\'s own cap, warm-up or converter do not refuse it; an unreadable, conditioned or over-limit pool does', async () => {
  const { feeds, d, simulate, answer } = await mixedIndex();
  const judged = async (b: Uint8Array) => {
    answer(feeds[1]!, { err: null, logs: [], accounts: [{ data: [Buffer.from(b).toString('base64'), 'base64'] }] });
    return simulate().then((g) => (g as { unchecked?: string } | void)?.unchecked ?? 'priced', (e: Error & { components?: string[] }) => `${e.message.replace(/^\S+: /, '')} ${JSON.stringify(e.components)}`);
  };
  /** The feed's own published price degraded with `conditions` on its row (its cap, warm-up), or on its quote (its converter); its ring as `ring`. */
  const degraded = (conditions: number, ring: Parameters<typeof firstPriceFeed>[3] = {}, quoteStatus = 0) => {
    const b = firstPriceFeed(feeds[1]!, 0n, 1, ring);
    new DataView(b.buffer).setUint16(V1.V1Layout.OFFSET_LB_CONDITIONS, conditions, true); b[V1.V1Layout.OFFSET_LB_SOURCES] = 1; b[V1.V1Layout.OFFSET_QUOTE_STATUS] = quoteStatus;
    return b;
  };
  const unreadable = firstPriceFeed(feeds[1]!), at = V1.decodeV1ClassicFeed(unreadable).rows[0]!.ring.byteOffset;
  unreadable.fill(0, at, at + 544);
  const limit = d.policy.maxComponentConfidenceBps, refused = (words: string) => `${words}, so MIXED would get no first price. Choose other components. Nothing was sent. ${JSON.stringify([feeds[1]])}`;
  const verdicts: string[] = [];
  // Sealed at a tighter cap with its pool at 200 bps, warming (no authenticated duration yet), its own converter conditioned; then an
  // unreadable ring, a carry over a conditioned pool, a pool over the index confidence limit.
  for (const b of [degraded(256, { confidenceBps: 200 }), degraded(256), degraded(32, {}, 1), unreadable, firstPriceFeed(feeds[1]!, 1n, 1, { cond: 32 }),
    degraded(0, { confidenceBps: limit + 1 })]) verdicts.push(await judged(b));
  expect(verdicts).toEqual(['priced', 'priced', 'priced', refused("its pool's price is not readable"), refused('depth below the floor'),
    refused(`pool confidence ${(limit + 1) / 100}% · limit ${limit / 100}%`)]);
});

it('a mixed index judges its snapshot child through its published price: over an index limit or failing its refresh it is refused by address; a passing program error is retried by address', async () => {
  const { feeds, d, simulate, answer } = await mixedIndex();
  const limit = d.policy.maxComponentConfidenceBps, wide = firstPriceFeed(feeds[0]!);
  new DataView(wide.buffer).setUint16(V1.V1Layout.OFFSET_CONFIDENCE_BPS, limit + 1, true);
  const outcome = async (value: object) => {
    answer(feeds[0]!, { logs: [], ...value });
    return simulate().then((g) => (g as { unchecked?: string } | void)?.unchecked ?? 'priced', (e: Error & { retry?: string; components?: string[] }) => [e.message.replace(/^\S+: /, ''), e.retry ?? 'never', e.components]);
  };
  const refused = (words: string) => `${words}, so MIXED would get no first price. Choose other components. Nothing was sent.`;
  expect([await outcome({ err: null, accounts: [{ data: [Buffer.from(wide).toString('base64'), 'base64'] }] }), await outcome({ err: { InstructionError: [0, { Custom: 35 }] } }),
    await outcome({ err: { InstructionError: [0, { Custom: 15 }] } })]).toEqual([
    [refused(`its confidence ${limit + 1} bps is above the index limit ${limit} bps`), 'never', [feeds[0]]],
    [refused('its first price fails (FeedConfigNotActive)'), 'never', [feeds[0]]],
    ['its first price fails (StaleSourceActivity). Choose other pools. Nothing was sent.', 'now', [feeds[0]]]]);
});

it('a USDC mixed index with a SOL-quoted component judges the SOL/USDC converter it reads: degraded or over the index limits, it is refused before payment', async () => {
  const two = JSON.parse(readFileSync('tests/fixtures/v1Refresh/usdc_2src_clmm_orca.json', 'utf8'));
  const store = new Map<Address, Acc>(Object.entries(two.accounts as Record<string, { owner: string; data: string }>).map(([a, x]) =>
    [a as Address, { owner: x.owner as Address, executable: false, data: Uint8Array.from(Buffer.from(x.data, 'base64')) }]));
  const multi = Uint8Array.from(Buffer.from(two.accounts[two.request.feed].data, 'base64')), [multiFeed] = await V1.findMimirV1ClassicFeedPda(programId, addr(85));
  multi.set(getAddressEncoder().encode(multiFeed), 48); multi.set(getAddressEncoder().encode(addr(85)), 16);
  store.set(multiFeed, { owner: programId, executable: false, data: multi });
  const solId = await V1.deriveMimirV1ClassicFeedId(SOL, USDC_QUOTE_MINT, 0), solFeed = await classicAt(store, 'reference_usdc_cpmm_m0', solId, SOL);
  // Its own converter row is a CLMM mode-2 row, as the SOL feed's.
  const solQuoted = store.get(await classicAt(store, 'sol_quoted_cpmm_m0', addr(86)))!.data, L = V1.V1Layout;
  const conv = L.CLASSIC_ROWS + L.SOURCE_ROW_LEN + L.CONVERTER_FIXED_LEN + L.ROW_DESCRIPTOR;
  solQuoted[conv + L.D_MODE] = 2; solQuoted[conv + L.D_ADAPTER_TYPE] = 1; solQuoted[conv + L.D_ADAPTER_VERSION] = 0;
  const rpc = await chain(store);
  await asTreasury(store);
  const d = await draftV1Composite(deps(rpc), { authority: payer, ticker: 'MIXS', quoteMint: USDC_QUOTE_MINT, displayName: '', policy: compositePolicy,
    components: [addr(85), addr(86)].map((feedId) => ({ feedId, quantityX64: 1n << 64n })) } as never);
  expect(d.mode7).toBe(true);
  const simulate = await d.gate(), r = rpc as unknown as { simulateTransaction: unknown }, targets: Address[] = [];
  const answer = (b: Uint8Array) => { r.simulateTransaction = (wire: string, c?: { accounts?: { addresses: readonly Address[] } }) => (targets.push(c!.accounts!.addresses[0]!),
    c?.accounts?.addresses[0] === solFeed ? { send: async () => ({ context: { slot: 9n }, value: { err: null, logs: [], accounts: [{ data: [Buffer.from(b).toString('base64'), 'base64'] }] } }) } : freshFirstPrice(wire, c)); };
  const verdict = () => simulate().then(() => 'priced', (e: Error & { components?: string[] }) => [/so MIXS would get no first price\. Choose other components\. Nothing was sent\.$/.test(e.message), e.components]);
  answer(firstPriceFeed(solFeed));
  expect([await verdict(), targets.includes(solFeed)]).toEqual(['priced', true]);
  const wide = firstPriceFeed(solFeed);
  new DataView(wide.buffer).setUint16(V1.V1Layout.OFFSET_CONFIDENCE_BPS, d.policy.maxComponentConfidenceBps + 1, true);
  for (const b of [firstPriceFeed(solFeed, 0n, 1), wide]) { answer(b); expect(await verdict()).toEqual([true, [solFeed]]); }
});

it('a one-row sampled feed embedded in a new index is refused before payment by address and in words: the index starts its sampled history empty', async () => {
  const L = V1.V1Layout, at = L.CLASSIC_ROWS + L.ROW_DESCRIPTOR;
  const { feeds, simulate } = await mixedIndex('usdc_ammv4_sampled', (b) => { b[at + L.D_MODE] = L.MODE_SAMPLED_INTERVAL; b[at + L.D_TEMPORAL_KIND] = L.TEMPORAL_MTP4_SAMPLED; });
  const got = await simulate().then((g) => g ?? 'priced', (e: Error & { components?: string[] }) => [e.message.replace(/^\S+: /, ''), e.components]);
  expect(got).toEqual(['its pool is read as a sampled interval, which starts empty in a new index and needs at least 2 minutes of samples before a price, so MIXED would get no '
    + 'first price. Choose other components. Nothing was sent.', [feeds[1]]]);
});

it('an embedded row whose pool ring was never priced names the condition its stamp holds', async () => {
  const { feeds, simulate, answer } = await mixedIndex();
  const blank = firstPriceFeed(feeds[1]!), at = V1.decodeV1ClassicFeed(blank).rows[0]!.ring.byteOffset;
  blank.fill(0, at, at + 544); blank[at + 108] = 1; blank[at + 110] = 1;
  answer(feeds[1]!, { err: null, logs: [], accounts: [{ data: [Buffer.from(blank).toString('base64'), 'base64'] }] });
  expect(await simulate().then(() => 'priced', (e: Error & { components?: string[] }) => [e.message.replace(/^\S+: /, ''), e.components]))
    .toEqual(['pool paused, so MIXED would get no first price. Choose other components. Nothing was sent.', [feeds[1]]]);
});

/** A two-component index of one-row feeds, `edit`ed, whose own first price is too large to simulate: each component is judged alone. */
async function splitIndex(quoteMint: Address, files: readonly string[], edit: (bytes: Uint8Array, i: number) => void = () => {}, vectors = rowVectors) {
  const store = new Map<Address, Acc>(), feeds: Address[] = [];
  for (const [i, file] of files.entries()) { const feed = await classicAt(store, file, addr(85 + i)); edit(store.get(feed)!.data, i); feeds.push(feed); }
  const rpc = await chain(store);
  await asTreasury(store);
  const d = await draftV1Composite(Object.assign(deps(rpc), { rowVectors: vectors }), { authority: payer, ticker: 'PAIR', quoteMint, displayName: '', policy: compositePolicy,
    components: files.map((_, i) => ({ feedId: addr(85 + i), quantityX64: 1n << 64n })) } as never);
  expect(d.mode7).toBe(false);
  const simulate = await d.gate(), r = rpc as unknown as { simulateTransaction: unknown };
  const reply = (value: object) => ({ send: async () => ({ context: { slot: 9n }, value: { logs: [], ...value } }) });
  /** The index's own simulation exceeds its compute; `feeds[1]`'s answers `value`. */
  const answer = (value: object) => { r.simulateTransaction = (wire: string, c?: { accounts?: { addresses: readonly Address[] } }) => c?.accounts?.addresses[0] === d.composite
    ? reply({ err: { InstructionError: [0, 'ComputationalBudgetExceeded'] } }) : c?.accounts?.addresses[0] === feeds[1] ? reply(value) : freshFirstPrice(wire, c); };
  const outcome = (value: object) => (answer(value), simulate().then((g) => g, (e: Error & { retry?: string; components?: string[] }) => [e.message, e.retry ?? 'never', e.components]));
  return { feeds, d, outcome };
}

it('an embedded SOL-quoted feed is not refused or retried for its own SOL conversion, which the index does not read: its failing refresh is named unchecked', async () => {
  // Its own converter row is a CLMM mode-2 row, as the SOL feed's.
  const L = V1.V1Layout, conv = L.CLASSIC_ROWS + L.SOURCE_ROW_LEN + L.CONVERTER_FIXED_LEN + L.ROW_DESCRIPTOR;
  const { outcome } = await splitIndex(SOL, ['sol_quoted_cpmm_m0', 'sol_quoted_cpmm_m0'], (b) => { b[conv + L.D_MODE] = 2; b[conv + L.D_ADAPTER_TYPE] = 1; b[conv + L.D_ADAPTER_VERSION] = 0; });
  const unchecked = (words: string) => ({ unchecked: `WIF: its first price fails (${words}) with its own SOL conversion, which PAIR does not read`, split: true });
  expect([await outcome({ err: { InstructionError: [0, { Custom: 35 }] } }), await outcome({ err: { InstructionError: [0, { Custom: 15 }] } })])
    .toEqual([unchecked('FeedConfigNotActive'), unchecked('StaleSourceActivity')]);
});

it('an embedded SOL-quoted measured Raydium CPMM row is not refused for its own SOL conversion, which the index does not read: degraded with it, or unreadable, it is named unchecked', async () => {
  // Its own converter row is a CLMM mode-2 row, as the SOL feed's; the second feed's pool is read native-bounded.
  const L = V1.V1Layout, primary = L.CLASSIC_ROWS + L.ROW_DESCRIPTOR, conv = primary + L.SOURCE_ROW_LEN + L.CONVERTER_FIXED_LEN;
  const configure = (b: Uint8Array, i: number) => { b[conv + L.D_MODE] = 2; b[conv + L.D_ADAPTER_TYPE] = 1; b[conv + L.D_ADAPTER_VERSION] = 0; if (i) b[primary + L.D_MODE] = L.MODE_NATIVE_BOUNDED; };
  let unreadable = false;
  const { feeds, outcome } = await splitIndex(SOL, ['sol_quoted_cpmm_m0', 'sol_quoted_cpmm_m0'], configure, async (rows, m, o) =>
    unreadable && rows.length > 1 && (rows[0]!.descriptor as { mode?: number }).mode === L.MODE_NATIVE_BOUNDED ? Promise.reject(new Error('account not found')) : rowVectors(rows, m, o));
  /** Its own publication: its pool fresh with a measured window; its SOL conversion paused (status 1, every row marked) or not. */
  const published = (paused: boolean) => {
    const b = new Uint8Array(readFileSync('tests/fixtures/layout_v1/classic/sol_quoted_cpmm_m0.bin')), v = new DataView(b.buffer);
    b.set(getAddressEncoder().encode(feeds[1]!), 48); b.set(getAddressEncoder().encode(addr(86)), 16); configure(b, 1);
    const f = V1.decodeV1ClassicFeed(b), ring = ringWith(MAINNET_RING);
    ring[L.RING_OFFSET_WINDOW_FLAGS] = 3; b.set(ring, f.rows[0]!.ring.byteOffset); b.set(ringWith(MAINNET_RING, { cond: paused ? 1 : 0 }), f.converter!.rows[0]!.ring.byteOffset);
    b[L.OFFSET_STATUS] = paused ? 1 : 0; v.setUint16(L.OFFSET_LB_CONDITIONS, paused ? 1 : 0, true); b[L.OFFSET_LB_SOURCES] = paused ? 1 : 0; v.setBigUint64(L.OFFSET_SNAPSHOT_SLOT, 9n, true);
    for (const at of [L.OFFSET_PRICE_X64, L.OFFSET_PRICE_LOWER_X64, L.OFFSET_PRICE_UPPER_X64]) { v.setBigUint64(at, 0n, true); v.setBigUint64(at + 8, 1n, true); }
    v.setUint16(L.OFFSET_CONFIDENCE_BPS, 10, true); v.setUint16(L.OFFSET_DISPERSION_BPS, 0, true);
    return { err: null, accounts: [{ data: [Buffer.from(b).toString('base64'), 'base64'] }] };
  };
  const got = [await outcome(published(false)), await outcome(published(true))];
  unreadable = true;
  got.push(await outcome(published(false)));
  const unchecked = (words: string) => ({ unchecked: `WIF: ${words} with its own SOL conversion, which PAIR does not read`, split: true });
  expect(got).toEqual([{ split: true }, unchecked('pool paused'), unchecked('its refresh cannot be built (account not found)')]);
});

it('an embedded Raydium CPMM native row with a measured window is judged as its own feed publishes it, which the index reads: not fresh or over the index limits, it is refused', async () => {
  const L = V1.V1Layout, at = L.CLASSIC_ROWS + L.ROW_DESCRIPTOR;
  const { feeds, d, outcome } = await splitIndex(USDC_QUOTE_MINT, ['reference_usdc_cpmm_m0', 'reference_usdc_cpmm_m0'], (b, i) => { if (i) b[at + L.D_MODE] = L.MODE_NATIVE_BOUNDED; });
  /** Its own publication, `edit`ed; its ring's window measured (flags 3) or not (1). */
  const own = (edit: (b: Uint8Array) => void, flags = 3) => {
    const b = firstPriceFeed(feeds[1]!);
    b[V1.decodeV1ClassicFeed(b).rows[0]!.ring.byteOffset + L.RING_OFFSET_WINDOW_FLAGS] = flags; edit(b);
    return { err: null, accounts: [{ data: [Buffer.from(b).toString('base64'), 'base64'] }] };
  };
  const limit = d.policy.maxComponentConfidenceBps, tail = ', so PAIR would get no first price. Choose other components. Nothing was sent.';
  const notReady = (b: Uint8Array) => { b[L.OFFSET_STATUS] = 1; new DataView(b.buffer).setUint16(L.OFFSET_LB_CONDITIONS, 256, true); b[L.OFFSET_LB_SOURCES] = 1; };
  const wide = (b: Uint8Array) => new DataView(b.buffer).setUint16(L.OFFSET_CONFIDENCE_BPS, limit + 1, true);
  expect([await outcome(own(notReady)), await outcome(own(wide)), await outcome(own(() => {})), await outcome(own(notReady, 1))]).toEqual([
    ['BONK: not ready, price history still building (retry in a few minutes)' + tail, 'never', [feeds[1]]],
    [`BONK: its confidence ${limit + 1} bps is above the index limit ${limit} bps` + tail, 'never', [feeds[1]]], { split: true }, { split: true }]);
});

it('an index first price the program would not publish names each conditioned row, each row over the index limits and its SOL conversion, once each, by address and in words', async () => {
  const store = new Map<Address, Acc>();
  const solId = await V1.deriveMimirV1ClassicFeedId(SOL, USDC_QUOTE_MINT, 0), solFeed = await classicAt(store, 'reference_usdc_cpmm_m0', solId, SOL);
  const usdc = await classicAt(store, 'reference_usdc_cpmm_m0', addr(85)), quoted = await classicAt(store, 'sol_quoted_cpmm_m0', addr(86)), L = V1.V1Layout;
  const conv = L.CLASSIC_ROWS + L.SOURCE_ROW_LEN + L.CONVERTER_FIXED_LEN + L.ROW_DESCRIPTOR, own = store.get(quoted)!.data;
  own[conv + L.D_MODE] = 2; own[conv + L.D_ADAPTER_TYPE] = 1; own[conv + L.D_ADAPTER_VERSION] = 0;
  const rpc = await chain(store);
  await asTreasury(store);
  const d = await draftV1Composite(deps(rpc), { authority: payer, ticker: 'PAIR', quoteMint: USDC_QUOTE_MINT, displayName: '', policy: compositePolicy,
    components: [addr(85), addr(86)].map((feedId) => ({ feedId, quantityX64: 1n << 64n })) } as never);
  expect(d.mode7).toBe(false);
  const simulate = await d.gate(), X = await import('../../src/v1/layout/composite.js');
  /** The index after its first refresh: degraded, its rows `rows` (bit 7: its SOL conversion) marked, a pool paused; row 0 at `confidenceBps`. */
  const after = (rows: number, confidenceBps?: number) => {
    const b = firstPriceComposite(d.composite);
    b[X.CSP_STATUS] = 1; new DataView(b.buffer).setUint16(X.CSP_CONDITIONS, 1, true); b[X.CSP_CONDITIONED_ROWS] = rows;
    if (confidenceBps) b.set(ringWith(MAINNET_RING, { confidenceBps }), V1.decodeV1CompositeFeed(b).rows[0]!.ring.byteOffset);
    return b;
  };
  // The program holds each row to the index account's own limits.
  const refused: unknown[] = [], limit = V1.decodeV1CompositeFeed(after(0)).config.maxComponentConfidenceBps;
  for (const [rows, confidenceBps] of [[1], [128], [129], [3, limit + 1]] as const) {
    rpc.simulateTransaction = simulating(d.composite, () => after(rows, confidenceBps), []) as never;
    refused.push(await simulate().then(() => 'priced', (e: Error & { components?: string[] }) => [e.message, e.components]));
  }
  // The fixtures' tickers: BONK for the USDC component and for the SOL feed, WIF for the SOL-quoted one.
  const tail = '. Choose other components. Nothing was sent.';
  expect(refused).toEqual([[`BONK: pool paused${tail}`, [usdc]], [`BONK (SOL conversion): pool paused${tail}`, [solFeed]],
    [`BONK: pool paused; BONK (SOL conversion): pool paused${tail}`, [usdc, solFeed]],
    [`BONK: pool confidence ${(limit + 1) / 100}% · limit ${limit / 100}%; WIF: pool paused${tail}`, [usdc, quoted]]]);
});

/** The simulation of `target` answers `state()`; every other one goes to `freshFirstPrice`. Each simulated account lands in `targets`. */
const simulating = (target: Address, state: () => Uint8Array, targets: Address[]) => (wire: string, c?: { accounts?: { addresses: readonly Address[] } }) => {
  const at = c?.accounts?.addresses[0];
  targets.push(at!);
  return at === target ? { send: async () => ({ context: { slot: 9n }, value: { err: null, logs: [], accounts: [{ data: [Buffer.from(state()).toString('base64'), 'base64'] }] } }) }
    : freshFirstPrice(wire, c);
};

it('a journey with a component to create judges its existing ones before any purchase or child CREATE: a paused one is refused by address', async () => {
  const fixture = await makeBetaCaptureFixture('raydium-clmm', { seed: 12, quoteMint: USDC_QUOTE_MINT });
  const c = await decodeMimirBetaCaptureCandidate(fixture.input);
  const pool = { eligibility: 'eligible', family: 'raydium-clmm', programId: c.programId, pool: c.pool, descriptorId: c.descriptorId,
    descriptorHash: c.descriptorHash, readPlan: fixture.input.expectedPlan, canonicalMint0: c.canonicalMint0, canonicalMint1: c.canonicalMint1,
    canonicalPairKey: c.canonicalPairKey, direction: 'quote-per-base', baseMint: c.baseMint, quoteMint: c.quoteMint, baseVault: c.baseVault,
    quoteVault: c.quoteVault, adapterVersion: c.adapterVersion, token2022Mint: c.token2022Mint, token2022PolicyHash: c.token2022PolicyHash,
    minLiquidityNative: 1n, minDepthTo50BpsNative: 1_000n, observedSlot: 1n, validThroughSlot: 2n, evidenceHash: 'a'.repeat(64), creation: fixture.creation } as MimirBetaEligiblePool;
  const store = new Map<Address, Acc>(fixture.fixtureAccounts.map((x) => [x.address, x]));
  if (!store.has(c.baseMint)) store.set(c.baseMint, mint(9));
  if (!store.has(c.quoteMint)) store.set(c.quoteMint, mint(6));
  const present = await classicAt(store, 'reference_usdc_cpmm_m0', addr(63));
  withReadyNativeHistory(store, 9n);
  const rpc = await chain(store);
  const [ata] = await V1.findMimirV1AssociatedTokenAddress(payer, cola), held = new Uint8Array(165);
  held.set(getAddressEncoder().encode(cola)); held.set(getAddressEncoder().encode(payer), 32); held[108] = 1; new DataView(held.buffer).setBigUint64(64, 10n ** 9n, true);
  store.set(ata, { owner: TOKEN, executable: false, data: held });
  const input = { authority: payer, ticker: 'NEWB', quoteMint: c.quoteMint, displayName: '', policy: compositePolicy, identity: { asset: addr(70), agentUri: '' },
    creatorCollateralTokenAccount: ata, allowCollateralFunding: true, components: [
      { feedId: addr(64), sourceConfig: addr(65), quantityX64: 1n << 64n, createClassic: { baseMint: c.baseMint, ticker: 'KID', pool, policy,
        identity: { asset: addr(72), agentUri: '' } } },
      { feedId: addr(63), sourceConfig: (await V1.findMimirV1SourceConfigAddress(programId, addr(63), 0))[0], quantityX64: 1n << 64n }] };
  let state = firstPriceFeed(present, 0n, 1, { cond: 1 });
  const targets: Address[] = [], reviewed: unknown[] = [];
  rpc.simulateTransaction = simulating(present, () => state, targets) as never;
  const spy = vi.spyOn(review, 'prepareReview').mockImplementation(async (a) => { reviewed.push(a); return { step: a.step, review: { simulation: { contextSlot: 9n } },
    transaction: { serializedTransaction: new Uint8Array(900), packet: { accountCount: 20, instructionCount: 1, signatureCount: 1 } } } as never; });
  const run = (extra: object) => prepareV1CompositeFeedJourney(deps(rpc), { input: { ...input, ...extra } } as never, rpc as never)
    .then((j) => ({ next: j.next?.operationId, unchecked: j.unchecked }), (e: Error & { code?: string; components?: string[]; unchecked?: string }) =>
      e.code === 'COLLATERAL_REQUIRED' ? { code: e.code, unchecked: e.unchecked } : { message: e.message, components: e.components });
  try {
    // Paused: refused by address, before the full purchase (COLLATERAL_REQUIRED) and before the child CREATE review (COLA held).
    const paused = { message: 'BONK: pool paused, so NEWB would get no first price. Choose other components. Nothing was sent.', components: [present] };
    expect([await run({ fullCollateralPurchase: true }), await run({}), reviewed.length, targets.includes(present)]).toEqual([paused, paused, 0, true]);
    // Healthy: the purchase, else the child CREATE, with the index's own first price named as not simulated yet.
    state = firstPriceFeed(present);
    const own = 'NEWB: its own first price is simulated once its new components exist';
    expect([await run({ fullCollateralPurchase: true }), await run({})]).toEqual([{ code: 'COLLATERAL_REQUIRED', unchecked: own }, { next: 'child:0', unchecked: own }]);
  } finally { spy.mockRestore(); }
});

it('an index of existing one-row feeds too large to simulate with its CREATE judges each one before any purchase: a paused one is refused by address', async () => {
  const one = JSON.parse(readFileSync('tests/fixtures/v1Refresh/sol_usdc_clmm.json', 'utf8')), raw = Uint8Array.from(Buffer.from(one.accounts[one.request.feed].data, 'base64'));
  const store = new Map<Address, Acc>(Object.entries(one.accounts as Record<string, { owner: string; data: string }>).map(([a, x]) =>
    [a as Address, { owner: x.owner as Address, executable: false, data: Uint8Array.from(Buffer.from(x.data, 'base64')) }]));
  const ids = [addr(100), addr(101), addr(102), addr(103), addr(104)], feeds: Address[] = [];
  // Each feed owned through its own Core asset by another wallet: CREATE_COMPOSITE carries both accounts, so it no longer fits with the refresh.
  for (const [i, id] of ids.entries()) {
    const [feed] = await V1.findMimirV1ClassicFeedPda(programId, id), bytes = raw.slice(), asset = addr(110 + i), owner = new Uint8Array(33);
    bytes.set(getAddressEncoder().encode(feed), 48); bytes.set(getAddressEncoder().encode(id), 16); bytes.set(getAddressEncoder().encode(asset), K.CLASSIC_IDENTITY_ASSET);
    owner[0] = 1; owner.set(getAddressEncoder().encode(addr(120 + i)), 1);
    store.set(asset, { owner: V1.MIMIR_V1_MPL_CORE_PROGRAM_ID as Address, executable: false, data: owner });
    store.set(feed, { owner: programId, executable: false, data: bytes }); feeds.push(feed);
  }
  const rpc = await chain(store);
  await asTreasury(store);
  const input = { authority: payer, ticker: 'FIVE', quoteMint: USDC_QUOTE_MINT, displayName: '', policy: compositePolicy, creatorCollateralTokenAccount: (await V1.findMimirV1AssociatedTokenAddress(payer, cola))[0],
    allowCollateralFunding: true, components: ids.map((feedId) => ({ feedId, quantityX64: 1n << 64n })) };
  expect((await compositeFit(deps(rpc), input as never)).mode).toBe('split');
  let state = firstPriceFeed(feeds[4]!, 0n, 1, { cond: 1 });
  const targets: Address[] = [];
  rpc.simulateTransaction = simulating(feeds[4]!, () => state, targets) as never;
  const verdict = () => prepareV1CompositeFeed(deps(rpc), input as never).then(() => 'prepared', (e: Error & { code?: string; components?: string[]; unchecked?: string }) =>
    e.code === 'COLLATERAL_REQUIRED' ? { code: e.code, unchecked: e.unchecked } : { message: e.message, components: e.components });
  expect([await verdict(), feeds.every((f) => targets.includes(f))]).toEqual([{ message: 'SOL: pool paused, so FIVE would get no first price. Choose other components. Nothing was sent.',
    components: [feeds[4]] }, true]);
  state = firstPriceFeed(feeds[4]!);
  expect(await verdict()).toEqual({ code: 'COLLATERAL_REQUIRED', unchecked: undefined });
});

/** A multi-row Classic at `ids[0]` and a one-row Raydium CPMM native Classic at `ids[1]`, both publishing in `quoteMint`. */
async function cpmmNativeBesideMultiRow(nativeId: Address = addr(88)) {
  const load = (name: string) => JSON.parse(readFileSync(`tests/fixtures/v1Refresh/${name}.json`, 'utf8'));
  const bytesOf = (f: { accounts: Record<string, { data: string }>; request: { feed: string } }) => Uint8Array.from(Buffer.from(f.accounts[f.request.feed]!.data, 'base64'));
  const L = V1.V1Layout, sources = load('usdc_2src_clmm_orca'), two = bytesOf(sources), native = bytesOf(load('usdc_cpmm_dual'));
  native[L.CLASSIC_ROWS + L.ROW_DESCRIPTOR + L.D_TEMPORAL_KIND] = L.TEMPORAL_NONE;
  const store = new Map<Address, Acc>(Object.entries(sources.accounts as Record<string, { owner: string; data: string }>).map(([a, x]) =>
    [a as Address, { owner: x.owner as Address, executable: false, data: Uint8Array.from(Buffer.from(x.data, 'base64')) }]));
  const quoteMint = V1.mimirV1ClassicPublishedQuote(two), ids = [addr(87), nativeId], feeds: Address[] = [];
  expect(V1.mimirV1ClassicPublishedQuote(native)).toBe(quoteMint);
  for (const [k, id] of ids.entries()) {
    const [feed] = await V1.findMimirV1ClassicFeedPda(programId, id), bytes = k ? native : two;
    bytes.set(getAddressEncoder().encode(feed), 48); bytes.set(getAddressEncoder().encode(id), 16);
    store.set(feed, { owner: programId, executable: false, data: bytes }); feeds.push(feed);
  }
  const row = V1.decodeV1ClassicFeed(native, feeds[1]!).rows[0]!.descriptor;
  expect([V1.decodeV1ClassicFeed(native, feeds[1]!).header.n, row.adapterType, row.mode, row.temporalKind]).toEqual([1, 2, L.MODE_NATIVE_BOUNDED, L.TEMPORAL_NONE]);
  return { store, quoteMint, ids, feeds };
}

it('a one-row Raydium CPMM native child beside a multi-row child is read through its snapshot, as planMimirV1Mode7CompositeCreation does', async () => {
  const { store, quoteMint, ids, feeds } = await cpmmNativeBesideMultiRow();
  const rpc = await chain(store);
  await asTreasury(store);
  const input = { authority: payer, ticker: 'CPMMN', quoteMint, displayName: '', policy: compositePolicy, components: ids.map((feedId) => ({ feedId, quantityX64: 1n << 64n })) };
  const d = await draftV1Composite(deps(rpc), input as never);
  expect([d.mode7, d.policy.maxComponentSnapshotAgeSlots]).toEqual([true, 64]);
  const plan = await V1.planMimirV1Mode7CompositeCreation({ programId, payer, ticker: 'CPMMN', quoteMint, read: async (a) => store.get(a)?.data ?? null,
    children: feeds.map((feed) => ({ feed, quantityX64: 1n << 64n })), ...d.policy });
  expect([d.feedId, d.core]).toEqual([plan.feedId, plan.instructions]);
  expect(await V1.deriveMimirV1CompositeFeedIdFromFeeds({ programId, creator: payer, quoteMint, priceExponent: d.policy.priceExponent,
    children: feeds.map((feed) => ({ feed: V1.decodeV1ClassicFeed(store.get(feed)!.data, feed), quantityX64: 1n << 64n })) })).toBe(plan.feedId);
});

it('a journey names the root CREATE_COMPOSITE creates when its new Raydium CPMM native child is read through its snapshot, and refuses an existing component it cannot read', async () => {
  const fixture = await makeBetaCaptureFixture('raydium-cpmm', { seed: 16, baseMint: fixtureAddress(190), quoteMint: (await cpmmNativeBesideMultiRow()).quoteMint });
  const c = await decodeMimirBetaCaptureCandidate(fixture.input);
  const pool = { eligibility: 'eligible', family: 'raydium-cpmm', programId: c.programId, pool: c.pool, descriptorId: c.descriptorId,
    descriptorHash: c.descriptorHash, readPlan: fixture.input.expectedPlan, canonicalMint0: c.canonicalMint0, canonicalMint1: c.canonicalMint1,
    canonicalPairKey: c.canonicalPairKey, direction: 'quote-per-base', baseMint: c.baseMint, quoteMint: c.quoteMint, baseVault: c.baseVault,
    quoteVault: c.quoteVault, adapterVersion: c.adapterVersion, token2022Mint: c.token2022Mint, token2022PolicyHash: c.token2022PolicyHash,
    minLiquidityNative: 1n, minDepthTo50BpsNative: 1_000n, observedSlot: 1n, validThroughSlot: 2n, evidenceHash: 'a'.repeat(64), creation: fixture.creation } as MimirBetaEligiblePool;
  const { store, quoteMint, ids, feeds } = await cpmmNativeBesideMultiRow(await V1.deriveMimirV1ClassicFeedId(c.baseMint, c.quoteMint, 3));
  for (const x of fixture.fixtureAccounts) store.set(x.address, x);
  if (!store.has(c.baseMint)) store.set(c.baseMint, mint(9));
  withReadyNativeHistory(store, 9n);
  const child = store.get(feeds[1]!)!;
  store.delete(feeds[1]!);
  const rpc = await chain(store);
  await asTreasury(store);
  const input = { authority: payer, ticker: 'CPMMJ', quoteMint, displayName: '', policy: compositePolicy, identity: { asset: addr(90), agentUri: '' },
    creatorCollateralTokenAccount: addr(71), componentRecipes: [null, 'native-bounded'], components: [
      { feedId: ids[0]!, sourceConfig: addr(84), quantityX64: 1n << 64n },
      { feedId: addr(91), sourceConfig: addr(92), quantityX64: 1n << 64n, createClassic: { baseMint: c.baseMint, ticker: 'KIDN', pool, policy, variant: 3,
        identity: { asset: addr(93), agentUri: '' } } }] };
  const spy = vi.spyOn(review, 'prepareReview').mockImplementation(async (a) => ({ step: a.step, review: { simulation: { contextSlot: 9n } },
    transaction: { serializedTransaction: new Uint8Array(900), packet: { accountCount: 20, instructionCount: 1, signatureCount: 1 } } }) as never);
  const observe = vi.spyOn(review, 'observeMimirBetaReceiptChain').mockResolvedValue([{ state: 'finalized' }] as never);
  const several = store.get(feeds[0]!)!;
  store.delete(feeds[0]!);
  await expect(prepareV1CompositeFeedJourney(deps(rpc), { input } as never, rpc as never)).rejects.toThrow('V1 composite component is not a V1 Classic feed');
  store.set(feeds[0]!, several);
  const first = await prepareV1CompositeFeedJourney(deps(rpc), { input } as never, rpc as never);
  store.set(feeds[1]!, child);
  const state = { schema: 'mimir-beta-composite-journey-state', version: 1, intentHash: first.intentHash, inputRevision: 0, operations: [
    { operationId: 'child:1', definitionHash: '', identity: input.components[1]!.createClassic!.identity, canonicalDraftJson: (await review.createDraftHash({ variant: 3 })).canonicalDraftJson,
      receipts: [{ signature: 'sig', stepId: 'classic:activate' }] }] };
  const j = await prepareV1CompositeFeedJourney(deps(rpc), { input, state } as never, rpc as never).finally(() => { spy.mockRestore(); observe.mockRestore(); });
  const plan = await V1.planMimirV1Mode7CompositeCreation({ programId, payer, ticker: 'CPMMJ', quoteMint, read: async (a) => store.get(a)?.data ?? null,
    children: feeds.map((feed) => ({ feed, quantityX64: 1n << 64n })), priceExponent: compositePolicy.priceExponent });
  expect([first.next?.operationId, j.next?.operationId, j.next?.plan.feed]).toEqual(['child:1', 'root', plan.composite]);
  expect([first.root?.feedId, first.root?.feed, j.root?.feedId, j.root?.feed]).toEqual([plan.feedId, plan.composite, plan.feedId, plan.composite]);
});

it('a new one-pool child beside an existing multi-pool feed: the journey names the index CREATE_COMPOSITE creates once the child exists', async () => {
  const load = (name: string) => JSON.parse(readFileSync(`tests/fixtures/v1Refresh/${name}.json`, 'utf8'));
  const bytesOf = (f: { accounts: Record<string, { data: string }>; request: { feed: string } }) => Uint8Array.from(Buffer.from(f.accounts[f.request.feed]!.data, 'base64'));
  const sources = load('usdc_2src_clmm_orca'), two = bytesOf(sources), one = bytesOf(load('sol_usdc_clmm'));
  const quoteMint = V1.mimirV1ClassicPublishedQuote(two);
  const fixture = await makeBetaCaptureFixture('raydium-clmm', { seed: 17, baseMint: fixtureAddress(191), quoteMint });
  const c = await decodeMimirBetaCaptureCandidate(fixture.input);
  const pool = { eligibility: 'eligible', family: 'raydium-clmm', programId: c.programId, pool: c.pool, descriptorId: c.descriptorId,
    descriptorHash: c.descriptorHash, readPlan: fixture.input.expectedPlan, canonicalMint0: c.canonicalMint0, canonicalMint1: c.canonicalMint1,
    canonicalPairKey: c.canonicalPairKey, direction: 'quote-per-base', baseMint: c.baseMint, quoteMint: c.quoteMint, baseVault: c.baseVault,
    quoteVault: c.quoteVault, adapterVersion: c.adapterVersion, token2022Mint: c.token2022Mint, token2022PolicyHash: c.token2022PolicyHash,
    minLiquidityNative: 1n, minDepthTo50BpsNative: 1_000n, observedSlot: 1n, validThroughSlot: 2n, evidenceHash: 'a'.repeat(64), creation: fixture.creation } as MimirBetaEligiblePool;
  const store = new Map<Address, Acc>(Object.entries(sources.accounts as Record<string, { owner: string; data: string }>).map(([a, x]) =>
    [a as Address, { owner: x.owner as Address, executable: false, data: Uint8Array.from(Buffer.from(x.data, 'base64')) }]));
  for (const x of fixture.fixtureAccounts) store.set(x.address, x);
  if (!store.has(c.baseMint)) store.set(c.baseMint, mint(9));
  const multiId = addr(87), childId = await V1.deriveMimirV1ClassicFeedId(c.baseMint, c.quoteMint, 3);
  const [multiFeed] = await V1.findMimirV1ClassicFeedPda(programId, multiId), [childFeed] = await V1.findMimirV1ClassicFeedPda(programId, childId);
  two.set(getAddressEncoder().encode(multiFeed), 48); two.set(getAddressEncoder().encode(multiId), 16);
  one.set(getAddressEncoder().encode(childFeed), 48); one.set(getAddressEncoder().encode(childId), 16);
  store.set(multiFeed, { owner: programId, executable: false, data: two });
  const rpc = await chain(store);
  await asTreasury(store);
  const input = { authority: payer, ticker: 'MIXN', quoteMint, displayName: '', policy: compositePolicy, identity: { asset: addr(90), agentUri: '' },
    creatorCollateralTokenAccount: addr(71), components: [
      { feedId: multiId, sourceConfig: addr(84), quantityX64: 1n << 64n },
      { feedId: addr(91), sourceConfig: addr(92), quantityX64: 1n << 64n, createClassic: { baseMint: c.baseMint, ticker: 'KIDS', pool, policy, variant: 3,
        identity: { asset: addr(93), agentUri: '' } } }] };
  const spy = vi.spyOn(review, 'prepareReview').mockImplementation(async (a) => ({ step: a.step, review: { simulation: { contextSlot: 9n } },
    transaction: { serializedTransaction: new Uint8Array(900), packet: { accountCount: 20, instructionCount: 1, signatureCount: 1 } } }) as never);
  const observe = vi.spyOn(review, 'observeMimirBetaReceiptChain').mockResolvedValue([{ state: 'finalized' }] as never);
  const first = await prepareV1CompositeFeedJourney(deps(rpc), { input } as never, rpc as never);
  store.set(childFeed, { owner: programId, executable: false, data: one });
  const state = { schema: 'mimir-beta-composite-journey-state', version: 1, intentHash: first.intentHash, inputRevision: 0, operations: [
    { operationId: 'child:1', definitionHash: '', identity: input.components[1]!.createClassic!.identity, canonicalDraftJson: (await review.createDraftHash({ variant: 3 })).canonicalDraftJson,
      receipts: [{ signature: 'sig', stepId: 'classic:activate' }] }] };
  const j = await prepareV1CompositeFeedJourney(deps(rpc), { input, state } as never, rpc as never).finally(() => { spy.mockRestore(); observe.mockRestore(); });
  const plan = await V1.planMimirV1Mode7CompositeCreation({ programId, payer, ticker: 'MIXN', quoteMint, read: async (a) => store.get(a)?.data ?? null,
    children: [{ feed: multiFeed, quantityX64: 1n << 64n }, { feed: childFeed, quantityX64: 1n << 64n, embedded: true }], priceExponent: compositePolicy.priceExponent });
  expect([first.next?.operationId, j.next?.operationId, j.next?.plan.feed]).toEqual(['child:1', 'root', plan.composite]);
  expect([first.root?.feedId, first.root?.feed, j.root?.feedId, j.root?.feed]).toEqual([plan.feedId, plan.composite, plan.feedId, plan.composite]);
});
