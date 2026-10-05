import assert from "node:assert/strict";
import { address, type Address } from "@solana/kit";
import { PublicKey } from "@solana/web3.js";
import {
  MIMIR_REFRESH_COMPUTE_BUDGET_PROGRAM_ID,
  planMimirRefresh,
  type MimirConsumer,
  type MimirRefreshGroup,
  type MimirRefreshPlan,
  type MimirRefreshUnit,
} from "../src/beta/refreshPlanner.js";
import { compileMimirBetaTransactionV1 } from "../src/beta/transactionV1.js";
import type { MimirBetaInstruction } from "../src/beta/types.js";
import { selectMimirClassicProofRequirement } from "../src/refreshGroup.js";

const key = (): Address => address(PublicKey.unique().toBase58());
const program = key();
const consumerProgram = key();
const payer = key();
const meta = (a: Address, isSigner = false) => ({ address: a, isSigner, isWritable: true });
const ix = (tag: number, accounts: readonly Address[], dataBytes = 64, programAddress = program): MimirBetaInstruction => {
  const data = new Uint8Array(dataBytes); data[0] = tag;
  return { programAddress, data, accounts: [meta(payer, true), ...accounts.map((a) => meta(a))] };
};
const keys = (n: number) => Array.from({ length: n }, key);
const check = { account: key(), kind: "classic-snapshot", slotOffset: 116, revisionOffset: 96, statusOffset: 104, expectedStatus: 0,
  validUntilSlotOffset: 124, snapshotSourceOffset: 107, expectedSnapshotSource: 5 } as const;
const unit = (instructions: MimirBetaInstruction[], computeUnitBound = 100_000): MimirRefreshUnit => ({ instructions, computeUnitBound });
const consumer = (accounts: readonly Address[], dataBytes = 600, computeUnits = 300_000, extra: MimirBetaInstruction[] = []): MimirConsumer =>
  ({ instructions: [ix(1, accounts, dataBytes, consumerProgram), ...extra], computeUnits });
const plan = (group: MimirRefreshGroup, c: MimirConsumer, more: { consumerPriorityFeeLamports?: bigint } = {}) => planMimirRefresh({ programId: program, payer,
  target: { kind: "classic", feedConfig: key() }, consumer: c, buildRefreshGroup: async () => group, ...more });
const tags = (list: readonly MimirBetaInstruction[]) => list.filter((i) => i.programAddress !== MIMIR_REFRESH_COMPUTE_BUDGET_PROGRAM_ID).map((i) => i.data[0]);
const bytes = async (instructions: readonly MimirBetaInstruction[], priorityFeeLamports?: bigint) =>
  (await compileMimirBetaTransactionV1({ feePayer: payer, recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0n, instructions,
    ...(priorityFeeLamports !== undefined ? { priorityFeeLamports } : {}) })).serializedTransaction.length;
const rejects = (p: Promise<unknown>, code: string) => assert.rejects(p, (e: Error) => e.message.startsWith(code + ":"));
/** Every tx of a split plan compiles under the caps, and the consumer tx is last. */
async function assertBundle(p: MimirRefreshPlan, c: MimirConsumer) {
  if (p.mode === "inline") { assert.equal(await bytes(p.instructions), p.estimate.bytes); return; }
  const fee = p.prepPriorityFeeLamports !== undefined ? 0n : undefined;
  assert.equal(p.execution.onMiss, "replan"); assert.equal(p.consumerMustAcceptAgeSlots, 0); assert.equal(p.publish.maxAgeSlots, 0);
  if (p.execution.ordering !== "ordered-same-slot") throw new Error("expected ordered-same-slot at K=0");
  assert.equal(p.execution.orderedBundle.length, p.refreshTransactions.length + 1);
  for (const [i, t] of p.refreshTransactions.entries()) {
    assert.deepEqual(p.execution.orderedBundle[i], t.instructions); assert.equal(await bytes(t.instructions, fee), t.estimate.bytes);
  }
  const last = p.execution.orderedBundle.at(-1)!;
  assert.deepEqual(last.slice(-c.instructions.length), c.instructions); assert.equal(await bytes(last, fee), p.estimate.bytes);
}

// (b) NativeTwap mono [77,60] with a small consumer: inline, consumer last, exact bytes.
{
  const c = consumer(keys(8));
  const p = await plan({ updates: [], publish: unit([ix(77, keys(10)), ix(60, keys(4))]), check }, c);
  assert.equal(p.mode, "inline");
  if (p.mode !== "inline") throw new Error("unreachable");
  assert.deepEqual(tags(p.instructions), [77, 60, 1]);
  assert.equal(p.estimate.computeUnits, 400_000);
  await assertBundle(p, c);
}

// Exact bytes: 4096 is inline, 4097 is not (the 4-byte header / per-occurrence index case).
{
  const group = { updates: [], publish: unit([ix(77, keys(10), 1500), ix(60, keys(4))]), check };
  const shared = keys(6);
  const probe = await plan(group, consumer(shared, 600));
  const base = probe.mode === "inline" ? probe.estimate.bytes : 0;
  const atLimit = consumer(shared, 600 + 4096 - base);
  const p = await plan(group, atLimit);
  assert.equal(p.mode, "inline"); assert.equal(p.mode === "inline" && p.estimate.bytes, 4096);
  const over = consumer(shared, 601 + 4096 - base);
  const q = await plan(group, over);
  assert.equal(q.mode, "split"); await assertBundle(q, over);
}

