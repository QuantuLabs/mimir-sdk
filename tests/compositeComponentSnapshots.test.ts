import assert from "node:assert/strict";
import { mock } from "node:test";
import { ComputeBudgetProgram, PublicKey } from "@solana/web3.js";
import type { Address } from "@solana/kit";

const program = new PublicKey(new Uint8Array(32).fill(31)), payer = new PublicKey(new Uint8Array(32).fill(32)).toBase58() as Address;
const pda = (seed: string, ...values: (Uint8Array | number[])[]) =>
  PublicKey.findProgramAddressSync([Buffer.from(seed), ...values.map((v) => Buffer.from(v))], program)[0];
const id = (n: number) => new Uint8Array(32).fill(n);
const b58 = (k: PublicKey) => k.toBase58() as Address;

// Component feeds: 1 = CPMM bounded, 2 = CLMM scalar, 3 = DLMM scalar; 9 = CPMM SOL conversion.
const adapterOf: Record<number, number> = { 1: 2, 2: 1, 3: 3, 9: 2 };
let components = [1, 2, 3], conversion = true;
const requests: { feed: number; proofRequirement?: string }[] = [];

const codecUrl = new URL("../src/codec.ts", import.meta.url), codec = await import(codecUrl.href);
mock.module(codecUrl.href, { namedExports: { ...codec,
  decodeCompositeFeedConfigHeader: () => ({ compositeFeedId: id(77), configRevision: 4n, priceExponent: -8, maxSnapshotAgeSlots: 30,
    maxComponentSnapshotAgeSlots: 20, components: components.map((f) => ({ feedId: id(f), sourceConfig: pda("source_config", id(f), [0]).toBytes() })),
    solConversionSourceConfig: conversion ? pda("source_config", id(9), [0]).toBytes() : new Uint8Array(32) }),
  decodeAdminConfigHeader: () => ({ feeTreasury: new Uint8Array(32).fill(33), compositeRefreshFeeLamports: 5n }) } });
const sourceUrl = new URL("../src/internal/nativeMonoRefreshCore.ts", import.meta.url), source = await import(sourceUrl.href);
mock.module(sourceUrl.href, { namedExports: { ...source, decodeSourceConfigHeader: (d: Uint8Array) => ({ adapterType: adapterOf[d[0]!]! }) } });
const liveUrl = new URL("../src/liveRefresh.ts", import.meta.url), live = await import(liveUrl.href);
mock.module(liveUrl.href, { namedExports: { ...live,
  buildMimirExistingFeedLiveRefreshEnvelope: async (a: { feeds: { feedId: Uint8Array; proofRequirement?: string }[] }) => {
    const feed = a.feeds[0]!.feedId[0]!; requests.push({ feed, proofRequirement: a.feeds[0]!.proofRequirement });
    const ix = (tag: number) => ({ programId: program, keys: [{ pubkey: pda("feed_snapshot", id(feed)), isSigner: false, isWritable: true }],
      data: Buffer.alloc(400, tag) });
    const mixed = a.feeds[0]!.proofRequirement === "mixed-bounded-v1";
    return { plans: [{ instructions: [ComputeBudgetProgram.setComputeUnitLimit({ units: 250_000 }), ix(77), ix(mixed ? 83 : 60)],
      ...(mixed ? { mixedBounded: { sourceKinds: [2] } } : {}) }] };
  } } });
const { createMimirRefreshGroupBuilder } = await import("../src/refreshGroup.js");
const { planMimirRefresh } = await import("../src/beta/refreshPlanner.js");

const accounts = new Map<string, Uint8Array>();
const snap = new Uint8Array(512); snap[107] = 1; new DataView(snap.buffer).setBigUint64(96, 3n, true);
for (const f of [1, 2, 3, 9]) {
  accounts.set(pda("feed_snapshot", id(f)).toBase58(), snap);
  const sc = new Uint8Array(384); sc[0] = f; sc.set(id(f), 16); accounts.set(pda("source_config", id(f), [0]).toBase58(), sc);
}
accounts.set(pda("composite_snapshot", id(77)).toBase58(), snap);
accounts.set(pda("admin_config", [1, 0]).toBase58(), new Uint8Array(8));
accounts.set(pda("composite_feed_config", id(77)).toBase58(), new Uint8Array(8));
const info = (key: PublicKey) => accounts.has(key.toBase58()) ? { owner: program, executable: false, lamports: 1, data: Buffer.from(accounts.get(key.toBase58())!) } : null;
const connection = { getAccountInfo: async (key: PublicKey) => info(key), getMultipleAccountsInfo: async (keys: PublicKey[]) => keys.map(info) };
const builder = createMimirRefreshGroupBuilder({ connection: connection as never, profile: { cluster: "localnet", name: "custom", programId: program } as never, payer });
const target = { kind: "composite", compositeConfig: b58(pda("composite_feed_config", id(77))) } as const;

