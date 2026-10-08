import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Address } from "@solana/kit";
import {
  mimirSortedJsonSha256, observeMimirAbi1Deployment, preflightColadaCreationV1, prepareMimirStandalonePublication, verifyMimirAbi1Capability,
  type ColadaBudgetCaseV1, type ColadaMimirBudgetContractV1, type MimirCapabilityManifestV1,
} from "../src/beta/abi1Release.js";
import {
  buildMimirFusedCompositeRefreshInstruction, buildMimirInitFusedCompositeClosure, deriveMimirFusedRecipe, mimirCompositeExecutionLayout,
  type MimirFusedRecipe,
} from "../src/beta/compositeExecution.js";
import { bytesAddress, hex, sha256 } from "../src/beta/bytes.js";
import type { MimirBetaInstruction } from "../src/beta/types.js";

const key = (n: number) => bytesAddress(Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? n & 255 : i === 1 ? n >> 8 : 7)));
const PROGRAM = "4kxKWPhWUZMj1x2D2BaCBW9BfeBZ6po4WagfzkUCsAt4" as Address;
const throwsCode = async (p: Promise<unknown>, re: RegExp) => assert.rejects(p, (e: Error) => re.test(e.message));
const elf = Uint8Array.from({ length: 64 }, (_, i) => i);
const elfSha = hex(await sha256(elf));
const cpmm = deriveMimirFusedRecipe({ role: "component", adapterType: 2, adapterVersion: 0, externalWidth: 4, minSlotGap: 1, accountsBindingVersion: 1 });

const manifestBase = (): MimirCapabilityManifestV1 => ({
  schema: "mimir-capability-manifest-v1", abi: "ABI-1", clusterGenesisHash: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG", programId: PROGRAM,
  programDataAddress: key(900), deploymentSlot: 1234, sourceCommit: "p2", elfSha256: elfSha, elfLength: elf.length, sdkVersion: "0.4.0-onetx.1",
  sdkTarballSha256: "0".repeat(64), appCommit: "app", indexerCommit: "c980c1d",
  tags: { classicSource: 77, classicAtomic: 82, classicMixed: 83, fusedComposite: 87, initFusedComposite: 88 },
  removedTags: [65, 66, 67, 68, 69, 70, 71, 72],
  state: { cfcLength: 656, cspLength: 720, classicSnapshotLength: 512, executionMagic: "MIMIRCEF", executionVersion: 1, executionSeed: "composite_execution",
    headerLength: 128, componentRowLength: 1616, converterFixedLength: 1824, converterSourceRowLength: 944, membershipRecordHeaderLength: 4,
    physicalIdentityLength: 65, maxBindingWidth: 8, transactionClosedInit: true, freshCfcSameTx: true, lazyInit: false },
  limits: { staticKeys: 64, targetMaxKeys: 54, bytes: 4096, outerInstructions: 64, cu: 1_400_000, reallocGrowth: 10_240 },
  recipes: [{ adapterType: 2, adapterVersion: 0, mode: 6, temporalKind: 0, externalWidth: 4, bindingWidth: 4, accountsBindingVersion: 1, bindingVariant: 0,
    clusterEnabled: true, exactElfCellId: "cpmm-spot-n2" }],
  coladaBudget: { schema: "colada-mimir-budget-v1", profileVersion: 1, sha256: "" },
  bank: { runnerSha256: "1".repeat(64), candidateElfSha256: elfSha, cells: [
    { id: "cpmm-spot-n2", fixtureSha256: "2".repeat(64), action: "publish", recipe: "cpmm-spot", sourceCount: 2, converter: false, keys: 20, bytes: 909,
      instructions: 1, signers: 1, freeKeys: 44, cuBefore: 151_075, cuAfter: 82_258, outputSha256: "3".repeat(64), status: "measured" },
    { id: "init-n2", fixtureSha256: "4".repeat(64), action: "init", recipe: "cpmm-spot", sourceCount: 2, converter: false, keys: 20, bytes: 1500,
      instructions: 3, signers: 1, freeKeys: 44, cuBefore: null, cuAfter: 60_000, outputSha256: "5".repeat(64), status: "measured" },
    { id: "modelled", fixtureSha256: "6".repeat(64), action: "publish", recipe: "dlmm", sourceCount: 5, converter: true, keys: 66, bytes: 0,
      instructions: 1, signers: 1, freeKeys: -2, cuBefore: null, cuAfter: 100_000, outputSha256: "7".repeat(64), status: "model" }] },
  frameGate: { toolchain: "platform-tools", passed: true, logSha256: "8".repeat(64) },
  review: { daybreakMaxReportSha256: "9".repeat(64), ponytailReportSha256: "a".repeat(64) },
});

