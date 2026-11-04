import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import type { Address } from "@solana/kit";
import { prepareMimirV1ClassicRefresh, prepareMimirV1CompositeRefresh } from "../src/v1/index.js";
import { MIMIR_BETA_HEADER_ONLY_PROGRAM_DATA } from "../src/beta/rpc.js";
import { capProgramData, staticConnection } from "./helpers/staticConnection.js";
import * as C from "../src/v1/layout/common.js";
import * as K from "../src/v1/layout/classic.js";
import * as X from "../src/v1/layout/composite.js";

// Every V1 refresh family (classic DLMM/Orca/CLMM/CPMM/DAMM/AMMv4, composite, mode-7 child row) builds behind a 512 KiB response cap
// with venue ProgramData at its on-chain size; the native DLMM tail itself is covered in v1NativeDrift.
const dir = new URL("./fixtures/v1Refresh/", import.meta.url);
const load = (name: string) => JSON.parse(readFileSync(new URL(name, dir), "utf8"));
const prepare = (f: ReturnType<typeof load>, accounts = f.accounts) => {
  const sliced = new Map<string, unknown>();
  const connection = capProgramData(staticConnection(f.slot, accounts), MIMIR_BETA_HEADER_ONLY_PROGRAM_DATA, sliced);
  const opts = { programId: f.programId as Address, cluster: f.cluster };
  return (f.request.kind === "classic" ? prepareMimirV1ClassicRefresh(connection, f.request.feed, opts)
    : prepareMimirV1CompositeRefresh(connection, f.request.composite, f.request.payer, opts)).then((p) => {
    for (const s of sliced.values()) assert.deepEqual(s, { offset: 0, length: 45 });
    return p;
  });
};
for (const name of readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
  const f = load(name), p = await prepare(f);
  assert.equal(p.instruction.data[0], f.request.kind === "classic" ? 89 : 87, name);
}
{
  const f = load("composite_n2.json");
  const data = Buffer.from(f.accounts[f.request.composite].data, "base64");
  const row0 = X.ROWS_AT_FIXED + X.ROWS_AT_PER_COMPONENT * 2;
  data[row0 + C.ROW_DESCRIPTOR + C.D_MODE] = C.MODE_CHILD_SNAPSHOT; data[row0 + C.ROW_DESCRIPTOR + C.D_ADAPTER_TYPE] = C.SOURCE_ADAPTER_MIMIR_CHILD;
  data[row0 + C.ROW_DESCRIPTOR + C.D_EXTERNAL_WIDTH] = 1;
  data[row0 + C.ROW_SOURCE + K.SRC_OFFSET_ADAPTER_TYPE] = C.SOURCE_ADAPTER_MIMIR_CHILD;
  data.set(Buffer.alloc(32, 42), row0 + C.ROW_SOURCE + K.SRC_OFFSET_POOL_OR_MARKET);
  const p = await prepare(f, { ...f.accounts, [f.request.composite]: { ...f.accounts[f.request.composite], data: data.toString("base64") } });
  assert.equal(p.instruction.data[0], 87, "mode-7 composite");
}
console.log("v1 header-only ProgramData ok");
