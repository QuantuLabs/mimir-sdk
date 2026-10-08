import assert from "node:assert/strict";
import type { Address } from "@solana/kit";
import {
  buildMimirFusedCompositeRefreshInstruction, buildMimirInitFusedCompositeClosure, decodeMimirCompositeExecution, deriveMimirCompositeExecutionAddress,
  deriveMimirFusedRecipe, isMimirFusedSampleOnlyData, mimirAdmittedRecipe, mimirExpectedDescriptor, encodeMimirFusedDescriptor, encodeMimirFusedRefreshData, encodeMimirInitFusedBeginData, encodeMimirInitFusedGrowData,
  mimirCompositeExecutionLayout, mimirFusedExternalsFromTag77, MIMIR_INSTRUCTIONS_SYSVAR_ID, type MimirFusedRecipe, type MimirInitSourceWitness,
} from "../src/beta/compositeExecution.js";
import { addressBytes, bytesAddress, fromHex, hex, sha256 } from "../src/beta/bytes.js";
import { MIMIR_BETA_SYSTEM_PROGRAM_ID } from "../src/beta/deployment.js";

const PROGRAM = "4kxKWPhWUZMj1x2D2BaCBW9BfeBZ6po4WagfzkUCsAt4" as Address;
const throwsAbi = (fn: () => unknown, re: RegExp) => assert.throws(fn, (e: Error) => re.test(e.message));
const cpmm = (role: "component" | "converter" = "component"): MimirFusedRecipe =>
  deriveMimirFusedRecipe({ role, adapterType: 2, adapterVersion: 0, externalWidth: 4, minSlotGap: 1, accountsBindingVersion: 1 });

// §13 execution PDA / bump vectors.
for (const [feed, pda, bump] of [
  ["f8fd940c3a8a4cf4ffc708408c497cd807734302d4d8508e230185469016a9ae", "JBb8RoEqdeW3TSrCnervLHDd9i1sFxZoLAmVBjFerP5s", 255],
  ["28da92ed46272ef8c8a474fb7a2b7e2d9531973143ac3744a99e8a9fb679d1b4", "BwDiLxR5ACRSYqYJKir8pyBnYPPJtf6svzEwkkpiqs1N", 254],
  ["e56bfb3fb77bf063ac778a1ed90518645ad019638f85fc157e04941173f71f7b", "GsunPQ6F1qsJKT2PBCnAHVX6gbXkueG2upQmu5gBZ17c", 254],
  ["bd2ec4a4e849a804d8e8c796e0aa14fdc2dcc3447116ac08134d00ba4a125266", "3ZsF6wtvSjV9fNTjMQzp8zx83ucu19vRoLevXTDuBVJ6", 255],
  ["aaeb234934171ecf9f7d3672f83d13023739678d858e18dab021a78b35d330b2", "GYgdkoqx8CZzkPKLsxUidJE7qU3HtC5JxBGwKJqvNtZ6", 255],
  ["df88921a95164f4b2a5a519ca57450ee41b032d81af6cff89afcdff0c99418b9", "9Rv2gh3JSW9ireXhwUoJq1fN7LjpUJ5Bp4BHKK21xk1G", 254],
  ["ba8ed42ccfe7906fe19ed8ec6af4b3fb342c81661cba0bc4fe2001a49687a04e", "6nSevx7Kn6jgRuGuZvwp9zn3EyCAHWZ82gb4xjrSHZKA", 255],
] as const) assert.deepEqual(await deriveMimirCompositeExecutionAddress(PROGRAM, fromHex(feed)), [pda, bump]);

