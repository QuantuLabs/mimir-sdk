import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Address } from "@solana/kit";
import {
  mimirInstructionsSha256, mimirSortedJsonSha256, observeMimirAbi1Deployment, preflightColadaCreationV1, prepareMimirStandalonePublication, verifyMimirAbi1Capability,
  type ColadaBudgetPayloadV1, type ColadaMimirBudgetContractV1, type MimirCapabilityManifestV1,
} from "../src/beta/abi1Release.js";
import {
  buildMimirFusedCompositeRefreshInstruction, buildMimirInitFusedCompositeClosure, deriveMimirFusedRecipe, mimirCompositeExecutionLayout,
  type MimirFusedRecipe,
} from "../src/beta/compositeExecution.js";
import { bytesAddress, fromHex, hex, sha256 } from "../src/beta/bytes.js";
import type { MimirBetaInstruction } from "../src/beta/types.js";

const key = (n: number) => bytesAddress(Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? n & 255 : i === 1 ? n >> 8 : 7)));
const PROGRAM = "4kxKWPhWUZMj1x2D2BaCBW9BfeBZ6po4WagfzkUCsAt4" as Address;
const throwsCode = async (p: Promise<unknown>, re: RegExp) => assert.rejects(p, (e: Error) => re.test(e.message));
// The frozen devnet ELF (program 1fdb497, pinned build): every capability/cell below is about these exact bytes.
const elf = Uint8Array.from(readFileSync(new URL("./fixtures/abi1/mimir_oracle-devnet-f3d8e5f4.so", import.meta.url)));
const elfSha = hex(await sha256(elf));
assert.deepEqual([elfSha, elf.length], ["f3d8e5f4a26100b2c54800a560c9174426fa56d7196ef713cb4e4f851f76839e", 1_503_720]);
const FROZEN_SOURCE_COMMIT = "1fdb4970eccb27516d3fd6d83b5588d7074dc052";
// bank-r3 fused-phones-onetx-open on that ELF: tag-88 BEGIN+SEAL for PHONES (N3 CPMM), 97,048 CU; census is the SDK TxV1 compile.
const phonesInit = JSON.parse(readFileSync(new URL("./fixtures/abi1/phones-init-packet.json", import.meta.url), "utf8")) as
  { payer: Address; instructions: { programAddress: Address; accounts: MimirBetaInstruction["accounts"]; dataHex: string }[] };
const phonesInitIxs: MimirBetaInstruction[] = phonesInit.instructions.map((ix) => ({ ...ix, data: fromHex(ix.dataHex) }));
const cpmm = deriveMimirFusedRecipe({ role: "component", adapterType: 2, adapterVersion: 0, externalWidth: 4, minSlotGap: 1, accountsBindingVersion: 1 });