// Colada contract fixture: wrapper action with explicit aliases and conservative placeholders.
const sym = (n: number, extra: ColadaBudgetCaseV1["instructions"][number]["metas"] = []) => ({ program: "wrapper", dataLength: 64, metas: [
  { role: "payer", signer: true, writable: true, alias: "payer" as const }, { role: "csp", signer: false, writable: false, alias: "csp" as const },
  { role: "cfc", signer: false, writable: false, alias: "cfc" as const }, { role: "registry", signer: false, writable: false, alias: "registry" as const },
  { role: "admin", signer: false, writable: false, alias: "admin" as const }, { role: "witness", signer: false, writable: false, alias: "witness" as const },
  { role: "matcher", signer: false, writable: false, executable: true },
  ...Array.from({ length: n }, (_, i) => ({ role: `colada-role-${i}`, signer: false, writable: i % 2 === 0 })), ...extra] });
const accepted = { cspFlags: [0], snapshotSources: [4], zeroFloor: false, pointSemantics: false };
const caseOf = (n: number, cu: number | null = 250_000): ColadaBudgetCaseV1 => ({ instructions: [sym(n)], cu, cuEvidence: "measured", accepted });
const contractOf = async (cases = { Activate: caseOf(12), Open: caseOf(20), CloseFull: caseOf(20, 300_000), Liquidate: caseOf(22) }) => {
  const body = { schema: "colada-mimir-budget-v1" as const, cluster_genesis_hash: manifestBase().clusterGenesisHash, wrapper_program_id: key(800),
    matcher_program_id: key(801), profile_version: 1, cases };
  const sha = await mimirSortedJsonSha256(body);
  return { contract: { ...body, contract_sha256: sha } as ColadaMimirBudgetContractV1, sha };
};

// Deployment observation from upgradeable-loader accounts.
const programAccount = new Uint8Array(36); new DataView(programAccount.buffer).setUint32(0, 2, true);
programAccount.set((await import("../src/beta/bytes.js")).addressBytes(key(900)), 4);
const pdAccount = new Uint8Array(45 + elf.length + 16); new DataView(pdAccount.buffer).setUint32(0, 3, true); new DataView(pdAccount.buffer).setBigUint64(4, 1234n, true);
pdAccount.set(elf, 45);
const accounts = new Map<string, Uint8Array>([[PROGRAM, programAccount], [key(900), pdAccount]]);
const observe = (elfLength = elf.length) => observeMimirAbi1Deployment({ programId: PROGRAM, elfLength, clusterGenesisHash: manifestBase().clusterGenesisHash,
  readAccount: async (a) => accounts.has(a) ? { owner: "BPFLoaderUpgradeab1e11111111111111111111111" as Address, data: accounts.get(a)! } : null });
const observed = await observe();
assert.deepEqual([observed.programDataAddress, observed.deploymentSlot, observed.elfSha256], [key(900), 1234, elfSha]);
await throwsCode(observe(elf.length - 1), /ELF length/);

const { contract, sha: contractSha } = await contractOf();
const manifest = { ...manifestBase(), coladaBudget: { ...manifestBase().coladaBudget, sha256: contractSha } };
const manifestSha = await mimirSortedJsonSha256(manifest);
const verify = (m: MimirCapabilityManifestV1 = manifest, extra: Partial<Parameters<typeof verifyMimirAbi1Capability>[0]> = {}) =>
  verifyMimirAbi1Capability({ manifest: m, expectedManifestSha256: extra.expectedManifestSha256 ?? (m === manifest ? manifestSha : ""), observed,
    coladaContractSha256: contractSha, recipes: [cpmm], ...extra });