// §11 size formula checks (static-v1 CPMM K=4, no modules) and K7/K8 all-ten-row upper shapes.
const len = (n: number, s: number, r: MimirFusedRecipe = cpmm()) => mimirCompositeExecutionLayout(Array(n).fill(r), Array(s).fill(r)).exactLength;
assert.equal(len(3, 0), 5_768); assert.equal(len(5, 0), 9_528); assert.equal(len(3, 1), 8_800); assert.equal(len(5, 1), 12_560); assert.equal(len(5, 5), 17_392);
assert.equal(len(5, 5, { ...cpmm(), bindingWidth: 7 }), 19_342);
assert.equal(len(5, 5, { ...cpmm(), bindingWidth: 8, accountsBindingVersion: 0 }), 19_992);
throwsAbi(() => len(1, 0, { ...cpmm(), bindingWidth: 8 }), /binding width/);
throwsAbi(() => len(6, 0), /N must be/); throwsAbi(() => len(1, 6), /N must be/);
// K1 membership record and GROW boundaries: ceil(final/10240)-1.
const k1 = mimirCompositeExecutionLayout([{ ...cpmm(), bindingWidth: 1 }], []);
assert.deepEqual([k1.rowsEnd, k1.membershipOffsets, k1.modulesOffset, k1.exactLength, k1.growCount], [1_744, [1_744], 1_813, 1_813, 0]);
assert.equal(len(5, 5, { ...cpmm(), bindingWidth: 7 }) > 10_240, true);
assert.equal(mimirCompositeExecutionLayout(Array(5).fill({ ...cpmm(), bindingWidth: 7 }), Array(5).fill({ ...cpmm(), bindingWidth: 7 })).growCount, 1);
const sampled = deriveMimirFusedRecipe({ role: "converter", adapterType: 6, adapterVersion: 0, externalWidth: 9, temporalModuleVersion: 4, minSlotGap: 1, accountsBindingVersion: 1 });
const big = mimirCompositeExecutionLayout(Array(5).fill(cpmm()), Array(5).fill(sampled));
assert.equal(big.exactLength, 14_752 + 5 * 264 + 5 * 459 + 5 * 1_280); assert.equal(big.growCount, 2);
assert.deepEqual(big.descriptors.slice(5).map((d) => d.moduleOffset), [0, 1, 2, 3, 4].map((j) => 14_752 + 5 * 264 + 5 * 459 + 1_280 * j));
assert.ok(big.descriptors.slice(0, 5).every((d) => d.moduleOffset === 0 && d.moduleLength === 0));

