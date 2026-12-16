// An expiry verdict needs a history read at or past the expiry fence: a lagging node or a 429 is unknown, never `expired`.
import assert from 'node:assert/strict';
const { facadeRpc, submit } = await import('../../src/create/facade.js');

let historyReads = 0;
type History = { slot: number; status: unknown } | 429 | 'error';
async function run(history: History[], heightErrors = 0, sent?: () => unknown) {
  const seen = [...history]; historyReads = 0;
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => {
    const body = JSON.parse(init.body);
    const reply = (result: unknown) => new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }), { headers: { 'content-type': 'application/json' } });
    if (body.method === 'getBlockHeight') return heightErrors-- > 0 ? new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, error: { code: -32016, message: 'Minimum context slot has not been reached' } }), { headers: { 'content-type': 'application/json' } }) : reply(1_000);
    if (body.method === 'getSlot') return reply(500);
    if (body.method !== 'getSignatureStatuses') return reply('sig');
    if (!body.params[1].searchTransactionHistory) return reply({ context: { slot: 600 }, value: [null] });
    historyReads++;
    const next = seen.length > 1 ? seen.shift()! : seen[0]!;
    if (next === 429) return new Response('busy', { status: 429, headers: { 'retry-after': '0' } });
    if (next === 'error') return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, error: { code: -32005, message: 'Node is behind' } }), { headers: { 'content-type': 'application/json' } });
    return reply({ context: { slot: next.slot }, value: [next.status] });
  }) as never;
  return (await submit(facadeRpc('http://127.0.0.1:1'), 'ws://127.0.0.1:1', new Uint8Array(100), '5'.repeat(88), 10n, undefined, 1_000, sent)).outcome;
}
const landed = { slot: 450, confirmations: null, err: null, confirmationStatus: 'finalized' };

