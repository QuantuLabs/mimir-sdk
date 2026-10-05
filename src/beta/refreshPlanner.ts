import type { Address } from "@solana/kit";
import { betaError } from "./errors.js";
import type { MimirBetaPlanningRpc } from "./client.js";
import {
  buildMimirBetaComputeUnitLimitInstruction,
  MIMIR_BETA_COMPUTE_BUDGET_PROGRAM_ID,
} from "./liveAbi.js";
import {
  compileMimirBetaTransactionV1,
  MIMIR_BETA_TRANSACTION_V1_MAX_ACCOUNTS,
  MIMIR_BETA_TRANSACTION_V1_MAX_BYTES,
} from "./transactionV1.js";
import type { MimirBetaInstruction } from "./types.js";

export {
  buildMimirBetaComputeUnitLimitInstruction as mimirComputeUnitLimitInstruction,
  MIMIR_BETA_COMPUTE_BUDGET_PROGRAM_ID as MIMIR_REFRESH_COMPUTE_BUDGET_PROGRAM_ID,
};

export type MimirRefreshTarget =
  | { readonly kind: "classic"; readonly feedConfig: Address }
  | { readonly kind: "composite"; readonly compositeConfig: Address };

/** The consumer's actual instructions (program ids included) and its conservative CU cost. */
export interface MimirConsumer {
  readonly instructions: readonly MimirBetaInstruction[];
  readonly computeUnits: number;
}

export interface MimirTxEstimate { readonly accounts: number; readonly bytes: number; readonly computeUnits: number }

export interface MimirPublishCheck {
  readonly account: Address;
  readonly kind: "classic-snapshot" | "composite-csp";
  readonly slotOffset: number;
  readonly revisionOffset: number;
  readonly statusOffset: number;
  readonly expectedStatus: number;
  readonly validUntilSlotOffset: number;
  readonly snapshotSourceOffset?: number;
  readonly expectedSnapshotSource?: number;
  readonly capModelVersionOffset?: number;
  readonly expectedCapModelVersion?: number;
  readonly alsoRead?: readonly Address[];
}

export interface MimirRefreshTransaction { readonly instructions: readonly MimirBetaInstruction[]; readonly estimate: MimirTxEstimate }

/**
 * Split plans must execute `orderedBundle` in order within one slot (e.g. an ordered bundle).
 * A miss invalidates the consumer bytes: replan and rebuild; never resend the old consumer.
 */
export interface MimirRefreshExecution {
  readonly requiresOrderedSameSlot: true;
  readonly onMiss: "replan";
  readonly orderedBundle: readonly (readonly MimirBetaInstruction[])[];
}

interface MimirSplitPlanFields {
  readonly refreshTransactions: readonly MimirRefreshTransaction[];
  readonly publish: MimirPublishCheck;
  readonly execution: MimirRefreshExecution;
  /** Set when `consumerPriorityFeeLamports` is given: a TxV1 prep fee whose fee/(1+CU) strictly exceeds the consumer's. */
  readonly prepPriorityFeeLamports?: bigint;
}

export type MimirRefreshPlan =
  | { readonly mode: "inline"; readonly instructions: readonly MimirBetaInstruction[]; readonly estimate: MimirTxEstimate; readonly publish: MimirPublishCheck }
  | ({ readonly mode: "split-publish-in-consumer"; readonly consumerPrefix: readonly MimirBetaInstruction[]; readonly estimate: MimirTxEstimate } & MimirSplitPlanFields)
  | ({ readonly mode: "split"; readonly estimate: MimirTxEstimate } & MimirSplitPlanFields);

/** Instructions that must share one transaction, with a conservative CU bound when one is known. */
export interface MimirRefreshUnit {
  readonly instructions: readonly MimirBetaInstruction[];
  readonly computeUnitBound?: number;
}

/**
 * A feed's refresh group. `updates` may move to prep txs; `publish` is one atomic unit (classic: every
 * update + converter + publish; composite: current-point updates + tag 65) that is never split.
 */
export interface MimirRefreshGroup {
  readonly updates: readonly MimirRefreshUnit[];
  readonly publish: MimirRefreshUnit;
  readonly check: MimirPublishCheck;
}

export type MimirRefreshGroupBuilder = (target: MimirRefreshTarget) => Promise<MimirRefreshGroup>;

