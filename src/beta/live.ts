import { address, type Address } from "@solana/kit";
import {
  buildMimirBetaClassicSourceArtifacts,
  deriveMimirBetaCanonicalPdas,
  deriveMimirBetaClassicFeedId,
  deriveMimirBetaFeedPdas,
  deriveMimirBetaPda,
  type MimirBetaCompactSourceArgs,
  type MimirBetaPhysicalAccountFact,
} from "./abi.js";
import { MIMIR_SAMPLED_SOURCE_ADAPTERS } from "../internal/sampledTemporalCore.js";
import { addressBytes, base64, bytesAddress, bytesEqual, canonicalJson, domainHash, fromBase64, hex, sha256, utf8 } from "./bytes.js";
import type { MimirBetaFacadeDeployment, MimirBetaPlanningRpc } from "./client.js";
import { decodeMimirBetaCaptureCandidate, deriveMimirBetaCaptureReadPlan, mimirBetaAllCaptureScanDescriptors } from "./capture.js";
import { decodeMimirBetaRegistryContext } from "./context.js";
import { mimirBetaEligiblePoolConditions, type MimirBetaEligiblePool, type MimirBetaPoolDiscovery } from "./discovery.js";
import { MIMIR_COND } from "../liveness.js";
import { betaError, MimirBetaSimulationError, mimirBetaSimulationFailure, MimirBetaStalePreparationError } from "./errors.js";
import { buildMimirBetaClassicAtomicLiteSnapshotInstruction, buildMimirBetaLiveRefreshInstruction,
  buildMimirBetaMonoPoolTwapInstruction, decodeMimirBetaLiveFeed, decodeMimirBetaLivePlan,
  decodeMimirBetaLiveRing, decodeMimirBetaLiveSource } from "./liveAbi.js";
import { decodeMimirBetaCaptureRpcAccount, decodeMimirBetaRpcAccount, readMimirBetaAccountCohort, MIMIR_BETA_HEADER_ONLY_PROGRAM_DATA } from "./rpc.js";
import { getCompiledTransactionMessageDecoder } from "@solana/transaction-messages";
import { compileMimirBetaTransactionV1 } from "./transactionV1.js";
import { initOnlyBWitness, predictStrongOnlyBPostImage } from "../frontier.js";
import { sourceAdapterSupportsVersion, type MimirBetaAccount, type MimirBetaAdapterType, type MimirBetaAdapterVersion, type MimirBetaInstruction, type MimirBetaSourceFamily } from "./types.js";
import type { MimirBetaSimulationFacts, MimirBetaUnsignedTransaction } from "./review.js";
import { MIMIR_NATIVE_CLOCK_ADDRESS, readMimirMonoPreviousRevisions, verifyMimirMonoPoolRefreshCore,
  selectMimirDammTemporalVersion, decodeSourcingPlanHeader, decodeSourceConfigHeader, MIMIR_METEORA_DAMM_V2_ADAPTER_TYPE,
  decodeMimirBrowserSourceRingV1, decodeMimirBrowserSourceTemporalModuleV1, SOURCE_TEMPORAL_MODULE_V1,
  MimirNativeObservationUnavailableError, mimirExecutableGenerationPins, type MimirGenerationCluster } from "../internal/nativeMonoRefreshCore.js";

const METEORA_DLMM_PROGRAM = address("LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo");
const METEORA_DLMM_PROGRAMDATA = address("HZcJwcJ2njPDxZtpPoKnF8v2w9QAx2rS7TdJPSRkbEhu");
const METEORA_DAMM_V2_PROGRAM = address("cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG");
const METEORA_DAMM_V2_PROGRAMDATA = address("AUh8bm2XsMfex3KjYGcM3G4uBqUNSDw6HEhWaWMYnyPH");
const ORCA_WHIRLPOOL_PROGRAM = address("whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc");
const ORCA_WHIRLPOOL_PROGRAMDATA = address("CtXfPzz36dH5Ws4UYKZvrQ1Xqzn42ecDW6y8NKuiN8nD");
const UPGRADEABLE_LOADER = address("BPFLoaderUpgradeab1e11111111111111111111111");
const SYSTEM_PROGRAM = address("11111111111111111111111111111111");
const i64Le = (value: number): Uint8Array => {
  const out = new Uint8Array(8); new DataView(out.buffer).setBigInt64(0, BigInt(value), true); return out;
};
const i32Be = (value: number): Uint8Array => {
  const out = new Uint8Array(4); new DataView(out.buffer).setInt32(0, value, false); return out;
};

export interface PrepareMimirBetaLiveRefreshArgs {
  readonly payer: Address;
  /** Exact ordered pool set used to create the simple feed. */
  readonly pools: readonly MimirBetaEligiblePool[];
  readonly sourceIndex: number;
  readonly minSlotGap: number;
  readonly feedId?: Address;
}

export interface PrepareMimirBetaMonoPoolRefreshArgs {
  readonly payer: Address;
  readonly pool: MimirBetaEligiblePool;
  readonly maxObservationAgeSlots: number;
  readonly maxTwapAgeSlots: number;
  readonly proofRequirement?: "damm-onlyb-interval-v1" | "cpmm-quiet-interval-v2";
  readonly feedId?: Address;
  /** DAMM OnlyB only: publish through strong tag 82 (module R + witness W), initializing the witness when absent. */
  readonly strongOnlyB?: boolean;
}

export interface MimirBetaPreparedLiveRefresh {
  readonly schema: "mimir-beta-prepared-live-refresh";
  readonly version: 1;
  readonly family: MimirBetaSourceFamily;
  readonly adapterType: MimirBetaAdapterType;
  readonly adapterVersion: MimirBetaAdapterVersion;
  readonly pool: Address;
  readonly sourceIndex: number;
  readonly contextSlot: bigint;
  readonly evidenceHash: string;
  readonly transaction: MimirBetaUnsignedTransaction;
  readonly simulation: MimirBetaSimulationFacts;
}

export interface MimirBetaLiveDependencies {
  readonly deployment: MimirBetaFacadeDeployment;
  readonly rpc: MimirBetaPlanningRpc;
  readonly discovery: MimirBetaPoolDiscovery;
}

/** @internal Exact cloned cohort for the authenticated public mono bridge. */
export interface MimirBetaMonoPoolPreparationEvidence {
  readonly programId: Address;
  readonly payer: Address;
  readonly feedId: Uint8Array;
  readonly twapVersion: number;
  readonly simulationContextSlot: bigint;
  readonly instructions: readonly [MimirBetaInstruction, MimirBetaInstruction];
  readonly sourceSetSiblings: readonly Uint8Array[];
  readonly accountsSiblings: readonly Uint8Array[];
  readonly accounts: Readonly<Record<"feedSnapshot" | "feedConfig" | "registry" | "sourcingPlan" | "feedTwap" |
    "sourceConfig" | "sourceRing" | "baseVault" | "quoteVault" | "poolOrMarket", Address> & {
      readonly sourceTemporalModule?: Address; readonly sourceProgram?: Address; readonly sourceProgramData?: Address;
      readonly observationState?: Address;
      readonly ammConfig?: Address; readonly dlmmBinArrays?: readonly Address[];
    }>;
  readonly previous: Readonly<Record<"snapshot" | "twap" | "sourceRing", MimirBetaAccount> & {
    readonly sourceTemporalModule?: MimirBetaAccount;
  }>;
  readonly post: Readonly<Record<"snapshot" | "twap" | "sourceRing", MimirBetaAccount> & {
    readonly sourceTemporalModule?: MimirBetaAccount;
  }>;
  readonly temporalGeneration?: Readonly<{ sourceProgram: MimirBetaAccount; sourceProgramData: MimirBetaAccount }>;
  /** Strong tag 82: `instructions[1]` carries module R and witness W; `post.snapshot` carries the O1 block. */
  readonly strongOnlyB?: Readonly<{ witnessInit: MimirBetaInstruction | null; previousWitness: MimirBetaAccount | null;
    witness: MimirBetaAccount }>;
  readonly feedConfig: MimirBetaAccount;
  readonly sourcingPlan: MimirBetaAccount;
  readonly sourceConfig: MimirBetaAccount;
  readonly registry: MimirBetaAccount;
  readonly pool: MimirBetaAccount;
  readonly observation?: MimirBetaAccount;
  readonly clock: MimirBetaAccount;
  readonly token2022MintAccount?: MimirBetaAccount;
  readonly token2022SelectedVaultAccount?: MimirBetaAccount;
}

export interface MimirBetaMonoPoolPreparationInternal {
  readonly prepared: MimirBetaPreparedLiveRefresh;
  readonly evidence: MimirBetaMonoPoolPreparationEvidence;
}

export interface MimirBetaMonoSimulationCohort {
  readonly blockhash: Promise<Readonly<{ blockhash: string; lastValidBlockHeight: bigint }>>;
  simulate(args: Readonly<{
    instructions: readonly MimirBetaInstruction[];
    minContextSlot: bigint;
    expectedProgram: Address;
    addresses: readonly Address[];
    revise?(failure: MimirBetaSimulationError): Promise<readonly MimirBetaInstruction[] | null>;
  }>): Promise<{ simulation: MimirBetaSimulationFacts; accounts: readonly MimirBetaAccount[]; outsideSimulation: ReadonlySet<Address>; transaction: Awaited<ReturnType<typeof compileMimirBetaTransactionV1>> }>;
}

function cloneMonoAccount(account: MimirBetaAccount): MimirBetaAccount {
  return Object.freeze({ ...account, data: Uint8Array.from(account.data) });
}

function cloneMonoInstruction(instruction: MimirBetaInstruction): MimirBetaInstruction {
  return Object.freeze({ programAddress: instruction.programAddress, data: Uint8Array.from(instruction.data),
    accounts: Object.freeze(instruction.accounts.map((account) => Object.freeze({ ...account }))) });
}

function parseBlockhash(value: unknown): Readonly<{ blockhash: string; lastValidBlockHeight: bigint }> {
  const record = value && typeof value === "object" ? value as Record<string, unknown> : null;
  const candidate = record?.value && typeof record.value === "object" ? record.value as Record<string, unknown> : record;
  const height = candidate?.lastValidBlockHeight;
  if (!candidate || typeof candidate.blockhash !== "string" ||
      !((typeof height === "bigint" && height >= 0n) || (typeof height === "number" && Number.isSafeInteger(height) && height >= 0))) {
    betaError("RPC_CONTEXT_MISMATCH", "latest blockhash response malformed");
  }
  return { blockhash: candidate.blockhash, lastValidBlockHeight: typeof height === "bigint" ? height : BigInt(height) };
}