// Classic: the publish unit is atomic. Over limits it moves whole into prep (split, K=0); never split across txs.
{
  const publish = [...keys(5).map(() => ix(77, keys(9))), ix(83, keys(14))];
  const c = consumer(keys(28), 1400);
  const p = await plan({ updates: [], publish: unit(publish, 500_000), check }, c);
  assert.equal(p.mode, "split");
  if (p.mode !== "split") throw new Error("unreachable");
  assert.equal(p.refreshTransactions.length, 1);
  assert.deepEqual(p.refreshTransactions[0]!.instructions.filter((i) => i.programAddress === program), publish);
  await assertBundle(p, c);
}

// (a) Colada: classic 5 sources + SOL conversion [77,60], consumer 28 accounts / 1,400 B / 300k CU.
{
  const feed = keys(6); const sol = keys(4);
  const publish = [...keys(5).map(() => ix(77, [...feed, ...keys(5)], 120)), ix(77, [...sol, ...keys(5)], 120), ix(60, sol), ix(83, [...feed, ...keys(5)], 160)];
  const c = consumer(keys(28), 1400);
  const distinct = new Set([payer, program, ...publish.flatMap((i) => i.accounts.map((a) => a.address))]).size + 1;
  const unitBytes = await bytes([ix(2, [], 5, MIMIR_REFRESH_COMPUTE_BUDGET_PROGRAM_ID), ...publish]).catch(() => null);
  const p = plan({ updates: [], publish: unit(publish, 1_000_000), check }, c);
  if (unitBytes !== null) {
    const r = await p; assert.equal(r.mode, "split"); await assertBundle(r, c);
  } else await rejects(p, "TRANSACTION_TOO_LARGE");
  console.log(`colada (a) atomic unit: ${distinct} accounts, ${unitBytes ?? "uncompilable"} B`);
}

// Point refresh bound + 1M-CU consumer: never inline; the unit goes to prep.
{
  const c = consumer(keys(4), 200, 1_000_000);
  const p = await plan({ updates: [], publish: unit([ix(77, keys(8)), ix(83, keys(10))], 880_000), check }, c);
  assert.equal(p.mode, "split");
  if (p.mode !== "split") throw new Error("unreachable");
  assert.equal(p.refreshTransactions[0]!.estimate.computeUnits, 880_000);
}

// No simulation and no bound: refuse.
await rejects(plan({ updates: [], publish: { instructions: [ix(77, keys(3)), ix(60, keys(3))] }, check }, consumer(keys(2))), "SIMULATION_FAILED");

// The consumer alone must fit: 65 accounts, 13 signers, 65 instructions, CU.
await rejects(plan({ updates: [], publish: unit([ix(60, [])]), check }, consumer(keys(65), 10)), "TRANSACTION_TOO_LARGE");
await rejects(plan({ updates: [], publish: unit([ix(60, [])]), check },
  { instructions: [{ ...ix(1, [], 8, consumerProgram), accounts: keys(12).map((a) => meta(a, true)) }], computeUnits: 1 }), "TRANSACTION_TOO_LARGE");
await rejects(plan({ updates: [], publish: unit([ix(60, [])]), check },
  { instructions: Array.from({ length: 64 }, () => ix(1, [], 8, consumerProgram)), computeUnits: 1 }), "TRANSACTION_TOO_LARGE");
await rejects(plan({ updates: [], publish: unit([ix(60, [])]), check }, consumer(keys(2), 8, 1_400_001)), "TRANSACTION_TOO_LARGE");

// (c) Composite, 5 components: [77×5] in prep, [65] in the consumer tx; prep fee strictly outranks the consumer's.
{
  const updates = keys(5).map(() => unit([ix(77, keys(14))]));
  const c = consumer(keys(28), 600);
  const p = await plan({ updates, publish: unit([ix(65, keys(12))], 150_000), check }, c, { consumerPriorityFeeLamports: 10_000n });
  assert.equal(p.mode, "split-publish-in-consumer");
  if (p.mode !== "split-publish-in-consumer") throw new Error("unreachable");
  assert.deepEqual(tags(p.consumerPrefix), [65]);
  assert.deepEqual(p.refreshTransactions.flatMap((t) => t.instructions.filter((i) => i.programAddress === program)), updates.flatMap((u) => u.instructions));
  await assertBundle(p, c);
  const fee = p.prepPriorityFeeLamports!;
  for (const t of p.refreshTransactions) assert.ok(fee * BigInt(1 + p.estimate.computeUnits) > 10_000n * BigInt(1 + t.estimate.computeUnits));
}