const PHONES_INIT_FIXTURE_SHA = hex(await sha256(readFileSync(new URL("./fixtures/abi1/phones-init-packet.json", import.meta.url))));
const PHONES_POST_SEAL_SHA = "78548c87153660f8c54ce2fad0c21e0b9e5177e44d8b0fc21b12b986ae659643";
const PHONES_INIT_IXS_SHA = await mimirInstructionsSha256(phonesInitIxs);
assert.equal(PHONES_INIT_IXS_SHA, "dd07398a7b829bf7d5c738e3419381f8d28e58d680a9b3c8063d35c474205d42");
const manifestBase = (): MimirCapabilityManifestV1 => ({
  schema: "mimir-capability-manifest-v1", abi: "ABI-1", clusterGenesisHash: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG", programId: PROGRAM,
  programDataAddress: key(900), deploymentSlot: 1234, sourceCommit: FROZEN_SOURCE_COMMIT, elfSha256: elfSha, elfLength: elf.length, sdkVersion: "0.4.0-onetx.1",
  sdkTarballSha256: "0".repeat(64), appCommit: "app", indexerCommit: "c980c1d",
  tags: { classicSource: 77, classicAtomic: 82, classicMixed: 83, fusedComposite: 87, initFusedComposite: 88 },
  removedTags: [65, 66, 67, 68, 69, 70, 71, 72],
  state: { cfcLength: 656, cspLength: 720, classicSnapshotLength: 512, executionMagic: "MIMIRCEF", executionVersion: 1, executionSeed: "composite_execution",
    headerLength: 128, componentRowLength: 1616, converterFixedLength: 1824, converterSourceRowLength: 944, membershipRecordHeaderLength: 4,
    physicalIdentityLength: 65, maxBindingWidth: 8, transactionClosedInit: true, freshCfcSameTx: true, lazyInit: false },
  limits: { staticKeys: 64, targetMaxKeys: 54, bytes: 4096, outerInstructions: 64, cu: 1_400_000, reallocGrowth: 10_240 },
  recipes: [{ adapterType: 2, adapterVersion: 0, mode: 6, temporalKind: 0, externalWidth: 4, bindingWidth: 4, accountsBindingVersion: 1, bindingVariant: 0,
    clusterEnabled: true, exactElfCellId: "fused-phones-init" }],
  coladaBudget: { schema: "colada-mimir-budget-v1", profileVersion: 1, sha256: "" },
  bank: { runnerSha256: "1".repeat(64), candidateElfSha256: elfSha, cells: [
    { id: "fused-phones-init", fixtureSha256: PHONES_INIT_FIXTURE_SHA, action: "init", recipe: "cpmm-spot", sourceCount: 3, converter: false,
      keys: 26, bytes: 1_973, instructions: 2, signers: 1, freeKeys: 38, cuBefore: null, cuAfter: 97_048, outputSha256: PHONES_POST_SEAL_SHA,
      status: "measured", instructionsSha256: PHONES_INIT_IXS_SHA },
    // Unmeasured shapes stay OPEN; this one only exercises the refusal of a non-measured cell.
    { id: "modelled", fixtureSha256: "6".repeat(64), action: "publish", recipe: "dlmm", sourceCount: 5, converter: true, keys: 66, bytes: 0,
      instructions: 1, signers: 1, freeKeys: -2, cuBefore: null, cuAfter: 100_000, outputSha256: "7".repeat(64), status: "model", instructionsSha256: "d".repeat(64) }] },
  frameGate: { toolchain: "platform-tools", passed: true, logSha256: "8".repeat(64) },
  review: { daybreakMaxReportSha256: "9".repeat(64), ponytailReportSha256: "a".repeat(64) },
});

// Colada's published, hash-pinned colada-mimir-budget-v1 contract (bytes copied verbatim from the Colada SDK lane).
const PUBLISHED_PAYLOAD = JSON.parse(readFileSync(new URL("./fixtures/colada-mimir-budget-v1.json", import.meta.url), "utf8")) as ColadaBudgetPayloadV1;
const PUBLISHED_SHA = "b28cf91ce6460070ef942c13a5b4c1b71cf7427341fc2dfc6458d9faf4ef22f9";
const contractOf = async (payload: ColadaBudgetPayloadV1 = PUBLISHED_PAYLOAD) => {
  const sha = await mimirSortedJsonSha256(payload);
  return { contract: { contract_sha256: sha, payload } as ColadaMimirBudgetContractV1, sha };
};
/** Same contract with every case CU marked measured (a future bank cell), optionally with extra case metas/instructions. */
const measuredPayload = (patch: (c: ColadaBudgetPayloadV1["cases"][number]) => ColadaBudgetPayloadV1["cases"][number] = (c) => c) =>
  ({ ...PUBLISHED_PAYLOAD, cases: PUBLISHED_PAYLOAD.cases.map((c) => patch({ ...c, cu: { bound: c.name === "CloseFull" ? 300_000 : 250_000,
    status: "measured" as const, evidence: "test" } })) }) as ColadaBudgetPayloadV1;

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
await throwsCode(observe(elf.length - 1 - [...elf].reverse().findIndex((b) => b !== 0)), /ELF length/);

const { contract: published, sha: publishedSha } = await contractOf();
assert.equal(publishedSha, PUBLISHED_SHA, "sorted-key compact JSON hashing reproduces Colada's contract_sha256");
const { contract, sha: contractSha } = await contractOf(measuredPayload());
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
type AdmitArgs = Parameters<typeof preflightColadaCreationV1>[0];
/** Exact-packet evidence: `{ units }` is a successful simulation receipt over the built instructions; `{ cellId }` a manifest cell. */
type Evidence = { units: number; sha?: string; err?: unknown } | { cellId: string } | null;
const evidence = async (instructions: readonly MimirBetaInstruction[], cu: Evidence) => cu === null ? null : "cellId" in cu ? cu
  : { simulation: { instructionsSha256: cu.sha ?? await mimirInstructionsSha256(instructions), unitsConsumed: cu.units, err: (cu.err ?? null) as null } };