async function simulateExact(rpc: MimirBetaPlanningRpc, wire: Uint8Array, minContextSlot: bigint,
  expectedProgram: Address, commitment: "confirmed" | "finalized"): Promise<MimirBetaSimulationFacts> {
  const response = await rpc.simulateTransaction(base64(wire), {
    commitment, encoding: "base64", sigVerify: false, replaceRecentBlockhash: false, minContextSlot,
  }).send();
  if (!response || typeof response !== "object") betaError("SIMULATION_FAILED", "live-refresh simulation response malformed");
  const record = response as Record<string, unknown>; const context = record.context as Record<string, unknown> | undefined;
  const value = record.value as Record<string, unknown> | undefined; const rawSlot = context?.slot;
  const contextSlot = typeof rawSlot === "bigint" ? rawSlot : typeof rawSlot === "number" && Number.isSafeInteger(rawSlot) ? BigInt(rawSlot) : -1n;
  if (value && contextSlot >= minContextSlot && value.err !== null && value.err !== undefined) {
    throw new MimirBetaSimulationError(mimirBetaSimulationFailure(value.err, value.logs, expectedProgram));
  }
  if (!value || contextSlot < minContextSlot || value.err !== null) betaError("SIMULATION_FAILED", "exact live-refresh simulation failed");
  const logs = Array.isArray(value.logs) && value.logs.every((entry) => typeof entry === "string") ? value.logs as string[] : [];
  let returnDataHash: string | null = null;
  if (value.returnData !== null && value.returnData !== undefined) {
    const returned = value.returnData as Record<string, unknown>; const data = returned.data;
    if (returned.programId !== expectedProgram || !Array.isArray(data) || data.length !== 2 || data[1] !== "base64" || typeof data[0] !== "string") {
      betaError("SIMULATION_FAILED", "live-refresh simulation return data malformed");
    }
    returnDataHash = hex(await sha256(fromBase64(data[0])));
  }
  const units = value.unitsConsumed;
  const unitsConsumed = units === undefined || units === null ? null : typeof units === "bigint" ? units :
    typeof units === "number" && Number.isSafeInteger(units) && units >= 0 ? BigInt(units) :
      betaError("SIMULATION_FAILED", "live-refresh simulation units malformed");
  return { status: "succeeded", contextSlot, unitsConsumed,
    logsHash: hex(await sha256(utf8(canonicalJson(logs as never)))), returnDataHash, error: null };
}

export async function proveMimirBetaPreparationDrift(rpc: MimirBetaPlanningRpc, rows: ReadonlyMap<Address, MimirBetaAccount>,
  observedSlot: bigint, mimirProgram: Address, commitment: "confirmed" | "finalized", failure: unknown,
  instructions: readonly MimirBetaInstruction[]): Promise<never> {
  if (!(failure instanceof MimirBetaSimulationError) || failure.programId !== mimirProgram ||
      (failure.customCode !== 54 && failure.customCode !== 56)) throw failure;
  const relevant = new Set(instructions.filter((instruction) => instruction.programAddress === mimirProgram)
    .flatMap((instruction) => instruction.accounts.map((meta) => meta.address)));
  const addresses = [...rows.keys()].filter((entry) => entry !== MIMIR_NATIVE_CLOCK_ADDRESS && relevant.has(entry) &&
    (rows.get(entry)!.owner === mimirProgram) === (failure.customCode === 56));
  const current = await readMimirBetaAccountCohort(rpc, [...addresses, MIMIR_NATIVE_CLOCK_ADDRESS], commitment, observedSlot);
  const clock = current.value.at(-1);
  const clockView = clock && clock.data.length === 40 ? new DataView(clock.data.buffer, clock.data.byteOffset, 40) : null;
  if (!clock || !clockView || clock.owner !== "Sysvar1111111111111111111111111111111111111" || clock.executable ||
      clockView.getBigUint64(0, true) !== current.slot || clockView.getBigInt64(32, true) < 0n) {
    betaError("RPC_CONTEXT_MISMATCH", "drift reread Clock is not authentic");
  }
  if (current.slot <= observedSlot) throw failure;
  const unixTimestamp = (account: MimirBetaAccount | null | undefined) => account && account.data.length === 40
    ? new DataView(account.data.buffer, account.data.byteOffset, 40).getBigInt64(32, true) : null;
  const changed = addresses.findIndex((entry, index) => !bytesEqual(current.value[index]?.data ?? rows.get(entry)!.data, rows.get(entry)!.data));
  if (changed < 0 || addresses.some((entry, index) => {
    const before = rows.get(entry)!, after = current.value[index];
    return !after || after.owner !== before.owner || after.executable !== before.executable || after.data.length !== before.data.length;
  })) throw failure;
  throw new MimirBetaStalePreparationError({ reason: failure.customCode === 56 ? "context-drift" : "source-drift",
    address: addresses[changed]!, observedSlot, currentSlot: current.slot,
    observedUnixTimestamp: unixTimestamp(rows.get(MIMIR_NATIVE_CLOCK_ADDRESS)), currentUnixTimestamp: clockView.getBigInt64(32, true) });
}

export async function simulateExactPostAccounts(rpc: MimirBetaPlanningRpc, wire: Uint8Array, minContextSlot: bigint,
  expectedProgram: Address, addresses: readonly Address[], commitment: "confirmed" | "finalized"):
  Promise<{ simulation: MimirBetaSimulationFacts; accounts: readonly MimirBetaAccount[]; outsideSimulation: ReadonlySet<Address> }> {
  const staticAccounts = getCompiledTransactionMessageDecoder().decode(wire).staticAccounts;
  const messageKeys = new Set<Address>([...staticAccounts, MIMIR_NATIVE_CLOCK_ADDRESS]);
  const unique = [...new Set(addresses)].filter((entry) => !MIMIR_BETA_HEADER_ONLY_PROGRAM_DATA.has(entry));
  const required = unique.filter((entry) => messageKeys.has(entry));
  if (required.length > staticAccounts.length) {
    betaError("SIMULATION_FAILED", "simulation post-account request exceeds message account-key count");
  }
  const optional = unique.filter((entry) => !messageKeys.has(entry));
  const simulatedAddresses = [...required, ...optional.slice(0, staticAccounts.length - required.length)];
  const readAddresses = [...optional.slice(staticAccounts.length - required.length),
    ...new Set(addresses.filter((entry) => MIMIR_BETA_HEADER_ONLY_PROGRAM_DATA.has(entry)))];
  const response = await rpc.simulateTransaction(base64(wire), { commitment, encoding: "base64", sigVerify: false,
    replaceRecentBlockhash: false, minContextSlot, accounts: { addresses: simulatedAddresses, encoding: "base64" } }).send();
  if (!response || typeof response !== "object") betaError("SIMULATION_FAILED", "mono simulation response malformed");
  const record = response as Record<string, unknown>; const context = record.context as Record<string, unknown> | undefined;
  const value = record.value as Record<string, unknown> | undefined; const rawSlot = context?.slot;
  const contextSlot = typeof rawSlot === "bigint" ? rawSlot : typeof rawSlot === "number" && Number.isSafeInteger(rawSlot) ? BigInt(rawSlot) : -1n;
  if (value && contextSlot >= minContextSlot && value.err !== null && value.err !== undefined) {
    throw new MimirBetaSimulationError(mimirBetaSimulationFailure(value.err, value.logs, expectedProgram));
  }
  if (!value || contextSlot < minContextSlot || value.err !== null || !Array.isArray(value.accounts) || value.accounts.length !== simulatedAddresses.length) {
    betaError("SIMULATION_FAILED", "exact mono simulation or post-accounts failed");
  }
  const byAddress = new Map<Address, MimirBetaAccount | null>(simulatedAddresses.map((entry, index) =>
    [entry, decodeMimirBetaRpcAccount(entry, (value.accounts as unknown[])[index])]));
  if (readAddresses.length) {
    const read = await readMimirBetaAccountCohort(rpc, readAddresses, commitment, contextSlot);
    readAddresses.forEach((entry, index) => byAddress.set(entry, read.value[index]!));
  }
  const accounts = addresses.map((entry) => byAddress.get(entry) ??
    betaError("SIMULATION_FAILED", "mono simulation omitted a post-account", entry));
  const logs = Array.isArray(value.logs) && value.logs.every((entry) => typeof entry === "string") ? value.logs as string[] : [];
  let returnDataHash: string | null = null;
  if (value.returnData !== null && value.returnData !== undefined) {
    const returned = value.returnData as Record<string, unknown>; const data = returned.data;
    if (returned.programId !== expectedProgram || !Array.isArray(data) || data.length !== 2 || data[1] !== "base64" || typeof data[0] !== "string") {
      betaError("SIMULATION_FAILED", "mono simulation return data malformed");
    }
    returnDataHash = hex(await sha256(fromBase64(data[0])));
  }
  const units = value.unitsConsumed;
  const unitsConsumed = units === undefined || units === null ? null : typeof units === "bigint" && units >= 0n ? units :
    typeof units === "number" && Number.isSafeInteger(units) && units >= 0 ? BigInt(units) :
      betaError("SIMULATION_FAILED", "mono simulation units malformed");
  return { simulation: { status: "succeeded", contextSlot, unitsConsumed,
    logsHash: hex(await sha256(utf8(canonicalJson(logs as never)))), returnDataHash, error: null }, accounts,
    outsideSimulation: new Set(readAddresses) };
}

function exactProgramAccount(account: MimirBetaAccount | null | undefined,
  expectedOwner: Address, expectedLength: number | readonly number[], label: string) {
  const lengthMatches = account && (typeof expectedLength === "number"
    ? account.data.length === expectedLength : expectedLength.includes(account.data.length));
  if (!account || account.owner !== expectedOwner || account.executable || !lengthMatches) {
    betaError("ACCOUNT_MALFORMED", `${label} account envelope mismatch`, account?.address);
  }
  return account;
}

/** @internal Authenticates the current capture-plan closure and returns its ordered refresh-only accounts. */
export async function freshDynamicAccounts(pool: MimirBetaEligiblePool, rows: ReadonlyMap<Address, MimirBetaAccount | null>,
  captureAlreadyRevalidated = false): Promise<readonly Address[]> {
  if (pool.creation.adapterType !== 0 && pool.creation.adapterType !== 1 && pool.creation.adapterType !== 3) return [];
  const captureRows = pool.readPlan.allAddresses.map((entry) => {
    const account = rows.get(entry);
    if (account === undefined || (account === null && (pool.creation.adapterType !== 1 ||
        !pool.readPlan.auxiliary.some((node) => node.address === entry && node.role.startsWith("tick-array-"))))) {
      betaError("PLAN_STALE", "dynamic account missing", entry);
    }
    return account;
  });
  if (!captureAlreadyRevalidated || captureRows.some((account) => account === null)) {
    const descriptors = mimirBetaAllCaptureScanDescriptors().filter((entry) =>
      entry.descriptorId === pool.descriptorId && entry.descriptorHash === pool.descriptorHash);
    if (descriptors.length !== 1) betaError("PLAN_STALE", "live-refresh capture descriptor is no longer exact", pool.pool);
    await decodeMimirBetaCaptureCandidate({ descriptor: descriptors[0]!, pair: { baseMint: pool.baseMint, quoteMint: pool.quoteMint },
      context: pool.readPlan.context, expectedPlan: pool.readPlan,
      accounts: captureRows.map((account, index) => account ?? decodeMimirBetaCaptureRpcAccount(pool.readPlan.allAddresses[index]!, null)) });
  }
  const role = (name: string, index?: string): Address => {
    const matches = pool.readPlan.auxiliary.filter((entry) => entry.role === name && (index === undefined || entry.index === index));
    if (matches.length !== 1) betaError("PLAN_STALE", "dynamic account role is not exact", pool.pool);
    return matches[0]!.address;
  };
  const dynamic = pool.creation.adapterType === 0 || pool.creation.adapterType === 1
    ? [role("tick-array-lower"), role("tick-array-active"), role("tick-array-upper")]
    : (() => {
      const primary = rows.get(pool.pool) ?? betaError("PLAN_STALE", "current DLMM pool is missing", pool.pool);
      const activeIndex = Math.floor(new DataView(primary.data.buffer, primary.data.byteOffset).getInt32(76, true) / 70);
      return pool.creation.bindingVariant === "direct" ? [role("depth-bin-array", activeIndex.toString())] :
        [-1, 0, 1].map((offset) => role("depth-bin-array", (activeIndex + offset).toString()));
    })();
  const accounts = [...pool.creation.staticAccounts.map((entry) => entry.address), ...dynamic];
  if (new Set(accounts).size !== accounts.length) betaError("PLAN_STALE", "dynamic adapter account closure contains duplicates", pool.pool);
  return dynamic;
}

