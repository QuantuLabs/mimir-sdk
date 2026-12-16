// A signed step whose bytes no longer simulate (stale DLMM bin array -> ix 2 Custom 3) is refused PLAN_STALE and never sent.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createKeyPairFromPrivateKeyBytes, getAddressFromPublicKey, type Address } from '@solana/kit';
const { runPlan, keyPairSigner, createdAndPriced, facadeRpc } = await import('../../src/create/facade.js');
const { decodeV1ClassicFeed } = await import('../../src/v1/decoders.js');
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

// The read after the last step is fenced at the slot where that step finalized: a node whose finalized state is behind it is asked again,
// never taken for the result.
{
  const SOL_FEED = 'F5fXuWuVFwBF3eBVtFkxXS5PMY651uVQ1bL4W4mse5Qj', AT = 460_423_200;
  const data = (JSON.parse(readFileSync('tests/fixtures/hbyr/accounts.json', 'utf8')) as { accounts: Record<string, { data: string }> }).accounts[SOL_FEED]!.data;
  let reads = 0;
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => {
    const { id, method, params } = JSON.parse(init.body), context = { slot: AT };
    const reply = (result: unknown) => new Response(JSON.stringify({ jsonrpc: '2.0', id, result }), { headers: { 'content-type': 'application/json' } });
    if (method === 'getAccountInfo') {
      // Two nodes in turn: one finalized 2 slots before the step landed (the feed not there yet), one at it.
      const behind = reads++ % 2 === 0, slot = behind ? AT - 2 : AT;
      if ((params[1]?.minContextSlot ?? 0) > slot) return new Response(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32016, message: 'Minimum context slot has not been reached' } }), { headers: { 'content-type': 'application/json' } });
      return reply({ context: { slot }, value: behind ? null : { lamports: 1, owner: 'hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR', executable: false, rentEpoch: 0, space: 1, data: [data, 'base64'] } });
    }
    return reply(method === 'getSignatureStatuses' ? { context, value: [{ slot: AT, confirmations: null, err: null, confirmationStatus: 'finalized' }] }
      : method === 'sendTransaction' ? 'sent' : method === 'getBlockHeight' ? 1 : method === 'getSlot' ? AT : { context: { slot: AT - 1 }, value: { err: null, logs: [] } });
  }) as never;
  const plan = { feed: SOL_FEED, ticker: 'IDX', args: { payer, rpc: 'http://127.0.0.1:1' }, steps: [{ kind: 'create+price', costLamports: 1n }], warnings: [] } as never;
  const receipt = await runPlan(plan, async (_p, index) => ({ kind: 'create+price', index, review: { debitLamports: 0n } as never, transaction }),
    { sign: await keyPairSigner(pair), rebroadcastMs: 60_000 }, ['createFeed', 'planFeed']);
  assert.deepEqual([receipt.state, receipt.price?.status, reads], ['ready', 'fresh', 2]);
  // The server split's ready check reads the same way at the slot of its last create+price or first-price.
  reads = 0;
  const creator = decodeV1ClassicFeed(Buffer.from(data, 'base64'), SOL_FEED as Address).owner.creator!;
  assert.deepEqual([(await createdAndPriced(facadeRpc('http://127.0.0.1:1'), SOL_FEED, creator, BigInt(AT)))?.ticker, reads], ['SOL', 2]);
}
console.log('read after the last step fenced at its slot: ok');

// The same fence when the WebSocket answers first: every poll is null, the finalized notification gives the step's slot.
{
  const SOL_FEED = 'F5fXuWuVFwBF3eBVtFkxXS5PMY651uVQ1bL4W4mse5Qj', AT = 460_423_200;
  const data = (JSON.parse(readFileSync('tests/fixtures/hbyr/accounts.json', 'utf8')) as { accounts: Record<string, { data: string }> }).accounts[SOL_FEED]!.data;
  let reads = 0;
  globalThis.WebSocket = class {
    onopen: (() => void) | null = null; onmessage: ((e: { data: string }) => void) | null = null; onerror = null; onclose = null;
    constructor() { setTimeout(() => this.onopen?.(), 0); }
    send(raw: string) {
      const { id } = JSON.parse(raw), say = (m: object) => this.onmessage?.({ data: JSON.stringify({ jsonrpc: '2.0', ...m }) });
      setTimeout(() => { say({ id, result: 100 + id }); say({ method: 'signatureNotification', params: { subscription: 100 + id, result: { context: { slot: AT }, value: { err: null } } } }); }, 0);
    }
    close() {}
  } as never;
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => {
    const { id, method, params } = JSON.parse(init.body);
    const reply = (result: unknown) => new Response(JSON.stringify({ jsonrpc: '2.0', id, result }), { headers: { 'content-type': 'application/json' } });
    if (method === 'getAccountInfo') {
      const behind = reads++ % 2 === 0, slot = behind ? AT - 2 : AT;
      if ((params[1]?.minContextSlot ?? 0) > slot) return new Response(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32016, message: 'Minimum context slot has not been reached' } }), { headers: { 'content-type': 'application/json' } });
      return reply({ context: { slot }, value: behind ? null : { lamports: 1, owner: 'hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR', executable: false, rentEpoch: 0, space: 1, data: [data, 'base64'] } });
    }
    return reply(method === 'getSignatureStatuses' ? { context: { slot: AT }, value: [null] }
      : method === 'sendTransaction' ? 'sent' : method === 'getBlockHeight' ? 1 : method === 'getSlot' ? AT : { context: { slot: AT - 1 }, value: { err: null, logs: [] } });
  }) as never;
  const plan = { feed: SOL_FEED, ticker: 'IDX', args: { payer, rpc: 'http://127.0.0.1:1' }, steps: [{ kind: 'create+price', costLamports: 1n }], warnings: [] } as never;
  const receipt = await runPlan(plan, async (_p, index) => ({ kind: 'create+price', index, review: { debitLamports: 0n } as never, transaction }),
    { sign: await keyPairSigner(pair), rebroadcastMs: 60_000 }, ['createFeed', 'planFeed']);
  assert.deepEqual([receipt.state, receipt.signatures[0]?.slot, receipt.price?.status], ['ready', BigInt(AT), 'fresh']);
}
console.log('read after a step confirmed over the WebSocket fenced at its slot: ok');