const producerFor = (cu: Evidence = { units: 82_258 },
  build: (payer: Address) => MimirBetaInstruction = (payer) => ({ ...tag87(), accounts: tag87().accounts.map((m, i) => i === 0 ? { ...m, address: payer } : m) })) =>
  async (payer: Address) => ({ instructions: [build(payer)], cu: await evidence([build(payer)], cu) });
const packet = async (instructions: readonly MimirBetaInstruction[], units = 60_000) => ({ payer: roles.payer, instructions, cu: await evidence(instructions, { units }) });
const capFor = async (sha: string) => {
  const m = { ...manifest, coladaBudget: { ...manifest.coladaBudget, sha256: sha } };
  return verifyMimirAbi1Capability({ manifest: m, expectedManifestSha256: await mimirSortedJsonSha256(m), observed, coladaContractSha256: sha });
};
const mimirRoles = { CSP: roles.csp, CFC: roles.cfc, Registry: roles.registry, Admin: roles.admin, witness: roles.witness };
const admit = async (over: Partial<AdmitArgs> = {}) => preflightColadaCreationV1({ capability, contract, pinnedContractSha256: contractSha, mimirRoles,
  conditions: [], producer: producerFor(), initializer: await packet(initializer),
  freshCreation: { ...await packet(initializer), temporalWarmupRequired: false }, semantics, ...over });

// Today's published contract: every Colada case CU is open, so creation is truthfully refused (no inferred CU), with exact censuses.
{
  const cap = await capFor(publishedSha);
  const today = await preflightColadaCreationV1({ capability: cap, contract: published, pinnedContractSha256: PUBLISHED_SHA, mimirRoles,
    conditions: ["composite_converter"], producer: producerFor(), semantics });
  assert.equal(today.admitted, false); assert.equal(today.rejection, "UNKNOWN_CU");
  assert.ok(today.cases.every((c) => c.rejection === "UNKNOWN_CU" && c.bytes !== null && c.keys <= 64));
  console.log("published-contract census (N2 CPMM tag87):", JSON.stringify(today.cases.map(({ case: name, keys, freeKeys, bytes, instructions, signatures }) =>
    ({ name, keys, freeKeys, bytes, instructions, signatures }))));
}

const ok = await admit();
assert.equal(ok.admitted, true); assert.equal(ok.rejection, null);
assert.deepEqual(ok.cases.map((c) => c.case), ["Activate", "Open", "CloseFull", "Liquidate"]);
assert.equal(ok.freeKeys, 64 - ok.keys); assert.equal(ok.headroomTargetMet, ok.keys <= 54);
assert.equal(ok.cases.find((c) => c.case === "CloseFull")!.cu, 82_258 + 300_000);
assert.equal(ok.initializerPacket!.cu, 60_000); assert.equal(ok.freshCreationAtomic, true); assert.equal(ok.temporalWarmupRequired, false);
assert.deepEqual([ok.manifestSha256, ok.contractSha256], [manifestSha, contractSha]);
assert.equal(ok.maxCase, ok.cases.reduce((a, b) => (b.keys > a.keys || b.keys === a.keys && (b.bytes ?? 0) > (a.bytes ?? 0) ? b : a)).case);
console.log("admission:", JSON.stringify({ maxCase: ok.maxCase, keys: ok.keys, freeKeys: ok.freeKeys, bytes: ok.bytes, cu: ok.cu,
  initializer: ok.initializerPacket, fresh: ok.freshCreationPacket }));