/** @internal Exact authenticated adapter tail shared by creation and ordinary live refresh. */
export async function freshAdapterAccounts(pool: MimirBetaEligiblePool,
  rows: ReadonlyMap<Address, MimirBetaAccount | null>, captureAlreadyRevalidated = false): Promise<readonly Address[]> {
  const dynamic = await freshDynamicAccounts(pool, rows, captureAlreadyRevalidated);
  if (pool.creation.adapterType === 2) {
    const observationAddress = pool.creation.observationState ??
      betaError("PROGRAM_ABI_MISMATCH", "CPMM observation binding is missing", pool.pool);
    const observation = exactProgramAccount(rows.get(observationAddress), pool.programId, 4_075, "CPMM observation");
    const [expectedObservation] = await deriveMimirBetaPda({ programId: pool.programId, seed: "observation",
      values: [addressBytes(pool.pool)] });
    if (observationAddress !== expectedObservation ||
        !bytesEqual(observation.data.subarray(0, 8), Uint8Array.of(122, 174, 197, 53, 129, 9, 165, 132)) ||
        observation.data[8] === 0 || new DataView(observation.data.buffer, observation.data.byteOffset).getUint16(9, true) >= 100 ||
        !bytesEqual(observation.data.subarray(11, 43), addressBytes(pool.pool))) {
      betaError("PLAN_STALE", "CPMM observation identity changed", observationAddress);
    }
    return [...pool.creation.staticAccounts.map((entry) => entry.address), observationAddress];
  }
  return [...pool.creation.staticAccounts.map((entry) => entry.address), ...dynamic];
}

