import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { getAddressDecoder, getAddressEncoder, isOffCurveAddress, type Address } from '@solana/kit';
import { expect, it, vi } from './vitest.js';
import * as V1 from '../../src/v1/index.js';
import { mock } from 'node:test';
import { decodeMimirBetaCaptureCandidate, MIMIR_BETA_SPL_TOKEN_PROGRAM_ID } from '../../src/beta/capture.js';
import type { MimirBetaEligiblePool } from '../../src/beta/discovery.js';
import { MimirBetaError } from '../../src/beta/errors.js';
import { mimirAutoClassicPolicy, mimirAutoCompositePolicy, mimirAutoPriceExponent } from '../../src/beta/params.js';
import * as Helpers from '../../src/create/helpers.js';
import * as Decoders from '../../src/v1/decoders.js';
import * as Build from '../../src/v1/build.js';
import * as TxV1 from '../../src/beta/transactionV1.js';
import { UnpriceableFeedError } from '../../src/create/errors.js';
import { MIMIR_BETA_SYSTEM_PROGRAM_ID as SYSTEM } from '../../src/beta/deployment.js';
import { makeBetaCaptureFixture } from '../fixtures/betaCaptureFixtures.js';
import { firstPriceFeed, freshFirstPrice, slotSamples } from './first-price-sim.js';
import { clockAtSlot } from '../helpers/clockAtSlot.js';
const { medianX64, readPoolPrices, USDC_QUOTE_MINT } = Helpers;

const seen = { widths: [] as number[][], solRows: 1, fail: null as Error | null,
  malformed: null as string | null, buildFail: false, compiles: 0, noPrices: false, tooLarge: null as readonly object[] | ((ix: { programAddress: string; data: Uint8Array }) => boolean) | null,
  payers: [] as string[] };
const at = (path: string) => new URL(path, import.meta.url).href;
mock.module(at('../../src/create/helpers.ts'), { namedExports: { ...Helpers,
  readPoolPrices: (...args: Parameters<typeof Helpers.readPoolPrices>) => seen.noPrices ? Promise.resolve(new Map()) : Helpers.readPoolPrices(...args) } });
mock.module(at('../../src/v1/decoders.ts'), { namedExports: { ...Decoders, decodeV1ClassicFeed: (...args: Parameters<typeof Decoders.decodeV1ClassicFeed>) => {
  if (args[1] === seen.malformed) throw new Error('malformed sol feed');
  const f = Decoders.decodeV1ClassicFeed(...args);
  const k = seen.solRows;
  return k === 1 || f.header.n !== 1 ? f : { ...f, header: { ...f.header, n: k }, rows: Array(k).fill({ ...f.rows[0]!, descriptor: { ...f.rows[0]!.descriptor, externalWidth: 8 } }), memberships: Array(k).fill(f.memberships[0]) };
} } });
mock.module(at('../../src/v1/build.ts'), { namedExports: { ...Build, buildMimirV1FusedClassicRefreshInstruction: (...args: Parameters<typeof Build.buildMimirV1FusedClassicRefreshInstruction>) => {
  if (seen.buildFail) throw new Error('builder failed');
  return Build.buildMimirV1FusedClassicRefreshInstruction(...args);
} } });
mock.module(at('../../src/beta/transactionV1.ts'), { namedExports: { ...TxV1, compileMimirBetaTransactionV1: (...args: Parameters<typeof TxV1.compileMimirBetaTransactionV1>) => {
  seen.compiles++; seen.payers.push(args[0].feePayer);
  const tooLarge = seen.tooLarge;
  if (tooLarge && args[0].instructions.some((ix) => typeof tooLarge === 'function' ? tooLarge(ix as never) : tooLarge.includes(ix))) return Promise.reject(new MimirBetaError('TRANSACTION_TOO_LARGE', 'too large'));
  return TxV1.compileMimirBetaTransactionV1(...args);
} } });
let next = 1;
/** The app mocked web3.js `mimirV1RowVectors`; the moved code takes it as `deps.rowVectors`. */
const rowVectors = async (rows: readonly { descriptor: { externalWidth: number } }[]) => {
  if (seen.fail) throw seen.fail;
  seen.widths.push(rows.map((r) => r.descriptor.externalWidth));
  return rows.map((r) => Array.from({ length: r.descriptor.externalWidth }, () => {
    const b = new Uint8Array(32); new DataView(b.buffer).setUint32(0, next++); b[31] = 9; return getAddressDecoder().decode(b); }));
};
const { classicLiveGap, draftV1Classic, liveGapRefusal, noPriceWords, prepareV1SimpleFeed, toleranceLine } = await import('../../src/create/v1-create.js');
type V1ClassicRefreshReads = import('../../src/create/v1-create.js').V1ClassicRefreshReads;

const addr = (byte: number): Address => getAddressDecoder().decode(Uint8Array.from({ length: 32 }, () => byte));
const TOKEN = MIMIR_BETA_SPL_TOKEN_PROGRAM_ID as Address;
/** The program id the app's vendored SDK carried (hMuPD): the specs sha below are the app's, byte for byte. */
const CLOSED_SPEC_PROGRAM_ID = 'hMuPDstPQEb5uaYc6d5N18Rz4srL1Bewc5fYibMimiR' as Address;
const programId = CLOSED_SPEC_PROGRAM_ID, payer = addr(50), cola = addr(51);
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
  const clock = new Uint8Array(40); new DataView(clock.buffer).setBigUint64(0, 9n, true); new DataView(clock.buffer).setBigInt64(32, 20n, true);
  const clockId = 'SysvarC1ock11111111111111111111111111111111' as Address;
  if (!store.has(clockId)) store.set(clockId, { owner: 'Sysvar1111111111111111111111111111111111111' as Address, executable: false, data: clock });
  const info = (x: Address) => { const v = store.get(x); return v ? { owner: v.owner, executable: v.executable, lamports: 1n, rentEpoch: 0n,
    space: BigInt(v.data.length), data: [Buffer.from(v.data).toString('base64'), 'base64'] } : null; };
  const ctx = { context: { slot: 9n } };
  const slices: unknown[] = [];
  return { slices, getSlot: () => ({ send: async () => 9n }), getRecentPerformanceSamples: slotSamples, simulateTransaction: freshFirstPrice, getAccountInfo: (x: Address, c?: { dataSlice?: unknown }) => ({ send: async () => { slices.push(c?.dataSlice); return { ...ctx, value: info(x) }; } }),
    getMultipleAccounts: (xs: readonly Address[], c?: { dataSlice?: unknown }) => ({ send: async () => { slices.push(c?.dataSlice); return { ...ctx, value: xs.map(info) }; } }), sendTransaction: vi.fn() };
}
const deployment = { mimirProgramId: programId, cluster: 'localnet', mplCoreProgramId: V1.MIMIR_V1_MPL_CORE_PROGRAM_ID };
const reach = { rpcUrl: 'http://127.0.0.1:8899', rowVectors };