// Recipe table (§6.4): the ONE canonical table, transcribed from frozen 1fdb497 families.rs admitted_recipe.
// [type, version, mode, E, kind, role ("c" component / "x" converter / "*" both), variant, K legacy, K static, sysvar]
const FROZEN = [
  [2, 0, 6, 4, 0, "c", 0, 4, 4, 0], [2, 0, 0, 4, 0, "x", 0, 4, 4, 0], [2, 0, 2, 5, 0, "x", 0, 4, 4, 0], [2, 0, 3, 7, 1, "x", 0, 4, 4, 0],
  [1, 0, 0, 7, 0, "*", 1, 7, 4, 0], [1, 0, 2, 8, 0, "*", 1, 7, 4, 0], [1, 1, 0, 8, 0, "*", 1, 8, 5, 0], [1, 1, 2, 9, 0, "*", 1, 8, 5, 0],
  [0, 0, 0, 7, 0, "*", 1, 7, 4, 0], [0, 0, 3, 9, 0, "*", 1, 7, 4, 0],
  [3, 0, 1, 4, 0, "*", 0, 4, 3, 0], [3, 0, 0, 6, 0, "*", 1, 6, 3, 0], [3, 0, 2, 7, 0, "*", 0, 4, 3, 0], [3, 0, 2, 9, 0, "*", 1, 6, 3, 0],
  [3, 1, 1, 5, 0, "*", 0, 5, 4, 0], [3, 1, 0, 7, 0, "*", 1, 7, 4, 0], [3, 1, 2, 8, 0, "*", 0, 5, 4, 0], [3, 1, 2, 10, 0, "*", 1, 7, 4, 0],
  [7, 0, 0, 3, 0, "*", 0, 3, 3, 0], [7, 0, 3, 5, 2, "*", 0, 3, 3, 0], [7, 0, 3, 5, 3, "*", 0, 3, 3, 0],
  [4, 0, 4, 8, 4, "*", 0, 6, 6, 1], [4, 0, 5, 8, 5, "c", 0, 6, 6, 1],
  [6, 0, 4, 9, 4, "*", 0, 7, 7, 1], [6, 1, 4, 9, 4, "*", 0, 7, 7, 1], [6, 0, 5, 9, 5, "c", 0, 7, 7, 1], [6, 1, 5, 9, 5, "c", 0, 7, 7, 1],
] as const;
const tmOf = (t: number, kind: number) => kind === 0 ? undefined : kind === 1 ? 2 : kind === 2 ? 1 : kind === 3 ? 3 : 4;
for (const [t, v, mode, e, kind, role, variant, legacy, fixed, sysvar] of FROZEN) {
  for (const converterRow of [false, true]) {
    const admitted = role === "*" || (role === "x") === converterRow;
    for (const binding of [0, 1]) {
      const args = { adapterType: t, adapterVersion: v, accountsBindingVersion: binding, mode, externalWidth: e, temporalKind: kind, converterRow };
      if (!admitted) { throwsAbi(() => mimirAdmittedRecipe(args), /UnsupportedCompositeExecutionRecipe/); continue; }
      const r = mimirAdmittedRecipe(args);
      assert.deepEqual([r.mode, r.temporalKind, r.externalWidth, r.bindingVariant, r.bindingWidth, r.requiresInstructionsSysvar],
        [mode, kind, e, variant, binding ? fixed : legacy, sysvar === 1]);
      const tm = tmOf(t, kind);
      const derived = deriveMimirFusedRecipe({ role: converterRow ? "converter" : "component", adapterType: t, adapterVersion: v, externalWidth: e,
        ...(tm === undefined ? {} : { temporalModuleVersion: tm }), currentPoint: mode === 5, minSlotGap: mode === 5 ? 0 : 1, accountsBindingVersion: binding });
      assert.deepEqual(derived, { minSlotGap: mode === 5 ? 0 : 1, externalWidth: e, temporalKind: kind, mode, requiresInstructionsSysvar: sysvar === 1,
        adapterType: t, adapterVersion: v, bindingWidth: binding ? fixed : legacy, accountsBindingVersion: binding });
    }
  }
}
assert.equal(FROZEN.length, 27);
assert.deepEqual(cpmm().mode, 6);
// Off-table shapes: AMM-v4 v1, adapter version 2, mode-5 converter, ring/binding versions, caller-chosen gap, flags/mode mismatch.
throwsAbi(() => mimirAdmittedRecipe({ adapterType: 4, adapterVersion: 1, accountsBindingVersion: 1, mode: 4, externalWidth: 8, temporalKind: 4, converterRow: false }), /Unsupported/);
throwsAbi(() => mimirAdmittedRecipe({ adapterType: 6, adapterVersion: 2, accountsBindingVersion: 1, mode: 4, externalWidth: 9, temporalKind: 4, converterRow: false }), /Unsupported/);
throwsAbi(() => mimirAdmittedRecipe({ adapterType: 6, adapterVersion: 0, accountsBindingVersion: 1, mode: 5, externalWidth: 9, temporalKind: 5, converterRow: true }), /Unsupported/);
throwsAbi(() => mimirAdmittedRecipe({ adapterType: 2, adapterVersion: 0, accountsBindingVersion: 2, mode: 6, externalWidth: 4, temporalKind: 0, converterRow: false }), /binding version/);
for (const bad of [[1, 0, 4], [0, 0, 4], [2, 0, 6], [3, 0, 5], [7, 0, 4]] as [number, number, number][]) {
  throwsAbi(() => deriveMimirFusedRecipe({ role: "converter", adapterType: bad[0], adapterVersion: bad[1], externalWidth: bad[2], minSlotGap: 1, accountsBindingVersion: 1 }), /Unsupported/);
}
throwsAbi(() => deriveMimirFusedRecipe({ role: "component", adapterType: 2, adapterVersion: 0, externalWidth: 4, minSlotGap: 2, accountsBindingVersion: 1 }), /slot gap/);
throwsAbi(() => deriveMimirFusedRecipe({ role: "converter", adapterType: 6, adapterVersion: 0, externalWidth: 9, temporalModuleVersion: 4, currentPoint: true, minSlotGap: 0, accountsBindingVersion: 1 }), /Unsupported/);
throwsAbi(() => deriveMimirFusedRecipe({ role: "component", adapterType: 2, adapterVersion: 0, externalWidth: 5, minSlotGap: 1, accountsBindingVersion: 1 }), /Unsupported/);
const ammRecipe = mimirAdmittedRecipe({ adapterType: 4, adapterVersion: 0, accountsBindingVersion: 1, mode: 4, externalWidth: 8, temporalKind: 4, converterRow: false });
throwsAbi(() => mimirExpectedDescriptor(ammRecipe, { adapterType: 4, adapterVersion: 0, flags: 1 }, 1, 1_000), /flags/);
assert.equal(mimirExpectedDescriptor(ammRecipe, { adapterType: 4, adapterVersion: 0, flags: 0 }, 1, 1_000).requiresInstructionsSysvar, true);

