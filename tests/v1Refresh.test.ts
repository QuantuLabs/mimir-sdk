import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import bs58 from "bs58";
import type { Address } from "@solana/kit";
import { buildMimirV1FusedCompositeRefreshInstruction, decodeV1ClassicFeed, decodeV1CompositeFeed, mimirV1RefreshComputeUnitLimit,
  prepareMimirV1ClassicRefresh, prepareMimirV1CompositeRefresh } from "../src/v1/index.js";
import { mimirV1RowVectors } from "../src/v1/refresh.js";
import { mimirExecutableGenerationPins } from "../src/internal/nativeMonoRefreshCore.js";
import { getProgramDerivedAddress } from "@solana/kit";
import { orcaSqrtPriceX64FromTickIndex, raydiumSqrtPriceX64FromTickIndex } from "../src/beta/capture.js";
import { staticConnection } from "./helpers/staticConnection.js";

// V1 worlds dumped by the v1-harness (`tests/v1_sdk_refresh.rs`, ELF f051ea1) after CREATE_CLASSIC / CREATE_COMPOSITE on captured
// mainnet pools; `expected` is the instruction that published Fresh there. Only the accounts the preparer read are kept.
const dir = new URL("./fixtures/v1Refresh/", import.meta.url);
const load = (name: string) => JSON.parse(readFileSync(new URL(name, dir), "utf8"));
const prepare = (f: ReturnType<typeof load>, accounts = f.accounts) => {
  const connection = staticConnection(f.slot, accounts);
  const opts = { programId: f.programId as Address, cluster: f.cluster };
  return f.request.kind === "classic" ? prepareMimirV1ClassicRefresh(connection, f.request.feed, opts)
    : prepareMimirV1CompositeRefresh(connection, f.request.composite, f.request.payer, opts);
};

const names = readdirSync(dir).filter((n) => n.endsWith(".json")).sort();
assert.equal(names.length, 8, "7 Classic families + 1 N2 composite");
for (const name of names) {
  const f = load(name);
  const p = await prepare(f);
  assert.equal(p.instruction.programAddress, f.expected.programId, name);
  assert.deepEqual(p.instruction.accounts.map((a) => ({ address: a.address, isSigner: a.isSigner, isWritable: a.isWritable })), f.expected.accounts, `${name} metas`);
  assert.equal(Buffer.from(p.instruction.data).toString("hex"), f.expected.data, `${name} data`);
  assert.equal(p.computeUnitLimit, f.expected.computeUnitLimit, `${name} CU hint`);
  assert.equal(p.mode, "publish");
  assert.equal(p.instruction.data[0], f.request.kind === "classic" ? 89 : 87);
}

// Sample-only: new = previous, no reuse window; composite sample carries no fee.
{
  const f = load("usdc_ammv4_sampled.json");
  const p = await prepareMimirV1ClassicRefresh(staticConnection(f.slot, f.accounts), f.request.feed, { programId: f.programId, mode: "sample" });
  const v = new DataView(p.instruction.data.buffer, p.instruction.data.byteOffset);
  assert.equal(v.getBigUint64(35, true), v.getBigUint64(43, true), "sample: new == previous");
  assert.equal(p.instruction.data[93], 1, "sample: ensure floors by default");
}
// Sample-only needs a temporal-module, converter or q<N row; an all-required S=0 feed without modules requires publish.
for (const [name, ok] of [["usdc_ammv4_sampled.json", true], ["sol_quoted_orca.json", true], ["sol_usdc_clmm.json", false], ["usdc_2src_clmm_orca.json", false]] as const) {
  const f = load(name);
  for (const exactSample of [false, true]) {
    const run = prepareMimirV1ClassicRefresh(staticConnection(f.slot, f.accounts), f.request.feed, { programId: f.programId, cluster: f.cluster, mode: "sample", exactSample });
    if (ok) assert.equal((await run).mode, "sample", name); else await assert.rejects(run, (e: { code?: string; message: string }) => e.code === "INVALID_ARGUMENT" && /requires publish/.test(e.message), name);
  }
}