export interface PlanMimirRefreshArgs {
  readonly programId: Address;
  readonly payer: Address;
  readonly target: MimirRefreshTarget;
  readonly consumer: MimirConsumer;
  readonly buildRefreshGroup: MimirRefreshGroupBuilder;
  /** When present, refresh CU is simulated; otherwise (or on failure) unit bounds are used, and missing bounds refuse. */
  readonly rpc?: MimirBetaPlanningRpc;
  readonly limits?: Readonly<{ maxAccounts?: number; maxTransactionBytes?: number; maxComputeUnits?: number }>;
  readonly consumerPriorityFeeLamports?: bigint;
}

export const MIMIR_REFRESH_MAX_COMPUTE_UNITS = 1_400_000;
const DUMMY_BLOCKHASH = "11111111111111111111111111111111";

function assertConsumer(consumer: MimirConsumer): void {
  if (!consumer || !Array.isArray(consumer.instructions) || !consumer.instructions.length ||
      !Number.isSafeInteger(consumer.computeUnits) || consumer.computeUnits < 0) betaError("INVALID_ARGUMENT", "consumer is malformed");
}

interface Limits { readonly accounts: number; readonly bytes: number; readonly cu: number }

class Estimator {
  private readonly cache = new Map<string, number | null>();
  constructor(private readonly args: PlanMimirRefreshArgs, private readonly limits: Limits) {}

  private async simulate(instructions: readonly MimirBetaInstruction[]): Promise<number | null> {
    const rpc = this.args.rpc; if (!rpc) return null;
    const key = instructions.map((ix) => ix.programAddress + ix.accounts.map((a) => a.address).join() + Array.from(ix.data).join()).join("|");
    if (this.cache.has(key)) return this.cache.get(key)!;
    let units: number | null = null;
    try {
      const latest = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send() as { value?: { blockhash?: string; lastValidBlockHeight?: bigint | number } };
      const tx = await compileMimirBetaTransactionV1({ feePayer: this.args.payer, recentBlockhash: String(latest.value?.blockhash),
        lastValidBlockHeight: BigInt(latest.value?.lastValidBlockHeight ?? 0), instructions: [buildMimirBetaComputeUnitLimitInstruction(this.limits.cu), ...instructions] });
      let b64 = ""; for (const byte of tx.serializedTransaction) b64 += String.fromCharCode(byte);
      const sim = await rpc.simulateTransaction(btoa(b64), { commitment: "confirmed", encoding: "base64", sigVerify: false, replaceRecentBlockhash: false })
        .send() as { value?: { err?: unknown; unitsConsumed?: bigint | number } };
      if (sim.value && sim.value.err === null && sim.value.unitsConsumed !== undefined) units = Number(sim.value.unitsConsumed);
    } catch { /* bounds below */ }
    this.cache.set(key, units);
    return units;
  }

  async refreshUnits(units: readonly MimirRefreshUnit[]): Promise<number> {
    if (!units.length) return 0;
    const simulated = await this.simulate(units.flatMap((u) => u.instructions)); if (simulated !== null) return simulated;
    if (units.some((u) => u.computeUnitBound === undefined)) betaError("SIMULATION_FAILED", "refresh CU unknown: no successful simulation and no conservative bound");
    return units.reduce((sum, u) => sum + u.computeUnitBound!, 0);
  }

  /** Exact compiled estimate of `units` followed by the consumer's instructions; null when it does not fit. */
  async fit(units: readonly MimirRefreshUnit[], consumer?: MimirConsumer): Promise<MimirTxEstimate | null> {
    const instructions = [buildMimirBetaComputeUnitLimitInstruction(this.limits.cu), ...units.flatMap((u) => u.instructions), ...(consumer?.instructions ?? [])];
    let packet;
    try {
      packet = (await compileMimirBetaTransactionV1({ feePayer: this.args.payer, recentBlockhash: DUMMY_BLOCKHASH, lastValidBlockHeight: 0n,
        instructions, ...(this.args.consumerPriorityFeeLamports !== undefined ? { priorityFeeLamports: 0n } : {}) })).packet;
    } catch { return null; }
    if (packet.accountCount > this.limits.accounts || packet.serializedTransactionBytes > this.limits.bytes) return null;
    const computeUnits = await this.refreshUnits(units) + (consumer?.computeUnits ?? 0);
    if (computeUnits > this.limits.cu) return null;
    return { accounts: packet.accountCount, bytes: packet.serializedTransactionBytes, computeUnits };
  }
}

