import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import bs58 from "bs58";
import type { Address } from "@solana/kit";
import { bytesAddress } from "../src/beta/bytes.js";
import type { MimirBetaError } from "../src/beta/errors.js";
import type { MimirBetaInstruction } from "../src/beta/types.js";
import {
  decodeV1ClassicFeed, decodeV1CompositeFeed, encodeMimirV1CreateCompositeData, findMimirV1AdminConfigPda, findMimirV1ChildSnapshotSourceConfig,
  MIMIR_V1_CREATE_MODE, MIMIR_V1_MODE7_DEFAULT_MAX_COMPONENT_SNAPSHOT_AGE_SLOTS, mimirV1ClassicPublishedQuote, mimirV1CompositeShape, mimirV1SnapshotChildren,
  mimirV1Mode7ChildOverLimit, mimirV1Mode7ChildReceiptBound, mimirV1Mode7ChildRefusal, mimirV1PointChild,
  measureMimirV1Transaction, planMimirV1ChildFirstRefresh, planMimirV1Mode7CompositeCreation, prepareMimirV1CompositeRefresh, prepareMimirV1Mode7CompositeCreation,
} from "../src/v1/index.js";
import * as C from "../src/v1/layout/common.js";
import * as K from "../src/v1/layout/classic.js";
import * as X from "../src/v1/layout/composite.js";
import { mimirProgramErrorUserMessage } from "../src/errors.js";
import { staticConnection } from "./helpers/staticConnection.js";

const key = (i: number) => bytesAddress(Uint8Array.from({ length: 32 }, (_, j) => j < 2 ? (i >> (8 * j)) & 0xff : (j * 11 + 5) & 0xff));
const dir = new URL("./fixtures/v1Refresh/", import.meta.url);
const load = (name: string) => JSON.parse(readFileSync(new URL(name, dir), "utf8"));
const b64 = (s: string) => Uint8Array.from(Buffer.from(s, "base64"));
const view = (d: Uint8Array) => new DataView(d.buffer, d.byteOffset, d.byteLength);

// Tag 95: flag 4 per child-snapshot component at 82 + 17·i + 16; K at [24..26).
{
  const head = { n: 2, s: 0, targetBump: 1, tickerBump: 2, counterBump: 3 };
  const data = encodeMimirV1CreateCompositeData(MIMIR_V1_CREATE_MODE.SINGLE, head, 1n, 1n, { ticker: "M7", priceExponent: -8, riskTier: 0, routeabilityCap: 4,
    quoteMint: key(1), maxSnapshotAgeSlots: 150, maxComponentSnapshotAgeSlots: 16, maxComponentConfidenceBps: 1_000, maxComponentDispersionBps: 2_000,
    components: [{ quantityX64: 1n << 64n, ownerDestination: true, coreAsset: false, childSnapshot: true }, { quantityX64: 1n << 64n, ownerDestination: false, coreAsset: false }] });
  assert.equal(data.length, 82 + 17 * 2);
  assert.deepEqual([data[82 + 16], data[82 + 17 + 16]], [5, 0]);
  assert.equal(view(data).getUint16(24, true), 16);
  assert.equal(MIMIR_V1_MODE7_DEFAULT_MAX_COMPONENT_SNAPSHOT_AGE_SLOTS, 64);
}

