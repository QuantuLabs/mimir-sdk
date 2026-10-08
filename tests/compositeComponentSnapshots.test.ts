import assert from "node:assert/strict";
import { mock } from "node:test";
import { ComputeBudgetProgram, PublicKey } from "@solana/web3.js";
import type { Address } from "@solana/kit";

const program = new PublicKey(new Uint8Array(32).fill(31)), payer = new PublicKey(new Uint8Array(32).fill(32)).toBase58() as Address;
const pda = (seed: string, ...values: (Uint8Array | number[])[]) =>
  PublicKey.findProgramAddressSync([Buffer.from(seed), ...values.map((v) => Buffer.from(v))], program)[0];
const id = (n: number) => new Uint8Array(32).fill(n);
const b58 = (k: PublicKey) => k.toBase58() as Address;

// Component feeds: 1 = CPMM bounded, 2 = CLMM scalar, 3 = DLMM current-point; 9 = CPMM bounded SOL conversion. Boundedness is the ring flag only.
const adapterOf: Record<number, number> = { 1: 2, 2: 1, 3: 3, 9: 2 };
const boundedRing = new Set([1, 9]), pointSource = new Set([3]), plannedOrdinary = new Set<number>();
let components = [1, 2, 3], conversion = true;
const requests: { feed: number; proofRequirement?: string }[] = [];
let converterShape: "normal" | "multi" | "dup" | "no60" | "otherSource" = "normal", reuseConverter = false;
const ringPda = (feed: number, source = 0) => pda("source_ring", id(feed), [source], [1, 0]);

const codecUrl = new URL("../src/codec.ts", import.meta.url), codec = await import(codecUrl.href);
mock.module(codecUrl.href, { namedExports: { ...codec,
  decodeCompositeFeedConfigHeader: () => ({ compositeFeedId: id(77), configRevision: 4n, priceExponent: -8, maxSnapshotAgeSlots: 30,
    maxComponentSnapshotAgeSlots: 20, components: components.map((f) => ({ feedId: id(f), sourceConfig: pda("source_config", id(f), [0]).toBytes() })),
    solConversionSourceConfig: conversion ? pda("source_config", id(9), [0]).toBytes() : new Uint8Array(32) }),
  decodeAdminConfigHeader: () => ({ feeTreasury: new Uint8Array(32).fill(33), compositeRefreshFeeLamports: 5n }) } });
const sourceUrl = new URL("../src/internal/nativeMonoRefreshCore.ts", import.meta.url), source = await import(sourceUrl.href);
mock.module(sourceUrl.href, { namedExports: { ...source, decodeSourceConfigHeader: (d: Uint8Array) => ({ adapterType: adapterOf[d[0]!]! }) } });
const abiUrl = new URL("../src/beta/liveAbi.ts", import.meta.url), abi = await import(abiUrl.href);
mock.module(abiUrl.href, { namedExports: { ...abi,
  decodeMimirBetaLiveSource: (d: Uint8Array) => ({ temporalMode: pointSource.has(d[0]!) ? "current-point" : "sampled" }) } });
const ringIx = (feed: number) => ({ programAddress: b58(program), accounts: [{ address: payer, isSigner: true, isWritable: true },
  { address: b58(pda("source_ring", id(feed), [0], [1, 0])), isSigner: false, isWritable: true }],
  data: new Uint8Array(200).fill(77) });