// Descriptor golden bytes.
const d5 = encodeMimirFusedDescriptor(big.descriptors[5]!);
assert.deepEqual([...d5], [1, 0, 9, 4, ...[...new Uint8Array(new Uint32Array([18_367]).buffer)], 0x00, 0x05, 4, 1, 6, 0, 7, 1]);
throwsAbi(() => encodeMimirFusedDescriptor({ ...big.descriptors[5]!, moduleOffset: 0 }), /descriptor/);
throwsAbi(() => encodeMimirFusedDescriptor({ ...big.descriptors[0]!, moduleLength: 192 }), /descriptor/);

// Tag-88 BEGIN / GROW golden data.
const feed = fromHex("bd2ec4a4e849a804d8e8c796e0aa14fdc2dcc3447116ac08134d00ba4a125266");
assert.equal(hex(encodeMimirInitFusedBeginData({ compositeFeedId: feed, componentCount: 2, converterSourceCount: 0, finalLength: 3_888 })),
  "5800" + hex(feed) + "0200" + "300f0000");
assert.equal(hex(encodeMimirInitFusedGrowData({ compositeFeedId: feed, expectedCurrentLength: 10_240 })), "5801" + hex(feed) + "00280000");
assert.equal(encodeMimirInitFusedBeginData({ compositeFeedId: feed, componentCount: 1, converterSourceCount: 0, finalLength: 1_813 }).length, 40);
throwsAbi(() => encodeMimirInitFusedBeginData({ compositeFeedId: new Uint8Array(32), componentCount: 1, converterSourceCount: 0, finalLength: 1_813 }), /feed id/);
throwsAbi(() => encodeMimirInitFusedBeginData({ compositeFeedId: feed, componentCount: 0, converterSourceCount: 0, finalLength: 1_813 }), /BEGIN/);

// Full closure: N5 + S5 sampled converter => BEGIN, 2 GROW, SEAL; exact metas.
const keys = Array.from({ length: 80 }, (_, i) => bytesAddress(new Uint8Array(32).fill(i + 1)));
const witness = (i: number, gap: number): MimirInitSourceWitness => ({ feedId: Uint8Array.from({ length: 32 }, (_, k) => (k + i + 1) & 255), sourceIndex: i % 5,
  ringVersion: 1, minSlotGap: gap, expectedSourceConfigRevision: 1n, expectedSourceSetRevision: 1n, expectedPlanHash: new Uint8Array(32).fill(i + 1),
  sourceSetSiblings: [1, 2, 3].map((x) => new Uint8Array(32).fill(x)), accountsSiblings: [4, 5, 6].map((x) => new Uint8Array(32).fill(x)) });
