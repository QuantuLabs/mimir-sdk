import { address, type Address } from "@solana/kit";
import { betaError } from "./errors.js";
import type { MimirBetaPlanningRpc } from "./client.js";
import {
  compileMimirBetaTransactionV1,
  MIMIR_BETA_TRANSACTION_V1_MAX_ACCOUNTS,
  MIMIR_BETA_TRANSACTION_V1_MAX_BYTES,
} from "./transactionV1.js";
import type { MimirBetaInstruction } from "./types.js";

export type MimirRefreshTarget =
  | { readonly kind: "classic"; readonly feedConfig: Address }
  | { readonly kind: "composite"; readonly compositeConfig: Address };

export interface MimirConsumerFootprint {
  readonly accounts: readonly Address[];
  readonly instructionCount: number;
  readonly instructionDataBytes: number;
  readonly computeUnits: number;
  readonly signers: number;
}

export interface MimirTxEstimate { readonly accounts: number; readonly bytes: number; readonly computeUnits: number }

export interface MimirPublishCheck {
  readonly account: Address;
  readonly kind: "classic-snapshot" | "composite-csp";
  readonly slotOffset: number;
  readonly revisionOffset: number;
  readonly statusOffset: number;
  readonly expectedStatus: number;
  readonly capModelVersionOffset?: number;
  readonly expectedCapModelVersion?: number;
  readonly alsoRead?: readonly Address[];
}

export interface MimirRefreshTransaction { readonly instructions: readonly MimirBetaInstruction[]; readonly estimate: MimirTxEstimate }

export type MimirRefreshPlan =
  | { readonly mode: "inline"; readonly instructions: readonly MimirBetaInstruction[]; readonly estimate: MimirTxEstimate; readonly publish: MimirPublishCheck }
  | { readonly mode: "split-publish-in-consumer"; readonly refreshTransactions: readonly MimirRefreshTransaction[];
    readonly consumerPrefix: readonly MimirBetaInstruction[]; readonly estimate: MimirTxEstimate; readonly publish: MimirPublishCheck }
  | { readonly mode: "split"; readonly refreshTransactions: readonly MimirRefreshTransaction[]; readonly publish: MimirPublishCheck };

/** A feed's refresh group: ordered update units (each kept atomic in one tx) and the final publish/aggregate instructions. */
export interface MimirRefreshGroup {
  readonly updates: readonly (readonly MimirBetaInstruction[])[];
  readonly publish: readonly MimirBetaInstruction[];
  readonly check: MimirPublishCheck;
}

export type MimirRefreshGroupBuilder = (target: MimirRefreshTarget) => Promise<MimirRefreshGroup>;

export interface PlanMimirRefreshArgs {
  readonly programId: Address;
  readonly payer: Address;
  readonly target: MimirRefreshTarget;
  readonly consumer: MimirConsumerFootprint;
  readonly buildRefreshGroup: MimirRefreshGroupBuilder;
  /** When present, refresh CU is simulated; otherwise `MIMIR_REFRESH_DEFAULT_CU_PER_INSTRUCTION` per instruction. */
  readonly rpc?: MimirBetaPlanningRpc;
  readonly limits?: Readonly<{ maxAccounts?: number; maxTransactionBytes?: number; maxComputeUnits?: number }>;
}

export const MIMIR_REFRESH_COMPUTE_BUDGET_PROGRAM_ID = address("ComputeBudget111111111111111111111111111111");
export const MIMIR_REFRESH_MAX_COMPUTE_UNITS = 1_400_000;
export const MIMIR_REFRESH_DEFAULT_CU_PER_INSTRUCTION = 150_000;
const DUMMY_BLOCKHASH = "11111111111111111111111111111111";

export function mimirComputeUnitLimitInstruction(units: number): MimirBetaInstruction {
  const data = new Uint8Array(5); data[0] = 2; new DataView(data.buffer).setUint32(1, units, true);
  return { programAddress: MIMIR_REFRESH_COMPUTE_BUDGET_PROGRAM_ID, accounts: [], data };
}

