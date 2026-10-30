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
