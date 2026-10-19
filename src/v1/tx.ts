import { address, type Address } from "@solana/kit";
import { AccountRole, type Instruction } from "@solana/instructions";
import { blockhash } from "@solana/rpc-types";
import { compileTransaction, getTransactionEncoder } from "@solana/transactions";
import { MimirBetaError } from "../beta/errors.js";
import type { MimirBetaInstruction } from "../beta/types.js";
import {
  MIMIR_BETA_TRANSACTION_V1_CONFIG, MIMIR_BETA_TRANSACTION_V1_MAX_ACCOUNTS, MIMIR_BETA_TRANSACTION_V1_MAX_BYTES,
  mimirBetaMinPriorityFeeLamports, normalizeMimirBetaComputeBudgetV1,
} from "../beta/transactionV1.js";
import {
  buildMimirV1CreateClassicBeginInstruction, buildMimirV1CreateClassicInstruction, buildMimirV1GrowInstruction,
  MIMIR_V1_CREATE_MODE, MIMIR_V1_MAX_CREATE_LEN,
  type MimirV1ClassicDefinition, type MimirV1CreateClassicAccounts, type MimirV1CreateClassicHead,
} from "./build.js";

/** A shape whose single creation transaction exceeds Transaction v1 (4,096 B or 64 keys). */
export class MimirV1CreationTooLargeError extends MimirBetaError {
  constructor(readonly bytes: number, readonly keys: number) {
    super("CREATION_TOO_LARGE", `V1 creation transaction is ${bytes} B / ${keys} keys; Transaction v1 allows ${MIMIR_BETA_TRANSACTION_V1_MAX_BYTES} B / ${MIMIR_BETA_TRANSACTION_V1_MAX_ACCOUNTS} keys`);
    this.name = "MimirV1CreationTooLargeError";
  }
}

const MEASURE_BLOCKHASH = "11111111111111111111111111111111";

function kitInstruction(i: MimirBetaInstruction): Instruction {
  return { programAddress: address(i.programAddress), data: new Uint8Array(i.data), accounts: i.accounts.map((m) => ({
    address: address(m.address),
    role: m.isSigner ? (m.isWritable ? AccountRole.WRITABLE_SIGNER : AccountRole.READONLY_SIGNER) : (m.isWritable ? AccountRole.WRITABLE : AccountRole.READONLY),
  })) };
}

export interface MimirV1TransactionSize { readonly bytes: number; readonly keys: number; readonly fits: boolean }

/**
 * Exact Transaction v1 size: the same message `compileMimirBetaTransactionV1` signs (ComputeBudget folded into config,
 * floor priority fee, unsigned 64-B signature slots), serialized by Kit. Uncapped, so an oversized shape still measures.
 */
export function measureMimirV1Transaction(feePayer: Address, instructions: readonly MimirBetaInstruction[]): MimirV1TransactionSize {
  const budget = normalizeMimirBetaComputeBudgetV1(instructions);
  const computeUnitLimit = budget.computeUnitLimit ?? MIMIR_BETA_TRANSACTION_V1_CONFIG.computeUnitLimit;
  const floor = mimirBetaMinPriorityFeeLamports(computeUnitLimit);
  const fee = budget.priorityFeeLamports !== undefined && budget.priorityFeeLamports > floor ? budget.priorityFeeLamports : floor;
  const transaction = compileTransaction({
    version: 1, feePayer: { address: address(feePayer) },
    lifetimeConstraint: { blockhash: blockhash(MEASURE_BLOCKHASH), lastValidBlockHeight: 0n },
    instructions: budget.instructions.map(kitInstruction),
    config: { computeUnitLimit,
      loadedAccountsDataSizeLimit: budget.loadedAccountsDataSizeLimit ?? MIMIR_BETA_TRANSACTION_V1_CONFIG.loadedAccountsDataSizeLimit,
      ...(budget.heapSize !== undefined ? { heapSize: budget.heapSize } : {}), priorityFeeLamports: fee },
  } as Parameters<typeof compileTransaction>[0]);
  const keys = new Set<string>([feePayer]);
  for (const i of budget.instructions) { keys.add(i.programAddress); for (const m of i.accounts) keys.add(m.address); }
  const bytes = getTransactionEncoder().encode(transaction).length;
  return { bytes, keys: keys.size, fits: bytes <= MIMIR_BETA_TRANSACTION_V1_MAX_BYTES && keys.size <= MIMIR_BETA_TRANSACTION_V1_MAX_ACCOUNTS };
}

/** Domain rule: a shape is creatable iff its single creation tx fits Transaction v1; else `CREATION_TOO_LARGE`. */
export function assertMimirV1Creatable(feePayer: Address, instructions: readonly MimirBetaInstruction[]): MimirV1TransactionSize {
  const size = measureMimirV1Transaction(feePayer, instructions);
  if (!size.fits) throw new MimirV1CreationTooLargeError(size.bytes, size.keys);
  return size;
}

/**
 * The one Classic creation transaction: final len ≤ 10,240 → SINGLE; otherwise BEGIN (10,240) + GROW × k + SEAL,
 * all in one tx so a CONSTRUCTING account never outlives it. `prefix` (e.g. a ComputeBudget ix) leads the tx.
 */
export function planMimirV1ClassicCreation(a: MimirV1CreateClassicAccounts & Readonly<{
  head: MimirV1CreateClassicHead; definition: MimirV1ClassicDefinition; finalLen: number; feedId: Address;
  prefix?: readonly MimirBetaInstruction[];
}>): Readonly<{ instructions: readonly MimirBetaInstruction[]; grows: number; size: MimirV1TransactionSize }> {
  const body: MimirBetaInstruction[] = [];
  if (a.finalLen <= MIMIR_V1_MAX_CREATE_LEN) {
    body.push(buildMimirV1CreateClassicInstruction({ ...a, mode: MIMIR_V1_CREATE_MODE.SINGLE }));
  } else {
    body.push(buildMimirV1CreateClassicBeginInstruction({ programId: a.programId, payer: a.payer, feed: a.feed, head: a.head, targetLen: a.finalLen, feedId: a.feedId }));
    for (let len = MIMIR_V1_MAX_CREATE_LEN; len < a.finalLen;) {
      len = Math.min(len + MIMIR_V1_MAX_CREATE_LEN, a.finalLen);
      body.push(buildMimirV1GrowInstruction({ programId: a.programId, payer: a.payer, target: a.feed, newLen: len }));
    }
    body.push(buildMimirV1CreateClassicInstruction({ ...a, mode: MIMIR_V1_CREATE_MODE.SEAL }));
  }
  const instructions = [...(a.prefix ?? []), ...body];
  return { instructions, grows: body.length === 1 ? 0 : body.length - 2, size: assertMimirV1Creatable(a.payer, instructions) };
}

/** All-new composites (I-7): each child is its own creation tx, then the composite; every tx must fit on its own. */
export function planMimirV1StagedCompositeCreation(a: Readonly<{
  feePayer: Address; childTransactions: readonly (readonly MimirBetaInstruction[])[]; compositeTransaction: readonly MimirBetaInstruction[];
}>): readonly (readonly MimirBetaInstruction[])[] {
  const txs = [...a.childTransactions, a.compositeTransaction];
  for (const tx of txs) assertMimirV1Creatable(a.feePayer, tx);
  return txs;
}