const capability = await verify();
assert.equal(capability.manifestSha256, manifestSha);
// Every identity/frozen-field mismatch fails closed.
for (const [label, patch] of [
  ["genesis", { clusterGenesisHash: "x" }], ["program data", { programDataAddress: key(901) }], ["slot", { deploymentSlot: 1 }], ["elf", { elfSha256: "f".repeat(64) }],
  ["tags", { tags: { ...manifest.tags, fusedComposite: 65 } }], ["removed", { removedTags: [65, 66] }], ["state", { state: { ...manifest.state, lazyInit: true } }],
  ["limits", { limits: { ...manifest.limits, staticKeys: 65 } }], ["frame", { frameGate: { ...manifest.frameGate, passed: false } }],
  ["bank elf", { bank: { ...manifest.bank, candidateElfSha256: "e".repeat(64) } }],
  ["recipe cell", { recipes: [{ ...manifest.recipes[0]!, exactElfCellId: "modelled" }] }],
  ["recipe disabled", { recipes: [{ ...manifest.recipes[0]!, clusterEnabled: false }] }],
] as const) {
  const m = { ...manifest, ...patch } as MimirCapabilityManifestV1;
  await throwsCode(verify(m, { expectedManifestSha256: await mimirSortedJsonSha256(m) }), /capability mismatch/);
  void label;
}
await throwsCode(verify(manifest, { expectedManifestSha256: "0".repeat(64) }), /manifest hash/);
// Off localnet, every tag-87/88 producer requires this program's verified capability and measured recipe cells.
{
  const { assertMimirAbi1Capable } = await import("../src/beta/abi1Release.js");
  const dlmm = deriveMimirFusedRecipe({ role: "component", adapterType: 3, adapterVersion: 0, externalWidth: 6, minSlotGap: 1, accountsBindingVersion: 1 });
  assert.doesNotThrow(() => assertMimirAbi1Capable({ cluster: "localnet", programId: PROGRAM, recipes: [dlmm] }));
  assert.doesNotThrow(() => assertMimirAbi1Capable({ cluster: "devnet", programId: PROGRAM, capability, recipes: [cpmm] }));
  assert.throws(() => assertMimirAbi1Capable({ cluster: "devnet", programId: PROGRAM, recipes: [cpmm] }), /no verified capability/);
  assert.throws(() => assertMimirAbi1Capable({ cluster: "devnet", programId: key(5), capability, recipes: [cpmm] }), /no verified capability/);
  assert.throws(() => assertMimirAbi1Capable({ cluster: "devnet", programId: PROGRAM, capability, recipes: [dlmm] }), /recipe 3\/0\/mode0\/E6/);
}
await throwsCode(verify(manifest, { coladaContractSha256: "0".repeat(64) }), /Colada budget/);

// Exact Mimir producer: N2 CPMM tag 87, plus the tag-88 initializer for the same composite.
const layout = mimirCompositeExecutionLayout([cpmm, cpmm], []);
const feed = new Uint8Array(32).fill(5);
const roles = { payer: key(1), csp: key(2), cfc: key(3), registry: key(4), admin: key(5), witness: key(6) } as const;
const tag87 = (l = layout, recipes: MimirFusedRecipe[] = [cpmm, cpmm], converter: number[] = []) => buildMimirFusedCompositeRefreshInstruction({
  programId: PROGRAM, payer: roles.payer, compositeSnapshot: roles.csp, compositeConfig: roles.cfc, registry: roles.registry, adminConfig: roles.admin,
  feeVault: key(7), treasury: key(8), execution: key(9), layout: l,
  componentExternals: recipes.map((r, i) => Array.from({ length: r.externalWidth }, (_, j) => key(100 + i * 10 + j))),
  converterExternals: converter.map((w, i) => Array.from({ length: w }, (_, j) => key(300 + i * 10 + j))),
  request: { compositeFeedId: feed, expectedConfigRevision: 1n, previousSnapshotRevision: 4n, nextSnapshotRevision: 5n,
    componentSourceConfigRevisions: recipes.map(() => 1n), maxRefreshFeeLamports: 0n, componentRingNewestSlots: recipes.map(() => 0n),
    converterRingNewestSlots: converter.map(() => 0n) } });