const SOL = 'So11111111111111111111111111111111111111112' as Address;

type Family = 'raydium-clmm' | 'raydium-cpmm' | 'orca-whirlpool';
async function shape(families: Family | readonly Family[], n: number, solQuoted = false) {
  const store = new Map<Address, Acc>(), pools: MimirBetaEligiblePool[] = [];
  const [solFeed] = await V1.findMimirV1SolFeedPda(programId, USDC_QUOTE_MINT);
  if (solQuoted) {
    const bytes = new Uint8Array(readFileSync('tests/fixtures/layout_v1/classic/reference_usdc_cpmm_m0.bin'));
    bytes.set(getAddressEncoder().encode(solFeed), 48);
    bytes.set(getAddressEncoder().encode(await V1.deriveMimirV1ClassicFeedId(SOL, USDC_QUOTE_MINT, 0)), 16);
    const image = V1.decodeV1ClassicFeed(bytes).definition.feedImage;
    const at = bytes.findIndex((_, i) => image.every((b, j) => bytes[i + j] === b));
    bytes.set(getAddressEncoder().encode(SOL), at + 48);
    const d = V1.V1Layout.CLASSIC_ROWS + V1.V1Layout.ROW_DESCRIPTOR;
    bytes[d + V1.V1Layout.D_MODE] = 2; bytes[d + V1.V1Layout.D_ADAPTER_TYPE] = 1; bytes[d + V1.V1Layout.D_ADAPTER_VERSION] = 0;
    store.set(solFeed, { owner: programId, executable: false, data: bytes });
  }
  for (let i = 0; i < n; i++) {
    const family = typeof families === 'string' ? families : families[i]!;
    const fixture = await makeBetaCaptureFixture(family, { seed: typeof families === 'string' ? 11 + i : 11 + i * 7, ...(solQuoted ? { quoteMint: SOL, quoteDecimals: 9 } : {}) });
    const c = await decodeMimirBetaCaptureCandidate(fixture.input);
    pools.push({ eligibility: 'eligible', family, programId: c.programId, pool: c.pool, descriptorId: c.descriptorId,
      descriptorHash: c.descriptorHash, readPlan: fixture.input.expectedPlan, canonicalMint0: c.canonicalMint0, canonicalMint1: c.canonicalMint1,
      canonicalPairKey: c.canonicalPairKey, direction: 'quote-per-base', baseMint: c.baseMint, quoteMint: c.quoteMint, baseVault: c.baseVault,
      quoteVault: c.quoteVault, adapterVersion: c.adapterVersion, token2022Mint: c.token2022Mint, token2022PolicyHash: c.token2022PolicyHash,
      minLiquidityNative: 1n, minDepthTo50BpsNative: 1_000n, observedSlot: 1n, validThroughSlot: 2n, evidenceHash: 'a'.repeat(64), creation: fixture.creation } as MimirBetaEligiblePool);
    for (const x of fixture.fixtureAccounts) store.set(x.address, x);
    if (!store.has(c.baseMint)) store.set(c.baseMint, mint(9));
    if (!store.has(c.quoteMint)) store.set(c.quoteMint, mint(6));
  }
  const rpc = await chain(store);
  const args = { authority: payer, ticker: 'FIT', baseMint: pools[0]!.baseMint, quoteMint: pools[0]!.quoteMint, pools, policy,
    ...(solQuoted ? { solConversionSourceConfig: solFeed } : {}) } as never;
  return { rpc, args, store };
}

it('a Classic whose minimal first refresh locks more than 64 accounts is refused before any signature', async () => {
  const { rpc, args } = await shape('raydium-clmm', 4, true);
  seen.widths = []; seen.solRows = 5;
  const input = { ...args as object, allowCollateralFunding: true, refreshFitReads: new Map() } as never;
  const refused = await prepareV1SimpleFeed({ deployment, rpc, ...reach } as never, input).catch((e: unknown) => e);
  await expect(prepareV1SimpleFeed({ deployment, rpc, ...reach } as never, input)).rejects.toMatchObject({ code: 'TRANSACTION_TOO_LARGE' });
  expect(refused).toBeInstanceOf(MimirBetaError);
  expect((refused as MimirBetaError).code).toBe('TRANSACTION_TOO_LARGE');
  expect((refused as MimirBetaError).message).toContain('64 accounts');
  expect(seen.widths).toHaveLength(1);
  expect(seen.widths[0]!.reduce((a, b) => a + b, 0) + 5).toBe(73);
  expect(rpc.sendTransaction).not.toHaveBeenCalled();
  const pools = (args as { pools: MimirBetaEligiblePool[] }).pools.map((p) => p.pool);
  expect((refused as MimirBetaError).details).toEqual({ size: { keys: 72, bytes: null, maxKeys: 64, maxBytes: 4096 }, pools: [pools[0]] });
  // The pool named is the one with the most accounts of its own: removing the CPMM pool (4) leaves 65 accounts, a CLMM pool (7) leaves 62.
  const mixed = await shape(['raydium-cpmm', 'raydium-clmm', 'raydium-clmm', 'raydium-clmm'], 4, true);
  const cpmm = await prepareV1SimpleFeed({ deployment, rpc: mixed.rpc, ...reach } as never, { ...mixed.args as object, allowCollateralFunding: true, refreshFitReads: new Map() } as never)
    .catch((e: unknown) => e) as MimirBetaError;
  expect([cpmm.code, cpmm.details]).toEqual(['TRANSACTION_TOO_LARGE', { size: { keys: 69, bytes: null, maxKeys: 64, maxBytes: 4096 }, pools: [(mixed.args as { pools: MimirBetaEligiblePool[] }).pools[1]!.pool] }]);
  expect(cpmm.message).toContain('Remove the Raydium CLMM pool 2Him…cz1j first (7 accounts of its own)');
  seen.solRows = 1;
});

