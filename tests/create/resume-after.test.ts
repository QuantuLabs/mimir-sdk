// Resume: a landed COLA purchase in `after` is reused (the plan signs CREATE first); a buy-cola receipt that is not the payer's purchase still buys.
import assert from 'node:assert/strict';
const { runPlan } = await import('../../src/create/facade.js');
const { compileMimirBetaTransactionV1 } = await import('../../src/beta/transactionV1.js');
const { base64 } = await import('../../src/beta/bytes.js');
const payer = '6Ba7yenKXHuauCn451XN8UotWgKtZyvxPMFwcPZza2Kz', BUY = '5'.repeat(88);
const wire = base64((await compileMimirBetaTransactionV1({ feePayer: payer as never, recentBlockhash: '11111111111111111111111111111111', lastValidBlockHeight: 9n,
  instructions: [{ programAddress: 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4' as never, accounts: [{ address: payer as never, isSigner: true, isWritable: true }], data: Uint8Array.of(1) }] })).serializedTransaction);
async function first(bought: boolean) {
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => { const b = JSON.parse(init.body);
    const result = b.method === 'getSignatureStatuses' ? { context: { slot: 9 }, value: [{ slot: 7, confirmations: null, err: null, confirmationStatus: 'finalized' }] } : bought ? { slot: 7, transaction: [wire, 'base64'] } : null;
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: b.id, result }), { headers: { 'content-type': 'application/json' } }); }) as never;
  const kinds: string[] = [];
  const plan = { feed: payer, args: { payer, rpc: 'http://127.0.0.1:1' }, steps: [{ kind: 'buy-cola', costLamports: 1n }, { kind: 'create+price', costLamports: 1n }] } as never;
  const r = await runPlan(plan, async (p: { steps: { kind: string }[] }, i) => { kinds.push(p.steps[i]!.kind); throw new Error('stop'); }, { sign: async () => new Uint8Array(), after: [{ kind: 'buy-cola', signature: BUY }] }, ['createFeed', 'planFeed']);
  return [kinds[0], r.signatures.map((s) => s.signature)];
}
assert.deepEqual(await first(true), ['create+price', [BUY]], 'a landed buy is reused');
assert.deepEqual(await first(false), ['buy-cola', []], 'boughtBy false: it still buys');
console.log('create resume after: ok');