// Refresh plan: one transaction when the keys fit, else child groups with the index last (alone when it does not fit).
{
  const payer = key(1);
  const ix = (tag: number, ...ids: number[]): MimirBetaInstruction => ({ programAddress: key(2), data: Uint8Array.of(tag),
    accounts: ids.map((i) => ({ address: key(i), isSigner: false, isWritable: false })) });
  const child = (base: number) => [ix(89, ...Array.from({ length: 25 }, (_, i) => base + i))];
  const index = ix(87, 900, 901, 1000, 2000, 3000);
  assert.deepEqual(planMimirV1ChildFirstRefresh([child(100), child(200)], [index], payer).map((t) => t.map((x) => x.data[0])), [[89, 89, 87]]);
  const split = planMimirV1ChildFirstRefresh([child(100), child(200), child(300)], [index], payer);
  assert.deepEqual(split.map((t) => t.map((x) => x.data[0])), [[89, 89], [89, 87]]);
  for (const t of split) assert.ok(new Set([payer, ...t.flatMap((x) => [x.programAddress, ...x.accounts.map((m) => m.address)])]).size <= 64);
  const wide = ix(87, ...Array.from({ length: 50 }, (_, i) => 5000 + i));
  assert.deepEqual(planMimirV1ChildFirstRefresh([child(100), child(200)], [wide], payer).map((t) => t.map((x) => x.data[0])), [[89, 89], [87]]);
  assert.throws(() => planMimirV1ChildFirstRefresh([[ix(89, ...Array.from({ length: 70 }, (_, i) => i + 10))]], [index], payer), /TRANSACTION_TOO_LARGE/);
  // A point child (current-point or DUAL row) always shares the index's transaction, whatever its position; the others go first.
  for (const point of [[true, false, false], [false, false, true]]) {
    const groups = planMimirV1ChildFirstRefresh([child(100), child(200), child(300)], [index], payer, 64, [], point);
    const last = groups.at(-1)!, pointIx = [child(100), child(200), child(300)].findIndex((_, i) => point[i]);
    assert.equal(last.at(-1), index);
    assert.ok(last.some((x) => x.accounts[0]!.address === key(100 + 100 * pointIx)), "the point child refreshes with the index");
    assert.equal(groups.flat().filter((x) => x.data[0] === 89).length, 3);
  }
  assert.deepEqual(planMimirV1ChildFirstRefresh([child(100), child(200)], [index], payer, 64, [], [true, true]).map((t) => t.length), [3]);
  // Point children and the index that cannot share one transaction are refused, naming the children.
  assert.throws(() => planMimirV1ChildFirstRefresh([child(100), child(200), child(300), child(400)], [index], payer, 64, [], [true, true, true, false]),
    (e: Error) => /TRANSACTION_TOO_LARGE/.test(e.message) && [100, 200, 300].every((b) => e.message.includes(key(b))) && !e.message.includes(key(400)));
  // Every transaction is measured, keys and bytes: the index with the caller's instructions, and point children whose data exceed 4,096 bytes.
  const tooLarge = (components: string[], over: (s: { keys: number; bytes: number | null }) => boolean) => (e: MimirBetaError) => {
    assert.equal(e.code, "TRANSACTION_TOO_LARGE");
    assert.deepEqual(e.details?.components, components);
    assert.deepEqual([e.details?.size?.maxKeys, e.details?.size?.maxBytes], [64, 4_096]);
    assert.ok(over(e.details!.size!), JSON.stringify(e.details!.size));
    return true;
  };
  assert.throws(() => planMimirV1ChildFirstRefresh([[ix(89, ...Array.from({ length: 70 }, (_, i) => i + 10))]], [index], payer), tooLarge([key(10)], (s) => s.keys === 72 && s.bytes === null));
  const alongside = [ix(7, ...Array.from({ length: 60 }, (_, i) => 6000 + i))];
  assert.throws(() => planMimirV1ChildFirstRefresh([child(100), child(200)], [index], payer, 64, alongside, [false, false]), tooLarge([], (s) => s.keys > 64));
  const heavy = (base: number) => [{ ...ix(89, ...Array.from({ length: 25 }, (_, i) => base + i)), data: new Uint8Array(1_500).fill(89) }];
  assert.throws(() => planMimirV1ChildFirstRefresh([heavy(100), heavy(200), heavy(300)], [index], payer, 64, [], [true, false, true]),
    tooLarge([key(100), key(300)], (s) => s.keys <= 64 && s.bytes! > 4_096));
  assert.throws(() => planMimirV1ChildFirstRefresh([[{ ...ix(89, 100), data: new Uint8Array(4_200).fill(89) }], child(200), child(300)], [index], payer),
    tooLarge([key(100)], (s) => s.keys <= 64 && s.bytes! > 4_096));
  for (const t of planMimirV1ChildFirstRefresh([heavy(100), heavy(200), heavy(300)], [index], payer)) assert.ok(measureMimirV1Transaction(payer, t).fits);
}