// The server split decides `ready` from reads fenced at the slot where its last priced step landed: the feed, its binding (the index's
// ticker claim, the token's feed address) and its price. A read that fails after a step landed keeps that step's receipt.
{
  const { Mimir } = await import('../../src/mimir.js');
  const fx = (JSON.parse(readFileSync('tests/fixtures/hbyr/accounts.json', 'utf8')) as { accounts: Record<string, { data: string; owner: string }> }).accounts;
  const AT = 460_423_200, CREATOR = 'ksKJAS23UqxVduvg9sDEQbiWXmmd1qUFDAEyWVscegB', SIG = (await import('bs58')).default.encode(new Uint8Array(64).fill(7));
  const INDEX = 'EjccovzYj9TW7xAYRV13TLPdqzFtfBgpprshXos2T6J1', CLAIM = 'BEchuo1NJv7iv6d6morzmcAh2buCYEnBga8RBB8CgKc';
  const TOKEN_FEED = '8qCUtWrWzyRWuRq4iXXBu5wcpz3fNuLAt3LgKMJneDjv', MINT = 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB';
  let up = false, refused = 0, down = false;
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => {
    const { id, method, params } = JSON.parse(init.body);
    const reply = (result: unknown) => new Response(JSON.stringify({ jsonrpc: '2.0', id, result }), { headers: { 'content-type': 'application/json' } });
    if (method === 'getSignatureStatuses') return reply({ context: { slot: AT }, value: [{ slot: AT, confirmations: null, err: null, confirmationStatus: 'finalized' }] });
    if (down) return new Response('down', { status: 500 });
    // Two nodes: each read goes first to one 2 slots behind the step (the new feed and its claim not there yet); a read it refuses goes to the one at the step.
    const atStep = up; up = false;
    if (!atStep && Number(params[1]?.minContextSlot ?? 0) > AT - 2) { up = true; refused++; return new Response(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32016, message: 'Minimum context slot has not been reached' } }), { headers: { 'content-type': 'application/json' } }); }
    const account = (a: string) => fx[a] && (atStep || ![INDEX, CLAIM, TOKEN_FEED].includes(a)) ? { lamports: 1, owner: fx[a]!.owner, executable: false, rentEpoch: 0, space: 1, data: [fx[a]!.data, 'base64'] } : null;
    const context = { slot: atStep ? AT : AT - 2 };
    return reply(method === 'getAccountInfo' ? { context, value: account(params[0]) } : method === 'getMultipleAccounts' ? { context, value: params[0].map(account) } : null);
  }) as never;
  const mimir = new Mimir({ rpc: 'http://127.0.0.1:1' }), after = [{ kind: 'first-price', signature: SIG, slot: String(AT) }];
  const index = await mimir.createIndex({ ticker: 'LAPEACE', components: { SOL: 1 }, skipSend: true, payer: CREATOR, resume: { state: 'ready', feed: INDEX, after } as never }).catch((e: Error) => e) as { state?: string; ticker?: string; code?: string };
  assert.deepEqual([index.state, index.ticker, index.code, refused], ['ready', 'LAPEACE', undefined, 2], 'index: feed, ticker claim and price read at the step');
  refused = 0;
  const token = await mimir.createFeed({ mint: MINT, skipSend: true, payer: CREATOR, resume: { state: 'ready', feed: TOKEN_FEED, after } as never }).catch((e: Error) => e) as { state?: string; ticker?: string; code?: string };
  assert.deepEqual([token.state, token.ticker, token.code, refused], ['ready', 'TSLAX', undefined, 2], 'token: feed, its address for this mint and price read at the step');
  // The signed first price is already finalized; the read after it fails: the error carries its receipt.
  down = true;
  const signed = await (await keyPairSigner(pair))({ transaction } as never);
  const step = { kind: 'first-price', index: 1, of: 1, payer, feed: TOKEN_FEED, transaction: Buffer.from(transaction.serializedTransaction).toString('base64'), lastValidBlockHeight: '9',
    review: { debitSol: '0', networkFeeSol: '0', firstPrice: true, reviewHash: 'h' } };
  const failed = await mimir.createFeed({ mint: MINT, skipSend: true, payer, resume: { state: 'sign', step, after: [] } as never, signed: Buffer.from(signed).toString('base64') }).catch((e: Error) => e) as { code?: string; signatures?: { kind: string; slot: string }[] };
  assert.deepEqual([failed.code, failed.signatures?.map((r) => [r.kind, r.slot])], ['RPC', [['first-price', String(AT)]]], 'a failed read after the landed step keeps its receipt');
}
console.log('server split ready read at the slot of its last priced step: ok');