// Placement, payer alias, Colada placeholders, and conditions follow the contract exactly.
{
  const { coladaMimirBudgetPlaceholderV1 } = await import("../src/beta/abi1Release.js");
  const seen: Address[] = [];
  const liq = await admit({ producer: (payer) => { seen.push(payer); return producerFor()(payer); } });
  const sessionSigner = await coladaMimirBudgetPlaceholderV1("colada.session_signer");
  assert.equal(seen[1], sessionSigner, "Open is paid by the contract's per-case payer role");
  assert.equal(bytesAddress(await sha256(new TextEncoder().encode("colada-mimir-budget-v1|colada.market"))), await coladaMimirBudgetPlaceholderV1("colada.market"));
  const known = await admit({ knownRoles: { "colada.market": key(100) } });
  assert.equal(known.cases[1]!.keys, liq.cases[1]!.keys - 1, "a creation-fixed address deduplicates with a producer key; unknown roles stay distinct");
  const withConditions = await admit({ conditions: ["composite_converter", "collateral_leg", "creator_fee_tail"] });
  assert.ok(withConditions.cases[1]!.keys > ok.cases[1]!.keys, "conditional metas are instantiated only when active");
  await assert.rejects(admit({ conditions: ["collateral_leg", "collateral_leg"] }), /condition/);
}

// Refusals: unknown CU (no cell, model cell, open contract case), CU overflow, semantics, classic conversion, point diagnosis.
assert.equal((await admit({ producer: producerFor(null) })).rejection, "UNKNOWN_CU");
assert.equal((await admit({ producer: producerFor({ cellId: "modelled" }) })).rejection, "UNKNOWN_CU");
assert.equal((await admit({ initializer: { payer: roles.payer, instructions: initializer, cu: null } })).rejection, "UNKNOWN_CU");
// Evidence is bound to the exact packet: a receipt over other bytes, a failed simulation, or a non-matching cell is UNKNOWN_CU.
assert.equal((await admit({ producer: producerFor({ units: 82_258, sha: "e".repeat(64) }) })).rejection, "UNKNOWN_CU");
assert.equal((await admit({ producer: producerFor({ units: 82_258, err: { InstructionError: [0, { Custom: 1 }] } }) })).rejection, "UNKNOWN_CU");
assert.equal((await admit({ producer: producerFor({ cellId: "fused-phones-init" }) })).rejection, "UNKNOWN_CU", "an init cell is not publish evidence");
// The frozen-ELF init cell admits exactly its own measured packet; any differing field is UNKNOWN_CU.
{
  const withCell = async (patch: Partial<MimirCapabilityManifestV1["bank"]["cells"][number]> = {}, instructions = phonesInitIxs) => {
    const m = { ...manifest, bank: { ...manifest.bank, cells: manifest.bank.cells.map((c) => c.id === "fused-phones-init" ? { ...c, ...patch } : c) } };
    const cap = await verifyMimirAbi1Capability({ manifest: m, expectedManifestSha256: await mimirSortedJsonSha256(m), observed, coladaContractSha256: contractSha,
      recipes: patch.status ? [] : [cpmm] });
    return (await admit({ capability: cap, initializer: { payer: phonesInit.payer, instructions, cu: { cellId: "fused-phones-init" } } })).initializerPacket!;
  };
  const exact = await withCell();
  assert.deepEqual([exact.cu, exact.rejection, exact.keys, exact.bytes, exact.instructions], [97_048, null, 26, 1_973, 2]);
  for (const bad of [{ action: "publish" }, { instructionsSha256: "f".repeat(64) }, { keys: 27 }, { bytes: 1_965 }, { status: "model" as const }]) {
    assert.equal((await withCell(bad)).rejection, "UNKNOWN_CU");
  }
  assert.equal((await withCell({}, [phonesInitIxs[0]!, { ...phonesInitIxs[1]!, data: Uint8Array.of(...phonesInitIxs[1]!.data.subarray(0, -1), 0) }])).rejection, "UNKNOWN_CU");
}
{
  const { contract: c2, sha } = await contractOf(measuredPayload((c) => c.name === "Activate" ? { ...c, cu: { ...c.cu, status: "open" } } : c));
  assert.equal((await admit({ capability: await capFor(sha), contract: c2, pinnedContractSha256: sha })).rejection, "UNKNOWN_CU");
}
assert.equal((await admit({ producer: producerFor({ units: 1_100_001 }) })).rejection, "TRANSPORT_CU");
assert.equal((await admit({ producer: producerFor({ units: 1_100_000 }) })).rejection, null, "exactly 1.4M CU admits");
assert.equal((await admit({ semantics: { ...semantics, cspFlags: 1 } })).rejection, "UNSUPPORTED_CSP_SEMANTICS");
assert.equal((await admit({ semantics: { ...semantics, zeroFloor: true } })).rejection, "UNSUPPORTED_CSP_SEMANTICS");
assert.equal((await admit({ semantics: { ...semantics, snapshotSource: 7 } })).rejection, "UNSUPPORTED_CSP_SEMANTICS");
assert.equal((await admit({ semantics: { ...semantics, pointSemantics: true } })).rejection, "UNSUPPORTED_CSP_SEMANTICS",
  "the current Colada profile rejects point semantics");