const witness = (i: number) => ({ feedId: new Uint8Array(32).fill(i + 10), sourceIndex: 0, ringVersion: 1, minSlotGap: 1, expectedSourceConfigRevision: 1n,
  expectedSourceSetRevision: 1n, expectedPlanHash: new Uint8Array(32), sourceSetSiblings: [0, 1, 2].map(() => new Uint8Array(32)), accountsSiblings: [0, 1, 2].map(() => new Uint8Array(32)) });
const initializer = buildMimirInitFusedCompositeClosure({ programId: PROGRAM, payer: roles.payer, execution: key(9), compositeConfig: roles.cfc, registry: roles.registry,
  compositeFeedId: feed, layout, witnesses: [witness(0), witness(1)], components: [0, 1].map((i) => ({ sourceConfig: key(200 + i), feedConfig: key(210 + i),
    sourcingPlan: key(220 + i), externals: Array.from({ length: 4 }, (_, j) => key(100 + i * 10 + j)) })) });
const semantics = { cspFlags: 0, snapshotSource: 4, zeroFloor: false, pointSemantics: false, classicConversionRequired: false };
const admit = (over: Partial<Parameters<typeof preflightColadaCreationV1>[0]> = {}) => preflightColadaCreationV1({ capability, contract, pinnedContractSha256: contractSha,
  payer: roles.payer, mimirRoles: roles, producer: { instructions: [tag87()], cu: { cellId: "cpmm-spot-n2" } },
  initializer: { instructions: initializer, cu: { cellId: "init-n2" } },
  freshCreation: { instructions: initializer, cu: { cellId: "init-n2" }, temporalWarmupRequired: false }, semantics, ...over });

const ok = await admit();
assert.equal(ok.admitted, true); assert.equal(ok.rejection, null);
assert.deepEqual(ok.cases.map((c) => c.case), ["Activate", "Open", "CloseFull", "Liquidate"]);
assert.equal(ok.maxCase, "Liquidate");
assert.equal(ok.freeKeys, 64 - ok.keys); assert.equal(ok.headroomTargetMet, ok.keys <= 54);
assert.equal(ok.cases.find((c) => c.case === "CloseFull")!.cu, 82_258 + 300_000);
assert.equal(ok.initializerPacket!.cu, 60_000); assert.equal(ok.freshCreationAtomic, true); assert.equal(ok.temporalWarmupRequired, false);
assert.deepEqual([ok.manifestSha256, ok.contractSha256], [manifestSha, contractSha]);
// Aliases deduplicate against Mimir roles; undeclared roles stay distinct placeholders.
const producerKeys = new Set([roles.payer, PROGRAM, ...tag87().accounts.map((m) => m.address)]).size;
assert.equal(ok.cases[0]!.keys, producerKeys + 3 /* wrapper, matcher, witness SourceConfig */ + 12);
const known = await admit({ knownRoles: { "colada-role-0": key(100) } });
assert.equal(known.cases[0]!.keys, ok.cases[0]!.keys - 1, "a creation-fixed address may alias a producer key");
console.log("admission:", JSON.stringify({ maxCase: ok.maxCase, keys: ok.keys, freeKeys: ok.freeKeys, bytes: ok.bytes, cu: ok.cu,
  initializer: ok.initializerPacket, fresh: ok.freshCreationPacket }));

