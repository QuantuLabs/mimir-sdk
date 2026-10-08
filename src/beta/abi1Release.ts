import type { Address } from "@solana/kit";
import { base64, bytesAddress, hex, sha256, utf8 } from "./bytes.js";
import { MIMIR_COMPOSITE_EXECUTION, MIMIR_FUSED_COMPOSITE_TAG, MIMIR_INIT_FUSED_COMPOSITE_TAG, MIMIR_REMOVED_COMPOSITE_TAGS,
  type MimirFusedRecipe } from "./compositeExecution.js";
import { MimirBetaError, betaError } from "./errors.js";
import type { MimirRefreshGroup, MimirRefreshTarget } from "./refreshPlanner.js";
import type { MimirBetaUnsignedTransaction } from "./review.js";
import { compileMimirBetaTransactionV1 } from "./transactionV1.js";
import type { MimirBetaInstruction } from "./types.js";

type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };

/** Compact UTF-8 JSON with recursively sorted object keys: the hash preimage of the manifest and the Colada contract. */
export function mimirSortedJson(value: unknown): string {
  const sort = (v: unknown): unknown => Array.isArray(v) ? v.map(sort)
    : v !== null && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort((v as Record<string, unknown>)[k])])) : v;
  return JSON.stringify(sort(value));
}
export const mimirSortedJsonSha256 = async (value: unknown) => hex(await sha256(utf8(mimirSortedJson(value))));

export interface MimirBankCellV1 {
  readonly id: string; readonly fixtureSha256: string; readonly action: string; readonly recipe: string; readonly sourceCount: number;
  readonly converter: boolean; readonly keys: number; readonly bytes: number; readonly instructions: number; readonly signers: number;
  readonly freeKeys: number; readonly cuBefore: number | null; readonly cuAfter: number | null; readonly outputSha256: string;
  readonly status: "measured" | "model" | "open";
  /** `mimirInstructionsSha256` of the exact measured producer instructions. */
  readonly instructionsSha256: string;
}
export interface MimirRecipeCapabilityV1 {
  readonly adapterType: number; readonly adapterVersion: number; readonly mode: number; readonly temporalKind: number; readonly externalWidth: number;
  readonly bindingWidth: number; readonly accountsBindingVersion: number; readonly bindingVariant: number; readonly clusterEnabled: boolean;
  readonly exactElfCellId: string;
}
/** `mimir-capability-manifest-v1` (§10). */
export interface MimirCapabilityManifestV1 {
  readonly schema: "mimir-capability-manifest-v1"; readonly abi: "ABI-1";
  readonly clusterGenesisHash: string; readonly programId: Address; readonly programDataAddress: Address; readonly deploymentSlot: number;
  readonly sourceCommit: string; readonly elfSha256: string; readonly elfLength: number;
  readonly sdkVersion: string; readonly sdkTarballSha256: string; readonly appCommit: string; readonly indexerCommit: string;
  readonly tags: Readonly<Record<"classicSource" | "classicAtomic" | "classicMixed" | "fusedComposite" | "initFusedComposite", number>>;
  readonly removedTags: readonly number[];
  readonly state: Readonly<Record<string, Json>>;
  readonly limits: Readonly<{ staticKeys: number; targetMaxKeys: number; bytes: number; outerInstructions: number; cu: number; reallocGrowth: number }>;
  readonly recipes: readonly MimirRecipeCapabilityV1[];
  readonly coladaBudget: Readonly<{ schema: string; profileVersion: number; sha256: string }>;
  readonly bank: Readonly<{ runnerSha256: string; candidateElfSha256: string; cells: readonly MimirBankCellV1[] }>;
  readonly frameGate: Readonly<{ toolchain: string; passed: boolean; logSha256: string }>;
  readonly review: Readonly<{ daybreakMaxReportSha256: string; ponytailReportSha256: string }>;
}