// Index limits: confidence, asymmetric interval width and dispersion, each at its limit admitted and one above refused.
{
  const limits = { maxComponentConfidenceBps: 1_000, maxComponentDispersionBps: 1_000 }, price = 1n << 64n;
  const at = (lower: bigint, upper: bigint, confidenceBps = 0, dispersionBps = 0) => mimirV1Mode7ChildOverLimit({ priceX64: price, lowerX64: lower, upperX64: upper, confidenceBps, dispersionBps }, limits);
  assert.equal(at(price - price / 10n, price), null, "width 1,000 bps below");
  assert.equal(at(price, price + price / 10n), null, "width 1,000 bps above");
  assert.deepEqual(at(price - price / 10n - 1n, price), { metric: "interval width", valueBps: 1_001, limitBps: 1_000 });
  assert.deepEqual(at(price, price + price / 10n + 1n), { metric: "interval width", valueBps: 1_001, limitBps: 1_000 });
  assert.equal(at(price, price, 1_000, 1_000), null);
  assert.deepEqual(at(price, price, 1_001), { metric: "confidence", valueBps: 1_001, limitBps: 1_000 });
  assert.deepEqual(at(price, price, 0, 1_001), { metric: "dispersion", valueBps: 1_001, limitBps: 1_000 });
}