/** @internal Authenticated, coherent existing-feed closure shared by refresh and creation. */
export async function loadMimirBetaExistingLiveFeed(dependencies: MimirBetaLiveDependencies,
  inputPools: readonly MimirBetaEligiblePool[], monoSourceIndex?: number, includeSnapshot = false,
  commitment: "confirmed" | "finalized" = "finalized",
  proofRequirement?: PrepareMimirBetaMonoPoolRefreshArgs["proofRequirement"] | "mixed-bounded-v1", nativeSourceSet = false,
  explicitFeedId?: Address, strongOnlyB = false) {
  if (!Array.isArray(inputPools) || inputPools.length < 1 || inputPools.length > 5 ||
      monoSourceIndex !== undefined && (!Number.isSafeInteger(monoSourceIndex) || monoSourceIndex < 0 || monoSourceIndex >= inputPools.length)) {
    betaError("INVALID_ARGUMENT", "existing live-feed pool bounds are invalid");
  }
  const minimum = inputPools.reduce((slot, pool) => pool.observedSlot > slot ? pool.observedSlot : slot, 0n);
  const revalidated = await dependencies.discovery.revalidateSelectedPools({ pools: inputPools, minContextSlot: minimum });
  let pools = revalidated.freshPools;
  const capturedConditions = pools.map(mimirBetaEligiblePoolConditions);
  if (pools.length !== inputPools.length) betaError("PLAN_STALE", "revalidated pool count changed");
  const first = pools[0]!;
  const feedId = explicitFeedId ?? await deriveMimirBetaClassicFeedId(first.baseMint, first.quoteMint);
  const pdas = await deriveMimirBetaFeedPdas({ programId: dependencies.deployment.mimirProgramId, feedId });
  const canonical = await deriveMimirBetaCanonicalPdas(dependencies.deployment.mimirProgramId);
  const sourcePdas = await Promise.all(pools.map(async (_, index) => ({
    sourceConfig: await deriveMimirBetaPda({ programId: dependencies.deployment.mimirProgramId,
      seed: "source_config", values: [addressBytes(feedId), Uint8Array.of(index)] }),
    sourceRing: await deriveMimirBetaPda({ programId: dependencies.deployment.mimirProgramId,
      seed: "source_ring", values: [addressBytes(feedId), Uint8Array.of(index), Uint8Array.of(1, 0)] }),
  })));
  const generationCluster: MimirGenerationCluster = dependencies.deployment.cluster === "mainnet-beta" ? "mainnet" : dependencies.deployment.cluster;
  const [RAYDIUM_CPMM_PROGRAM, RAYDIUM_CPMM_PROGRAMDATA] = mimirExecutableGenerationPins(generationCluster).cpmm;
  const onlyBTemporalRequested = monoSourceIndex !== undefined &&
    pools[monoSourceIndex]!.creation.adapterType === MIMIR_METEORA_DAMM_V2_ADAPTER_TYPE;
  const cpmmQuietTemporalRequested = proofRequirement === "cpmm-quiet-interval-v2" && monoSourceIndex !== undefined &&
    pools[monoSourceIndex]!.creation.adapterType === 2;
  if (proofRequirement === "damm-onlyb-interval-v1" && !onlyBTemporalRequested ||
      proofRequirement === "cpmm-quiet-interval-v2" && !cpmmQuietTemporalRequested) {
    betaError("INVALID_ARGUMENT", "temporal proof requirement does not match the selected adapter");
  }
  const temporalModulePda = onlyBTemporalRequested || cpmmQuietTemporalRequested
    ? await deriveMimirBetaPda({ programId: dependencies.deployment.mimirProgramId, seed: "source_temporal",
      values: [addressBytes(feedId), Uint8Array.of(monoSourceIndex!), Uint8Array.of(cpmmQuietTemporalRequested ? 2 : 1, 0)] })
    : undefined;
  const mixedTemporalCandidates = proofRequirement === "mixed-bounded-v1" ? await Promise.all(pools.map(async (pool, index) => {
    if (pool.creation.adapterType === 7 && pool.creation.adapterVersion !== 0)
      betaError("PROGRAM_ABI_MISMATCH", "DAMM temporal proof requires classic SPL adapterV0", pool.pool);
    if ((pool.creation.adapterType === 4 || pool.creation.adapterType === 6) && (pool.creation.adapterVersion === 0 || pool.creation.adapterType === 6)) {
      const sampled = MIMIR_SAMPLED_SOURCE_ADAPTERS[pool.creation.adapterType];
      return { module: await deriveMimirBetaPda({ programId: dependencies.deployment.mimirProgramId, seed: "source_temporal",
        values: [addressBytes(feedId), Uint8Array.of(index), Uint8Array.of(4, 0)] }), reserveModule: undefined, version: 4,
        sourceProgram: sampled.program as Address, sourceProgramData: sampled.programData as Address };
    }
    if (pool.creation.adapterVersion !== 0 || (pool.creation.adapterType !== 2 && pool.creation.adapterType !== 7)) return undefined;
    const cpmm = pool.creation.adapterType === 2;
    const module = await deriveMimirBetaPda({ programId: dependencies.deployment.mimirProgramId, seed: "source_temporal",
      values: [addressBytes(feedId), Uint8Array.of(index), Uint8Array.of(cpmm ? 2 : 1, 0)] });
    const reserveModule = cpmm ? undefined : await deriveMimirBetaPda({ programId: dependencies.deployment.mimirProgramId,
      seed: "source_temporal", values: [addressBytes(feedId), Uint8Array.of(index), Uint8Array.of(3, 0)] });
    return { module, reserveModule, version: cpmm ? 2 : 1, sourceProgram: cpmm ? RAYDIUM_CPMM_PROGRAM : METEORA_DAMM_V2_PROGRAM,
      sourceProgramData: cpmm ? RAYDIUM_CPMM_PROGRAMDATA : METEORA_DAMM_V2_PROGRAMDATA };
  })) : pools.map(() => undefined);
  // Kind-7 marker tail roles; optional so an absent generation leaves the source UNKNOWN.
  const mixedMarker = pools.map(pool => proofRequirement === "mixed-bounded-v1" && pool.creation.adapterType === 0 &&
    pool.creation.adapterVersion === 0 ? { sourceProgram: ORCA_WHIRLPOOL_PROGRAM, sourceProgramData: ORCA_WHIRLPOOL_PROGRAMDATA } : undefined);
  const mixedMarkerAddresses = mixedMarker.some(Boolean) ? [ORCA_WHIRLPOOL_PROGRAM, ORCA_WHIRLPOOL_PROGRAMDATA] : [];
  const mixedDlmmAddresses = proofRequirement === "mixed-bounded-v1" && pools.some(pool => pool.creation.adapterType === 3)
    ? [METEORA_DLMM_PROGRAM, METEORA_DLMM_PROGRAMDATA] : [];
  const mixedTemporalAddresses = mixedTemporalCandidates.flatMap(entry => entry ? [entry.module[0], ...(entry.reserveModule ? [entry.reserveModule[0]] : []), entry.sourceProgram, entry.sourceProgramData] : []);
  const staticAddresses = pools.flatMap((pool) => pool.creation.staticAccounts.map((entry) => entry.address));
  const physicalAddresses = [...new Set([...staticAddresses, first.baseMint, first.quoteMint])];
  const observations = await Promise.all(pools.map(async (pool, index) => pool.creation.adapterType === 2
    ? pool.creation.observationState ?? betaError("PROGRAM_ABI_MISMATCH", "CPMM observation binding is missing", pool.pool)
    : (nativeSourceSet || monoSourceIndex === index) && pool.creation.adapterType === 3
      ? (await deriveMimirBetaPda({ programId: METEORA_DLMM_PROGRAM, seed: "oracle", values: [addressBytes(pool.pool)] }))[0]
      : (nativeSourceSet || monoSourceIndex === index) && pool.creation.adapterType === 1
        ? pool.readPlan.auxiliary.find((entry) => entry.role === "clmm-observation")?.address ??
          betaError("PROGRAM_ABI_MISMATCH", "CLMM observation binding is missing", pool.pool)
      : null));
  const dynamicAddresses = pools.flatMap((pool) => pool.creation.adapterType === 0 || pool.creation.adapterType === 1 || pool.creation.adapterType === 3
    ? pool.readPlan.allAddresses : []);
  const requiredAddresses = new Set<Address>([canonical.registry[0], pdas.feed[0], pdas.sourcingPlan[0],
    ...(includeSnapshot || monoSourceIndex !== undefined ? [pdas.snapshot[0]] : []), ...(monoSourceIndex === undefined && !nativeSourceSet ? [] : [pdas.twap[0]]),
    ...sourcePdas.flatMap((entry) => [entry.sourceConfig[0], entry.sourceRing[0]]), ...physicalAddresses,
    ...observations.filter((entry): entry is Address => entry !== null),
    ...(onlyBTemporalRequested ? [METEORA_DAMM_V2_PROGRAM, METEORA_DAMM_V2_PROGRAMDATA] : []),
    ...(cpmmQuietTemporalRequested ? [RAYDIUM_CPMM_PROGRAM, RAYDIUM_CPMM_PROGRAMDATA] : []),
    ...mixedTemporalCandidates.flatMap(entry => entry ? [entry.sourceProgram, entry.sourceProgramData] : []), ...mixedDlmmAddresses,
    ...(proofRequirement === "mixed-bounded-v1" || dynamicAddresses.length > 0 ? [MIMIR_NATIVE_CLOCK_ADDRESS] : [])]);
  const dynamicAddressSet = new Set(dynamicAddresses);
  const witnessPda = strongOnlyB && onlyBTemporalRequested
    ? await deriveMimirBetaPda({ programId: dependencies.deployment.mimirProgramId, seed: "onlyb_witness", values: [addressBytes(feedId)] })
    : undefined;
  const optionalAddressSet = new Set([...(temporalModulePda === undefined ? [] : [temporalModulePda[0]]), ...mixedMarkerAddresses,
    ...(witnessPda === undefined ? [] : [witnessPda[0]])]);
  mixedTemporalCandidates.forEach(entry => { if (entry) { optionalAddressSet.add(entry.module[0]);
    if (entry.reserveModule) optionalAddressSet.add(entry.reserveModule[0]); } });
  const addresses = [...new Set<Address>([canonical.registry[0], pdas.feed[0], pdas.sourcingPlan[0],
    ...(includeSnapshot || monoSourceIndex !== undefined ? [pdas.snapshot[0]] : []), ...(monoSourceIndex === undefined && !nativeSourceSet ? [] : [pdas.twap[0]]),
    ...sourcePdas.flatMap((entry) => [entry.sourceConfig[0], entry.sourceRing[0]]), ...physicalAddresses,
    ...observations.filter((entry): entry is Address => entry !== null), ...dynamicAddresses,
    ...(temporalModulePda === undefined ? [] : [temporalModulePda[0],
      ...(cpmmQuietTemporalRequested ? [RAYDIUM_CPMM_PROGRAM, RAYDIUM_CPMM_PROGRAMDATA] :
        [METEORA_DAMM_V2_PROGRAM, METEORA_DAMM_V2_PROGRAMDATA])]), ...(witnessPda === undefined ? [] : [witnessPda[0]]),
    ...mixedTemporalAddresses, ...mixedMarkerAddresses, ...mixedDlmmAddresses,
    ...(proofRequirement === "mixed-bounded-v1" || dynamicAddresses.length > 0 || witnessPda !== undefined ? [MIMIR_NATIVE_CLOCK_ADDRESS] : [])])];
  const coherent = await readMimirBetaAccountCohort(dependencies.rpc, addresses, commitment, revalidated.slot);
  for (const [index, pool] of pools.entries()) {
    const oracle = observations[index];
    if (pool.creation.adapterType === 3 && oracle && !coherent.value[addresses.indexOf(oracle)]) {
      throw new MimirNativeObservationUnavailableError(addressBytes(feedId), index, "meteora-dlmm", "missing-oracle",
        { latestUnixTs: null, olderUnixTs: null, currentUnixTs: null });
    }
  }
  const rows = new Map<Address, MimirBetaAccount>();
  const captureRows = new Map<Address, MimirBetaAccount | null>();
  coherent.value.forEach((account, index) => {
    const accountAddress = addresses[index]!;
    captureRows.set(accountAddress, account);
    if (!account) {
      if (accountAddress === MIMIR_NATIVE_CLOCK_ADDRESS) {
        betaError("RPC_CONTEXT_MISMATCH", "live-refresh cohort Clock is missing", accountAddress);
      }
      if ((!dynamicAddressSet.has(accountAddress) && !optionalAddressSet.has(accountAddress)) || requiredAddresses.has(accountAddress)) {
        betaError("PLAN_STALE", "live-refresh account is missing", accountAddress);
      }
      return;
    }
    rows.set(accountAddress, account);
  });
  if (dynamicAddresses.length > 0 || witnessPda !== undefined) {
    const clock = rows.get(MIMIR_NATIVE_CLOCK_ADDRESS);
    const clockView = clock && clock.data.length === 40 ? new DataView(clock.data.buffer, clock.data.byteOffset, 40) : null;
    if (!clock || !clockView || clock.owner !== "Sysvar1111111111111111111111111111111111111" || clock.executable ||
        clockView.getBigUint64(0, true) !== coherent.slot || clockView.getBigInt64(32, true) < 0n) {
      betaError("RPC_CONTEXT_MISMATCH", "live-refresh cohort Clock is not authentic");
    }
    const context = { observedSlot: coherent.slot, observedUnixTimestamp: clockView.getBigInt64(32, true) };
    pools = pools.map((pool) => {
      if (pool.creation.adapterType !== 0 && pool.creation.adapterType !== 1 && pool.creation.adapterType !== 3) return pool;
      const descriptors = mimirBetaAllCaptureScanDescriptors().filter((entry) =>
        entry.descriptorId === pool.descriptorId && entry.descriptorHash === pool.descriptorHash);
      if (descriptors.length !== 1) betaError("PLAN_STALE", "live-refresh capture descriptor is no longer exact", pool.pool);
      const primary = rows.get(pool.pool) ?? betaError("PLAN_STALE", "live-refresh pool is missing", pool.pool);
      const readPlan = deriveMimirBetaCaptureReadPlan({ descriptor: descriptors[0]!, primary,
        pair: { baseMint: pool.baseMint, quoteMint: pool.quoteMint }, context });
      const closure = (plan: typeof readPlan) => canonicalJson({ all: [...plan.allAddresses],
        auxiliary: plan.auxiliary.map((node) => [node.address, node.role, node.index]) } as never);
      if (closure(readPlan) !== closure(pool.readPlan)) {
        if (coherent.slot <= pool.readPlan.context.observedSlot || readPlan.primaryDataSha256 === pool.readPlan.primaryDataSha256) betaError("PLAN_STALE", "live-refresh capture closure changed", pool.pool);
        throw new MimirBetaStalePreparationError({ reason: "source-drift", address: pool.pool,
          observedSlot: pool.readPlan.context.observedSlot, currentSlot: coherent.slot,
          observedUnixTimestamp: pool.readPlan.context.observedUnixTimestamp, currentUnixTimestamp: context.observedUnixTimestamp });
      }
      return { ...pool, readPlan };
    });
  }
  if (monoSourceIndex !== undefined && pools[monoSourceIndex]!.creation.adapterType === 3) {
    const selected = pools[monoSourceIndex]!; const observation = observations[monoSourceIndex]!;
    const pool = exactProgramAccount(rows.get(selected.pool), METEORA_DLMM_PROGRAM, 904, "DLMM pool");
    const oracle = rows.get(observation);
    if (!oracle || oracle.owner !== METEORA_DLMM_PROGRAM || oracle.executable || oracle.data.length < 32 ||
        !bytesEqual(pool.data.subarray(0, 8), Uint8Array.of(33, 11, 49, 98, 181, 101, 177, 13)) ||
        !bytesEqual(pool.data.subarray(552, 584), addressBytes(observation)) ||
        !bytesEqual(oracle.data.subarray(0, 8), Uint8Array.of(139, 194, 131, 179, 140, 179, 229, 244))) {
      betaError("PLAN_STALE", "DLMM pool/oracle identity changed", observation);
    }
  }
  if (monoSourceIndex !== undefined && pools[monoSourceIndex]!.creation.adapterType === 1) {
    const selected = pools[monoSourceIndex]!; const observation = observations[monoSourceIndex]!;
    const pool = exactProgramAccount(rows.get(selected.pool), selected.programId, 1_544, "CLMM pool");
    const oracle = rows.get(observation);
    if (!oracle || oracle.owner !== selected.programId || oracle.executable || oracle.data.length !== 4_483 ||
        !bytesEqual(pool.data.subarray(0, 8), Uint8Array.of(247, 237, 227, 245, 215, 195, 222, 70)) ||
        !bytesEqual(pool.data.subarray(201, 233), addressBytes(observation)) ||
        !bytesEqual(oracle.data.subarray(0, 8), Uint8Array.of(122, 174, 197, 53, 129, 9, 165, 132)) ||
        !bytesEqual(oracle.data.subarray(19, 51), addressBytes(selected.pool))) {
      betaError("PLAN_STALE", "CLMM pool/oracle identity changed", observation);
    }
  }
  const program = dependencies.deployment.mimirProgramId;
  const registryAccount = exactProgramAccount(rows.get(canonical.registry[0]), program, 128, "registry");
  const registry = await decodeMimirBetaRegistryContext(canonical.registry[0], registryAccount.data);
  if (registry.bump !== canonical.registry[1] || registry.status !== 0 || registry.registryEpoch === 0n ||
      registry.emergencyAuthority !== null || registry.supportedAdapterMask === 0n ||
      (registry.supportedAdapterMask & ~0xdfn) !== 0n || registry.minFeedConfigVersion > 1 ||
      registry.supportedAdapterVersionMasks.some((versions, adapter) => {
        const enabled = (registry.supportedAdapterMask & (1n << BigInt(adapter))) !== 0n;
        return !enabled ? versions !== 0 : versions !== 0 && versions !== 1 &&
          !(sourceAdapterSupportsVersion(adapter, 1) && versions === 3);
      })) {
    betaError("PLAN_STALE", "registry is not canonical and active");
  }
  const feedAccount = exactProgramAccount(rows.get(pdas.feed[0]), program, 352, "feed config");
  const planAccount = exactProgramAccount(rows.get(pdas.sourcingPlan[0]), program, 320, "sourcing plan");
  let feed; let plan;
  try { feed = decodeMimirBetaLiveFeed(feedAccount.data); plan = await decodeMimirBetaLivePlan(planAccount.data); }
  catch { return betaError("PLAN_STALE", "live-refresh feed/plan codec rejected state"); }
  if (feed.lifecycleState !== 3 || feed.bump !== pdas.feed[1] || plan.bump !== pdas.sourcingPlan[1] || !bytesEqual(feed.feedId, addressBytes(feedId)) ||
      !bytesEqual(plan.feedId, addressBytes(feedId)) || !bytesEqual(feed.baseMint, addressBytes(first.baseMint)) ||
      !bytesEqual(feed.quoteMint, addressBytes(first.quoteMint)) || !bytesEqual(feed.defaultSourcingPlan, addressBytes(pdas.sourcingPlan[0])) ||
      !bytesEqual(plan.baseMint, addressBytes(first.baseMint)) || !bytesEqual(plan.quoteMint, addressBytes(first.quoteMint)) ||
      (nativeSourceSet ? plan.minSources > pools.length : plan.minSources !== pools.length) || registry.registryEpoch < feed.registryEpoch ||
      (registry.supportedAdapterMask & plan.adapterMask) !== plan.adapterMask) betaError("PLAN_STALE", "live-refresh feed/plan identity mismatch");
  const physicalAccounts: MimirBetaPhysicalAccountFact[] = physicalAddresses.map((addressValue) => {
    const account = rows.get(addressValue) ?? betaError("PLAN_STALE", "static account missing", addressValue);
    return { address: addressValue, owner: account.owner, executable: account.executable };
  });
  const sourceHeaders = sourcePdas.map((entry, index) => {
    const account = exactProgramAccount(rows.get(entry.sourceConfig[0]), program, 384, `source config ${index}`);
    try { return decodeMimirBetaLiveSource(account.data); }
    catch { return betaError("PLAN_STALE", `source ${index} codec rejected state`); }
  });
  const authoritativeSources = sourceHeaders.map((source) => ({ ...source,
    adapterType: source.adapterType as MimirBetaCompactSourceArgs["adapterType"], direction: source.direction as MimirBetaCompactSourceArgs["direction"],
    adapterVersion: source.adapterVersion as MimirBetaAdapterVersion, feedId, programId: bytesAddress(source.programId), poolOrMarket: bytesAddress(source.poolOrMarket),
    baseVault: bytesAddress(source.baseVault), quoteVault: bytesAddress(source.quoteVault), tokenProgram: bytesAddress(source.tokenProgram),
    vaultAuthority: bytesAddress(source.vaultAuthority) }));
  const dlmmIndices = pools.flatMap((pool, index) => pool.creation.adapterType === 3 ? [index] : []);
  const matches: { pools: MimirBetaEligiblePool[]; artifacts: Awaited<ReturnType<typeof buildMimirBetaClassicSourceArtifacts>> }[] = [];
  for (let combo = 0; combo < 1 << dlmmIndices.length; combo++) {
    const candidatePools = pools.map((pool, index) => {
      const bit = dlmmIndices.indexOf(index);
      return bit < 0 ? pool : { ...pool, creation: { ...pool.creation,
        bindingVariant: (combo >> bit) & 1 ? "routeable" as const : "direct" as const } };
    });
    const artifactPools = candidatePools.map((pool, index) => {
      const source = sourceHeaders[index]!;
      if ((capturedConditions[index]! & MIMIR_COND.DEPTH_BELOW_FLOOR) === 0 &&
          (pool.minLiquidityNative < source.minLiquidityNative || pool.minDepthTo50BpsNative < source.minDepthTo50BpsNative)) {
        betaError("PLAN_STALE", `source ${index} capacity fell below configured floor`);
      }
      return { ...pool, minLiquidityNative: source.minLiquidityNative, minDepthTo50BpsNative: source.minDepthTo50BpsNative };
    });
    const candidate = await buildMimirBetaClassicSourceArtifacts({ programId: program, feedId, baseMint: first.baseMint,
      quoteMint: first.quoteMint, pools: artifactPools, physicalAccounts, authoritativeSources });
    if (bytesEqual(candidate.sourceSetRoot, plan.sourceSetHash) && bytesEqual(candidate.staticAccountsRoot, plan.accountsHash) &&
        candidate.adapterMask === plan.adapterMask && bytesEqual(feed.sourceSetHash, plan.sourceSetHash)) {
      matches.push({ pools: candidatePools, artifacts: candidate });
    }
  }
  if (matches.length !== 1) betaError("PLAN_STALE", "live-refresh Merkle roots or adapter mask changed");
  pools = matches[0]!.pools; const artifacts = matches[0]!.artifacts;
  const adapterAccounts = await Promise.all(pools.map(async (pool, index) => [
    ...await freshAdapterAccounts(pool, captureRows),
    ...((nativeSourceSet || monoSourceIndex === index) && (pool.creation.adapterType === 1 || pool.creation.adapterType === 3)
      ? [observations[index]!, ...(pool.creation.adapterType === 3 ? [METEORA_DLMM_PROGRAM, METEORA_DLMM_PROGRAMDATA] : [])]
      : []),
  ]));
  const sourceStates = sourcePdas.map((entry, index) => {
    const ringAccount = exactProgramAccount(rows.get(entry.sourceRing[0]), program, 544, `source ring ${index}`);
    const source = sourceHeaders[index]!; let ring;
    try { ring = decodeMimirBetaLiveRing(ringAccount.data); }
    catch { return betaError("PLAN_STALE", `source ${index} codec rejected state`); }
    const pool = pools[index]!; const artifact = artifacts.artifacts[index]!;
    const rawVersionMask = registry.supportedAdapterVersionMasks[source.adapterType] ?? 0;
    const effectiveVersionMask = rawVersionMask === 0 ? 1 : rawVersionMask;
    if (source.status !== 0 || (ring.status !== 0 && ring.status !== 2) || source.bump !== entry.sourceConfig[1] || ring.bump !== entry.sourceRing[1] || source.sourceIndex !== index || ring.sourceIndex !== index ||
        !sourceAdapterSupportsVersion(source.adapterType, source.adapterVersion) || source.adapterVersion !== pool.creation.adapterVersion || source.sourceConfigRevision <= 0n || source.sourceSetRevision <= 0n ||
        (registry.supportedAdapterMask & (1n << BigInt(source.adapterType))) === 0n ||
        (effectiveVersionMask & (1 << source.adapterVersion)) === 0 ||
        ring.ringVersion !== plan.ringVersion || ring.adapterType !== source.adapterType || ring.sourceConfigRevision !== source.sourceConfigRevision ||
        ring.sourceSetRevision !== source.sourceSetRevision || !bytesEqual(source.feedId, addressBytes(feedId)) ||
        !bytesEqual(ring.feedId, addressBytes(feedId)) || !bytesEqual(ring.sourceConfig, addressBytes(entry.sourceConfig[0])) ||
        !bytesEqual(ring.poolOrMarket, addressBytes(pool.pool)) || !bytesEqual(ring.selectedPlanHash, plan.planHash) ||
        source.adapterType !== pool.creation.adapterType || source.direction !== artifact.source.direction ||
        source.venueGroup !== artifact.source.venueGroup || source.operatorGroup !== artifact.source.operatorGroup ||
        source.liquidityOwnerGroup !== artifact.source.liquidityOwnerGroup || source.routeCorrelationGroup !== artifact.source.routeCorrelationGroup ||
        source.quoteAssetGroup !== artifact.source.quoteAssetGroup || source.bridgeOrWrapperGroup !== artifact.source.bridgeOrWrapperGroup ||
        source.oracleSourceClass !== artifact.source.oracleSourceClass || source.upgradeAuthorityGroup !== artifact.source.upgradeAuthorityGroup ||
        source.maxSourceWeightBps !== artifact.source.maxSourceWeightBps || source.minLiquidityNative !== artifact.source.minLiquidityNative ||
        source.minDepthTo50BpsNative !== artifact.source.minDepthTo50BpsNative ||
        !bytesEqual(source.programId, addressBytes(pool.programId)) || !bytesEqual(source.poolOrMarket, addressBytes(pool.pool)) ||
        !bytesEqual(source.baseVault, addressBytes(pool.baseVault)) || !bytesEqual(source.quoteVault, addressBytes(pool.quoteVault)) ||
        !bytesEqual(source.baseMint, addressBytes(pool.baseMint)) || !bytesEqual(source.quoteMint, addressBytes(pool.quoteMint)) ||
        !bytesEqual(source.tokenProgram, addressBytes(pool.creation.tokenProgramId)) ||
        !bytesEqual(source.vaultAuthority, addressBytes(pool.creation.vaultAuthority))) betaError("PLAN_STALE", `source ${index} identity/revision changed`);
    return { source, ring };
  });
  // Both optional versions were fetched once; only authenticated pool bytes choose the instruction PDA.
  const mixedTemporal = mixedTemporalCandidates.map((entry, index) => {
    if (!entry || !entry.reserveModule) return entry;
    const pool = pools[index]!, source = sourceHeaders[index]!;
    const account = exactProgramAccount(rows.get(pool.pool), METEORA_DAMM_V2_PROGRAM, 1112, "DAMM pool");
    const baseIsA = bytesEqual(account.data.subarray(168, 200), addressBytes(pool.baseMint));
    if (source.adapterVersion !== 0 || bytesAddress(source.tokenProgram) !== "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" ||
        !bytesEqual(account.data.subarray(168, 200), addressBytes(baseIsA ? pool.baseMint : pool.quoteMint)) ||
        !bytesEqual(account.data.subarray(200, 232), addressBytes(baseIsA ? pool.quoteMint : pool.baseMint)) ||
        !bytesEqual(account.data.subarray(232, 264), addressBytes(baseIsA ? pool.baseVault : pool.quoteVault)) ||
        !bytesEqual(account.data.subarray(264, 296), addressBytes(baseIsA ? pool.quoteVault : pool.baseVault)))
      betaError("PLAN_STALE", "DAMM pool/token roles changed", pool.pool);
    const version = selectMimirDammTemporalVersion(account.data);
    return { ...entry, version, module: version === 3 ? entry.reserveModule : entry.module };
  });
  return { feedId, pdas, canonical, registry, feed, plan, coherentSlot: coherent.slot, rows, sourcePdas, artifacts, sourceStates, witnessPda,
    pools, adapterAccounts, temporalModulePda, mixedTemporal, mixedMarker, generationCluster,
    cpmmPins: [RAYDIUM_CPMM_PROGRAM, RAYDIUM_CPMM_PROGRAMDATA] as const };
}