const liveUrl = new URL("../src/liveRefresh.ts", import.meta.url), live = await import(liveUrl.href);
mock.module(liveUrl.href, { namedExports: { ...live,
  buildMimirExistingSourceSpotRefreshInstructions: async (a: { feedId: Uint8Array }) => { requests.push({ feed: a.feedId[0]!, proofRequirement: "spot" }); return [ringIx(a.feedId[0]!)]; },
  buildMimirExistingFeedLiveRefreshEnvelope: async (a: { feeds: { feedId: Uint8Array; proofRequirement?: string }[] }) => {
    const feed = a.feeds[0]!.feedId[0]!; requests.push({ feed, proofRequirement: a.feeds[0]!.proofRequirement });
    const ix = (tag: number, source = 0) => ({ programId: program, keys: tag === 77
      ? [{ pubkey: new PublicKey(payer), isSigner: true, isWritable: true }, { pubkey: ringPda(feed, source), isSigner: false, isWritable: true }]
      : [{ pubkey: pda("feed_snapshot", id(feed)), isSigner: false, isWritable: true }], data: Buffer.alloc(400, tag) });
    const mixed = a.feeds[0]!.proofRequirement === "mixed-bounded-v1" && !plannedOrdinary.has(feed);
    const shape = feed === 9 && !mixed ? converterShape : "normal";
    const refreshes = shape === "multi" ? [ix(77), ix(77, 1)] : shape === "dup" ? [ix(77), ix(77)] : shape === "otherSource" ? [ix(77, 1)] : [ix(77)];
    return { plans: [{ instructions: [ComputeBudgetProgram.setComputeUnitLimit({ units: 250_000 }), ...refreshes, ...(shape === "no60" ? [] : [ix(mixed ? 83 : 60)])],
      ...(mixed ? { mixedBounded: { sourceKinds: [2], executionNativeTail: [{ sourceIndex: 0 }] } } : {}) }] };
  } } });
const plannerUrl = new URL("../src/beta/refreshPlanner.ts", import.meta.url), planner = await import(plannerUrl.href);
mock.module(plannerUrl.href, { namedExports: { ...planner,
  verifyMimirPublicationForConsumer: (a: Parameters<typeof planner.verifyMimirPublicationForConsumer>[0]) => reuseConverter
    ? { ok: true, lastUsableSlot: 100n, publicationSlot: 0n, ageSlots: 0n } : planner.verifyMimirPublicationForConsumer(a) } });
const { createMimirRefreshGroupBuilder } = await import("../src/refreshGroup.js");
const { planMimirRefresh } = await import("../src/beta/refreshPlanner.js");

const accounts = new Map<string, Uint8Array>();
const snap = new Uint8Array(512); snap[107] = 1; new DataView(snap.buffer).setBigUint64(96, 3n, true);
for (const f of [1, 2, 3, 9]) {
  accounts.set(pda("feed_snapshot", id(f)).toBase58(), snap);
  const sc = new Uint8Array(384); sc[0] = f; sc.set(id(f), 16); accounts.set(pda("source_config", id(f), [0]).toBase58(), sc);
  const ring = new Uint8Array(400); ring[369] = boundedRing.has(f) ? 7 : 3; accounts.set(pda("source_ring", id(f), [0], [1, 0]).toBase58(), ring);
}
accounts.set(pda("composite_snapshot", id(77)).toBase58(), snap);
accounts.set(pda("admin_config", [1, 0]).toBase58(), new Uint8Array(8));
accounts.set(pda("composite_feed_config", id(77)).toBase58(), new Uint8Array(8));
const info = (key: PublicKey) => accounts.has(key.toBase58()) ? { owner: program, executable: false, lamports: 1, data: Buffer.from(accounts.get(key.toBase58())!) } : null;
const connection = { getAccountInfo: async (key: PublicKey) => info(key), getMultipleAccountsInfo: async (keys: PublicKey[]) => keys.map(info) };
const builder = createMimirRefreshGroupBuilder({ connection: connection as never, profile: { cluster: "localnet", name: "custom", programId: program } as never, payer });
const target = { kind: "composite", compositeConfig: b58(pda("composite_feed_config", id(77))) } as const;

const ring = (f: number) => b58(pda("source_ring", id(f), [0], [1, 0]));
const SYSVAR_IX = "Sysvar1nstructions1111111111111111111111111";