// CPMM bounded + CLMM/DLMM scalar components with a CPMM conversion: CPMM publishes [77,83] in execution, CLMM/DLMM [77,60] (tag 65 accepts ATOMIC_LITE), then the conversion, then tag 65.
{
  const group = await builder(target);
  assert.deepEqual(group.updates.map((u) => u.instructions.map((i) => i.data[0])), [[77, 83], [77, 60], [77, 60], [77, 83]]);
  assert.deepEqual(requests.map((r) => [r.feed, r.proofRequirement]), [[1, "mixed-bounded-v1"], [2, undefined], [3, undefined], [9, "mixed-bounded-v1"]]);
  assert.deepEqual(group.publish.instructions.map((i) => i.data[0]), [65]);
  const tail = group.publish.instructions[0]!.accounts.slice(8).map((a) => a.address);
  assert.deepEqual(tail, [
    ...[1, 2, 3].flatMap((f) => [b58(pda("feed_snapshot", id(f))), b58(pda("source_config", id(f), [0]))]),
    b58(pda("source_config", id(9), [0])), b58(pda("feed_snapshot", id(9))),
  ]);
  assert.ok(group.publish.instructions[0]!.accounts.slice(8).every((a) => !a.isWritable && !a.isSigner));

  // Packet limits: the whole group fits one tx with a small consumer, else component publications move to ordered prep units.
  const consumerProgram = new PublicKey(new Uint8Array(32).fill(40)).toBase58() as Address;
  const consumer = (dataBytes: number) => ({ instructions: [{ programAddress: consumerProgram, accounts: [], data: new Uint8Array(dataBytes) }], computeUnits: 100_000 });
  const plan = (dataBytes: number, g = group) => planMimirRefresh({ programId: b58(program), payer, target, consumer: consumer(dataBytes),
    buildRefreshGroup: async () => g, limits: { maxComputeUnits: 1_400_000 } });
  const small = { ...group, updates: group.updates.slice(0, 1).map((u) => ({ ...u, instructions: u.instructions.map((i) => ({ ...i, data: i.data.slice(0, 8) })) })) };
  assert.equal((await plan(8, small)).mode, "inline");
  const split = await plan(200);
  assert.equal(split.mode, "split-publish-in-consumer");
  if (split.mode !== "split-publish-in-consumer") throw new Error("unreachable");
  assert.equal(split.execution.maxPrepToConsumerSlots, 20);
  assert.deepEqual(split.refreshTransactions.flatMap((t) => t.instructions).map((i) => i.data[0]).filter((t) => t !== 2), [77, 83, 77, 60, 77, 60, 77, 83]);
  assert.deepEqual(split.consumerPrefix.map((i) => i.data[0]).slice(1), [65]);
}

// USDC composite of mixed families: no conversion pair.
{
  components = [2, 1]; conversion = false; requests.length = 0;
  const group = await builder(target);
  assert.equal(group.updates.length, 2);
  assert.deepEqual(group.publish.instructions[0]!.accounts.slice(8).map((a) => a.address),
    [2, 1].flatMap((f) => [b58(pda("feed_snapshot", id(f))), b58(pda("source_config", id(f), [0]))]));
}

// SOL/USDC alias component: its own publication serves the conversion; no second converter unit.
{
  components = [1, 9]; conversion = true;
  const group = await builder(target);
  assert.equal(group.updates.length, 2);
  assert.deepEqual(group.publish.instructions[0]!.accounts.slice(8).map((a) => a.address).slice(-2),
    [b58(pda("source_config", id(9), [0])), b58(pda("feed_snapshot", id(9)))]);
}

mock.restoreAll();
console.log("composite component snapshot tests passed");
