import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Address } from "@solana/kit";
import {
  admitMimirTxV1Packet, mimirClassicCellSignature, mimirSortedJsonSha256, observeMimirAbi1Deployment, preflightColadaCreationA2,
  prepareMimirStandalonePublication, verifyMimirAbi1Capability, type ColadaRealBuilderPayloadA2, type MimirCapabilityManifestV1,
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
  schema: "mimir-capability-manifest-a2-v1", abi: "ABI-1+A2", clusterGenesisHash: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG", programId: PROGRAM,
  programDataAddress: key(900), deploymentSlot: 1234, sourceCommit: "p2", elfSha256: elfSha, elfLength: elf.length, sdkVersion: "0.4.0-onetx.1",
  sdkTarballSha256: "0".repeat(64), appCommit: "app", indexerCommit: "c980c1d",
  tags: { fusedClassic: 89, initFusedClassic: 90, fusedComposite: 87, initFusedComposite: 88 },
  removedTags: [59, 60, 65, 66, 67, 68, 69, 70, 71, 72, 77, 82, 83],
  state: { cfcLength: 656, cspLength: 720, classicSnapshotLength: 512, executionMagic: "MIMIRCEF", executionVersion: 1, executionSeed: "composite_execution",
    headerLength: 128, componentRowLength: 1616, converterFixedLength: 1824, converterSourceRowLength: 944, membershipRecordHeaderLength: 4,
    physicalIdentityLength: 65, maxBindingWidth: 8, transactionClosedInit: true, freshCfcSameTx: true, lazyInit: false,
    classicExecutionMagic: "MIMIRCLX", classicExecutionSeed: "classic_execution", classicHeaderLength: 384, classicProofLength: 256, classicRowLength: 944 },
  limits: { staticKeys: 64, targetMaxKeys: 54, bytes: 4096, outerInstructions: 64, cu: 1_400_000, reallocGrowth: 10_240 },
  recipes: [{ adapterType: 2, adapterVersion: 0, mode: 6, temporalKind: 0, externalWidth: 4, bindingWidth: 4, accountsBindingVersion: 1, bindingVariant: 0,
    clusterEnabled: true, exactElfCellId: "cpmm-spot-n2" }],
  coladaBudget: { schema: "colada-mimir-real-builder-a2-v1", sha256: "" },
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

const PAYLOAD: ColadaRealBuilderPayloadA2 = { schema: "colada-mimir-real-builder-a2-v1", cluster_genesis_hash: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
  mimir_program_id: PROGRAM, wrapper_program_id: key(950), matcher_program_id: key(951),
  limits: { keys: 64, targetMaxKeys: 54, bytes: 4096, instructions: 64, cu: 1_400_000 }, cells: [] };
const contractOf = async (payload: ColadaRealBuilderPayloadA2 = PAYLOAD) => {
  const sha = await mimirSortedJsonSha256(payload);
  return { contract: { contract_sha256: sha, payload }, sha };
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
// A2 TxV1 compile admission from the actual key union.
{
  const ix = (n: number, base: number): MimirBetaInstruction => ({ programAddress: PROGRAM, data: new Uint8Array(4),
    accounts: Array.from({ length: n }, (_, i) => ({ address: key(base + i), isSigner: false, isWritable: false })) });
  const sources = [0, 1, 2, 3, 4].map((s) => Array.from({ length: 12 }, (_, i) => key(2000 + s * 20 + i)));
  const tag89 = { programAddress: PROGRAM, data: new Uint8Array(144), accounts: [roles.csp, roles.registry, key(9), ...sources.flat()].map((address) =>
    ({ address, isSigner: false, isWritable: false })) };
  const over = await admitMimirTxV1Packet({ payer: roles.payer, instructions: [tag89], cu: 100_000, roles: { primary: sources.flat() }, sources });
  assert.deepEqual([over.admitted, over.rejection, over.ownerTargetMet], [false, "TRANSPORT_KEYS", false]);
  assert.deepEqual(over.limitingRoles[0], { role: "primary", keys: 60 });
  assert.deepEqual(over.suggestedSourceCount, { hard: 4, owner: 4 }, "5 fixed keys + 12 per source");
  const fits = await admitMimirTxV1Packet({ payer: roles.payer, instructions: [ix(40, 3000)], cu: 1_400_000 });
  assert.deepEqual([fits.admitted, fits.keys, fits.ownerTargetMet, fits.suggestedSourceCount], [true, 42, true, null]);
  assert.equal((await admitMimirTxV1Packet({ payer: roles.payer, instructions: [ix(53, 3000)], cu: 1 })).ownerTargetMet, false, "55 keys: owner target reported");
  assert.equal((await admitMimirTxV1Packet({ payer: roles.payer, instructions: [ix(62, 3000)], cu: 1 })).admitted, true, "64 keys admits");
  assert.equal((await admitMimirTxV1Packet({ payer: roles.payer, instructions: [ix(4, 3000)], cu: null })).rejection, "UNKNOWN_CU");
  assert.equal((await admitMimirTxV1Packet({ payer: roles.payer, instructions: [ix(4, 3000)], cu: 1_400_001 })).rejection, "TRANSPORT_CU");
  assert.equal((await admitMimirTxV1Packet({ payer: roles.payer, instructions: [ix(4, 3000)], cu: 1, unsupportedCell: true })).rejection, "UNSUPPORTED_CELL");
  assert.equal((await admitMimirTxV1Packet({ payer: roles.payer, instructions: Array.from({ length: 65 }, () => ix(0, 0)), cu: 1 })).rejection, "TRANSPORT_INSTRUCTIONS");
  assert.equal((await admitMimirTxV1Packet({ payer: roles.payer, instructions: [{ ...ix(1, 3000), data: new Uint8Array(4_000) }], cu: 1 })).rejection, "TRANSPORT_BYTES");
}

// A2 creation preflight: no contract (C2 not yet published) or an unbanked cell fails closed; a measured in-limit cell admits.
{
  const cellId = mimirClassicCellSignature([cpmm, cpmm], 2);
  assert.equal(cellId, "classic:N2S0:2.0.m6.E4,2.0.m6.E4|");
  const none = await preflightColadaCreationA2({ cell: cellId });
  assert.deepEqual([none.admitted, none.rejection, none.contractSha256], [false, "UNKNOWN_CU", null]);
  const unbanked = await preflightColadaCreationA2({ contract, pinnedContractSha256: contractSha, cell: cellId });
  assert.equal(unbanked.rejection, "UNKNOWN_CU");
  const cell = (action: "Activate" | "Open" | "CloseFull" | "Liquidate", over: object = {}) =>
    ({ action, cell: cellId, keys: 50, bytes: 2_000, instructions: 8, signers: 2, cu: 400_000, status: "measured" as const, ...over });
  const banked = await contractOf({ ...PAYLOAD, cells: (["Activate", "Open", "CloseFull", "Liquidate"] as const).map((a) => cell(a)) });
  const ok = await preflightColadaCreationA2({ contract: banked.contract, pinnedContractSha256: banked.sha, cell: cellId,
    initializer: { payer: roles.payer, instructions: initializer, cu: 60_000 } });
  assert.deepEqual([ok.admitted, ok.ownerTargetMet, ok.contractSha256], [true, true, banked.sha]);
  const limited = await contractOf({ ...PAYLOAD, cells: [cell("Activate", { status: "KEY_LIMIT", cu: null, keys: 65 }), cell("Open", { keys: 55 }),
    cell("CloseFull", { status: "open", cu: null }), cell("Liquidate")] });
  const no = await preflightColadaCreationA2({ contract: limited.contract, pinnedContractSha256: limited.sha, cell: cellId });
  assert.deepEqual(no.reasons, ["TRANSPORT_KEYS", "UNKNOWN_CU"]); assert.equal(no.ownerTargetMet, false);
  await throwsCode(preflightColadaCreationA2({ contract: banked.contract, pinnedContractSha256: contractSha, cell: cellId }), /hash-pinned/);
}

// D3: direct flattened publication, one compile + one simulation; never the consumer planner; mainnet disabled.
{
  const group = { updates: [{ instructions: [{ programAddress: PROGRAM, accounts: [{ address: roles.payer, isSigner: true, isWritable: true }], data: Uint8Array.of(89) }] }],
    publish: { instructions: [tag87()] }, check: { account: roles.csp, kind: "composite-csp", slotOffset: 112, revisionOffset: 96, statusOffset: 104,
      expectedStatus: 0, validUntilSlotOffset: 120, config: roles.cfc } } as never;
  let builds = 0; let sims = 0;
  const args = { programId: PROGRAM, payer: roles.payer, cluster: "devnet" as const, target: { kind: "composite", compositeConfig: roles.cfc } as const,
    buildRefreshGroup: async () => { builds += 1; return group; }, recentBlockhash: { blockhash: "11111111111111111111111111111111", lastValidBlockHeight: 9n },
    capability, simulate: async () => { sims += 1; return { err: null, unitsConsumed: 82_258n }; } };
  const published = await prepareMimirStandalonePublication(args);
  assert.deepEqual([builds, sims, published.unitsConsumed], [1, 1, 82_258n]);
  assert.deepEqual(published.transaction.instructions.map((i: MimirBetaInstruction) => i.data[0]), [89, 87]);
  await throwsCode(prepareMimirStandalonePublication({ ...args, cluster: "mainnet-beta" }), /disabled on mainnet/);
  await throwsCode(prepareMimirStandalonePublication({ ...args, capability: undefined }), /capability/);
  const local = await prepareMimirStandalonePublication({ ...args, cluster: "localnet", capability: undefined });
  assert.deepEqual(local.transaction.instructions.map((i: MimirBetaInstruction) => i.data[0]), [77, 87], "localnet stays open like assertMimirAbi1Capable");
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