// CPMM bounded publishes [77,83] in a prep unit and passes its FeedSnapshot; CLMM ring refresh is prep; the DLMM current-point tag 77 rides with tag 65.
{
  const group = await builder(target);
  assert.deepEqual(group.updates.map((u) => u.instructions.map((i) => i.data[0])), [[77, 83], [77], [77, 83]]);
  assert.deepEqual(requests.map((r) => [r.feed, r.proofRequirement]).sort((a, b) => (a[0] as number) - (b[0] as number)), [[1, "mixed-bounded-v1"], [2, "spot"], [3, "spot"], [9, "mixed-bounded-v1"]]);
  assert.deepEqual(group.publish.instructions.map((i) => i.data[0]), [77, 65]);
  assert.equal(group.publish.instructions[0]!.accounts[1]!.address, ring(3));
  const tail = group.publish.instructions[1]!.accounts.slice(8).map((a) => a.address);
  assert.deepEqual(tail, [
    b58(pda("feed_snapshot", id(1))), b58(pda("source_config", id(1), [0])),
    ring(2), b58(pda("source_config", id(2), [0])), ring(3), b58(pda("source_config", id(3), [0])),
    b58(pda("source_config", id(9), [0])), b58(pda("feed_snapshot", id(9))), SYSVAR_IX,
  ]);
  assert.ok(group.publish.instructions[1]!.accounts.slice(8).every((a) => !a.isWritable && !a.isSigner));
  // Only the bounded CPMM (and the bounded converter) get a component snapshot publication.
  assert.deepEqual(group.updates.filter((u) => u.instructions.at(-1)!.data[0] === 83).map((u) => u.instructions.at(-1)!.accounts[0]!.address),
    [b58(pda("feed_snapshot", id(1))), b58(pda("feed_snapshot", id(9)))]);

  // Packet limits: the whole group fits one tx with a small consumer, else prep units split off and the current-point 77 stays with 65.
  const consumerProgram = new PublicKey(new Uint8Array(32).fill(40)).toBase58() as Address;
  const consumer = (dataBytes: number) => ({ instructions: [{ programAddress: consumerProgram, accounts: [], data: new Uint8Array(dataBytes) }], computeUnits: 100_000 });
  const plan = (dataBytes: number, g = group) => planMimirRefresh({ programId: b58(program), payer, target, consumer: consumer(dataBytes),
    buildRefreshGroup: async () => g, limits: { maxComputeUnits: 1_400_000 } });
  const trim = <U extends (typeof group)["publish"]>(u: U) => ({ ...u, instructions: u.instructions.map((i) => ({ ...i, data: i.data.slice(0, 8) })) });
  const small = { ...group, updates: group.updates.slice(1, 2).map(trim), publish: trim(group.publish) };
  assert.equal((await plan(8, small)).mode, "inline");
  const split = await plan(200);
  assert.equal(split.mode, "split-publish-in-consumer");
  if (split.mode !== "split-publish-in-consumer") throw new Error("unreachable");
  assert.equal(split.execution.maxPrepToConsumerSlots, 20);
  assert.deepEqual(split.refreshTransactions.flatMap((t) => t.instructions).map((i) => i.data[0]).filter((t) => t !== 2), [77, 83, 77, 77, 83]);
  assert.deepEqual(split.consumerPrefix.map((i) => i.data[0]).filter((t) => t !== 2), [77, 65]);
  const prefix = split.consumerPrefix.filter((i) => i.data[0] !== 2);
  assert.equal(prefix[0]!.accounts[1]!.address, ring(3), "A4: the current-point tag 77 stays in the root tx");
  assert.ok(prefix[1]!.accounts.slice(8).some((a) => a.address === ring(3)), "A4: ...and feeds tag 65 after it");
  for (const t of split.refreshTransactions) assert.ok(!t.instructions.some((i) => i.data[0] === 65));
}

