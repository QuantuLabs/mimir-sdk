// The facade's plan binding: a CREATE rebuilt for another variant than the planned feed is PLAN_STALE before any prompt.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import * as Discovery from '../../src/create/discovery.js';
import * as V1Create from '../../src/create/v1-create.js';
const payer = '6Ba7yenKXHuauCn451XN8UotWgKtZyvxPMFwcPZza2Kz', other = 'So11111111111111111111111111111111111111112';
const built = { plan: { feedId: payer, feed: payer }, next: {} };
mock.module(new URL('../../src/create/discovery.ts', import.meta.url).href, { namedExports: { ...Discovery,
  resolveEligiblePools: async () => [{ pool: other, family: 'raydium-clmm', creation: { adapterType: 1, adapterVersion: 0 } }] } });
mock.module(new URL('../../src/create/v1-create.ts', import.meta.url).href, { namedExports: { ...V1Create, prepareV1SimpleFeed: async () => built } });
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
const saved = globalThis.Buffer, fetched = globalThis.fetch; delete (globalThis as { Buffer?: unknown }).Buffer;
globalThis.fetch = async () => { throw new Error('offline'); };
const receipt = await createFeed({ ...(plan as object), args: { ...(plan as { args: object }).args, payer: await signer } } as never, { sign: await keyPairSigner(pair) })
  .finally(() => { globalThis.Buffer = saved; globalThis.fetch = fetched; });
assert.equal(receipt.state, 'failed');
assert.match(String(receipt.error?.message), /offline/);
console.log('create facade browser globals: ok');
