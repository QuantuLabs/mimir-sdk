import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import bs58 from "bs58";
import type { Address } from "@solana/kit";
import { bytesAddress } from "../src/beta/bytes.js";
import type { MimirBetaInstruction } from "../src/beta/types.js";
import {
  decodeV1ClassicFeed, decodeV1CompositeFeed, encodeMimirV1CreateCompositeData, findMimirV1AdminConfigPda, findMimirV1ChildSnapshotSourceConfig,
  MIMIR_V1_CREATE_MODE, MIMIR_V1_MODE7_DEFAULT_MAX_COMPONENT_SNAPSHOT_AGE_SLOTS, mimirV1ClassicPublishedQuote, mimirV1Mode7ChildReceiptBound,
  planMimirV1ChildFirstRefresh, prepareMimirV1CompositeRefresh, prepareMimirV1Mode7CompositeCreation,
} from "../src/v1/index.js";
import * as C from "../src/v1/layout/common.js";
import * as K from "../src/v1/layout/classic.js";
import * as X from "../src/v1/layout/composite.js";
import { MIMIR_MODE7_QUIET_CHILD_MESSAGE, mimirProgramErrorUserMessage } from "../src/errors.js";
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
  assert.equal(MIMIR_V1_MODE7_DEFAULT_MAX_COMPONENT_SNAPSHOT_AGE_SLOTS, 16);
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
}

// Creation: children sorted by feed id, flag 4, source_config ["child_snapshot", child], quote rule with a clear refusal.
{
  const clmm = load("sol_usdc_clmm.json"), dlmm = load("usdc_dlmm.json");
  const programId = clmm.programId as Address;
  const [adminConfig] = await findMimirV1AdminConfigPda(programId);
  const admin = new Uint8Array(192), av = view(admin);
  admin.set(new TextEncoder().encode("MIMIRCFG")); av.setUint16(8, 1, true); av.setUint16(10, 192, true); admin[12] = 1;
  admin.fill(1, 16, 48); admin.set(new Uint8Array(32).fill(51), 48); av.setBigUint64(80, 1_000n, true); admin[88] = 1; admin[89] = 3;
  admin.set([150, 30, 5, 2], 116); admin.fill(2, 120, 152); av.setBigUint64(152, 1n, true); admin.fill(3, 160, 192);
  const accounts = new Map<string, Uint8Array>([[adminConfig, admin], [clmm.request.feed, b64(clmm.accounts[clmm.request.feed].data)],
    [dlmm.request.feed, b64(dlmm.accounts[dlmm.request.feed].data)]]);
  const read = async (a: Address) => accounts.get(a) ?? null;
  const quote = mimirV1ClassicPublishedQuote(accounts.get(dlmm.request.feed)!);
  assert.equal(mimirV1ClassicPublishedQuote(accounts.get(clmm.request.feed)!), quote, "both children publish in the same quote");
  const payer = key(7);
  const created = await prepareMimirV1Mode7CompositeCreation({ programId, payer, ticker: "MSEVEN", quoteMint: quote, priceExponent: -8, read,
    children: [{ feed: clmm.request.feed, quantityX64: 1n << 64n }, { feed: dlmm.request.feed, quantityX64: 2n << 64n }] });
  const ids = [clmm.request.feed, dlmm.request.feed].map((f) => bs58.decode(bs58.encode(decodeV1ClassicFeed(accounts.get(f)!, f).feedId)));
  const order = Buffer.compare(Buffer.from(ids[0]!), Buffer.from(ids[1]!)) < 0 ? [clmm.request.feed, dlmm.request.feed] : [dlmm.request.feed, clmm.request.feed];
  assert.deepEqual(created.children, order);
  const d = created.instruction.data;
  assert.deepEqual([d[0], d[3], d[4], d[82 + 16]! & 4, d[99 + 16]! & 4, view(d).getUint16(24, true)], [95, 2, 0, 4, 4, 16]);
  assert.deepEqual([created.instruction.accounts[11]!.address, created.instruction.accounts[13]!.address], order, "child metas in feed-id order, each with its owner");
  const [m7] = await findMimirV1ChildSnapshotSourceConfig(programId, order[0]!);
  assert.notEqual(m7, (await findMimirV1ChildSnapshotSourceConfig(programId, order[1]!))[0]);
  const wrong = key(99);
  await assert.rejects(prepareMimirV1Mode7CompositeCreation({ programId, payer, ticker: "MSEVEN", quoteMint: wrong, priceExponent: -8, read,
    children: [{ feed: clmm.request.feed, quantityX64: 1n << 64n }, { feed: dlmm.request.feed, quantityX64: 1n << 64n }] }), /cannot be a snapshot component: it publishes in/);
  await assert.rejects(prepareMimirV1Mode7CompositeCreation({ programId, payer, ticker: "MSEVEN", quoteMint: quote, priceExponent: -8, read,
    children: [{ feed: clmm.request.feed, quantityX64: 1n << 64n, embedded: true }, { feed: dlmm.request.feed, quantityX64: 1n << 64n, embedded: true }] }), /at least one snapshot child/);
  // A child sealed with the DLMM quiet bit (source flags 2) is refused before any tx (program: 94 at tag 95).
  const quietData = accounts.get(dlmm.request.feed)!.slice();
  const src = decodeV1ClassicFeed(quietData, dlmm.request.feed).rows[0]!.source;
  const at = Buffer.from(quietData).indexOf(Buffer.from(src)) + K.SRC_OFFSET_FLAGS;
  view(quietData).setUint32(at, view(quietData).getUint32(at, true) | 2, true);
  const quietRead = async (a: Address) => a === dlmm.request.feed ? quietData : read(a);
  await assert.rejects(prepareMimirV1Mode7CompositeCreation({ programId, payer, ticker: "MSEVEN", quoteMint: quote, priceExponent: -8, read: quietRead,
    children: [{ feed: clmm.request.feed, quantityX64: 1n << 64n }, { feed: dlmm.request.feed, quantityX64: 1n << 64n }] }),
    (e: Error & { code?: string }) => e.code === "INVALID_ARGUMENT" && /it is a quiet DLMM feed; an index needs a non-quiet feed/.test(e.message));
  assert.equal(mimirProgramErrorUserMessage({ code: 94 } as never, { action: "index-creation" }), MIMIR_MODE7_QUIET_CHILD_MESSAGE);
  assert.equal(mimirProgramErrorUserMessage({ code: 94 } as never), null);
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
