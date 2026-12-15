// SetComputeUnitLimit kept in the message (runtimes capping each instruction), equal to the config limit.
import assert from 'node:assert/strict';
import { getAddressDecoder, type Address } from '@solana/kit';
import { getCompiledTransactionMessageDecoder } from '@solana/transaction-messages';
import { compileMimirBetaTransactionV1 } from '../../src/beta/transactionV1.js';
import { buildMimirBetaComputeUnitLimitInstruction } from '../../src/beta/liveAbi.js';
import { computeUnitLimitOf } from '../../src/create/facade.js';

const addr = (b: number) => getAddressDecoder().decode(new Uint8Array(32).fill(b)) as Address;
const payer = addr(1), program = addr(3), BUDGET = 'ComputeBudget111111111111111111111111111111';
const body = { programAddress: program, accounts: [{ address: payer, isSigner: true, isWritable: true }], data: Uint8Array.of(1) };
const compile = (keep: boolean, units = 375_000) => compileMimirBetaTransactionV1({ feePayer: payer, recentBlockhash: 'EkSnNWid2cvwEVnVx9aBqawnmiCNiDgp3gUdkDPTKN1N',
  lastValidBlockHeight: 9n, instructions: [buildMimirBetaComputeUnitLimitInstruction(units), body] as never, keepComputeUnitLimitInstruction: keep });
const budgetIxs = (message: Uint8Array) => {
  const m = getCompiledTransactionMessageDecoder().decode(message) as never as { staticAccounts: string[]; instructionHeaders: { programAccountIndex: number }[]; instructionPayloads: { instructionData: Uint8Array }[] };
  return m.instructionHeaders.map((h, i) => [m.staticAccounts[h.programAccountIndex], m.instructionPayloads[i]!.instructionData] as const).filter(([p]) => p === BUDGET).map(([, d]) => d);
};

const folded = await compile(false), kept = await compile(true);
assert.equal(folded.config.computeUnitLimit, 375_000);
assert.equal(kept.config.computeUnitLimit, 375_000);
assert.equal(budgetIxs(folded.serializedMessage).length, 0);
assert.deepEqual([...budgetIxs(kept.serializedMessage)[0]!], [...buildMimirBetaComputeUnitLimitInstruction(375_000).data]);
assert.equal(computeUnitLimitOf(folded.serializedMessage), 375_000);
assert.equal(computeUnitLimitOf(kept.serializedMessage), 375_000);
const m = new Uint8Array(kept.serializedMessage), at = Buffer.from(m).indexOf(Buffer.from(buildMimirBetaComputeUnitLimitInstruction(375_000).data));
new DataView(m.buffer).setUint32(at + 1, 380_000, true);
assert.equal(computeUnitLimitOf(m), null, 'a kept limit that differs from the config is a change');
console.log('keep-cu ok');

const full = { programAddress: program, accounts: Array.from({ length: 62 }, (_, i) => ({ address: addr(10 + i), isSigner: false, isWritable: false })), data: Uint8Array.of(1) };
const at64 = await compileMimirBetaTransactionV1({ feePayer: payer, recentBlockhash: 'EkSnNWid2cvwEVnVx9aBqawnmiCNiDgp3gUdkDPTKN1N', lastValidBlockHeight: 9n,
  instructions: [buildMimirBetaComputeUnitLimitInstruction(375_000), full] as never, keepComputeUnitLimitInstruction: true });
assert.equal(budgetIxs(at64.serializedMessage).length, 0, 'at 64 accounts the limit stays in the config only');
assert.equal(at64.config.computeUnitLimit, 375_000);
console.log('keep-cu cap ok');

// A kept limit that would take the transaction over 4,096 bytes or 64 instructions stays in the config only.
const sized = (n: number, keep: boolean) => compileMimirBetaTransactionV1({ feePayer: payer, recentBlockhash: 'EkSnNWid2cvwEVnVx9aBqawnmiCNiDgp3gUdkDPTKN1N', lastValidBlockHeight: 9n,
  instructions: [buildMimirBetaComputeUnitLimitInstruction(375_000), { ...body, data: new Uint8Array(n) }] as never, keepComputeUnitLimitInstruction: keep });
const fill = 3_000 + 4_080 - (await sized(3_000, false)).serializedTransaction.length, near = await sized(fill, true);
assert.deepEqual([(await sized(fill, false)).serializedTransaction.length, near.serializedTransaction.length, budgetIxs(near.serializedMessage).length, near.config.computeUnitLimit],
  [4_080, 4_080, 0, 375_000]);
const busy = await compileMimirBetaTransactionV1({ feePayer: payer, recentBlockhash: 'EkSnNWid2cvwEVnVx9aBqawnmiCNiDgp3gUdkDPTKN1N', lastValidBlockHeight: 9n,
  instructions: [buildMimirBetaComputeUnitLimitInstruction(375_000), ...Array.from({ length: 64 }, () => body)] as never, keepComputeUnitLimitInstruction: true });
assert.deepEqual([budgetIxs(busy.serializedMessage).length, busy.config.computeUnitLimit], [0, 375_000]);
console.log('keep-cu bytes ok');
