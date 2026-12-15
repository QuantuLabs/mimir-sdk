// Composite fit: exact account counts from the compiled message; single, split, or refused when the refresh alone exceeds 64.
import assert from 'node:assert/strict';
import { getAddressDecoder } from '@solana/kit';
import { compositeFitOf } from '../../src/create/v1-create.js';
import { compileMimirBetaTransactionV1 } from '../../src/beta/transactionV1.js';

const key = (n: number) => getAddressDecoder().decode(Uint8Array.from({ length: 32 }, (_, i) => i < 2 ? (n >> (8 * i)) & 255 : i)) as never;
const ix = (program: number, from: number, count: number) => ({ programAddress: key(program), data: Uint8Array.of(1),
  accounts: Array.from({ length: count }, (_, i) => ({ address: key(from + i), isSigner: false, isWritable: false })) });
const payer = key(0);
const small = compositeFitOf(payer, [ix(1, 100, 20)], ix(2, 200, 20));
const compiled = await compileMimirBetaTransactionV1({ feePayer: payer, recentBlockhash: '11111111111111111111111111111111', lastValidBlockHeight: 0n, instructions: [ix(1, 100, 20), ix(2, 200, 20)] });
assert.deepEqual([small, small.createAndPrice], [{ createAndPrice: 43, refresh: 22, limit: 64, mode: 'single' }, compiled.packet.accountCount]);
assert.deepEqual(compositeFitOf(payer, [ix(1, 100, 30)], ix(2, 200, 40)), { createAndPrice: 73, refresh: 42, limit: 64, mode: 'split' });
assert.deepEqual(compositeFitOf(payer, [ix(1, 200, 30)], ix(2, 200, 40)).mode, 'single');
assert.throws(() => compositeFitOf(payer, [ix(1, 100, 5)], ix(2, 200, 69)), (e: Error & { code?: string; details?: unknown }) => e.code === 'TRANSACTION_TOO_LARGE'
  && /This index needs 71 accounts to refresh; a transaction allows 64\. Remove a component or pick pools on fewer accounts\./.test(e.message)
  && JSON.stringify(e.details) === JSON.stringify({ size: { keys: 71, bytes: null, maxKeys: 64, maxBytes: 4096 } }));
// With each component's accounts known, the refusal names the one that adds the most accounts of its own.
const parts = [{ feed: key(900), who: 'AAA', accounts: [key(200), key(201)] }, { feed: key(901), who: 'BBB', accounts: Array.from({ length: 40 }, (_, i) => key(210 + i)) }];
assert.throws(() => compositeFitOf(payer, [ix(1, 100, 5)], ix(2, 200, 69), false, parts as never), (e: Error & { code?: string; details?: { components?: string[] } }) =>
  e.code === 'TRANSACTION_TOO_LARGE' && /Remove BBB first \(40 accounts of its own\) or pick pools on fewer accounts\./.test(e.message)
  && JSON.stringify(e.details?.components) === JSON.stringify([key(901)]));
console.log('composite fit: ok');
