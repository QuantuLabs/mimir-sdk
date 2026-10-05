import assert from "node:assert/strict";
import { address, type Address } from "@solana/kit";
import { PublicKey } from "@solana/web3.js";
import {
  MIMIR_REFRESH_COMPUTE_BUDGET_PROGRAM_ID,
  MIMIR_REFRESH_DEFAULT_CU_PER_INSTRUCTION,
  planMimirRefresh,
  type MimirConsumerFootprint,
  type MimirRefreshGroup,
} from "../src/beta/refreshPlanner.js";
import type { MimirBetaInstruction } from "../src/beta/types.js";
import { selectMimirClassicProofRequirement } from "../src/refreshGroup.js";

const key = (): Address => address(PublicKey.unique().toBase58());
const program = key();
const payer = key();
const ix = (tag: number, accounts: readonly Address[], dataBytes = 64): MimirBetaInstruction => {
  const data = new Uint8Array(dataBytes); data[0] = tag;
  return { programAddress: program, data, accounts: [{ address: payer, isSigner: true, isWritable: true },
    ...accounts.map((a) => ({ address: a, isSigner: false, isWritable: true }))] };
};
const keys = (n: number) => Array.from({ length: n }, key);
const check = { account: key(), kind: "classic-snapshot", slotOffset: 116, revisionOffset: 96, statusOffset: 104, expectedStatus: 0 } as const;
const consumer = (accounts: readonly Address[], over: Partial<MimirConsumerFootprint> = {}): MimirConsumerFootprint =>
  ({ accounts, instructionCount: 1, instructionDataBytes: 600, computeUnits: 300_000, signers: 1, ...over });
const plan = (group: MimirRefreshGroup, c: MimirConsumerFootprint) => planMimirRefresh({ programId: program, payer,
  target: { kind: "classic", feedConfig: key() }, consumer: c, buildRefreshGroup: async () => group });
const tags = (list: readonly MimirBetaInstruction[]) => list.filter((i) => i.programAddress !== MIMIR_REFRESH_COMPUTE_BUDGET_PROGRAM_ID).map((i) => i.data[0]);

// Inline, with shared accounts deduplicated.
{
  const shared = keys(6);
  const group = { updates: [[ix(77, [...shared, ...keys(4)])]], publish: [ix(60, shared.slice(0, 3))], check };
  const p = await plan(group, consumer([...shared, ...keys(2)]));
  assert.equal(p.mode, "inline");
  assert.deepEqual(tags(p.instructions), [77, 60]);
  // payer + compute budget + program + 10 refresh keys + 2 consumer-only keys
  assert.equal(p.estimate.accounts, 15);
  assert.equal(p.estimate.computeUnits, 2 * MIMIR_REFRESH_DEFAULT_CU_PER_INSTRUCTION + 300_000);
}

// Over 64 accounts: updates move to ordered prep txs, publish stays in the consumer tx.
{
  const units = [77, 77, 77, 77, 77].map((t) => [ix(t, keys(14))]);
  const group = { updates: units, publish: [ix(65, keys(10))], check };
  const p = await plan(group, consumer(keys(28)));
  assert.equal(p.mode, "split-publish-in-consumer");
  if (p.mode !== "split-publish-in-consumer") throw new Error("unreachable");
  assert.deepEqual(tags(p.consumerPrefix), [65]);
  const flat = p.refreshTransactions.flatMap((t) => t.instructions.filter((i) => i.programAddress === program));
  assert.deepEqual(flat, units.flat());
  assert.ok(p.refreshTransactions.length >= 2);
  for (const t of p.refreshTransactions) assert.ok(t.estimate.accounts <= 64 && t.estimate.bytes <= 4096);
  assert.ok(p.estimate.accounts <= 64);
}

// Converter unit (77+60) is never split across txs.
{
  const units = [[ix(77, keys(30))], [ix(77, keys(20)), ix(60, keys(8))], [ix(77, keys(25))]];
  const p = await plan({ updates: units, publish: [ix(65, keys(10))], check }, consumer(keys(28)));
  if (p.mode !== "split-publish-in-consumer") throw new Error(`unexpected ${p.mode}`);
  const parts = p.refreshTransactions.map((t) => t.instructions.filter((i) => i.programAddress === program));
  const owner = parts.findIndex((x) => x.includes(units[1]![1]!));
  assert.ok(parts[owner]!.includes(units[1]![0]!));
  assert.deepEqual(parts.flat(), units.flat());
}

// Publish plus consumer exceeds the limits: everything goes into prep, publish last.
{
  const units = [[ix(77, keys(20))], [ix(77, keys(20))]];
  const group = { updates: units, publish: [ix(83, keys(40))], check };
  const p = await plan(group, consumer(keys(28)));
  assert.equal(p.mode, "split");
  if (p.mode !== "split") throw new Error("unreachable");
  const last = p.refreshTransactions[p.refreshTransactions.length - 1]!;
  assert.equal(tags(last.instructions).at(-1), 83);
}

// CU boundary: refresh + consumer over the CU limit is not inline.
{
  const group = { updates: [[ix(77, keys(3))]], publish: [ix(60, keys(3))], check };
  const fits = 1_400_000 - 2 * MIMIR_REFRESH_DEFAULT_CU_PER_INSTRUCTION;
  assert.equal((await plan(group, consumer(keys(2), { computeUnits: fits }))).mode, "inline");
  assert.equal((await plan(group, consumer(keys(2), { computeUnits: fits + 1 }))).mode, "split-publish-in-consumer");
}

// Byte boundary: consumer data pushes the tx over 4096 bytes.
{
  const group = { updates: [[ix(77, keys(3))]], publish: [ix(60, keys(3))], check };
  assert.equal((await plan(group, consumer(keys(2), { instructionDataBytes: 3000 }))).mode, "inline");
  assert.notEqual((await plan(group, consumer(keys(2), { instructionDataBytes: 3700 }))).mode, "inline");
}

// Foreign program instructions are refused.
await assert.rejects(plan({ updates: [], publish: [{ ...ix(60, []), programAddress: key() }], check }, consumer([])));

// Proof requirement selection.
const facts = { snapshotRevision: 5n, snapshotSource: 1, adapters: [1, 2], ringFlags: [0, 0], cpmmQuiet: false };
assert.equal(selectMimirClassicProofRequirement(facts), "mixed-bounded-v1");
assert.equal(selectMimirClassicProofRequirement({ ...facts, adapters: [7], ringFlags: [0] }), "damm-onlyb-interval-v1");
assert.equal(selectMimirClassicProofRequirement({ ...facts, adapters: [2], ringFlags: [0], cpmmQuiet: true }), "cpmm-quiet-interval-v2");
assert.equal(selectMimirClassicProofRequirement({ ...facts, adapters: [1], ringFlags: [0] }), undefined);
assert.equal(selectMimirClassicProofRequirement({ ...facts, adapters: [4, 6], ringFlags: [0, 0] }), undefined);
assert.throws(() => selectMimirClassicProofRequirement({ ...facts, snapshotSource: 9 }));

console.log("refreshPlanner tests passed");