let k = 10;
const comp = Array.from({ length: 5 }, () => ({ sourceConfig: keys[k++]!, feedConfig: keys[k++]!, sourcingPlan: keys[k++]!, externals: [keys[k++]!, keys[k++]!, keys[k++]!, keys[k++]!] }));
const conv = { feedConfig: keys[k++]!, sourcingPlan: keys[k++]!, sources: Array.from({ length: 5 }, () => ({ sourceConfig: keys[k++]!,
  externals: Array.from({ length: 9 }, (_, i) => keys[(k + i) % 80]!) })) };
const closure = buildMimirInitFusedCompositeClosure({ programId: PROGRAM, payer: keys[0]!, execution: keys[1]!, compositeConfig: keys[2]!, registry: keys[3]!,
  compositeFeedId: feed, layout: big, witnesses: [...Array.from({ length: 5 }, (_, i) => witness(i, 1)), ...Array.from({ length: 5 }, (_, i) => witness(i + 5, 1))],
  components: comp, converter: conv });
assert.deepEqual(closure.map((ix) => [ix.data[0], ix.data[1], ix.data.length, ix.accounts.length]),
  [[88, 0, 40, 5], [88, 1, 38, 4], [88, 1, 38, 4], [88, 2, 36 + 301 * 10, 5 + 5 * 7 + 2 + 5 * 10 + 1]]);
assert.deepEqual([closure[1]!.data.subarray(34), closure[2]!.data.subarray(34)].map((x) => new DataView(x.buffer, x.byteOffset).getUint32(0, true)), [10_240, 20_480]);
assert.deepEqual(closure[0]!.accounts.map((m) => [m.isSigner, m.isWritable]), [[true, true], [false, true], [false, false], [false, false], [false, false]]);
assert.equal(closure[0]!.accounts[4]!.address, MIMIR_INSTRUCTIONS_SYSVAR_ID); assert.equal(closure[3]!.accounts.at(-1)!.address, MIMIR_INSTRUCTIONS_SYSVAR_ID);
assert.ok(closure[3]!.accounts.slice(2).every((m) => !m.isWritable && !m.isSigner));
const seal = closure[3]!.data;
assert.deepEqual([...seal.subarray(34, 36)], [5, 5]);
assert.deepEqual(seal.subarray(36 + 16 * 5, 36 + 16 * 6), encodeMimirFusedDescriptor(big.descriptors[5]!));
const w0 = seal.subarray(36 + 160, 36 + 160 + 285);
assert.equal(w0[32], 0); assert.deepEqual([...w0.subarray(33, 37)], [1, 0, 1, 0]); assert.ok(w0.subarray(53, 61).every((x) => x === 0));
assert.equal(hex(await sha256(seal)), "b9513e2d4d3cb692e96f14b3d700dd5865b625c8f5c041eb7927fe90206ccc67");
throwsAbi(() => buildMimirInitFusedCompositeClosure({ programId: PROGRAM, payer: keys[0]!, execution: keys[1]!, compositeConfig: keys[2]!, registry: keys[3]!,
  compositeFeedId: feed, layout: big, witnesses: [], components: comp, converter: conv }), /witness count/);
throwsAbi(() => buildMimirInitFusedCompositeClosure({ programId: PROGRAM, payer: keys[0]!, execution: keys[1]!, compositeConfig: keys[2]!, registry: keys[3]!,
  compositeFeedId: feed, layout: big, witnesses: Array.from({ length: 10 }, (_, i) => witness(i, 2)), components: comp, converter: conv }), /slot gap/);
throwsAbi(() => buildMimirInitFusedCompositeClosure({ programId: PROGRAM, payer: keys[0]!, execution: keys[1]!, compositeConfig: keys[2]!, registry: keys[3]!,
  compositeFeedId: feed, layout: big, witnesses: [], components: [{ ...comp[0]!, externals: comp[0]!.externals.slice(1) }, ...comp.slice(1)], converter: conv }), /width/);