// Refusals: unknown CU (no cell, model cell, open contract case), CU overflow, semantics, classic conversion, point diagnosis.
assert.equal((await admit({ producer: { instructions: [tag87()], cu: null } })).rejection, "UNKNOWN_CU");
assert.equal((await admit({ producer: { instructions: [tag87()], cu: { cellId: "modelled" } } })).rejection, "UNKNOWN_CU");
assert.equal((await admit({ initializer: { instructions: initializer, cu: null } })).rejection, "UNKNOWN_CU");
{
  const { contract: c2, sha } = await contractOf({ Activate: { ...caseOf(12), cuEvidence: "open" }, Open: caseOf(20), CloseFull: caseOf(20), Liquidate: caseOf(22) });
  const m2 = { ...manifest, coladaBudget: { ...manifest.coladaBudget, sha256: sha } };
  const cap2 = await verifyMimirAbi1Capability({ manifest: m2, expectedManifestSha256: await mimirSortedJsonSha256(m2), observed, coladaContractSha256: sha });
  assert.equal((await admit({ capability: cap2, contract: c2, pinnedContractSha256: sha })).rejection, "UNKNOWN_CU");
}
assert.equal((await admit({ producer: { instructions: [tag87()], cu: { simulatedUnits: 1_100_001 } } })).rejection, "TRANSPORT_CU");
assert.equal((await admit({ producer: { instructions: [tag87()], cu: { simulatedUnits: 1_100_000 } } })).rejection, null, "exactly 1.4M CU admits");
assert.equal((await admit({ semantics: { ...semantics, cspFlags: 1 } })).rejection, "UNSUPPORTED_CSP_SEMANTICS");
assert.equal((await admit({ semantics: { ...semantics, zeroFloor: true } })).rejection, "UNSUPPORTED_CSP_SEMANTICS");
const point = await admit({ semantics: { ...semantics, pointSemantics: true } });
assert.equal(point.rejection, "UNSUPPORTED_CSP_SEMANTICS", "current Colada profile rejects point semantics");
const classic = await admit({ semantics: { ...semantics, classicConversionRequired: true } });
assert.equal(classic.rejection, "CLASSIC_CONVERTER_UNAVAILABLE_ABI1");
// WIF/SOL-shaped classic point feed: the truthful causes, never a key-count claim when the packet fits.
const wif = await admit({ semantics: { ...semantics, pointSemantics: true, classicConversionRequired: true, pointGenerationAdmitted: false, pointReadonlyMetadataConflict: true } });
assert.deepEqual(wif.reasons.slice(0, 3), ["CLASSIC_CONVERTER_UNAVAILABLE_ABI1", "POINT_GENERATION_ADMISSION_FAILS_CLOSED", "POINT_READONLY_METADATA_CONFLICTS_WITH_ACTIVATION_WRITES"]);
assert.ok(!wif.reasons.includes("TRANSPORT_KEYS"));
await throwsCode(admit({ pinnedContractSha256: "0".repeat(64) }), /Colada budget contract/);

// Limit boundaries on real compiled packets: 64/65 keys, 4,096/4,097 bytes, 64/65 instructions.
const withCase = async (activate: ColadaBudgetCaseV1) => {
  const { contract: c, sha } = await contractOf({ Activate: activate, Open: caseOf(1), CloseFull: caseOf(1), Liquidate: caseOf(1) });
  const m = { ...manifest, coladaBudget: { ...manifest.coladaBudget, sha256: sha } };
  const cap = await verifyMimirAbi1Capability({ manifest: m, expectedManifestSha256: await mimirSortedJsonSha256(m), observed, coladaContractSha256: sha });
  return (await admit({ capability: cap, contract: c, pinnedContractSha256: sha })).cases[0]!;
};
const base = await withCase(caseOf(0));
const at64 = await withCase(caseOf(64 - base.keys));
assert.deepEqual([at64.keys, at64.freeKeys, at64.rejection, at64.headroomTargetMet], [64, 0, null, false]);
assert.deepEqual([(await withCase(caseOf(65 - base.keys))).rejection, (await withCase(caseOf(65 - base.keys))).keys], ["TRANSPORT_KEYS", 65]);
const at54 = await withCase(caseOf(54 - base.keys));
assert.deepEqual([at54.keys, at54.headroomTargetMet], [54, true]);
const sized = (dataLength: number): ColadaBudgetCaseV1 => ({ ...caseOf(0), instructions: [{ ...sym(0), dataLength }] });
const probe = await withCase(sized(64));
const exact = await withCase(sized(64 + 4_096 - probe.bytes!));
assert.deepEqual([exact.bytes, exact.rejection], [4_096, null]);
assert.equal((await withCase(sized(64 + 4_097 - probe.bytes!))).rejection, "TRANSPORT_BYTES");
const many = (n: number): ColadaBudgetCaseV1 => ({ ...caseOf(0), instructions: Array.from({ length: n }, () => ({ program: "wrapper", dataLength: 0, metas: [] })) });
assert.deepEqual([(await withCase(many(63))).instructions, (await withCase(many(63))).rejection], [64, null]);
assert.equal((await withCase(many(64))).rejection, "TRANSPORT_INSTRUCTIONS");