assert.equal(await run([{ slot: 400, status: null }, { slot: 600, status: landed }]), 'confirmed', 'lagging history node');
assert.equal(await run([429, 429, 429, { slot: 600, status: landed }]), 'confirmed', 'history read rate-limited');
assert.equal(await run(['error', { slot: 600, status: landed }]), 'confirmed', 'A1 an error reply, then landed');
assert.equal(await run([{ slot: 400, status: null }, { slot: 400, status: null }, { slot: 600, status: landed }], 40), 'confirmed', 'A2 -32016 on the expiry read is waited out');
assert.equal(await run([{ slot: 600, status: null }]), 'expired', 'absent at the fence');
let hookAt = -1;
await assert.rejects(run([{ slot: 400, status: null }, { slot: 600, status: landed }], 0, () => { hookAt = historyReads; throw new Error('hook'); }), /hook/, 'B5 a sent-hook throw is rethrown');
assert.ok(hookAt === 0 && historyReads >= 2, 'B5 the wait still reaches the outcome after a sent-hook throw');
// fix6 G2: an answer below the effective minContextSlot (raised by an earlier higher context) is asked again, never returned.
{
  let stale = 0; const asked: unknown[] = [];
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => {
    const body = JSON.parse(init.body), cfg = body.params.at(-1);
    const reply = (result: unknown) => new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }), { headers: { 'content-type': 'application/json' } });
    if (cfg?.minContextSlot !== undefined) asked.push([body.method, cfg.minContextSlot]);
    const slot = cfg?.minContextSlot === 3000 && stale-- > 0 ? 2000 : 3000;
    if (body.method === 'getLatestBlockhash') return reply({ context: { slot }, value: { blockhash: '1'.repeat(32), lastValidBlockHeight: 1151 } });
    return reply({ context: { slot }, value: null });
  }) as never;
  const r = facadeRpc('http://127.0.0.1:1');
  await r.getAccountInfo('1'.repeat(32) as never, { encoding: 'base64' }).send();
  stale = 1;
  assert.equal((await r.getLatestBlockhash({ commitment: 'confirmed' }).send() as { context: { slot: bigint } }).context.slot, 3000n, 'G2 latest below the raised minimum');
  stale = 1;
  assert.equal((await r.getAccountInfo('1'.repeat(32) as never, { commitment: 'finalized', encoding: 'base64', minContextSlot: 2000n }).send() as { context: { slot: bigint } }).context.slot, 3000n, 'G2 account below the raised minimum');
  stale = 99;
  await assert.rejects(r.getAccountInfo('1'.repeat(32) as never, { encoding: 'base64' }).send(), /Minimum context slot/, 'G2 bounded');
}
// fix7 H7: an invalid response context is a retryable RPC error, never a permanent refusal.
{
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => {
    const body = JSON.parse(init.body);
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { context: { slot: -1 }, value: null } }), { headers: { 'content-type': 'application/json' } });
  }) as never;
  const { MimirError } = await import('../../src/easy/error.js');
  const e = await facadeRpc('http://127.0.0.1:1').getAccountInfo('1'.repeat(32) as never, { encoding: 'base64' }).send().then(() => undefined, (x) => x);
  const c = MimirError.from(e);
  assert.equal(c.code, 'RPC', `H7 code ${c.code}`); assert.equal(c.retry, 'later', 'H7 retryable');
}
// The expiry and its fence read the commitment the step waits for (Kit leaves `finalized`, the default, out of its requests): a finalized step
// past its blockhash height at confirmed only is not expired yet.
{
  const reads: string[] = [];
  let finalized = 9;
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => {
    const body = JSON.parse(init.body), commitment = body.params?.[0]?.commitment ?? 'finalized';
    const reply = (result: unknown) => new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }), { headers: { 'content-type': 'application/json' } });
    if (body.method === 'getBlockHeight') { reads.push(commitment); return reply(commitment === 'finalized' ? finalized++ : 1_000); }
    if (body.method === 'getSlot') { reads.push(`slot ${commitment}`); return reply(commitment === 'finalized' ? 590 : 600); }
    if (body.method === 'getSignatureStatuses') return reply({ context: { slot: 600 }, value: [null] });
    return reply('sig');
  }) as never;
  const outcome = (await submit(facadeRpc('http://127.0.0.1:1'), 'ws://127.0.0.1:1', new Uint8Array(100), '5'.repeat(88), 10n, undefined, 1_000)).outcome;
  assert.deepEqual([outcome, reads], ['expired', ['finalized', 'finalized', 'finalized', 'slot finalized']], 'the finalized height decides');
}
// Each commitment is fenced by its own slots: after a confirmed read, the finalized expiry reads (finalized two blocks behind, each
// commitment's minContextSlot enforced) are not held to the confirmed slot, so each expiry tick reads the height once.
{
  let ticks = 0, heights = 0;
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => {
    const body = JSON.parse(init.body), cfg = body.params?.at(-1), slot = (cfg?.commitment ?? 'finalized') === 'finalized' ? 598 : 600;
    const reply = (result: unknown) => new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }), { headers: { 'content-type': 'application/json' } });
    if (body.method === 'getSignatureStatuses') return reply({ context: { slot: 600 }, value: [++ticks > 3 ? landed : null] });
    if (body.method === 'getBlockHeight') heights++;
    if ((cfg?.minContextSlot ?? 0) > slot) return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, error: { code: -32016, message: 'Minimum context slot has not been reached' } }), { headers: { 'content-type': 'application/json' } });
    return reply(body.method === 'getSlot' ? slot : body.method === 'getBlockHeight' ? 5 : 'sig');
  }) as never;
  const rpc = facadeRpc('http://127.0.0.1:1');
  await rpc.getSlot().send();
  const outcome = (await submit(rpc, 'ws://127.0.0.1:1', new Uint8Array(100), '5'.repeat(88), 10n, undefined, 1_000)).outcome;
  assert.deepEqual([outcome, ticks, heights], ['confirmed', 4, 3], 'one finalized height read per expiry tick');
}
// Kit's production builds keep a SolanaError's code and drop its words: a node behind minContextSlot is still asked again at once.
{
  process.env.NODE_ENV = 'production';
  let behind = 2;
  globalThis.fetch = (async (_u: unknown, init: { body: string }) => { const id = JSON.parse(init.body).id;
    return Response.json(behind-- > 0 ? { jsonrpc: '2.0', id, error: { code: -32016, message: 'Minimum context slot has not been reached' } } : { jsonrpc: '2.0', id, result: 7 }); }) as never;
  assert.deepEqual([await facadeRpc('http://127.0.0.1:1').getBlockHeight().send(), behind], [7n, -1], 'production -32016 asked again');
}
console.log('submit expiry fence: ok');
process.exit(0);