throwsAbi(() => buildMimirInitFusedCompositeClosure({ programId: PROGRAM, payer: keys[0]!, execution: keys[1]!, compositeConfig: keys[2]!, registry: keys[3]!,
  compositeFeedId: feed, layout: big, witnesses: [], components: [{ ...comp[0]!, externals: [keys[0]!, keys[0]!, keys[1]!, keys[2]!] }, ...comp.slice(1)], converter: conv }), /duplicate role/);

// Tag-87 CAS golden data and metas.
const req = { compositeFeedId: feed, expectedConfigRevision: 1n, previousSnapshotRevision: 7n, nextSnapshotRevision: 8n, componentSourceConfigRevisions: [1n, 1n],
  maxRefreshFeeLamports: 5_000n, componentRingNewestSlots: [100n, 101n], converterRingNewestSlots: [] as bigint[] };
const le8 = (x: bigint) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, x, true); return hex(b); };
assert.equal(hex(encodeMimirFusedRefreshData(req)), "57" + hex(feed) + le8(1n) + le8(7n) + le8(8n) + "02" + le8(1n) + le8(1n) + le8(0n).repeat(3) + le8(5_000n) + le8(100n) + le8(101n));
assert.equal(encodeMimirFusedRefreshData({ ...req, nextSnapshotRevision: 7n, maxRefreshFeeLamports: 0n }).length, 122);
assert.ok(isMimirFusedSampleOnlyData(encodeMimirFusedRefreshData({ ...req, nextSnapshotRevision: 7n, maxRefreshFeeLamports: 0n }), 7n));
assert.ok(!isMimirFusedSampleOnlyData(encodeMimirFusedRefreshData(req)));
for (const bad of [{ nextSnapshotRevision: 9n }, { nextSnapshotRevision: 7n }, { expectedConfigRevision: 2n }, { componentSourceConfigRevisions: [1n, 2n] }, { componentRingNewestSlots: [1n] }, { previousSnapshotRevision: -1n }]) {
  throwsAbi(() => encodeMimirFusedRefreshData({ ...req, ...bad }), /tag-87/);
}
const two = mimirCompositeExecutionLayout([cpmm(), cpmm()], []);
const fixed = { programId: PROGRAM, payer: keys[0]!, compositeSnapshot: keys[1]!, compositeConfig: keys[2]!, registry: keys[3]!, adminConfig: keys[4]!,
  feeVault: keys[5]!, treasury: keys[6]!, execution: keys[7]!, layout: two, converterExternals: [], request: req };
const ix87 = buildMimirFusedCompositeRefreshInstruction({ ...fixed, componentExternals: [comp[0]!.externals, comp[1]!.externals] });
assert.deepEqual(ix87.accounts.map((m) => `${m.isSigner ? "S" : ""}${m.isWritable ? "W" : "R"}`).join(","), "SW,W,R,R,R,W,W,R,W,R,R,R,R,R,R,R,R");
assert.equal(ix87.accounts[7]!.address, MIMIR_BETA_SYSTEM_PROGRAM_ID); assert.ok(!ix87.accounts.some((m) => m.address === MIMIR_INSTRUCTIONS_SYSVAR_ID));
throwsAbi(() => buildMimirFusedCompositeRefreshInstruction({ ...fixed, componentExternals: [[keys[1]!, ...comp[0]!.externals.slice(1)], comp[1]!.externals] }), /writable alias/);
throwsAbi(() => buildMimirFusedCompositeRefreshInstruction({ ...fixed, treasury: keys[5]!, componentExternals: [comp[0]!.externals, comp[1]!.externals] }), /writable alias/);
throwsAbi(() => buildMimirFusedCompositeRefreshInstruction({ ...fixed, componentExternals: [comp[0]!.externals] }), /row count/);
const point = mimirCompositeExecutionLayout([deriveMimirFusedRecipe({ role: "component", adapterType: 6, adapterVersion: 0, externalWidth: 9, temporalModuleVersion: 4, currentPoint: true, minSlotGap: 0, accountsBindingVersion: 1 })], []);
assert.equal(buildMimirFusedCompositeRefreshInstruction({ ...fixed, layout: point, componentExternals: [conv.sources[0]!.externals],
  request: { ...req, componentSourceConfigRevisions: [1n], componentRingNewestSlots: [0n] } }).accounts.at(-1)!.address, MIMIR_INSTRUCTIONS_SYSVAR_ID);