assert.equal((await admit({ semantics: { ...semantics, classicConversionRequired: true } })).rejection, "CLASSIC_CONVERTER_UNAVAILABLE_ABI1");
// WIF/SOL-shaped classic point feed: the truthful causes, never a key-count claim when the packet fits.
const wif = await admit({ semantics: { ...semantics, pointSemantics: true, classicConversionRequired: true, pointGenerationAdmitted: false, pointReadonlyMetadataConflict: true } });
assert.deepEqual(wif.reasons.slice(0, 3), ["CLASSIC_CONVERTER_UNAVAILABLE_ABI1", "POINT_GENERATION_ADMISSION_FAILS_CLOSED", "POINT_READONLY_METADATA_CONFLICTS_WITH_ACTIVATION_WRITES"]);
assert.ok(!wif.reasons.includes("TRANSPORT_KEYS"));
await throwsCode(admit({ pinnedContractSha256: PUBLISHED_SHA }), /Colada budget contract/);
await throwsCode(admit({ contract: { ...contract, contract_sha256: PUBLISHED_SHA } }), /Colada budget contract/);
await throwsCode(admit({ capability: await capFor(publishedSha) }), /Colada contract is not the manifest/);

// Limit boundaries on real compiled packets: 64/65 keys, 4,096/4,097 bytes, 64/65 instructions (Activate grown with distinct roles).
const withActivate = async (grow: (ix: ColadaBudgetPayloadV1["cases"][number]["instructions"][number]) => ColadaBudgetPayloadV1["cases"][number]["instructions"][number],
  extra = 0) => {
  const { contract: c, sha } = await contractOf(measuredPayload((spec) => spec.name !== "Activate" ? spec : { ...spec, instructions: [
    ...spec.instructions.map(grow), ...Array.from({ length: extra }, (_, i) => ({ ...spec.instructions[0]!, name: `pad-${i}`, data_length: 4, metas: [] }))] }));
  return (await admit({ capability: await capFor(sha), contract: c, pinnedContractSha256: sha })).cases[0]!;
};
const addRoles = (n: number) => (ix: ColadaBudgetPayloadV1["cases"][number]["instructions"][number]) => ({ ...ix,
  metas: [...ix.metas, ...Array.from({ length: n }, (_, i) => ({ role: `test.extra_${i}`, signer: false, writable: false, executable: false }))] });
const base = await withActivate((ix) => ix);
const at64 = await withActivate(addRoles(64 - base.keys));
assert.deepEqual([at64.keys, at64.freeKeys, at64.rejection, at64.headroomTargetMet], [64, 0, null, false]);
const at65 = await withActivate(addRoles(65 - base.keys));
assert.deepEqual([at65.rejection, at65.keys], ["TRANSPORT_KEYS", 65]);
assert.deepEqual([(await withActivate(addRoles(54 - base.keys))).headroomTargetMet, (await withActivate(addRoles(55 - base.keys))).headroomTargetMet], [true, false]);
const sized = (delta: number) => (ix: ColadaBudgetPayloadV1["cases"][number]["instructions"][number]) => ({ ...ix, data_length: ix.data_length + delta });
const exact = await withActivate(sized(4_096 - base.bytes!));
assert.deepEqual([exact.bytes, exact.rejection], [4_096, null]);
assert.equal((await withActivate(sized(4_097 - base.bytes!))).rejection, "TRANSPORT_BYTES");
assert.deepEqual([(await withActivate((ix) => ix, 64 - base.instructions)).instructions, (await withActivate((ix) => ix, 64 - base.instructions)).rejection], [64, null]);
assert.equal((await withActivate((ix) => ix, 65 - base.instructions)).rejection, "TRANSPORT_INSTRUCTIONS");

