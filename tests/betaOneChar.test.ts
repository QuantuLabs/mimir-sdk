import assert from "node:assert/strict";
import { address, getProgramDerivedAddress, type Address } from "@solana/kit";
import {
  buildMimirSetOneCharAllowanceInstruction,
  decodeMimirOneCharAllowance,
  deriveMimirOneCharAllowancePda,
  getMimirOneCharAllowance,
  MIMIR_BETA_SYSTEM_PROGRAM_ID,
} from "../src/beta/index.js";
import { addressBytes, base64 } from "../src/beta/bytes.js";

const programId = address("8oo4J9tBB3Hna1jRQ3rWvJjojqM5DYTDJo5cejUuJy3C");
const wallet = address("AToMNmthLzvTy3D2kz2obFmbVCsTCmYpDw1ptWUJdeU8");
const governance = address("Vote111111111111111111111111111111111111111");
const adminConfig = address("Stake11111111111111111111111111111111111111");

function allowanceBytes(bump: number, remaining: bigint, revision: bigint): Uint8Array {
  const data = new Uint8Array(26); data.set(new TextEncoder().encode("MIMIR1CH")); data[8] = 1; data[9] = bump;
  const view = new DataView(data.buffer); view.setBigUint64(10, remaining, true); view.setBigUint64(18, revision, true);
  return data;
}

const [pda, bump] = await deriveMimirOneCharAllowancePda(programId, wallet);
const [expectedPda] = await getProgramDerivedAddress({ programAddress: programId,
  seeds: [new TextEncoder().encode("one-char"), addressBytes(wallet)] });
assert.equal(pda, expectedPda);

assert.deepEqual(decodeMimirOneCharAllowance(allowanceBytes(254, 3n, 1n)), { bump: 254, remaining: 3n, revision: 1n });
assert.deepEqual(decodeMimirOneCharAllowance(allowanceBytes(1, 0n, (1n << 64n) - 1n)).remaining, 0n);
assert.throws(() => decodeMimirOneCharAllowance(allowanceBytes(254, 3n, 1n).subarray(0, 25)), /ACCOUNT_MALFORMED/);
assert.throws(() => decodeMimirOneCharAllowance(Uint8Array.from([...allowanceBytes(254, 3n, 1n), 0])), /ACCOUNT_MALFORMED/);
for (const [offset, value] of [[0, 88], [8, 2]] as const) {
  const bad = allowanceBytes(254, 3n, 1n); bad[offset] = value;
  assert.throws(() => decodeMimirOneCharAllowance(bad), /ACCOUNT_MALFORMED/);
}
assert.throws(() => decodeMimirOneCharAllowance(allowanceBytes(254, 3n, 0n)), /ACCOUNT_MALFORMED/);

const ix = await buildMimirSetOneCharAllowanceInstruction({ programId, governance, adminConfig, wallet, expectedRevision: 2n, remaining: 5n });
assert.equal(ix.data.length, 49);
assert.equal(ix.data[0], 86);
assert.deepEqual(ix.data.subarray(1, 33), addressBytes(wallet));
assert.equal(new DataView(ix.data.buffer).getBigUint64(33, true), 2n);
assert.equal(new DataView(ix.data.buffer).getBigUint64(41, true), 5n);
assert.deepEqual(ix.accounts, [
  { address: governance, isSigner: true, isWritable: true },
  { address: adminConfig, isSigner: false, isWritable: false },
  { address: pda, isSigner: false, isWritable: true },
  { address: MIMIR_BETA_SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false },
]);
await assert.rejects(buildMimirSetOneCharAllowanceInstruction({ programId, governance, adminConfig, wallet,
  expectedRevision: 0n, remaining: 0n }), /INVALID_ARGUMENT/);
await assert.rejects(buildMimirSetOneCharAllowanceInstruction({ programId, governance, adminConfig, wallet,
  expectedRevision: 1n << 64n, remaining: 1n }), /INVALID_ARGUMENT/);

function rpcWith(account: { owner: Address; data: Uint8Array } | null) {
  const value = account ? { owner: account.owner, executable: false, lamports: 1n, rentEpoch: 0n, space: BigInt(account.data.length),
    data: [base64(account.data), "base64"] } : null;
  const pending = { send: async () => ({ context: { slot: 9n }, value }) };
  return { getAccountInfo: () => pending, getMultipleAccounts: () => pending };
}
assert.deepEqual(await getMimirOneCharAllowance(rpcWith(null), wallet, { programId }),
  { address: pda, slot: 9n, exists: false, bump, remaining: 0n, revision: 0n });
assert.deepEqual(await getMimirOneCharAllowance(rpcWith({ owner: programId, data: allowanceBytes(bump, 2n, 4n) }), wallet, { programId }),
  { address: pda, slot: 9n, exists: true, bump, remaining: 2n, revision: 4n });
await assert.rejects(getMimirOneCharAllowance(rpcWith({ owner: governance, data: allowanceBytes(bump, 2n, 4n) }), wallet, { programId }),
  /ACCOUNT_OWNER_MISMATCH/);
await assert.rejects(getMimirOneCharAllowance(rpcWith({ owner: programId, data: allowanceBytes(bump ^ 1, 2n, 4n) }), wallet, { programId }),
  /PDA_MISMATCH/);

console.log("betaOneChar ok");