function keysOf(payer: Address, instructions: readonly MimirBetaInstruction[]): Set<Address> {
  const keys = new Set<Address>([payer]);
  for (const ix of instructions) { keys.add(ix.programAddress); for (const a of ix.accounts) keys.add(a.address); }
  return keys;
}

async function serializedBytes(payer: Address, instructions: readonly MimirBetaInstruction[]): Promise<number | null> {
  try {
    const tx = await compileMimirBetaTransactionV1({ feePayer: payer, recentBlockhash: DUMMY_BLOCKHASH, lastValidBlockHeight: 0n, instructions });
    return tx.serializedTransaction.length;
  } catch { return null; }
}

/** Consumer bytes: its data, 32 per key the refresh does not already carry, one index byte per account, ~3 framing bytes per instruction, 64 per extra signer. */
function consumerExtraBytes(consumer: MimirConsumerFootprint, refreshKeys: ReadonlySet<Address>): number {
  const fresh = new Set(consumer.accounts.filter((a) => !refreshKeys.has(a))).size;
  return consumer.instructionDataBytes + 32 * fresh + consumer.accounts.length + 3 * consumer.instructionCount + 64 * Math.max(0, consumer.signers - 1);
}

function assertFootprint(consumer: MimirConsumerFootprint): void {
  const ok = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
  if (!consumer || !Array.isArray(consumer.accounts) || !ok(consumer.instructionCount) || !ok(consumer.instructionDataBytes) ||
      !ok(consumer.computeUnits) || !ok(consumer.signers)) betaError("INVALID_ARGUMENT", "consumer footprint is malformed");
}

interface Limits { readonly accounts: number; readonly bytes: number; readonly cu: number }

class Estimator {
  private readonly cache = new Map<string, number>();
  constructor(private readonly args: PlanMimirRefreshArgs, private readonly limits: Limits) {}

  async refreshUnits(instructions: readonly MimirBetaInstruction[]): Promise<number> {
    const fallback = instructions.length * MIMIR_REFRESH_DEFAULT_CU_PER_INSTRUCTION;
    const rpc = this.args.rpc; if (!rpc) return fallback;
    const key = instructions.map((ix) => ix.programAddress + ix.accounts.map((a) => a.address).join() + Array.from(ix.data).join()).join("|");
    const known = this.cache.get(key); if (known !== undefined) return known;
    let units = fallback;
    try {
      const latest = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send() as { value?: { blockhash?: string; lastValidBlockHeight?: bigint | number } };
      const tx = await compileMimirBetaTransactionV1({ feePayer: this.args.payer, recentBlockhash: String(latest.value?.blockhash),
        lastValidBlockHeight: BigInt(latest.value?.lastValidBlockHeight ?? 0), instructions: [mimirComputeUnitLimitInstruction(this.limits.cu), ...instructions] });
      let b64 = ""; for (const byte of tx.serializedTransaction) b64 += String.fromCharCode(byte);
      const sim = await rpc.simulateTransaction(btoa(b64), { commitment: "confirmed", encoding: "base64", sigVerify: false, replaceRecentBlockhash: false })
        .send() as { value?: { err?: unknown; unitsConsumed?: bigint | number } };
      if (sim.value && sim.value.err === null && sim.value.unitsConsumed !== undefined) units = Number(sim.value.unitsConsumed);
    } catch { /* fall back to the documented constant */ }
    this.cache.set(key, units);
    return units;
  }

  /** Estimate a tx made of `instructions` plus an optional consumer; null when it does not fit. */
  async fit(instructions: readonly MimirBetaInstruction[], consumer?: MimirConsumerFootprint): Promise<MimirTxEstimate | null> {
    const body = instructions.filter((ix) => ix.programAddress !== MIMIR_REFRESH_COMPUTE_BUDGET_PROGRAM_ID);
    const full = [mimirComputeUnitLimitInstruction(this.limits.cu), ...body];
    const keys = keysOf(this.args.payer, full);
    for (const a of consumer?.accounts ?? []) keys.add(a);
    if (keys.size > this.limits.accounts) return null;
    const refreshBytes = await serializedBytes(this.args.payer, full); if (refreshBytes === null) return null;
    const bytes = refreshBytes + (consumer ? consumerExtraBytes(consumer, keysOf(this.args.payer, full)) : 0);
    if (bytes > this.limits.bytes) return null;
    const computeUnits = (body.length ? await this.refreshUnits(body) : 0) + (consumer?.computeUnits ?? 0);
    if (computeUnits > this.limits.cu) return null;
    return { accounts: keys.size, bytes, computeUnits };
  }
}