/** @internal Cold strong OnlyB: tag 77 cannot yet yield a qualifying interval; liveRefresh exposes it as typed warming. */
export class MimirBetaDammOnlyBWarming extends Error {
  constructor(readonly feedId: Uint8Array, readonly remainingWarmupSeconds: bigint | null,
    readonly refreshOnlyInstructions: readonly MimirBetaInstruction[]) {
    super("Mimir DAMM OnlyB interval warming");
  }
}

/** @internal Warmup left before tag 77 can publish a qualifying OnlyB interval; null once it can. */
export function mimirDammOnlyBColdWarming(prior: Pick<ReturnType<typeof decodeMimirBrowserSourceTemporalModuleV1>["dammOnlyBTail"], "anchor" | "pendingAnchor" | "publication"> | null,
  clockUnixTs: bigint): { remainingWarmupSeconds: bigint | null } | null {
  if (prior?.publication) return null;
  const anchor = prior?.pendingAnchor ?? prior?.anchor ?? null;
  if (!anchor) return { remainingWarmupSeconds: null };
  const elapsed = clockUnixTs - anchor.unixTs;
  return elapsed < SOURCE_TEMPORAL_MODULE_V1.minimumSpanSeconds
    ? { remainingWarmupSeconds: SOURCE_TEMPORAL_MODULE_V1.minimumSpanSeconds - elapsed } : null;
}

/** @internal Checks a strong tag-82 post-image exactly (O1 block and witness) and returns the legacy view the mono core verifies. */
export function unwrapMimirStrongOnlyB(args: { programId: Address; tag82: MimirBetaInstruction; module: Address; witnessPda: readonly [Address, number];
  postSnapshot: MimirBetaAccount; feedConfig: Uint8Array; sourcingPlan: Uint8Array; sourceConfig: Uint8Array; moduleData: Uint8Array;
  wireAge: number; previousWitness: MimirBetaAccount | null; witness: MimirBetaAccount }): { tag82: MimirBetaInstruction; postSnapshot: MimirBetaAccount } {
  const [module, witness] = args.tag82.accounts.slice(6);
  if (args.tag82.accounts.length !== 8 || module?.address !== args.module || module.isWritable || module.isSigner ||
      witness?.address !== args.witnessPda[0] || !witness.isWritable || witness.isSigner || args.witness.address !== args.witnessPda[0] ||
      args.witness.owner !== args.programId || args.witness.executable ||
      (args.previousWitness !== null && (args.previousWitness.owner !== args.programId || args.previousWitness.executable))) {
    betaError("SIMULATION_FAILED", "strong OnlyB account vector mismatch");
  }
  const legacy = Uint8Array.from(args.postSnapshot.data); legacy.fill(0, 156, 188);
  let predicted: ReturnType<typeof predictStrongOnlyBPostImage>;
  try {
    predicted = predictStrongOnlyBPostImage({ legacySnapshot: legacy, feedConfig: args.feedConfig, sourcingPlan: args.sourcingPlan,
      sourceConfig: args.sourceConfig, module: args.moduleData, wireAge: args.wireAge,
      witness: args.previousWitness?.data ?? initOnlyBWitness(args.witnessPda[1]) });
  } catch { return betaError("SIMULATION_FAILED", "strong OnlyB post-image is not predictable"); }
  if (!bytesEqual(predicted.snapshot, args.postSnapshot.data) || !bytesEqual(predicted.witness, args.witness.data)) {
    betaError("SIMULATION_FAILED", "strong OnlyB post-image mismatch");
  }
  return { tag82: { ...args.tag82, accounts: args.tag82.accounts.slice(0, 6) }, postSnapshot: { ...args.postSnapshot, data: legacy } };
}