// USDC composite without bounded or current-point components: rings only, no snapshot units, no instructions sysvar.
{
  components = [2]; conversion = false; requests.length = 0;
  const group = await builder(target);
  assert.deepEqual(group.updates.map((u) => u.instructions.map((i) => i.data[0])), [[77]]);
  assert.deepEqual(group.publish.instructions.map((i) => i.data[0]), [65]);
  assert.deepEqual(group.publish.instructions[0]!.accounts.slice(8).map((a) => a.address), [ring(2), b58(pda("source_config", id(2), [0]))]);
}

// SOL/USDC bounded alias component: its own publication serves the conversion; no second converter unit.
{
  components = [1, 9]; conversion = true;
  const group = await builder(target);
  assert.equal(group.updates.length, 2);
  assert.deepEqual(group.updates.map((u) => u.instructions.map((i) => i.data[0])), [[77, 83], [77, 83]], "C3: no second converter unit");
  assert.deepEqual(group.updates.flatMap((u) => u.instructions).filter((i) => i.data[0] === 77).map((i) => i.accounts[1]!.address), [ring(1), ring(9)]);
  assert.deepEqual(group.publish.instructions[0]!.accounts.slice(8).map((a) => a.address).slice(-2),
    [b58(pda("source_config", id(9), [0])), b58(pda("feed_snapshot", id(9)))]);
}

// The input class follows the planned post-refresh publication, not the pre-refresh ring flag.
const setRing = (f: number, flags: number) => { const r = new Uint8Array(400); r[369] = flags; accounts.set(pda("source_ring", id(f), [0], [1, 0]).toBase58(), r); };
{
  components = [1, 3]; conversion = false; setRing(1, 3);
  const group = await builder(target);
  assert.deepEqual(group.updates.map((u) => u.instructions.map((i) => i.data[0])), [[77, 83]]);
  assert.deepEqual(group.publish.instructions.map((i) => i.data[0]), [77, 65]);
  assert.deepEqual(group.publish.instructions[1]!.accounts.slice(8).map((a) => a.address),
    [b58(pda("feed_snapshot", id(1))), b58(pda("source_config", id(1), [0])), ring(3), b58(pda("source_config", id(3), [0])), SYSVAR_IX]);
}
{
  components = [1, 3]; conversion = false; setRing(1, 7); plannedOrdinary.add(1);
  const group = await builder(target);
  assert.deepEqual(group.updates.map((u) => u.instructions.map((i) => i.data[0])), [[77]]);
  assert.deepEqual(group.publish.instructions.map((i) => i.data[0]), [77, 65]);
  assert.deepEqual(group.publish.instructions[1]!.accounts.slice(8).map((a) => a.address),
    [ring(1), b58(pda("source_config", id(1), [0])), ring(3), b58(pda("source_config", id(3), [0])), SYSVAR_IX]);
  plannedOrdinary.clear();
}

// Non-bounded SOL converter alias: the converter's [77,60] is the one writer of the shared ring; the component keeps its ring input.
{
  components = [2, 9]; conversion = true; plannedOrdinary.add(9); setRing(9, 3);
  const group = await builder(target);
  const writes = [...group.updates.flatMap((u) => u.instructions), ...group.publish.instructions].filter((i) => i.data[0] === 77).map((i) => i.accounts[1]!.address);
  assert.deepEqual(group.updates.map((u) => u.instructions.map((i) => i.data[0])), [[77], [77, 60]]);
  assert.deepEqual(writes, [ring(2), ring(9)], "each canonical ring is written once");
  assert.deepEqual(group.publish.instructions[0]!.accounts.slice(8).map((a) => a.address),
    [ring(2), b58(pda("source_config", id(2), [0])), ring(9), b58(pda("source_config", id(9), [0])),
      b58(pda("source_config", id(9), [0])), b58(pda("feed_snapshot", id(9)))]);
  // Current-point alias: the shared unit rides with tag 65.
  pointSource.add(9);
  const point = await builder(target);
  assert.deepEqual(point.updates.map((u) => u.instructions.map((i) => i.data[0])), [[77]]);
  assert.deepEqual(point.publish.instructions.map((i) => i.data[0]), [77, 60, 65]);
  assert.equal(point.publish.instructions[0]!.accounts[1]!.address, ring(9));
  assert.ok((point.publish.computeUnitBound ?? 0) >= 250_000);
  pointSource.delete(9);
  // Separate converter control: distinct rings keep both units.
  components = [2]; const control = await builder(target);
  assert.deepEqual(control.updates.map((u) => u.instructions.map((i) => i.data[0])), [[77], [77, 60]]);
  plannedOrdinary.clear();
}