/** Partition atomic units, in order, into the fewest consecutive txs that each fit the limits. */
export async function partitionMimirRefreshUnits(units: readonly (readonly MimirBetaInstruction[])[],
  fit: (instructions: readonly MimirBetaInstruction[]) => Promise<MimirTxEstimate | null>,
  computeUnitLimit = MIMIR_REFRESH_MAX_COMPUTE_UNITS): Promise<MimirRefreshTransaction[]> {
  const cb = mimirComputeUnitLimitInstruction(computeUnitLimit);
  const out: MimirRefreshTransaction[] = [];
  let current: MimirBetaInstruction[] = []; let estimate: MimirTxEstimate | null = null;
  for (const unit of units) {
    const next = [...current, ...unit]; const nextEstimate = await fit(next);
    if (nextEstimate) { current = next; estimate = nextEstimate; continue; }
    if (!current.length) betaError("TRANSACTION_TOO_LARGE", "a Mimir refresh unit does not fit one transaction");
    out.push({ instructions: [cb, ...current], estimate: estimate! });
    const alone = await fit(unit);
    if (!alone) betaError("TRANSACTION_TOO_LARGE", "a Mimir refresh unit does not fit one transaction");
    current = [...unit]; estimate = alone;
  }
  if (current.length) out.push({ instructions: [cb, ...current], estimate: estimate! });
  return out;
}

/** Plan a Mimir refresh with a consumer action: one atomic tx when it fits, else same-slot prep tx(s) then the consumer tx (K=0). */
export async function planMimirRefresh(args: PlanMimirRefreshArgs): Promise<MimirRefreshPlan> {
  assertFootprint(args.consumer);
  const limits: Limits = {
    accounts: Math.min(args.limits?.maxAccounts ?? MIMIR_BETA_TRANSACTION_V1_MAX_ACCOUNTS, MIMIR_BETA_TRANSACTION_V1_MAX_ACCOUNTS),
    bytes: Math.min(args.limits?.maxTransactionBytes ?? MIMIR_BETA_TRANSACTION_V1_MAX_BYTES, MIMIR_BETA_TRANSACTION_V1_MAX_BYTES),
    cu: Math.min(args.limits?.maxComputeUnits ?? MIMIR_REFRESH_MAX_COMPUTE_UNITS, MIMIR_REFRESH_MAX_COMPUTE_UNITS),
  };
  const group = await args.buildRefreshGroup(args.target);
  for (const ix of [...group.updates.flat(), ...group.publish]) {
    if (ix.programAddress !== args.programId) betaError("PROGRAM_ABI_MISMATCH", "refresh group instruction targets another program");
  }
  if (!group.publish.length) betaError("INVALID_ARGUMENT", "refresh group has no publish instruction");
  const est = new Estimator(args, limits);
  const refresh = [...group.updates.flat(), ...group.publish];
  const cb = mimirComputeUnitLimitInstruction(limits.cu);

  const inline = await est.fit(refresh, args.consumer);
  if (inline) return { mode: "inline", instructions: [cb, ...refresh], estimate: inline, publish: group.check };

  const consumerWithPublish = await est.fit(group.publish, args.consumer);
  if (consumerWithPublish && group.updates.length) {
    return { mode: "split-publish-in-consumer", refreshTransactions: await partitionMimirRefreshUnits(group.updates, (i) => est.fit(i), limits.cu),
      consumerPrefix: [cb, ...group.publish], estimate: consumerWithPublish, publish: group.check };
  }
  return { mode: "split", refreshTransactions: await partitionMimirRefreshUnits([...group.updates, group.publish], (i) => est.fit(i), limits.cu),
    publish: group.check };
}