// A1 §5 sample-only: r/r + fee 0 only over a layout with a mode-4 row; mode 4 carries the shared Instructions sysvar.
const sampledRow = mimirCompositeExecutionLayout([deriveMimirFusedRecipe({ role: "component", adapterType: 4, adapterVersion: 0, externalWidth: 8, temporalModuleVersion: 4, minSlotGap: 1, accountsBindingVersion: 1 })], []);
const sampleReq = { ...req, previousSnapshotRevision: 0n, nextSnapshotRevision: 0n, maxRefreshFeeLamports: 0n, componentSourceConfigRevisions: [1n], componentRingNewestSlots: [0n] };
const sampleIx = buildMimirFusedCompositeRefreshInstruction({ ...fixed, layout: sampledRow, componentExternals: [keys.slice(60, 68)], request: sampleReq });
assert.equal(sampleIx.accounts.at(-1)!.address, MIMIR_INSTRUCTIONS_SYSVAR_ID); assert.ok(isMimirFusedSampleOnlyData(sampleIx.data, 0n));
throwsAbi(() => buildMimirFusedCompositeRefreshInstruction({ ...fixed, componentExternals: [comp[0]!.externals, comp[1]!.externals],
  request: { ...req, nextSnapshotRevision: 7n, maxRefreshFeeLamports: 0n } }), /mode-4/);

// Execution-state decoder: synthesize an active N2 image and check rejections.
const image = new Uint8Array(two.exactLength);
const dv = new DataView(image.buffer);
image.set(new TextEncoder().encode("MIMIRCEF")); dv.setUint16(8, 1, true); dv.setUint16(10, 128, true); dv.setUint32(12, two.exactLength, true);
image.set(feed, 16); image.set(addressBytes(keys[2]!), 48); dv.setBigUint64(112, 1n, true); image[120] = 2; image[121] = 255; image[122] = 1;
two.descriptors.forEach((d, i) => { image.set(encodeMimirFusedDescriptor(d), 128 + 1_616 * i); dv.setBigUint64(128 + 1_616 * i + 16 + 360, 1n, true);
  dv.setBigUint64(128 + 1_616 * i + 1_072 + 64, 50n + BigInt(i), true); });
two.membershipOffsets.forEach((o) => { image[o] = 4; image[o + 1] = 1; image[o + 2] = 0; for (let j = 0; j < 4; j += 1) image[o + 4 + 65 * j + 64] = j === 3 ? 1 : 0; });
const decoded = decodeMimirCompositeExecution(image);
assert.equal(decoded.active, true); assert.equal(decoded.converter, null);
assert.deepEqual(decoded.components.map((c) => [c.sourceConfigRevision, c.ringNewestSlot, c.membership.accounts[3]!.executable]), [[1n, 50n, true], [1n, 51n, true]]);
const corrupt = (fn: (x: Uint8Array) => void, re: RegExp) => { const x = Uint8Array.from(image); fn(x); throwsAbi(() => decodeMimirCompositeExecution(x), re); };
corrupt((x) => { x[0] = 0; }, /magic/); corrupt((x) => { x[8] = 2; }, /header/); corrupt((x) => { x[122] = 2; }, /header/); corrupt((x) => { x[125] = 1; }, /header/);
corrupt((x) => { x[12] = 0; }, /header/); corrupt((x) => { x[128 + 10] = 7; }, /descriptor/); corrupt((x) => { x[two.membershipOffsets[0]!] = 3; }, /membership/);
corrupt((x) => { x[two.membershipOffsets[0]! + 3] = 1; }, /membership/); corrupt((x) => { x[two.membershipOffsets[0]! + 68] = 2; }, /executable/);
throwsAbi(() => decodeMimirCompositeExecution(image.subarray(0, image.length - 1)), /header/);

