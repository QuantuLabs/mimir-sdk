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

// Readiness (§7 a–f).
{
  const { assessMimirRefresh, classifyMimirClassicCohort, mimirSampledRefreshReadiness, mimirReadinessFromBuildError,
    mimirPublicationHeadroomSlots, assertMimirPublicationSupportsK, verifyMimirPublicationForConsumer } = await import("../src/beta/refreshPlanner.js");
  const { initialMimirSampledReadiness } = await import("../src/internal/sampledTemporalCore.js");
  const rpc = (err: unknown, accounts: readonly (Uint8Array | null)[] = [null, null]) => ({
    getLatestBlockhash: () => ({ send: async () => ({ value: { blockhash: "11111111111111111111111111111111", lastValidBlockHeight: 1n } }) }),
    simulateTransaction: () => ({ send: async () => ({ value: { err, unitsConsumed: 1000n, logs: [] } }) }),
    getMultipleAccounts: () => ({ send: async () => ({ value: accounts.map((a) => a ? { data: [Buffer.from(a).toString("base64"), "base64"] } : null) }) }),
  }) as never;
  const ccheck = { ...check, kind: "composite-csp", slotOffset: 112, validUntilSlotOffset: 120, expectedSnapshotSource: undefined, snapshotSourceOffset: undefined } as const;
  const composite: MimirRefreshGroup = { updates: keys(3).map(() => unit([ix(77, keys(10))])), publish: unit([ix(65, keys(12))], 150_000), check: ccheck,
    ageLimits: { maxSnapshotAgeSlots: 150, maxComponentSnapshotAgeSlots: 150 } };
  const assess = (group: MimirRefreshGroup, r?: unknown, k = 0) => assessMimirRefresh({ programId: program, payer, target: { kind: "composite", compositeConfig: key() },
    consumer: { ...consumer(keys(8)), maxPublicationAgeSlots: k }, buildRefreshGroup: async () => group, ...(r ? { rpc: r as never } : {}) });

  // (a) cold spot 65: components + 65 only, no classic 60/83, full refresh.
  const a = await assess(composite, rpc(null), 10);
  assert.equal(a.state, "needs-full-refresh");
  if (a.state !== "needs-full-refresh") throw new Error("unreachable");
  assert.equal(a.expectedSnapshotSource, "composite");
  assert.ok([...composite.updates, composite.publish].flatMap((u) => u.instructions).every((i) => i.data[0] !== 60 && i.data[0] !== 83));

  // (b) a semantic simulation verdict (e.g. 65 rejecting a flags7 component) stays not-ready; CU fallback cannot erase it.
  const b = await assess(composite, rpc({ InstructionError: [4, { Custom: 15 }] }));
  assert.equal(b.state, "not-ready");
  if (b.state !== "not-ready") throw new Error("unreachable");
  assert.equal(b.evidence.instructionIndex, 3); assert.equal(b.evidence.tag, 65); assert.equal(b.evidence.customCode, 15);

  // (c) JTO2-like DLMM + Whirlpool 50/50: not-ready with the marker maturity deadline; majority-qualified or mono cohorts pass.
  const c = classifyMimirClassicCohort([{ weightBps: 5000, ringFlags: 3 }, { weightBps: 5000, ringFlags: 1, whirlpoolMarkerUnixTs: 1791187711n }]);
  assert.equal(c?.state, "not-ready");
  if (c?.state !== "not-ready") throw new Error("unreachable");
  assert.equal(c.dependency, "unchanged-marker"); assert.equal(c.retryAfter?.unixTs, 1791187832n); assert.equal(c.sourceIndex, 1);
  assert.equal(classifyMimirClassicCohort([{ weightBps: 6000, ringFlags: 3 }, { weightBps: 4000, ringFlags: 1 }]), null);
  assert.equal(classifyMimirClassicCohort([{ weightBps: 10000, ringFlags: 3 }]), null);
  assert.equal((await assess({ ...composite, notReady: c })).state, "not-ready");

  // (d) kind 9: accepted-record count, chain-second spacing/bucket/max gap and span.
  const d = mimirSampledRefreshReadiness(initialMimirSampledReadiness(), [ix(77, keys(4))]);
  assert.equal(d?.state, "needs-spaced-refreshes");
  if (d?.state !== "needs-spaced-refreshes") throw new Error("unreachable");
  assert.deepEqual([d.count, d.countIsLowerBound, d.minSpacingSeconds, d.bucketSeconds, d.maxSpacingSeconds, d.minSupportSeconds], [13, true, 8, 10, 15, 120]);
  assert.equal(mimirSampledRefreshReadiness({ ...initialMimirSampledReadiness(), status: "quality-hold" }, [])?.state, "not-ready");
  assert.equal(mimirSampledRefreshReadiness({ ...initialMimirSampledReadiness(), status: "ready" }, []), null);

  // (e) quiet anchor without a committed anchor and DAMM sticky invalidation stay explicit.
  const e1 = mimirReadinessFromBuildError(new Error("w"), { refreshOnlyInstructions: [ix(77, [])], remainingWarmupSeconds: null });
  assert.equal(e1?.state, "needs-spaced-refreshes"); assert.equal(e1?.state === "needs-spaced-refreshes" && e1.countIsLowerBound, true);
  const e2 = mimirReadinessFromBuildError(Object.assign(new Error("d"), { code: "MimirDammOnlyBIntervalUnavailable", reason: "invalid-witness" }), null);
  assert.equal(e2?.state === "not-ready" && e2.reason, "damm-invalid-witness"); assert.equal(e2?.state === "not-ready" && e2.dependency, "external-state");
  assert.equal(mimirReadinessFromBuildError(new Error("other"), null), null);
  await assert.rejects(assessMimirRefresh({ programId: program, payer, target: { kind: "classic", feedConfig: key() }, consumer: consumer(keys(2)),
    buildRefreshGroup: async () => { throw new Error("boom"); } }), /boom/);

  // (f) residual budget from the actual publication.
  const snap = (src: number, p: bigint, v: bigint, a = 0n, status = 0) => {
    const data = new Uint8Array(512); const dv = new DataView(data.buffer);
    dv.setBigUint64(96, 7n, true); data[104] = status; data[107] = src; dv.setBigUint64(116, p, true); dv.setBigUint64(124, v, true); dv.setBigUint64(156, a, true);
    return data;
  };
  const c2 = { ...check, expectedSnapshotSource: 2 } as const;
  assert.equal(mimirPublicationHeadroomSlots(snap(2, 1000n, 1150n, 1000n), c2, { maxSnapshotAgeSlots: 150, maxSourceActivityAgeSlots: 150 }), 150n);
  assert.equal(mimirPublicationHeadroomSlots(snap(2, 1000n, 1150n, 900n), c2, { maxSnapshotAgeSlots: 150, maxSourceActivityAgeSlots: 150 }), 50n);
  assert.equal(mimirPublicationHeadroomSlots(snap(2, 1000n, 1150n, 1000n), c2, { maxSnapshotAgeSlots: 150, consumerMaxSnapshotAgeSlots: 20 }), 20n);
  assert.equal(mimirPublicationHeadroomSlots(snap(5, 1000n, 1030n, 1n), check, { maxSnapshotAgeSlots: 150, maxSourceActivityAgeSlots: 1 }), 30n);
  const csp = new Uint8Array(512); new DataView(csp.buffer).setBigUint64(112, 1000n, true); new DataView(csp.buffer).setBigUint64(120, 1005n, true);
  assert.equal(mimirPublicationHeadroomSlots(csp, ccheck), 5n);
  assert.throws(() => assertMimirPublicationSupportsK(csp, ccheck, 6), /PUBLICATION_AGE_UNSUPPORTED/);
  assert.equal(assertMimirPublicationSupportsK(snap(2, 1000n, 1150n, 900n), c2, 50, { maxSourceActivityAgeSlots: 150 }), 50n);
  assert.throws(() => assertMimirPublicationSupportsK(snap(2, 1000n, 1150n, 900n), c2, 51, { maxSourceActivityAgeSlots: 150 }), /PUBLICATION_AGE_UNSUPPORTED/);
  const v = (data: Uint8Array, clockSlot: bigint, k: number, expected?: object) => verifyMimirPublicationForConsumer({ data, check: c2, clockSlot, maxPublicationAgeSlots: k, ...(expected ? { expected } : {}) });
  assert.deepEqual(v(snap(2, 1000n, 1150n), 1010n, 10), { ok: true, publicationSlot: 1000n, validUntilSlot: 1150n, ageSlots: 10n, lastUsableSlot: 1010n });
  assert.equal(v(snap(2, 1000n, 1150n), 1011n, 10).ok, false);
  assert.deepEqual(v(snap(2, 1000n, 1005n), 1006n, 10), { ok: false, reason: "EXPIRED" });
  assert.deepEqual(v(snap(2, 1000n, 1150n, 0n, 1), 1000n, 10), { ok: false, reason: "NOT_FRESH" });
  assert.deepEqual(v(snap(5, 1000n, 1150n), 1000n, 10), { ok: false, reason: "WRONG_SOURCE" });
  assert.deepEqual(v(snap(2, 1000n, 1150n), 1000n, 10, { revision: 8n }), { ok: false, reason: "WRONG_REVISION" });

  // Ready: stored FRESH publication with K slots of actual headroom; insufficient headroom falls through to a full refresh.
  const clock = new Uint8Array(40); new DataView(clock.buffer).setBigUint64(0, 1002n, true);
  const ready = await assess(composite, rpc(null, [csp, clock]), 3);
  assert.equal(ready.state, "ready"); assert.equal(ready.state === "ready" && ready.lastUsableSlot, 1003n);
  assert.equal((await assess(composite, rpc(null, [csp, clock]), 6)).state, "needs-full-refresh");
  console.log("refreshPlanner readiness tests passed");
}