const ixImage = (core: readonly { programAddress: string; accounts: readonly { address: string; isSigner: boolean; isWritable: boolean }[]; data: Uint8Array }[]) => core.map((ix) => [ix.programAddress, ix.accounts.map((m) => [m.address, m.isSigner, m.isWritable]), ix.data]);
/** The SDK's own CREATE for the policy the app sealed: the app passes it through unchanged. */
const sdkCore = async (rpc: object, args: object, d: Awaited<ReturnType<typeof draftV1Classic>>) => {
  const a = args as { baseMint: Address; quoteMint: Address; pools: MimirBetaEligiblePool[]; solConversionSourceConfig?: Address };
  const sdk = await V1.prepareMimirV1ClassicCreation(rpc as never, { programId, payer, ticker: 'FIT', baseMint: a.baseMint, quoteMint: a.quoteMint, pools: a.pools,
    policy: d.v1.policy, variant: d.v1.definition.variant, cluster: 'localnet', ...(a.solConversionSourceConfig ? { solFeed: a.solConversionSourceConfig } : {}) });
  return sha(ixImage(sdk.plan.instructions));
};
const sha = (x: unknown) => createHash('sha256').update(JSON.stringify(x, (_k, v) => typeof v === 'bigint' ? `${v}n` : v instanceof Uint8Array ? Buffer.from(v).toString('hex') : v)).digest('hex');
it.each([
  ['raydium-cpmm', 5, true, 'f22e77b0dfc74d09d0f9f5563b3b99cfb9a863b23d9a0d8c5b086d748773b47e', '7249534958b0b3b9a5eba54dc42500e07d4cf621b5726be6b9e40b3b200f75a5', 9043],
  ['raydium-clmm', 4, true, '85faeeb06c5e98011a4260165620b8928a1a6eb7141cbfc8566d81a949bb35ac', 'adc5991a46eb309ea3cd37d7feff44d6ecc6c0e53f3592693536d06d88c07224', 8095],
  ['raydium-clmm', 1, false, '1fa71b433f6019096cc8425d8f760fa3dfb24297bfaa0396986e63acda6a821d', '0d1349dc88e79c487dd723db8ab39754e212a4d5b0d1ba569e37a5bbd878bf4b', 2506]
] as const)('a %s N%i (SOL-quoted %s) Classic fits and its creation transaction is the SDK CREATE for the sealed auto policy', async (family, n, sol, _core, specs, exactLen) => {
  const { rpc, args } = await shape(family, n, sol);
  seen.widths = [];
  const guarded = await draftV1Classic({ deployment, rpc, ...reach } as never, args);
  expect(seen.widths).toHaveLength(1);
  expect(sha(ixImage(guarded.core))).toBe(await sdkCore(rpc, args, guarded));
  expect([guarded.v1.policy.maxSnapshotAgeSlots, guarded.v1.policy.maxSourceActivityAgeSlots, guarded.v1.policy.minCoverageRatioBps, guarded.v1.policy.maxDispersionBps])
    .toEqual([150, 65_535, 8_000, n > 1 ? 200 : 100]);
  expect(sha(guarded.specs)).toBe(specs);
  expect(guarded.v1.exactLen).toBe(exactLen);
});

it('a Classic whose refresh check fails is refused with that error, not as too large, before any signature', async () => {
  const { rpc, args } = await shape('raydium-clmm', 1);
  seen.fail = new Error('row read failed');
  const refused = await prepareV1SimpleFeed({ deployment, rpc, ...reach } as never, args).catch((e: unknown) => e);
  seen.fail = null;
  expect((refused as Error).message).toBe('PLAN_STALE:row read failed');
  expect((refused as MimirBetaError).code).not.toBe('TRANSACTION_TOO_LARGE');
  expect(rpc.sendTransaction).not.toHaveBeenCalled();
});

it.each(['malformed SOL feed', 'refresh builder exception'] as const)('a Classic whose %s fails the refresh check is refused with that error, before any compile or signature', async (kind) => {
  const { rpc, args } = await shape('raydium-clmm', 1, true);
  const [solFeed] = await V1.findMimirV1SolFeedPda(programId, USDC_QUOTE_MINT);
  if (kind === 'malformed SOL feed') seen.malformed = solFeed; else seen.buildFail = true;
  seen.compiles = 0;
  const refused = await prepareV1SimpleFeed({ deployment, rpc, ...reach } as never, args).catch((e: unknown) => e);
  seen.malformed = null; seen.buildFail = false;
  expect((refused as Error).message).toBe(kind === 'malformed SOL feed' ? 'PLAN_STALE:malformed sol feed' : 'PLAN_STALE:builder failed');
  expect((refused as MimirBetaError).code).not.toBe('TRANSACTION_TOO_LARGE');
  expect(seen.compiles).toBe(0);
  expect(rpc.sendTransaction).not.toHaveBeenCalled();
});

it('a SOL-quoted Classic prepares whatever the SOL feed snapshot says, without reading it', async () => {
  const [solFeed] = await V1.findMimirV1SolFeedPda(programId, USDC_QUOTE_MINT);
  const L = V1.V1Layout as unknown as Record<string, number>;
  for (const mutate of [(d: Uint8Array) => new DataView(d.buffer).setBigUint64(L.OFFSET_VALID_UNTIL_SLOT!, 1n, true),
    (d: Uint8Array) => { d[L.OFFSET_STATUS!] = 1; }, (d: Uint8Array) => { d[L.OFFSET_LB_PRICE_STATE!] = 2; }]) {
    const { rpc, args, store } = await shape('raydium-clmm', 4, true);
    mutate(store.get(solFeed)!.data);
    seen.widths = [];
    const guarded = await draftV1Classic({ deployment, rpc, ...reach } as never, args);
    expect(sha(ixImage(guarded.core))).toBe(await sdkCore(rpc, args, guarded));
    expect(rpc.slices.every((slice) => slice === undefined)).toBe(true);
  }
});

const CPMM_N5: Family[] = ['raydium-clmm', 'raydium-clmm', 'raydium-clmm', 'raydium-clmm', 'raydium-cpmm'];
it('an N5 Classic too large to create is refused naming its size, the limit and the pool to remove first, not the generic copy', async () => {
  const { rpc, args } = await shape(CPMM_N5, 5);
  const refused = await prepareV1SimpleFeed({ deployment, rpc, ...reach } as never, args).catch((e: unknown) => e);
  expect((refused as MimirBetaError).code).toBe('CREATION_TOO_LARGE');
  // Measured with the same builder without each pool in turn: the named pool is the one whose removal leaves the fewest bytes, and the rest fit.
  const given = args as unknown as { pools: MimirBetaEligiblePool[] };
  const without = await Promise.all(given.pools.map((_, i) => draftV1Classic({ deployment, rpc, ...reach } as never,
    { ...given, pools: given.pools.filter((_, j) => j !== i) } as never).then((d) => d.v1.plan.size)));
  expect(without.every((w) => w.fits)).toBe(true);
  const i = without.findIndex((w) => w.bytes === Math.min(...without.map((x) => x.bytes!))), named = given.pools[i]!;
  const { bytes, keys, remove } = refused as V1.MimirV1CreationTooLargeError, short = Helpers.shortAddress(named.pool), venue = Helpers.venueLabel(named.family);
  expect(remove).toEqual({ pools: 5, pool: short, address: named.pool, venue, bytes: without[i]!.bytes, keys: without[i]!.keys });
  expect((refused as MimirBetaError).details).toEqual({ size: { keys, bytes: bytes ?? null, maxKeys: 64, maxBytes: 4_096 }, pools: [named.pool] });
  expect((refused as Error).message).toBe(`CREATION_TOO_LARGE:5 pools need a creation transaction of ${bytes === undefined ? '' : `${bytes} bytes and `}${keys} accounts; one transaction allows 4096 bytes and 64 accounts. `
    + `Remove the ${venue} pool ${short} first: it adds the most (without it, ${without[i]!.bytes} bytes and ${without[i]!.keys} accounts)`);
  expect(rpc.sendTransaction).not.toHaveBeenCalled();
});