// Creation: children sorted by feed id, flag 4, source_config ["child_snapshot", child], quote rule with a clear refusal.
{
  const asNonSpot = (raw: Uint8Array) => {
    const out = raw.slice();
    const n = out[K.CLASSIC_HEADER + K.H_N]!;
    for (let i = 0; i < n; i++) {
      const at = K.CLASSIC_ROWS + i * C.SOURCE_ROW_LEN + C.ROW_DESCRIPTOR + C.D_MODE;
      if (out[at] === 0 || out[at] === 1 || out[at] === 6) out[at] = 2;
    }
    return out;
  };
  const clmm = load("sol_usdc_clmm.json"), dlmm = load("usdc_dlmm.json");
  const programId = clmm.programId as Address;
  const [adminConfig] = await findMimirV1AdminConfigPda(programId);
  const admin = new Uint8Array(192), av = view(admin);
  admin.set(new TextEncoder().encode("MIMIRCFG")); av.setUint16(8, 1, true); av.setUint16(10, 192, true); admin[12] = 1;
  admin.fill(1, 16, 48); admin.set(new Uint8Array(32).fill(51), 48); av.setBigUint64(80, 1_000n, true); admin[88] = 1; admin[89] = 3;
  admin.set([150, 30, 5, 2], 116); admin.fill(2, 120, 152); av.setBigUint64(152, 1n, true); admin.fill(3, 160, 192);
  const dlmmSpotRaw = b64(dlmm.accounts[dlmm.request.feed].data);
  const accounts = new Map<string, Uint8Array>([[adminConfig, admin], [clmm.request.feed, b64(clmm.accounts[clmm.request.feed].data)],
    [dlmm.request.feed, asNonSpot(dlmmSpotRaw)]]);
  const read = async (a: Address) => accounts.get(a) ?? null;
  const quote = mimirV1ClassicPublishedQuote(accounts.get(dlmm.request.feed)!);
  assert.equal(mimirV1ClassicPublishedQuote(accounts.get(clmm.request.feed)!), quote, "both children publish in the same quote");
  const payer = key(7);
  const pair = { programId, payer, ticker: "MSEVEN", quoteMint: quote, priceExponent: -8, read,
    children: [{ feed: clmm.request.feed, quantityX64: 1n << 64n }, { feed: dlmm.request.feed, quantityX64: 2n << 64n }] };
  assert.equal(mimirV1Mode7ChildRefusal(decodeV1ClassicFeed(dlmmSpotRaw, dlmm.request.feed), dlmmSpotRaw, quote, false), null);
  await prepareMimirV1Mode7CompositeCreation({ ...pair, read: async (a) => a === dlmm.request.feed ? dlmmSpotRaw : read(a) });
  // Current-point and DUAL rows are admitted (program parity); a sampled row is refused. A projected child (no account) reads its definition's quote.
  for (const [patch, refusal] of [[(o: Uint8Array) => { o[K.CLASSIC_ROWS + C.ROW_DESCRIPTOR + C.D_MODE] = C.MODE_CURRENT_POINT; }, null],
    [(o: Uint8Array) => { o[K.CLASSIC_ROWS + C.ROW_DESCRIPTOR + C.D_MODE] = C.MODE_SAMPLED_INTERVAL; }, "a sampled feed cannot be read as a snapshot"],
    [(o: Uint8Array) => { o[K.CLASSIC_ROWS + C.ROW_DESCRIPTOR + C.D_TEMPORAL_KIND] = C.TEMPORAL_DUAL_NATIVE_POINT_V1; }, null]] as const) {
    const raw = dlmmSpotRaw.slice(); patch(raw);
    const decoded = decodeV1ClassicFeed(raw, dlmm.request.feed);
    assert.equal(mimirV1Mode7ChildRefusal(decoded, raw, quote, false), refusal);
    assert.equal(mimirV1Mode7ChildRefusal(decoded, null, quote, false), refusal);
    assert.equal(mimirV1PointChild(decoded), refusal === null);
  }
  assert.match(mimirV1Mode7ChildRefusal(decodeV1ClassicFeed(dlmmSpotRaw, dlmm.request.feed), null, key(98), false)!, /publishes in/);
  const twoSrc = load("usdc_2src_clmm_orca.json");
  const mixedRow1Spot = b64(twoSrc.accounts[twoSrc.request.feed].data);
  mixedRow1Spot[K.CLASSIC_ROWS + C.ROW_DESCRIPTOR + C.D_MODE] = C.MODE_NATIVE_BOUNDED;
  const mixedFeed = decodeV1ClassicFeed(mixedRow1Spot, twoSrc.request.feed);
  assert.equal(mixedFeed.rows[0]!.descriptor.mode, C.MODE_NATIVE_BOUNDED);
  assert.equal(mixedFeed.rows[1]!.descriptor.mode, C.MODE_ROUTEABLE_SPOT);
  assert.equal(mixedFeed.rows[1]!.descriptor.requiresIxSysvar, 0);
  assert.equal(mimirV1Mode7ChildRefusal(mixedFeed, mixedRow1Spot, quote, false), null);
  mimirV1CompositeShape({ quoteMint: quote,
    children: [decodeV1ClassicFeed(accounts.get(clmm.request.feed)!, clmm.request.feed), mixedFeed],
    components: [{ childSnapshot: true }, { childSnapshot: true }] });
  const created = await prepareMimirV1Mode7CompositeCreation(pair);
  const ids = [clmm.request.feed, dlmm.request.feed].map((f) => bs58.decode(bs58.encode(decodeV1ClassicFeed(accounts.get(f)!, f).feedId)));
  const order = Buffer.compare(Buffer.from(ids[0]!), Buffer.from(ids[1]!)) < 0 ? [clmm.request.feed, dlmm.request.feed] : [dlmm.request.feed, clmm.request.feed];
  assert.deepEqual(created.children, order);
  const d = created.instruction.data;
  assert.deepEqual([d[0], d[3], d[4], d[82 + 16]! & 4, d[99 + 16]! & 4, view(d).getUint16(24, true)], [95, 2, 0, 4, 4, 64]);
  const creator = decodeV1ClassicFeed(accounts.get(order[0])!).owner.creator!;
  assert.deepEqual(created.instruction.accounts.slice(11).map((m) => [m.address, m.isWritable]),
    order.flatMap((f) => [[f, false], [creator, true]]), "foreign children stay read-only and keep their owner destinations");
  const own = { ...pair, payer: creator };
  const single = (await prepareMimirV1Mode7CompositeCreation(own)).instruction;
  assert.deepEqual(single.accounts.slice(11), order.map((address) => ({ address, isWritable: true, isSigner: false })));
  assert.deepEqual([single.data[2], single.data[98], single.data[115]], [MIMIR_V1_CREATE_MODE.SINGLE, 4, 4]);
  const spent = accounts.get(order[0])!.slice();
  spent[K.CLASSIC_HEADER + K.H_F2_CREDIT] = K.F2_CREDIT_NONE;
  const reused = await prepareMimirV1Mode7CompositeCreation({ ...own, read: async (a) => a === order[0] ? spent : read(a) });
  assert.deepEqual(reused.instruction.accounts.slice(11).map((m) => m.isWritable), [false, true]);
  const [m7] = await findMimirV1ChildSnapshotSourceConfig(programId, order[0]!);
  assert.notEqual(m7, (await findMimirV1ChildSnapshotSourceConfig(programId, order[1]!))[0]);
  const wrong = key(99);
  await assert.rejects(prepareMimirV1Mode7CompositeCreation({ programId, payer, ticker: "MSEVEN", quoteMint: wrong, priceExponent: -8, read,
    children: [{ feed: clmm.request.feed, quantityX64: 1n << 64n }, { feed: dlmm.request.feed, quantityX64: 1n << 64n }] }), /cannot be a snapshot component: it publishes in/);
  await assert.rejects(prepareMimirV1Mode7CompositeCreation({ programId, payer, ticker: "MSEVEN", quoteMint: quote, priceExponent: -8, read,
    children: [{ feed: clmm.request.feed, quantityX64: 1n << 64n, embedded: true }, { feed: dlmm.request.feed, quantityX64: 1n << 64n, embedded: true }] }), /at least one snapshot child/);
  // A child sealed with retired source flag 2 is refused by SDK validation before any transaction.
  const quietData = accounts.get(dlmm.request.feed)!.slice();
  const src = decodeV1ClassicFeed(quietData, dlmm.request.feed).rows[0]!.source;
  const at = Buffer.from(quietData).indexOf(Buffer.from(src)) + K.SRC_OFFSET_FLAGS;
  view(quietData).setUint32(at, view(quietData).getUint32(at, true) | 2, true);
  const quietRead = async (a: Address) => a === dlmm.request.feed ? quietData : read(a);
  await assert.rejects(prepareMimirV1Mode7CompositeCreation({ programId, payer, ticker: "MSEVEN", quoteMint: quote, priceExponent: -8, read: quietRead,
    children: [{ feed: clmm.request.feed, quantityX64: 1n << 64n }, { feed: dlmm.request.feed, quantityX64: 1n << 64n }] }),
    (e: Error & { code?: string }) => e.code === "INVALID_ARGUMENT" && /legacy source-flag-2 feed, which is unsupported/.test(e.message));
  await assert.rejects(prepareMimirV1Mode7CompositeCreation({ programId, payer, ticker: "MSEVEN", quoteMint: quote, priceExponent: -8, read: quietRead,
    children: [{ feed: clmm.request.feed, quantityX64: 1n << 64n }, { feed: dlmm.request.feed, quantityX64: 1n << 64n, embedded: true }] }),
    (e: Error & { code?: string }) => e.code === "INVALID_ARGUMENT" && /legacy source-flag-2 feed, which is unsupported/.test(e.message));
  const inactiveData = accounts.get(dlmm.request.feed)!.slice();
  inactiveData[K.CLASSIC_HEADER + K.H_STATUS] = 0;
  await assert.rejects(prepareMimirV1Mode7CompositeCreation({ programId, payer, ticker: "MSEVEN", quoteMint: quote, priceExponent: -8,
    read: async (a: Address) => a === dlmm.request.feed ? inactiveData : read(a),
    children: [{ feed: clmm.request.feed, quantityX64: 1n << 64n }, { feed: dlmm.request.feed, quantityX64: 1n << 64n, embedded: true }] }),
    (e: Error & { code?: string }) => e.code === "INVALID_ARGUMENT" && /not active/.test(e.message));
  assert.equal(mimirProgramErrorUserMessage({ code: 94 } as never), null);

  // The SOL converter is also a child. A multi-row snapshot still has just one 69-byte binding.
  const child = (name: string, embedded = false) => {
    const f = load(name + ".json"), feed = f.request.feed as Address;
    const raw = b64(f.accounts[feed].data);
    accounts.set(feed, embedded ? raw : asNonSpot(raw));
    return { feed, quantityX64: 1n << 64n, embedded };
  };
  const four = [...pair.children, child("sol_quoted_orca"), child("usdc_2src_clmm_orca")];
  const five = (last: ReturnType<typeof child>) => ({ ...own, solFeed: clmm.request.feed, children: [...four, last] });
  const large = five(child("usdc_damm_v2_spot"));
  const plan = await planMimirV1Mode7CompositeCreation(large);
  assert.deepEqual(plan.instructions.map((ix) => ix.data[0]), [95, 94, 95]);
  const [begin, grow, seal] = plan.instructions;
  assert.deepEqual([begin!.data[2], seal!.data[2], seal!.data[3], seal!.data[4], view(seal!.data).getUint16(24, true)], [1, 2, 5, 1, 64]);
  assert.deepEqual([plan.shape.finalLen, view(begin!.data).getUint32(8, true), view(grow!.data).getUint32(2, true)], [10_285, 10_285, 10_285]);
  assert.equal(bs58.encode(begin!.data.subarray(12)), plan.feedId);
  assert.deepEqual(seal!.accounts.slice(11, 16).map((m) => [m.address, m.isWritable]), plan.children.map((f) => [f, true]));
  assert.ok(plan.size.fits);
  assert.deepEqual([...new Set(plan.instructions.flatMap((ix) => ix.accounts.filter((m) => m.isSigner).map((m) => m.address)))], [creator]);
  await assert.rejects(prepareMimirV1Mode7CompositeCreation(large), { code: "CREATION_TOO_LARGE", message: /planMimirV1Mode7CompositeCreation/ });

  const mixed = five(child("usdc_damm_v2_spot", true));
  const compact = await planMimirV1Mode7CompositeCreation(mixed);
  assert.equal(compact.shape.finalLen, 10_220, "one derived binding replaces a snapshot");
  assert.deepEqual(compact.instructions, [(await prepareMimirV1Mode7CompositeCreation(mixed)).instruction]);
  const full = await planMimirV1Mode7CompositeCreation(five(child("usdc_ammv4_sampled", true)));
  assert.equal(view(full.instructions[0]!.data).getUint32(8, true), 14_110, "MTP4 adds full rows, six binding tuples and its module");
  await assert.rejects(planMimirV1Mode7CompositeCreation(five(child("usdc_cpmm_dual", true))), /DUAL/);
  // A Raydium CPMM native row is refused beside a snapshot child and stays admitted between embedded rows.
  const cpmm = load("usdc_cpmm_dual.json"), nativeRaw = b64(cpmm.accounts[cpmm.request.feed].data);
  nativeRaw[K.CLASSIC_ROWS + C.ROW_DESCRIPTOR + C.D_TEMPORAL_KIND] = C.TEMPORAL_NONE;
  const native = decodeV1ClassicFeed(nativeRaw, cpmm.request.feed), one = decodeV1ClassicFeed(accounts.get(clmm.request.feed)!, clmm.request.feed);
  assert.deepEqual([native.header.n, native.rows[0]!.descriptor.adapterType, native.rows[0]!.descriptor.mode, one.header.n, one.rows[0]!.descriptor.adapterType, one.rows[0]!.descriptor.mode],
    [1, 2, C.MODE_NATIVE_BOUNDED, 1, 1, C.MODE_NATIVE_BOUNDED]);
  assert.throws(() => mimirV1CompositeShape({ quoteMint: quote, children: [one, native], components: [{ childSnapshot: true }, {}] }),
    /cannot include a DUAL or Raydium CPMM native row/);
  mimirV1CompositeShape({ quoteMint: quote, children: [one, native] });
  // Beside a several-row child a creator reads it through its snapshot; alone, or as a DUAL row, it stays embedded.
  const several = { ...one, header: { ...one.header, n: 2 } }, dual = decodeV1ClassicFeed(b64(cpmm.accounts[cpmm.request.feed].data), cpmm.request.feed);
  assert.deepEqual(mimirV1SnapshotChildren([several, native, one, undefined]), [true, true, false, false]);
  assert.deepEqual(mimirV1SnapshotChildren([one, native]), [false, false]);
  assert.deepEqual(mimirV1SnapshotChildren([several, dual]), [true, true]);
  assert.deepEqual(mimirV1SnapshotChildren([dual, several]), [true, true]);
  assert.deepEqual(mimirV1SnapshotChildren([one, dual]), [false, false]);
  mimirV1CompositeShape({ quoteMint: quote, children: [one, native], components: [{ childSnapshot: true }, { childSnapshot: true }] });
}

