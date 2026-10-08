import type { Address } from "@solana/kit";
import { base64, bytesAddress, concatBytes, hex, sha256, utf8 } from "./bytes.js";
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
  simulate?: (wireTransactionBase64: string) => Promise<Readonly<{ err: unknown; unitsConsumed?: bigint | number }>>;
}>): Promise<Readonly<{ transaction: MimirBetaUnsignedTransaction; check: MimirRefreshGroup["check"]; unitsConsumed: bigint | null }>> {
  if (args.cluster === "mainnet-beta") betaError("INVALID_ARGUMENT", "standalone publication is disabled on mainnet for this release");
  const group = await args.buildRefreshGroup(args.target);
  const instructions = [...group.updates, group.publish].flatMap((u) => u.instructions);
  if (!group.publish.instructions.length || instructions.some((ix) => ix.programAddress !== args.programId)) {
    betaError("PROGRAM_ABI_MISMATCH", "standalone publication group is empty or targets another program");
  }
  if (instructions.some((ix) => ix.data[0] === MIMIR_FUSED_COMPOSITE_TAG || ix.data[0] === MIMIR_INIT_FUSED_COMPOSITE_TAG) &&
      (!args.capability || args.capability.manifest.programId !== args.programId)) {
    mismatch("tag 87/88 publication requires a verified capability manifest");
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
// §9 creation-time Colada admission.

export type ColadaCaseV1 = "Activate" | "Open" | "CloseFull" | "Liquidate";
export const COLADA_CASES_V1: readonly ColadaCaseV1[] = Object.freeze(["Activate", "Open", "CloseFull", "Liquidate"]);
/** Mimir roles a Colada meta may alias explicitly. */
export type ColadaMimirRoleV1 = "csp" | "cfc" | "registry" | "admin" | "witness" | "payer";
export interface ColadaSymbolicMetaV1 {
  readonly role: string; readonly signer: boolean; readonly writable: boolean; readonly executable?: boolean;
  readonly alias?: ColadaMimirRoleV1;
}
export interface ColadaSymbolicInstructionV1 {
  /** `wrapper`, `matcher`, a declared role, or a Mimir alias. */
  readonly program: string; readonly dataLength: number; readonly metas: readonly ColadaSymbolicMetaV1[];
}
export interface ColadaBudgetCaseV1 {
  readonly instructions: readonly ColadaSymbolicInstructionV1[];
  readonly cu: number | null;
  readonly cuEvidence: "measured" | "audited" | "open";
  readonly accepted: Readonly<{ cspFlags: readonly number[]; snapshotSources: readonly number[]; zeroFloor: boolean; pointSemantics: boolean }>;
}
/** `colada-mimir-budget-v1` (§9.1). `contract_sha256` is the sorted-JSON SHA-256 of the contract without that field. */
export interface ColadaMimirBudgetContractV1 {
  readonly schema: "colada-mimir-budget-v1";
  readonly cluster_genesis_hash: string;
  readonly wrapper_program_id: Address; readonly matcher_program_id: Address;
  readonly profile_version: number; readonly contract_sha256: string;
  readonly cases: Readonly<Record<ColadaCaseV1, ColadaBudgetCaseV1>>;
}

export async function verifyColadaMimirBudgetContractV1(contract: ColadaMimirBudgetContractV1, pinnedSha256: string): Promise<string> {
  const { contract_sha256: claimed, ...body } = contract;
  const actual = await mimirSortedJsonSha256(body);
  if (contract.schema !== "colada-mimir-budget-v1" || claimed !== actual || actual !== pinnedSha256 ||
      COLADA_CASES_V1.some((c) => !contract.cases[c]) || Object.keys(contract.cases).length !== COLADA_CASES_V1.length) {
    betaError("PROGRAM_ABI_MISMATCH", "Colada budget contract is not the hash-pinned colada-mimir-budget-v1");
  }
  return actual;
}

export type ColadaAdmissionRejectionV1 =
  | "TRANSPORT_KEYS" | "TRANSPORT_BYTES" | "TRANSPORT_INSTRUCTIONS" | "TRANSPORT_SIGNATURES" | "TRANSPORT_CU" | "UNKNOWN_CU"
  | "UNSUPPORTED_CSP_SEMANTICS" | "CLASSIC_CONVERTER_UNAVAILABLE_ABI1" | "POINT_GENERATION_ADMISSION_FAILS_CLOSED"
  | "POINT_READONLY_METADATA_CONFLICTS_WITH_ACTIVATION_WRITES" | "UNMATCHED_ALIAS" | "TEMPORAL_PACKET_DOES_NOT_FIT";

export interface ColadaPacketCensusV1 {
  readonly keys: number; readonly freeKeys: number; readonly bytes: number | null; readonly instructions: number; readonly signatures: number;
  readonly cu: number | null; readonly headroomTargetMet: boolean; readonly rejection: ColadaAdmissionRejectionV1 | null;
}

/** A Mimir packet half: its instructions and its exact-ELF CU (from a measured manifest cell or a successful simulation). */
export interface MimirAdmissionProducerV1 {
  readonly instructions: readonly MimirBetaInstruction[];
  readonly cu: Readonly<{ cellId: string } | { simulatedUnits: number }> | null;
}

const placeholder = async (caseName: string, role: string) =>
  bytesAddress(await sha256(concatBytes(utf8("colada-mimir-placeholder-v1"), utf8(caseName), Uint8Array.of(0), utf8(role))));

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
 * `preflightColadaCreationV1` (§9.2): instantiate every hash-pinned Colada case against the exact Mimir producer, compile real
 * static-key TxV1 packets, add exact-ELF producer CU to each case's audited CU, and refuse any overflow, unknown CU, unsupported CSP
 * semantics, or unavailable classic conversion. Also reports the tag-88 initializer and the fresh creation packet. No allowlist.
 */
export async function preflightColadaCreationV1(args: Readonly<{
  capability: MimirAbi1Capability;
  contract: ColadaMimirBudgetContractV1; pinnedContractSha256: string;
  payer: Address;
  /** Actual Mimir addresses for the aliasable roles. */
  mimirRoles: Readonly<Record<ColadaMimirRoleV1, Address>>;
  /** Addresses fixed by the creation plan; every other Colada role is a conservative distinct placeholder. */
  knownRoles?: Readonly<Record<string, Address>>;
  /** Recurring producer before each Colada case: tag 87 (+ classic collateral units owned by the caller). */
  producer: MimirAdmissionProducerV1;
  initializer?: MimirAdmissionProducerV1;
  freshCreation?: MimirAdmissionProducerV1 & Readonly<{ temporalWarmupRequired: boolean }>;
  semantics: Readonly<{ cspFlags: number; snapshotSource: number; zeroFloor: boolean; pointSemantics: boolean;
    /** Classic Colada feed whose quote needs a fresh USDC conversion: tag 83 has no converter input under ABI-1. */
    classicConversionRequired: boolean; pointGenerationAdmitted?: boolean; pointReadonlyMetadataConflict?: boolean }>;
}>): Promise<ColadaCreationAdmissionV1> {
  const contractSha256 = await verifyColadaMimirBudgetContractV1(args.contract, args.pinnedContractSha256);
  if (args.capability.manifest.coladaBudget.sha256 !== contractSha256 || args.contract.cluster_genesis_hash !== args.capability.manifest.clusterGenesisHash) {
    mismatch("Colada contract is not the manifest's");
  }
  const cuOf = (p: MimirAdmissionProducerV1 | undefined): number | null => {
    if (!p?.cu) return null;
    if ("simulatedUnits" in p.cu) return Number.isSafeInteger(p.cu.simulatedUnits) && p.cu.simulatedUnits > 0 ? p.cu.simulatedUnits : null;
    const cell = args.capability.cells.get(p.cu.cellId);
    return cell?.status === "measured" && cell.cuAfter !== null ? cell.cuAfter : null;
  };
  const reasons: ColadaAdmissionRejectionV1[] = [];
  const s = args.semantics;
  if (s.classicConversionRequired) reasons.push("CLASSIC_CONVERTER_UNAVAILABLE_ABI1");
  if (s.pointSemantics && s.pointGenerationAdmitted === false) reasons.push("POINT_GENERATION_ADMISSION_FAILS_CLOSED");
  if (s.pointSemantics && s.pointReadonlyMetadataConflict) reasons.push("POINT_READONLY_METADATA_CONFLICTS_WITH_ACTIVATION_WRITES");
  const producerCu = cuOf(args.producer);
  const cases: ColadaCaseResultV1[] = [];
  for (const name of COLADA_CASES_V1) {
    const c = args.contract.cases[name];
    const resolve = async (role: string, alias?: ColadaMimirRoleV1): Promise<Address> => {
      if (alias) return args.mimirRoles[alias] ?? betaError("PROGRAM_ABI_MISMATCH", `undeclared Mimir alias ${alias}`);
      if (role === "wrapper") return args.contract.wrapper_program_id;
      if (role === "matcher") return args.contract.matcher_program_id;
      return args.knownRoles?.[role] ?? placeholder(name, role);
    };
    const instructions: MimirBetaInstruction[] = [...args.producer.instructions];
    for (const sym of c.instructions) {
      if (!Number.isSafeInteger(sym.dataLength) || sym.dataLength < 0) betaError("PROGRAM_ABI_MISMATCH", "Colada symbolic data length invalid");
      const metas = await Promise.all(sym.metas.map(async (m) => {
        const address = await resolve(m.role, m.alias);
        return { address, isSigner: m.signer || (m.alias === "payer"), isWritable: m.writable };
      }));
      instructions.push({ programAddress: await resolve(sym.program), accounts: metas, data: new Uint8Array(sym.dataLength) });
    }
    const caseCu = c.cuEvidence !== "open" && c.cu !== null && producerCu !== null ? producerCu + c.cu : null;
    const counted = await census(args.payer, instructions, caseCu);
    const semanticsOk = c.accepted.cspFlags.includes(s.cspFlags) && c.accepted.snapshotSources.includes(s.snapshotSource) &&
      (!s.zeroFloor || c.accepted.zeroFloor) && (!s.pointSemantics || c.accepted.pointSemantics);
    cases.push({ case: name, ...counted, rejection: counted.rejection ?? (semanticsOk ? null : "UNSUPPORTED_CSP_SEMANTICS") });
  }
  const max = cases.reduce((a, b) => (heavier(b, a) ? b : a));
  const initializerPacket = args.initializer ? await census(args.payer, args.initializer.instructions, cuOf(args.initializer)) : null;
  const fresh = args.freshCreation ? await census(args.payer, args.freshCreation.instructions, cuOf(args.freshCreation)) : null;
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