it('a refresh check failure that is not a typed SDK or network error is refused as moved prices, never the generic copy', async () => {
  const { rpc, args } = await shape('raydium-clmm', 1);
  seen.fail = new RangeError('offset out of range');
  const refused = await prepareV1SimpleFeed({ deployment, rpc, ...reach } as never, args).catch((e: unknown) => e);
  seen.fail = null;
  expect((refused as MimirBetaError).code).toBe('PLAN_STALE');
  expect(rpc.sendTransaction).not.toHaveBeenCalled();
});

it('one SOL-funded preparation reuses validated refresh reads across preflight, funding and creation, but still compiles every shape', async () => {
  const { rpc, args } = await shape('raydium-clmm', 1, true);
  const [solFeed] = await V1.findMimirV1SolFeedPda(programId, USDC_QUOTE_MINT);
  const reads: V1ClassicRefreshReads = new Map();
  const accountRead = vi.spyOn(rpc, 'getMultipleAccounts');
  seen.widths = []; seen.compiles = 0;
  const input = { ...args as object, allowCollateralFunding: true, refreshFitReads: reads } as never;
  for (let phase = 0; phase < 3; phase++) await draftV1Classic({ deployment, rpc, ...reach } as never, input);
  expect(seen.widths).toHaveLength(1);
  expect(seen.compiles).toBe(3);
  expect(accountRead.mock.calls.filter(([xs]) => xs.length === 1 && xs[0] === solFeed)).toHaveLength(0);
  await draftV1Classic({ deployment, rpc, ...reach } as never, { ...input as object, refreshFitReads: new Map() } as never);
  expect(seen.widths).toHaveLength(2);
  const laterRpc = new Proxy(rpc, { get(target, key) {
    const method = Reflect.get(target, key);
    if (typeof method !== 'function' || key === 'sendTransaction') return method;
    return (...params: unknown[]) => ({ send: async () => {
      const result = await (Reflect.apply(method, target, params) as { send(): Promise<object> }).send();
      if (key === 'getMultipleAccounts') (result as { value: unknown[] }).value = clockAtSlot(params[0] as string[], (result as { value: unknown[] }).value, 10n);
      return key === 'getSlot' ? 10n : { ...result, context: { slot: 10n } };
    } });
  } });
  await draftV1Classic({ deployment, rpc: laterRpc, ...reach } as never, input);
  expect(seen.widths).toHaveLength(3);
});

const simulated = (value: object) => (_wire: string, c?: { minContextSlot?: bigint }) => ({ send: async () => ({ context: { slot: c?.minContextSlot ?? 9n }, value }) });
it('the first-price gate refuses a Classic whose CREATE + first refresh is not Fresh before any approval, naming metric, value and limit', async () => {
  const { rpc, args } = await shape('raydium-clmm', 2);
  const d = await draftV1Classic({ deployment, rpc, ...reach } as never, args);
  const r = rpc as unknown as { simulateTransaction: unknown };
  const degraded = firstPriceFeed(d.v1.feed, 0n, 1);
  new DataView(degraded.buffer).setUint16(180, 3, true); degraded[186] = 1; new DataView(degraded.buffer).setUint16(250, 250, true);
  r.simulateTransaction = simulated({ err: null, accounts: [{ data: [Buffer.from(degraded).toString('base64'), 'base64'] }] });
  const refused = await d.gate().catch((e: unknown) => e);
  expect(refused).toBeInstanceOf(UnpriceableFeedError);
  expect((refused as Error).message).toBe(`FIT: pools 2.5% from their median · limit ${d.v1.policy.maxDispersionBps / 100}%. Choose other pools. Nothing was sent.`);
  degraded.fill(0, 250, 252);
  r.simulateTransaction = simulated({ err: null, accounts: [{ data: [Buffer.from(degraded).toString('base64'), 'base64'] }] });
  const conditioned = await d.gate().catch((e: Error) => e) as Error;
  expect([conditioned.message, conditioned.cause]).toEqual([`FIT · ${Helpers.rowLabel(Decoders.decodeV1ClassicFeed(degraded, d.v1.feed).rows[0]!)}: pool paused, vault frozen. Choose other pools. Nothing was sent.`,
    'status 1, conditions 3, conditioned rows 1']);
  // TxV1 folds the ComputeBudget instruction into its config: the compiled message is [...core, refresh].
  r.simulateTransaction = simulated({ err: { InstructionError: [d.core.length, { Custom: 15 }] }, logs: [] });
  const named = await d.gate().catch((e: Error) => e) as Error;
  expect([named.message, named.cause]).toEqual(['FIT: its first price fails (StaleSourceActivity). Choose other pools. Nothing was sent.', `{"InstructionError":[${d.core.length},{"Custom":15}]}`]);
  // A simulation that returns no post-state gives no verdict: a named warning, not a refusal.
  r.simulateTransaction = simulated({ err: null, accounts: [null] });
  await expect(d.gate()).resolves.toMatchObject({ unchecked: 'FIT: its simulation returned no account' });
  r.simulateTransaction = simulated({ err: { InstructionError: [d.core.length - 1, { Custom: 1 }] }, logs: [] });
  await expect(d.gate()).resolves.toMatchObject({ instruction: { data: expect.any(Uint8Array) }, rows: 2 });
  expect(rpc.sendTransaction).not.toHaveBeenCalled();
});

const HBYR_RING = Decoders.decodeV1ClassicFeed(Buffer.from((JSON.parse(readFileSync('tests/fixtures/hbyr/accounts.json', 'utf8')) as {
  accounts: Record<string, { data: string }> }).accounts['5KbBKhTFc7UmL7676Gzrm16yFwbGqk3z7ZqPNS9msXtX']!.data, 'base64')).rows[0]!.ring;