// Temporal fresh creation reports warm-up, never atomic-ready; an unfitting temporal create packet refuses.
const temporal = await admit({ freshCreation: { instructions: initializer, cu: { cellId: "init-n2" }, temporalWarmupRequired: true } });
assert.deepEqual([temporal.freshCreationAtomic, temporal.temporalWarmupRequired, temporal.admitted], [false, true, true]);
const bloated = [...initializer, ...Array.from({ length: 63 }, (_, i) => ({ programAddress: PROGRAM, accounts: [], data: new Uint8Array(i & 1) }))];
assert.equal((await admit({ freshCreation: { instructions: bloated, cu: { cellId: "init-n2" }, temporalWarmupRequired: true } })).rejection, "TEMPORAL_PACKET_DOES_NOT_FIT");
assert.equal((await admit({ freshCreation: { instructions: bloated, cu: { cellId: "init-n2" }, temporalWarmupRequired: false } })).rejection, "TRANSPORT_INSTRUCTIONS");

// Physical counterexamples (§11): five routeable DLMM-v0 + five-source native-DLMM converter; five routeable CLMM-v0 + mono native DLMM.
{
  const dlmm = deriveMimirFusedRecipe({ role: "component", adapterType: 3, adapterVersion: 0, externalWidth: 6, minSlotGap: 1, accountsBindingVersion: 1 });
  const native = deriveMimirFusedRecipe({ role: "converter", adapterType: 3, adapterVersion: 0, externalWidth: 9, minSlotGap: 1, accountsBindingVersion: 1 });
  const clmm = deriveMimirFusedRecipe({ role: "component", adapterType: 1, adapterVersion: 0, externalWidth: 7, minSlotGap: 1, accountsBindingVersion: 1 });
  const dl = mimirCompositeExecutionLayout(Array(5).fill(dlmm), Array(5).fill(native));
  const fused = buildMimirFusedCompositeRefreshInstruction({ ...{ programId: PROGRAM, payer: roles.payer, compositeSnapshot: roles.csp, compositeConfig: roles.cfc,
    registry: roles.registry, adminConfig: roles.admin, feeVault: key(7), treasury: key(8), execution: key(9) }, layout: dl,
    componentExternals: Array.from({ length: 5 }, (_, i) => Array.from({ length: 6 }, (_, j) => key(1000 + i * 10 + j))),
    converterExternals: Array.from({ length: 5 }, (_, i) => Array.from({ length: 9 }, (_, j) => key(2000 + i * 10 + j))),
    request: { compositeFeedId: feed, expectedConfigRevision: 1n, previousSnapshotRevision: 0n, nextSnapshotRevision: 1n, componentSourceConfigRevisions: [1n, 1n, 1n, 1n, 1n],
      maxRefreshFeeLamports: 0n, componentRingNewestSlots: [0n, 0n, 0n, 0n, 0n], converterRingNewestSlots: [0n, 0n, 0n, 0n, 0n] } });
  assert.equal(fused.accounts.length - 9, 75, "67+ external keys alone");
  assert.equal((await admit({ producer: { instructions: [fused], cu: { simulatedUnits: 100_000 } } })).rejection, "TRANSPORT_KEYS");
  const cl = tag87(mimirCompositeExecutionLayout(Array(5).fill(clmm), [native]), Array(5).fill(clmm), [9]);
  const clAdmission = await admit({ producer: { instructions: [cl], cu: { simulatedUnits: 100_000 } } });
  assert.equal(clAdmission.rejection, "TRANSPORT_KEYS");
  assert.ok(clAdmission.keys > 64);
}

