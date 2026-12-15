// A signed step whose bytes no longer simulate (stale DLMM bin array -> ix 2 Custom 3) is refused PLAN_STALE and never sent.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createKeyPairFromPrivateKeyBytes, getAddressFromPublicKey, type Address } from '@solana/kit';
const { runPlan, keyPairSigner } = await import('../../src/create/facade.js');
const { compileMimirBetaTransactionV1 } = await import('../../src/beta/transactionV1.js');
const pair = await createKeyPairFromPrivateKeyBytes(new Uint8Array(32).fill(3)), payer = await getAddressFromPublicKey(pair.publicKey);
const transaction = await compileMimirBetaTransactionV1({ feePayer: payer, recentBlockhash: '11111111111111111111111111111111', lastValidBlockHeight: 9n,
  instructions: [{ programAddress: 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr' as Address, accounts: [{ address: payer, isSigner: true, isWritable: true }], data: Uint8Array.of(1) }] });
async function run(err: unknown) {
  const methods: string[] = [];
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => { const b = JSON.parse(init.body); methods.push(b.method);
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: b.id, result: { context: { slot: 9 }, value: { err, logs: [] } } }), { headers: { 'content-type': 'application/json' } }); }) as never;
  const plan = { feed: payer, args: { payer, rpc: 'http://127.0.0.1:1' }, steps: [{ kind: 'create+price', costLamports: 1n }] } as never;
  const r = await runPlan(plan, async (_p, index) => ({ kind: 'create+price', index, transaction, review: {} as never }),
    { sign: await keyPairSigner(pair), onStep: (e) => { if (e.state === 'signed') throw new Error('admitted'); } }, ['createFeed', 'planFeed']);
  return [r.state, r.error?.code, methods.includes('simulateTransaction'), methods.includes('sendTransaction')];
}
assert.deepEqual(await run({ InstructionError: [2, { Custom: 3 }] }), ['failed', 'PLAN_STALE', true, false], 'ix-2 error after signing: refused, unsent');
assert.deepEqual(await run(null), ['failed', 'UNKNOWN', true, false], 'clean simulation: admitted to the send');
console.log('create pre-send simulation: ok');

// The prepared event shows the plan's pools not used, reduced security and a first price not checked, once each, before the signature.
{
  const events: unknown[] = [], skipped = 'not used: P2 (Orca Whirlpool): no liquidity now', unchecked = 'first price not checked before payment: no COLA holder to lend';
  const plan = { feed: payer, args: { payer, rpc: 'http://127.0.0.1:1' }, steps: [{ kind: 'create+price', costLamports: 1n }],
    warnings: [skipped, 'totalLamports excludes the ticker tariff (tariffCola); the buy-cola review shows its SOL amount', unchecked, skipped] } as never;
  await runPlan(plan, async (_p, index) => ({ kind: 'create+price', index, transaction, review: {} as never }),
    { sign: async () => { throw new Error('declined'); }, onStep: (e) => { events.push(e); } }, ['createFeed', 'planFeed']);
  assert.deepEqual(events, [{ kind: 'create+price', state: 'prepared', index: 1, of: 1, warnings: [skipped, unchecked] }]);
}
console.log('create prepared event warnings: ok');

// Each step shows its own latest first-price check in place of the plan's, beside what the steps already signed showed; the ready result keeps them once each.
{
  const SOL_FEED = 'F5fXuWuVFwBF3eBVtFkxXS5PMY651uVQ1bL4W4mse5Qj', AT = 460_423_200;
  const data = (JSON.parse(readFileSync('tests/fixtures/hbyr/accounts.json', 'utf8')) as { accounts: Record<string, { data: string }> }).accounts[SOL_FEED]!.data;
  globalThis.WebSocket = class { onopen = null; onmessage = null; onerror = null; onclose = null; send() {} close() {} } as never;
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => {
    const { id, method } = JSON.parse(init.body), context = { slot: AT };
    const result = method === 'getAccountInfo' ? { context, value: { lamports: 1, owner: 'hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR', executable: false, rentEpoch: 0, space: 1, data: [data, 'base64'] } }
      : method === 'getSignatureStatuses' ? { context, value: [{ slot: AT, confirmations: null, err: null, confirmationStatus: 'finalized' }] }
      : method === 'sendTransaction' ? 'sent' : method === 'getBlockHeight' ? 1 : method === 'getSlot' ? AT : { context, value: { err: null, logs: [] } };
    return new Response(JSON.stringify({ jsonrpc: '2.0', id, result }), { headers: { 'content-type': 'application/json' } });
  }) as never;
  const skipped = 'not used: P2 (Orca Whirlpool): no liquidity now', checked = (why: string) => `first price not checked before payment: IDX: ${why}`;
  const plan = { feed: SOL_FEED, ticker: 'IDX', args: { payer, rpc: 'http://127.0.0.1:1' },
    steps: [{ kind: 'buy-cola', costLamports: 1n }, { kind: 'create', costLamports: 1n }, { kind: 'first-price', costLamports: 1n }],
    warnings: [skipped, checked('its payer has no SOL to simulate it'), skipped] } as never;
  // The purchase's recheck gives no verdict for another reason, CREATE's gives one, the first price makes none.
  const latest = [{ unchecked: 'IDX: its simulation returned no account' }, { unchecked: null }, {}], events: unknown[] = [];
  const receipt = await runPlan(plan, async (p: { steps: { kind: string }[] }, index) => ({ kind: p.steps[index]!.kind as never, index, review: { debitLamports: 0n } as never, ...latest[index],
    transaction: await compileMimirBetaTransactionV1({ feePayer: payer, recentBlockhash: '11111111111111111111111111111111', lastValidBlockHeight: 9n,
      instructions: [{ programAddress: 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr' as Address, accounts: [{ address: payer, isSigner: true, isWritable: true }], data: Uint8Array.of(index) }] }) }),
    { sign: await keyPairSigner(pair), rebroadcastMs: 60_000, onStep: (e) => { if (e.state === 'prepared') events.push([e.kind, e.warnings]); } }, ['createComposite', 'planComposite']);
  const missing = checked('its simulation returned no account');
  assert.deepEqual([receipt.state, events, receipt.warnings], ['ready', [['buy-cola', [skipped, missing]], ['create', [skipped, missing]], ['first-price', [skipped, missing]]], [skipped, missing]]);
}
console.log('latest check and reviewed history: ok');