async function prepareMimirBetaLiveRefreshInternal(
  dependencies: MimirBetaLiveDependencies,
  args: PrepareMimirBetaLiveRefreshArgs,
  mono?: Readonly<{ maxObservationAgeSlots: number; maxTwapAgeSlots: number;
    proofRequirement?: PrepareMimirBetaMonoPoolRefreshArgs["proofRequirement"]; strongOnlyB?: boolean }>,
  cohort?: MimirBetaMonoSimulationCohort,
  commitment: "confirmed" | "finalized" = "finalized",
): Promise<Readonly<{ prepared: MimirBetaPreparedLiveRefresh; evidence: MimirBetaMonoPoolPreparationEvidence | null }>> {
  if (mono?.proofRequirement !== undefined && mono.proofRequirement !== "damm-onlyb-interval-v1" &&
      mono.proofRequirement !== "cpmm-quiet-interval-v2") {
    betaError("INVALID_ARGUMENT", "unsupported mono proof requirement");
  }
  let payer: Address;
  try { payer = address(args.payer); } catch { return betaError("INVALID_ARGUMENT", "live-refresh payer is invalid"); }
  if (!Array.isArray(args.pools) || args.pools.length < 1 || args.pools.length > 5 ||
      !Number.isSafeInteger(args.sourceIndex) || args.sourceIndex < 0 || args.sourceIndex >= args.pools.length ||
      !Number.isSafeInteger(args.minSlotGap) || args.minSlotGap < 0 || args.minSlotGap > 0xffff) {
    betaError("INVALID_ARGUMENT", "live-refresh bounds are invalid");
  }
  if (mono && (args.pools.length !== 1 || args.sourceIndex !== 0 || args.minSlotGap !== 1 ||
      !Number.isInteger(mono.maxObservationAgeSlots) || mono.maxObservationAgeSlots <= 0 || mono.maxObservationAgeSlots > 0xffff ||
      !Number.isInteger(mono.maxTwapAgeSlots) || mono.maxTwapAgeSlots <= 0 || mono.maxTwapAgeSlots > 0xffff)) {
    betaError("INVALID_ARGUMENT", "mono refresh bounds are invalid");
  }
  const loaded = await loadMimirBetaExistingLiveFeed(dependencies, args.pools, mono ? args.sourceIndex : undefined,
    false, commitment, mono?.proofRequirement, false, args.feedId, mono?.strongOnlyB === true);
  const { pools, feedId, pdas, canonical, rows, sourcePdas, artifacts, sourceStates, plan } = loaded;
  const selected = pools[args.sourceIndex]!;
  if (mono && selected.creation.adapterType !== 1 && selected.creation.adapterType !== 2 && selected.creation.adapterType !== 3 &&
      selected.creation.adapterType !== MIMIR_METEORA_DAMM_V2_ADAPTER_TYPE) {
    betaError("INVALID_ARGUMENT", "mono refresh requires one supported native or DAMM-v2 pool");
  }
  const program = dependencies.deployment.mimirProgramId;
  const [RAYDIUM_CPMM_PROGRAM, RAYDIUM_CPMM_PROGRAMDATA] = loaded.cpmmPins;
  const targetArtifact = artifacts.artifacts[args.sourceIndex]!; const targetState = sourceStates[args.sourceIndex]!;
  let instruction: MimirBetaInstruction;
  try {
    instruction = await buildMimirBetaLiveRefreshInstruction({
      payer, sourceRing: targetArtifact.sourceRing, sourceConfig: targetArtifact.sourceConfig,
      feedConfig: pdas.feed[0], sourcingPlan: pdas.sourcingPlan[0], registry: canonical.registry[0],
      adapterType: selected.creation.adapterType,
      adapterVersion: selected.creation.adapterVersion,
      adapterAccounts: loaded.adapterAccounts[args.sourceIndex]!, cluster: loaded.generationCluster,
      ...(loaded.temporalModulePda === undefined ? {} : { sourceTemporalRoles: {
        module: loaded.temporalModulePda[0],
        sourceProgram: selected.creation.adapterType === 2 ? RAYDIUM_CPMM_PROGRAM : METEORA_DAMM_V2_PROGRAM,
        sourceProgramData: selected.creation.adapterType === 2 ? RAYDIUM_CPMM_PROGRAMDATA : METEORA_DAMM_V2_PROGRAMDATA,
      } }),
      refresh: { feedId: addressBytes(feedId), sourceIndex: args.sourceIndex, ringVersion: plan.ringVersion,
        minSlotGap: args.minSlotGap, expectedSourceConfigRevision: targetState.source.sourceConfigRevision,
        expectedSourceSetRevision: targetState.source.sourceSetRevision, expectedPrevNewestSlot: targetState.ring.newestSlot,
        expectedPlanHash: plan.planHash },
      sourceSetSiblings: targetArtifact.sourceRootProof, accountsSiblings: targetArtifact.accountRootProof, programId: program,
    });
  } catch { return betaError("PROGRAM_ABI_MISMATCH", "tag-77 builder rejected exact native vector"); }
  const instructions: MimirBetaInstruction[] = [instruction];
  let previousSnapshot: MimirBetaAccount | undefined; let previousTwap: MimirBetaAccount | undefined;
  if (mono) {
    previousSnapshot = exactProgramAccount(rows.get(pdas.snapshot[0]), program, 512, "feed snapshot");
    previousTwap = exactProgramAccount(rows.get(pdas.twap[0]), program, 640, "feed TWAP");
    const { snapshotRevision, twapRevision } = readMimirMonoPreviousRevisions(previousSnapshot.data, previousTwap.data);
    if (selected.creation.adapterType === MIMIR_METEORA_DAMM_V2_ADAPTER_TYPE || mono.proofRequirement === "cpmm-quiet-interval-v2") {
      instructions.push(buildMimirBetaClassicAtomicLiteSnapshotInstruction({ programId: program, snapshot: pdas.snapshot[0],
        feedConfig: pdas.feed[0], registry: canonical.registry[0], sourcingPlan: pdas.sourcingPlan[0],
        sources: [{ sourceConfig: targetArtifact.sourceConfig, sourceRing: targetArtifact.sourceRing }],
        feedId: addressBytes(feedId), maxObservationAgeSlots: mono.maxObservationAgeSlots,
        previousSnapshotRevision: snapshotRevision, nextSnapshotRevision: snapshotRevision + 1n,
        expectedSourceSetRevision: targetState.source.sourceSetRevision, expectedPlanHash: plan.planHash }));
    } else {
      instructions.push(buildMimirBetaMonoPoolTwapInstruction({ programId: program, snapshot: pdas.snapshot[0], feedConfig: pdas.feed[0],
        registry: canonical.registry[0], sourcingPlan: pdas.sourcingPlan[0], feedTwap: pdas.twap[0], sourceConfig: targetArtifact.sourceConfig,
        sourceRing: targetArtifact.sourceRing, feedId: addressBytes(feedId), twapVersion: 0,
        maxObservationAgeSlots: mono.maxObservationAgeSlots, previousTwapRevision: twapRevision, nextTwapRevision: twapRevision + 1n,
        maxTwapAgeSlots: mono.maxTwapAgeSlots, previousSnapshotRevision: snapshotRevision, nextSnapshotRevision: snapshotRevision + 1n }));
    }
  }
  let witnessInit: MimirBetaInstruction | null = null;
  if (mono?.strongOnlyB) {
    if (selected.creation.adapterType !== MIMIR_METEORA_DAMM_V2_ADAPTER_TYPE || !loaded.witnessPda || !loaded.temporalModulePda) {
      betaError("INVALID_ARGUMENT", "strong OnlyB requires one DAMM-v2 OnlyB source");
    }
    const temporal = rows.get(loaded.temporalModulePda[0]);
    const prior = temporal ? decodeMimirBrowserSourceTemporalModuleV1(temporal.data,
      decodeMimirBrowserSourceRingV1(rows.get(targetArtifact.sourceRing)!.data)).dammOnlyBTail : null;
    const clock = rows.get(MIMIR_NATIVE_CLOCK_ADDRESS);
    if (!clock || clock.data.length !== 40) betaError("RPC_CONTEXT_MISMATCH", "live-refresh cohort Clock is not authentic");
    const warming = mimirDammOnlyBColdWarming(prior, new DataView(clock!.data.buffer, clock!.data.byteOffset, 40).getBigInt64(32, true));
    if (warming) throw new MimirBetaDammOnlyBWarming(addressBytes(feedId), warming.remainingWarmupSeconds,
      warming.remainingWarmupSeconds === null ? [instruction] : []);
    const tag82 = instructions[1]!;
    instructions[1] = { ...tag82, accounts: [...tag82.accounts, { address: loaded.temporalModulePda[0], isSigner: false, isWritable: false },
      { address: loaded.witnessPda[0], isSigner: false, isWritable: true }] };
    if (!rows.has(loaded.witnessPda[0])) witnessInit = { programAddress: program, data: Uint8Array.of(85, ...addressBytes(feedId)), accounts: [
      { address: payer, isSigner: true, isWritable: true }, { address: loaded.witnessPda[0], isSigner: false, isWritable: true },
      { address: pdas.feed[0], isSigner: false, isWritable: false }, { address: SYSTEM_PROGRAM, isSigner: false, isWritable: false }] };
  }
  const executed = [...(witnessInit ? [witnessInit] : []), ...instructions];
  const blockhash = cohort ? await cohort.blockhash :
    parseBlockhash(await dependencies.rpc.getLatestBlockhash({ commitment }).send());
  let transaction = cohort ? null : await compileMimirBetaTransactionV1({ feePayer: payer, recentBlockhash: blockhash.blockhash,
    lastValidBlockHeight: blockhash.lastValidBlockHeight, instructions: executed });
  if (transaction && (transaction.requiredSigners.length !== 1 || transaction.requiredSigners[0] !== payer)) {
    betaError("PROGRAM_ABI_MISMATCH", "live refresh must have exactly one payer signer");
  }
  let simulation: MimirBetaSimulationFacts;
  let monoEvidence: MimirBetaMonoPoolPreparationEvidence | null = null;
  if (mono) {
    const selectedObservation = selected.creation.adapterType === MIMIR_METEORA_DAMM_V2_ADAPTER_TYPE
      ? undefined : loaded.adapterAccounts[args.sourceIndex]!.at(selected.creation.adapterType === 3 ? -3 : -1)!;
    const token2022MintAddress = (selected.creation.adapterType === 1 || selected.creation.adapterType === 3) && selected.creation.adapterVersion === 1
      ? selected.creation.token2022Mint ?? betaError("PLAN_STALE", "Token-2022 source mint binding is missing", selected.pool)
      : null;
    if (token2022MintAddress !== null && token2022MintAddress !== selected.baseMint && token2022MintAddress !== selected.quoteMint) {
      betaError("PLAN_STALE", "Token-2022 source mint binding is invalid", selected.pool);
    }
    const token2022VaultAddress = token2022MintAddress === null ? null
      : token2022MintAddress === selected.baseMint ? selected.baseVault : selected.quoteVault;
    const temporalModuleAddress = loaded.temporalModulePda?.[0];
    const temporalSourceProgram = selected.creation.adapterType === 2 ? RAYDIUM_CPMM_PROGRAM : METEORA_DAMM_V2_PROGRAM;
    const temporalSourceProgramData = selected.creation.adapterType === 2 ? RAYDIUM_CPMM_PROGRAMDATA : METEORA_DAMM_V2_PROGRAMDATA;
    const postAddresses = [pdas.snapshot[0], pdas.twap[0], targetArtifact.sourceRing, pdas.feed[0], pdas.sourcingPlan[0],
      targetArtifact.sourceConfig, canonical.registry[0], selected.pool, ...(selectedObservation ? [selectedObservation] : []), MIMIR_NATIVE_CLOCK_ADDRESS,
      ...(token2022MintAddress === null ? [] : [token2022MintAddress, token2022VaultAddress!]),
      ...(temporalModuleAddress === undefined ? [] : [temporalModuleAddress, temporalSourceProgram, temporalSourceProgramData]),
      ...(mono.strongOnlyB ? [loaded.witnessPda![0]] : [])] as const;
    const simulated = await (cohort
      ? cohort.simulate({ instructions: executed, minContextSlot: loaded.coherentSlot, expectedProgram: program, addresses: postAddresses })
      : simulateExactPostAccounts(dependencies.rpc, transaction!.serializedTransaction, loaded.coherentSlot, program, postAddresses, commitment))
      .catch((error: unknown) => proveMimirBetaPreparationDrift(dependencies.rpc, rows, loaded.coherentSlot, program, commitment, error, executed));
    if (cohort) transaction = (simulated as Awaited<ReturnType<MimirBetaMonoSimulationCohort["simulate"]>>).transaction;
    simulation = simulated.simulation;
    if ([pdas.snapshot[0], pdas.twap[0], targetArtifact.sourceRing, ...(temporalModuleAddress === undefined ? [] : [temporalModuleAddress])]
      .some((entry) => simulated.outsideSimulation.has(entry))) betaError("SIMULATION_FAILED", "mono simulation omitted a post-proof account");
    const simulatedByAddress = new Map(postAddresses.map((entry, index) => [entry, simulated.accounts[index]!]));
    const postSnapshot = simulatedByAddress.get(pdas.snapshot[0]);
    const postTwap = simulatedByAddress.get(pdas.twap[0]);
    const postRing = simulatedByAddress.get(targetArtifact.sourceRing);
    const simulatedFeed = simulatedByAddress.get(pdas.feed[0]);
    const simulatedPlan = simulatedByAddress.get(pdas.sourcingPlan[0]);
    const simulatedSource = simulatedByAddress.get(targetArtifact.sourceConfig);
    const simulatedRegistry = simulatedByAddress.get(canonical.registry[0]);
    const simulatedPool = simulatedByAddress.get(selected.pool);
    const simulatedObservation = selectedObservation === undefined ? undefined : simulatedByAddress.get(selectedObservation);
    const simulatedClock = simulatedByAddress.get(MIMIR_NATIVE_CLOCK_ADDRESS);
    const simulatedToken2022Mint = token2022MintAddress === null ? undefined : simulatedByAddress.get(token2022MintAddress);
    const simulatedToken2022Vault = token2022VaultAddress === null ? undefined : simulatedByAddress.get(token2022VaultAddress);
    const simulatedTemporalModule = temporalModuleAddress === undefined ? undefined : simulatedByAddress.get(temporalModuleAddress);
    const simulatedTemporalProgram = temporalModuleAddress === undefined ? undefined : simulatedByAddress.get(temporalSourceProgram);
    const simulatedTemporalProgramData = temporalModuleAddress === undefined ? undefined : simulatedByAddress.get(temporalSourceProgramData);
    const emptyTemporalAccount = (moduleAddress: Address): MimirBetaAccount => ({ address: moduleAddress,
      owner: SYSTEM_PROGRAM, executable: false, lamports: 0n, data: new Uint8Array() });
    const previousTemporalModule = temporalModuleAddress === undefined ? undefined
      : rows.get(temporalModuleAddress) ?? emptyTemporalAccount(temporalModuleAddress);
    const postTemporalModule = temporalModuleAddress === undefined ? undefined
      : simulatedTemporalModule ?? emptyTemporalAccount(temporalModuleAddress);
    const sourceProgramGeneration = temporalModuleAddress === undefined ? undefined : rows.get(temporalSourceProgram);
    const sourceProgramDataGeneration = temporalModuleAddress === undefined ? undefined : rows.get(temporalSourceProgramData);
    const ammConfigs = selected.creation.staticAccounts.filter(({ role }) => role === "amm-config");
    if ((selected.creation.adapterType === 1 || selected.creation.adapterType === 2) && ammConfigs.length !== 1) {
      betaError("PROGRAM_ABI_MISMATCH", "Raydium amm-config binding is not exact");
    }
    try {
      const proofPlan = decodeSourcingPlanHeader(simulatedPlan!.data);
      const proofSource = decodeSourceConfigHeader(simulatedSource!.data);
      const u16 = (value: number) => Uint8Array.of(value & 0xff, value >> 8);
      const selectedDynamic = loaded.adapterAccounts[args.sourceIndex]!.slice(selected.creation.staticAccounts.length,
        selected.creation.adapterType === 3 ? -3 : selected.creation.adapterType === 1 ? -1 : undefined);
      const activeIndex = selected.creation.adapterType === 3
        ? Math.floor(new DataView(simulatedPool!.data.buffer, simulatedPool!.data.byteOffset).getInt32(76, true) / 70) : 0;
      const binIndexes = selected.creation.adapterType === 3
        ? (selectedDynamic.length === 1 ? [activeIndex] : [activeIndex - 1, activeIndex, activeIndex + 1]) : [];
      const clmmTickStarts = selected.creation.adapterType === 1 ? (() => {
        const poolView = new DataView(simulatedPool!.data.buffer, simulatedPool!.data.byteOffset);
        const tick = poolView.getInt32(269, true); const spacing = poolView.getUint16(235, true);
        const span = spacing * 60; const active = Math.floor(tick / span) * span;
        return [active - span, active, active + span];
      })() : [];
      const proofObservationIdentity = selected.creation.adapterType === MIMIR_METEORA_DAMM_V2_ADAPTER_TYPE
        ? Promise.resolve(undefined)
        : selected.creation.adapterType === 1
        ? Promise.resolve(bytesAddress(simulatedPool!.data.subarray(201, 233)))
        : deriveMimirBetaPda({ programId: selected.creation.adapterType === 3 ? METEORA_DLMM_PROGRAM : bytesAddress(proofSource.programId),
          seed: selected.creation.adapterType === 3 ? "oracle" : "observation", values: [proofSource.poolOrMarket] });
      const [proofPlanPda, proofObservation, ...proofBinPdas] = await Promise.all([
        deriveMimirBetaPda({ programId: program, seed: "sourcing_plan",
          values: [addressBytes(feedId), u16(proofPlan.planId), u16(proofPlan.planVersion)] }),
        proofObservationIdentity,
        ...clmmTickStarts.map((start) => deriveMimirBetaPda({ programId: bytesAddress(proofSource.programId), seed: "tick_array",
          values: [proofSource.poolOrMarket, i32Be(start)] })),
        ...binIndexes.map(index => deriveMimirBetaPda({ programId: METEORA_DLMM_PROGRAM, seed: "bin_array",
          values: [proofSource.poolOrMarket, i64Le(index)] })),
      ]);
      const proofClmmTickPdas = proofBinPdas.splice(0, clmmTickStarts.length);
      const strong = mono.strongOnlyB ? unwrapMimirStrongOnlyB({ programId: program, tag82: instructions[1]!, module: temporalModuleAddress!,
        witnessPda: loaded.witnessPda!, postSnapshot: postSnapshot!, feedConfig: simulatedFeed!.data, sourcingPlan: simulatedPlan!.data,
        sourceConfig: simulatedSource!.data, moduleData: postTemporalModule!.data, wireAge: mono.maxObservationAgeSlots,
        previousWitness: rows.get(loaded.witnessPda![0]) ?? null, witness: simulatedByAddress.get(loaded.witnessPda![0]) ??
          betaError("SIMULATION_FAILED", "strong OnlyB witness missing from simulation") }) : null;
      verifyMimirMonoPoolRefreshCore({
        programId: program, payer, feedId: addressBytes(feedId), twapVersion: 0,
        cluster: dependencies.deployment.cluster === "mainnet-beta" ? "mainnet" : dependencies.deployment.cluster,
        simulationContextSlot: simulated.simulation.contextSlot,
        tag77: instructions[0]!,
        ...(selected.creation.adapterType === MIMIR_METEORA_DAMM_V2_ADAPTER_TYPE
          ? { proofMode: "damm-onlyb-interval-v1" as const, tag82: strong?.tag82 ?? instructions[1]!, temporalGeneration: {
            sourceProgram: sourceProgramGeneration!, sourceProgramData: sourceProgramDataGeneration!,
          } }
          : mono.proofRequirement === "cpmm-quiet-interval-v2"
            ? { proofMode: "cpmm-quiet-interval-v2" as const, tag82: instructions[1]!, temporalGeneration: {
              sourceProgram: simulatedTemporalProgram!, sourceProgramData: simulatedTemporalProgramData!,
            } }
            : { tag60: instructions[1]! }),
        expectedSiblings: [...targetArtifact.sourceRootProof, ...targetArtifact.accountRootProof],
        accounts: { feedSnapshot: pdas.snapshot[0], feedConfig: pdas.feed[0], registry: canonical.registry[0],
          sourcingPlan: pdas.sourcingPlan[0], feedTwap: pdas.twap[0], sourceConfig: targetArtifact.sourceConfig,
        sourceRing: targetArtifact.sourceRing, baseVault: selected.baseVault, quoteVault: selected.quoteVault,
          poolOrMarket: selected.pool, ...((selected.creation.adapterType === 1 || selected.creation.adapterType === 2)
            ? { ammConfig: ammConfigs[0]!.address } : {}),
          ...(selected.creation.adapterType === 3 ? { dlmmBinArrays: selectedDynamic } : {}),
          ...(temporalModuleAddress === undefined ? {} : { sourceTemporalModule: temporalModuleAddress,
            sourceProgram: temporalSourceProgram, sourceProgramData: temporalSourceProgramData }),
          ...(selectedObservation === undefined ? {} : { observationState: selectedObservation }) },
        previous: { snapshot: previousSnapshot!, twap: previousTwap!, sourceRing: rows.get(targetArtifact.sourceRing)!,
          ...(previousTemporalModule === undefined ? {} : { sourceTemporalModule: previousTemporalModule }) },
        post: { snapshot: strong?.postSnapshot ?? postSnapshot!, twap: postTwap!, sourceRing: postRing!,
          ...(postTemporalModule === undefined ? {} : { sourceTemporalModule: postTemporalModule }) },
        feedConfigAccount: simulatedFeed!, planAccount: simulatedPlan!, sourceAccount: simulatedSource!,
        registryAccount: simulatedRegistry!, pool: simulatedPool!,
        ...(simulatedObservation === undefined ? {} : { observation: simulatedObservation }), clockData: simulatedClock!.data,
        ...(token2022MintAddress === null ? {} : {
          token2022MintAccount: simulatedToken2022Mint!, token2022SelectedVaultAccount: simulatedToken2022Vault!,
        }),
        pdas: { snapshot: pdas.snapshot, feed: pdas.feed, registry: canonical.registry, twap: pdas.twap, plan: proofPlanPda,
          source: sourcePdas[args.sourceIndex]!.sourceConfig, ring: sourcePdas[args.sourceIndex]!.sourceRing,
          ...(loaded.temporalModulePda === undefined ? {} : { temporalModule: loaded.temporalModulePda }),
          ...(proofObservation === undefined ? {} : { observation: proofObservation }),
          ...(proofBinPdas.length ? { dlmmBinArrays: proofBinPdas } : {}),
          ...(proofClmmTickPdas.length ? { clmmTickArrays: proofClmmTickPdas } : {}) },
      });
      const cloneState = (snapshot: MimirBetaAccount, twap: MimirBetaAccount, sourceRing: MimirBetaAccount,
        temporalModule?: MimirBetaAccount) => Object.freeze({ snapshot: cloneMonoAccount(snapshot), twap: cloneMonoAccount(twap),
        sourceRing: cloneMonoAccount(sourceRing), ...(temporalModule === undefined ? {} : {
          sourceTemporalModule: cloneMonoAccount(temporalModule),
        }) });
      monoEvidence = Object.freeze({ programId: program, payer, feedId: Uint8Array.from(addressBytes(feedId)), twapVersion: 0,
        simulationContextSlot: simulated.simulation.contextSlot,
        instructions: Object.freeze(instructions.map(cloneMonoInstruction)) as readonly [MimirBetaInstruction, MimirBetaInstruction],
        sourceSetSiblings: Object.freeze(targetArtifact.sourceRootProof.map((value) => Uint8Array.from(value))),
        accountsSiblings: Object.freeze(targetArtifact.accountRootProof.map((value) => Uint8Array.from(value))),
        accounts: Object.freeze({ feedSnapshot: pdas.snapshot[0], feedConfig: pdas.feed[0], registry: canonical.registry[0],
          sourcingPlan: pdas.sourcingPlan[0], feedTwap: pdas.twap[0], sourceConfig: targetArtifact.sourceConfig,
          sourceRing: targetArtifact.sourceRing, baseVault: selected.baseVault, quoteVault: selected.quoteVault,
          poolOrMarket: selected.pool, ...(selectedObservation === undefined ? {} : { observationState: selectedObservation }),
          ...(temporalModuleAddress === undefined ? {} : { sourceTemporalModule: temporalModuleAddress,
            sourceProgram: temporalSourceProgram, sourceProgramData: temporalSourceProgramData }),
          ...((selected.creation.adapterType === 1 || selected.creation.adapterType === 2)
            ? { ammConfig: ammConfigs[0]!.address } : {}),
          ...(selected.creation.adapterType === 3 ? { dlmmBinArrays: Object.freeze([...selectedDynamic]) } : {}) }),
        previous: cloneState(previousSnapshot!, previousTwap!, rows.get(targetArtifact.sourceRing)!, previousTemporalModule),
        post: cloneState(postSnapshot!, postTwap!, postRing!, postTemporalModule),
        ...(mono.strongOnlyB ? { strongOnlyB: Object.freeze({ witnessInit: witnessInit && cloneMonoInstruction(witnessInit),
          previousWitness: rows.has(loaded.witnessPda![0]) ? cloneMonoAccount(rows.get(loaded.witnessPda![0])!) : null,
          witness: cloneMonoAccount(simulatedByAddress.get(loaded.witnessPda![0])!) }) } : {}),
        ...(temporalModuleAddress === undefined ? {} : { temporalGeneration: {
          sourceProgram: cloneMonoAccount(selected.creation.adapterType === 2
            ? simulatedTemporalProgram! : sourceProgramGeneration!),
          sourceProgramData: cloneMonoAccount(selected.creation.adapterType === 2
            ? simulatedTemporalProgramData! : sourceProgramDataGeneration!),
        } }), feedConfig: cloneMonoAccount(simulatedFeed!),
        sourcingPlan: cloneMonoAccount(simulatedPlan!), sourceConfig: cloneMonoAccount(simulatedSource!),
        registry: cloneMonoAccount(simulatedRegistry!), pool: cloneMonoAccount(simulatedPool!),
        ...(simulatedObservation === undefined ? {} : { observation: cloneMonoAccount(simulatedObservation) }),
        clock: cloneMonoAccount(simulatedClock!),
        ...(token2022MintAddress === null ? {} : {
          token2022MintAccount: cloneMonoAccount(simulatedToken2022Mint!),
          token2022SelectedVaultAccount: cloneMonoAccount(simulatedToken2022Vault!),
        }) });
    }
    catch (error) { betaError("SIMULATION_FAILED", `mono simulation proof cohort mismatch: ${error instanceof Error ? error.message : "unknown"}`); }
  } else simulation = await simulateExact(dependencies.rpc, transaction!.serializedTransaction, loaded.coherentSlot, program, commitment)
    .catch((error: unknown) => proveMimirBetaPreparationDrift(dependencies.rpc, rows, loaded.coherentSlot, program, commitment, error, executed));
  const evidenceHash = await domainHash("MIMIR_BETA_LIVE_REFRESH_V1\0", canonicalJson({ contextSlot: loaded.coherentSlot,
    poolEvidence: pools.map((pool) => pool.evidenceHash), sourceIndex: args.sourceIndex, planHash: hex(plan.planHash),
    messageHash: transaction!.messageHash } as never));
  const prepared = Object.freeze({ schema: "mimir-beta-prepared-live-refresh", version: 1, family: selected.family,
    adapterType: selected.creation.adapterType, adapterVersion: selected.creation.adapterVersion, pool: selected.pool, sourceIndex: args.sourceIndex,
    contextSlot: loaded.coherentSlot, evidenceHash, transaction: transaction!, simulation }) satisfies MimirBetaPreparedLiveRefresh;
  return Object.freeze({ prepared, evidence: monoEvidence });
}