// Composite with a current-point component: its 77 stays with 65 in the consumer tx.
{
  const updates = keys(4).map(() => unit([ix(77, keys(14))]));
  const point = ix(77, keys(6));
  const c = consumer(keys(20), 300);
  const p = await plan({ updates, publish: unit([point, ix(65, keys(12))], 540_000), check }, c);
  assert.equal(p.mode, "split-publish-in-consumer");
  if (p.mode !== "split-publish-in-consumer") throw new Error("unreachable");
  assert.deepEqual(tags(p.consumerPrefix), [77, 65]); assert.equal(p.consumerPrefix[1], point);
  await assertBundle(p, c);
}

// Converter unit (77+60) is never split across txs.
{
  const units = [unit([ix(77, keys(30))]), unit([ix(77, keys(20)), ix(60, keys(8))]), unit([ix(77, keys(25))])];
  const p = await plan({ updates: units, publish: unit([ix(65, keys(10))]), check }, consumer(keys(28)));
  if (p.mode !== "split-publish-in-consumer") throw new Error(`unexpected ${p.mode}`);
  const parts = p.refreshTransactions.map((t) => t.instructions.filter((i) => i.programAddress === program));
  const owner = parts.findIndex((x) => x.includes(units[1]!.instructions[1]!));
  assert.ok(parts[owner]!.includes(units[1]!.instructions[0]!));
}

// Foreign program instructions are refused.
await rejects(plan({ updates: [], publish: unit([{ ...ix(60, []), programAddress: key() }]), check }, consumer([])), "PROGRAM_ABI_MISMATCH");

// Proof requirement selection (parity with the app's publish-price.ts).
const facts = { snapshotRevision: 5n, snapshotSource: 1, adapters: [1, 2], ringFlags: [0, 0], cpmmQuiet: false };
assert.equal(selectMimirClassicProofRequirement(facts), "mixed-bounded-v1");
assert.equal(selectMimirClassicProofRequirement({ ...facts, adapters: [7], ringFlags: [0] }), "damm-onlyb-interval-v1");
assert.equal(selectMimirClassicProofRequirement({ ...facts, adapters: [2], ringFlags: [0], cpmmQuiet: true }), "cpmm-quiet-interval-v2");
assert.equal(selectMimirClassicProofRequirement({ ...facts, adapters: [1], ringFlags: [0] }), undefined);
assert.equal(selectMimirClassicProofRequirement({ ...facts, adapters: [4, 6], ringFlags: [0, 0] }), undefined);
assert.equal(selectMimirClassicProofRequirement({ ...facts, snapshotRevision: 0n, snapshotSource: 0, adapters: [0], ringFlags: [0] }), "mixed-bounded-v1");
assert.throws(() => selectMimirClassicProofRequirement({ ...facts, adapters: [0], ringFlags: [0] }));
assert.throws(() => selectMimirClassicProofRequirement({ ...facts, snapshotSource: 9 }));

console.log("refreshPlanner tests passed");

// Confirmed-prep with K: classic split bounded by max_snapshot_age_slots; composite bounded by the component age limit.
{
  const publish = [...keys(5).map(() => ix(77, keys(9))), ix(83, keys(14))];
  const kc = (k: number): MimirConsumer => ({ ...consumer(keys(28), 1400), maxPublicationAgeSlots: k });
  const classic: MimirRefreshGroup = { updates: [], publish: unit(publish, 500_000), check, ageLimits: { maxSnapshotAgeSlots: 8 } };
  const p = await plan(classic, kc(4));
  assert.equal(p.mode, "split");
  assert.deepEqual(p.execution, { ordering: "confirmed-prep", prepCommitment: "confirmed", maxPublicationAgeSlots: 4, onMiss: "replan" });
  assert.equal(p.consumerMustAcceptAgeSlots, 4); assert.equal(p.publish.maxAgeSlots, 4); assert.equal(p.componentAgeBudgetLeftSlots, undefined);
  assert.equal((await plan(classic, kc(8))).mode, "split");
  await rejects(plan(classic, kc(9)), "PUBLICATION_AGE_UNSUPPORTED");
  await rejects(plan({ ...classic, ageLimits: undefined }, kc(1)), "PUBLICATION_AGE_UNSUPPORTED");
  await rejects(plan(classic, kc(-1)), "INVALID_ARGUMENT");

  const ccheck = { ...check, kind: "composite-csp" } as const;
  const composite: MimirRefreshGroup = { updates: keys(5).map(() => unit([ix(77, keys(14))])), publish: unit([ix(65, keys(12))], 150_000), check: ccheck,
    ageLimits: { maxSnapshotAgeSlots: 2, maxComponentSnapshotAgeSlots: 6 } };
  const q = await plan(composite, { ...consumer(keys(20), 1200), maxPublicationAgeSlots: 4 });
  assert.equal(q.mode, "split-publish-in-consumer");
  assert.equal(q.execution.ordering, "confirmed-prep"); assert.equal(q.publish.maxAgeSlots, 0); assert.equal(q.componentAgeBudgetLeftSlots, 2);
  await rejects(plan(composite, { ...consumer(keys(20), 1200), maxPublicationAgeSlots: 7 }), "PUBLICATION_AGE_UNSUPPORTED");
}