/** A first-price post-state with a mainnet ring at `confidenceBps`: Fresh at `price`, else Degraded with `conditions` on its row. */
const firstPrice = (feed: Address, o: Readonly<{ price?: number; conditions?: number; confidenceBps?: number }> = {}) => {
  const b = firstPriceFeed(feed, o.conditions ? 0n : 1n, o.conditions ? 1 : 0), v = new DataView(b.buffer);
  const x64 = BigInt(Math.round((o.price ?? 1) * 1e6)) * (1n << 64n) / 1_000_000n;
  v.setBigUint64(200, x64 & ((1n << 64n) - 1n), true); v.setBigUint64(208, x64 >> 64n, true);
  if (o.conditions) { v.setUint16(180, o.conditions, true); b[186] = 1; }
  const ring = Decoders.decodeV1ClassicFeed(b, feed).rows[0]!.ring.byteOffset;
  b.set(HBYR_RING, ring);
  v.setUint16(ring + 104, o.confidenceBps ?? 10, true); v.setUint16(ring + 376, o.confidenceBps ?? 10, true);
  return b;
};
/** simulateTransaction answering call k with `states[k]`: a post-state, or an error. */
const answers = (states: readonly (Uint8Array | { err: object })[], wires: string[]) => (wire: string) => ({ send: async () => {
  const next = states[wires.push(wire) - 1];
  return { context: { slot: 9n }, value: next instanceof Uint8Array ? { err: null, accounts: [{ data: [Buffer.from(next).toString('base64'), 'base64'] }] } : { ...next, logs: [] } };
} });

it('a split creation refuses where the fused first price would, before CREATE: each row alone, then the cross-row rule (sets that fit one transaction, fresh and refused)', async () => {
  const NOT_READY = 256, PAUSED = 1, groups: Family[] = ['orca-whirlpool', 'raydium-clmm'];
  const name = (args: unknown, i: number) => { const pool = (args as { pools: MimirBetaEligiblePool[] }).pools[i]!; return `FIT · ${Helpers.venueLabel(pool.family)} pool ${Helpers.shortAddress(pool.pool)}`; };
  // `fused`: the program's post-state for the set (classic_refresh.rs): a stamped row is Degraded with its condition; an all-spot dispersion
  // or confidence refusal is NOT_READY over every row. `alone`: each row's own CREATE + first refresh. Two venue groups weigh 5,000 bps each.
  const cases: readonly { name: string; families: Family[]; alone: (cap: number) => object[]; fused: (cap: number) => object; words: ((args: unknown, cap: number) => string) | null }[] = [
    { name: 'two venue groups 2% apart', families: groups, alone: () => [{ price: 1 }, { price: 1.02 }], fused: () => ({}), words: null },
    { name: 'two venue groups 5% apart', families: groups, alone: () => [{ price: 1 }, { price: 1.05 }], fused: () => ({ conditions: NOT_READY }),
      words: (args) => `${name(args, 0)}: 2.43% from the pools' median · limit 2%. Choose other pools. Nothing was sent.` },
    { name: 'a paused pool', families: groups, alone: () => [{ price: 1 }, { conditions: PAUSED }], fused: () => ({ conditions: PAUSED }),
      words: (args) => `${name(args, 1)}: pool paused. Choose other pools. Nothing was sent.` },
    { name: 'a pool over its confidence limit', families: groups, alone: (cap) => [{ conditions: NOT_READY, confidenceBps: cap + 100 }, { price: 1 }],
      fused: (cap) => ({ conditions: NOT_READY, confidenceBps: cap + 100 }),
      words: (args, cap) => `${name(args, 0)}: confidence ${(cap + 100) / 100}% · limit ${cap / 100}%. Choose other pools. Nothing was sent.` },
    { name: 'one venue group 50% apart, one row kept', families: ['raydium-clmm', 'raydium-cpmm'], alone: () => [{ price: 1 }, { price: 1.5 }], fused: () => ({}), words: null },
  ];
  for (const c of cases) {
    const { rpc, args } = await shape(c.families, 2);
    const d = await draftV1Classic({ deployment, rpc, ...reach } as never, args), cap = d.v1.policy.maxConfidenceBps;
    const r = rpc as unknown as { simulateTransaction: unknown }, fusedWires: string[] = [], splitWires: string[] = [];
    r.simulateTransaction = answers([firstPrice(d.v1.feed, c.fused(cap))], fusedWires);
    const fused = await d.gate().then(() => null, (e: Error) => e);
    seen.tooLarge = d.core; seen.widths = [];
    r.simulateTransaction = answers(c.alone(cap).map((o) => firstPrice(d.v1.feed, o)), splitWires);
    const split = await d.gate().then(() => null, (e: Error) => e).finally(() => { seen.tooLarge = null; });
    expect([c.name, fusedWires.length, splitWires.length, seen.widths.map((w) => w.length), fused === null, split === null])
      .toEqual([c.name, 1, 2, [1, 1], c.words === null, c.words === null]);
    if (c.words) { expect(split).toBeInstanceOf(UnpriceableFeedError); expect(split!.message).toBe(c.words(args, cap)); }
    expect(rpc.sendTransaction).not.toHaveBeenCalled();
  }
  // Out of compute together is the split route too; a one-row CREATE that fails alone gives no verdict.
  const { rpc, args } = await shape(groups, 2);
  const d = await draftV1Classic({ deployment, rpc, ...reach } as never, args), r = rpc as unknown as { simulateTransaction: unknown }, wires: string[] = [];
  r.simulateTransaction = answers([{ err: { InstructionError: [d.core.length, 'ComputationalBudgetExceeded'] } }, firstPrice(d.v1.feed),
    firstPrice(d.v1.feed, { conditions: PAUSED })], wires);
  await expect(d.gate()).rejects.toThrow(`${name(args, 1)}: pool paused. Choose other pools. Nothing was sent.`);
  expect(wires).toHaveLength(3);
  // A row without a verdict keeps every other row's verdict: a refusal still refuses, and a set with no refusal names the unchecked row.
  seen.tooLarge = d.core; wires.length = 0;
  r.simulateTransaction = answers([{ err: { InstructionError: [0, { Custom: 1 }] } }, firstPrice(d.v1.feed, { conditions: PAUSED })], wires);
  await expect(d.gate()).rejects.toThrow(`${name(args, 1)}: pool paused. Choose other pools. Nothing was sent.`);
  expect(wires).toHaveLength(2);
  wires.length = 0;
  r.simulateTransaction = answers([{ err: { InstructionError: [0, { Custom: 1 }] } }, firstPrice(d.v1.feed)], wires);
  const unchecked = await d.gate().finally(() => { seen.tooLarge = null; });
  expect([unchecked.instruction, unchecked.rows, wires.length, unchecked.unchecked?.startsWith(`${name(args, 0)}: its CREATE fails in simulation ({"Custom":1})`)])
    .toEqual([undefined, undefined, 2, true]);
});