// Refresh: a mode-7 row passes its child account only (no pool rediscovery) and counts 0 in the tag 87 fee cap.
{
  const f = load("composite_n2.json");
  const data = b64(f.accounts[f.request.composite].data);
  const before = decodeV1CompositeFeed(data, f.request.composite);
  const child = key(42);
  const row0 = X.ROWS_AT_FIXED + X.ROWS_AT_PER_COMPONENT * 2;
  data[row0 + C.ROW_DESCRIPTOR + C.D_MODE] = C.MODE_CHILD_SNAPSHOT; data[row0 + C.ROW_DESCRIPTOR + C.D_ADAPTER_TYPE] = C.SOURCE_ADAPTER_MIMIR_CHILD;
  data[row0 + C.ROW_DESCRIPTOR + C.D_EXTERNAL_WIDTH] = 1;
  data[row0 + C.ROW_SOURCE + K.SRC_OFFSET_ADAPTER_TYPE] = C.SOURCE_ADAPTER_MIMIR_CHILD;
  data.set(bs58.decode(child), row0 + C.ROW_SOURCE + K.SRC_OFFSET_POOL_OR_MARKET);
  assert.equal(decodeV1CompositeFeed(data, f.request.composite).rows[0]!.descriptor.mode, 7);
  const accounts = { ...f.accounts, [f.request.composite]: { ...f.accounts[f.request.composite], data: Buffer.from(data).toString("base64") } };
  const p = await prepareMimirV1CompositeRefresh(staticConnection(f.slot, accounts), f.request.composite, f.request.payer, { programId: f.programId, cluster: f.cluster });
  const metas = p.instruction.accounts.map((m) => m.address);
  assert.equal(metas[6], child, "row 0 vector = [child]");
  assert.equal(metas.indexOf(child), metas.lastIndexOf(child));
  const full = await prepareMimirV1CompositeRefresh(staticConnection(f.slot, f.accounts), f.request.composite, f.request.payer, { programId: f.programId, cluster: f.cluster });
  assert.equal(p.instruction.accounts.length, full.instruction.accounts.length - before.rows[0]!.descriptor.externalWidth + 1);
  assert.deepEqual(p.instruction.data.subarray(98, 106), full.instruction.data.subarray(98, 106), "fee 0: AdminConfig fee while an embedded row remains");
}

// Child-receipt binding: receipt slot == snapshot slot == index row newest slot, receipt revision == snapshot revision.
{
  const child = new Uint8Array(2_000), v = view(child);
  v.setBigUint64(K.OFFSET_SNAPSHOT_SLOT, 500n, true); v.setBigUint64(K.OFFSET_SNAPSHOT_REVISION, 9n, true);
  v.setBigUint64(K.CLASSIC_PROOF + K.P_SLOT, 500n, true); v.setBigUint64(K.CLASSIC_PROOF + K.P_REVISION, 9n, true);
  assert.equal(mimirV1Mode7ChildReceiptBound(child, 500n), true);
  assert.equal(mimirV1Mode7ChildReceiptBound(child, 499n), false);
  v.setBigUint64(K.CLASSIC_PROOF + K.P_REVISION, 8n, true);
  assert.equal(mimirV1Mode7ChildReceiptBound(child, 500n), false);
}
console.log("v1Mode7 ok");