// Wrong owner, and a full-membership row whose sealed tuple no longer matches the live vector.
{
  const f = load("usdc_ammv4_sampled.json");
  const feed = f.request.feed as string;
  await assert.rejects(prepare(f, { ...f.accounts, [feed]: { ...f.accounts[feed], owner: "11111111111111111111111111111111" } }), /ACCOUNT_OWNER_MISMATCH/);
  const data = Buffer.from(f.accounts[feed].data, "base64");
  const decoded = decodeV1ClassicFeed(data);
  const m = decoded.memberships[0]!;
  assert.equal(m.derived, false, "AMM v4 keeps full tuples");
  const at = data.indexOf(Buffer.from(bs58.decode(m.tuples[0]!.address)), 1_558 + 944 * decoded.header.n);
  assert.ok(at > 0);
  data[at] ^= 1;
  await assert.rejects(prepare(f, { ...f.accounts, [feed]: { ...f.accounts[feed], data: data.toString("base64") } }), /PLAN_STALE/);
}
// Orca sparse (uninitialized) lower/active/upper tick array: same tag89 instruction and CU; spot (7) and quiet marker (9) vectors keep L/A/U.
for (const name of ["sol_quoted_orca.json", "usdc_2src_clmm_orca.json"]) {
  const f = load(name);
  const decoded = decodeV1ClassicFeed(Buffer.from(f.accounts[f.request.feed].data, "base64"));
  const rows = [...decoded.rows, ...(decoded.converter?.rows ?? [])];
  const orca = rows.findIndex((r) => r.descriptor.adapterType === 0);
  assert.ok(orca >= 0, name);
  const quietRows = rows.map((r, i) => i === orca ? { ...r, descriptor: { ...r.descriptor, mode: 3 } } : r);
  const spot = (await mimirV1RowVectors(staticConnection(f.slot, f.accounts), rows, decoded.memberships))[orca]!;
  const quiet = (await mimirV1RowVectors(staticConnection(f.slot, f.accounts), quietRows, decoded.memberships))[orca]!;
  assert.equal(spot.length, 7); assert.equal(quiet.length, 9);
  assert.deepEqual(quiet.slice(0, 7), spot);
  assert.deepEqual(quiet.slice(7), mimirExecutableGenerationPins("mainnet").orca.slice(0, 2));
  for (const tick of spot.slice(4, 7)) {
    const sparse = { ...f.accounts, [tick]: null };
    const p = await prepare(f, sparse);
    assert.deepEqual(p.instruction.accounts.map((a) => ({ address: a.address, isSigner: a.isSigner, isWritable: a.isWritable })), f.expected.accounts, `${name} sparse metas`);
    assert.equal(Buffer.from(p.instruction.data).toString("hex"), f.expected.data, `${name} sparse data`);
    assert.equal(p.computeUnitLimit, f.expected.computeUnitLimit, `${name} sparse CU`);
    assert.deepEqual((await mimirV1RowVectors(staticConnection(f.slot, sparse), quietRows, decoded.memberships))[orca], quiet);
    await assert.rejects(prepare(f, { ...f.accounts, [tick]: { ...f.accounts[tick], owner: "11111111111111111111111111111111", data: "AQ==" } }), /ACCOUNT_OWNER_MISMATCH/);
    await assert.rejects(prepare(f, { ...f.accounts, [tick]: { ...f.accounts[tick], owner: "11111111111111111111111111111111", executable: true, data: "" } }));
  }
  const config = spot[3]!;
  await assert.rejects(prepare(f, { ...f.accounts, [config]: null }));
}
// Edge arrays: a pool in the venue's outermost array keeps three distinct L/A/U metas; the out-of-domain neighbour is its exact,
// absent (null RPC) PDA; a real array at that role is refused.
const edgeWorld = async (f: ReturnType<typeof load>, venue: "whir" | "CAMM", tick: number) => {
  const orca = venue === "whir";
  const [pool, row] = Object.entries<{ owner: string; data: string }>(f.accounts).find(([, v]) => v?.owner.startsWith(venue) && Buffer.from(v.data, "base64").length === (orca ? 653 : 1_544))!;
  const data = Buffer.from(row.data, "base64"), [spacingAt, sqrtAt, tickAt, per] = orca ? [41, 65, 81, 88] : [235, 253, 269, 60];
  const span = data.readUInt16LE(spacingAt) * per, owner = row.owner as Address;
  const pda = async (start: number) => (await getProgramDerivedAddress({ programAddress: owner, seeds: ["tick_array", bs58.decode(pool),
    orca ? start.toString() : (() => { const b = Buffer.alloc(4); b.writeInt32BE(start); return b; })()] }))[0];
  const window = (t: number) => { const a = Math.floor(t / span) * span; return Promise.all([a - span, a, a + span].map(pda)); };
  const [before, after] = [await window(data.readInt32LE(tickAt)), await window(tick)];
  data.writeInt32LE(tick, tickAt);
  const sqrt = (orca ? orcaSqrtPriceX64FromTickIndex : raydiumSqrtPriceX64FromTickIndex)(tick);
  data.writeBigUInt64LE(sqrt & ((1n << 64n) - 1n), sqrtAt); data.writeBigUInt64LE(sqrt >> 64n, sqrtAt + 8);
  const accounts = { ...f.accounts, [pool]: { ...row, data: data.toString("base64") }, ...Object.fromEntries(after.map((a) => [a, null])) };
  return { accounts, before, after };
};
for (const [name, venue, tick] of [["sol_quoted_orca.json", "whir", -443_600], ["sol_quoted_orca.json", "whir", 443_600],
  ["sol_usdc_clmm.json", "CAMM", -443_630], ["sol_usdc_clmm.json", "CAMM", 443_630]] as const) {
  const f = load(name), { accounts, before, after } = await edgeWorld(f, venue, tick);
  const p = await prepare(f, accounts);
  const swap = (a: string) => before.includes(a as Address) ? after[before.indexOf(a as Address)]! : a;
  assert.deepEqual(p.instruction.accounts.map((a) => ({ address: a.address, isSigner: a.isSigner, isWritable: a.isWritable })),
    f.expected.accounts.map((a: { address: string }) => ({ ...a, address: swap(a.address) })), `${name} ${tick} edge metas`);
  assert.equal(p.computeUnitLimit, f.expected.computeUnitLimit, `${name} ${tick} edge CU`);
  const outer = after[tick < 0 ? 0 : 2]!;
  await assert.rejects(prepare(f, { ...accounts, [outer]: f.accounts[before[1]!] }), `${name} ${tick} real array at the out-of-domain role`);
}
// Composite fused-row edge plan: the N2 composite with its first row replaced by the Orca raw row at the bottom edge tick.
{
  const f = load("composite_n2.json"), o = load("sol_quoted_orca.json");
  const c = decodeV1CompositeFeed(Buffer.from(f.accounts[f.request.composite].data, "base64"), f.request.composite);
  const od = decodeV1ClassicFeed(Buffer.from(o.accounts[o.request.feed].data, "base64"));
  const i = od.rows.findIndex((r) => r.descriptor.adapterType === 0);
  const rows = [od.rows[i]!, ...c.rows.slice(1)], memberships = [od.memberships[i]!, ...c.memberships.slice(1)];
  const { accounts, before, after } = await edgeWorld(o, "whir", -443_600);
  const plan = async (world: Record<string, unknown>) => {
    const vectors = await mimirV1RowVectors(staticConnection(o.slot, { ...f.accounts, ...world }), rows, memberships, { cluster: f.cluster });
    const ix = buildMimirV1FusedCompositeRefreshInstruction({ programId: f.programId, payer: f.request.payer, composite: f.request.composite,
      registry: f.expected.accounts[2].address, adminConfig: f.expected.accounts[3].address, treasury: f.expected.accounts[4].address,
      decoded: { rows, converter: null }, componentAccounts: vectors, converterAccounts: [],
      request: { compositeFeedId: c.config.feedId, expectedConfigRevision: c.config.configRevision, previousSnapshotRevision: 1n, nextSnapshotRevision: 2n,
        componentSourceConfigRevisions: rows.map(() => 1n), maxRefreshFeeLamports: 0n, componentRingNewestSlots: rows.map(() => 0n), converterRingNewestSlots: [] } });
    return { vectors, metas: ix.accounts.map((a) => a.address), cu: mimirV1RefreshComputeUnitLimit(vectors.length) };
  };
  const [base, edge] = [await plan(o.accounts), await plan(accounts)];
  assert.deepEqual(base.vectors[0]!.slice(4, 7), before, "composite control: interior L/A/U");
  assert.equal(accounts[after[0]!], null, "composite edge: out-of-domain neighbour is an absent PDA");
  assert.deepEqual(edge.vectors[0]!.slice(4, 7), after, "composite edge: three derived L/A/U metas");
  assert.deepEqual(edge.metas, base.metas.map((a) => before.includes(a as Address) ? after[before.indexOf(a as Address)]! : a), "composite edge metas");
  assert.equal(edge.cu, base.cu, "composite edge CU hint");
  assert.equal(edge.cu, f.expected.computeUnitLimit, "composite edge CU hint = N2 hint");
}
console.log(`v1Refresh: ${names.length} fixtures ok`);