it('a Classic whose rows each price but do not publish together names the cross-row rule, else says so, never a warm-up', async () => {
  const name = (args: unknown, i: number) => { const pool = (args as { pools: MimirBetaEligiblePool[] }).pools[i]!; return `FIT · ${Helpers.venueLabel(pool.family)} pool ${Helpers.shortAddress(pool.pool)}`; };
  const { rpc, args } = await shape(['orca-whirlpool', 'raydium-clmm'], 2);
  const d = await draftV1Classic({ deployment, rpc, ...reach } as never, args), r = rpc as unknown as { simulateTransaction: unknown }, wires: string[] = [];
  // Not ready over both rows, each with a clean mainnet ring under the confidence limit.
  const fused = new Uint8Array(Buffer.from((JSON.parse(readFileSync('tests/fixtures/v1Refresh/usdc_2src_clmm_orca.json', 'utf8')) as {
    accounts: Record<string, { data: string }> }).accounts['F5uRtm4vmo9fZ9eLyv2AkE7mzKBh4YWSqzQnpfix24VN']!.data, 'base64')), v = new DataView(fused.buffer);
  fused.set(getAddressEncoder().encode(d.v1.feed), 48);
  for (const row of Decoders.decodeV1ClassicFeed(fused, d.v1.feed).rows) {
    fused.set(HBYR_RING, row.ring.byteOffset); v.setUint16(row.ring.byteOffset + 104, 10, true); v.setUint16(row.ring.byteOffset + 376, 10, true);
  }
  fused[104] = 1; v.setBigUint64(116, 9n, true); v.setUint16(180, 256, true); fused[186] = 3;
  expect(noPriceWords(fused, d.v1.feed)).toEqual({ words: "its pools price alone but not together within Mimir's limits", detail: 'status 1, conditions 256, conditioned rows 3' });
  for (const [second, words] of [[1.05, `${name(args, 0)}: 2.43% from the pools' median · limit 2%`], [1.02, "FIT: its pools price alone but not together within Mimir's limits"]] as const) {
    wires.length = 0;
    r.simulateTransaction = answers([fused, firstPrice(d.v1.feed), firstPrice(d.v1.feed, { price: second })], wires);
    await expect(d.gate()).rejects.toThrow(`${words}. Choose other pools. Nothing was sent.`);
    expect(wires).toHaveLength(3);
  }
  expect(rpc.sendTransaction).not.toHaveBeenCalled();
});

/** A COLA account at `address` holding 10^15, owned by `owner`, a plain wallet unless `ownerAccount` says otherwise. */
function colaHeldBy(store: Map<Address, Acc>, address: Address, owner: Address, ownerAccount: Acc | null = { owner: SYSTEM, executable: false, data: new Uint8Array(0) }) {
  const account = new Uint8Array(165);
  account.set(getAddressEncoder().encode(cola)); account.set(getAddressEncoder().encode(owner), 32); new DataView(account.buffer).setBigUint64(64, 10n ** 15n, true); account[108] = 1;
  store.set(address, { owner: TOKEN, executable: false, data: account });
  if (ownerAccount) store.set(owner, ownerAccount);
}

it('no purchase before a verdict: the first price is simulated before the collateral purchase, the tariff lent in the simulation only', async () => {
  const { rpc, args, store } = await shape(['orca-whirlpool', 'raydium-clmm'], 2);
  const holder = addr(77);
  colaHeldBy(store, holder, addr(78));
  const d = await draftV1Classic({ deployment, rpc, ...reach } as never, args);
  const r = rpc as unknown as { simulateTransaction: unknown; getTokenLargestAccounts: unknown };
  let holders = [holder], post = firstPrice(d.v1.feed, { conditions: 1 });
  const calls: { lent: boolean; sigVerify?: boolean; replace?: boolean }[] = [];
  r.getTokenLargestAccounts = () => ({ send: async () => ({ context: { slot: 9n }, value: holders.map((address) => ({ address, amount: '1', decimals: 6, uiAmount: 0 })) }) });
  // CREATE burns COLA the payer lacks: it fails unless the simulation lends it (the holder's account in the message).
  r.simulateTransaction = (wire: string, c: { sigVerify?: boolean; replaceRecentBlockhash?: boolean }) => ({ send: async () => {
    const lent = Buffer.from(wire, 'base64').includes(Buffer.from(getAddressEncoder().encode(holder)));
    calls.push({ lent, sigVerify: c.sigVerify, replace: c.replaceRecentBlockhash });
    return { context: { slot: 9n }, value: lent ? { err: null, logs: [], accounts: [{ data: [Buffer.from(post).toString('base64'), 'base64'] }] }
      : { err: { InstructionError: [d.core.length - 1, { Custom: 1 }] }, logs: [] } };
  } });
  const funded = { ...args as object, allowCollateralFunding: true, fullCollateralPurchase: true } as never;
  const refused = await prepareV1SimpleFeed({ deployment, rpc, ...reach } as never, funded).catch((e: unknown) => e);
  expect([refused instanceof UnpriceableFeedError, (refused as Error).message.endsWith(': pool paused. Choose other pools. Nothing was sent.')]).toEqual([true, true]);
  expect(calls.map((x) => x.lent)).toEqual([false, true]);
  post = firstPrice(d.v1.feed);
  const priced = await prepareV1SimpleFeed({ deployment, rpc, ...reach } as never, funded).catch((e: unknown) => e) as MimirBetaError & { unchecked?: string; splitFirstPrice?: boolean };
  expect([priced.code, priced.unchecked, priced.splitFirstPrice]).toEqual(['COLLATERAL_REQUIRED', undefined, undefined]);
  // CREATE and the first price too large together: the funding facts say the first price takes its own transaction, as the CREATE step will.
  const create = d.core.filter((ix) => ix.programAddress === programId);
  seen.tooLarge = (ix) => create.some((c) => c.programAddress === ix.programAddress && Buffer.from(c.data).equals(Buffer.from(ix.data)));
  const apart = await prepareV1SimpleFeed({ deployment, rpc, ...reach } as never, funded).catch((e: unknown) => e).finally(() => { seen.tooLarge = null; }) as MimirBetaError & { splitFirstPrice?: boolean };
  expect([apart.code, apart.splitFirstPrice]).toEqual(['COLLATERAL_REQUIRED', true]);
  holders = [];
  const unchecked = await prepareV1SimpleFeed({ deployment, rpc, ...reach } as never, funded).catch((e: unknown) => e) as MimirBetaError & { unchecked?: string };
  expect([unchecked.code, unchecked.unchecked]).toEqual(['COLLATERAL_REQUIRED', 'FIT: its CREATE fails in simulation ({"Custom":1}); no COLA account could lend the tariff to its simulation']);
  expect(calls.filter((x) => x.lent).every((x) => x.sigVerify === false && x.replace === true)).toBe(true);
  expect(rpc.sendTransaction).not.toHaveBeenCalled();
});