export const MIMIR_ABI1_LIMITS = Object.freeze({ staticKeys: 64, targetMaxKeys: 54, bytes: 4_096, outerInstructions: 64, cu: 1_400_000, reallocGrowth: 10_240 });
const STATE = Object.freeze({ cfcLength: 656, cspLength: 720, classicSnapshotLength: 512, executionMagic: "MIMIRCEF", executionVersion: 1,
  executionSeed: "composite_execution", headerLength: 128, componentRowLength: 1_616, converterFixedLength: 1_824, converterSourceRowLength: 944,
  membershipRecordHeaderLength: 4, physicalIdentityLength: 65, maxBindingWidth: 8, transactionClosedInit: true, freshCfcSameTx: true, lazyInit: false });
const TAGS = Object.freeze({ classicSource: 77, classicAtomic: 82, classicMixed: 83, fusedComposite: MIMIR_FUSED_COMPOSITE_TAG, initFusedComposite: MIMIR_INIT_FUSED_COMPOSITE_TAG });

export interface MimirAbi1DeploymentObservation {
  readonly clusterGenesisHash: string; readonly programId: Address; readonly programDataAddress: Address; readonly deploymentSlot: number;
  readonly elfSha256: string;
}
export interface MimirAbi1Capability {
  readonly manifest: MimirCapabilityManifestV1; readonly manifestSha256: string; readonly cells: ReadonlyMap<string, MimirBankCellV1>;
}

const mismatch = (what: string): never => betaError("PROGRAM_ABI_MISMATCH", `ABI-1 capability mismatch: ${what}; tags 87/88 are not sent and there is no tag 65-72 fallback`);

/** Upgradeable-loader observation of the deployed program: genesis, ProgramData, deployment slot, and exact ELF hash. */
export async function observeMimirAbi1Deployment(args: Readonly<{ programId: Address; elfLength: number; clusterGenesisHash: string;
  readAccount: (address: Address) => Promise<Readonly<{ owner: Address; data: Uint8Array }> | null> }>): Promise<MimirAbi1DeploymentObservation> {
  const program = await args.readAccount(args.programId);
  if (!program || program.data.length !== 36 || new DataView(program.data.buffer, program.data.byteOffset).getUint32(0, true) !== 2) mismatch("program account");
  const programDataAddress = bytesAddress(program!.data.subarray(4, 36));
  const pd = await args.readAccount(programDataAddress);
  if (!pd || pd.data.length < 45 + args.elfLength || new DataView(pd.data.buffer, pd.data.byteOffset).getUint32(0, true) !== 3) mismatch("ProgramData account");
  const view = new DataView(pd!.data.buffer, pd!.data.byteOffset);
  if (pd!.data.subarray(45 + args.elfLength).some((b) => b !== 0)) mismatch("ELF length");
  return { clusterGenesisHash: args.clusterGenesisHash, programId: args.programId, programDataAddress,
    deploymentSlot: Number(view.getBigUint64(4, true)), elfSha256: hex(await sha256(pd!.data.subarray(45, 45 + args.elfLength))) };
}

/**
 * Fail-closed ABI-1 gate (§10): manifest hash, frozen tags/state/limits, deployment/ELF identity, Colada contract hash, frame gate,
 * and a measured exact-ELF cell for every requested recipe. Required before any tag 87/88 producer is returned for sending.
 */
