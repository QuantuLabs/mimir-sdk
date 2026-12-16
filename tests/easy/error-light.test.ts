// MimirError.from before price.ts loads: Mimir's custom error number from the logs, with its retry; a foreign program stays UNKNOWN.
import assert from 'node:assert/strict';
import { MimirError } from '../../src/root.js';

const failed = (program: string, hex: string) => Object.assign(new Error('Simulation failed'), { logs: [`Program ${program} failed: custom program error: 0x${hex}`] });
const e = MimirError.from(failed('hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR', '1f'));
assert.deepEqual([e.code, e.retry, e.name], [31, 'later', 'Custom31']);
assert.equal(MimirError.from(failed('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', '1f')).code, 'UNKNOWN');
// A load-balanced RPC a slot behind (-32016) is a transient RPC error.
const lag = MimirError.from(new Error('failed to get info for accounts X: Minimum context slot has not been reached'));
assert.deepEqual([lag.code, lag.retry], ['RPC', 'later']);
// Kit's production builds keep a SolanaError's code and drop its words: -32016 and HTTP 429 or 503 stay transient.
process.env.NODE_ENV = 'production';
const kit = await import('@solana/kit');
const behind = new kit.SolanaError(kit.SOLANA_ERROR__JSON_RPC__SERVER_ERROR_MIN_CONTEXT_SLOT_NOT_REACHED, { contextSlot: 1n });
assert.match(behind.message, /^Solana error #-32016;/);
for (const x of [behind, ...[429, 503].map((statusCode) => new kit.SolanaError(kit.SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, { headers: new Headers(), message: '', statusCode }))])
  assert.deepEqual([MimirError.from(x).code, MimirError.from(x).retry], ['RPC', 'later']);
const notReady = MimirError.from(Object.assign(new Error('CLASSIC_NATIVE_NOT_READY:row 0 native history not ready'), { code: 'CLASSIC_NATIVE_NOT_READY' }));
assert.deepEqual([notReady.code, notReady.retry], ['CLASSIC_NATIVE_NOT_READY', 'later']);
assert.equal(MimirError.from(Object.assign(new Error('x'), { code: 'CLASSIC_BOUNDED_WEIGHT_INSUFFICIENT' })).code, 'CLASSIC_BOUNDED_WEIGHT_INSUFFICIENT');
const stale = MimirError.from(Object.assign(new Error('PREPARATION_STALE:source-drift between slot 1 and 2'), { code: 'PREPARATION_STALE', retryable: true }));
assert.deepEqual([stale.code, stale.retry], ['PLAN_STALE', 'now']);
console.log('MimirError light classifier: ok');

const httpCases = () => {
  for (const message of ['429 : {}', '429 Too Many Requests: busy', '503 : busy', 'HTTP error (429)']) {
    const e = MimirError.from(new Error(message));
    assert.deepEqual([e.code, e.retry], ['RPC', 'later']);
  }
  assert.equal(MimirError.from(Object.assign(new Error('Simulation failed'), { logs: ['Program log: 429'] })).code, 'UNKNOWN');
  assert.equal(MimirError.from(new Error('ordinary message contains 429')).code, 'UNKNOWN');
};
httpCases();
await import('../../src/easy/price.js');
httpCases();