it('the simulation borrows COLA only from a holder outside its transaction, owned by a plain wallet: the next one when the loan fails, at most 3; a lent pair too large is named, never split', async () => {
  const { rpc, args, store } = await shape(['orca-whirlpool', 'raydium-clmm'], 2);
  const d = await draftV1Classic({ deployment, rpc, ...reach } as never, args), r = rpc as unknown as { simulateTransaction: unknown; getTokenLargestAccounts: unknown };
  // A pool vault the transaction reads; a multisig, a PDA and an executable as owners; holders whose loan fails; one that lends.
  const vault = d.gate.refresh.accounts.map((a) => a.address).find((a) => getAddressEncoder().encode(a)[31] === 9 && !store.has(a))!;
  colaHeldBy(store, vault, addr(98));
  colaHeldBy(store, addr(92), addr(91), { owner: TOKEN, executable: false, data: new Uint8Array(355) });
  colaHeldBy(store, addr(94), addr(95), { owner: SYSTEM, executable: false, data: new Uint8Array(0) });
  colaHeldBy(store, addr(96), addr(83), { owner: SYSTEM, executable: true, data: new Uint8Array(0) });
  const failing = [addr(100), addr(101), addr(102), addr(103)], good = addr(77);
  for (const [i, h] of failing.entries()) colaHeldBy(store, h, addr([71, 73, 76, 81][i]!));
  colaHeldBy(store, good, addr(78));
  expect([addr(95), addr(91), addr(98)].map((o) => isOffCurveAddress(o))).toEqual([true, false, false]);
  let holders: Address[] = [];
  r.getTokenLargestAccounts = () => ({ send: async () => ({ context: { slot: 9n }, value: holders.map((address) => ({ address, amount: '1', decimals: 6, uiAmount: 0 })) }) });
  const calls: string[] = [];
  r.simulateTransaction = (wire: string) => ({ send: async () => {
    const has = (a: Address) => Buffer.from(wire, 'base64').includes(Buffer.from(getAddressEncoder().encode(a)));
    const lent = has(Build.MIMIR_V1_ATA_PROGRAM_ID as Address), from = [vault, addr(92), addr(94), addr(96), ...failing, good].find((a) => a !== vault && has(a));
    calls.push(!lent ? 'none' : from ?? 'vault');
    return { context: { slot: 9n }, value: !lent ? { err: { InstructionError: [d.core.length - 1, { Custom: 1 }] }, logs: [] }
      : from === good ? { err: null, logs: [], accounts: [{ data: [Buffer.from(firstPrice(d.v1.feed)).toString('base64'), 'base64'] }] }
      : from && failing.includes(from) ? { err: { InstructionError: [1, { Custom: 4 }] }, logs: [] } : { err: { InstructionError: [d.core.length + 1, { Custom: 24 }] }, logs: [] } };
  } });
  /** The gate's verdict, whether the first price stays with CREATE, and each simulation: unlent, or lent from which holder. */
  const verdict = async () => { calls.length = 0; const g = await d.gate(); return [g.unchecked, !!g.instruction, [...calls]]; };
  // The vault, the multisig, PDA and executable owners are never tried; a loan that fails moves to the next holder.
  holders = [vault, addr(92), addr(94), addr(96), failing[0]!, good];
  expect(await verdict()).toEqual([undefined, true, ['none', failing[0], good]]);
  // At most 3 holders are tried.
  holders = [...failing, good];
  expect(await verdict()).toEqual(['FIT: its CREATE fails in simulation ({"Custom":1}); its COLA loan fails in simulation ({"Custom":4})', true, ['none', ...failing.slice(0, 3)]]);
  // CREATE and its first price fit one transaction; with the loan they do not: no verdict, named, and the first price stays with CREATE.
  holders = [good];
  seen.tooLarge = (ix) => ix.programAddress === Build.MIMIR_V1_ATA_PROGRAM_ID;
  const apart = await verdict().finally(() => { seen.tooLarge = null; });
  expect(apart).toEqual(['FIT: its CREATE fails in simulation ({"Custom":1}); with COLA lent, its simulation is too large', true, ['none']]);
  expect(rpc.sendTransaction).not.toHaveBeenCalled();
});

it('an authority without SOL is simulated with the simulation payer paying its fee and lending it the deposit, simulation only; a loan that fails or does not fit is named, never split', async () => {
  const { rpc, args } = await shape(['orca-whirlpool', 'raydium-clmm'], 2);
  const owner = addr(85), lamports = 123_456_789n, transfer = Buffer.alloc(12);
  transfer.writeUInt32LE(2, 0); transfer.writeBigUInt64LE(lamports, 4);
  const d = await draftV1Classic({ deployment, rpc, ...reach, simulation: { payer: owner, lamports } } as never, args), r = rpc as unknown as { simulateTransaction: unknown };
  let answer: object = { err: null, logs: [], accounts: [{ data: [Buffer.from(firstPrice(d.v1.feed)).toString('base64'), 'base64'] }] };
  const lent: boolean[] = [];
  r.simulateTransaction = (wire: string) => ({ send: async () => { lent.push(Buffer.from(wire, 'base64').includes(transfer)); return { context: { slot: 9n }, value: answer }; } });
  seen.payers.length = 0;
  const g = await d.gate();
  expect([g.unchecked, !!g.instruction, lent, seen.payers]).toEqual([undefined, true, [true], [owner]]);
  answer = { err: { InstructionError: [0, { Custom: 1 }] }, logs: [] };
  expect((await d.gate()).unchecked).toBe(`FIT: ${owner} cannot lend 123456789 lamports to its simulation ({"Custom":1})`);
  seen.tooLarge = (ix) => ix.programAddress === SYSTEM && ix.data[0] === 2;
  const apart = await d.gate().finally(() => { seen.tooLarge = null; });
  expect([apart.unchecked, !!apart.instruction]).toEqual([`FIT: with its fee paid by ${owner}, its simulation is too large`, true]);
  expect(rpc.sendTransaction).not.toHaveBeenCalled();
});

it('every fee-payer preflight error asks for the owner-paid simulation', async () => {
  const { rpc, args } = await shape('raydium-clmm', 1);
  const d = await draftV1Classic({ deployment, rpc, ...reach } as never, args);
  for (const err of ['AccountNotFound', 'InsufficientFundsForFee', 'InvalidAccountForFee']) {
    (rpc as unknown as { simulateTransaction: unknown }).simulateTransaction = simulated({ err, logs: [] });
    expect((await d.gate()).unchecked).toBe('FIT: its payer has no SOL to simulate it');
  }
  expect(rpc.sendTransaction).not.toHaveBeenCalled();
});