export async function verifyMimirAbi1Capability(args: Readonly<{
  manifest: MimirCapabilityManifestV1; expectedManifestSha256: string; observed: MimirAbi1DeploymentObservation;
  coladaContractSha256?: string; recipes?: readonly MimirFusedRecipe[];
}>): Promise<MimirAbi1Capability> {
  const m = args.manifest;
  const manifestSha256 = await mimirSortedJsonSha256(m);
  if (manifestSha256 !== args.expectedManifestSha256) mismatch("manifest hash");
  if (m.schema !== "mimir-capability-manifest-v1" || m.abi !== "ABI-1") mismatch("schema");
  if (mimirSortedJson(m.tags) !== mimirSortedJson(TAGS) || mimirSortedJson(m.removedTags) !== mimirSortedJson(MIMIR_REMOVED_COMPOSITE_TAGS)) mismatch("tags");
  if (mimirSortedJson(m.state) !== mimirSortedJson(STATE) || mimirSortedJson(m.limits) !== mimirSortedJson(MIMIR_ABI1_LIMITS)) mismatch("state/limits");
  if (STATE.componentRowLength !== MIMIR_COMPOSITE_EXECUTION.componentRowLength) mismatch("SDK layout");
  const o = args.observed;
  if (m.clusterGenesisHash !== o.clusterGenesisHash || m.programId !== o.programId || m.programDataAddress !== o.programDataAddress ||
      m.deploymentSlot !== o.deploymentSlot || m.elfSha256 !== o.elfSha256 || m.bank.candidateElfSha256 !== m.elfSha256) mismatch("deployment/ELF");
  if (m.frameGate.passed !== true) mismatch("frame gate");
  if (args.coladaContractSha256 !== undefined && m.coladaBudget.sha256 !== args.coladaContractSha256) mismatch("Colada budget contract hash");
  const capability = { manifest: m, manifestSha256, cells: new Map(m.bank.cells.map((c) => [c.id, c])) };
  assertMimirAbi1RecipesCapable(capability, args.recipes ?? []);
  return capability;
}

/** Every fused recipe must be cluster-enabled with a measured exact-ELF bank cell; anything else fails closed. */
export function assertMimirAbi1RecipesCapable(capability: MimirAbi1Capability, recipes: readonly MimirFusedRecipe[]): void {
  for (const r of recipes) {
    const cap = capability.manifest.recipes.find((x) => x.adapterType === r.adapterType && x.adapterVersion === r.adapterVersion && x.mode === r.mode &&
      x.temporalKind === r.temporalKind && x.externalWidth === r.externalWidth && x.bindingWidth === r.bindingWidth && x.accountsBindingVersion === r.accountsBindingVersion);
    if (!cap?.clusterEnabled || capability.cells.get(cap.exactElfCellId)?.status !== "measured") mismatch(`recipe ${r.adapterType}/${r.adapterVersion}/mode${r.mode}/E${r.externalWidth}`);
  }
}

/** Devnet/mainnet tag-87/88 producers require a verified capability for this program; localnet stays open. */
export function assertMimirAbi1Capable(args: Readonly<{ cluster: string; programId: Address; capability?: MimirAbi1Capability; recipes: readonly MimirFusedRecipe[] }>): void {
  if (args.cluster === "localnet") return;
  if (!args.capability || args.capability.manifest.programId !== args.programId) mismatch("no verified capability manifest for this program");
  assertMimirAbi1RecipesCapable(args.capability!, args.recipes);
}

/**
 * D3 standalone publication: the refresh group's `updates + publish`, flattened, compiled and simulated once, as one transaction.
 * It never goes through the consumer planner. Devnet/localnet only; mainnet is disabled for this release.
 */
