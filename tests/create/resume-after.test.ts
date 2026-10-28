// Resume: a landed COLA purchase in `after` is reused (the plan signs CREATE first); a buy-cola receipt that is not the payer's purchase still buys; an unreadable one is PENDING.
import assert from 'node:assert/strict';
const { runPlan } = await import('../../src/create/facade.js');
const { compileMimirBetaTransactionV1 } = await import('../../src/beta/transactionV1.js');
const { base64 } = await import('../../src/beta/bytes.js');
const payer = '6Ba7yenKXHuauCn451XN8UotWgKtZyvxPMFwcPZza2Kz', BUY = '5'.repeat(88);
const wire = async (program: string) => base64((await compileMimirBetaTransactionV1({ feePayer: payer as never, recentBlockhash: '11111111111111111111111111111111', lastValidBlockHeight: 9n,
  instructions: [{ programAddress: program as never, accounts: [{ address: payer as never, isSigner: true, isWritable: true }], data: Uint8Array.of(1) }] })).serializedTransaction);
const fin = { slot: 7, confirmations: null, err: null, confirmationStatus: 'finalized' };
async function first(txn: string | null, status: unknown = fin, ctx = 9, lastValidBlockHeight?: string) {
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => { const b = JSON.parse(init.body);
    const result = b.method === 'getSignatureStatuses' ? { context: { slot: ctx }, value: [status] } : b.method === 'getSlot' || b.method === 'getBlockHeight' ? 9 : txn && { slot: 7, transaction: [txn, 'base64'] };
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: b.id, result }), { headers: { 'content-type': 'application/json' } }); }) as never;
  const kinds: string[] = [];
  const plan = { feed: payer, args: { payer, rpc: 'http://127.0.0.1:1' }, steps: [{ kind: 'buy-cola', costLamports: 1n }, { kind: 'create+price', costLamports: 1n }] } as never;
  const r = await runPlan(plan, async (p: { steps: { kind: string }[] }, i) => { kinds.push(p.steps[i]!.kind); throw new Error('stop'); }, { sign: async () => new Uint8Array(), after: [{ kind: 'buy-cola', signature: BUY, ...(lastValidBlockHeight ? { lastValidBlockHeight } : {}) }] }, ['createFeed', 'planFeed']);
  return [kinds[0] ?? r.error?.code, r.signatures.map((s) => s.signature)];
}
assert.deepEqual(await first(await wire('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4')), ['create+price', [BUY]], 'a landed buy is reused');
assert.deepEqual(await first(await wire('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')), ['buy-cola', []], 'not a purchase: it still buys');
assert.deepEqual(await first(null), ['PENDING', [BUY]], 'L2 finalized, transaction not readable yet: PENDING, no buy');
assert.deepEqual(await first(null, null, 8), ['PENDING', [BUY]], 'L3 null below the fence: PENDING, no buy');
assert.deepEqual(await first(null, null, 9), ['buy-cola', []], 'null at the fence: never landed, it buys');
assert.deepEqual(await first(null, null, 9, '9'), ['PENDING', [BUY]], 'B5 null at the fence, blockhash still valid: PENDING, no buy');
assert.deepEqual(await first(null, null, 9, '8'), ['buy-cola', []], 'null at the fence, blockhash expired: it buys');
for (const reply of [{ error: { code: -32005, message: 'behind' } }, null]) {
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => { if (!reply) throw new TypeError('fetch failed');
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: JSON.parse(init.body).id, ...reply }), { headers: { 'content-type': 'application/json' } }); }) as never;
  const plan = { feed: payer, args: { payer, rpc: 'http://127.0.0.1:1' }, steps: [{ kind: 'buy-cola', costLamports: 1n }] } as never;
  const r = await runPlan(plan, async () => { throw new Error('planned a buy'); }, { sign: async () => new Uint8Array(), after: [{ kind: 'buy-cola', signature: BUY }] }, ['createFeed', 'planFeed']);
  assert.deepEqual([r.state, r.error?.code, r.error?.retry, r.signatures.map((s) => s.signature)], ['pending', 'PENDING', 'later', [BUY]], 'IP2/IP4 read error: PENDING later, the buy kept');
}
// S2: an error raised before any step on a resume call keeps its `after`.
const { typed } = await import('../../src/create/facade.js');
const pre = (() => { try { typed(new Error('fetch failed'), [{ kind: 'buy-cola', signature: BUY, lastValidBlockHeight: '9' }]); } catch (e) { return e as { code: string; signatures?: unknown }; } })()!;
assert.deepEqual([pre.code, pre.signatures], ['RPC', [{ slot: '0', kind: 'buy-cola', signature: BUY, lastValidBlockHeight: '9' }]], 'a pre-plan error keeps after');
console.log('create resume after: ok');