export function prepareMimirBetaLiveRefresh(dependencies: MimirBetaLiveDependencies,
  args: PrepareMimirBetaLiveRefreshArgs, commitment?: "confirmed" | "finalized"): Promise<MimirBetaPreparedLiveRefresh> {
  const adapterType = args?.pools?.[args.sourceIndex]?.creation?.adapterType;
  return prepareMimirBetaLiveRefreshInternal(dependencies, args, undefined, undefined,
    commitment ?? (adapterType === 4 || adapterType === 6 ? "confirmed" : "finalized")).then(({ prepared }) => prepared);
}

export function prepareMimirBetaMonoPoolRefresh(dependencies: MimirBetaLiveDependencies,
  args: PrepareMimirBetaMonoPoolRefreshArgs): Promise<MimirBetaPreparedLiveRefresh> {
  return prepareMimirBetaMonoPoolRefreshEvidence(dependencies, args).then(({ prepared }) => prepared);
}

/** @internal Used by liveRefresh.ts; consumers should call buildMimirNativeMonoPoolLiveRefreshPlan. */
export async function prepareMimirBetaMonoPoolRefreshEvidence(dependencies: MimirBetaLiveDependencies,
  args: PrepareMimirBetaMonoPoolRefreshArgs, cohort?: MimirBetaMonoSimulationCohort,
  commitment: "confirmed" | "finalized" = "finalized"): Promise<MimirBetaMonoPoolPreparationInternal> {
  const result = await prepareMimirBetaLiveRefreshInternal(dependencies,
    { payer: args.payer, pools: [args.pool], sourceIndex: 0, minSlotGap: 1, feedId: args.feedId },
    { maxObservationAgeSlots: args.maxObservationAgeSlots, maxTwapAgeSlots: args.maxTwapAgeSlots,
      proofRequirement: args.proofRequirement, ...(args.strongOnlyB ? { strongOnlyB: true } : {}) }, cohort, commitment);
  if (!result.evidence) betaError("SIMULATION_FAILED", "mono preparation omitted authenticated evidence");
  return Object.freeze({ prepared: result.prepared, evidence: result.evidence });
}