export async function prepareMimirStandalonePublication(args: Readonly<{
  programId: Address; payer: Address; cluster: "localnet" | "devnet" | "mainnet-beta"; target: MimirRefreshTarget;
  buildRefreshGroup: (target: MimirRefreshTarget) => Promise<MimirRefreshGroup>;
  recentBlockhash: Readonly<{ blockhash: string; lastValidBlockHeight: bigint }>;
  capability?: MimirAbi1Capability; priorityFeeLamports?: bigint;
  /** Exact fused recipes of the tag-87/88 rows being published (the canonical builder reports them on the group). */
  recipes?: readonly MimirFusedRecipe[];
  simulate?: (wireTransactionBase64: string) => Promise<Readonly<{ err: unknown; unitsConsumed?: bigint | number }>>;
}>): Promise<Readonly<{ transaction: MimirBetaUnsignedTransaction; check: MimirRefreshGroup["check"]; unitsConsumed: bigint | null }>> {
  if (args.cluster === "mainnet-beta") betaError("INVALID_ARGUMENT", "standalone publication is disabled on mainnet for this release");
  const group = await args.buildRefreshGroup(args.target);
  const instructions = [...group.updates, group.publish].flatMap((u) => u.instructions);
  if (!group.publish.instructions.length || instructions.some((ix) => ix.programAddress !== args.programId)) {
    betaError("PROGRAM_ABI_MISMATCH", "standalone publication group is empty or targets another program");
  }
  if (instructions.some((ix) => ix.data[0] === MIMIR_FUSED_COMPOSITE_TAG || ix.data[0] === MIMIR_INIT_FUSED_COMPOSITE_TAG)) {
    const recipes = args.recipes ?? group.abi1Recipes;
    if (args.cluster !== "localnet" && !recipes) mismatch("tag 87/88 publication requires the exact recipes of its rows");
    assertMimirAbi1Capable({ cluster: args.cluster, programId: args.programId, ...(args.capability ? { capability: args.capability } : {}), recipes: recipes ?? [] });
  }
  const transaction = await compileMimirBetaTransactionV1({ feePayer: args.payer, recentBlockhash: args.recentBlockhash.blockhash,
    lastValidBlockHeight: args.recentBlockhash.lastValidBlockHeight, instructions,
    ...(args.priorityFeeLamports !== undefined ? { priorityFeeLamports: args.priorityFeeLamports } : {}) });
  let unitsConsumed: bigint | null = null;
  if (args.simulate) {
    const sim = await args.simulate(base64(transaction.serializedTransaction));
    if (sim.err !== null && sim.err !== undefined) betaError("SIMULATION_FAILED", "standalone publication simulation failed");
    unitsConsumed = sim.unitsConsumed === undefined ? null : BigInt(sim.unitsConsumed);
  }
  return { transaction, check: group.check, unitsConsumed };
}

// ---------------------------------------------------------------------------------------------------------------------
// §9 creation-time Colada admission over the hash-pinned `colada-mimir-budget-v1` contract published by Colada.

export type ColadaCaseV1 = "Activate" | "Open" | "CloseFull" | "Liquidate";
export const COLADA_CASES_V1: readonly ColadaCaseV1[] = Object.freeze(["Activate", "Open", "CloseFull", "Liquidate"]);
export type ColadaConditionV1 = "collateral_leg" | "composite_converter" | "sampled_collateral" | "execution_native_tail" | "creator_fee_tail";
const COLADA_CONDITIONS: readonly ColadaConditionV1[] = ["collateral_leg", "composite_converter", "sampled_collateral", "execution_native_tail", "creator_fee_tail"];
/** Mimir roles named by the contract's `mimir_aliases`. */
export type ColadaMimirRoleV1 = "CSP" | "CFC" | "Registry" | "Admin" | "witness";
export interface ColadaBudgetMetaV1 { readonly role: string; readonly signer: boolean; readonly writable: boolean; readonly executable: boolean; readonly condition?: ColadaConditionV1 }
export interface ColadaBudgetInstructionV1 {
  readonly name: string; readonly program: string; readonly placement: "before_producer" | "after_producer";
  readonly data_length: number; readonly data_prefix: readonly number[]; readonly metas: readonly ColadaBudgetMetaV1[];
}
export interface ColadaBudgetCaseV1 {
  readonly name: ColadaCaseV1; readonly mimir_aliases: Readonly<{ payer: string }>; readonly signers: readonly string[];
  readonly instructions: readonly ColadaBudgetInstructionV1[]; readonly roles: Readonly<Record<string, readonly string[]>>;
  readonly cu: Readonly<{ bound: number | null; status: "measured" | "open"; evidence: string }>;
}
export interface ColadaBudgetPayloadV1 {
  readonly schema: "colada-mimir-budget-v1"; readonly cluster_genesis_hash: string; readonly wrapper_program_id: string; readonly matcher_program_id: string;
  readonly profile_version: string; readonly profile_sha256: string;
  readonly limits: Readonly<{ keys: number; targetMaxKeys: number; bytes: number; instructions: number; cu: number }>;
  readonly mimir_aliases: Readonly<Record<string, string>>; readonly program_roles: Readonly<Record<string, string>>; readonly mimir_program_id: string;
  readonly csp_policy: Readonly<{ flags: number; snapshot_source: number; point_component: boolean; floor_nonzero: boolean;
    producer_tags: readonly number[]; rejected_tags: readonly number[]; [key: string]: unknown }>;
  readonly producer_admission: Readonly<Record<string, string>>; readonly refusals: Readonly<Record<string, string>>;
  readonly placeholder_rule: string; readonly cases: readonly ColadaBudgetCaseV1[];
}
/** `ColadaMimirBudgetContractV1`: `contract_sha256` is SHA-256 of the sorted-key compact JSON of `payload`. */
export interface ColadaMimirBudgetContractV1 { readonly contract_sha256: string; readonly payload: ColadaBudgetPayloadV1 }