// D3: direct flattened publication, one compile + one simulation; never the consumer planner; mainnet disabled.
{
  const group = { updates: [{ instructions: [{ programAddress: PROGRAM, accounts: [{ address: roles.payer, isSigner: true, isWritable: true }], data: Uint8Array.of(77) }] }],
    publish: { instructions: [tag87()] }, check: { account: roles.csp, kind: "composite-csp", slotOffset: 112, revisionOffset: 96, statusOffset: 104,
      expectedStatus: 0, validUntilSlotOffset: 120, config: roles.cfc } } as never;
  let builds = 0; let sims = 0;
  const args = { programId: PROGRAM, payer: roles.payer, cluster: "devnet" as const, target: { kind: "composite", compositeConfig: roles.cfc } as const,
    buildRefreshGroup: async () => { builds += 1; return group; }, recentBlockhash: { blockhash: "11111111111111111111111111111111", lastValidBlockHeight: 9n },
    capability, simulate: async () => { sims += 1; return { err: null, unitsConsumed: 82_258n }; } };
  const published = await prepareMimirStandalonePublication(args);
  assert.deepEqual([builds, sims, published.unitsConsumed], [1, 1, 82_258n]);
  assert.deepEqual(published.transaction.instructions.map((i: MimirBetaInstruction) => i.data[0]), [77, 87]);
  await throwsCode(prepareMimirStandalonePublication({ ...args, cluster: "mainnet-beta" }), /disabled on mainnet/);
  await throwsCode(prepareMimirStandalonePublication({ ...args, capability: undefined }), /capability/);
  await throwsCode(prepareMimirStandalonePublication({ ...args, simulate: async () => ({ err: { InstructionError: [0, { Custom: 92 }] } }) }), /SIMULATION_FAILED/);
  const source = readFileSync(new URL("../src/beta/abi1Release.ts", import.meta.url), "utf8");
  assert.ok(!/planMimirRefresh|assessMimirRefresh/.test(source), "D3 never calls the consumer planner with an empty consumer");
}
// D0: recognized ComputeBudget directives become TxV1 config before hashing/caps; exact key/instruction/byte delta.
{
  const { compileMimirBetaTransactionV1 } = await import("../src/beta/transactionV1.js");
  const CB = "ComputeBudget111111111111111111111111111111" as Address;
  const body = { programAddress: PROGRAM, accounts: [{ address: roles.payer, isSigner: true, isWritable: true }], data: Uint8Array.of(1) };
  const compile = (instructions: MimirBetaInstruction[], priorityFeeLamports?: bigint) => compileMimirBetaTransactionV1({ feePayer: roles.payer,
    recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0n, instructions, ...(priorityFeeLamports !== undefined ? { priorityFeeLamports } : {}) });
  const limit = { programAddress: CB, accounts: [], data: Uint8Array.of(2, 0x80, 0x5b, 0x15, 0) };
  const price = { programAddress: CB, accounts: [], data: Uint8Array.of(3, 0x40, 0x42, 0x0f, 0, 0, 0, 0, 0) }; // 1,000,000 µlamports/CU
  const hoisted = await compile([limit, price, body]);
  const explicit = await compile([body], 1_400_000n);
  assert.deepEqual(hoisted.serializedMessage, explicit.serializedMessage, "directives equal the explicit TxV1 config");
  assert.deepEqual([hoisted.packet.accountCount, hoisted.packet.instructionCount, hoisted.config.priorityFeeLamports], [2, 1, 1_400_000n]);
  const plain = await compile([body]);
  assert.deepEqual([plain.packet.accountCount, plain.packet.serializedTransactionBytes], [hoisted.packet.accountCount, hoisted.packet.serializedTransactionBytes]);
  await throwsCode(compile([{ ...limit, data: Uint8Array.of(2, 0xc1, 0x5c, 0x15, 0) }, body]), /exceeds the Transaction v1 config/);
  await throwsCode(compile([{ programAddress: CB, accounts: [], data: Uint8Array.of(1, 0, 0, 1, 0) }, body]), /unrecognized ComputeBudget/);
  await throwsCode(compile([{ ...price, accounts: [{ address: roles.payer, isSigner: false, isWritable: false }] }, body]), /carries accounts/);
  await throwsCode(compile([limit]), /no instructions/);
}
console.log("abi1Release ok");
