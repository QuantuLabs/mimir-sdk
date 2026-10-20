import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import bs58 from "bs58";
import type { Address } from "@solana/kit";
import { decodeV1ClassicFeed, prepareMimirV1ClassicRefresh, prepareMimirV1CompositeRefresh } from "../src/v1/index.js";
import { mimirV1RowVectors } from "../src/v1/refresh.js";
import { mimirExecutableGenerationPins } from "../src/internal/nativeMonoRefreshCore.js";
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
console.log(`v1Refresh: ${names.length} fixtures ok`);