// Temporal fresh creation reports warm-up, never atomic-ready; an unfitting temporal create packet refuses.
const temporal = await admit({ freshCreation: { ...await packet(initializer), temporalWarmupRequired: true } });
assert.deepEqual([temporal.freshCreationAtomic, temporal.temporalWarmupRequired, temporal.admitted], [false, true, true]);
const bloated = [...initializer, ...Array.from({ length: 63 }, (_, i) => ({ programAddress: PROGRAM, accounts: [], data: new Uint8Array(i & 1) }))];
assert.equal((await admit({ freshCreation: { ...await packet(bloated), temporalWarmupRequired: true } })).rejection, "TEMPORAL_PACKET_DOES_NOT_FIT");
assert.equal((await admit({ freshCreation: { ...await packet(bloated), temporalWarmupRequired: false } })).rejection, "TRANSPORT_INSTRUCTIONS");

// Physical counterexamples (§11): five routeable DLMM-v0 + five-source native-DLMM converter; five routeable CLMM-v0 + mono native DLMM.
{
  const dlmm = deriveMimirFusedRecipe({ role: "component", adapterType: 3, adapterVersion: 0, externalWidth: 6, minSlotGap: 1, accountsBindingVersion: 1 });
  const native = deriveMimirFusedRecipe({ role: "converter", adapterType: 3, adapterVersion: 0, externalWidth: 9, minSlotGap: 1, accountsBindingVersion: 1 });
  const clmm = deriveMimirFusedRecipe({ role: "component", adapterType: 1, adapterVersion: 0, externalWidth: 7, minSlotGap: 1, accountsBindingVersion: 1 });
  const dl = tag87(mimirCompositeExecutionLayout(Array(5).fill(dlmm), Array(5).fill(native)), Array(5).fill(dlmm), [9, 9, 9, 9, 9]);
  assert.equal(dl.accounts.length - 9, 75, "67+ external keys alone");
  assert.equal((await admit({ producer: producerFor({ units: 100_000 }, () => dl) })).rejection, "TRANSPORT_KEYS");
  const cl = tag87(mimirCompositeExecutionLayout(Array(5).fill(clmm), [native]), Array(5).fill(clmm), [9]);
  const clAdmission = await admit({ producer: producerFor({ units: 100_000 }, () => cl) });
  assert.equal(clAdmission.rejection, "TRANSPORT_KEYS"); assert.ok(clAdmission.keys > 64);
}