// N1224 C2: a reusable converter snapshot keeps the component's single tag 77 and adds no converter unit.
{
  components = [2, 9]; conversion = true; plannedOrdinary.add(9); setRing(9, 3); reuseConverter = true;
  const reusedSnap = new Uint8Array(512); reusedSnap[107] = 2; new DataView(reusedSnap.buffer).setBigUint64(96, 3n, true); new DataView(reusedSnap.buffer).setBigUint64(156, 1n, true);
  accounts.set(pda("feed_snapshot", id(9)).toBase58(), reusedSnap);
  accounts.set("SysvarC1ock11111111111111111111111111111111", new Uint8Array(40)); accounts.set(pda("feed_config", id(9)).toBase58(), new Uint8Array(8));
  const group = await builder(target);
  assert.deepEqual(group.updates.map((u) => u.instructions.map((i) => i.data[0])), [[77], [77]]);
  assert.deepEqual(group.updates.map((u) => u.instructions[0]!.accounts[1]!.address), [ring(2), ring(9)]);
  assert.deepEqual(group.publish.instructions.map((i) => i.data[0]), [65]);
  assert.deepEqual(group.publish.instructions[0]!.accounts.slice(8).map((a) => a.address),
    [ring(2), b58(pda("source_config", id(2), [0])), ring(9), b58(pda("source_config", id(9), [0])),
      b58(pda("source_config", id(9), [0])), b58(pda("feed_snapshot", id(9)))]);
  reuseConverter = false; accounts.set(pda("feed_snapshot", id(9)).toBase58(), snap);
  plannedOrdinary.clear();
}

// N1224 C5: a multi-source converter dedupes only the component rings its unit writes.
{
  components = [2, 9]; conversion = true; plannedOrdinary.add(9); converterShape = "multi";
  const group = await builder(target);
  assert.deepEqual(group.updates.map((u) => u.instructions.map((i) => i.data[0])), [[77], [77, 77, 60]]);
  const writes = group.updates.flatMap((u) => u.instructions).filter((i) => i.data[0] === 77).map((i) => i.accounts[1]!.address);
  assert.deepEqual(writes, [ring(2), ring(9), b58(ringPda(9, 1))], "each ring written once; component 2 untouched");
  converterShape = "normal"; plannedOrdinary.clear();
}

// N1224 C7: fail closed.
{
  components = [2, 9]; conversion = true; plannedOrdinary.add(9);
  converterShape = "dup";
  await assert.rejects(builder(target), /MimirAmbiguousRingWriters/, "C7: duplicate writers in the converter unit");
  converterShape = "no60";
  await assert.rejects(builder(target), /MimirAmbiguousRingWriters/, "C7: a converter unit without tag 60 is not alias work");
  // Same feed, different source ring: not an alias of the component's ring; both writers stay, nothing is deduped.
  converterShape = "otherSource";
  const other = await builder(target);
  assert.deepEqual(other.updates.map((u) => u.instructions.map((i) => i.data[0])), [[77], [77], [77, 60]]);
  assert.deepEqual(other.updates.flatMap((u) => u.instructions).filter((i) => i.data[0] === 77).map((i) => i.accounts[1]!.address),
    [ring(2), ring(9), b58(ringPda(9, 1))]);
  converterShape = "normal"; plannedOrdinary.clear();
}

mock.restoreAll();
console.log("composite hybrid component input tests passed");