/** Partition atomic units, in order, into the fewest consecutive txs that each fit the limits. */
export async function partitionMimirRefreshUnits(units: readonly MimirRefreshUnit[],
  fit: (units: readonly MimirRefreshUnit[]) => Promise<MimirTxEstimate | null>,
  computeUnitLimit = MIMIR_REFRESH_MAX_COMPUTE_UNITS): Promise<MimirRefreshTransaction[]> {
  const cb = buildMimirBetaComputeUnitLimitInstruction(computeUnitLimit);
  const out: MimirRefreshTransaction[] = [];
  const close = (group: readonly MimirRefreshUnit[], estimate: MimirTxEstimate) =>
    out.push({ instructions: [cb, ...group.flatMap((u) => u.instructions)], estimate });
  let current: MimirRefreshUnit[] = []; let estimate: MimirTxEstimate | null = null;
  for (const unit of units) {
    const next = [...current, unit]; const nextEstimate = await fit(next);
    if (nextEstimate) { current = next; estimate = nextEstimate; continue; }
    if (current.length) close(current, estimate!);
    const alone = await fit([unit]);
    if (!alone) betaError("TRANSACTION_TOO_LARGE", "an atomic Mimir refresh unit does not fit one transaction");
    current = [unit]; estimate = alone;
  }
  if (current.length) close(current, estimate!);
  return out;
}

/**
 * Plan a Mimir refresh with a consumer action: `inline` when everything fits one tx; else for composites
 * `split-publish-in-consumer`; else `split` (whole publish unit in prep, consumer reads at K=0); else refuse.
 */
export async function planMimirRefresh(args: PlanMimirRefreshArgs): Promise<MimirRefreshPlan> {
  assertConsumer(args.consumer);
  const limits: Limits = {
    accounts: Math.min(args.limits?.maxAccounts ?? MIMIR_BETA_TRANSACTION_V1_MAX_ACCOUNTS, MIMIR_BETA_TRANSACTION_V1_MAX_ACCOUNTS),
    bytes: Math.min(args.limits?.maxTransactionBytes ?? MIMIR_BETA_TRANSACTION_V1_MAX_BYTES, MIMIR_BETA_TRANSACTION_V1_MAX_BYTES),
    cu: Math.min(args.limits?.maxComputeUnits ?? MIMIR_REFRESH_MAX_COMPUTE_UNITS, MIMIR_REFRESH_MAX_COMPUTE_UNITS),
  };
  const est = new Estimator(args, limits);
  const consumerAlone = await est.fit([], args.consumer);
  if (!consumerAlone) betaError("TRANSACTION_TOO_LARGE", "the consumer alone does not fit one transaction");
  const group = await args.buildRefreshGroup(args.target);
  for (const ix of [...group.updates, group.publish].flatMap((u) => u.instructions)) {
    if (ix.programAddress !== args.programId) betaError("PROGRAM_ABI_MISMATCH", "refresh group instruction targets another program");
  }
  if (!group.publish.instructions.length) betaError("INVALID_ARGUMENT", "refresh group has no publish instruction");
  const all = [...group.updates, group.publish];
  const cb = buildMimirBetaComputeUnitLimitInstruction(limits.cu);

  const inline = await est.fit(all, args.consumer);
  if (inline) return { mode: "inline", instructions: [cb, ...all.flatMap((u) => u.instructions), ...args.consumer.instructions], estimate: inline, publish: group.check };

  const split = (refreshTransactions: MimirRefreshTransaction[], consumerTx: readonly MimirBetaInstruction[], consumerEstimate: MimirTxEstimate): MimirSplitPlanFields => {
    const fee = args.consumerPriorityFeeLamports;
    const maxPrepCu = Math.max(...refreshTransactions.map((t) => t.estimate.computeUnits));
    return { refreshTransactions, publish: group.check,
      execution: { requiresOrderedSameSlot: true, onMiss: "replan", orderedBundle: [...refreshTransactions.map((t) => t.instructions), consumerTx] },
      ...(fee !== undefined ? { prepPriorityFeeLamports: fee * BigInt(1 + maxPrepCu) / BigInt(1 + consumerEstimate.computeUnits) + 1n } : {}) };
  };

  const consumerWithPublish = group.updates.length ? await est.fit([group.publish], args.consumer) : null;
  if (consumerWithPublish) {
    const consumerPrefix = [cb, ...group.publish.instructions];
    return { mode: "split-publish-in-consumer", consumerPrefix, estimate: consumerWithPublish,
      ...split(await partitionMimirRefreshUnits(group.updates, (u) => est.fit(u), limits.cu), [...consumerPrefix, ...args.consumer.instructions], consumerWithPublish) };
  }
  return { mode: "split", estimate: consumerAlone,
    ...split(await partitionMimirRefreshUnits(all, (u) => est.fit(u), limits.cu), [cb, ...args.consumer.instructions], consumerAlone) };
}