// Tag-77 -> fused external vectors.
const ix77 = (adapter: readonly Address[], tail: readonly { address: Address; isWritable: boolean }[]) => ({ programAddress: PROGRAM, data: Uint8Array.of(77),
  accounts: [...keys.slice(40, 46).map((x, i) => ({ address: x, isSigner: i === 0, isWritable: i < 2 })), ...[...adapter.map((x) => ({ address: x, isWritable: false })), ...tail].map((x) => ({ ...x, isSigner: false }))] });
const sys = { address: MIMIR_BETA_SYSTEM_PROGRAM_ID, isWritable: false };
assert.deepEqual(mimirFusedExternalsFromTag77(ix77(keys.slice(50, 55), [sys]), true).externals, keys.slice(50, 54));
assert.deepEqual(mimirFusedExternalsFromTag77(ix77(keys.slice(50, 55), [sys])).externals, keys.slice(50, 55));
assert.deepEqual(mimirFusedExternalsFromTag77(ix77(keys.slice(50, 55), [sys, { address: keys[60]!, isWritable: true }, { address: keys[61]!, isWritable: false }, { address: keys[62]!, isWritable: false }])),
  { externals: [...keys.slice(50, 55), keys[61], keys[62]], temporalModule: keys[60] });
assert.deepEqual(mimirFusedExternalsFromTag77(ix77(keys.slice(50, 53), [{ address: keys[60]!, isWritable: true }, { address: keys[61]!, isWritable: false }, { address: keys[62]!, isWritable: false }, sys])).externals,
  [...keys.slice(50, 53), keys[61], keys[62]]);
// P2 exact-ELF bank (5a6d9ad7…, cells fused-phones-producer / fused-composite5-producer): the accepted CPMM component descriptor,
// and the measured PHONES (N3) / SDEFI1 (N5) execution lengths, are exactly what this SDK derives.
assert.equal(hex(encodeMimirFusedDescriptor(mimirCompositeExecutionLayout([cpmm()], []).descriptors[0]!)), "01000400000000000000060002000401");
assert.deepEqual([len(3, 0), len(5, 0)], [5_768, 9_528]);
const phonesHead = fromHex("4d494d49524345460100800088160000bd2ec4a4e849a804d8e8c796e0aa14fdc2dcc3447116ac08134d00ba4a125266626caa134a35f293f56b4aa56f652e2553f07daf32ab6dbb527b7ae882370748392d236eb09fbe46a5765813cf4e5f9b77483076eb501fb6d24d90bf02adea8c010000000000000003ff010000000000");
{
  const image = new Uint8Array(5_768); image.set(phonesHead);
  const three = mimirCompositeExecutionLayout([cpmm(), cpmm(), cpmm()], []);
  three.descriptors.forEach((d, i) => image.set(encodeMimirFusedDescriptor(d), 128 + 1_616 * i));
  three.membershipOffsets.forEach((o) => { image[o] = 4; image[o + 1] = 1; });
  const decoded = decodeMimirCompositeExecution(image);
  assert.deepEqual([decoded.exactLength, decoded.componentCount, decoded.converterSourceCount, decoded.status, decoded.bump, decoded.cfcRevision],
    [5_768, 3, 0, 1, 255, 1n]);
  assert.equal(hex(decoded.compositeFeedId), "bd2ec4a4e849a804d8e8c796e0aa14fdc2dcc3447116ac08134d00ba4a125266");
  assert.deepEqual(await deriveMimirCompositeExecutionAddress(PROGRAM, decoded.compositeFeedId), ["3ZsF6wtvSjV9fNTjMQzp8zx83ucu19vRoLevXTDuBVJ6", 255]);
}
console.log("compositeExecutionAbi1 ok");