export async function verifyColadaMimirBudgetContractV1(contract: ColadaMimirBudgetContractV1, pinnedSha256: string): Promise<string> {
  const actual = await mimirSortedJsonSha256(contract.payload);
  const p = contract.payload;
  if (p.schema !== "colada-mimir-budget-v1" || contract.contract_sha256 !== actual || actual !== pinnedSha256 ||
      mimirSortedJson(p.limits) !== mimirSortedJson({ bytes: 4_096, cu: 1_400_000, instructions: 64, keys: 64, targetMaxKeys: 54 }) ||
      p.cases.length !== COLADA_CASES_V1.length || COLADA_CASES_V1.some((c) => p.cases.filter(({ name }) => name === c).length !== 1)) {
    betaError("PROGRAM_ABI_MISMATCH", "Colada budget contract is not the hash-pinned colada-mimir-budget-v1");
  }
  return actual;
}

export type ColadaAdmissionRejectionV1 =
  | "TRANSPORT_KEYS" | "TRANSPORT_BYTES" | "TRANSPORT_INSTRUCTIONS" | "TRANSPORT_SIGNATURES" | "TRANSPORT_CU" | "UNKNOWN_CU"
  | "UNSUPPORTED_CSP_SEMANTICS" | "CLASSIC_CONVERTER_UNAVAILABLE_ABI1" | "POINT_GENERATION_ADMISSION_FAILS_CLOSED"
  | "POINT_READONLY_METADATA_CONFLICTS_WITH_ACTIVATION_WRITES" | "TEMPORAL_PACKET_DOES_NOT_FIT";

export interface ColadaPacketCensusV1 {
  readonly keys: number; readonly freeKeys: number; readonly bytes: number | null; readonly instructions: number; readonly signatures: number;
  readonly cu: number | null; readonly headroomTargetMet: boolean; readonly rejection: ColadaAdmissionRejectionV1 | null;
}

/**
 * Exact-packet CU evidence: a successful simulation receipt over these exact instructions, or a measured manifest cell whose action,
 * instruction-set hash and census all match them. Anything else is `UNKNOWN_CU`.
 */
export type MimirCuEvidenceV1 = Readonly<{ cellId: string }> |
  Readonly<{ simulation: Readonly<{ instructionsSha256: string; unitsConsumed: number; err: null }> }>;
/** A Mimir packet half: its instructions and its exact-ELF CU evidence. */
export interface MimirAdmissionProducerV1 {
  readonly instructions: readonly MimirBetaInstruction[];
  readonly cu: MimirCuEvidenceV1 | null;
}
/** Canonical hash of an instruction list (program, ordered metas with privileges, data): what CU evidence is bound to. */
export const mimirInstructionsSha256 = (instructions: readonly MimirBetaInstruction[]) => mimirSortedJsonSha256(instructions.map((ix) => ({
  program: ix.programAddress, accounts: ix.accounts.map((m) => [m.address, m.isSigner, m.isWritable]), data: hex(ix.data) })));