it('the live gap counts one pool per venue group, against the equal-weight median; the observed price sets the exponent', async () => {
  const p = (pool: string, family: string, depth = 1n) => ({ pool, family, minDepthTo50BpsNative: depth }) as never;
  const x64 = (v: number) => BigInt(Math.round(v * 1e6)) * (1n << 64n) / 1_000_000n;
  const gap = classicLiveGap([p('o', 'orca-whirlpool'), p('r', 'raydium-clmm')], new Map([['o', x64(1)], ['r', x64(1.042)]]))!;
  expect([gap.venues, gap.low, gap.high, gap.apartBps, gap.dispersionBps]).toEqual([2, 'Orca', 'Raydium', 419, 205]);
  expect(classicLiveGap([p('r1', 'raydium-clmm', 5n), p('r2', 'raydium-cpmm', 9n)], new Map([['r1', x64(1)], ['r2', x64(1.5)]]))!.dispersionBps).toBe(0);
  // The program keeps the Raydium pool with the lower live economic floor, known only at refresh: the cap covers either pick, the refusal needs both.
  const either = classicLiveGap([p('o', 'orca-whirlpool'), p('r1', 'raydium-clmm', 5n), p('r2', 'raydium-cpmm', 9n)], new Map([['o', x64(1)], ['r1', x64(1)], ['r2', x64(1.5)]]))!;
  expect([either.dispersionBps, either.narrowest.dispersionBps]).toEqual([2_000, 0]);
  const far = classicLiveGap([p('o', 'orca-whirlpool'), p('r', 'raydium-clmm'), p('m', 'meteora-dlmm')], new Map([['o', x64(1)], ['r', x64(1.5)], ['m', x64(4)]]))!;
  expect(liveGapRefusal('FIT', far.narrowest, 10_000)).toBe('FIT: the Orca and Meteora pools are 300% apart, 166.66% from their median · limit 100%. Use one pool, or pools that agree. Nothing was sent.');
  const { rpc, args, store } = await shape('raydium-clmm', 1);
  const d = await draftV1Classic({ deployment, rpc, ...reach } as never, args);
  const prices = await readPoolPrices((args as { pools: MimirBetaEligiblePool[] }).pools, async (xs) => xs.map((x) => store.get(x) ?? null));
  expect(d.v1.policy.priceExponent).toBe(mimirAutoPriceExponent(Number(medianX64([...prices.values()])) / 2 ** 64));
});

it('with no pool price read, the exponent stays the runtime default and the review line says so', async () => {
  const { rpc, args } = await shape('raydium-clmm', 1);
  seen.noPrices = true;
  const d = await draftV1Classic({ deployment, rpc, ...reach } as never, args).finally(() => { seen.noPrices = false; });
  expect([d.v1.policy.priceExponent, d.priced]).toEqual([-8, false]);
  expect(toleranceLine('feed', 100, 100, [], -8)).toBe('Tolerance: spread 1% · confidence 1%. Price exponent -8: no pool price could be read.');
});

it('the review line shows the sealed limits and who widened them', () => {
  expect(toleranceLine('feed', 100, 100, [])).toBe('Tolerance: spread 1% · confidence 1%.');
  const pool = (i: number) => getAddressDecoder().decode(new Uint8Array(32).fill(i + 1));
  const bytes = (offset: number, value: number) => { const d = new Uint8Array(300); new DataView(d.buffer).setUint16(offset, value, true); return d; };
  const dlmm = (i: number, binStep: number) => ({ family: 'meteora-dlmm' as const, pool: pool(i), poolData: bytes(80, binStep) });
  const clmm = (i: number, tickSpacing: number) => ({ family: 'raydium-clmm' as const, pool: pool(i), poolData: bytes(235, tickSpacing) });
  const index = (rows: ReturnType<typeof dlmm | typeof clmm>[], names: string[], converter?: { sourceConfig: Address; rows: []; maxConfidenceBps: number; maxDispersionBps: number }) => {
    const { policy, widenedBy } = mimirAutoCompositePolicy({ slotMs: 400, priceExponent: -8, ...(converter ? { converter } : {}), rows: rows.map((row, i) => ({ ...row, position: i + 1,
      sourceConfig: pool(90 + i), child: { maxConfidenceBps: Math.max(100, ...widenedOf(row)), maxSourceActivityAgeSlots: 150 } })) });
    return toleranceLine('index', policy.maxComponentDispersionBps, policy.maxComponentConfidenceBps, widenedBy.map((w) => ({ who: `${names[w.position - 1]}'s pool`, requiredBps: w.requiredBps, capBps: w.capBps })));
  };
  const widenedOf = (row: ReturnType<typeof dlmm | typeof clmm>) => mimirAutoClassicPolicy({ rows: [row], slotMs: 400, base }).widenedBy.map((w) => w.capBps);
  const base = { profile: 0, riskTier: 1, priceExponent: -8, anchorPolicyHash: new Uint8Array(32), nativeExceptionHash: new Uint8Array(32) };
  expect(index([256, 120, 125, 400].map((b, i) => dlmm(i, b)), ['PERPSPAD', 'PEAQ', 'W1PNG', 'GTA']))
    .toBe("Tolerance: spread 5% · confidence 5%. GTA's pool widens this index's tolerance to 5%.");
  expect(index([dlmm(0, 400), dlmm(1, 400), clmm(2, 1)], ['GTA', 'TIE', 'NARROW']))
    .toBe("Tolerance: spread 5% · confidence 5%. GTA's pool and TIE's pool widen this index's tolerance to 5%.");
  expect(index([clmm(0, 120), clmm(1, 1)], ['HOODX', 'NARROW'])).toBe("Tolerance: spread 1.5% · confidence 1%. HOODX's pool widens this index's tolerance to 1.5%.");
  expect(index([dlmm(0, 120), clmm(1, 1)], ['SMALL', 'NARROW'], { sourceConfig: pool(80), rows: [], maxConfidenceBps: 300, maxDispersionBps: 100 }))
    .toBe('Tolerance: spread 1.5% · confidence 3%.');
  expect(index([clmm(0, 400), dlmm(1, 240)], ['WIDE', 'SMALL'])).toBe("Tolerance: spread 5% · confidence 3%. WIDE's pool widens this index's tolerance to 5%.");
  const classic = (row: ReturnType<typeof dlmm>) => { const { policy, widenedBy } = mimirAutoClassicPolicy({ rows: [row], slotMs: 400, base });
    return toleranceLine('feed', policy.maxDispersionBps, policy.maxConfidenceBps, widenedBy.map((w) => ({ who: 'The Meteora DLMM pool', requiredBps: w.requiredBps, capBps: w.capBps }))); };
  expect(classic(dlmm(0, 400))).toBe("Tolerance: spread 1% · confidence 5%. The Meteora DLMM pool widens this feed's tolerance to 5%.");
  expect(classic({ ...dlmm(0, 120), recipe: 'native-bounded' } as never)).toBe('Tolerance: spread 1% · confidence 3%.');
});
