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