/** @internal One transaction/simulation cohort for ordered existing mono feeds. */
export async function prepareMimirBetaMonoPoolRefreshEvidenceCohort(
  dependencies: MimirBetaLiveDependencies,
  args: readonly PrepareMimirBetaMonoPoolRefreshArgs[],
  commitment: "confirmed" | "finalized" = "finalized",
): Promise<readonly MimirBetaMonoPoolPreparationInternal[]> {
  if (!Array.isArray(args) || args.length < 1 || args.length > 3) {
    betaError("INVALID_ARGUMENT", "mono refresh cohort must contain 1..3 feeds");
  }
  const payer = address(args[0]!.payer);
  if (args.some((entry) => address(entry.payer) !== payer)) {
    betaError("INVALID_ARGUMENT", "mono refresh cohort must share one payer");
  }
  return runMimirBetaRefreshEvidenceCohort(dependencies, payer, args.map(entry => cohort =>
    prepareMimirBetaMonoPoolRefreshEvidence(dependencies, entry, cohort, commitment)), commitment);
}

/** @internal Gather ordered mono/multi preparations into one exact post-account simulation. */
export async function runMimirBetaRefreshEvidenceCohort<T>(
  dependencies: MimirBetaLiveDependencies, payer: Address,
  preparations: readonly ((cohort: MimirBetaMonoSimulationCohort) => Promise<T>)[],
  commitment: "confirmed" | "finalized" = "finalized",
): Promise<readonly T[]> {
  if (preparations.length < 1 || preparations.length > 3) betaError("INVALID_ARGUMENT", "refresh cohort must contain 1..3 feeds");
  const blockhash = Promise.resolve().then(() => dependencies.rpc.getLatestBlockhash({ commitment }).send()).then(parseBlockhash);
  void blockhash.catch(() => {});
  type Request = Parameters<MimirBetaMonoSimulationCohort["simulate"]>[0];
  const requests: Request[] = new Array(preparations.length);
  const waiters: Array<{
    resolve(value: { simulation: MimirBetaSimulationFacts; accounts: readonly MimirBetaAccount[]; outsideSimulation: ReadonlySet<Address>; transaction: Awaited<ReturnType<typeof compileMimirBetaTransactionV1>> }): void;
    reject(error: unknown): void;
  }> = new Array(preparations.length);
  let running = false;
  let failure: unknown = null;
  let owner: number | null = null;
  const revised = new Set<number>();
  const run = async (): Promise<void> => {
    if (running || requests.filter(Boolean).length !== preparations.length) return;
    running = true;
    try {
      if (new Set(requests.map((request) => request.expectedProgram)).size !== 1) {
        betaError("INVALID_ARGUMENT", "mono refresh cohort must share one Mimir program");
      }
      const lifetime = await blockhash;
      const transaction = await compileMimirBetaTransactionV1({ feePayer: payer,
        recentBlockhash: lifetime.blockhash, lastValidBlockHeight: lifetime.lastValidBlockHeight,
        instructions: requests.flatMap((request) => [...request.instructions]) });
      if (transaction.requiredSigners.length !== 1 || transaction.requiredSigners[0] !== payer) {
        betaError("PROGRAM_ABI_MISMATCH", "refresh cohort must have exactly one payer signer");
      }
      const addresses = [...new Set(requests.flatMap((request) => [...request.addresses]))];
      const minContextSlot = requests.reduce((slot, request) => request.minContextSlot > slot ? request.minContextSlot : slot, 0n);
      const simulated = await simulateExactPostAccounts(dependencies.rpc, transaction.serializedTransaction,
        minContextSlot, requests[0]!.expectedProgram, addresses, commitment);
      const byAddress = new Map(addresses.map((entry, index) => [entry, simulated.accounts[index]!]));
      requests.forEach((request, index) => waiters[index]!.resolve({ simulation: simulated.simulation,
        transaction, accounts: request.addresses.map((entry) => byAddress.get(entry)!),
        outsideSimulation: new Set(request.addresses.filter((entry) => simulated.outsideSimulation.has(entry))) }));
    } catch (error) {
      let reason = error;
      if (error instanceof MimirBetaSimulationError && error.instructionIndex !== null) {
        let end = 0;
        owner = requests.findIndex((request) => error.instructionIndex! < (end += request.instructions.length));
        if (owner < 0) owner = null;
        const request = owner === null ? undefined : requests[owner];
        if (request?.revise && !revised.has(owner!)) {
          revised.add(owner!);
          try {
            const instructions = await request.revise(new MimirBetaSimulationError({ ...error,
              instructionIndex: error.instructionIndex - (end - request.instructions.length) }));
            if (instructions !== null) {
              requests[owner!] = { ...request, instructions };
              owner = null;
              running = false;
              return run();
            }
          } catch (cause) { reason = cause; }
        }
      }
      failure = reason;
      waiters.forEach((waiter) => waiter.reject(reason));
    }
  };
  const forIndex = (index: number): MimirBetaMonoSimulationCohort => ({
    blockhash,
    simulate(request) {
      if (failure !== null) return Promise.reject(failure);
      requests[index] = request;
      const promise = new Promise<{ simulation: MimirBetaSimulationFacts; accounts: readonly MimirBetaAccount[]; outsideSimulation: ReadonlySet<Address>; transaction: Awaited<ReturnType<typeof compileMimirBetaTransactionV1>> }>((resolve, reject) => {
        waiters[index] = { resolve, reject };
      });
      void run();
      return promise;
    },
  });
  const settled = await Promise.allSettled(preparations.map((prepare, index) => Promise.resolve().then(() => prepare(forIndex(index)))
    .catch(error => {
      if (failure === null) failure = error;
      waiters.forEach(waiter => waiter?.reject(error));
      throw error;
    })));
  const owned = owner === null ? undefined : settled[owner];
  if (owned?.status === "rejected") throw owned.reason;
  const rejected = settled.find((result) => result.status === "rejected");
  if (rejected) throw rejected.reason;
  return settled.map((result) => (result as PromiseFulfilledResult<T>).value);
}
