import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const W = process.env.WT ?? new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { sealClassicExecution } = await import(`${W}/tests/fixtures/compositeExecutionImage.ts`);
const { PublicKey } = await import(`${W}/node_modules/@solana/web3.js/lib/index.cjs.js`);
const m = (b: Uint8Array, s: string) => b.length >= 8 && Buffer.from(b.subarray(0, 8)).toString("latin1") === s;
const u16 = (b: Uint8Array, o: number) => b[o]! | (b[o + 1]! << 8);
const setU16 = (b: Uint8Array, o: number, v: number) => { b[o] = v & 255; b[o + 1] = v >> 8; };
const u32 = (b: Uint8Array, o: number) => new DataView(b.buffer, b.byteOffset).getUint32(o, true);
const setU32 = (b: Uint8Array, o: number, v: number) => new DataView(b.buffer, b.byteOffset).setUint32(o, v, true);
const cat = (...p: Uint8Array[]) => Uint8Array.from(Buffer.concat(p.map((x) => Buffer.from(x))));
function ticker(t: Uint8Array): Uint8Array {
  const o = new Uint8Array(12);
  if (t.every((x) => x === 0)) return o;
  if (t[0]! >= 1 && t[0]! <= 6) { o.set(t.subarray(0, 1 + t[0]!)); return o; }
  o[0] = 7; o.set(t, 1); return o;
}
function cfg(b: Uint8Array): Uint8Array {
  if (!m(b, "MIMIRCFG") || !(b.length === 320 || b.length === 352) || u16(b, 10) !== b.length) return b;
  const o = cat(b.subarray(0, 313), ticker(b.subarray(313, 320)), b.subarray(320)); setU16(o, 10, o.length); return o;
}
function cfc(b: Uint8Array): Uint8Array {
  if (!m(b, "MIMIRCFC") || !(b.length === 624 || b.length === 656) || u16(b, 10) !== b.length) return b;
  const o = cat(b.subarray(0, 185), ticker(b.subarray(185, 192)), b.subarray(192)); setU16(o, 10, o.length); return o;
}
function shiftDesc(o: Uint8Array, at: number, delta: number) { const off = u32(o, at + 4); if (off) setU32(o, at + 4, off + delta); }
function clx(b: Uint8Array, program?: string, address?: string): Uint8Array {
  if (!m(b, "MIMIRCLX") || u32(b, 12) !== b.length || !m(b.subarray(384), "MIMIRCFG") || u16(b, 384 + 10) !== 352) return b;
  const n = b[120]!, s = b[121]!; const c = 1568 + 944 * n;
  let o = cat(b.subarray(0, 384), cfg(b.subarray(384, 736)), b.subarray(736, s ? c : b.length), ...(s ? [cfg(b.subarray(c, c + 352)), b.subarray(c + 352)] : []));
  const delta = o.length - b.length; setU32(o, 12, o.length);
  const rows = [...Array.from({ length: n }, (_, r) => 1573 + 944 * r), ...Array.from({ length: s }, (_, j) => 1573 + 944 * n + 1829 + 944 * j)];
  for (const r of rows) shiftDesc(o, r, delta);
  if (o[123] === 1 && program && address) o = sealClassicExecution(o, program, address);
  return o;
}
function cef(b: Uint8Array, cfcs: Map<string, Uint8Array>): Uint8Array {
  if (!m(b, "MIMIRCEF") || u32(b, 12) !== b.length) return b;
  const n = b[120]!, s = b[123]!; const parts: Uint8Array[] = [b.subarray(0, 128)];
  for (let r = 0; r < n; r++) { const o = 128 + 1616 * r; if (!m(b.subarray(o + 400), "MIMIRCFG") || u16(b, o + 410) !== 352) return b;
    parts.push(b.subarray(o, o + 400), cfg(b.subarray(o + 400, o + 752)), b.subarray(o + 752, o + 1616)); }
  const bOld = 128 + 1616 * n;
  if (s) parts.push(cfg(b.subarray(bOld, bOld + 352)), b.subarray(bOld + 352)); else parts.push(b.subarray(bOld));
  const o = cat(...parts); const delta = o.length - b.length; setU32(o, 12, o.length);
  const bNew = 128 + 1621 * n;
  const rows = [...Array.from({ length: n }, (_, r) => 128 + 1621 * r), ...Array.from({ length: s }, (_, j) => bNew + 1829 + 944 * j)];
  for (const r of rows) shiftDesc(o, r, delta);
  const cfcAddr = new PublicKey(Buffer.from(o.subarray(48, 80))).toBase58(); const cfcData = cfcs.get(cfcAddr);
  if (cfcData && !o.subarray(80, 112).every((x) => x === 0)) o.set(createHash("sha256").update("MIMIR_FUSED_CFC_V1").update(o.subarray(48, 80)).update(cfcData).digest(), 80);
  return o;
}
export function migrate(b: Uint8Array, ctx: { program?: string; address?: string; cfcs: Map<string, Uint8Array> }): Uint8Array {
  return cef(clx(cfc(cfg(b)), ctx.program, ctx.address), ctx.cfcs);
}
// JSON walking
const SKIP = /messageBase64|serializedTransaction|^transaction$|instructions|preimage|wire/i;
type Enc = "b64" | "hex";
function decodeStr(s: string, enc: Enc) { return enc === "hex" ? Uint8Array.from(Buffer.from(s, "hex")) : Uint8Array.from(Buffer.from(s, "base64")); }
function encodeStr(b: Uint8Array, enc: Enc) { return Buffer.from(b).toString(enc === "hex" ? "hex" : "base64"); }
function guess(s: string): Enc | null {
  if (s.length >= 32 && /^[0-9a-f]+$/i.test(s) && s.length % 2 === 0) { const b = Buffer.from(s, "hex"); if (["MIMIRCFG","MIMIRCFC","MIMIRCLX","MIMIRCEF"].includes(b.subarray(0, 8).toString("latin1"))) return "hex"; }
  if (s.length >= 24 && /^[A-Za-z0-9+/=]+$/.test(s)) { const b = Buffer.from(s, "base64"); if (["MIMIRCFG","MIMIRCFC","MIMIRCLX","MIMIRCEF"].includes(b.subarray(0, 8).toString("latin1"))) return "b64"; }
  return null;
}
type Hit = { get: () => string; set: (v: string) => void; enc: Enc; parent: any; address?: string; owner?: string };
function collect(o: any, hits: Hit[], key = "", parent: any = null, ctxAddr?: string) {
  if (Array.isArray(o)) { o.forEach((v, i) => {
      if (typeof v === "string") { const enc = guess(v); if (enc && !SKIP.test(key)) hits.push({ get: () => o[i], set: (x) => { o[i] = x; }, enc, parent, address: ctxAddr }); }
      else collect(v, hits, key, o, ctxAddr);
    }); return; }
  if (o && typeof o === "object") {
    const addr = typeof o.address === "string" ? o.address : typeof o.pubkey === "string" ? o.pubkey : ctxAddr;
    for (const [k, v] of Object.entries(o)) {
      const childAddr = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(k) ? k : addr;
      if (typeof v === "string") { const enc = guess(v); if (enc && !SKIP.test(k)) hits.push({ get: () => o[k], set: (x) => { o[k] = x; }, enc, parent: o, address: childAddr }); }
      else collect(v, hits, k, o, childAddr);
    }
  }
}
for (const file of process.argv.slice(2)) {
  if (file.endsWith(".hex")) {
    const b = Uint8Array.from(Buffer.from(readFileSync(file, "utf8").trim(), "hex")); const o = migrate(b, { cfcs: new Map() });
    writeFileSync(file, Buffer.from(o).toString("hex")); console.log(file, b.length, "->", o.length); continue;
  }
  const raw = readFileSync(file, "utf8"); const j = JSON.parse(raw); const hits: Hit[] = []; collect(j, hits);
  const cfcs = new Map<string, Uint8Array>();
  for (const h of hits) { const b = decodeStr(h.get(), h.enc); if (m(b, "MIMIRCFC") && h.address) cfcs.set(h.address, cfc(b)); }
  let changed = 0; const reps: [string, string][] = [];
  for (const h of hits) {
    const b = decodeStr(h.get(), h.enc);
    const owner = h.parent && typeof h.parent.owner === "string" ? h.parent.owner : undefined;
    const o = migrate(b, { program: owner, address: h.address, cfcs });
    if (o.length !== b.length) {
      reps.push([h.get(), encodeStr(o, h.enc)]); changed++;
    }
  }
  let out = raw; for (const [a, b] of reps) out = out.split(a).join(b);
  if (out !== raw) writeFileSync(file, out);
  console.log(file, "migrated", changed);
}