/** Colada's placeholder rule: `sha256("colada-mimir-budget-v1|" + role)` as a distinct public key. */
export const coladaMimirBudgetPlaceholderV1 = async (role: string) => bytesAddress(await sha256(utf8(`colada-mimir-budget-v1|${role}`)));

async function census(payer: Address, instructions: readonly MimirBetaInstruction[], cu: number | null): Promise<ColadaPacketCensusV1> {
  const keys = new Set<Address>([payer]); const signers = new Set<Address>([payer]);
  for (const ix of instructions) { keys.add(ix.programAddress); for (const m of ix.accounts) { keys.add(m.address); if (m.isSigner) signers.add(m.address); } }
  let bytes: number | null = null; let compiledKeys = keys.size; let failure: ColadaAdmissionRejectionV1 | null = null;
  try {
    const tx = await compileMimirBetaTransactionV1({ feePayer: payer, recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0n, instructions });
    bytes = tx.packet.serializedTransactionBytes; compiledKeys = tx.packet.accountCount;
  } catch (error) {
    if (!(error instanceof MimirBetaError) || error.code !== "TRANSACTION_TOO_LARGE") throw error;
    failure = /64 accounts/.test(error.message) ? "TRANSPORT_KEYS" : /instructions/.test(error.message) ? "TRANSPORT_INSTRUCTIONS"
      : /signatures/.test(error.message) ? "TRANSPORT_SIGNATURES" : "TRANSPORT_BYTES";
  }
  if (!failure && cu === null) failure = "UNKNOWN_CU";
  if (!failure && cu! > MIMIR_ABI1_LIMITS.cu) failure = "TRANSPORT_CU";
  return { keys: compiledKeys, freeKeys: MIMIR_ABI1_LIMITS.staticKeys - compiledKeys, bytes, instructions: instructions.length,
    signatures: signers.size, cu, headroomTargetMet: compiledKeys <= MIMIR_ABI1_LIMITS.targetMaxKeys, rejection: failure };
}

export interface ColadaCaseResultV1 extends ColadaPacketCensusV1 { readonly case: ColadaCaseV1 }

export interface ColadaCreationAdmissionV1 {
  readonly admitted: boolean;
  readonly rejection: ColadaAdmissionRejectionV1 | null;
  readonly reasons: readonly ColadaAdmissionRejectionV1[];
  readonly cases: readonly ColadaCaseResultV1[];
  readonly maxCase: ColadaCaseV1 | null;
  readonly keys: number; readonly freeKeys: number; readonly bytes: number | null; readonly instructions: number; readonly cu: number | null;
  readonly headroomTargetMet: boolean;
  readonly initializerPacket: ColadaPacketCensusV1 | null;
  readonly freshCreationPacket: ColadaPacketCensusV1 | null;
  readonly freshCreationAtomic: boolean;
  readonly temporalWarmupRequired: boolean;
  readonly manifestSha256: string; readonly contractSha256: string;
}

const failRank = (c: ColadaPacketCensusV1) => (c.rejection ? 1 : 0);
const heavier = (a: ColadaPacketCensusV1, b: ColadaPacketCensusV1) => {
  const ka = [failRank(a), a.keys, a.bytes ?? Infinity, a.instructions, a.cu ?? Infinity];
  const kb = [failRank(b), b.keys, b.bytes ?? Infinity, b.instructions, b.cu ?? Infinity];
  for (let i = 0; i < ka.length; i += 1) if (ka[i] !== kb[i]) return ka[i]! > kb[i]!;
  return false;
};

/**
 * `preflightColadaCreationV1` (§9.2): instantiate every case of the hash-pinned Colada contract around the exact Mimir producer
 * (before/after placement, active conditions, explicit Mimir aliases, Colada's distinct placeholders), compile real static-key TxV1
 * packets, add exact-ELF producer CU to each case's measured Colada CU, and refuse overflow, unknown CU, unsupported CSP semantics,
 * or unavailable classic conversion. Also reports the tag-88 initializer and the fresh creation packet. No allowlist.
 */