// D3: direct flattened publication, one compile + one simulation; never the consumer planner; mainnet disabled.
{
  const group = { updates: [{ instructions: [{ programAddress: PROGRAM, accounts: [{ address: roles.payer, isSigner: true, isWritable: true }], data: Uint8Array.of(77) }] }],
    publish: { instructions: [tag87()] }, check: { account: roles.csp, kind: "composite-csp", slotOffset: 112, revisionOffset: 96, statusOffset: 104,
      expectedStatus: 0, validUntilSlotOffset: 120, config: roles.cfc } } as never;
  let builds = 0; let sims = 0;
  const args = { programId: PROGRAM, payer: roles.payer, cluster: "devnet" as const, target: { kind: "composite", compositeConfig: roles.cfc } as const,
    buildRefreshGroup: async () => { builds += 1; return group; }, recentBlockhash: { blockhash: "11111111111111111111111111111111", lastValidBlockHeight: 9n },
    capability, recipes: [cpmm, cpmm], simulate: async () => { sims += 1; return { err: null, unitsConsumed: 82_258n }; } };
  const published = await prepareMimirStandalonePublication(args);
  assert.deepEqual([builds, sims, published.unitsConsumed], [1, 1, 82_258n]);
  assert.deepEqual(published.transaction.instructions.map((i: MimirBetaInstruction) => i.data[0]), [77, 87]);
  await throwsCode(prepareMimirStandalonePublication({ ...args, cluster: "mainnet-beta" }), /disabled on mainnet/);
  await throwsCode(prepareMimirStandalonePublication({ ...args, capability: undefined }), /capability/);
  await throwsCode(prepareMimirStandalonePublication({ ...args, recipes: undefined }), /exact recipes/);
  const dlmm = deriveMimirFusedRecipe({ role: "component", adapterType: 3, adapterVersion: 0, externalWidth: 6, minSlotGap: 1, accountsBindingVersion: 1 });
  await throwsCode(prepareMimirStandalonePublication({ ...args, recipes: [dlmm] }), /recipe 3\/0\/mode0\/E6/);
  const local = await prepareMimirStandalonePublication({ ...args, cluster: "localnet", capability: undefined, recipes: undefined });
  assert.equal(local.unitsConsumed, 82_258n, "localnet stays open, like assertMimirAbi1Capable");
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
  const limit = { programAddress: CB, accounts: [], data: Uint8Array.of(2, 0xc0, 0x5c, 0x15, 0) }; // 1,400,000
  const price = { programAddress: CB, accounts: [], data: Uint8Array.of(3, 0x40, 0x42, 0x0f, 0, 0, 0, 0, 0) }; // 1,000,000 µlamports/CU
  const hoisted = await compile([limit, price, body]);
  const explicit = await compile([body], 1_400_000n);
  assert.deepEqual(hoisted.serializedMessage, explicit.serializedMessage, "directives equal the explicit TxV1 config");
  assert.deepEqual([hoisted.packet.accountCount, hoisted.packet.instructionCount, hoisted.config.priorityFeeLamports], [2, 1, 1_400_000n]);
  const plain = await compile([body]);
  assert.deepEqual([plain.packet.accountCount, plain.packet.serializedTransactionBytes], [hoisted.packet.accountCount, hoisted.packet.serializedTransactionBytes]);
  // Non-maximum round trips for opcodes 1-4: each directive lands in the TxV1 config, the price is charged on the translated limit.
  const u32 = (op: number, v: number) => { const d = new Uint8Array(5); d[0] = op; new DataView(d.buffer).setUint32(1, v, true); return { programAddress: CB, accounts: [], data: d }; };
  const lowered = await compile([u32(1, 65_536), u32(2, 200_000), price, u32(4, 1_048_576), body]);
  assert.deepEqual(lowered.config, { computeUnitLimit: 200_000, loadedAccountsDataSizeLimit: 1_048_576, heapSize: 65_536, priorityFeeLamports: 200_000n });
  const { getCompiledTransactionMessageDecoder } = await import("@solana/transaction-messages");
  const decoded = getCompiledTransactionMessageDecoder().decode(lowered.serializedMessage) as unknown as { configMask: number; configValues: { value: unknown }[] };
  assert.deepEqual([decoded.configMask, decoded.configValues.map((v) => v.value)], [31, [200_000n, 200_000, 1_048_576, 65_536]]);
  assert.equal(lowered.packet.instructionCount, 1);
  const { isMimirBetaTransactionV1ConfigEnvelope } = await import("../src/beta/transactionV1.js");
  assert.ok(isMimirBetaTransactionV1ConfigEnvelope(decoded as never));
  for (const [ix, cfg] of [[u32(1, 32_768), { heapSize: 32_768 }], [u32(2, 1), { computeUnitLimit: 1 }], [u32(4, 4_096), { loadedAccountsDataSizeLimit: 4_096 }]] as const) {
    assert.deepEqual((await compile([ix, body])).config, { ...{ computeUnitLimit: 1_400_000, loadedAccountsDataSizeLimit: 67_108_864 }, ...cfg,
      priorityFeeLamports: (BigInt(("computeUnitLimit" in cfg ? cfg.computeUnitLimit : 1_400_000)) * 10_000n + 999_999n) / 1_000_000n });
  }
  // Runtime semantics: limits clamp to the maxima; duplicates, bad heap frames and a zero loaded-data limit are errors.
  assert.equal((await compile([u32(2, 1_400_001), body])).config.computeUnitLimit, 1_400_000);
  assert.equal((await compile([u32(4, 67_108_865), body])).config.loadedAccountsDataSizeLimit, 67_108_864);
  await throwsCode(compile([u32(2, 1), u32(2, 2), body]), /duplicate/);
  for (const bad of [u32(1, 32_767), u32(1, 33_000), u32(1, 263_168), u32(4, 0)]) await throwsCode(compile([bad, body]), /invalid ComputeBudget/);
  await throwsCode(compile([{ programAddress: CB, accounts: [], data: Uint8Array.of(0, 0, 0, 1, 0) }, body]), /unrecognized ComputeBudget/);
  await throwsCode(compile([{ ...price, accounts: [{ address: roles.payer, isSigner: false, isWritable: false }] }, body]), /carries accounts/);
  await throwsCode(compile([limit]), /no instructions/);
}
console.log("abi1Release ok");
