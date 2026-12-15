import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock } from 'node:test';
import { bytesAddress } from '../../src/beta/bytes.js';
import { MIMIR_COND, predictMimirDegradedSnapshot } from '../../src/liveness.js';
import { decodeMimirFusedClassicData } from '../../src/beta/classicExecution.js';
import type { FeedPlan } from '../../src/create/facade.js';
import { findMimirV1RegistryPda } from '../../src/v1/build.js';
import { prepareMimirV1ClassicRefresh } from '../../src/v1/refresh.js';
import { staticConnection, v1RegistryAccount } from '../helpers/staticConnection.js';

const f = JSON.parse(readFileSync(new URL('../fixtures/v1Refresh/sol_usdc_clmm.json', import.meta.url), 'utf8'));
// The captured SOL/USDC account on the current deployment has the same feed id as the historical wire fixture.
const current = JSON.parse(readFileSync(new URL('../fixtures/hbyr/accounts.json', import.meta.url), 'utf8'));
const feed = 'F5fXuWuVFwBF3eBVtFkxXS5PMY651uVQ1bL4W4mse5Qj';
const fresh = { owner: current.program, executable: false, data: [current.accounts[feed].data, 'base64'] };
let post: typeof fresh | null = fresh;
let bank = 460423200;
const [registry] = await findMimirV1RegistryPda(f.programId), payer = bytesAddress(new Uint8Array(32).fill(7));
const plan: FeedPlan = { kind: 'feed', args: { payer, rpc: 'http://127.0.0.1:1', ticker: 'ABC', baseMint: payer, quote: 'USDC' },
  feed, feedId: '2KZcYiGGkmxb6UFAYebT6c1kVrHp6vzoX6UsT8KiwWN8', ticker: 'SOL', pools: [], steps: [{ kind: 'first-price', costLamports: 0n }],
  prompts: 1, totalLamports: 0n, warnings: [], tariffColaRaw: 0n, tariffCola: '0' };
let fee = 0;
const live = await import('../../src/easy/refresh.js');
mock.module(new URL('../../src/easy/refresh.ts', import.meta.url).href, { namedExports: { ...live, refreshInstructions: async () => {
  const rpc = staticConnection(f.slot, { ...f.accounts, [registry]: { ...v1RegistryAccount(fee), owner: f.programId } });
  const refresh = await prepareMimirV1ClassicRefresh(rpc, f.request.feed, { programId: f.programId, payer });
  return { ...refresh, instructions: [refresh.instruction] };
} } });
const responses: Record<string, unknown> = { getLatestBlockhash: { blockhash: '1'.repeat(32), lastValidBlockHeight: 2000 },
  simulateTransaction: { err: null, unitsConsumed: 151390 }, getFeeForMessage: 5000 };
mock.method(globalThis, 'fetch', async (_url: unknown, init: { body: string }) => {
  const { id, method, params } = JSON.parse(init.body);
  assert.ok(Object.hasOwn(responses, method), method);
  let value = responses[method];
  if (method === 'simulateTransaction' && params[1]?.accounts) {
    assert.deepEqual(params[1].accounts, { encoding: 'base64', addresses: [feed] });
    value = { ...value as object, accounts: [post] };
  }
  return Response.json({ jsonrpc: '2.0', id, result: { context: { slot: bank }, value } });
});
const { prepareFeedStep } = await import('../../src/create/index.js');
const { stepJson } = await import('../../src/create/facade.js');
for (fee of [0, 7]) {
  const step = await prepareFeedStep(plan, 0), r = step.review;
  const cap = decodeMimirFusedClassicData(step.transaction.instructions.at(-1)!.data).maxRefreshFeeLamports;
  assert.equal(cap, BigInt(fee));
  assert.deepEqual([r.networkFeeLamports, r.maxRefreshFeeLamports, r.debitLamports], [6920n, cap, 6920n + cap]);
  const json = JSON.parse(JSON.stringify(stepJson(step, plan, 0, payer))).review;
  assert.deepEqual([json.networkFeeSol, json.maxRefreshFeeSol, json.debitSol],
    ['0.00000692', fee ? '0.000000007' : '0', fee ? '0.000006927' : '0.00000692']);
}
// A paid, successful simulation must yield a fresh price, even when a carried price has not expired.
const data = Buffer.from(current.accounts[feed].data, 'base64');
const degraded = predictMimirDegradedSnapshot(Uint8Array.from(data.subarray(0, 512)), {
  newRevision: 2n, minSources: 1, sourceCount: data[252]!, snapshotSource: 5, clock: { slot: 460423190n, unixTs: 1_800_000_000n },
  conditionFlags: MIMIR_COND.PAUSED, powersMask: 0, conditionedSources: 1 });
for (post of [null, { ...fresh, owner: payer }, { ...fresh, data: ['AQ==', 'base64'] },
  { ...fresh, data: [Buffer.concat([degraded, data.subarray(512)]).toString('base64'), 'base64'] }]) {
  await assert.rejects(prepareFeedStep(plan, 0), { code: 'UNPRICEABLE' });
}
post = fresh;
bank += 1_000;
await assert.rejects(prepareFeedStep(plan, 0), { code: 'UNPRICEABLE' });
// Free or paid, a first price that would not publish is never offered for signature: the refusal names each conditioned row in words.
bank -= 1_000;
post = { ...fresh, data: [Buffer.concat([degraded, data.subarray(512)]).toString('base64'), 'base64'] };
const { decodeV1ClassicFeed } = await import('../../src/v1/decoders.js'), { rowLabel } = await import('../../src/create/helpers.js');
const row = rowLabel(decodeV1ClassicFeed(Uint8Array.from(data), feed as never).rows[0]!);
for (fee of [0, 7]) {
  const refused = await prepareFeedStep(plan, 0).catch((e) => e);
  assert.deepEqual([refused.code, refused.retry, refused.message, refused.cause], ['UNPRICEABLE', 'later',
    `SOL exists without a price yet: its first price would not publish now (${row}: pool paused). Call again with after: error.signatures to give it its first price; nothing is bought or created again.`,
    'status 1, conditions 1, conditioned rows 1']);
}
// A first price that fails in simulation: an unknown blockhash or a locked account is rebuilt now; a payer without SOL is funded, later; a
// program error is named in words and retried as its code says (15 StaleSourceActivity: now; 12 InvalidStatus: never), its numbers in `cause`.
post = fresh;
for (const [err, code, retry, words] of [['BlockhashNotFound', 'PLAN_STALE', 'now', null], ['AccountInUse', 'PLAN_STALE', 'now', null],
  ['AccountNotFound', 'INSUFFICIENT_SOL', 'later', null], ['InsufficientFundsForFee', 'INSUFFICIENT_SOL', 'later', null],
  [{ InstructionError: [1, { Custom: 15 }] }, 'UNPRICEABLE', 'now', 'StaleSourceActivity'], [{ InstructionError: [1, { Custom: 12 }] }, 'UNPRICEABLE', 'never', 'InvalidStatus']] as const) {
  responses.simulateTransaction = { err, logs: [] };
  const refused = await prepareFeedStep(plan, 0).catch((e) => e);
  assert.deepEqual([refused.code, refused.retry, words === null || refused.message === `SOL exists without a price yet: its first price fails (${words}). Call again with after: error.signatures to retry it; nothing is bought or created again.`,
    refused.cause], [code, retry, true, err]);
}
responses.simulateTransaction = { err: null, unitsConsumed: 151390 };
console.log('first-price gate: ok');