export async function preflightColadaCreationV1(args: Readonly<{
  capability: MimirAbi1Capability;
  contract: ColadaMimirBudgetContractV1; pinnedContractSha256: string;
  /** Actual addresses of the Mimir roles named by `mimir_aliases`. */
  mimirRoles: Readonly<Record<ColadaMimirRoleV1, Address>>;
  /** Addresses fixed by the creation plan, by contract role (including each case's payer role); others are distinct placeholders. */
  knownRoles?: Readonly<Record<string, Address>>;
  conditions: readonly ColadaConditionV1[];
  /** Recurring producer before each Colada case: tag 87 (+ classic collateral units owned by the caller), paid by the case payer. */
  producer: (payer: Address) => Promise<MimirAdmissionProducerV1> | MimirAdmissionProducerV1;
  initializer?: MimirAdmissionProducerV1 & Readonly<{ payer: Address }>;
  freshCreation?: MimirAdmissionProducerV1 & Readonly<{ payer: Address; temporalWarmupRequired: boolean }>;
  semantics: Readonly<{ cspFlags: number; snapshotSource: number; zeroFloor: boolean; pointSemantics: boolean;
    /** Classic Colada feed whose quote needs a fresh USDC conversion: tag 83 has no converter input under ABI-1. */
    classicConversionRequired: boolean; pointGenerationAdmitted?: boolean; pointReadonlyMetadataConflict?: boolean }>;
}>): Promise<ColadaCreationAdmissionV1> {
  const contractSha256 = await verifyColadaMimirBudgetContractV1(args.contract, args.pinnedContractSha256);
  const p = args.contract.payload; const m = args.capability.manifest;
  if (m.coladaBudget.sha256 !== contractSha256 || p.cluster_genesis_hash !== m.clusterGenesisHash || p.mimir_program_id !== m.programId) {
    mismatch("Colada contract is not the manifest's");
  }
  if (new Set(args.conditions).size !== args.conditions.length || args.conditions.some((c) => !COLADA_CONDITIONS.includes(c))) {
    betaError("INVALID_ARGUMENT", "unknown or duplicate Colada condition");
  }
  const cuOf = async (producer: MimirAdmissionProducerV1 | undefined, action: string, payer: Address): Promise<number | null> => {
    if (!producer?.cu) return null;
    const instructionsSha256 = await mimirInstructionsSha256(producer.instructions);
    if ("simulation" in producer.cu) {
      const sim = producer.cu.simulation;
      return sim.err === null && sim.instructionsSha256 === instructionsSha256 && Number.isSafeInteger(sim.unitsConsumed) && sim.unitsConsumed > 0
        ? sim.unitsConsumed : null;
    }
    const cell = args.capability.cells.get(producer.cu.cellId);
    if (cell?.status !== "measured" || cell.cuAfter === null || cell.action !== action || cell.instructionsSha256 !== instructionsSha256) return null;
    const own = await census(payer, producer.instructions, cell.cuAfter);
    return own.keys === cell.keys && own.bytes === cell.bytes && own.instructions === cell.instructions && own.signatures === cell.signers ? cell.cuAfter : null;
  };
  const reasons: ColadaAdmissionRejectionV1[] = [];
  const s = args.semantics; const policy = p.csp_policy;
  if (s.classicConversionRequired) reasons.push("CLASSIC_CONVERTER_UNAVAILABLE_ABI1");
  if (s.pointSemantics && s.pointGenerationAdmitted === false) reasons.push("POINT_GENERATION_ADMISSION_FAILS_CLOSED");
  if (s.pointSemantics && s.pointReadonlyMetadataConflict) reasons.push("POINT_READONLY_METADATA_CONFLICTS_WITH_ACTIVATION_WRITES");
  const semanticsOk = s.cspFlags === policy.flags && s.snapshotSource === policy.snapshot_source && (!s.pointSemantics || policy.point_component) &&
    (!s.zeroFloor || !policy.floor_nonzero);
  const cases: ColadaCaseResultV1[] = [];
  for (const name of COLADA_CASES_V1) {
    const spec = p.cases.find((c) => c.name === name)!;
    const resolve = async (role: string): Promise<Address> => {
      const program = p.program_roles[role]; if (program !== undefined) return program as Address;
      const alias = p.mimir_aliases[role]; if (alias !== undefined) return args.mimirRoles[alias as ColadaMimirRoleV1] ?? betaError("PROGRAM_ABI_MISMATCH", `undeclared Mimir alias ${alias}`);
      return args.knownRoles?.[role] ?? coladaMimirBudgetPlaceholderV1(role);
    };
    const payer = await resolve(spec.mimir_aliases.payer);
    const build = async (ix: ColadaBudgetInstructionV1): Promise<MimirBetaInstruction> => {
      if (!Number.isSafeInteger(ix.data_length) || ix.data_length < ix.data_prefix.length) betaError("PROGRAM_ABI_MISMATCH", "Colada symbolic data length invalid");
      const data = new Uint8Array(ix.data_length); data.set(ix.data_prefix);
      const metas = ix.metas.filter((meta) => meta.condition === undefined || args.conditions.includes(meta.condition));
      return { programAddress: await resolve(ix.program), data,
        accounts: await Promise.all(metas.map(async (meta) => ({ address: await resolve(meta.role), isSigner: meta.signer, isWritable: meta.writable }))) };
    };
    const at = (placement: ColadaBudgetInstructionV1["placement"]) => Promise.all(spec.instructions.filter((ix) => ix.placement === placement).map(build));
    const producer = await args.producer(payer);
    const instructions = [...await at("before_producer"), ...producer.instructions, ...await at("after_producer")];
    const producerCu = await cuOf(producer, "publish", payer);
    const caseCu = spec.cu.status === "measured" && spec.cu.bound !== null && producerCu !== null ? producerCu + spec.cu.bound : null;
    const counted = await census(payer, instructions, caseCu);
    cases.push({ case: name, ...counted, rejection: counted.rejection ?? (semanticsOk ? null : "UNSUPPORTED_CSP_SEMANTICS") });
  }
  const max = cases.reduce((a, b) => (heavier(b, a) ? b : a));
  const initializerPacket = args.initializer ? await census(args.initializer.payer, args.initializer.instructions,
    await cuOf(args.initializer, "init", args.initializer.payer)) : null;
  const fresh = args.freshCreation ? await census(args.freshCreation.payer, args.freshCreation.instructions,
    await cuOf(args.freshCreation, "fresh-creation", args.freshCreation.payer)) : null;
  const temporalWarmupRequired = args.freshCreation?.temporalWarmupRequired ?? false;
  for (const c of cases) if (c.rejection && !reasons.includes(c.rejection)) reasons.push(c.rejection);
  if (initializerPacket?.rejection && !reasons.includes(initializerPacket.rejection)) reasons.push(initializerPacket.rejection);
  if (fresh?.rejection) reasons.push(temporalWarmupRequired ? "TEMPORAL_PACKET_DOES_NOT_FIT" : fresh.rejection);
  const rejection = reasons[0] ?? null;
  return { admitted: rejection === null, rejection, reasons, cases, maxCase: max.case, keys: max.keys, freeKeys: max.freeKeys, bytes: max.bytes,
    instructions: max.instructions, cu: max.cu, headroomTargetMet: max.headroomTargetMet, initializerPacket, freshCreationPacket: fresh,
    freshCreationAtomic: !!fresh && !fresh.rejection && !temporalWarmupRequired, temporalWarmupRequired,
    manifestSha256: args.capability.manifestSha256, contractSha256 };
}
