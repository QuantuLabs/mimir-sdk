import { mimirBoundedComponentUnit, type MimirClassicPublicationUnit } from "./refreshPlanner.js";
import { findFreeMimirBetaFeedVariant, isMimirBetaVariantOccupied } from "./pairFeeds.js";
import { address, getProgramDerivedAddress, type Address } from "@solana/kit";
import {
  addressBytes,
  base64,
  bytesAddress,
  bytesEqual,
  canonicalJson,
  fromBase64,
  hex,
  sha256,
  utf8,
} from "./bytes.js";
import {
  buildMimirBetaClassicSourceArtifacts,
  buildMimirBetaIdentityActivationInstruction,
  buildMimirBetaIdentityCompositeInstruction,
  recoverMimirBetaFeedVariantAsync,
  buildMimirBetaIdentityProposalInstruction,
  buildMimirBetaSourceAppendInstruction,
  canonicalizeMimirBetaCompositeComponents,
  canonicalizeMimirBetaTicker,
  computeMimirBetaClassicPlanHash,
  computeMimirBetaTickerTariff,
  deriveMimirBetaCanonicalPdas,
  deriveMimirBetaClassicFeedId,
  deriveMimirBetaFeedPdas,
  deriveMimirBetaPda,
  deriveMimirBetaProposalHash,
  deriveMimirBetaTickerPda,
  encodeMimirBetaTicker,
  encodeMimirBetaProposalSnapshot,
  encodeMimirBetaClassicInitArgs,
  encodeMimirBetaCompositeV1Config,
  mimirBetaHashv,
  type MimirBetaClassicInitArgs,
  type MimirBetaClassicSourceArtifact,
  type MimirBetaPhysicalAccountFact,
} from "./abi.js";
import {
  assertMimirBetaActiveCreationContext,
  assertMimirBetaSourceAdapterVersions,
  decodeMimirBetaAdminContext,
  decodeMimirBetaRegistryContext,
  decodeMimirBetaSplMint,
  decodeMimirBetaSplTokenAccount,
  verifyMimirBetaContextPda,
  type MimirBetaAdminContext,
  type MimirBetaRegistryContext,
  type MimirBetaSplMintContext,
  type MimirBetaSplTokenAccountContext,
} from "./context.js";
import { MIMIR_BETA_SPL_TOKEN_PROGRAM_ID, MIMIR_BETA_TOKEN_2022_PROGRAM_ID } from "./capture.js";
import { classifyToken2022Mint, classifyToken2022PumpSwapMetadataMint, isToken2022ClmmAccountError, isToken2022ClmmPolicyError } from "../token2022Clmm.js";
import type { MimirBetaFacadeDeployment, MimirBetaPlanningRpc } from "./client.js";
import { MIMIR_BETA_SYSTEM_PROGRAM_ID, type MimirBetaDeployment } from "./deployment.js";
import { decodeMimirOneCharAllowance, deriveMimirOneCharAllowancePda, MIMIR_ONE_CHAR_ALLOWANCE_LEN, resolveMimirOneCharAllowance, type MimirOneCharAllowance } from "./oneChar.js";
import { betaError, MimirBetaCollateralRequiredError, MimirBetaConversionUnavailableError, MimirBetaError, MimirBetaSimulationError, mimirBetaSimulationFailure, type MimirBetaFundingCosts } from "./errors.js";
import {
  decodeMimir8004AgentAccount,
  decodeMimir8004DisplayNameMetadata,
  decodeMimir8004RegistryConfig,
  decodeMimir8004RootConfig,
  validateMimirBetaDisplayName,
  verifyMimir8004ConfigPdas,
  type Mimir8004IdentityAdapter,
} from "./identity8004.js";
import { decodeMimirClassicConfig, decodeMimirCompositeConfig, decodeMimirTickerClaim } from "./codecs.js";
import { buildMimirBetaClassicAtomicLiteSnapshotInstruction, buildMimirBetaCompositeSnapshotV1Instruction, buildMimirBetaLiveRefreshInstruction, buildMimirBetaMixedPointSnapshotInstruction,
  buildMimirBetaSampledSnapshotInstruction,
  decodeMimirBetaLiveFeed, decodeMimirBetaLivePlan, decodeMimirBetaLiveSource } from "./liveAbi.js";
import { decodeFeedCollateralLockHeader, decodeFeedSnapshotHeader, decodeLifecycleFeedSnapshotSentinel, decodeMimirBrowserSourceRingV1,
  decodeMimirBrowserSourceRingV1Sentinel } from "../internal/nativeMonoRefreshCore.js";
import { compileMimirBetaTransactionV1 } from "./transactionV1.js";
import { conservativeMintOracleSourceConfigFloor } from "../math.js";
import {
  authenticateMimirBetaReviewedStep,
  createDraftHash,
  createExpectedWritesHash,
  createReviewHash,
  createStepIntentHash,
  isCompositeReadinessStep,
  reconcileStepReceipts,
  type MimirBetaCreationReviewV1,
  type MimirBetaExpectedWrite,
  type MimirBetaPlanStep,
  type MimirBetaPreparedCreation,
  type MimirBetaPreparedConfiguredCompositeActivation,
  type MimirBetaPreparedStep,
  type MimirBetaRenewalWitness,
  type MimirBetaReviewedStepLineage,
  type MimirBetaOneCharTransitionEvidence,
  type MimirBetaReconciliationCodec,
  type MimirBetaSampledTransitionEvidence,
  type MimirBetaStageReceipt,
  type MimirBetaStepId,
  type MimirBetaUnsignedPlan,
  type ReconciliationObservation,
} from "./review.js";
import {
  assertMimirBetaNativeRefreshTrios,
  createMimirBetaReconciliationSemanticHash,
  fingerprintMimirBetaAccount,
  observeMimirBetaReceipt,
  sharedAccountRole,
} from "./reconciliation.js";
import { decodeMimirBetaCaptureRpcAccount, decodeMimirBetaRpcAccount, FinalizedRpcReader } from "./rpc.js";
import type { MimirBetaReconciliationRpc } from "./rpc.js";
import { collectionBaseEnd, decodeMimirBetaCoreAsset, decodeMimirBetaCoreCollection } from "./mplCore.js";
import { decodeMimirBetaCompositeFeeVault } from "./revenue.js";
import type { MimirBetaAccount, MimirBetaInstruction } from "./types.js";
import type { MimirBetaEligiblePool, MimirBetaPoolCreationBinding, MimirBetaPoolDiscovery } from "./discovery.js";
import { freshAdapterAccounts, loadMimirBetaExistingLiveFeed, prepareMimirBetaMonoPoolRefreshEvidence } from "./live.js";
import { canonicalAddress } from "../internal/canonicalAuthority.js";
import { initialMimirSampledReadiness } from "../internal/sampledTemporalCore.js";
import { mimirCurrentPointAdmitted, type MimirTemporalMode } from "../internal/currentPointCore.js";
import { sampledModuleSpecs } from "./sampledModuleReview.js";
import { computeMimirRentExemptLamports, readMimirRentSysvar } from "./rent.js";

const U64_MAX = (1n << 64n) - 1n;
const U128_MAX = (1n << 128n) - 1n;
const COMPOSITE_ACTIVATION_OWNER_FEE_LAMPORTS = 8_000_000n;
const COMPOSITE_ACTIVATION_TREASURY_FEE_LAMPORTS = 7_000_000n;
const COMPOSITE_ACTIVATION_CREATION_FEE_LAMPORTS = 10_000_000n;
const MIMIR_BETA_PUMPSWAP_BOOST_MAX_DRIFT_BPS = 50n;
const SPL_ASSOCIATED_TOKEN_PROGRAM_ID = address(canonicalAddress("SPL_ASSOCIATED_TOKEN"));

export const MIMIR_BETA_AGENT_URI_MAX_UTF8_BYTES = 54;

export interface MimirBetaIdentityDraft {
  readonly asset: Address;
  readonly agentUri: string;
}

export interface MimirBetaResumeInput {
  readonly receipts?: readonly MimirBetaStageReceipt[];
  readonly observations?: readonly ReconciliationObservation[];
  readonly preserveDraftPoolEvidence?: boolean;
  readonly allowCollateralFunding?: boolean;
  readonly estimateFundingCosts?: boolean;
}

export interface MimirBetaClassicPolicy {
  readonly profile: number;
  readonly riskTier: number;
  readonly priceExponent: number;
  readonly maxDispersionBps: number;
  readonly maxSourceActivityAgeSlots: number;
  readonly minCoverageRatioBps: number;
  readonly maxConfidenceBps: number;
  readonly maxSnapshotAgeSlots: number;
  readonly anchorPolicyHash: Uint8Array;
  readonly nativeExceptionHash: Uint8Array;
}

export interface PrepareSimpleFeedArgs extends MimirBetaResumeInput {
  readonly ticker: string;
  readonly authority: Address;
  readonly baseMint: Address;
  readonly quoteMint: Address;
  readonly pools: readonly MimirBetaEligiblePool[];
  readonly identity: MimirBetaIdentityDraft;
  readonly creatorCollateralTokenAccount: Address;
  readonly policy: MimirBetaClassicPolicy;
  /** Explicit point profile for AMMv4/PumpSwap sources; other families keep their current behavior. */
  readonly temporalMode?: MimirTemporalMode;
  /** Feed variant: omitted means 0; `"new"` draws a free variant and is accepted only before any receipt. */
  readonly variant?: number | "new";
  /** Frozen id from a prior preparation; must equal the variant's derivation. */
  readonly feedId?: Address;
}

export interface MimirBetaCompositeComponentInput {
  readonly feedId: Address;
  readonly sourceConfig: Address;
  readonly quantityX64: bigint;
  readonly createClassic?: Readonly<{
    baseMint: Address;
    ticker: string;
    pool: MimirBetaEligiblePool;
    identity: MimirBetaIdentityDraft;
    policy: MimirBetaClassicPolicy;
    /** Numeric feed variant; omitted means 0. */
    variant?: number;
  }>;
}

export interface MimirBetaCompositePolicy {
  readonly priceExponent: number;
  readonly maxSnapshotAgeSlots: number;
  readonly maxComponentSnapshotAgeSlots: number;
  readonly maxComponentConfidenceBps: number;
  readonly maxComponentDispersionBps: number;
}

export interface PrepareCompositeFeedArgs extends MimirBetaResumeInput {
  readonly ticker: string;
  readonly authority: Address;
  readonly displayName: string;
  readonly quoteMint: Address;
  readonly components: readonly MimirBetaCompositeComponentInput[];
  readonly solConversionSourceConfig?: Address;
  readonly identity: MimirBetaIdentityDraft;
  readonly creatorCollateralTokenAccount: Address;
  readonly policy: MimirBetaCompositePolicy;
}

export interface PrepareConfiguredCompositeActivationArgs extends PrepareCompositeFeedArgs {
  readonly reconciliationRpc: MimirBetaReconciliationRpc;
}

interface CreationDependencies {
  readonly deployment: MimirBetaFacadeDeployment;
  readonly rpc: MimirBetaPlanningRpc;
  readonly discovery: MimirBetaPoolDiscovery;
  readonly identity: Mimir8004IdentityAdapter;
  readonly classicPublication?: (feedId: Uint8Array, payer: Address) => Promise<MimirClassicPublicationUnit>;
}

interface GlobalContext {
  readonly slot: bigint;
  readonly registry: MimirBetaRegistryContext;
  readonly admin: MimirBetaAdminContext;
  readonly accounts: ReadonlyMap<Address, MimirBetaAccount>;
  readonly captureAccounts: ReadonlyMap<Address, MimirBetaAccount | null>;
  readonly quoteMint: MimirBetaSplMintContext;
  readonly baseMint: MimirBetaSplMintContext | null;
  readonly collateralAccount: MimirBetaSplTokenAccountContext | null;
  readonly collateralMint: MimirBetaSplMintContext | null;
  readonly oneCharAllowance: (MimirOneCharAllowance & { readonly address: Address; readonly exists: boolean }) | null;
}

const ONE_CHAR_SPEND_DESCRIPTION = "consume one-character ticker allowance";

function isOneCharTicker(ticker: string): boolean {
  return canonicalizeMimirBetaTicker(ticker).length === 1;
}

function requireOneCharAllowance(context: GlobalContext, required: number): void {
  const allowance = context.oneCharAllowance ?? betaError("CREATION_CONTEXT_REQUIRED", "one-character allowance context missing");
  if (allowance.remaining < BigInt(required)) {
    betaError("ONE_CHAR_ALLOWANCE_REQUIRED", `one-character ticker requires ${required} allowance, wallet has ${allowance.remaining}`,
      allowance.address);
  }
}

function oneCharAllowanceTransition(allowance: Address, programId: Address): ExpectedTransitionSpec {
  return accountTransition(allowance, "write", programId, MIMIR_ONE_CHAR_ALLOWANCE_LEN, ONE_CHAR_SPEND_DESCRIPTION, "one-char-allowance-v1");
}

type ExpectedAccountDataLength = number | readonly number[] | null;

type ExpectedTransitionSpec =
  | Readonly<{
      kind: "account";
      address: Address;
      transition: "create" | "write" | "close";
      ownerAfter: Address | null;
      dataLengthAfter: ExpectedAccountDataLength;
      description: string;
      codec?: MimirBetaReconciliationCodec;
      sampledTransition?: MimirBetaSampledTransitionEvidence;
    }>
  | Readonly<{
      kind: "spl-token-burn-checked";
      address: Address;
      tokenProgram: Address;
      mint: Address;
      authority: Address;
      amountRaw: bigint;
      decimals: number;
      outerInstructionIndex: number;
      description: string;
    }>;

function requiredObject(value: unknown, label: string): asserts value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) betaError("CREATION_CONTEXT_REQUIRED", `${label} is required`);
}

function validateCommonInput(args: PrepareSimpleFeedArgs | PrepareCompositeFeedArgs): void {
  requiredObject(args, "creation arguments"); requiredObject(args.identity, "identity");
  requiredObject(args.policy, "policy");
  if (args.preserveDraftPoolEvidence !== undefined && typeof args.preserveDraftPoolEvidence !== "boolean") {
    betaError("INVALID_ARGUMENT", "preserveDraftPoolEvidence must be boolean");
  }
  if (args.allowCollateralFunding !== undefined && typeof args.allowCollateralFunding !== "boolean") {
    betaError("INVALID_ARGUMENT", "allowCollateralFunding must be boolean");
  }
  if (args.estimateFundingCosts !== undefined && typeof args.estimateFundingCosts !== "boolean") {
    betaError("INVALID_ARGUMENT", "estimateFundingCosts must be boolean");
  }
  if (args.estimateFundingCosts && !args.allowCollateralFunding) {
    betaError("INVALID_ARGUMENT", "estimateFundingCosts requires allowCollateralFunding=true");
  }
  if (!args.authority || !args.identity.asset || typeof args.identity.agentUri !== "string" ||
    !args.creatorCollateralTokenAccount) {
    betaError("CREATION_CONTEXT_REQUIRED", "identity, collateral, and policy fields are required");
  }
  if (args.identity.agentUri.trim() !== args.identity.agentUri ||
    utf8(args.identity.agentUri).length > MIMIR_BETA_AGENT_URI_MAX_UTF8_BYTES) {
    betaError("INVALID_ARGUMENT",
      `agent URI must be canonical and at most ${MIMIR_BETA_AGENT_URI_MAX_UTF8_BYTES} UTF-8 bytes`);
  }
  encodeMimirBetaTicker(args.ticker);
}

function requireInteger(value: number, minimum: number, maximum: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) betaError("INVALID_ARGUMENT", `${label} out of range`);
}

function validateClassicPolicy(policy: MimirBetaClassicPolicy): void {
  for (const key of ["profile", "riskTier", "priceExponent", "maxDispersionBps", "maxSourceActivityAgeSlots",
    "minCoverageRatioBps", "maxConfidenceBps", "maxSnapshotAgeSlots"] as const) {
    if (typeof policy[key] !== "number") betaError("CREATION_CONTEXT_REQUIRED", `classic policy ${key} is required`);
  }
  requireInteger(policy.profile, 0, 2, "profile"); requireInteger(policy.riskTier, 1, 3, "risk tier");
  requireInteger(policy.priceExponent, -36, 19, "price exponent"); requireInteger(policy.maxDispersionBps, 1, 10_000, "dispersion");
  requireInteger(policy.maxSourceActivityAgeSlots, 5, 0xffff, "source activity age");
  requireInteger(policy.minCoverageRatioBps, 1, 10_000, "coverage ratio"); requireInteger(policy.maxConfidenceBps, 1, 9_999, "confidence");
  requireInteger(policy.maxSnapshotAgeSlots, 1, 0xffff, "snapshot age");
  if (!(policy.anchorPolicyHash instanceof Uint8Array) || policy.anchorPolicyHash.length !== 32 || policy.anchorPolicyHash.every((byte) => byte === 0) ||
    !(policy.nativeExceptionHash instanceof Uint8Array) || policy.nativeExceptionHash.length !== 32 || policy.nativeExceptionHash.every((byte) => byte === 0)) {
    betaError("CREATION_CONTEXT_REQUIRED", "classic policy hashes must be explicit nonzero 32-byte values");
  }
}

function validateCompositePolicy(policy: MimirBetaCompositePolicy): void {
  for (const key of ["priceExponent", "maxSnapshotAgeSlots", "maxComponentSnapshotAgeSlots",
    "maxComponentConfidenceBps", "maxComponentDispersionBps"] as const) {
    if (typeof policy[key] !== "number") betaError("CREATION_CONTEXT_REQUIRED", `composite policy ${key} is required`);
  }
  requireInteger(policy.priceExponent, -36, 19, "price exponent"); requireInteger(policy.maxSnapshotAgeSlots, 1, 0xffff, "snapshot age");
  requireInteger(policy.maxComponentSnapshotAgeSlots, 1, 0xffff, "component snapshot age");
  requireInteger(policy.maxComponentConfidenceBps, 0, 10_000, "component confidence");
  requireInteger(policy.maxComponentDispersionBps, 0, 10_000, "component dispersion");
}

function uniqueAddresses(values: readonly Address[]): Address[] { return [...new Set(values)]; }

async function loadGlobalContext(args: {
  readonly dependencies: CreationDependencies;
  readonly minContextSlot: bigint;
  readonly authority: Address;
  readonly quoteMint: Address;
  readonly baseMint?: Address;
  readonly selectedSourceBindings?: readonly MimirBetaPoolCreationBinding[];
  readonly collateralAccount: Address;
  readonly allowCollateralFunding?: boolean;
  readonly oneCharTickers?: boolean;
  readonly collateralOptional?: boolean;
  readonly extraAddresses: readonly Address[];
}): Promise<GlobalContext> {
  const { deployment, rpc } = args.dependencies;
  const reader = new FinalizedRpcReader(rpc);
  const pdas = await deriveMimirBetaCanonicalPdas(deployment.mimirProgramId);
  const firstAddresses = [pdas.registry[0], pdas.admin[0]];
  const first = await reader.accounts(firstAddresses, args.minContextSlot);
  const firstAdminAccount = first.value[1];
  if (!firstAdminAccount) betaError("CREATION_CONTEXT_REQUIRED", "admin config missing");
  const firstAdmin = await decodeMimirBetaAdminContext(pdas.admin[0], firstAdminAccount.data);
  const oneCharPda = args.oneCharTickers ? await deriveMimirOneCharAllowancePda(deployment.mimirProgramId, args.authority) : null;
  const addresses = uniqueAddresses([...(oneCharPda ? [oneCharPda[0]] : []),
    ...firstAddresses, deployment.mimirProgramId, deployment.tokenProgramId, deployment.systemProgramId,
    args.quoteMint, ...(args.baseMint ? [args.baseMint] : []), args.collateralAccount,
    ...(firstAdmin.collateralMint ? [firstAdmin.collateralMint] : []), ...args.extraAddresses,
  ]);
  const coherent = await reader.accounts(addresses, first.slot);
  const map = new Map<Address, MimirBetaAccount>();
  const captureAccounts = new Map<Address, MimirBetaAccount | null>();
  coherent.value.forEach((account, index) => {
    const address = addresses[index]!;
    captureAccounts.set(address, account);
    if (account) map.set(address, account);
  });
  const registryAccount = map.get(pdas.registry[0]); const adminAccount = map.get(pdas.admin[0]);
  if (!registryAccount || !adminAccount) betaError("CREATION_CONTEXT_REQUIRED", "global creation account missing");
  for (const [label, account] of [["registry", registryAccount], ["admin", adminAccount]] as const) {
    if (account.owner !== deployment.mimirProgramId || account.executable) betaError("ACCOUNT_OWNER_MISMATCH", `${label} owner mismatch`, account.address);
  }
  const [registry, admin] = await Promise.all([
    decodeMimirBetaRegistryContext(pdas.registry[0], registryAccount.data),
    decodeMimirBetaAdminContext(pdas.admin[0], adminAccount.data),
  ]);
  await Promise.all([
    verifyMimirBetaContextPda({ programId: deployment.mimirProgramId, address: registry.address, seed: "mimir_registry", seedValues: [Uint8Array.of(0, 0)], bump: registry.bump }),
    verifyMimirBetaContextPda({ programId: deployment.mimirProgramId, address: admin.address, seed: "admin_config", seedValues: [Uint8Array.of(1, 0)], bump: admin.bump }),
  ]);
  if (args.selectedSourceBindings) {
    assertMimirBetaSourceAdapterVersions({ registry, sources: args.selectedSourceBindings });
  }
  assertMimirBetaActiveCreationContext({ registry, admin });
  if (deployment.cluster === "devnet" && !admin.collateralRequired) betaError("ACCOUNT_MALFORMED", "admin collateral is required on devnet", admin.address);
  for (const programId of [deployment.mimirProgramId, deployment.tokenProgramId, deployment.systemProgramId]) {
    const program = map.get(programId);
    if (!program) betaError("CREATION_CONTEXT_REQUIRED", "executable program account missing", programId);
    if (!program.executable) betaError("ACCOUNT_OWNER_MISMATCH", "program account not executable", programId);
  }
  const quoteAccount = map.get(args.quoteMint); const collateral = map.get(args.collateralAccount);
  if (!quoteAccount || (!collateral && !args.allowCollateralFunding && !args.collateralOptional)) {
    betaError("CREATION_CONTEXT_REQUIRED", "mint or collateral token account missing");
  }
  const baseAccount = args.baseMint ? map.get(args.baseMint) ?? betaError("CREATION_CONTEXT_REQUIRED", "base mint missing") : null;
  const clmmV1Bindings = args.selectedSourceBindings?.filter((binding) => binding.adapterType === 1 && binding.adapterVersion === 1) ?? [];
  const dlmmV1Bindings = args.selectedSourceBindings?.filter((binding) => binding.adapterType === 3 && binding.adapterVersion === 1) ?? [];
  const pumpV1Bindings = args.selectedSourceBindings?.filter((binding) => binding.adapterType === 6 && binding.adapterVersion === 1) ?? [];
  let quoteMint: MimirBetaSplMintContext;
  let baseMint: MimirBetaSplMintContext | null;
  if (clmmV1Bindings.length > 0) {
    const token2022MintAddress = clmmV1Bindings[0]!.token2022Mint;
    if (!baseAccount || token2022MintAddress === null || clmmV1Bindings.length !== args.selectedSourceBindings!.length ||
        clmmV1Bindings.some((binding) => binding.token2022Mint !== token2022MintAddress)) {
      betaError("PLAN_STALE", "Token-2022 feed mint requires exclusively bound CLMM V1 sources");
    }
    const baseIsToken2022 = baseAccount.owner === MIMIR_BETA_TOKEN_2022_PROGRAM_ID;
    const quoteIsToken2022 = quoteAccount.owner === MIMIR_BETA_TOKEN_2022_PROGRAM_ID;
    if (baseIsToken2022 === quoteIsToken2022 ||
        (baseIsToken2022 ? baseAccount.address : quoteAccount.address) !== token2022MintAddress ||
        (baseIsToken2022 ? quoteAccount.owner : baseAccount.owner) !== MIMIR_BETA_SPL_TOKEN_PROGRAM_ID) {
      betaError("ACCOUNT_OWNER_MISMATCH", "CLMM V1 feed requires its bound Token-2022 mint and one classic SPL mint");
    }
    const token2022Account = baseIsToken2022 ? baseAccount : quoteAccount;
    let parsed: ReturnType<typeof classifyToken2022Mint>;
    try {
      parsed = classifyToken2022Mint({ account: token2022Account, expectedMint: token2022MintAddress,
        expectedDecimals: token2022Account.data[44]!, nowUnix: 0n });
    } catch (error) {
      if (isToken2022ClmmAccountError(error)) betaError("ACCOUNT_MALFORMED", error.message, token2022Account.address);
      if (isToken2022ClmmPolicyError(error)) betaError(error.code, error.message, token2022Account.address);
      throw error;
    }
    const token2022Mint: MimirBetaSplMintContext = { address: token2022Account.address, decimals: parsed.decimals,
      supply: new DataView(token2022Account.data.buffer, token2022Account.data.byteOffset, token2022Account.data.byteLength).getBigUint64(36, true) };
    const classicAccount = baseIsToken2022 ? quoteAccount : baseAccount;
    const classicMint = decodeMimirBetaSplMint(classicAccount, deployment.tokenProgramId);
    baseMint = baseIsToken2022 ? token2022Mint : classicMint;
    quoteMint = quoteIsToken2022 ? token2022Mint : classicMint;
  } else if (dlmmV1Bindings.length > 0 && pumpV1Bindings.length === 0) {
    const bindings = args.selectedSourceBindings ?? [];
    const token2022MintAddress = dlmmV1Bindings[0]!.token2022Mint;
    if (bindings.length !== dlmmV1Bindings.length || dlmmV1Bindings.some((binding) =>
        binding.tokenProgramId !== MIMIR_BETA_TOKEN_2022_PROGRAM_ID || binding.token2022Mint !== token2022MintAddress ||
        binding.staticAccounts.at(-1)?.role !== "token2022-mint" ||
        binding.staticAccounts.at(-1)?.address !== token2022MintAddress) ||
        !baseAccount || token2022MintAddress === null ||
        (token2022MintAddress !== baseAccount.address && token2022MintAddress !== quoteAccount.address) ||
        (token2022MintAddress === baseAccount.address
          ? baseAccount.owner !== MIMIR_BETA_TOKEN_2022_PROGRAM_ID || quoteAccount.owner !== deployment.tokenProgramId
          : quoteAccount.owner !== MIMIR_BETA_TOKEN_2022_PROGRAM_ID || baseAccount.owner !== deployment.tokenProgramId)) {
      betaError("PLAN_STALE", "DLMM V1 feed requires isolated, independently bound Token-2022 mint sources");
    }
    const token2022Account = token2022MintAddress === baseAccount.address ? baseAccount : quoteAccount;
    if (token2022Account.data.length <= 82) betaError("PLAN_STALE", "DLMM V1 requires an extended Token-2022 mint", token2022Account.address);
    let parsed: ReturnType<typeof classifyToken2022Mint>;
    try {
      parsed = classifyToken2022Mint({ account: token2022Account, expectedMint: token2022MintAddress,
        expectedDecimals: token2022Account.data[44]!, nowUnix: 0n });
    } catch (error) {
      if (isToken2022ClmmAccountError(error)) betaError("ACCOUNT_MALFORMED", error.message, token2022Account.address);
      if (isToken2022ClmmPolicyError(error)) betaError(error.code, error.message, token2022Account.address);
      throw error;
    }
    const token2022Mint: MimirBetaSplMintContext = { address: token2022Account.address, decimals: parsed.decimals,
      supply: new DataView(token2022Account.data.buffer, token2022Account.data.byteOffset, token2022Account.data.byteLength).getBigUint64(36, true) };
    const classicAccount = token2022MintAddress === baseAccount.address ? quoteAccount : baseAccount;
    const classicMint = decodeMimirBetaSplMint(classicAccount, deployment.tokenProgramId);
    baseMint = token2022MintAddress === baseAccount.address ? token2022Mint : classicMint;
    quoteMint = token2022MintAddress === quoteAccount.address ? token2022Mint : classicMint;
  } else if (pumpV1Bindings.length > 0 ||
      (baseAccount?.owner === MIMIR_BETA_TOKEN_2022_PROGRAM_ID &&
        args.selectedSourceBindings?.some((binding) => binding.adapterType === 6))) {
    const bindings = args.selectedSourceBindings ?? [];
    if (!baseAccount || baseAccount.owner !== MIMIR_BETA_TOKEN_2022_PROGRAM_ID || quoteAccount.owner !== MIMIR_BETA_SPL_TOKEN_PROGRAM_ID ||
        bindings.length === 0 || bindings.some((binding) => pumpV1Bindings.length > 0
          ? (binding.adapterType !== 3 && binding.adapterType !== 6) || binding.adapterVersion !== 1 ||
            binding.tokenProgramId !== MIMIR_BETA_TOKEN_2022_PROGRAM_ID || binding.token2022Mint !== baseAccount.address ||
            (binding.adapterType === 3 && (binding.staticAccounts.at(-1)?.role !== "token2022-mint" ||
              binding.staticAccounts.at(-1)?.address !== baseAccount.address))
          : binding.adapterType !== 6 || (binding.adapterVersion === 1 && binding.token2022Mint !== baseAccount.address)) ||
        (baseAccount.data.length !== 82 && pumpV1Bindings.length + dlmmV1Bindings.length !== bindings.length) ||
        (dlmmV1Bindings.length > 0 && baseAccount.data.length === 82)) {
      betaError("PLAN_STALE", "Token-2022 PumpSwap/DLMM sources require independent base-mint V1 bindings and classic quote");
    }
    let token2022Mint: MimirBetaSplMintContext;
    if (baseAccount.data.length === 82) {
      token2022Mint = decodeMimirBetaSplMint(baseAccount, MIMIR_BETA_TOKEN_2022_PROGRAM_ID);
    } else {
      let parsed: ReturnType<typeof classifyToken2022PumpSwapMetadataMint>;
      try {
        parsed = classifyToken2022PumpSwapMetadataMint({ account: baseAccount, expectedMint: baseAccount.address,
          expectedDecimals: baseAccount.data[44]!, nowUnix: 0n });
      } catch (error) {
        if (isToken2022ClmmAccountError(error)) betaError("ACCOUNT_MALFORMED", error.message, baseAccount.address);
        if (isToken2022ClmmPolicyError(error)) betaError(error.code, error.message, baseAccount.address);
        throw error;
      }
      token2022Mint = { address: baseAccount.address, decimals: parsed.decimals,
        supply: new DataView(baseAccount.data.buffer, baseAccount.data.byteOffset, baseAccount.data.byteLength).getBigUint64(36, true) };
    }
    baseMint = token2022Mint;
    quoteMint = decodeMimirBetaSplMint(quoteAccount, deployment.tokenProgramId);
  } else {
    quoteMint = decodeMimirBetaSplMint(quoteAccount, deployment.tokenProgramId);
    baseMint = baseAccount ? decodeMimirBetaSplMint(baseAccount, deployment.tokenProgramId) : null;
  }
  let collateralMint: MimirBetaSplMintContext | null = null;
  if (args.allowCollateralFunding) {
    const collateralMintAddress = admin.collateralMint ?? betaError("CREATION_CONTEXT_REQUIRED", "admin collateral mint missing");
    const collateralMintAccount = map.get(collateralMintAddress) ??
      betaError("CREATION_CONTEXT_REQUIRED", "admin collateral mint account missing", collateralMintAddress);
    collateralMint = decodeMimirBetaSplMint(collateralMintAccount, deployment.tokenProgramId);
  }
  const collateralAccount = collateral ? decodeMimirBetaSplTokenAccount(collateral, deployment.tokenProgramId) : null;
  if (!collateralAccount && args.allowCollateralFunding && !args.collateralOptional) {
    const collateralMintAddress = admin.collateralMint ?? betaError("CREATION_CONTEXT_REQUIRED", "admin collateral mint missing");
    const [canonicalTokenAccount] = await getProgramDerivedAddress({
      programAddress: SPL_ASSOCIATED_TOKEN_PROGRAM_ID,
      seeds: [addressBytes(args.authority), addressBytes(deployment.tokenProgramId), addressBytes(collateralMintAddress)],
    });
    if (args.collateralAccount !== canonicalTokenAccount) {
      betaError("PDA_MISMATCH", "missing collateral token account must be the canonical associated token account",
        args.collateralAccount);
    }
  }
  // Balance is checked by the exact activation simulation/burn proof, not after that burn during reconciliation.
  if (collateralAccount && (collateralAccount.owner !== args.authority || (admin.collateralRequired &&
    (admin.collateralMint === null || collateralAccount.mint !== admin.collateralMint)))) {
    betaError("ACCOUNT_MALFORMED", "creator collateral token account does not satisfy admin policy", args.collateralAccount);
  }
  const oneCharAllowance = oneCharPda ? { address: oneCharPda[0], ...resolveMimirOneCharAllowance(map.get(oneCharPda[0]) ?? null,
    deployment.mimirProgramId, oneCharPda[0], oneCharPda[1]) } : null;
  return { slot: coherent.slot, registry, admin, accounts: map, captureAccounts, quoteMint, baseMint, collateralAccount, collateralMint,
    oneCharAllowance };
}

function throwCollateralFundingRequired(args: {
  readonly context: GlobalContext;
  readonly authority: Address;
  readonly tokenAccount: Address;
  readonly draftHash: string;
  readonly requiredAmountRaw: bigint;
  readonly fundingCosts?: MimirBetaFundingCosts;
  readonly resolvedVariant?: number;
  readonly feedId?: Address;
  readonly selectedPools?: readonly MimirBetaEligiblePool[];
}): never {
  if (args.requiredAmountRaw < 0n || args.requiredAmountRaw > U64_MAX) {
    betaError("INVALID_ARGUMENT", "remaining activation tariffs overflow u64");
  }
  const mint = args.context.collateralMint ?? betaError("CREATION_CONTEXT_REQUIRED", "authenticated collateral mint missing");
  if (args.context.admin.collateralMint !== mint.address) {
    betaError("CREATION_CONTEXT_REQUIRED", "authenticated collateral mint differs from admin config", mint.address);
  }
  const balanceRaw = args.context.collateralAccount?.amount ?? 0n;
  const shortfallRaw = args.requiredAmountRaw > balanceRaw ? args.requiredAmountRaw - balanceRaw : 0n;
  throw new MimirBetaCollateralRequiredError({
    authority: args.authority,
    mint: mint.address,
    tokenAccount: args.tokenAccount,
    decimals: mint.decimals,
    requiredAmountRaw: args.requiredAmountRaw,
    balanceRaw,
    shortfallRaw,
    accountMissing: args.context.collateralAccount === null,
    observedSlot: args.context.slot,
    draftHash: args.draftHash,
    ...(args.fundingCosts ? { fundingCosts: args.fundingCosts } : {}),
    ...(args.resolvedVariant !== undefined ? { resolvedVariant: args.resolvedVariant } : {}),
    ...(args.feedId !== undefined ? { feedId: args.feedId } : {}),
    ...(args.selectedPools !== undefined ? { selectedPools: args.selectedPools } : {}),
  });
}

function accountTransition(address: Address, transition: "create" | "write" | "close", ownerAfter: Address | null,
  dataLengthAfter: ExpectedAccountDataLength, description: string, codec?: MimirBetaReconciliationCodec): ExpectedTransitionSpec {
  return { kind: "account", address, transition, ownerAfter, dataLengthAfter, description, ...(codec ? { codec } : {}) };
}

function sourceRingTransition(address: Address, transition: "create" | "write", owner: Address, adapterType: number,
  description: string, ready = true): ExpectedTransitionSpec {
  return accountTransition(address, transition, owner, 544,
    description, ready ? "source-ring-v1" : undefined);
}

function matchesExpectedDataLength(expected: ExpectedAccountDataLength, observed: number): boolean {
  return expected === null || (typeof expected === "number" ? expected === observed : expected.includes(observed));
}

function maximumExpectedDataLength(expected: ExpectedAccountDataLength): number | null {
  return expected === null ? null : typeof expected === "number" ? expected : Math.max(...expected);
}

function sameExpectedDataLength(left: ExpectedAccountDataLength, right: ExpectedAccountDataLength): boolean {
  if (left === null || right === null || typeof left === "number" || typeof right === "number") return left === right;
  return left.length === right.length && left.every((size, index) => size === right[index]);
}

function burnChecked(args: Omit<Extract<ExpectedTransitionSpec, { kind: "spl-token-burn-checked" }>, "kind">): ExpectedTransitionSpec {
  return { kind: "spl-token-burn-checked", ...args };
}

function specAddresses(specs: readonly ExpectedTransitionSpec[]): readonly Address[] {
  const addresses: Address[] = [];
  const add = (value: Address) => { if (!addresses.includes(value)) addresses.push(value); };
  for (const spec of specs) {
    add(spec.address);
    if (spec.kind === "spl-token-burn-checked") add(spec.mint);
  }
  return addresses;
}

function stepsFromIds(authority: Address, ids: readonly { id: MimirBetaStepId; stage: MimirBetaPlanStep["stage"]; signers: readonly Address[];
  writes: readonly MimirBetaExpectedWrite[] }[]): readonly MimirBetaPlanStep[] {
  return ids.map((entry, ordinal) => ({ stepId: entry.id, stage: entry.stage, ordinal,
    prerequisiteStepIds: ordinal === 0 ? [] : [ids[ordinal - 1]!.id],
    requiredSigners: uniqueAddresses([authority, ...entry.signers]), expectedWrites: entry.writes }));
}

async function hydrateReviewedSteps(args: {
  readonly draftHash: string;
  readonly steps: readonly MimirBetaPlanStep[];
  readonly receipts: readonly MimirBetaStageReceipt[];
  readonly targets: ReadonlyMap<MimirBetaStepId, ReviewTarget>;
}): Promise<readonly MimirBetaPlanStep[]> {
  const reviewed = await Promise.all(args.receipts.map(authenticateMimirBetaReviewedStep));
  const byStep = new Map<MimirBetaStepId, MimirBetaPlanStep>();
  for (let index = 0; index < reviewed.length; index += 1) {
    const lineage = reviewed[index]!;
    const receipt = args.receipts[index]!;
    const base = args.steps.find((step) => step.stepId === lineage.step.stepId);
    const target = args.targets.get(lineage.step.stepId);
    const reviewedDisplayNameInstruction = target?.displayNameInstruction === null ? undefined : lineage.review.instructions.find((instruction) =>
      target?.displayNameInstruction && instruction.programAddress === target.displayNameInstruction.programAddress &&
      canonicalJson(instruction.accounts as never) === canonicalJson(target.displayNameInstruction.accounts as never) &&
      bytesEqual(fromBase64(instruction.dataBase64), target.displayNameInstruction.data));
    if (receipt.draftHash !== args.draftHash || lineage.review.draftHash !== args.draftHash) {
      betaError("RECEIPT_MISMATCH", "receipt is bound to another draft; resume with the prepared selectedPools and unchanged draft inputs");
    }
    if (!base || !target ||
      lineage.review.kind !== target.kind || lineage.review.feedId !== target.feedId || lineage.review.feed !== target.feed ||
      lineage.review.identityAsset !== target.identityAsset || lineage.review.ticker !== target.ticker ||
      lineage.review.displayName !== target.displayName ||
      (target.displayNameInstruction !== null && !reviewedDisplayNameInstruction) ||
      base.stage !== lineage.step.stage || base.ordinal !== lineage.step.ordinal ||
      canonicalJson(base.prerequisiteStepIds as never) !== canonicalJson(lineage.step.prerequisiteStepIds as never) ||
      canonicalJson(base.requiredSigners as never) !== canonicalJson(lineage.step.requiredSigners as never)) {
      betaError("RECEIPT_MISMATCH", "reviewed step cannot hydrate this draft plan");
    }
    const prior = byStep.get(lineage.step.stepId);
    if (prior && canonicalJson(prior as never) !== canonicalJson(lineage.step as never)) {
      betaError("RECEIPT_MISMATCH", "retry changed reviewed expected-write lineage");
    }
    byStep.set(lineage.step.stepId, lineage.step);
  }
  return args.steps.map((step) => byStep.get(step.stepId) ?? step);
}

function instructionAccount(address: Address, isSigner = false, isWritable = false) { return { address, isSigner, isWritable }; }

function parseBlockhash(value: unknown): { blockhash: string; lastValidBlockHeight: bigint } {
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
  addresses: readonly Address[], mimirProgramId: Address, instructions?: readonly MimirBetaInstruction[]) {
  const response = await rpc.simulateTransaction(base64(wire), {
    commitment: "confirmed", encoding: "base64", sigVerify: false, replaceRecentBlockhash: false, minContextSlot,
    accounts: { addresses, encoding: "base64" },
  }).send();
  if (!response || typeof response !== "object") betaError("SIMULATION_FAILED", "simulation response malformed");
  const record = response as Record<string, unknown>; const context = record.context as Record<string, unknown> | undefined;
  const value = record.value as Record<string, unknown> | undefined; const slotValue = context?.slot;
  const slot = typeof slotValue === "bigint" ? slotValue : typeof slotValue === "number" && Number.isSafeInteger(slotValue) ? BigInt(slotValue) : -1n;
  if (value && slot >= minContextSlot && value.err !== null && value.err !== undefined) {
    throw new MimirBetaSimulationError(mimirBetaSimulationFailure(value.err, value.logs, mimirProgramId, instructions));
  }
  if (!value || slot < minContextSlot || value.err !== null) betaError("SIMULATION_FAILED", "exact unsigned transaction simulation failed");
  const logs = Array.isArray(value.logs) && value.logs.every((log) => typeof log === "string") ? value.logs as string[] : [];
  const logsHash = hex(await sha256(utf8(canonicalJson(logs as never))));
  let returnDataHash: string | null = null;
  if (value.returnData !== null && value.returnData !== undefined) {
    const returnData = value.returnData as Record<string, unknown>; const data = returnData.data;
    if (!Array.isArray(data) || data.length !== 2 || data[1] !== "base64" || typeof data[0] !== "string") betaError("SIMULATION_FAILED", "simulation return data malformed");
    returnDataHash = hex(await sha256(fromBase64(data[0])));
  }
  const units = value.unitsConsumed;
  const unitsConsumed = units === null || units === undefined ? null : typeof units === "bigint" ? units :
    typeof units === "number" && Number.isSafeInteger(units) && units >= 0 ? BigInt(units) : betaError("SIMULATION_FAILED", "simulation units malformed");
  if (!Array.isArray(value.accounts) || value.accounts.length !== addresses.length) {
    betaError("SIMULATION_FAILED", "simulation did not return the exact post-account vector");
  }
  const accounts = value.accounts.map((account, index) => decodeMimirBetaRpcAccount(addresses[index]!, account));
  return { facts: { status: "succeeded" as const, contextSlot: slot, unitsConsumed, logsHash, returnDataHash, error: null }, accounts };
}

async function classicFusedPointFits(dependencies: CreationDependencies, authority: Address,
  instructions: readonly MimirBetaInstruction[], minContextSlot: bigint): Promise<boolean> {
  const blockhash = parseBlockhash(await dependencies.rpc.getLatestBlockhash({ commitment: "confirmed" }).send());
  let wire: Uint8Array;
  try {
    wire = (await compileMimirBetaTransactionV1({ feePayer: authority, recentBlockhash: blockhash.blockhash,
      lastValidBlockHeight: blockhash.lastValidBlockHeight, instructions })).serializedTransaction;
  } catch (error) {
    if (error instanceof MimirBetaError && error.code === "TRANSACTION_TOO_LARGE") return false;
    throw error;
  }
  try {
    const response = await dependencies.rpc.simulateTransaction(base64(wire), {
      commitment: "confirmed", encoding: "base64", sigVerify: false, replaceRecentBlockhash: false, minContextSlot,
    }).send() as { value?: { err?: unknown } } | null;
    return response?.value?.err === null;
  } catch {
    return false;
  }
}

async function buildExpectedWrites(args: {
  readonly specs: readonly ExpectedTransitionSpec[];
  readonly before: readonly (MimirBetaAccount | null)[];
  readonly after: readonly (MimirBetaAccount | null)[];
  readonly addresses: readonly Address[];
  readonly writableAddresses: readonly Address[];
  readonly feePayer: Address;
  readonly simulationSlot: bigint;
  readonly deployment: MimirBetaFacadeDeployment;
  readonly compositeFee?: Readonly<{ feeVault: Address; collateralLock: Address; treasury: Address; total: bigint; ownerShareBps: number }>;
  readonly compositeActivationFee?: Readonly<{ treasury: Address; owners: readonly Address[];
    assets: readonly Readonly<{ address: Address; owner: Address }>[] }>;
}): Promise<readonly MimirBetaExpectedWrite[]> {
  const before = new Map(args.addresses.map((address, index) => [address, args.before[index] ?? null]));
  const after = new Map(args.addresses.map((address, index) => [address, args.after[index] ?? null]));
  for (const entry of args.compositeActivationFee?.assets ?? []) {
    const account = after.get(entry.address);
    if (!account || decodeMimirBetaCoreAsset(account, args.deployment, entry.address).liveOwner !== entry.owner) {
      betaError("SIMULATION_FAILED", "simulated Classic Core owner differs from activation payout", entry.address);
    }
  }
  const accountSpecs = new Map<Address, Extract<ExpectedTransitionSpec, { kind: "account" }>>();
  const burnIdentities = new Set<string>();
  const burnIndexes = new Set<number>();
  const specs = args.specs.filter((spec) => {
    if (spec.kind === "account") {
      const first = accountSpecs.get(spec.address);
      if (!first) { accountSpecs.set(spec.address, spec); return true; }
      if (first.transition !== "write" || spec.transition !== "write" || first.ownerAfter !== spec.ownerAfter ||
        !sameExpectedDataLength(first.dataLengthAfter, spec.dataLengthAfter) || first.codec !== spec.codec || first.description !== spec.description) {
        betaError("PROGRAM_ABI_MISMATCH", "incompatible duplicate account transition spec", spec.address);
      }
      return false;
    }
    const identity = canonicalJson({ outerInstructionIndex: spec.outerInstructionIndex, tokenProgram: spec.tokenProgram,
      sourceTokenAccount: spec.address, mint: spec.mint, authority: spec.authority, amountRaw: spec.amountRaw,
      decimals: spec.decimals });
    if (burnIdentities.has(identity) || burnIndexes.has(spec.outerInstructionIndex)) {
      betaError("PROGRAM_ABI_MISMATCH", "duplicate BurnChecked transition spec", spec.address);
    }
    burnIdentities.add(identity); burnIndexes.add(spec.outerInstructionIndex);
    return true;
  });
  await assertMimirBetaNativeRefreshTrios({
    writes: args.specs.flatMap((spec) => spec.kind === "account" &&
      (spec.codec === "native-mono-source-ring-v1" || spec.codec === "native-mono-feed-twap-v0" ||
        spec.codec === "native-mono-feed-snapshot-v0")
      ? [{ codec: spec.codec, address: spec.address, account: after.get(spec.address) ?? null }] : []),
    programId: args.deployment.mimirProgramId,
    transactionSlot: args.simulationSlot,
    accountContextSlot: args.simulationSlot,
  });
  const burns = specs.filter((spec): spec is Extract<ExpectedTransitionSpec, { kind: "spl-token-burn-checked" }> =>
    spec.kind === "spl-token-burn-checked");
  const oneCharSpends = args.specs.filter((spec) => spec.kind === "account" && spec.description === ONE_CHAR_SPEND_DESCRIPTION);
  if (oneCharSpends.length > 0) {
    const address = oneCharSpends[0]!.address;
    const pre = before.get(address); const post = after.get(address);
    if (oneCharSpends.some((spec) => spec.address !== address) || !pre || !post) {
      betaError("SIMULATION_FAILED", "one-character allowance state missing", address);
    }
    const preAllowance = decodeMimirOneCharAllowance(pre.data); const postAllowance = decodeMimirOneCharAllowance(post.data);
    const spent = BigInt(oneCharSpends.length);
    if (preAllowance.remaining - postAllowance.remaining !== spent || postAllowance.revision - preAllowance.revision !== spent ||
      postAllowance.bump !== preAllowance.bump) {
      betaError("SIMULATION_FAILED", "one-character allowance simulation delta mismatch", address);
    }
  }
  if (burns.length + oneCharSpends.length > 1) {
    const groups = new Map<string, { proof: typeof burns[number]; total: bigint }>();
    for (const burn of burns) {
      const key = canonicalJson({ tokenProgram: burn.tokenProgram, sourceTokenAccount: burn.address, mint: burn.mint,
        authority: burn.authority, decimals: burn.decimals });
      const group = groups.get(key) ?? { proof: burn, total: 0n };
      if (burn.amountRaw <= 0n || group.total > U64_MAX - burn.amountRaw) {
        betaError("PROGRAM_ABI_MISMATCH", "aggregate BurnChecked amount overflows u64", burn.address);
      }
      group.total += burn.amountRaw; groups.set(key, group);
    }
    for (const { proof, total } of groups.values()) {
      const preSource = before.get(proof.address); const postSource = after.get(proof.address);
      const preMint = before.get(proof.mint); const postMint = after.get(proof.mint);
      if (!preSource || !postSource || !preMint || !postMint) {
        betaError("SIMULATION_FAILED", "aggregate BurnChecked source/mint state missing", proof.address);
      }
      const decodedPreSource = decodeMimirBetaSplTokenAccount(preSource, proof.tokenProgram);
      const decodedPostSource = decodeMimirBetaSplTokenAccount(postSource, proof.tokenProgram);
      const decodedPreMint = decodeMimirBetaSplMint(preMint, proof.tokenProgram);
      const decodedPostMint = decodeMimirBetaSplMint(postMint, proof.tokenProgram);
      if (decodedPreSource.amount < total || decodedPreMint.supply < total ||
        decodedPreSource.amount - decodedPostSource.amount !== total || decodedPreMint.supply - decodedPostMint.supply !== total ||
        decodedPreSource.mint !== proof.mint || decodedPostSource.mint !== proof.mint ||
        decodedPreSource.owner !== proof.authority || decodedPostSource.owner !== proof.authority ||
        decodedPreMint.decimals !== proof.decimals || decodedPostMint.decimals !== proof.decimals) {
        betaError("SIMULATION_FAILED", "aggregate BurnChecked simulation delta mismatch", proof.address);
      }
    }
    const assets = specs.filter((spec) => spec.kind === "account" && spec.transition === "create" && spec.codec === "mpl-core-asset-v1");
    const collections = specs.filter((spec) => spec.kind === "account" && spec.transition === "write" && spec.codec === "mpl-core-collection-v1");
    if (assets.length !== burns.length + oneCharSpends.length || collections.length !== 1) {
      betaError("PROGRAM_ABI_MISMATCH", "aggregate activation Core proof count mismatch");
    }
    const collection = collections[0]!;
    const preCollection = before.get(collection.address); const postCollection = after.get(collection.address);
    if (!preCollection || !postCollection) betaError("SIMULATION_FAILED", "aggregate collection state missing", collection.address);
    const decodedPre = decodeMimirBetaCoreCollection(preCollection, args.deployment);
    const decodedPost = decodeMimirBetaCoreCollection(postCollection, args.deployment);
    const count = assets.length;
    if (decodedPre.numMinted > 0xffff_ffff - count || decodedPre.currentSize > 0xffff_ffff - count ||
      decodedPost.numMinted !== decodedPre.numMinted + count || decodedPost.currentSize !== decodedPre.currentSize + count) {
      betaError("SIMULATION_FAILED", "aggregate collection counter delta mismatch", collection.address);
    }
  }
  const writes = await Promise.all(specs.map(async (spec): Promise<MimirBetaExpectedWrite> => {
    if (spec.kind === "spl-token-burn-checked") {
      return {
        address: spec.address,
        effect: "token-burn",
        ownerAfter: spec.tokenProgram,
        dataLengthAfter: 165,
        discriminatorHex: null,
        description: spec.description,
        proof: {
          kind: "spl-token-burn-checked",
          tokenProgram: spec.tokenProgram,
          mint: spec.mint,
          sourceTokenAccount: spec.address,
          authority: spec.authority,
          amountRaw: spec.amountRaw,
          decimals: spec.decimals,
          outerInstructionIndex: spec.outerInstructionIndex,
        },
      };
    }
    const pre = before.get(spec.address) ?? null;
    const simulatedPost = after.get(spec.address) ?? null;
    const post = spec.transition === "close" && isAbsentPostAccount(simulatedPost) ? null : simulatedPost;
    if ((spec.transition === "create" && pre !== null) || (spec.transition !== "create" && pre === null) ||
      (spec.transition === "close" ? post !== null : post === null)) {
      betaError("SIMULATION_FAILED", `simulation transition ${spec.transition} mismatch`, spec.address);
    }
    if (post && (post.owner !== spec.ownerAfter || !matchesExpectedDataLength(spec.dataLengthAfter, post.data.length) || post.executable)) {
      betaError("SIMULATION_FAILED", "simulation post-account tuple differs from current ABI", spec.address);
    }
    const afterCondition = post === null ? { exists: false as const, lamports: 0n as const } : {
      exists: true as const,
      lamports: post.lamports,
      owner: post.owner,
      executable: post.executable,
      data: spec.codec ? await (async (codec: MimirBetaReconciliationCodec, oneCharTransition?: MimirBetaOneCharTransitionEvidence) => ({
        kind: "sdk-codec" as const,
        codec,
        length: post.data.length,
        semanticHash: await createMimirBetaReconciliationSemanticHash({ codec, address: spec.address,
          account: post, transactionSlot: args.simulationSlot, blockTime: null,
          ...(spec.sampledTransition ? { sampledTransition: spec.sampledTransition, sampledRing: after.get(spec.sampledTransition.ring) ?? null } : {}),
          ...(oneCharTransition ? { oneCharTransition } : {}) }),
        ...(spec.sampledTransition ? { sampledTransition: spec.sampledTransition } : {}),
        ...(oneCharTransition ? { oneCharTransition } : {}),
      }))(spec.codec, spec.codec === "one-char-allowance-v1" ? { consumed: oneCharSpends.length,
        revisionAfter: decodeMimirOneCharAllowance(post.data).revision.toString() } : undefined) : {
        kind: "exact" as const,
        length: post.data.length,
        sha256: hex(await sha256(post.data)),
      },
    };
    return {
      address: spec.address,
      effect: spec.transition,
      ownerAfter: spec.ownerAfter,
      dataLengthAfter: post?.data.length ?? null,
      discriminatorHex: post && post.data.length >= 8 ? hex(post.data.subarray(0, 8)) : null,
      description: spec.description,
      proof: { kind: "account", transition: spec.transition, before: await fingerprintMimirBetaAccount(pre), after: afterCondition },
    };
  }));
  const accountAddresses = new Set(writes.filter((write) => write.proof.kind === "account").map((write) => write.address));
  if (accountAddresses.has(args.feePayer)) {
    betaError("PROGRAM_ABI_MISMATCH", "fee payer cannot also be an account transition", args.feePayer);
  }
  const emptySystemAccount = (account: MimirBetaAccount | null) => account === null ||
    account.owner === args.deployment.systemProgramId && !account.executable && account.data.length === 0;
  const sameAccountState = (left: MimirBetaAccount | null, right: MimirBetaAccount | null): boolean =>
    emptySystemAccount(left) && emptySystemAccount(right) || left !== null && right !== null &&
      left.owner === right.owner && left.executable === right.executable && bytesEqual(left.data, right.data);
  const lamportWrites: MimirBetaExpectedWrite[] = [];
  for (const address of args.writableAddresses) {
    if (accountAddresses.has(address)) continue;
    const pre = before.get(address) ?? null;
    const post = after.get(address) ?? null;
    if (!sameAccountState(pre, post)) {
      betaError("PROGRAM_ABI_MISMATCH", "writable account has an unmodelled non-lamport transition", address);
    }
    if (address === args.feePayer) continue;
    const delta = (post?.lamports ?? 0n) - (pre?.lamports ?? 0n);
    if (delta === 0n) continue;
    lamportWrites.push({
      address,
      effect: "lamports",
      ownerAfter: null,
      dataLengthAfter: null,
      discriminatorHex: null,
      description: "apply exact reviewed program lamport delta",
      proof: { kind: "lamports", programDeltaLamports: delta },
    });
  }
  let otherProgramDelta = 0n;
  for (const write of writes) {
    if (write.proof.kind !== "account") continue;
    const postLamports = write.proof.after.exists ? write.proof.after.lamports : 0n;
    otherProgramDelta += postLamports - write.proof.before.lamports;
  }
  for (const write of lamportWrites) {
    if (write.proof.kind === "lamports") otherProgramDelta += write.proof.programDeltaLamports;
  }
  const payerProgramDelta = -otherProgramDelta;
  if (payerProgramDelta !== 0n) {
    lamportWrites.push({
      address: args.feePayer,
      effect: "lamports",
      ownerAfter: null,
      dataLengthAfter: null,
      discriminatorHex: null,
      description: "apply fee-normalized exact payer program lamport delta",
      proof: { kind: "lamports", programDeltaLamports: payerProgramDelta },
    });
  }
  const activationCredit = (address: Address): bigint => {
    if (!args.compositeActivationFee || address === args.feePayer) return 0n;
    const ownerCredits = BigInt(args.compositeActivationFee.owners.filter((owner) => owner === address).length) *
      COMPOSITE_ACTIVATION_OWNER_FEE_LAMPORTS;
    const treasuryCredit = args.compositeActivationFee.treasury === address
      ? COMPOSITE_ACTIVATION_TREASURY_FEE_LAMPORTS * BigInt(args.compositeActivationFee.owners.length) +
        COMPOSITE_ACTIVATION_CREATION_FEE_LAMPORTS : 0n;
    return ownerCredits + treasuryCredit;
  };
  if (args.compositeActivationFee) {
    const expected = new Map<Address, bigint>();
    for (const owner of args.compositeActivationFee.owners) {
      if (owner !== args.feePayer) expected.set(owner,
        (expected.get(owner) ?? 0n) + COMPOSITE_ACTIVATION_OWNER_FEE_LAMPORTS);
    }
    const { treasury, owners } = args.compositeActivationFee;
    if (treasury !== args.feePayer) expected.set(treasury,
      (expected.get(treasury) ?? 0n) + COMPOSITE_ACTIVATION_TREASURY_FEE_LAMPORTS * BigInt(owners.length) +
        COMPOSITE_ACTIVATION_CREATION_FEE_LAMPORTS);
    if (args.compositeFee && args.compositeFee.treasury !== args.feePayer) {
      const ownerShare = args.compositeFee.total * BigInt(args.compositeFee.ownerShareBps) / 10_000n;
      expected.set(args.compositeFee.treasury,
        (expected.get(args.compositeFee.treasury) ?? 0n) + args.compositeFee.total - ownerShare);
    }
    for (const [address, amount] of expected) {
      const write = lamportWrites.find((candidate) => candidate.address === address && candidate.proof.kind === "lamports");
      if ((write?.proof.kind === "lamports" ? write.proof.programDeltaLamports : 0n) !== amount) {
        betaError("SIMULATION_FAILED", "Composite activation owner/Treasury payment delta differs from fixed policy", address);
      }
    }
  }
  if (args.compositeFee) {
    const accountDelta = (address: Address): bigint => {
      const write = writes.find((candidate) => candidate.address === address && candidate.proof.kind === "account");
      if (!write || write.proof.kind !== "account" || !write.proof.after.exists) {
        return betaError("PROGRAM_ABI_MISMATCH", "composite fee account proof missing", address);
      }
      return write.proof.after.lamports - write.proof.before.lamports;
    };
    const lamportDelta = (address: Address): bigint => {
      const write = lamportWrites.find((candidate) => candidate.address === address && candidate.proof.kind === "lamports");
      return write?.proof.kind === "lamports" ? write.proof.programDeltaLamports : 0n;
    };
    const vaultShare = args.compositeFee.total * BigInt(args.compositeFee.ownerShareBps) / 10_000n;
    const treasuryShare = args.compositeFee.total - vaultShare;
    const vaultRent = before.get(args.compositeFee.feeVault) === null ? accountDelta(args.compositeFee.collateralLock) : 0n;
    if (accountDelta(args.compositeFee.feeVault) - vaultRent !== vaultShare ||
        args.compositeFee.treasury !== args.feePayer &&
          lamportDelta(args.compositeFee.treasury) - activationCredit(args.compositeFee.treasury) !== treasuryShare) {
      betaError("SIMULATION_FAILED", "composite refresh fee split differs from configured owner/treasury policy");
    }
  }
  return [...writes, ...lamportWrites];
}

function isAbsentPostAccount(account: MimirBetaAccount | null): boolean {
  return account === null || account.owner === MIMIR_BETA_SYSTEM_PROGRAM_ID && account.lamports === 0n &&
    account.data.length === 0 && !account.executable;
}

async function admitConfiguredComposite(args: {
  readonly dependencies: CreationDependencies;
  readonly input: PrepareCompositeFeedArgs;
  readonly contextSlot: bigint;
  readonly displayName: string;
  readonly config: Awaited<ReturnType<typeof encodeMimirBetaCompositeV1Config>>;
  readonly feeVault: Address;
  readonly collateralLock: Address;
  readonly snapshot: Address;
  readonly tickerPda: Address;
  readonly ticker: string;
  readonly identityRoot: Address;
  readonly identityAgent: Address;
  readonly displayNameMetadata: Address;
  readonly configureReceipts: readonly MimirBetaReviewedStepLineage[];
  readonly expectedCollateralMint: Address;
  readonly verifierWatermark: bigint;
}): Promise<Readonly<{ slot: bigint; rootPresent: boolean }>> {
  const { dependencies, input } = args;
  const [identityRegistry] = await dependencies.identity.deriveRegistryConfig();
  const addresses = uniqueAddresses([args.config.configAddress, args.feeVault, args.collateralLock, args.snapshot,
    args.tickerPda, args.identityRoot, identityRegistry, args.identityAgent, args.displayNameMetadata,
    dependencies.deployment.physicalCollection, input.identity.asset]);
  const accountContext = await new FinalizedRpcReader(dependencies.rpc).accounts(addresses, args.contextSlot);
  if (accountContext.slot < args.verifierWatermark) {
    betaError("RPC_CONTEXT_MISMATCH", "configured account context predates verified activation evidence");
  }
  const byAddress = new Map(addresses.map((address, index) => [address, accountContext.value[index]!] as const));
  const requireAccount = (address: Address, owner: Address, label: string): MimirBetaAccount => {
    const account = byAddress.get(address) ?? null;
    if (!account) betaError("ACCOUNT_NOT_FOUND", `${label} is missing`, address);
    if (account.owner !== owner || account.executable) betaError("ACCOUNT_OWNER_MISMATCH", `${label} owner mismatch`, address);
    return account;
  };

  const configAccount = requireAccount(args.config.configAddress, dependencies.deployment.mimirProgramId, "configured Composite");
  const decoded = decodeMimirCompositeConfig(configAccount.data);
  const configView = new DataView(configAccount.data.buffer, configAccount.data.byteOffset, configAccount.data.byteLength);
  const revision = configAccount.data.length === 656 ? configView.getBigUint64(168, true) : 0n;
  if (configAccount.data.length !== 656 || decoded.version !== 1 || decoded.identityAsset !== input.identity.asset || revision !== 1n) {
    betaError("RECONCILIATION_CONFLICT", "configured Composite is not the expected immutable revision 1", args.config.configAddress);
  }
  const historicalConfig = await encodeMimirBetaCompositeV1Config({
    programId: dependencies.deployment.mimirProgramId,
    creator: input.authority,
    quoteMint: input.quoteMint,
    solConversionSourceConfig: input.solConversionSourceConfig,
    priceExponent: input.policy.priceExponent,
    maxSnapshotAgeSlots: input.policy.maxSnapshotAgeSlots,
    maxComponentSnapshotAgeSlots: input.policy.maxComponentSnapshotAgeSlots,
    maxComponentConfidenceBps: input.policy.maxComponentConfidenceBps,
    maxComponentDispersionBps: input.policy.maxComponentDispersionBps,
    registryEpoch: configView.getBigUint64(160, true),
    configRevision: revision,
    adminConfigRevisionAtCreation: configView.getBigUint64(176, true),
    components: input.components,
    identityAsset: input.identity.asset,
    ticker: args.ticker,
  });
  if (historicalConfig.feedId !== args.config.feedId || historicalConfig.configAddress !== args.config.configAddress ||
    !bytesEqual(configAccount.data, historicalConfig.config)) {
    betaError("RECONCILIATION_CONFLICT", "configured Composite differs from caller intent", args.config.configAddress);
  }

  const rootAccount = requireAccount(args.identityRoot, dependencies.deployment.agentRegistryProgramId, "8004 root config");
  const registryAccount = requireAccount(identityRegistry, dependencies.deployment.agentRegistryProgramId, "8004 registry config");
  const agentAccount = requireAccount(args.identityAgent, dependencies.deployment.agentRegistryProgramId, "8004 agent account");
  const identityRootConfig = decodeMimir8004RootConfig(rootAccount.data);
  const registry = decodeMimir8004RegistryConfig(registryAccount.data);
  const agent = decodeMimir8004AgentAccount(agentAccount.data);
  await verifyMimir8004ConfigPdas({ adapter: dependencies.identity, rootAddress: args.identityRoot, root: identityRootConfig,
    registryAddress: identityRegistry, registry });
  const [, agentBump] = await dependencies.identity.deriveAgentAccount(input.identity.asset);
  if (identityRootConfig.baseCollection !== dependencies.deployment.physicalCollection || registry.collection !== dependencies.deployment.physicalCollection ||
    agent.bump !== agentBump || agent.asset !== input.identity.asset || agent.creator !== input.authority ||
    agent.collection !== dependencies.deployment.physicalCollection || agent.atomEnabled || !agent.collectionPointerLocked ||
    agent.collectionPointer !== dependencies.deployment.collectionPointer) {
    betaError("IDENTITY_UNVERIFIED", "configured 8004 identity binding mismatch", args.identityAgent);
  }
  const collectionAccount = requireAccount(dependencies.deployment.physicalCollection, dependencies.deployment.mplCoreProgramId,
    "Core collection");
  const assetAccount = requireAccount(input.identity.asset, dependencies.deployment.mplCoreProgramId, "Core identity asset");
  const collection = decodeMimirBetaCoreCollection(collectionAccount, dependencies.deployment);
  const asset = decodeMimirBetaCoreAsset(assetAccount, dependencies.deployment, input.identity.asset);
  if (collection.updateAuthority !== identityRegistry || asset.collection !== dependencies.deployment.physicalCollection ||
    asset.liveOwner !== input.authority) betaError("IDENTITY_UNVERIFIED", "configured Core identity is not owned by the payer");
  const metadataAccount = requireAccount(args.displayNameMetadata, dependencies.deployment.agentRegistryProgramId,
    "immutable display-name metadata");
  const metadata = decodeMimir8004DisplayNameMetadata(metadataAccount.data);
  const [, metadataBump] = await dependencies.identity.deriveDisplayNameMetadata(input.identity.asset);
  if (metadata.asset !== input.identity.asset || metadata.bump !== metadataBump || metadata.displayName !== args.displayName) {
    betaError("IDENTITY_UNVERIFIED", "configured immutable display name differs from caller intent");
  }

  const [tickerAddress, tickerBump] = await deriveMimirBetaTickerPda(dependencies.deployment.mimirProgramId, args.ticker);
  const tickerAccount = requireAccount(tickerAddress, dependencies.deployment.mimirProgramId, "Composite ticker claim");
  const claim = decodeMimirTickerClaim(tickerAccount.data);
  if (tickerAddress !== args.tickerPda || claim.config !== args.config.configAddress || claim.bump !== tickerBump) {
    betaError("RECONCILIATION_CONFLICT", "Composite ticker claim does not point back to its config", tickerAddress);
  }

  const [feeVaultAddress, feeVaultBump] = await deriveMimirBetaPda({ programId: dependencies.deployment.mimirProgramId,
    seed: "feed_fee_vault", values: [addressBytes(args.config.feedId)] });
  const feeVaultAccount = requireAccount(feeVaultAddress, dependencies.deployment.mimirProgramId, "Composite fee vault");
  const feeVault = decodeMimirBetaCompositeFeeVault(feeVaultAccount.data);
  if (feeVaultAddress !== args.feeVault || feeVault.feed !== args.config.feedId || feeVault.compositeConfig !== args.config.configAddress ||
    feeVault.identityAsset !== input.identity.asset || feeVault.bump !== feeVaultBump) {
    betaError("PDA_MISMATCH", "Composite fee vault binding mismatch", feeVaultAddress);
  }

  const [lockAddress, lockBump] = await deriveMimirBetaPda({ programId: dependencies.deployment.mimirProgramId,
    seed: "feed_collateral_lock", values: [addressBytes(args.config.feedId)] });
  const lock = requireAccount(lockAddress, dependencies.deployment.mimirProgramId, "Composite collateral lock");
  if (lockAddress !== args.collateralLock || lock.data.length !== 160) {
    betaError("ACCOUNT_MALFORMED", "configured collateral lock is not canonical", lockAddress);
  }
  let lockHeader: ReturnType<typeof decodeFeedCollateralLockHeader>;
  try { lockHeader = decodeFeedCollateralLockHeader(lock.data); }
  catch { betaError("ACCOUNT_MALFORMED", "configured collateral lock is not canonical", lockAddress); }
  const historicalAdminRevision = configView.getBigUint64(176, true);
  if (lockHeader.feedId.length !== 32 || !bytesEqual(lockHeader.feedId, addressBytes(args.config.feedId)) ||
    !bytesEqual(lockHeader.creator, addressBytes(input.authority)) ||
    !bytesEqual(lockHeader.collateralMint, addressBytes(args.expectedCollateralMint)) ||
    lockHeader.adminConfigRevisionAtCreation !== historicalAdminRevision || lockHeader.bump !== lockBump ||
    lockHeader.createdSlot > accountContext.slot || lockHeader.createdUnixTs <= 0n) {
    betaError("ACCOUNT_MALFORMED", "configured collateral lock is not canonical", lockAddress);
  }

  const rootSnapshotAccount = byAddress.get(args.snapshot) ?? null;
  const presentRoot = !isAbsentPostAccount(rootSnapshotAccount);
  if (presentRoot) {
    if (!rootSnapshotAccount || rootSnapshotAccount.owner !== dependencies.deployment.mimirProgramId ||
      rootSnapshotAccount.executable || rootSnapshotAccount.data.length !== 720) {
      betaError("RECONCILIATION_CONFLICT", "Composite root snapshot exists with an invalid account shape", args.snapshot);
    }
  }

  for (const receipt of args.configureReceipts) {
    const tag81 = receipt.review.instructions.map(({ programAddress, dataBase64 }) => ({ programAddress, data: fromBase64(dataBase64) }))
      .find(({ programAddress, data }) => programAddress === dependencies.deployment.mimirProgramId && data[0] === 81);
    if (receipt.step.stepId !== "composite:configure" || receipt.review.kind !== "composite" ||
      receipt.review.feedId !== args.config.feedId || receipt.review.feed !== args.config.configAddress ||
      receipt.review.identityAsset !== input.identity.asset || receipt.review.ticker !== args.ticker ||
      receipt.review.displayName !== args.displayName || !tag81 || !bytesEqual(tag81.data.subarray(1, 657), configAccount.data)) {
      betaError("RECEIPT_MISMATCH", "authenticated configure receipt differs from configured account intent");
    }
  }
  return { slot: accountContext.slot, rootPresent: presentRoot };
}

async function prepareReview(args: {
  readonly dependencies: CreationDependencies;
  readonly contextSlot: bigint;
  readonly draftHash: string;
  readonly plan: MimirBetaUnsignedPlan;
  readonly step: MimirBetaPlanStep;
  readonly instructions: readonly MimirBetaInstruction[];
  readonly specs: readonly ExpectedTransitionSpec[];
  readonly transientAddresses?: readonly Address[];
  readonly target: ReviewTarget;
  readonly compositeFee?: Readonly<{ feeVault: Address; collateralLock: Address; treasury: Address; total: bigint; ownerShareBps: number }>;
  readonly compositeActivationFee?: Readonly<{ treasury: Address; owners: readonly Address[];
    assets: readonly Readonly<{ address: Address; owner: Address }>[] }>;
}): Promise<MimirBetaPreparedStep> {
  const blockhash = parseBlockhash(await args.dependencies.rpc.getLatestBlockhash({ commitment: "confirmed" }).send());
  const transaction = await compileMimirBetaTransactionV1({ feePayer: args.plan.authority, recentBlockhash: blockhash.blockhash,
    lastValidBlockHeight: blockhash.lastValidBlockHeight, instructions: args.instructions,
  });
  if (args.specs.length === 0) betaError("PROGRAM_ABI_MISMATCH", "reviewable step has no proof-complete transition specs");
  const writableAddresses = uniqueAddresses([args.plan.authority, ...args.instructions.flatMap((instruction) =>
    instruction.accounts.filter((account) => account.isWritable).map((account) => account.address))]);
  const addresses = uniqueAddresses([...specAddresses(args.specs), ...(args.transientAddresses ?? []), ...writableAddresses,
    ...(args.compositeActivationFee?.assets.map(({ address }) => address) ?? [])]);
  const before = await new FinalizedRpcReader(args.dependencies.rpc, "confirmed").accounts(addresses, args.contextSlot);
  const burnTotals = new Map<Address, bigint>();
  for (const spec of args.specs) {
    if (spec.kind !== "spl-token-burn-checked") continue;
    const total = (burnTotals.get(spec.address) ?? 0n) + spec.amountRaw;
    const source = before.value[addresses.indexOf(spec.address)];
    if (!source || total > U64_MAX || decodeMimirBetaSplTokenAccount(source, spec.tokenProgram).amount < total) {
      betaError("SIMULATION_FAILED", "creator balance cannot cover activation burns", spec.address);
    }
    burnTotals.set(spec.address, total);
  }
  const simulated = await simulateExact(args.dependencies.rpc, transaction.serializedTransaction, before.slot, addresses, args.dependencies.deployment.mimirProgramId, args.instructions);
  for (const address of args.transientAddresses ?? []) {
    const index = addresses.indexOf(address);
    if (before.value[index] !== null || !isAbsentPostAccount(simulated.accounts[index]!)) {
      betaError("SIMULATION_FAILED", "transient proposal must be absent before and after exact simulation", address);
    }
  }
  const transientAddresses = new Set(args.transientAddresses ?? []);
  const after = simulated.accounts.map((account, index) => transientAddresses.has(addresses[index]!) ? null : account);
  const moduleSpecs = await sampledModuleSpecs({ specified: specAddresses(args.specs), addresses, writableAddresses, before: before.value, after,
    payer: args.plan.authority, programId: args.dependencies.deployment.mimirProgramId, rpc: args.dependencies.rpc });
  const expectedWrites = await buildExpectedWrites({ specs: [...args.specs, ...moduleSpecs], before: before.value, after,
    addresses, writableAddresses, feePayer: args.plan.authority, simulationSlot: simulated.facts.contextSlot,
    deployment: args.dependencies.deployment, compositeFee: args.compositeFee,
    compositeActivationFee: args.compositeActivationFee });
  const step: MimirBetaPlanStep = { ...args.step, expectedWrites };
  const instructionReviews = await Promise.all(args.instructions.map(async (instruction) => ({ programAddress: instruction.programAddress,
    accounts: instruction.accounts, dataBase64: base64(instruction.data), dataSha256: hex(await sha256(instruction.data)) })));
  const expectedWritesHash = await createExpectedWritesHash(expectedWrites);
  const stepIntentHash = await createStepIntentHash({ draftHash: args.draftHash, step, expectedWritesHash });
  const review: MimirBetaCreationReviewV1 = {
    schema: "mimir-beta-creation-review", version: 1, draftHash: args.draftHash, stepId: args.step.stepId,
    kind: args.target.kind, cluster: args.plan.cluster, programId: args.plan.programId, authority: args.plan.authority,
    feedId: args.target.feedId, feed: args.target.feed, identityAsset: args.target.identityAsset, displayName: args.target.displayName,
    ticker: args.target.ticker,
    requiredSigners: transaction.requiredSigners, instructions: instructionReviews,
    expectedWrites, messageHash: transaction.messageHash,
    stepIntentHash, expectedWritesHash,
    packet: transaction.packet, simulation: simulated.facts, warnings: [],
  };
  const hashes = await createReviewHash(review);
  const renewalWitnesses = await createMimirBetaRenewalWitnesses(expectedWrites,
    new Map(addresses.map((address, index) => [address, before.value[index] ?? null])),
    new Map(addresses.map((address, index) => [address, after[index] ?? null])), args.dependencies.deployment);
  return { step, transaction, review, ...hashes, renewalWitnesses };
}

export async function createMimirBetaRenewalWitnesses(
  writes: readonly MimirBetaExpectedWrite[],
  before: ReadonlyMap<Address, MimirBetaAccount | null>,
  after: ReadonlyMap<Address, MimirBetaAccount | null>,
  deployment: MimirBetaDeployment,
): Promise<readonly MimirBetaRenewalWitness[]> {
  const witnesses: MimirBetaRenewalWitness[] = [];
  for (const write of writes) {
    const role = sharedAccountRole(write, writes);
    if (role !== "core-collection" && role !== "burn-mint" && role !== "one-char-allowance") continue;
    const pre = before.get(write.address); const post = after.get(write.address);
    if (!pre || !post) betaError("SIMULATION_FAILED", "shared account state missing", write.address);
    const stable = (account: MimirBetaAccount, offset: number, length: number) => {
      const data = Uint8Array.from(account.data); data.fill(0, offset, offset + length);
      return sha256(utf8(canonicalJson({ owner: account.owner, executable: account.executable, data: hex(data) })));
    };
    let effect: string; let offset: number; let length: number;
    if (role === "core-collection") {
      const decodedPre = decodeMimirBetaCoreCollection(pre, deployment);
      const decodedPost = decodeMimirBetaCoreCollection(post, deployment);
      offset = collectionBaseEnd(post.data) - 8; length = 8;
      if (collectionBaseEnd(pre.data) - 8 !== offset) betaError("SIMULATION_FAILED", "shared collection layout changed", write.address);
      effect = canonicalJson({ numMinted: decodedPost.numMinted - decodedPre.numMinted,
        currentSize: decodedPost.currentSize - decodedPre.currentSize });
    } else if (role === "one-char-allowance") {
      const decodedPre = decodeMimirOneCharAllowance(pre.data); const decodedPost = decodeMimirOneCharAllowance(post.data);
      offset = 10; length = 16;
      effect = canonicalJson({ remaining: (decodedPost.remaining - decodedPre.remaining).toString(),
        revision: (decodedPost.revision - decodedPre.revision).toString() });
    } else {
      const decodedPre = decodeMimirBetaSplMint(pre, post.owner);
      const decodedPost = decodeMimirBetaSplMint(post, post.owner);
      offset = 36; length = 8;
      effect = canonicalJson({ supply: (decodedPost.supply - decodedPre.supply).toString() });
    }
    witnesses.push({ address: write.address, role, beforeStableSha256: hex(await stable(pre, offset, length)),
      afterStableSha256: hex(await stable(post, offset, length)), effect });
  }
  return witnesses;
}

function assertRetryReviewBinding(args: {
  readonly action: ReturnType<typeof reconcileStepReceipts>["action"];
  readonly receipts: readonly MimirBetaStageReceipt[];
  readonly next: MimirBetaPreparedStep;
}): void {
  if (args.action !== "retry-once") return;
  const prior = args.receipts.filter((receipt) => receipt.stepId === args.next.step.stepId);
  if (prior.length !== 1 || prior[0]!.attempt !== 1 ||
    prior[0]!.stepIntentHash !== args.next.review.stepIntentHash ||
    prior[0]!.expectedWritesHash !== args.next.review.expectedWritesHash ||
    prior[0]!.messageHash === args.next.transaction.messageHash ||
    prior[0]!.reviewHash === args.next.reviewHash) {
    betaError("RECEIPT_MISMATCH", "retry must preserve intent and expected writes while refreshing review and message");
  }
}

function preparedBase(args: { draft: { canonicalDraftJson: string; draftHash: string }; selectedPools: readonly MimirBetaEligiblePool[] | null;
  plan: MimirBetaUnsignedPlan; reconciliation: ReturnType<typeof reconcileStepReceipts>; next: MimirBetaPreparedStep | null }): MimirBetaPreparedCreation {
  return { schema: "mimir-beta-prepared-creation", version: 1, canonicalDraftJson: args.draft.canonicalDraftJson,
    draftHash: args.draft.draftHash, selectedPools: args.selectedPools, plan: args.plan, reconciliation: args.reconciliation, next: args.next };
}

async function identityInstructions(dependencies: CreationDependencies, identity: MimirBetaIdentityDraft, authority: Address): Promise<readonly MimirBetaInstruction[]> {
  return Promise.all([
    dependencies.identity.buildRegister({ asset: identity.asset, authority, agentUri: identity.agentUri }),
    dependencies.identity.buildSetCollectionPointer({ asset: identity.asset, authority }),
  ]);
}

interface FundingStepSelection {
  readonly instructions: readonly MimirBetaInstruction[];
  readonly specs: readonly ExpectedTransitionSpec[];
  readonly rentSpecs?: readonly ExpectedTransitionSpec[];
  readonly identities?: readonly MimirBetaIdentityDraft[];
}

async function estimateFundingCosts(args: {
  readonly dependencies: CreationDependencies;
  readonly authority: Address;
  readonly minContextSlot: bigint;
  readonly steps: readonly FundingStepSelection[];
  readonly identities: readonly MimirBetaIdentityDraft[];
  readonly externallyCreatedCollateralAccount?: Address;
  readonly protocolFeeLamports?: bigint;
}): Promise<MimirBetaFundingCosts> {
  const { rpc, deployment, identity } = args.dependencies;
  if (!rpc.getFeeForMessage) {
    betaError("CREATION_CONTEXT_REQUIRED", "funding cost RPC methods are unavailable");
  }
  const u64 = (value: unknown, label: string, positive = false): bigint => {
    const parsed = typeof value === "bigint" ? value : typeof value === "number" && Number.isSafeInteger(value) ? BigInt(value) : -1n;
    if (parsed < 0n || parsed > U64_MAX || positive && parsed === 0n) {
      betaError("RPC_CONTEXT_MISMATCH", `${label} is not a valid u64`);
    }
    return parsed;
  };
  const add = (left: bigint, right: bigint, label: string): bigint => {
    if (right < 0n || left > U64_MAX - right) betaError("RPC_CONTEXT_MISMATCH", `${label} overflows u64`);
    return left + right;
  };
  const uniqueIdentities = [...new Map(args.identities.map((value) => [value.asset, value])).values()];
  const identityRows = await Promise.all(uniqueIdentities.map(async (value) => ({ value,
    agent: (await identity.deriveAgentAccount(value.asset))[0] })));
  const identityAddresses = new Set<Address>([
    deployment.physicalCollection, ...identityRows.flatMap(({ value, agent: agentAddress }) => [value.asset, agentAddress]),
  ]);
  const specs = args.steps.flatMap(({ specs: stepSpecs, rentSpecs }) => [...(rentSpecs ?? []), ...stepSpecs]);
  const accountSpecs = specs.filter((spec): spec is Extract<ExpectedTransitionSpec, { kind: "account" }> => spec.kind === "account" &&
    !(spec.address === args.externallyCreatedCollateralAccount && spec.transition === "write"));
  const checkedAddresses = uniqueAddresses(accountSpecs.map(({ address }) => address).filter((value) => !identityAddresses.has(value)));
  const reader = new FinalizedRpcReader(rpc, "confirmed");
  const beforeRead = checkedAddresses.length ? await reader.accounts(checkedAddresses, args.minContextSlot) : null;
  let observedSlot = beforeRead?.slot ?? args.minContextSlot;
  const current = new Map<Address, { readonly owner: Address; readonly executable: boolean; readonly dataLength: number } | null>(
    checkedAddresses.map((value, index) => { const account = beforeRead!.value[index];
      return [value, account ? { owner: account.owner, executable: account.executable, dataLength: account.data.length } : null]; }));
  const requiredSizes = new Map<Address, number>();
  for (const spec of accountSpecs) {
    if (identityAddresses.has(spec.address)) continue;
    const prior = current.get(spec.address) ?? null;
    const requiredSize = maximumExpectedDataLength(spec.dataLengthAfter);
    if (spec.transition === "create") {
      if (prior !== null) betaError("SIMULATION_FAILED", "remaining account create collides with finalized state", spec.address);
      current.set(spec.address, spec.ownerAfter === null ? null : { owner: spec.ownerAfter, executable: false,
        dataLength: requiredSize ?? 0 });
    } else if (spec.transition === "write") {
      if (prior === null || prior.executable || spec.ownerAfter !== null && prior.owner !== spec.ownerAfter) {
        betaError("SIMULATION_FAILED", "remaining account write has stale or malformed finalized state", spec.address);
      }
      current.set(spec.address, { owner: spec.ownerAfter ?? prior.owner, executable: false,
        dataLength: requiredSize ?? prior.dataLength });
    } else {
      if (prior === null || prior.executable) betaError("SIMULATION_FAILED", "remaining account close has no valid allocation", spec.address);
      current.set(spec.address, null);
      continue;
    }
    if (requiredSize !== null) {
      requiredSizes.set(spec.address, Math.max(requiredSizes.get(spec.address) ?? 0, requiredSize));
    }
  }
  const initialLamports = new Map<Address, bigint>(checkedAddresses.map((value, index) => [value,
    beforeRead!.value[index] ? u64(beforeRead!.value[index]!.lamports, "account balance") : 0n]));
  const rentSysvar = await readMimirRentSysvar(rpc);
  let accountRentLamports = 0n;
  for (const [value, size] of requiredSizes) {
    const rent = computeMimirRentExemptLamports(rentSysvar, size);
    const balance = initialLamports.get(value) ?? 0n;
    accountRentLamports = add(accountRentLamports, rent > balance ? rent - balance : 0n, "account rent reserve");
  }

  const blockhash = parseBlockhash(await rpc.getLatestBlockhash({ commitment: "confirmed" }).send());
  let identityLamports = 0n;
  if (uniqueIdentities.length > 0) {
    const instructions = (await Promise.all(uniqueIdentities.map((value) => identityInstructions(args.dependencies, value, args.authority)))).flat();
    const addresses = uniqueAddresses([args.authority, ...instructions.flatMap((instruction) => instruction.accounts
      .filter((account) => account.isWritable).map((account) => account.address))]);
    const transaction = await compileMimirBetaTransactionV1({ feePayer: args.authority, recentBlockhash: blockhash.blockhash,
      lastValidBlockHeight: blockhash.lastValidBlockHeight, instructions });
    const before = await reader.accounts(addresses, observedSlot);
    observedSlot = before.slot;
    const prior = new Map(addresses.map((value, index) => [value, before.value[index] ?? null]));
    if (!prior.get(args.authority)) betaError("SIMULATION_FAILED", "identity probe payer account is missing", args.authority);
    for (const [value, account] of prior) if (account) u64(account.lamports, "identity probe account balance");
    for (const { value, agent: agentAddress } of identityRows) {
      if (!isAbsentPostAccount(prior.get(value.asset) ?? null) || !isAbsentPostAccount(prior.get(agentAddress) ?? null)) {
        betaError("RECONCILIATION_CONFLICT", "remaining identity already has finalized asset or agent state", value.asset);
      }
    }
    const collection = prior.get(deployment.physicalCollection) ?? null;
    if (!collection || collection.owner !== deployment.mplCoreProgramId || collection.executable) {
      betaError("ACCOUNT_OWNER_MISMATCH", "identity probe collection state is invalid", deployment.physicalCollection);
    }
    const simulated = await simulateExact(rpc, transaction.serializedTransaction, before.slot, addresses, deployment.mimirProgramId);
    observedSlot = simulated.facts.contextSlot;
    const after = new Map(addresses.map((value, index) => [value, simulated.accounts[index] ?? null]));
    for (const [value, account] of after) if (account) u64(account.lamports, "identity probe post-balance");
    for (const { value, agent: agentAddress } of identityRows) {
      const assetAccount = after.get(value.asset); const agentAccount = after.get(agentAddress);
      if (!assetAccount || assetAccount.owner !== deployment.mplCoreProgramId || assetAccount.executable || assetAccount.data.length === 0 ||
        !agentAccount || agentAccount.owner !== deployment.agentRegistryProgramId || agentAccount.executable || agentAccount.data.length !== 748) {
        betaError("SIMULATION_FAILED", "identity probe returned malformed Core asset or agent state", value.asset);
      }
    }
    const collectionAfter = after.get(deployment.physicalCollection);
    if (!collectionAfter || collectionAfter.owner !== deployment.mplCoreProgramId || collectionAfter.executable) {
      betaError("SIMULATION_FAILED", "identity probe returned malformed collection state", deployment.physicalCollection);
    }
    for (const value of addresses) {
      if (value === args.authority) continue;
      const delta = (after.get(value)?.lamports ?? 0n) - (prior.get(value)?.lamports ?? 0n);
      if (delta < 0n) betaError("SIMULATION_FAILED", "identity probe returned a negative program lamport delta", value);
      identityLamports = add(identityLamports, delta, "identity reserve");
    }
    const payerAfter = after.get(args.authority);
    if (!payerAfter) betaError("SIMULATION_FAILED", "identity probe omitted payer poststate", args.authority);
    const payerDebit = prior.get(args.authority)!.lamports - payerAfter.lamports;
    if (payerDebit < identityLamports) betaError("SIMULATION_FAILED", "identity probe payer debit does not cover program lamport deltas", args.authority);
  }

  let networkFeeLamports = 0n;
  for (const { instructions } of args.steps) {
    const transaction = await compileMimirBetaTransactionV1({ feePayer: args.authority, recentBlockhash: blockhash.blockhash,
      lastValidBlockHeight: blockhash.lastValidBlockHeight, instructions });
    const response = await rpc.getFeeForMessage(base64(transaction.serializedMessage), { commitment: "confirmed" }).send();
    if (!response || typeof response !== "object") betaError("RPC_CONTEXT_MISMATCH", "message fee response malformed");
    const record = response as Record<string, unknown>;
    const context = record.context && typeof record.context === "object" ? record.context as Record<string, unknown> : null;
    const slot = u64(context?.slot, "message fee context slot");
    if (slot < args.minContextSlot) betaError("RPC_CONTEXT_MISMATCH", "message fee context predates creation evidence");
    observedSlot = slot > observedSlot ? slot : observedSlot;
    networkFeeLamports = add(networkFeeLamports, u64(record.value, "message fee"), "network fee reserve");
  }
  const protocolFeeLamports = u64(args.protocolFeeLamports ?? 0n, "protocol fee");
  const totalLamports = add(add(add(identityLamports, accountRentLamports, "funding reserve"), networkFeeLamports,
    "funding reserve"), protocolFeeLamports, "funding reserve");
  return Object.freeze({ observedSlot: u64(observedSlot, "observed slot"), identityLamports, accountRentLamports,
    networkFeeLamports, protocolFeeLamports, totalLamports });
}

function identityTransitionSpecs(dependencies: CreationDependencies, agent: Address, asset: Address): readonly ExpectedTransitionSpec[] {
  return [
    accountTransition(agent, "create", dependencies.deployment.agentRegistryProgramId, 748,
      "atomically register immutable feed identity", "identity-agent-v1"),
    accountTransition(asset, "create", dependencies.deployment.mplCoreProgramId, null,
      "atomically create transferable Core identity asset", "mpl-core-asset-v1"),
    accountTransition(dependencies.deployment.physicalCollection, "write", dependencies.deployment.mplCoreProgramId, null,
      "increment the physical Core collection in the fused activation", "mpl-core-collection-v1"),
  ];
}

function tickerTransition(context: GlobalContext, tickerPda: Address, dependencies: CreationDependencies): ExpectedTransitionSpec {
  const account = context.accounts.get(tickerPda);
  if (account && (account.owner !== dependencies.deployment.systemProgramId || account.executable || account.data.length !== 0)) {
    betaError("ACCOUNT_MALFORMED", "ticker PDA is already assigned or malformed", tickerPda);
  }
  return accountTransition(tickerPda, account ? "write" : "create", dependencies.deployment.mimirProgramId, 43,
    "atomically claim canonical ticker", "ticker-claim-v1");
}

interface OnePoolClassicAssembly {
  readonly currentPoint: boolean;
  readonly resolvedVariant: number;
  readonly selectedPools: readonly MimirBetaEligiblePool[];
  readonly contextSlot: bigint;
  readonly feedId: Address;
  readonly feed: Address;
  readonly sourceConfig: Address;
  readonly sourceRing: Address;
  readonly buildReadyInstructions: (previousNewestSlots?: readonly bigint[]) => Promise<readonly MimirBetaInstruction[]>;
  readonly tickerPda: Address;
  readonly ticker: string;
  readonly identity: MimirBetaIdentityDraft;
  readonly canonicalDraftJson: string;
  readonly draftHash: string;
  readonly instructions: readonly MimirBetaInstruction[];
  readonly specs: readonly ExpectedTransitionSpec[];
  readonly proposalSpecs: readonly ExpectedTransitionSpec[];
  readonly transientAddresses: readonly Address[];
}

interface ReviewTarget {
  readonly kind: "classic" | "composite";
  readonly feedId: Address;
  readonly feed: Address;
  readonly identityAsset: Address;
  readonly ticker: string;
  readonly displayName: string | null;
  readonly displayNameInstruction: MimirBetaInstruction | null;
}

interface OnePoolClassicAssemblyMode {
  readonly preserveInputPools: boolean;
}

async function prepareMimirBetaSimpleFeedInternal(dependencies: CreationDependencies, args: PrepareSimpleFeedArgs,
  assemblyMode: OnePoolClassicAssemblyMode): Promise<OnePoolClassicAssembly>;
async function prepareMimirBetaSimpleFeedInternal(dependencies: CreationDependencies, args: PrepareSimpleFeedArgs,
  assemblyMode: false): Promise<MimirBetaPreparedCreation>;
async function prepareMimirBetaSimpleFeedInternal(dependencies: CreationDependencies, args: PrepareSimpleFeedArgs,
  assemblyMode: false | OnePoolClassicAssemblyMode): Promise<MimirBetaPreparedCreation | OnePoolClassicAssembly> {
  validateCommonInput(args); validateClassicPolicy(args.policy);
  if (!Array.isArray(args.pools) || args.pools.length === 0) betaError("NO_ELIGIBLE_POOLS", "simple feed needs an eligible pool");
  if (args.pools.length > 5) betaError("POOL_COUNT_OUT_OF_RANGE", "simple feed pools must total 1..5");
  const minEvidenceSlot = args.pools.reduce((slot, pool) => pool.observedSlot > slot ? pool.observedSlot : slot, 0n);
  const revalidated = await dependencies.discovery.revalidateSelectedPools({ pools: args.pools, minContextSlot: minEvidenceSlot,
    maxConfidenceBps: args.policy.maxConfidenceBps });
  const boosted = revalidated.freshPools.find((pool) => (pool.maxBoostDriftBps ?? 0n) >= MIMIR_BETA_PUMPSWAP_BOOST_MAX_DRIFT_BPS);
  if (boosted) betaError("PUMPSWAP_BOOST_PENDING", "PumpSwap boost vault drift reaches the program limit; retry after the boost is spent", boosted.pool);
  const committed = (args.receipts ?? []).length > 0 || assemblyMode !== false && assemblyMode.preserveInputPools;
  const selectedPools = committed || args.preserveDraftPoolEvidence === true ? revalidated.pools : revalidated.freshPools;
  const draftPools = committed || args.preserveDraftPoolEvidence === true ? revalidated.pools : revalidated.freshPools;
  const receiptCount = (args.receipts ?? []).length;
  if (args.variant === "new" && receiptCount > 0) betaError("INVALID_ARGUMENT", "variant must be resolved before resume");
  const occupancy = { rpc: dependencies.rpc, programId: dependencies.deployment.mimirProgramId, baseMint: args.baseMint, quoteMint: args.quoteMint };
  const variant = args.variant === "new" ? await findFreeMimirBetaFeedVariant({ ...occupancy, allowV0: false }) : args.variant ?? 0;
  if (!Number.isInteger(variant) || variant < 0 || variant > 0xffff) betaError("INVALID_ARGUMENT", "feed variant is out of range");
  const feedId = await deriveMimirBetaClassicFeedId(args.baseMint, args.quoteMint, variant);
  if (args.feedId !== undefined && args.feedId !== feedId) betaError("INVALID_ARGUMENT", "frozen feed id does not match the variant");
  if (args.variant !== "new" && receiptCount === 0 && assemblyMode === false && await isMimirBetaVariantOccupied({ ...occupancy, variant })) {
    betaError("VARIANT_TAKEN", "feed variant is already activated", feedId);
  }
  const [tickerPda] = await deriveMimirBetaTickerPda(dependencies.deployment.mimirProgramId, args.ticker);
  const staticAddresses = [tickerPda, ...selectedPools.flatMap((pool) => [...pool.creation.staticAccounts.map((account) => account.address),
    ...(pool.creation.observationState ? [pool.creation.observationState] : []),
    ...(pool.creation.adapterType === 0 || pool.creation.adapterType === 1 || pool.creation.adapterType === 3
      ? pool.readPlan.allAddresses : [])])];
  const context = await loadGlobalContext({ dependencies, minContextSlot: revalidated.slot, authority: args.authority,
    baseMint: args.baseMint, quoteMint: args.quoteMint, selectedSourceBindings: selectedPools.map((pool) => pool.creation),
    collateralAccount: args.creatorCollateralTokenAccount, allowCollateralFunding: args.allowCollateralFunding,
    oneCharTickers: isOneCharTicker(args.ticker), collateralOptional: isOneCharTicker(args.ticker), extraAddresses: staticAddresses });
  const staticRoles = new Map<Address, Set<string>>();
  for (const pool of selectedPools) for (const binding of pool.creation.staticAccounts) {
    const roles = staticRoles.get(binding.address) ?? new Set<string>(); roles.add(binding.role); staticRoles.set(binding.address, roles);
  }
  const facts: MimirBetaPhysicalAccountFact[] = uniqueAddresses([
    ...selectedPools.flatMap((pool) => pool.creation.staticAccounts.map((account) => account.address)), args.baseMint, args.quoteMint,
  ]).map((address) => {
    const account = context.accounts.get(address) ?? betaError("CREATION_CONTEXT_REQUIRED", "static binding account missing", address);
    const roles = staticRoles.get(address) ?? new Set<string>();
    const expectedExecutable = roles.has("market-program") || (roles.has("open-orders") && address === dependencies.deployment.systemProgramId);
    if (account.executable !== expectedExecutable) betaError("ACCOUNT_OWNER_MISMATCH", "static binding executable role mismatch", address);
    return { address, owner: account.owner, executable: account.executable };
  });
  const pdas = await deriveMimirBetaFeedPdas({ programId: dependencies.deployment.mimirProgramId, feedId });
  if (args.temporalMode !== undefined && args.temporalMode !== "current-point" && args.temporalMode !== "sampled-interval") {
    betaError("INVALID_ARGUMENT", "temporalMode invalid");
  }
  const pointSource = (pool: MimirBetaEligiblePool) => args.temporalMode === "current-point" &&
    mimirCurrentPointAdmitted(pool.creation.adapterType, pool.creation.adapterVersion);
  const configuredPools = selectedPools.map((pool) => ({ ...pool,
    minLiquidityNative: pointSource(pool) ? 1n : conservativeMintOracleSourceConfigFloor(pool.minLiquidityNative),
    minDepthTo50BpsNative: pool.creation.adapterType === 4 || pool.creation.adapterType === 6
      ? (pool.minDepthTo50BpsNative / 2n > 0n ? pool.minDepthTo50BpsNative / 2n : 1n)
      : conservativeMintOracleSourceConfigFloor(pool.minDepthTo50BpsNative) }));
  const sourceArtifacts = await buildMimirBetaClassicSourceArtifacts({ programId: dependencies.deployment.mimirProgramId,
    feedId, baseMint: args.baseMint, quoteMint: args.quoteMint, pools: configuredPools, physicalAccounts: facts,
    ...(args.temporalMode ? { temporalMode: args.temporalMode } : {}) });
  const pointMode = sourceArtifacts.artifacts.some((artifact) => artifact.source.temporalMode === "current-point");
  const planHash = await computeMimirBetaClassicPlanHash({ feedId, profile: args.policy.profile, riskTier: args.policy.riskTier,
    minSources: selectedPools.length, minVenues: sourceArtifacts.lifecycleGroupCount,
    minCorrelationGroups: sourceArtifacts.lifecycleGroupCount,
    maxDispersionBps: args.policy.maxDispersionBps, maxSourceActivityAgeSlots: args.policy.maxSourceActivityAgeSlots,
    priceExponent: args.policy.priceExponent, baseMint: args.baseMint, quoteMint: args.quoteMint,
    sourceSetRoot: sourceArtifacts.sourceSetRoot, staticAccountsRoot: sourceArtifacts.staticAccountsRoot,
    twap: pdas.twap[0], anchorPolicyHash: args.policy.anchorPolicyHash, adapterMask: sourceArtifacts.adapterMask });
  const init: MimirBetaClassicInitArgs = {
    baseMint: args.baseMint, quoteMint: args.quoteMint, sourceSetRoot: sourceArtifacts.sourceSetRoot,
    staticAccountsRoot: sourceArtifacts.staticAccountsRoot, anchorPolicyHash: args.policy.anchorPolicyHash,
    nativeExceptionHash: args.policy.nativeExceptionHash, adapterMask: sourceArtifacts.adapterMask,
    namespaceVersion: 1, planId: 0, planVersion: 0, hashSchemeVersion: 1, ringVersion: 1,
    profile: args.policy.profile, riskTier: args.policy.riskTier, sourceCount: selectedPools.length,
    minSources: selectedPools.length, minVenues: sourceArtifacts.lifecycleGroupCount,
    minCorrelationGroups: sourceArtifacts.lifecycleGroupCount,
    baseDecimals: context.baseMint!.decimals, quoteDecimals: context.quoteMint.decimals,
    bindingVariants: [...selectedPools.map((pool) => pool.creation.bindingVariant === "routeable" ? 1 : 0), ...Array(5 - selectedPools.length).fill(0)],
    priceExponent: args.policy.priceExponent, maxDispersionBps: args.policy.maxDispersionBps,
    maxSourceActivityAgeSlots: args.policy.maxSourceActivityAgeSlots, minCoverageRatioBps: args.policy.minCoverageRatioBps,
    maxConfidenceBps: args.policy.maxConfidenceBps, maxSnapshotAgeSlots: args.policy.maxSnapshotAgeSlots,
  };
  const initBytes = encodeMimirBetaClassicInitArgs(init);
  const snapshot = encodeMimirBetaProposalSnapshot({
    registryEpochAtProposal: context.registry.registryEpoch,
    adminRevisionAtProposal: context.admin.configRevision,
    refreshFeeDefaultLamportsAtProposal: context.admin.compositeRefreshFeeLamports,
    collateralAmountRawAtProposal: context.admin.collateralAmountRaw,
    collateralMintAtProposal: context.admin.collateralMint ?? betaError("CREATION_CONTEXT_REQUIRED", "collateral mint missing for current program ABI"),
    feeTreasuryAtProposal: context.admin.feeTreasury,
  });
  const proposalHash = await deriveMimirBetaProposalHash({ programId: dependencies.deployment.mimirProgramId, proposer: args.authority,
    feedId, registryStateHash: context.registry.stateHash, adminStateHash: context.admin.stateHash, legacyInitArgs: initBytes,
    snapshot, identityAsset: args.identity.asset, planHash });
  const [proposal] = await deriveMimirBetaPda({ programId: dependencies.deployment.mimirProgramId, seed: "feed_plan_proposal", values: [proposalHash] });
  const [agent] = await dependencies.identity.deriveAgentAccount(args.identity.asset); const [root] = await dependencies.identity.deriveRootConfig();
  const collateralMint = context.admin.collateralMint ?? betaError("CREATION_CONTEXT_REQUIRED", "collateral mint missing for current program ABI");
  const collateralTariffRaw = computeMimirBetaTickerTariff(context.admin.collateralAmountRaw, args.ticker);
  const proposalInstruction = () => buildMimirBetaIdentityProposalInstruction({ programId: dependencies.deployment.mimirProgramId,
    accounts: [instructionAccount(args.authority, true, true), instructionAccount(context.registry.address), instructionAccount(context.admin.address),
      instructionAccount(args.baseMint), instructionAccount(args.quoteMint), instructionAccount(proposal, false, true),
      instructionAccount(dependencies.deployment.systemProgramId)],
    init, identityAsset: args.identity.asset, variant });
  const oneCharFunding = isOneCharTicker(args.ticker) ? context.oneCharAllowance?.address ??
    betaError("CREATION_CONTEXT_REQUIRED", "one-character allowance context missing") : null;
  const collateralSpecs = (outerInstructionIndex: number): readonly ExpectedTransitionSpec[] => oneCharFunding
    ? [oneCharAllowanceTransition(oneCharFunding, dependencies.deployment.mimirProgramId)] : [
    accountTransition(args.creatorCollateralTokenAccount, "write", dependencies.deployment.tokenProgramId, 165,
      "debit the exact collateral amount from the creator token account"),
    accountTransition(collateralMint, "write", dependencies.deployment.tokenProgramId, 82,
      "decrease the exact collateral mint supply"),
    burnChecked({ address: args.creatorCollateralTokenAccount, tokenProgram: dependencies.deployment.tokenProgramId,
      mint: collateralMint, authority: args.authority, amountRaw: collateralTariffRaw,
      decimals: decodeMimirBetaSplMint(context.accounts.get(collateralMint) ?? betaError("CREATION_CONTEXT_REQUIRED", "collateral mint missing"),
        dependencies.deployment.tokenProgramId).decimals,
      outerInstructionIndex, description: "burn configured creation collateral with SPL Token BurnChecked" }),
  ];
  const proposalSpecs: readonly ExpectedTransitionSpec[] = [
    accountTransition(proposal, "create", dependencies.deployment.mimirProgramId, 608 + selectedPools.length * 392,
      "create identity-bound feed proposal", "feed-plan-proposal-v1"),
  ];
  const appendInstruction = (artifact: MimirBetaClassicSourceArtifact) => buildMimirBetaSourceAppendInstruction({
    programId: dependencies.deployment.mimirProgramId,
    accounts: [instructionAccount(proposal, false, true), ...artifact.staticAccounts.map((address) => instructionAccount(address)),
      ...(artifact.boostVault ? [instructionAccount(artifact.boostVault)] : [])],
    source: artifact.source, sourceRootProof: artifact.sourceRootProof, accountRootProof: artifact.accountRootProof,
  });
  const activationInstruction = () => {
    const sourceAccounts = sourceArtifacts.artifacts.flatMap((artifact) => [
      instructionAccount(artifact.sourceConfig, false, true), instructionAccount(artifact.sourceRing, false, true),
      ...(artifact.nativeProof ? [instructionAccount(artifact.nativeProof, false, true),
        instructionAccount(selectedPools[artifact.source.sourceIndex]!.creation.observationState!)] : []),
      ...artifact.staticAccounts.map((address) => instructionAccount(address)),
      ...(artifact.boostVault ? [instructionAccount(artifact.boostVault)] : []),
    ]);
    return buildMimirBetaIdentityActivationInstruction({ programId: dependencies.deployment.mimirProgramId,
      accounts: [instructionAccount(args.authority, true, true), instructionAccount(proposal, false, true),
        instructionAccount(args.authority, false, true), instructionAccount(pdas.feed[0], false, true),
        instructionAccount(pdas.sourcingPlan[0], false, true), instructionAccount(pdas.twap[0], false, true),
        instructionAccount(pdas.snapshot[0], false, true), instructionAccount(pdas.collateralLock[0], false, true),
        instructionAccount(dependencies.deployment.systemProgramId),
        instructionAccount(oneCharFunding ?? args.creatorCollateralTokenAccount, false, true), instructionAccount(collateralMint, false, true),
        instructionAccount(dependencies.deployment.tokenProgramId), ...sourceAccounts,
        instructionAccount(tickerPda, false, true),
        instructionAccount(agent, false, true), instructionAccount(root),
        instructionAccount(dependencies.deployment.physicalCollection, false, true), instructionAccount(args.identity.asset, true, true)],
      sourceBundleAccountCount: sourceAccounts.length, ticker: args.ticker });
  };
  const buildReadyInstructions = (previousNewestSlots: readonly bigint[] = sourceArtifacts.artifacts.map(() => 0n)) => Promise.all(sourceArtifacts.artifacts.map(async (artifact, index) => {
    const pool = selectedPools[index]!;
    const adapterAccounts = await freshAdapterAccounts(pool, context.captureAccounts, true);
    return buildMimirBetaLiveRefreshInstruction({
      programId: dependencies.deployment.mimirProgramId, payer: args.authority, sourceRing: artifact.sourceRing,
      sourceConfig: artifact.sourceConfig, feedConfig: pdas.feed[0], sourcingPlan: pdas.sourcingPlan[0],
      registry: context.registry.address, adapterType: artifact.source.adapterType, adapterVersion: artifact.source.adapterVersion,
      adapterAccounts: artifact.source.adapterType === 2 ? adapterAccounts.slice(0, 4) : adapterAccounts,
      refresh: { feedId: addressBytes(feedId), sourceIndex: artifact.source.sourceIndex,
        ringVersion: 1, minSlotGap: artifact.source.temporalMode === "current-point" ? 0 : 1, expectedSourceConfigRevision: 1n, expectedSourceSetRevision: 1n,
        expectedPrevNewestSlot: previousNewestSlots[index] ?? betaError("PROGRAM_ABI_MISMATCH", "missing source ring CAS slot"), expectedPlanHash: planHash }, sourceSetSiblings: artifact.sourceRootProof,
      accountsSiblings: artifact.accountRootProof,
    });
  }));
  const readyInstructions = await buildReadyInstructions();
  const sampledOnly = sourceArtifacts.artifacts.every((artifact) => artifact.source.adapterType === 4 || artifact.source.adapterType === 6);
  const pointSnapshotInstruction = !pointMode ? null : !sampledOnly ? await buildMimirBetaMixedPointSnapshotInstruction({
    programId: dependencies.deployment.mimirProgramId, snapshot: pdas.snapshot[0], feedConfig: pdas.feed[0],
    registry: context.registry.address, sourcingPlan: pdas.sourcingPlan[0],
    sources: sourceArtifacts.artifacts.map((artifact, index) => ({ sourceConfig: artifact.sourceConfig, sourceRing: artifact.sourceRing,
      sourceIndex: artifact.source.sourceIndex, adapterType: artifact.source.adapterType, adapterVersion: artifact.source.adapterVersion,
      refresh: readyInstructions[index]!, ...(artifact.source.temporalMode ? { temporalMode: artifact.source.temporalMode } : {}) })),
    feedId: addressBytes(feedId), maxObservationAgeSlots: args.policy.maxSourceActivityAgeSlots,
    previousSnapshotRevision: 0n, nextSnapshotRevision: 1n, expectedSourceSetRevision: 1n, expectedPlanHash: planHash,
  }) : await buildMimirBetaSampledSnapshotInstruction({
    programId: dependencies.deployment.mimirProgramId, snapshot: pdas.snapshot[0], feedConfig: pdas.feed[0],
    registry: context.registry.address, sourcingPlan: pdas.sourcingPlan[0],
    sources: sourceArtifacts.artifacts.map((artifact) => ({ sourceConfig: artifact.sourceConfig, sourceRing: artifact.sourceRing,
      sourceIndex: artifact.source.sourceIndex, adapterType: artifact.source.adapterType,
      ...(artifact.source.temporalMode ? { temporalMode: artifact.source.temporalMode } : {}) })),
    feedId: addressBytes(feedId), maxObservationAgeSlots: args.policy.maxSourceActivityAgeSlots,
    previousSnapshotRevision: 0n, nextSnapshotRevision: 1n, expectedSourceSetRevision: 1n, expectedPlanHash: planHash,
  });
  const buildReadySnapshotInstruction = (previousRevision = 0n) => pointSnapshotInstruction ?? buildMimirBetaClassicAtomicLiteSnapshotInstruction({
    programId: dependencies.deployment.mimirProgramId, snapshot: pdas.snapshot[0], feedConfig: pdas.feed[0],
    registry: context.registry.address, sourcingPlan: pdas.sourcingPlan[0],
    sources: sourceArtifacts.artifacts.map((artifact) => ({ sourceConfig: artifact.sourceConfig, sourceRing: artifact.sourceRing })),
    feedId: addressBytes(feedId), maxObservationAgeSlots: args.policy.maxSourceActivityAgeSlots,
    previousSnapshotRevision: previousRevision, nextSnapshotRevision: previousRevision + 1n, expectedSourceSetRevision: 1n, expectedPlanHash: planHash,
  });
  const readySnapshotInstruction = buildReadySnapshotInstruction();
  const sampledWarming = assemblyMode === false && !pointMode && selectedPools.some((pool) => pool.pointOnly === true &&
    (pool.creation.adapterType === 4 || pool.creation.adapterType === 6));
  const readySnapshotInstructions = sampledWarming ? [] : [readySnapshotInstruction];
  const warming = sampledWarming ? { snapshot: "warming" as const, readiness: initialMimirSampledReadiness() } : {};
  const activationOutputSpecs = (ready = true, snapshotReady = ready && !sampledWarming): readonly ExpectedTransitionSpec[] => [
    accountTransition(pdas.feed[0], "create", dependencies.deployment.mimirProgramId, 352, "create immutable-identity classic feed", "classic-feed-v1"),
    accountTransition(pdas.sourcingPlan[0], "create", dependencies.deployment.mimirProgramId, 320, "create canonical sourcing plan"),
    accountTransition(pdas.twap[0], "create", dependencies.deployment.mimirProgramId, 640, "create awaiting-refresh TWAP sentinel", "feed-twap-sentinel-v0"),
    accountTransition(pdas.snapshot[0], "create", dependencies.deployment.mimirProgramId, 512,
      snapshotReady ? "create ready Atomic-Lite snapshot" : "create awaiting-refresh snapshot sentinel", snapshotReady ? "feed-snapshot-v0" : undefined),
    accountTransition(pdas.collateralLock[0], "create", dependencies.deployment.mimirProgramId, 160, "create collateral lock",
      "mimir-exact-layout-v1"),
    assemblyMode !== false
      ? accountTransition(tickerPda, "create", dependencies.deployment.mimirProgramId, 43,
        "atomically claim canonical ticker", "ticker-claim-v1")
      : tickerTransition(context, tickerPda, dependencies),
    ...sourceArtifacts.artifacts.flatMap((artifact): ExpectedTransitionSpec[] => [
      accountTransition(artifact.sourceConfig, "create", dependencies.deployment.mimirProgramId, 384,
        `create source config ${artifact.source.sourceIndex}`, "source-config-v0"),
      sourceRingTransition(artifact.sourceRing, "create", dependencies.deployment.mimirProgramId, artifact.source.adapterType,
        ready ? `create ready source ring ${artifact.source.sourceIndex}` : `create awaiting-refresh source ring ${artifact.source.sourceIndex}`, ready),
      ...(artifact.nativeProof ? [accountTransition(artifact.nativeProof, "create", dependencies.deployment.mimirProgramId, 384,
        `create awaiting-refresh native TWAP proof ${artifact.source.sourceIndex}`)] : []),
    ]),
  ];
  const activationSpecs = (outerInstructionIndex: number, ready = true): readonly ExpectedTransitionSpec[] => [
    ...identityTransitionSpecs(dependencies, agent, args.identity.asset),
    ...collateralSpecs(outerInstructionIndex),
    accountTransition(proposal, "close", null, null, "close and refund completed proposal"),
    ...activationOutputSpecs(ready),
  ];
  const sourceSteps = sourceArtifacts.artifacts.map((artifact, index) => ({ id: `classic:source-append:${index}` as MimirBetaStepId,
    stage: "mimir-create" as const, signers: [args.authority], writes: [] }));
  const activationCoreInstructions = selectedPools.length === 1
    ? [...await identityInstructions(dependencies, args.identity, args.authority), proposalInstruction(), appendInstruction(sourceArtifacts.artifacts[0]!), activationInstruction()]
    : [...await identityInstructions(dependencies, args.identity, args.authority), activationInstruction()];
  let readinessFused = !pointMode;
  if (assemblyMode === false && !pointMode) {
    try {
      await compileMimirBetaTransactionV1({ feePayer: args.authority, recentBlockhash: "11111111111111111111111111111111",
        lastValidBlockHeight: 0n, instructions: [...activationCoreInstructions, ...readyInstructions, ...readySnapshotInstructions] });
    } catch (error) {
      if (!(error instanceof MimirBetaError) || error.code !== "TRANSACTION_TOO_LARGE") throw error;
      await compileMimirBetaTransactionV1({ feePayer: args.authority, recentBlockhash: "11111111111111111111111111111111",
        lastValidBlockHeight: 0n, instructions: [...readyInstructions, ...readySnapshotInstructions] });
      readinessFused = false;
    }
  }
  const activationIds = selectedPools.length === 1 ? [
    { id: "classic:activate" as const, stage: "mimir-create" as const, signers: [args.authority, args.identity.asset], writes: [] },
  ] : [
    { id: "classic:proposal-init" as const, stage: "mimir-create" as const, signers: [args.authority], writes: [] }, ...sourceSteps,
    { id: "classic:activate" as const, stage: "mimir-create" as const, signers: [args.authority, args.identity.asset], writes: [] },
  ];
  const draftFor = async (fused: boolean) => {
    const ids = fused ? activationIds : [...activationIds,
      { id: "classic:ready" as MimirBetaStepId, stage: "mimir-create" as const, signers: [args.authority], writes: [] }];
    const draftSteps = stepsFromIds(args.authority, ids);
    const draftPayload = { schema: "mimir-beta-draft", version: 1, kind: "classic", deployment: dependencies.deployment,
      authority: args.authority, ticker: args.ticker, baseMint: args.baseMint, quoteMint: args.quoteMint, pools: draftPools,
      identity: args.identity, collateralTokenAccount: args.creatorCollateralTokenAccount, policy: args.policy,
      registry: { address: context.registry.address, stateHash: context.registry.stateHash, epoch: context.registry.registryEpoch },
      admin: { address: context.admin.address, stateHash: context.admin.stateHash, revision: context.admin.configRevision },
      proposalSnapshot: snapshot, feedId, feed: pdas.feed[0], proposal, planHash, configByteHash: await sha256(initBytes), steps: draftSteps,
      ...(variant !== 0 ? { variant } : {}) };
    return { draftSteps, draft: await createDraftHash(draftPayload) };
  };
  if (assemblyMode === false && pointMode) {
    const fusedDraft = await draftFor(true);
    readinessFused = receiptCount > 0
      ? args.receipts!.every((receipt) => receipt.draftHash === fusedDraft.draft.draftHash)
      : await classicFusedPointFits(dependencies, args.authority, [...activationCoreInstructions, ...readyInstructions, readySnapshotInstruction], context.slot);
  }
  const { draftSteps, draft } = await draftFor(readinessFused);
  const target: ReviewTarget = { kind: "classic", feedId, feed: pdas.feed[0], identityAsset: args.identity.asset,
    ticker: args.ticker, displayName: null, displayNameInstruction: null };
  const steps = await hydrateReviewedSteps({ draftHash: draft.draftHash, steps: draftSteps, receipts: args.receipts ?? [],
    targets: new Map(draftSteps.map((step) => [step.stepId, target])) });
  const plan: MimirBetaUnsignedPlan = { schema: "mimir-beta-unsigned-plan", version: 1, kind: "classic", draftHash: draft.draftHash,
    cluster: dependencies.deployment.cluster, programId: dependencies.deployment.mimirProgramId, authority: args.authority,
    feedId, feed: pdas.feed[0], identityAsset: args.identity.asset, ticker: args.ticker, displayName: null, steps,
    ...(variant !== 0 ? { variant } : {}) };
  const reconciliation = reconcileStepReceipts({ draftHash: draft.draftHash, steps, receipts: args.receipts ?? [],
    observations: args.observations ?? [], observedSlot: context.slot });
  const activationState = reconciliation.steps.find(({ stepId }) => stepId === "classic:activate")?.state;
  if (variant !== 0 && receiptCount > 0 && ["blocked", "reviewable", "failed", "expired"].includes(activationState ?? "reviewable") &&
      await isMimirBetaVariantOccupied({ ...occupancy, variant })) {
    betaError("VARIANT_TAKEN", "frozen feed variant was activated by another journey", feedId);
  }
  const step = steps.find((candidate) => candidate.stepId === reconciliation.nextStepId) ?? null;
  if (!step || reconciliation.action !== "review-next-step" && reconciliation.action !== "retry-once") return { ...preparedBase({ draft, selectedPools: draftPools, plan, reconciliation, next: null }), ...warming, resolvedVariant: variant, feedId };
  const selectClassicStep = (candidate: MimirBetaPlanStep): FundingStepSelection & { readonly transientAddresses: readonly Address[] } => {
    let instructions: readonly MimirBetaInstruction[];
    let specs: readonly ExpectedTransitionSpec[];
    let transientAddresses: readonly Address[] = [];
    if (candidate.stepId === "classic:proposal-init") {
    instructions = [proposalInstruction()];
    specs = proposalSpecs;
    } else if (candidate.stepId.startsWith("classic:source-append:")) {
    const index = Number(candidate.stepId.slice(-1)); const artifact = sourceArtifacts.artifacts[index] ?? betaError("PROGRAM_ABI_MISMATCH", "source append ordinal missing");
    instructions = [appendInstruction(artifact)];
    specs = [accountTransition(proposal, "write", dependencies.deployment.mimirProgramId,
      608 + selectedPools.length * 392, `append canonical source ${index}`)];
    } else if (candidate.stepId === "classic:activate") {
    if (selectedPools.length === 1) {
      instructions = readinessFused ? [...activationCoreInstructions, ...readyInstructions, ...readySnapshotInstructions] : activationCoreInstructions;
      specs = [...identityTransitionSpecs(dependencies, agent, args.identity.asset), ...collateralSpecs(4),
        ...activationOutputSpecs(readinessFused)];
      transientAddresses = [proposal];
    } else {
      instructions = readinessFused ? [...activationCoreInstructions, ...readyInstructions, ...readySnapshotInstructions] : activationCoreInstructions;
      specs = activationSpecs(2, readinessFused);
    }
    } else if (candidate.stepId.startsWith("classic:source-initialize:")) {
    const index = Number(candidate.stepId.slice(-1)); const artifact = sourceArtifacts.artifacts[index]!;
    instructions = [readyInstructions[index]!];
    specs = [sourceRingTransition(artifact.sourceRing, "write", dependencies.deployment.mimirProgramId, artifact.source.adapterType,
      `initialize ready source ring ${index}`)];
    } else if (candidate.stepId === "classic:ready") {
    instructions = [...readyInstructions, ...readySnapshotInstructions];
    specs = [...sourceArtifacts.artifacts.map((artifact) => sourceRingTransition(artifact.sourceRing, "write",
      dependencies.deployment.mimirProgramId, artifact.source.adapterType,
      `refresh ready source ring ${artifact.source.sourceIndex}`)),
      ...sampledWarming ? [] : [accountTransition(pdas.snapshot[0], "write", dependencies.deployment.mimirProgramId, 512,
        "write ready Atomic-Lite snapshot", "feed-snapshot-v0")]];
    } else betaError("PROGRAM_ABI_MISMATCH", "unknown classic beta step");
    return { instructions, specs, transientAddresses,
      ...(transientAddresses.length ? { rentSpecs: proposalSpecs } : {}),
      ...(candidate.stepId === "classic:activate" ? { identities: [args.identity] } : {}) };
  };
  const selectedStep = selectClassicStep(step);
  let { instructions, specs, transientAddresses } = selectedStep;
  if (assemblyMode !== false) {
    if (selectedPools.length !== 1) {
      betaError("PROGRAM_ABI_MISMATCH", "composite assembly requires exactly one Classic source");
    }
    instructions = [...activationCoreInstructions, ...readyInstructions, readySnapshotInstruction];
    specs = [...identityTransitionSpecs(dependencies, agent, args.identity.asset), ...collateralSpecs(4), ...activationOutputSpecs(true)];
    return { selectedPools: draftPools, resolvedVariant: variant, contextSlot: context.slot, feedId, feed: pdas.feed[0], sourceConfig: sourceArtifacts.artifacts[0]!.sourceConfig,
      sourceRing: sourceArtifacts.artifacts[0]!.sourceRing, buildReadyInstructions, currentPoint: pointMode,
      tickerPda, ticker: args.ticker, identity: args.identity,
      canonicalDraftJson: draft.canonicalDraftJson, draftHash: draft.draftHash, instructions, specs,
      proposalSpecs, transientAddresses };
  }
  const activationRemaining = steps.slice(step.ordinal).some((candidate) => candidate.stepId === "classic:activate");
  if (oneCharFunding && activationRemaining) requireOneCharAllowance(context, 1);
  if (args.allowCollateralFunding && !oneCharFunding) {
    const requiredAmountRaw = activationRemaining
      ? computeMimirBetaTickerTariff(context.admin.collateralAmountRaw, args.ticker) : 0n;
    if ((context.collateralAccount?.amount ?? 0n) < requiredAmountRaw) {
      const fundingCosts = args.estimateFundingCosts && requiredAmountRaw > 0n
        ? await estimateFundingCosts({ dependencies, authority: args.authority, minContextSlot: context.slot,
          steps: steps.slice(step.ordinal).map(selectClassicStep),
          identities: steps.slice(step.ordinal).flatMap((candidate) => selectClassicStep(candidate).identities ?? []),
          ...(context.collateralAccount === null ? { externallyCreatedCollateralAccount: args.creatorCollateralTokenAccount } : {}) })
        : undefined;
      throwCollateralFundingRequired({ context, authority: args.authority, tokenAccount: args.creatorCollateralTokenAccount,
        draftHash: draft.draftHash, requiredAmountRaw, ...(fundingCosts ? { fundingCosts } : {}),
        resolvedVariant: variant, feedId, selectedPools: draftPools });
    }
  }
  const next = await prepareReview({ dependencies, contextSlot: context.slot, draftHash: draft.draftHash, plan, step, instructions, specs,
    transientAddresses, target });
  assertRetryReviewBinding({ action: reconciliation.action, receipts: args.receipts ?? [], next });
  const reviewedPlan = { ...plan, steps: plan.steps.map((candidate) => candidate.stepId === next.step.stepId ? next.step : candidate) };
  return { ...preparedBase({ draft, selectedPools: draftPools, plan: reviewedPlan, reconciliation, next }), ...warming, resolvedVariant: variant, feedId };
}

export async function prepareMimirBetaSimpleFeed(dependencies: CreationDependencies,
  args: PrepareSimpleFeedArgs): Promise<MimirBetaPreparedCreation> {
  return prepareMimirBetaSimpleFeedInternal(dependencies, { ...args, ticker: canonicalizeMimirBetaTicker(args.ticker) }, false);
}

type ExistingLiveFeed = Awaited<ReturnType<typeof loadMimirBetaExistingLiveFeed>>;

async function resolveExistingSource(dependencies: CreationDependencies, sourceConfig: Address,
  sourceAccount: MimirBetaAccount, minContextSlot: bigint): Promise<Readonly<{
    sourceConfig: Address; sourceRing: Address; loaded: ExistingLiveFeed;
  }>> {
  const program = dependencies.deployment.mimirProgramId;
  if (sourceAccount.owner !== program || sourceAccount.executable || sourceAccount.data.length !== 384) {
    betaError("ACCOUNT_MALFORMED", "existing source config envelope mismatch", sourceConfig);
  }
  let initial;
  try { initial = decodeMimirBetaLiveSource(sourceAccount.data); }
  catch { return betaError("ACCOUNT_MALFORMED", "existing source config codec rejected state", sourceConfig); }
  const feedId = bytesAddress(initial.feedId); const baseMint = bytesAddress(initial.baseMint); const quoteMint = bytesAddress(initial.quoteMint);
  const pdas = await deriveMimirBetaFeedPdas({ programId: program, feedId });
  const [expectedInitial] = await deriveMimirBetaPda({ programId: program, seed: "source_config",
    values: [initial.feedId, Uint8Array.of(initial.sourceIndex)] });
  if (sourceConfig !== expectedInitial) betaError("ACCOUNT_MALFORMED", "existing source pointer is not its canonical index PDA", sourceConfig);
  const preliminary = await new FinalizedRpcReader(dependencies.rpc).accounts([pdas.feed[0], pdas.sourcingPlan[0]], minContextSlot);
  const [feedAccount, planAccount] = preliminary.value;
  if (!feedAccount || !planAccount || [feedAccount, planAccount].some((account) => account.owner !== program || account.executable)) {
    betaError("CREATION_CONTEXT_REQUIRED", "existing feed and sourcing plan are missing", sourceConfig);
  }
  let feed; let plan;
  try { feed = decodeMimirBetaLiveFeed(feedAccount.data); plan = await decodeMimirBetaLivePlan(planAccount.data); }
  catch { return betaError("ACCOUNT_MALFORMED", "existing feed or sourcing plan codec rejected state", sourceConfig); }
  if (feed.lifecycleState !== 3 || plan.status !== 0 || plan.minSources < 1 || plan.minSources > 5 ||
      !bytesEqual(feed.feedId, initial.feedId) || !bytesEqual(plan.feedId, initial.feedId) ||
      !bytesEqual(feed.baseMint, initial.baseMint) || !bytesEqual(feed.quoteMint, initial.quoteMint) ||
      !bytesEqual(feed.defaultSourcingPlan, addressBytes(pdas.sourcingPlan[0]))) {
    betaError("ACCOUNT_MALFORMED", "existing feed and sourcing plan identity mismatch", sourceConfig);
  }
  const sourcePdas = await Promise.all(Array.from({ length: plan.minSources }, (_, sourceIndex) => deriveMimirBetaPda({
    programId: program, seed: "source_config", values: [initial.feedId, Uint8Array.of(sourceIndex)] })));
  const sourceRead = await new FinalizedRpcReader(dependencies.rpc).accounts(sourcePdas.map(([address]) => address), preliminary.slot);
  const sources = sourceRead.value.map((account, index) => {
    if (!account || account.owner !== program || account.executable || account.data.length !== 384) {
      return betaError("ACCOUNT_MALFORMED", `existing source config ${index} envelope mismatch`, sourcePdas[index]![0]);
    }
    try { return decodeMimirBetaLiveSource(account.data); }
    catch { return betaError("ACCOUNT_MALFORMED", `existing source config ${index} codec rejected state`, sourcePdas[index]![0]); }
  });
  const selected: MimirBetaEligiblePool[] = [];
  for (const [index, source] of sources.entries()) {
    let search;
    try { search = await dependencies.discovery.searchSpotPools({ baseMint, quoteMint, query: bytesAddress(source.poolOrMarket), maxPools: 1 }); }
    catch (error) {
      if (error instanceof MimirBetaError && error.code === "NO_ELIGIBLE_POOLS") {
        betaError("PLAN_STALE", `existing source ${index} has no unique exact discovered pool`, sourcePdas[index]![0]);
      }
      throw error;
    }
    const matches = search.pools.filter((pool): pool is MimirBetaEligiblePool => pool.eligibility === "eligible" &&
      pool.programId === bytesAddress(source.programId) &&
      pool.pool === bytesAddress(source.poolOrMarket) && pool.baseMint === baseMint && pool.quoteMint === quoteMint &&
      pool.creation.adapterType === source.adapterType && pool.baseVault === bytesAddress(source.baseVault) &&
      pool.quoteVault === bytesAddress(source.quoteVault) && pool.creation.tokenProgramId === bytesAddress(source.tokenProgram) &&
      pool.creation.vaultAuthority === bytesAddress(source.vaultAuthority));
    if (matches.length !== 1) betaError("PLAN_STALE", `existing source ${index} has no unique exact discovered pool`, sourcePdas[index]![0]);
    selected.push(matches[0]!);
  }
  if (new Set(selected.map((pool) => `${pool.programId}:${pool.pool}:${pool.baseMint}:${pool.quoteMint}:${pool.creation.adapterType}`)).size !== selected.length) {
    betaError("PLAN_STALE", "existing source set contains duplicate discovered identities", sourceConfig);
  }
  const loaded = await loadMimirBetaExistingLiveFeed(dependencies, selected, undefined, true, undefined, undefined, false, feedId);
  if (loaded.coherentSlot < sourceRead.slot || loaded.feedId !== feedId || loaded.sourcePdas[initial.sourceIndex]?.sourceConfig[0] !== sourceConfig) {
    betaError("PLAN_STALE", "existing source closure drifted during authoritative reload", sourceConfig);
  }
  return { sourceConfig, sourceRing: loaded.sourcePdas[initial.sourceIndex]!.sourceRing[0], loaded };
}

async function existingFeedReadiness(dependencies: CreationDependencies, payer: Address, loaded: ExistingLiveFeed, requirements: {
  readonly ordinarySourceIndices: ReadonlySet<number>;
  readonly converterSnapshotRequired: boolean;
  readonly maxComponentSnapshotAgeSlots: number;
}) {
  const program = dependencies.deployment.mimirProgramId;
  const snapshotAccount = loaded.rows.get(loaded.pdas.snapshot[0]);
  if (!snapshotAccount || snapshotAccount.owner !== program || snapshotAccount.executable || snapshotAccount.data.length !== 512) {
    betaError("CREATION_CONTEXT_REQUIRED", "existing feed snapshot is missing", loaded.pdas.snapshot[0]);
  }
  const revisions = new Set(loaded.sourceStates.map(({ source }) => source.sourceSetRevision));
  if (revisions.size !== 1) betaError("PLAN_STALE", "existing source-set revisions disagree", loaded.pdas.feed[0]);
  if (loaded.sourceStates.some(({ source }) => source.sourceConfigRevision !== 1n || source.sourceSetRevision !== 1n)) {
    betaError("PROGRAM_ABI_MISMATCH", "Composite V1 requires immutable source config and source-set revision 1", loaded.pdas.feed[0]);
  }
  const sourceSetRevision = loaded.sourceStates[0]!.source.sourceSetRevision;
  const refreshes = (indices: readonly number[]) => Promise.all(indices.map((index) => {
    const artifact = loaded.artifacts.artifacts[index] ?? betaError("ACCOUNT_MALFORMED", "required source is outside existing feed closure");
    return buildMimirBetaLiveRefreshInstruction({
    programId: program, payer, sourceRing: artifact.sourceRing, sourceConfig: artifact.sourceConfig,
    feedConfig: loaded.pdas.feed[0], sourcingPlan: loaded.pdas.sourcingPlan[0], registry: loaded.canonical.registry[0],
    adapterType: artifact.source.adapterType, adapterVersion: artifact.source.adapterVersion,
    adapterAccounts: artifact.source.adapterType === 2 && (loaded.sourceStates[index]!.ring.windowFlags & 2) === 0
      ? loaded.adapterAccounts[index]!.slice(0, 4) : loaded.adapterAccounts[index]!,
    refresh: { feedId: addressBytes(loaded.feedId), sourceIndex: index, ringVersion: loaded.plan.ringVersion,
      minSlotGap: loaded.sourceStates[index]!.source.temporalMode === "current-point" ? 0 : 1,
      expectedSourceConfigRevision: loaded.sourceStates[index]!.source.sourceConfigRevision,
      expectedSourceSetRevision: loaded.sourceStates[index]!.source.sourceSetRevision,
      expectedPrevNewestSlot: loaded.sourceStates[index]!.ring.newestSlot, expectedPlanHash: loaded.plan.planHash },
    sourceSetSiblings: artifact.sourceRootProof, accountsSiblings: artifact.accountRootProof,
  }); }));
  const snapshotInstruction = (previousRevision: bigint) => buildMimirBetaClassicAtomicLiteSnapshotInstruction({
    programId: program, snapshot: loaded.pdas.snapshot[0], feedConfig: loaded.pdas.feed[0], registry: loaded.canonical.registry[0],
    sourcingPlan: loaded.pdas.sourcingPlan[0], sources: loaded.artifacts.artifacts.map((artifact) => ({
      sourceConfig: artifact.sourceConfig, sourceRing: artifact.sourceRing })), feedId: addressBytes(loaded.feedId),
    maxObservationAgeSlots: loaded.feed.maxSourceActivityAgeSlots, previousSnapshotRevision: previousRevision,
    nextSnapshotRevision: previousRevision + 1n, expectedSourceSetRevision: sourceSetRevision, expectedPlanHash: loaded.plan.planHash,
  });
  const specs = (indices: readonly number[], snapshot: boolean): readonly ExpectedTransitionSpec[] => [
    ...indices.map((index) => sourceRingTransition(loaded.artifacts.artifacts[index]!.sourceRing, "write", program,
      loaded.artifacts.artifacts[index]!.source.adapterType, "refresh existing component source ring before Composite root")),
    ...(snapshot ? [accountTransition(loaded.pdas.snapshot[0], "write", program, 512,
      "refresh existing component Atomic-Lite snapshot", "feed-snapshot-v0")] : []),
  ];
  const sentinel = loaded.sourceStates.every(({ ring }) => ring.status === 2);
  if (loaded.sourceStates.some(({ ring }) => ring.status === 2) && !sentinel) {
    betaError("ACCOUNT_MALFORMED", "existing lifecycle source rings mix sentinel and initialized state", loaded.pdas.feed[0]);
  }
  if (sentinel) {
    try {
      loaded.sourceStates.forEach(({ source }, index) => decodeMimirBrowserSourceRingV1Sentinel(
        loaded.rows.get(loaded.sourcePdas[index]!.sourceRing[0])!.data, { feedId: source.feedId, sourceIndex: index,
          adapterType: source.adapterType, sourceConfigRevision: source.sourceConfigRevision, sourceSetRevision: source.sourceSetRevision,
          sourceConfig: addressBytes(loaded.sourcePdas[index]!.sourceConfig[0]), poolOrMarket: source.poolOrMarket,
          selectedPlanHash: loaded.plan.planHash, bump: loaded.sourcePdas[index]!.sourceRing[1],
          sourceWeightBps: source.maxSourceWeightBps, routeCorrelationGroup: source.routeCorrelationGroup }));
      decodeLifecycleFeedSnapshotSentinel(snapshotAccount.data, { feedId: addressBytes(loaded.feedId), feedConfig: addressBytes(loaded.pdas.feed[0]),
        registryEpoch: loaded.feed.registryEpoch, riskTier: loaded.plan.riskTier, planProfile: loaded.plan.profile,
        priceExponent: loaded.plan.priceExponent, sourcingPlanId: loaded.plan.planId, sourcingPlanVersion: loaded.plan.planVersion,
        sourcingPlanHash: loaded.plan.planHash, anchorPolicyHash: loaded.plan.anchorPolicyHash,
        nativeExceptionHash: loaded.feed.nativeExceptionHash });
    } catch { return betaError("ACCOUNT_MALFORMED", "existing lifecycle readiness sentinel is malformed", loaded.pdas.feed[0]); }
    const required = new Set(requirements.ordinarySourceIndices);
    if (requirements.converterSnapshotRequired) loaded.sourceStates.forEach((_, index) => required.add(index));
    const indices = [...required].sort((a, b) => a - b);
    return { instructions: [...await refreshes(indices), ...(requirements.converterSnapshotRequired ? [snapshotInstruction(0n)] : [])],
      specs: specs(indices, requirements.converterSnapshotRequired) };
  }
  let snapshot;
  try { snapshot = decodeFeedSnapshotHeader(snapshotAccount.data); }
  catch { return betaError("ACCOUNT_MALFORMED", "existing feed snapshot codec rejected state", loaded.pdas.snapshot[0]); }
  const ringFresh = (index: number, maxAge: number) => {
    const ring = loaded.sourceStates[index]?.ring;
    return !!ring && ring.status === 0 && (ring.windowFlags & 1) !== 0 && ring.completedEndSlot > 0n &&
      ring.completedEndSlot <= loaded.coherentSlot && loaded.coherentSlot - ring.completedEndSlot <= BigInt(maxAge);
  };
  const snapshotValid = snapshot.status === 0 && snapshot.quoteStatus === 0 && snapshot.snapshotSlot <= loaded.coherentSlot &&
    snapshot.snapshotSlot > 0n && loaded.coherentSlot - snapshot.snapshotSlot <= BigInt(requirements.maxComponentSnapshotAgeSlots) &&
    snapshot.validUntilSlot >= loaded.coherentSlot && snapshot.priceX64 > 0n && snapshot.priceLowerX64 > 0n && snapshot.priceUpperX64 > 0n &&
    bytesEqual(snapshot.feedId, addressBytes(loaded.feedId)) && bytesEqual(snapshot.feedConfig, addressBytes(loaded.pdas.feed[0])) &&
    bytesEqual(snapshot.sourcingPlanHash, loaded.plan.planHash) && snapshot.feedConfigRevision === loaded.feed.feedConfigRevision;
  if (requirements.converterSnapshotRequired && snapshot.snapshotSource === 2) {
    const ringsFresh = loaded.sourceStates.every((_, index) => ringFresh(index, requirements.maxComponentSnapshotAgeSlots));
    const nativeSnapshotFresh = ringsFresh && snapshotValid && snapshot.oldestSourceActivitySlot > 0n &&
      snapshot.oldestSourceActivitySlot <= snapshot.snapshotSlot &&
      loaded.coherentSlot - snapshot.oldestSourceActivitySlot <= BigInt(loaded.feed.maxSourceActivityAgeSlots);
    {
      const pool = loaded.pools[0];
      if (loaded.pools.length !== 1 || loaded.sourceStates.length !== 1 || !pool ||
        ![1, 2, 3].includes(pool.creation.adapterType) ||
        [...requirements.ordinarySourceIndices].some((index) => index !== 0)) {
        throw new MimirBetaConversionUnavailableError(loaded.pdas.snapshot[0], nativeSnapshotFresh ? "unsupported" : "not-ready",
          "existing native TWAP converter has no supported history-preserving refresh");
      }
      const { evidence } = await prepareMimirBetaMonoPoolRefreshEvidence(dependencies, { payer, pool,
        maxObservationAgeSlots: loaded.feed.maxSourceActivityAgeSlots,
        maxTwapAgeSlots: requirements.maxComponentSnapshotAgeSlots, feedId: loaded.feedId });
      const ring = loaded.sourcePdas[0]!.sourceRing[0];
      if (evidence.programId !== program || evidence.payer !== payer || !bytesEqual(evidence.feedId, addressBytes(loaded.feedId)) ||
        evidence.accounts.feedConfig !== loaded.pdas.feed[0] || evidence.accounts.sourcingPlan !== loaded.pdas.sourcingPlan[0] ||
        evidence.accounts.sourceConfig !== loaded.sourcePdas[0]!.sourceConfig[0] || evidence.accounts.sourceRing !== ring ||
        evidence.accounts.feedSnapshot !== loaded.pdas.snapshot[0] || evidence.accounts.feedTwap !== loaded.pdas.twap[0] ||
        evidence.accounts.poolOrMarket !== pool.pool || evidence.instructions[0].data[0] !== 77 || evidence.instructions[1].data[0] !== 60 ||
        evidence.previous.sourceRing.address !== ring || evidence.post.sourceRing.address !== ring ||
        evidence.previous.snapshot.address !== loaded.pdas.snapshot[0] || evidence.post.snapshot.address !== loaded.pdas.snapshot[0] ||
        evidence.previous.twap.address !== loaded.pdas.twap[0] || evidence.post.twap.address !== loaded.pdas.twap[0] ||
        [evidence.previous.sourceRing, evidence.post.sourceRing].some((account) => account.owner !== program || account.data.length !== 544) ||
        [evidence.previous.twap, evidence.post.twap].some((account) => account.owner !== program || account.data.length !== 640) ||
        [evidence.previous.snapshot, evidence.post.snapshot].some((account) => account.owner !== program || account.data.length !== 512)) {
        betaError("SIMULATION_FAILED", "authenticated native refresh evidence is not bound to the existing converter", loaded.pdas.snapshot[0]);
      }
      return { instructions: [...evidence.instructions], specs: [
        accountTransition(ring, "write", program, 544, "refresh existing native mono source ring before Composite root", "native-mono-source-ring-v1"),
        accountTransition(evidence.accounts.feedTwap, "write", program, 640, "refresh existing native mono TWAP before Composite root", "native-mono-feed-twap-v0"),
        accountTransition(evidence.accounts.feedSnapshot, "write", program, 512, "refresh existing native mono snapshot before Composite root", "native-mono-feed-snapshot-v0"),
      ] };
    }
  }
  if (requirements.converterSnapshotRequired && snapshot.snapshotSource === 5) {
    throw new MimirBetaConversionUnavailableError(loaded.pdas.snapshot[0], "unsupported",
      "mixed conversion feeds cannot be refreshed during Composite creation");
  }
  if (requirements.converterSnapshotRequired && snapshot.snapshotSource !== 1 && snapshot.snapshotSource !== 2) {
    betaError("CREATION_CONTEXT_REQUIRED", "existing Atomic-Lite component prestate is malformed", loaded.pdas.snapshot[0]);
  }
  if (requirements.converterSnapshotRequired && snapshot.snapshotSource === 1 &&
    (snapshot.oldestSourceObservedSlot !== snapshot.spotSlot || snapshot.oldestSourceActivitySlot !== 0n ||
      snapshot.twapShortEndSlot !== 0n || snapshot.twapMediumEndSlot !== 0n || snapshot.twapLongEndSlot !== 0n ||
      snapshot.sourceCount !== loaded.sourceStates.length)) {
    betaError("CREATION_CONTEXT_REQUIRED", "existing Atomic-Lite snapshot source semantics are malformed", loaded.pdas.snapshot[0]);
  }
  const required = new Set(requirements.ordinarySourceIndices);
  if (requirements.converterSnapshotRequired && snapshot.snapshotSource === 1) {
    loaded.sourceStates.forEach((_, index) => required.add(index));
  }
  const indices = [...required].sort((a, b) => a - b);
  const refreshSnapshot = requirements.converterSnapshotRequired && snapshot.snapshotSource === 1;
  return { instructions: [...await refreshes(indices), ...(refreshSnapshot ? [snapshotInstruction(snapshot.snapshotRevision)] : [])],
    specs: specs(indices, refreshSnapshot) };
}

export function prepareMimirBetaCompositeFeed(dependencies: CreationDependencies, args: PrepareCompositeFeedArgs): Promise<MimirBetaPreparedCreation> {
  return prepareMimirBetaCompositeFeedInternal(dependencies, args, false);
}

export function prepareMimirBetaConfiguredCompositeActivation(dependencies: CreationDependencies,
  args: PrepareConfiguredCompositeActivationArgs): Promise<MimirBetaPreparedConfiguredCompositeActivation> {
  const { reconciliationRpc, ...input } = args;
  return prepareMimirBetaCompositeFeedInternal(dependencies, input, true, reconciliationRpc);
}

function prepareMimirBetaCompositeFeedInternal(dependencies: CreationDependencies, args: PrepareCompositeFeedArgs,
  configuredRecovery: false): Promise<MimirBetaPreparedCreation>;
function prepareMimirBetaCompositeFeedInternal(dependencies: CreationDependencies, args: PrepareCompositeFeedArgs,
  configuredRecovery: true, reconciliationRpc: MimirBetaReconciliationRpc): Promise<MimirBetaPreparedConfiguredCompositeActivation>;
async function prepareMimirBetaCompositeFeedInternal(dependencies: CreationDependencies, args: PrepareCompositeFeedArgs,
  configuredRecovery: boolean, reconciliationRpc?: MimirBetaReconciliationRpc): Promise<MimirBetaPreparedCreation | MimirBetaPreparedConfiguredCompositeActivation> {
  args = { ...args, ticker: canonicalizeMimirBetaTicker(args.ticker) };
  validateCommonInput(args); validateCompositePolicy(args.policy);
  if (args.quoteMint === "So11111111111111111111111111111111111111112" && args.solConversionSourceConfig) {
    betaError("INVALID_ARGUMENT", "SOL-quoted composites must not supply a SOL conversion source");
  }
  const displayName = validateMimirBetaDisplayName(args.displayName);
  if (!Array.isArray(args.components) || args.components.length < 1 || args.components.length > 5) {
    betaError("POOL_COUNT_OUT_OF_RANGE", "composite components must total 1..5");
  }
  for (const component of args.components) {
    if (!component || !component.feedId || !component.sourceConfig || typeof component.quantityX64 !== "bigint") betaError("CREATION_CONTEXT_REQUIRED", "composite component context missing");
    if (component.quantityX64 < 1n || component.quantityX64 > U128_MAX) betaError("INVALID_ARGUMENT", "composite quantity X64 out of range");
  }
  args = { ...args, components: args.components.map((component) => component.createClassic ? {
    ...component, createClassic: { ...component.createClassic, ticker: canonicalizeMimirBetaTicker(component.createClassic.ticker) },
  } : component) };
  const distinct = (values: readonly string[], label: string) => {
    if (new Set(values).size !== values.length) betaError("INVALID_ARGUMENT", `composite ${label} must be distinct`);
  };
  distinct(args.components.map(({ feedId }) => feedId), "component feed IDs");
  distinct(args.components.map(({ sourceConfig }) => sourceConfig), "component source configs");
  const missingInputs = args.components.flatMap((component, componentIndex) => component.createClassic
    ? [{ component, componentIndex, create: component.createClassic }] : []);
  const invalidQuote = missingInputs.find(({ create }) => create.pool.quoteMint !== args.quoteMint &&
    (create.pool.quoteMint !== "So11111111111111111111111111111111111111112" ||
      args.quoteMint === "So11111111111111111111111111111111111111112" || !args.solConversionSourceConfig));
  if (invalidQuote) betaError("INVALID_ARGUMENT", "missing Classic quote must match root quote or use a supplied SOL conversion source",
    invalidQuote.create.pool.quoteMint);
  distinct([args.identity.asset, ...missingInputs.map(({ create }) => create.identity.asset)], "identity assets");
  distinct([args.ticker, ...missingInputs.map(({ create }) => create.ticker)], "tickers");
  distinct(missingInputs.map(({ create }) => create.baseMint), "Classic base mints");
  const allAuthenticatedReceipts = await Promise.all((args.receipts ?? []).map(authenticateMimirBetaReviewedStep));
  const configureReceiptLineages = allAuthenticatedReceipts.filter(({ step }) => step.stepId === "composite:configure");
  if (configuredRecovery && !reconciliationRpc) {
    betaError("CREATION_CONTEXT_REQUIRED", "configured activation reconciliation RPC is required");
  }
  const verifiedActivationObservations = configuredRecovery
    ? await Promise.all((args.receipts ?? []).filter(({ stepId }) => stepId === "composite:activate").map((receipt) =>
      observeMimirBetaReceipt({ rpc: reconciliationRpc ?? betaError("CREATION_CONTEXT_REQUIRED",
        "configured activation reconciliation RPC is required"), receipt })))
    : [];
  const observations = configuredRecovery ? verifiedActivationObservations : args.observations ?? [];
  const verifierWatermark = verifiedActivationObservations.reduce((latest, observation) => {
    const observedSlot = "observedSlot" in observation ? observation.observedSlot : 0n;
    const accountSlot = "accountContextSlot" in observation ? observation.accountContextSlot : 0n;
    const evidenceSlot = observedSlot > accountSlot ? observedSlot : accountSlot;
    return evidenceSlot > latest ? evidenceSlot : latest;
  }, 0n);
  if (configuredRecovery) {
    args = { ...args,
      receipts: (args.receipts ?? []).filter(({ stepId }) => stepId === "composite:activate"),
      observations,
    };
  }
  const authenticatedReceipts = configuredRecovery
    ? allAuthenticatedReceipts.filter(({ step }) => step.stepId === "composite:activate")
    : allAuthenticatedReceipts;
  const receiptCreatedAccounts = new Set(authenticatedReceipts
    .flatMap(({ step }) => step.expectedWrites.flatMap((write) =>
      write.proof.kind === "account" && write.proof.transition === "create" ? [write.address] : [])));
  const inputAssemblies: Array<{ componentIndex: number; assembly: OnePoolClassicAssembly }> = [];
  const assemblies: Array<{ componentIndex: number; assembly: OnePoolClassicAssembly }> = [];
  for (const { component, componentIndex, create } of missingInputs) {
    if (create.variant !== undefined && typeof create.variant !== "number") betaError("INVALID_ARGUMENT", "inline Classic variant must be numeric");
    const assembly = await prepareMimirBetaSimpleFeedInternal(dependencies, {
      authority: args.authority, baseMint: create.baseMint, quoteMint: create.pool.quoteMint, ticker: create.ticker,
      pools: [create.pool], identity: create.identity, variant: create.variant ?? 0, feedId: component.feedId,
      creatorCollateralTokenAccount: args.creatorCollateralTokenAccount, policy: create.policy,
      preserveDraftPoolEvidence: args.preserveDraftPoolEvidence, allowCollateralFunding: args.allowCollateralFunding,
    }, { preserveInputPools: (args.receipts ?? []).length > 0 });
    if (assembly.feedId !== component.feedId || assembly.sourceConfig !== component.sourceConfig) {
      betaError("INVALID_ARGUMENT", "missing Classic feedId/sourceConfig must match canonical derivation", component.sourceConfig);
    }
    inputAssemblies.push({ componentIndex, assembly });
    if (![assembly.feed, assembly.sourceConfig, assembly.tickerPda].every((address) => receiptCreatedAccounts.has(address))) {
      const occupied = await new FinalizedRpcReader(dependencies.rpc).accounts(
        [assembly.feed, assembly.sourceConfig, assembly.tickerPda], assembly.contextSlot);
      const present = occupied.value.map((account) => account !== null);
      if (present.some(Boolean)) {
        if (!present.every(Boolean)) betaError("RECONCILIATION_CONFLICT", "missing Classic tuple is only partially present", assembly.feed);
        const [feedAccount, sourceAccount, tickerAccount] = occupied.value as readonly [MimirBetaAccount, MimirBetaAccount, MimirBetaAccount];
        try {
          const feed = decodeMimirClassicConfig(feedAccount.data);
          const source = decodeMimirBetaLiveSource(sourceAccount.data);
          const claim = decodeMimirTickerClaim(tickerAccount.data);
          const [, tickerBump] = await deriveMimirBetaTickerPda(dependencies.deployment.mimirProgramId, create.ticker);
          if (feedAccount.owner !== dependencies.deployment.mimirProgramId || feedAccount.executable ||
            sourceAccount.owner !== dependencies.deployment.mimirProgramId || sourceAccount.executable ||
            tickerAccount.owner !== dependencies.deployment.mimirProgramId || tickerAccount.executable ||
            feed.version !== 1 || feed.feedId !== assembly.feedId || feed.baseMint !== create.baseMint ||
            feed.quoteMint !== create.pool.quoteMint || feed.identityAsset !== create.identity.asset || feed.ticker !== create.ticker ||
            !bytesEqual(source.feedId, addressBytes(assembly.feedId)) || source.sourceIndex !== 0 ||
            claim.config !== assembly.feed || claim.bump !== tickerBump) {
            if (assembly.resolvedVariant !== 0) betaError("VARIANT_TAKEN", "inline Classic variant is activated by another identity", assembly.feedId);
            betaError("RECONCILIATION_CONFLICT", "occupied Classic tuple differs from the requested canonical activation", assembly.feed);
          }
        } catch (error) {
          if (error instanceof MimirBetaError && (error.code === "RECONCILIATION_CONFLICT" || error.code === "VARIANT_TAKEN")) throw error;
          betaError("RECONCILIATION_CONFLICT", "occupied Classic tuple is malformed", assembly.feed);
        }
        continue;
      }
    }
    assemblies.push({ componentIndex, assembly });
  }
  const [tickerPda] = await deriveMimirBetaTickerPda(dependencies.deployment.mimirProgramId, args.ticker);
  const referenced = args.components.flatMap((component) => [component.sourceConfig]);
  if (args.solConversionSourceConfig) referenced.push(args.solConversionSourceConfig);
  const classicTickerPdas = await Promise.all(missingInputs.map(({ create }) =>
    deriveMimirBetaTickerPda(dependencies.deployment.mimirProgramId, create.ticker).then(([address]) => address)));
  const contextSlot = inputAssemblies.reduce((slot, { assembly }) => assembly.contextSlot > slot ? assembly.contextSlot : slot, 0n);
  const context = await loadGlobalContext({ dependencies, minContextSlot: contextSlot, authority: args.authority,
    quoteMint: args.quoteMint, collateralAccount: args.creatorCollateralTokenAccount,
    allowCollateralFunding: args.allowCollateralFunding,
    oneCharTickers: [args.ticker, ...missingInputs.map(({ create }) => create.ticker)].some(isOneCharTicker),
    collateralOptional: [args.ticker, ...missingInputs.map(({ create }) => create.ticker)].every(isOneCharTicker),
    extraAddresses: [...referenced, tickerPda, ...classicTickerPdas] });
  const rootOneCharFunding = isOneCharTicker(args.ticker) ? context.oneCharAllowance?.address ??
    betaError("CREATION_CONTEXT_REQUIRED", "one-character allowance context missing") : null;
  const missingSources = new Set(assemblies.map(({ assembly }) => assembly.sourceConfig));
  for (const address of referenced) {
    if (missingSources.has(address)) continue;
    const account = context.accounts.get(address);
    if (!account) betaError("CREATION_CONTEXT_REQUIRED", "component source config missing", address);
    if (account.owner !== dependencies.deployment.mimirProgramId || account.executable || account.data.length !== 384) betaError("ACCOUNT_MALFORMED", "component source config invalid", address);
  }
  const canonicalComponents = canonicalizeMimirBetaCompositeComponents(args.components);
  const resolvedBySource = new Map<Address, Awaited<ReturnType<typeof resolveExistingSource>>>();
  const resolvedByFeed = new Map<Address, ExistingLiveFeed>();
  const existingSources = [...canonicalComponents.filter((component) =>
    !assemblies.some(({ assembly }) => assembly.sourceConfig === component.sourceConfig)).map((component) => component.sourceConfig),
    ...(args.solConversionSourceConfig && !assemblies.some(({ assembly }) => assembly.sourceConfig === args.solConversionSourceConfig)
      ? [args.solConversionSourceConfig] : [])];
  for (const sourceConfig of new Set(existingSources)) {
    const sourceAccount = context.accounts.get(sourceConfig) ?? betaError("CREATION_CONTEXT_REQUIRED", "existing source config missing", sourceConfig);
    const source = decodeMimirBetaLiveSource(sourceAccount.data); const feedId = bytesAddress(source.feedId);
    let loaded = resolvedByFeed.get(feedId);
    if (!loaded) {
      const resolved = await resolveExistingSource(dependencies, sourceConfig, sourceAccount, context.slot);
      loaded = resolved.loaded; resolvedByFeed.set(feedId, loaded); resolvedBySource.set(sourceConfig, resolved);
    } else {
      const entry = loaded.sourcePdas[source.sourceIndex];
      if (!entry || entry.sourceConfig[0] !== sourceConfig) betaError("PLAN_STALE", "existing source pointer is outside recovered feed closure", sourceConfig);
      resolvedBySource.set(sourceConfig, { sourceConfig, sourceRing: entry.sourceRing[0], loaded });
    }
  }
  const boundedUnits = new Map<Address, MimirClassicPublicationUnit>();
  for (const component of canonicalComponents) {
    const resolved = resolvedBySource.get(component.sourceConfig);
    const source = resolved && decodeMimirBetaLiveSource(context.accounts.get(component.sourceConfig)!.data);
    if (!resolved || !source || source.temporalMode === "current-point" || source.adapterType !== 2) continue;
    if (!dependencies.classicPublication) {
      if (inputAssemblies.some(({ assembly }) => assembly.sourceConfig === component.sourceConfig)) {
        betaError("CREATION_CONTEXT_REQUIRED", "existing inline Classic component classification requires the publication planner", component.sourceConfig);
      }
      continue;
    }
    const planned = await dependencies.classicPublication(addressBytes(resolved.loaded.feedId), args.authority);
    if (mimirBoundedComponentUnit(planned)) boundedUnits.set(component.sourceConfig, planned);
  }
  const componentPairs = await Promise.all(canonicalComponents.map(async (component) => {
    const assembly = inputAssemblies.find(({ assembly }) => assembly.sourceConfig === component.sourceConfig)?.assembly;
    if (assembly && !boundedUnits.has(component.sourceConfig)) return { sourceConfig: component.sourceConfig, input: assembly.sourceRing, currentPoint: assembly.currentPoint };
    const resolved = resolvedBySource.get(component.sourceConfig) ?? betaError("CREATION_CONTEXT_REQUIRED", "existing component closure missing", component.sourceConfig);
    if (resolved.loaded.feedId !== component.feedId) betaError("ACCOUNT_MALFORMED", "component source config feed binding mismatch", component.sourceConfig);
    const source = decodeMimirBetaLiveSource(context.accounts.get(component.sourceConfig)!.data);
    return { sourceConfig: component.sourceConfig, input: boundedUnits.has(component.sourceConfig) ? resolved.loaded.pdas.snapshot[0] : resolved.sourceRing,
      currentPoint: source.temporalMode === "current-point" };
  }));
  const payoutSources = await Promise.all(canonicalComponents.map(async (component) => {
    const assembly = assemblies.find(({ assembly }) => assembly.sourceConfig === component.sourceConfig)?.assembly;
    if (assembly) {
      const sourceAccount = context.accounts.get(component.sourceConfig);
      if (!sourceAccount) return { component, feed: assembly.feed, asset: assembly.identity.asset, sourceConfig: null,
        newInTransaction: true as const };
      if (sourceAccount.owner !== dependencies.deployment.mimirProgramId || sourceAccount.executable || sourceAccount.data.length !== 384) {
        betaError("ACCOUNT_MALFORMED", "finalized component source config invalid", component.sourceConfig);
      }
      const source = decodeMimirBetaLiveSource(sourceAccount.data);
      if (bytesAddress(source.feedId) !== component.feedId || source.sourceIndex !== 0) {
        betaError("ACCOUNT_MALFORMED", "finalized component source config binding mismatch", component.sourceConfig);
      }
      return { component, feed: assembly.feed, asset: assembly.identity.asset, sourceConfig: component.sourceConfig,
        newInTransaction: false as const };
    }
    const resolved = resolvedBySource.get(component.sourceConfig) ??
      betaError("CREATION_CONTEXT_REQUIRED", "component ownership source closure missing", component.sourceConfig);
    const feed = resolved.loaded.pdas.feed[0];
    const feedAccount = resolved.loaded.rows.get(feed) ?? betaError("CREATION_CONTEXT_REQUIRED", "component Classic feed missing", feed);
    const liveFeed = decodeMimirBetaLiveFeed(feedAccount.data);
    if (bytesAddress(liveFeed.feedId) !== component.feedId || !liveFeed.identityAsset) {
      betaError("ACCOUNT_MALFORMED", "component Classic identity binding missing", feed);
    }
    return { component, feed, asset: bytesAddress(liveFeed.identityAsset), sourceConfig: component.sourceConfig,
      newInTransaction: false as const };
  }));
  const existingPayoutSources = payoutSources.filter((entry) => !entry.newInTransaction);
  const payoutAddresses = uniqueAddresses(existingPayoutSources.map((entry) => entry.asset));
  const payoutRead = payoutAddresses.length
    ? await new FinalizedRpcReader(dependencies.rpc).accounts(payoutAddresses, context.slot)
    : null;
  const payoutAccounts = new Map(payoutAddresses.map((entry, index) => [entry, payoutRead!.value[index]!] as const));
  const componentActivationAccounts = await Promise.all(payoutSources.map(async (entry) => {
    if (entry.newInTransaction) return { feed: entry.feed, asset: entry.asset, owner: args.authority };
    const assetAccount = payoutAccounts.get(entry.asset) ?? null;
    if (!assetAccount) betaError("ACCOUNT_MALFORMED", "component Core asset is missing", entry.asset);
    const current = decodeMimirBetaCoreAsset(assetAccount, dependencies.deployment, entry.asset);
    if (current.collection !== dependencies.deployment.physicalCollection) {
      betaError("IDENTITY_UNVERIFIED", "component Core asset collection changed", entry.asset);
    }
    return { feed: entry.feed, asset: entry.asset, owner: current.liveOwner };
  }));
  const readinessRequirements = new Map<ExistingLiveFeed, { ordinarySourceIndices: Set<number>; converterSnapshotRequired: boolean }>();
  for (const component of canonicalComponents) {
    const resolved = resolvedBySource.get(component.sourceConfig);
    if (!resolved || boundedUnits.has(component.sourceConfig)) continue;
    const requirement = readinessRequirements.get(resolved.loaded) ?? { ordinarySourceIndices: new Set<number>(), converterSnapshotRequired: false };
    requirement.ordinarySourceIndices.add(resolved.loaded.sourceStates.findIndex(({ source }) => source.sourceIndex ===
      decodeMimirBetaLiveSource(context.accounts.get(component.sourceConfig)!.data).sourceIndex));
    readinessRequirements.set(resolved.loaded, requirement);
  }
  if (args.solConversionSourceConfig) {
    const conversion = resolvedBySource.get(args.solConversionSourceConfig);
    const boundedAlias = conversion && [...boundedUnits.keys()].some((sourceConfig) => resolvedBySource.get(sourceConfig)!.loaded === conversion.loaded);
    if (conversion && !boundedAlias) {
      const requirement = readinessRequirements.get(conversion.loaded) ?? { ordinarySourceIndices: new Set<number>(), converterSnapshotRequired: false };
      requirement.converterSnapshotRequired = true; readinessRequirements.set(conversion.loaded, requirement);
    }
  }
  const existingReadiness = await Promise.all([...readinessRequirements].map(([loaded, requirement]) =>
    existingFeedReadiness(dependencies, args.authority, loaded, { ...requirement,
      maxComponentSnapshotAgeSlots: args.policy.maxComponentSnapshotAgeSlots })));
  const boundedBundles = [...boundedUnits].map(([sourceConfig, planned]) => {
    const { loaded } = resolvedBySource.get(sourceConfig)!;
    const index = decodeMimirBetaLiveSource(context.accounts.get(sourceConfig)!.data).sourceIndex;
    const artifact = loaded.artifacts.artifacts[index] ?? betaError("ACCOUNT_MALFORMED", "bounded component is outside existing feed closure", sourceConfig);
    const snapshotAccount = loaded.rows.get(loaded.pdas.snapshot[0]);
    let fresh = false;
    try {
      const snapshot = snapshotAccount && decodeFeedSnapshotHeader(snapshotAccount.data);
      fresh = !!snapshot && snapshot.snapshotSource === 5 && snapshot.status === 0 && snapshot.snapshotSlot > 0n &&
        snapshot.snapshotSlot <= loaded.coherentSlot && loaded.coherentSlot - snapshot.snapshotSlot <= BigInt(args.policy.maxComponentSnapshotAgeSlots);
    } catch { fresh = false; }
    const tags = planned.instructions.map(({ data }) => data[0]);
    if (tags.slice(0, -1).some((tag) => tag !== 77) || planned.instructions.some(({ programAddress }) => programAddress !== dependencies.deployment.mimirProgramId) ||
      !planned.instructions.slice(0, -1).some(({ accounts }) => accounts[1]?.address === artifact.sourceRing) ||
      planned.instructions.at(-1)!.accounts[0]?.address !== loaded.pdas.snapshot[0]) {
      betaError("PLAN_STALE", "bounded component publication is not this feed's [77..,83] unit", sourceConfig);
    }
    return { loaded, requirement: { ordinarySourceIndices: new Set<number>(), converterSnapshotRequired: false }, bounded: { fresh },
      instructions: [...planned.instructions], specs: [
        ...planned.instructions.slice(0, -1).map(({ accounts }) => accountTransition(accounts[1]!.address, "write",
          dependencies.deployment.mimirProgramId, 544, "refresh bounded component source ring before Composite root", "bounded-source-ring-v1")),
        accountTransition(loaded.pdas.snapshot[0], "write", dependencies.deployment.mimirProgramId, 512,
          "publish bounded component FeedSnapshot for Composite root", "bounded-feed-snapshot-v5")] as readonly ExpectedTransitionSpec[] };
  });
  const readinessBundles = [...[...readinessRequirements].map(([loaded, requirement], index) => ({ loaded, requirement, bounded: null,
    instructions: existingReadiness[index]!.instructions, specs: existingReadiness[index]!.specs })), ...boundedBundles]
    .filter(({ instructions }) => instructions.length > 0)
    .sort((left, right) => (Number(left.requirement.converterSnapshotRequired) * 2 + Number(!!left.bounded)) -
      (Number(right.requirement.converterSnapshotRequired) * 2 + Number(!!right.bounded)));
  const readinessPartitionBundles = readinessBundles;
  const existingInitializationInstructions = readinessBundles.flatMap((entry) => entry.instructions);
  const existingInitializationSpecs = readinessBundles.flatMap((entry) => entry.specs);
  const encoded = await encodeMimirBetaCompositeV1Config({ programId: dependencies.deployment.mimirProgramId,
    creator: args.authority, quoteMint: args.quoteMint, solConversionSourceConfig: args.solConversionSourceConfig,
    priceExponent: args.policy.priceExponent, maxSnapshotAgeSlots: args.policy.maxSnapshotAgeSlots,
    maxComponentSnapshotAgeSlots: args.policy.maxComponentSnapshotAgeSlots,
    maxComponentConfidenceBps: args.policy.maxComponentConfidenceBps, maxComponentDispersionBps: args.policy.maxComponentDispersionBps,
    registryEpoch: context.registry.registryEpoch, configRevision: 1n, adminConfigRevisionAtCreation: context.admin.configRevision,
    components: args.components, identityAsset: args.identity.asset, ticker: args.ticker });
  const [feeVault] = await deriveMimirBetaPda({ programId: dependencies.deployment.mimirProgramId, seed: "feed_fee_vault", values: [addressBytes(encoded.feedId)] });
  const [collateralLock] = await deriveMimirBetaPda({ programId: dependencies.deployment.mimirProgramId, seed: "feed_collateral_lock", values: [addressBytes(encoded.feedId)] });
  const assemblyByIndex = new Map(assemblies.map((entry) => [entry.componentIndex, entry.assembly]));
  const inputAssemblyByIndex = new Map(inputAssemblies.map((entry) => [entry.componentIndex, entry.assembly]));
  const selectedPools = inputAssemblies.length === 0 ? null : inputAssemblies.flatMap(({ assembly }) => assembly.selectedPools);
  const normalizedComponents = args.components.map((component, index) => {
    const assembly = inputAssemblyByIndex.get(index);
    if (!assembly) return component;
    const { variant: _variant, ...create } = component.createClassic!;
    return { ...component, createClassic: { ...create, pool: assembly.selectedPools[0]!,
      ...(assembly.resolvedVariant !== 0 ? { variant: assembly.resolvedVariant } : {}) } };
  });
  const componentCommitments = args.components.map((component, index) => {
    const assembly = assemblyByIndex.get(index);
    return assembly ? utf8(assembly.canonicalDraftJson) : context.accounts.get(component.sourceConfig)!.data;
  });
  if (args.solConversionSourceConfig) {
    const conversionAssembly = assemblies.find(({ assembly }) => assembly.sourceConfig === args.solConversionSourceConfig)?.assembly;
    componentCommitments.push(conversionAssembly ? utf8(conversionAssembly.canonicalDraftJson) :
      context.accounts.get(args.solConversionSourceConfig)!.data);
  }
  const componentStatesHash = await mimirBetaHashv([utf8("MIMIR_COMPOSITE_COMPONENT_STATES_V1"), ...componentCommitments]);
  const [[agent], [displayNameMetadata], [root]] = await Promise.all([
    dependencies.identity.deriveAgentAccount(args.identity.asset),
    dependencies.identity.deriveDisplayNameMetadata(args.identity.asset),
    dependencies.identity.deriveRootConfig(),
  ]);
  const displayNameInstruction = await dependencies.identity.buildSetImmutableDisplayName({
    asset: args.identity.asset, authority: args.authority, displayName });
  const compositeCollateralMint = context.admin.collateralMint ??
    betaError("CREATION_CONTEXT_REQUIRED", "collateral mint missing for current program ABI");
  const componentSources = [...canonicalComponents.map((component) => component.sourceConfig),
    ...(args.solConversionSourceConfig ? [args.solConversionSourceConfig] : [])];
  const closureIdentity = async (sourceConfig: Address) => {
    const assembly = inputAssemblies.find(({ assembly }) => assembly.sourceConfig === sourceConfig)?.assembly;
    if (assembly) {
      const { create } = missingInputs.find(({ component }) => component.sourceConfig === sourceConfig)!;
      return { pair: `${create.baseMint}:${create.pool.quoteMint}`, feedId: assembly.feedId, variant: assembly.resolvedVariant };
    }
    const resolved = resolvedBySource.get(sourceConfig) ?? betaError("CREATION_CONTEXT_REQUIRED", "component closure missing", sourceConfig);
    const feedAccount = resolved.loaded.rows.get(resolved.loaded.pdas.feed[0]) ??
      betaError("CREATION_CONTEXT_REQUIRED", "component Classic feed missing", resolved.loaded.pdas.feed[0]);
    const feed = decodeMimirBetaLiveFeed(feedAccount.data);
    const baseMint = bytesAddress(feed.baseMint), quoteMint = bytesAddress(feed.quoteMint);
    const variant = await recoverMimirBetaFeedVariantAsync(baseMint, quoteMint, resolved.loaded.feedId) ??
      betaError("ACCOUNT_MALFORMED", "component feed identity is not a recoverable Classic variant", sourceConfig);
    return { pair: `${baseMint}:${quoteMint}`, feedId: resolved.loaded.feedId, variant };
  };
  const componentIdentities = await Promise.all(canonicalComponents.map((component) => closureIdentity(component.sourceConfig)));
  distinct(componentIdentities.map(({ pair }) => pair), "component mint pairs");
  const converterIdentity = args.solConversionSourceConfig ? await closureIdentity(args.solConversionSourceConfig) : null;
  if (converterIdentity && componentIdentities.some(({ pair, feedId }) => pair === converterIdentity.pair && feedId !== converterIdentity.feedId)) {
    betaError("INVALID_ARGUMENT", "SOL/quote component must use the selected converter feed", args.solConversionSourceConfig);
  }
  const activation = buildMimirBetaIdentityCompositeInstruction({ programId: dependencies.deployment.mimirProgramId,
    componentSourceCount: componentSources.length, canonicalConfig: encoded.config,
    variantHints: [...componentIdentities, ...(converterIdentity ? [converterIdentity] : [])].map(({ variant }) => variant),
    accounts: [instructionAccount(args.authority, true, true), instructionAccount(args.authority, true), instructionAccount(context.registry.address),
      instructionAccount(encoded.configAddress, false, true), instructionAccount(context.admin.address), instructionAccount(feeVault, false, true),
      instructionAccount(dependencies.deployment.systemProgramId),
      ...componentSources.map((address) => instructionAccount(address, false, missingSources.has(address))),
      instructionAccount(collateralLock, false, true), instructionAccount(rootOneCharFunding ?? args.creatorCollateralTokenAccount, false, true),
      instructionAccount(compositeCollateralMint, false, true), instructionAccount(dependencies.deployment.tokenProgramId),
      instructionAccount(tickerPda, false, true), instructionAccount(agent, false, true), instructionAccount(root),
      instructionAccount(dependencies.deployment.physicalCollection, false, true), instructionAccount(args.identity.asset, true, true),
      instructionAccount(context.admin.feeTreasury, false, true),
      ...componentActivationAccounts.flatMap(({ feed, asset, owner }) => [instructionAccount(feed), instructionAccount(asset),
        instructionAccount(owner, false, true)])] });
  const [compositeSnapshot] = await deriveMimirBetaPda({ programId: dependencies.deployment.mimirProgramId,
    seed: "composite_snapshot", values: [addressBytes(encoded.feedId)] });
  const configuredAdmission = configuredRecovery ? await admitConfiguredComposite({
    dependencies, input: args, contextSlot: context.slot, displayName, config: encoded, feeVault, collateralLock,
    snapshot: compositeSnapshot, tickerPda, ticker: args.ticker, identityRoot: root, identityAgent: agent,
    displayNameMetadata, configureReceipts: configureReceiptLineages, expectedCollateralMint: compositeCollateralMint,
    verifierWatermark,
  }) : null;
  const configuredAccountContextSlot = configuredAdmission?.slot ?? null;
  const reconciliationObservedSlot = configuredAccountContextSlot ?? context.slot;
  const activationContextSlot = [context.slot, payoutRead?.slot ?? 0n, configuredAccountContextSlot ?? 0n]
    .reduce((latest, slot) => slot > latest ? slot : latest, 0n);
  const attachRecoveryProvenance = (prepared: MimirBetaPreparedCreation) => configuredRecovery
    ? { ...prepared, provenance: { source: "finalized-configured-accounts" as const,
      configureTransactionStatus: "unknown" as const,
      accountContextSlot: configuredAccountContextSlot ?? betaError("RPC_CONTEXT_MISMATCH", "configured account context missing") } }
    : prepared;
  let solConversion: Readonly<{ sourceConfig: Address; snapshot: Address }> | undefined;
  if (args.solConversionSourceConfig) {
    const conversion = resolvedBySource.get(args.solConversionSourceConfig);
    const assembly = assemblies.find(({ assembly }) => assembly.sourceConfig === args.solConversionSourceConfig)?.assembly;
    if (!conversion && !assembly) betaError("CREATION_CONTEXT_REQUIRED", "SOL conversion source closure missing", args.solConversionSourceConfig);
    const snapshot = conversion?.loaded.pdas.snapshot[0] ?? (await deriveMimirBetaFeedPdas({
      programId: dependencies.deployment.mimirProgramId, feedId: assembly!.feedId })).snapshot[0];
    solConversion = { sourceConfig: args.solConversionSourceConfig, snapshot };
  }
  const rootRefresh = buildMimirBetaCompositeSnapshotV1Instruction({
    programId: dependencies.deployment.mimirProgramId, payer: args.authority, compositeSnapshot,
    compositeConfig: encoded.configAddress, registry: context.registry.address, adminConfig: context.admin.address,
    feeVault, treasury: context.admin.feeTreasury, components: componentPairs, compositeFeedId: addressBytes(encoded.feedId),
    expectedConfigRevision: 1n, previousSnapshotRevision: 0n, nextSnapshotRevision: 1n,
    maxRefreshFeeLamports: context.admin.compositeRefreshFeeLamports, solConversion,
    currentPointComponents: componentPairs.some((component) => component.currentPoint),
  });
  const finalActivationInstructions = [...await identityInstructions(dependencies, args.identity, args.authority), displayNameInstruction, activation];
  const reviewedConfigure = authenticatedReceipts.find(({ step }) => step.stepId === "composite:configure");
  const reviewedExistingReady = authenticatedReceipts.find(({ step }) => step.stepId === "composite:existing-ready");
  const reviewedRoot = authenticatedReceipts.find(({ step }) => step.stepId === "composite:activate");
  const hasExistingReadyReceipt = !!reviewedExistingReady;
  const readinessPrefixFromReceipt = (receipt: NonNullable<typeof reviewedExistingReady>) => {
    const writes = new Set(receipt.step.expectedWrites.map(({ address }) => address));
    let count = 0; let suffixStarted = false;
    for (const bundle of readinessPartitionBundles) {
      const addresses = new Set(bundle.specs.map(({ address }) => address));
      const included = bundle.bounded && !bundle.bounded.fresh ? 0 : [...addresses].filter((address) => writes.has(address)).length;
      if (included !== 0 && included !== addresses.size) {
        betaError("RECEIPT_MISMATCH", "readiness receipt contains only part of a feed bundle");
      }
      if (included === addresses.size && addresses.size > 0) {
        if (suffixStarted) betaError("RECEIPT_MISMATCH", "readiness receipt skips an earlier feed bundle");
        if (bundle.requirement.converterSnapshotRequired) betaError("RECEIPT_MISMATCH", "readiness receipt published the conversion feed early");
        count += 1;
      } else suffixStarted = true;
    }
    return count;
  };
  const numberedReadinessReceipts = authenticatedReceipts.filter(({ step }) =>
    step.stepId !== "composite:existing-ready" && isCompositeReadinessStep(step.stepId));
  let readinessPrefixBundleCount = reviewedExistingReady ? readinessPrefixFromReceipt(reviewedExistingReady) : 0;
  const compileProbe = async (start: number, readiness: readonly MimirBetaInstruction[], prefixReadiness = true) => compileMimirBetaTransactionV1({ feePayer: args.authority,
    recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0n,
    instructions: [...assemblies.slice(start).flatMap(({ assembly }) => assembly.instructions), ...finalActivationInstructions,
      ...(prefixReadiness ? (await Promise.all(assemblies.slice(0, start).map(({ assembly }) => assembly.buildReadyInstructions()))).flat() : []),
      ...readiness, rootRefresh] });
  const fittingProbe = async (readiness: readonly MimirBetaInstruction[]) => {
    let lastError: unknown;
    for (let start = 0; start <= assemblies.length; start += 1) {
      try { return { start, probe: await compileProbe(start, readiness) }; }
      catch (error) {
        if (!(error instanceof MimirBetaError) || error.code !== "TRANSACTION_TOO_LARGE") throw error;
        lastError = error;
      }
    }
    throw lastError;
  };
  let existingReadinessStep = hasExistingReadyReceipt;
  let stagedPrefixReadiness = false;
  let stagedConfiguration = configuredRecovery || !!reviewedConfigure;
  let fitted;
  if (configuredRecovery) {
    if (assemblies.length !== 0) betaError("RECONCILIATION_CONFLICT", "configured Composite component sources are incomplete");
    fitted = { start: 0, probe: await compileMimirBetaTransactionV1({ feePayer: args.authority,
      recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0n,
      instructions: [...existingInitializationInstructions, rootRefresh] }) };
  } else if (reviewedConfigure) {
    fitted = { start: assemblies.length, probe: await compileMimirBetaTransactionV1({ feePayer: args.authority,
      recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0n,
      instructions: [...(await Promise.all(assemblies.map(({ assembly }) => assembly.buildReadyInstructions()))).flat(),
        ...existingInitializationInstructions, rootRefresh] }) };
  } else if (reviewedExistingReady) {
    const start = reviewedExistingReady.step.ordinal;
    if (!Number.isSafeInteger(start) || start < 0 || start > assemblies.length) {
      betaError("RECEIPT_MISMATCH", "reviewed readiness topology is outside the current Composite");
    }
    const suffix = readinessPartitionBundles.slice(readinessPrefixBundleCount).flatMap(({ instructions }) => instructions);
    fitted = { start, probe: await compileProbe(start, suffix, false) };
    stagedPrefixReadiness = start > 0;
  } else if (reviewedRoot) {
    const start = reviewedRoot.step.ordinal;
    if (!Number.isSafeInteger(start) || start < 0 || start > assemblies.length) {
      betaError("RECEIPT_MISMATCH", "reviewed root topology is outside the current Composite");
    }
    fitted = { start, probe: await compileProbe(start, existingInitializationInstructions) };
  } else {
    try { fitted = await fittingProbe(existingInitializationInstructions); }
    catch (error) {
      if (!(error instanceof MimirBetaError) || error.code !== "TRANSACTION_TOO_LARGE") throw error;
      await compileMimirBetaTransactionV1({ feePayer: args.authority, recentBlockhash: "11111111111111111111111111111111",
        lastValidBlockHeight: 0n, instructions: finalActivationInstructions });
      const readiness = [...(await Promise.all(assemblies.map(({ assembly }) => assembly.buildReadyInstructions()))).flat(),
        ...existingInitializationInstructions, rootRefresh];
      try {
        const probe = await compileMimirBetaTransactionV1({ feePayer: args.authority,
          recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0n, instructions: readiness });
        fitted = { start: assemblies.length, probe };
        stagedConfiguration = true;
      } catch (fallbackError) {
        if (!(fallbackError instanceof MimirBetaError) || fallbackError.code !== "TRANSACTION_TOO_LARGE" ||
          assemblies.length > 0 || readinessPartitionBundles.length < 2) throw fallbackError;
        for (let count = 1; count < readinessPartitionBundles.length; count += 1) {
          const prefix = readinessPartitionBundles.slice(0, count).flatMap(({ instructions }) => instructions);
          const suffix = readinessPartitionBundles.slice(count).flatMap(({ instructions }) => instructions);
          try {
            await compileMimirBetaTransactionV1({ feePayer: args.authority,
              recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0n,
              instructions: prefix });
            const probe = await compileProbe(0, suffix, false);
            readinessPrefixBundleCount = count;
            existingReadinessStep = true;
            fitted = { start: 0, probe };
            break;
          } catch (partitionError) {
            if (!(partitionError instanceof MimirBetaError) || partitionError.code !== "TRANSACTION_TOO_LARGE") throw partitionError;
          }
        }
        if (!fitted) throw fallbackError;
      }
    }
  }
  const finalAssemblyStart = fitted.start;
  const finalProbe = fitted.probe;
  const prefixAssemblies = assemblies.slice(0, finalAssemblyStart);
  const finalAssemblies = assemblies.slice(finalAssemblyStart);
  const stepEntries: Array<{ id: MimirBetaStepId; stage: "mimir-create"; signers: readonly Address[];
    writes: readonly MimirBetaExpectedWrite[] }> = await Promise.all(prefixAssemblies.map(async ({ componentIndex, assembly }) => ({
    id: `composite:classic-activate:${componentIndex}` as MimirBetaStepId, stage: "mimir-create" as const,
    signers: (await compileMimirBetaTransactionV1({ feePayer: args.authority,
      recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0n,
      instructions: assembly.instructions })).requiredSigners.slice(1), writes: [],
  })));
  if (existingReadinessStep) stepEntries.push({ id: "composite:existing-ready", stage: "mimir-create", signers: [], writes: [] });
  if (stagedConfiguration && !configuredRecovery) stepEntries.push({ id: "composite:configure", stage: "mimir-create",
    signers: [args.identity.asset], writes: [] });
  stepEntries.push({ id: "composite:activate", stage: "mimir-create", signers: finalProbe.requiredSigners.slice(1), writes: [] });
  const draftSteps = stepsFromIds(args.authority, stepEntries);
  const draftPayload = { schema: "mimir-beta-draft", version: 1, kind: "composite", deployment: dependencies.deployment,
    authority: args.authority, ticker: args.ticker, displayName, quoteMint: args.quoteMint, components: normalizedComponents, solConversionSourceConfig: args.solConversionSourceConfig ?? null,
    identity: args.identity, collateralTokenAccount: args.creatorCollateralTokenAccount, policy: args.policy,
    registry: { address: context.registry.address, stateHash: context.registry.stateHash, epoch: context.registry.registryEpoch },
    admin: { address: context.admin.address, stateHash: context.admin.stateHash, revision: context.admin.configRevision },
    feedId: encoded.feedId, feed: encoded.configAddress, componentStatesHash,
    missingClassics: assemblies.map(({ componentIndex, assembly }) => ({ componentIndex,
      normalizedDefinitionAndArtifacts: JSON.parse(assembly.canonicalDraftJson), artifactCommitment: assembly.draftHash })),
    configByteHash: await sha256(encoded.config), topology: { finalAssemblyStart, existingReadinessStep, stagedPrefixReadiness,
      stagedConfiguration, ...(readinessPrefixBundleCount > 0 && readinessPrefixBundleCount < readinessPartitionBundles.length
        ? { existingReadinessPrefixBundleCount: readinessPrefixBundleCount } : {}) }, steps: draftSteps };
  const draft = await createDraftHash(draftPayload);
  const readinessPlanBundles = readinessPrefixBundleCount > 0 ? readinessPartitionBundles : readinessBundles;
  const readinessPrefixBundles = readinessPlanBundles.slice(0, readinessPrefixBundleCount);
  const readinessSuffixBundles = readinessPlanBundles.slice(readinessPrefixBundleCount);
  const readinessPrefixInstructions = readinessPrefixBundles.flatMap(({ instructions }) => instructions);
  const readinessPrefixSpecs = readinessPrefixBundles.flatMap(({ specs }) => specs);
  const readinessSuffixInstructions = readinessSuffixBundles.flatMap(({ instructions }) => instructions);
  const readinessSuffixSpecs = readinessSuffixBundles.flatMap(({ specs }) => specs);
  const finalTarget: ReviewTarget = { kind: "composite", feedId: encoded.feedId, feed: encoded.configAddress,
    identityAsset: args.identity.asset, ticker: args.ticker, displayName, displayNameInstruction };
  const targets = new Map<MimirBetaStepId, ReviewTarget>([["composite:activate",
    stagedConfiguration ? { ...finalTarget, displayNameInstruction: null } : finalTarget]]);
  if (stagedConfiguration && !configuredRecovery) targets.set("composite:configure", finalTarget);
  if (existingReadinessStep) targets.set("composite:existing-ready", { ...finalTarget, displayNameInstruction: null });
  for (const [prefixIndex, { componentIndex, assembly }] of prefixAssemblies.entries()) {
    const stepId = `composite:classic-activate:${componentIndex}` as MimirBetaStepId;
    targets.set(stepId, { kind: "classic", feedId: assembly.feedId, feed: assembly.feed, identityAsset: assembly.identity.asset,
      ticker: assembly.ticker, displayName: null, displayNameInstruction: null });
  }
  const numberedIds = [...new Set((args.receipts ?? []).map(({ stepId }) => stepId).filter((stepId) =>
    stepId !== "composite:existing-ready" && isCompositeReadinessStep(stepId)))].sort((left, right) => {
      const a = BigInt(left.slice("composite:existing-ready:".length));
      const b = BigInt(right.slice("composite:existing-ready:".length));
      return a < b ? -1 : a > b ? 1 : 0;
    });
  if (numberedIds.length > 0 && !hasExistingReadyReceipt) betaError("RECEIPT_MISMATCH", "numbered readiness requires generation 0");
  numberedIds.forEach((stepId, index) => {
    if (BigInt(stepId.slice("composite:existing-ready:".length)) !== BigInt(index + 1)) {
      betaError("RECEIPT_MISMATCH", "numbered readiness generations are not contiguous");
    }
    targets.set(stepId, { ...finalTarget, displayNameInstruction: null });
  });
  for (const receipt of numberedReadinessReceipts) {
    if (readinessPrefixFromReceipt(receipt) !== readinessPrefixBundleCount) {
      betaError("RECEIPT_MISMATCH", "numbered readiness receipt changed the committed feed partition");
    }
  }
  const rootIndex = draftSteps.findIndex(({ stepId }) => stepId === "composite:activate");
  const runtimeSteps = [...draftSteps.slice(0, rootIndex)];
  for (const stepId of numberedIds) runtimeSteps.push({ stepId, stage: "mimir-create", ordinal: runtimeSteps.length,
    prerequisiteStepIds: [runtimeSteps.at(-1)!.stepId], requiredSigners: [args.authority], expectedWrites: [] });
  runtimeSteps.push({ ...draftSteps[rootIndex]!, ordinal: runtimeSteps.length,
    prerequisiteStepIds: runtimeSteps.length === 0 ? [] : [runtimeSteps.at(-1)!.stepId] });
  let steps = await hydrateReviewedSteps({ draftHash: draft.draftHash, steps: runtimeSteps, receipts: args.receipts ?? [], targets });
  let reconciliation = reconcileStepReceipts({ draftHash: draft.draftHash, steps, receipts: args.receipts ?? [],
    observations, observedSlot: reconciliationObservedSlot });
  if (configuredAdmission) {
    const activationState = reconciliation.steps.find(({ stepId }) => stepId === "composite:activate")?.state;
    if (configuredAdmission.rootPresent !== (activationState === "finalized")) {
      betaError("RECONCILIATION_CONFLICT", configuredAdmission.rootPresent
        ? "existing Composite root requires a freshly verified matching finalized activation receipt"
        : "finalized Composite activation receipt conflicts with an absent root", compositeSnapshot);
    }
  }
  for (const stepId of numberedIds) {
    const predecessor = steps.find(({ stepId: candidate }) => candidate === stepId)!.prerequisiteStepIds[0]!;
    if (reconciliation.steps.find(({ stepId: candidate }) => candidate === predecessor)?.state !== "finalized") {
      betaError("RECEIPT_MISMATCH", "numbered readiness predecessor is not finalized");
    }
  }
  const renewalAdmission = hasExistingReadyReceipt && reconciliation.action === "review-next-step" &&
    reconciliation.nextStepId === "composite:activate" && !(args.receipts ?? []).some(({ stepId }) => stepId === "composite:activate");
  let stagedPrefixStale = false;
  const readinessBundleStale = (bundle: typeof readinessBundles[number]) => {
    const { loaded, requirement } = bundle;
    const maxAge = BigInt(args.policy.maxComponentSnapshotAgeSlots);
    const requiredRingIndices = requirement.converterSnapshotRequired
      ? loaded.sourceStates.map((_, index) => index) : [...requirement.ordinarySourceIndices];
    let stale = false;
    for (const index of requiredRingIndices) {
      const state = loaded.sourceStates[index]; const ring = state?.ring; const source = state?.source;
      const sourceConfig = loaded.sourcePdas[index]?.sourceConfig[0];
      if (!ring || !source || !sourceConfig || ring.status !== 0 || ring.observationKind !== 0 ||
        (ring.windowFlags & 1) === 0 || ring.completedEndSlot === 0n || ring.completedEndSlot > loaded.coherentSlot ||
        ring.sourceIndex !== index || !bytesEqual(ring.feedId, addressBytes(loaded.feedId)) ||
        !bytesEqual(source.feedId, addressBytes(loaded.feedId)) || !bytesEqual(ring.sourceConfig, addressBytes(sourceConfig)) ||
        !bytesEqual(ring.poolOrMarket, source.poolOrMarket) || !bytesEqual(ring.selectedPlanHash, loaded.plan.planHash) ||
        ring.sourceConfigRevision !== source.sourceConfigRevision || ring.sourceSetRevision !== source.sourceSetRevision ||
        ring.adapterType !== source.adapterType) {
        betaError("CREATION_CONTEXT_REQUIRED", "finalized readiness prefix ring has invalid status or binding",
          sourceConfig ?? loaded.pdas.feed[0]);
      }
      if (loaded.coherentSlot - ring.completedEndSlot > maxAge) stale = true;
    }
    if (!requirement.converterSnapshotRequired) return stale;
    const snapshotAddress = loaded.pdas.snapshot[0]; const account = loaded.rows.get(snapshotAddress);
    if (!account || account.owner !== dependencies.deployment.mimirProgramId || account.executable || account.data.length !== 512) {
      betaError("CREATION_CONTEXT_REQUIRED", "finalized converter snapshot is missing or malformed", snapshotAddress);
    }
    let snapshot;
    try { snapshot = decodeFeedSnapshotHeader(account.data); }
    catch { return betaError("ACCOUNT_MALFORMED", "existing feed snapshot codec rejected state", snapshotAddress); }
    if (snapshot.status !== 0 || snapshot.quoteStatus !== 0 || snapshot.snapshotSlot === 0n ||
      snapshot.snapshotSlot > loaded.coherentSlot || snapshot.validUntilSlot < snapshot.snapshotSlot || snapshot.priceX64 <= 0n ||
      snapshot.priceLowerX64 <= 0n || snapshot.priceUpperX64 <= 0n || !bytesEqual(snapshot.feedId, addressBytes(loaded.feedId)) ||
      !bytesEqual(snapshot.feedConfig, addressBytes(loaded.pdas.feed[0])) || !bytesEqual(snapshot.sourcingPlanHash, loaded.plan.planHash) ||
      snapshot.feedConfigRevision !== loaded.feed.feedConfigRevision) {
      betaError("CREATION_CONTEXT_REQUIRED", "finalized converter snapshot has invalid status or binding", snapshotAddress);
    }
    if (snapshot.snapshotSource === 1) {
      if (snapshot.oldestSourceObservedSlot !== snapshot.spotSlot || snapshot.oldestSourceActivitySlot !== 0n ||
        snapshot.twapShortEndSlot !== 0n || snapshot.twapMediumEndSlot !== 0n || snapshot.twapLongEndSlot !== 0n ||
        snapshot.sourceCount !== loaded.sourceStates.length) {
        betaError("CREATION_CONTEXT_REQUIRED", "finalized Atomic-Lite snapshot semantics are malformed", snapshotAddress);
      }
    } else if (snapshot.snapshotSource === 2) {
      if (snapshot.oldestSourceActivitySlot === 0n || snapshot.oldestSourceActivitySlot > snapshot.snapshotSlot ||
        snapshot.oldestSourceActivitySlot > loaded.coherentSlot ||
        loaded.coherentSlot - snapshot.oldestSourceActivitySlot > BigInt(loaded.feed.maxSourceActivityAgeSlots)) {
        betaError("CREATION_CONTEXT_REQUIRED", "finalized native-duration converter exceeds its source-activity policy", snapshotAddress);
      }
    } else betaError("CREATION_CONTEXT_REQUIRED", "finalized converter snapshot source is invalid", snapshotAddress);
    if (loaded.coherentSlot - snapshot.snapshotSlot > maxAge || snapshot.validUntilSlot < loaded.coherentSlot) stale = true;
    return stale;
  };
  if (renewalAdmission) {
    stagedPrefixStale = readinessPrefixBundles.some(readinessBundleStale);
  }
  if (stagedPrefixReadiness && renewalAdmission) {
    const read = await new FinalizedRpcReader(dependencies.rpc).accounts(
      prefixAssemblies.map(({ assembly }) => assembly.sourceRing), context.slot);
    stagedPrefixStale = read.value.map((account, index) => {
      if (!account || account.owner !== dependencies.deployment.mimirProgramId || account.executable) {
        return betaError("CREATION_CONTEXT_REQUIRED", "prefix component source ring missing", prefixAssemblies[index]!.assembly.sourceRing);
      }
      let ring;
      try { ring = decodeMimirBrowserSourceRingV1(account.data); }
      catch { return betaError("ACCOUNT_MALFORMED", "prefix component source ring invalid", prefixAssemblies[index]!.assembly.sourceRing); }
      if (ring.status !== 0 || ring.observationKind !== 0 || (ring.windowFlags & 1) === 0 ||
        ring.completedEndSlot === 0n || ring.completedEndSlot > read.slot) {
        return betaError("CREATION_CONTEXT_REQUIRED", "prefix component source ring is not finalized SPOT state",
          prefixAssemblies[index]!.assembly.sourceRing);
      }
      return read.slot - ring.completedEndSlot > BigInt(args.policy.maxComponentSnapshotAgeSlots);
    }).some(Boolean);
  }
  if (renewalAdmission && stagedPrefixStale) {
    const generation = BigInt(numberedIds.length + 1);
    const stepId = `composite:existing-ready:${generation}` as const;
    const root = steps.at(-1)!;
    const readiness: MimirBetaPlanStep = { stepId, stage: "mimir-create", ordinal: root.ordinal,
      prerequisiteStepIds: root.prerequisiteStepIds, requiredSigners: [args.authority], expectedWrites: [] };
    targets.set(stepId, { ...finalTarget, displayNameInstruction: null });
    steps = [...steps.slice(0, -1), readiness, { ...root, ordinal: root.ordinal + 1, prerequisiteStepIds: [stepId] }];
    reconciliation = reconcileStepReceipts({ draftHash: draft.draftHash, steps, receipts: args.receipts ?? [],
      observations, observedSlot: reconciliationObservedSlot });
  }
  const plan: MimirBetaUnsignedPlan = { schema: "mimir-beta-unsigned-plan", version: 1, kind: "composite", draftHash: draft.draftHash,
    cluster: dependencies.deployment.cluster, programId: dependencies.deployment.mimirProgramId, authority: args.authority,
    feedId: encoded.feedId, feed: encoded.configAddress, identityAsset: args.identity.asset, ticker: args.ticker, displayName, steps };
  const step = steps.find((candidate) => candidate.stepId === reconciliation.nextStepId) ?? null;
  if (!step || reconciliation.action !== "review-next-step" && reconciliation.action !== "retry-once") {
    return attachRecoveryProvenance(preparedBase({ draft, selectedPools, plan, reconciliation, next: null }));
  }
  const buildPrefixRefreshes = async (forFundingEstimate = false) => {
    const rows = prefixAssemblies.length === 0 ? [] : (await new FinalizedRpcReader(dependencies.rpc).accounts(
      prefixAssemblies.map(({ assembly }) => assembly.sourceRing), context.slot)).value;
    return (await Promise.all(prefixAssemblies.map(async ({ assembly }, index) => {
      const account = rows[index];
      if (!account) {
        if (forFundingEstimate) return assembly.buildReadyInstructions();
        betaError("CREATION_CONTEXT_REQUIRED", "prefix component source ring missing", assembly.sourceRing);
      }
      if (account.owner !== dependencies.deployment.mimirProgramId || account.executable) {
        betaError("CREATION_CONTEXT_REQUIRED", "prefix component source ring missing", assembly.sourceRing);
      }
      let newestSlot: bigint;
      try { newestSlot = decodeMimirBrowserSourceRingV1(account.data).newestSlot; }
      catch { return betaError("ACCOUNT_MALFORMED", "prefix component source ring invalid", assembly.sourceRing); }
      return assembly.buildReadyInstructions([newestSlot]);
    }))).flat();
  };
  const prefixReadinessSpecs = prefixAssemblies.map(({ assembly }) => sourceRingTransition(assembly.sourceRing, "write",
    dependencies.deployment.mimirProgramId, assembly.selectedPools[0]!.creation.adapterType,
    "refresh prefix component ring before Composite root"));
  const rootFundingSpecs = (outerInstructionIndex: number): readonly ExpectedTransitionSpec[] => rootOneCharFunding
    ? [oneCharAllowanceTransition(rootOneCharFunding, dependencies.deployment.mimirProgramId)] : [
      accountTransition(args.creatorCollateralTokenAccount, "write", dependencies.deployment.tokenProgramId, 165,
        "debit the exact collateral amount from the creator token account"),
      accountTransition(compositeCollateralMint, "write", dependencies.deployment.tokenProgramId, 82,
        "decrease the exact collateral mint supply"),
      burnChecked({ address: args.creatorCollateralTokenAccount, tokenProgram: dependencies.deployment.tokenProgramId,
        mint: compositeCollateralMint, authority: args.authority,
        amountRaw: computeMimirBetaTickerTariff(context.admin.collateralAmountRaw, args.ticker),
        decimals: decodeMimirBetaSplMint(context.accounts.get(compositeCollateralMint) ?? betaError("CREATION_CONTEXT_REQUIRED", "collateral mint missing"),
          dependencies.deployment.tokenProgramId).decimals,
        outerInstructionIndex, description: "burn configured creation collateral with SPL Token BurnChecked" }),
    ];
  const selectCompositeStep = async (candidate: MimirBetaPlanStep, forFundingEstimate = false): Promise<FundingStepSelection & {
    readonly transientAddresses: readonly Address[]; readonly target: ReviewTarget;
  }> => {
  if (candidate.stepId === "composite:activate") {
    if (stagedConfiguration) {
      const instructions = [...await buildPrefixRefreshes(forFundingEstimate), ...readinessSuffixInstructions, rootRefresh];
      const specs = [...prefixReadinessSpecs, ...readinessSuffixSpecs,
        accountTransition(feeVault, "write", dependencies.deployment.mimirProgramId, 160, "credit configured composite fee vault"),
        accountTransition(compositeSnapshot, "create", dependencies.deployment.mimirProgramId, 720,
          "create ready Composite root snapshot", "composite-snapshot-v1")];
      return { instructions, specs, transientAddresses: [], identities: [] , target: finalTarget };
    } else {
      tickerTransition(context, tickerPda, dependencies);
      finalAssemblies.forEach(({ assembly }) => tickerTransition(context, assembly.tickerPda, dependencies));
      const prefixRefreshes = stagedPrefixReadiness ? [] : await buildPrefixRefreshes(forFundingEstimate);
      const instructions = [...finalAssemblies.flatMap(({ assembly }) => assembly.instructions), ...finalActivationInstructions,
        ...prefixRefreshes, ...readinessSuffixInstructions, rootRefresh];
      const classicSpecs = finalAssemblies.flatMap(({ assembly }, unitIndex) => assembly.specs.map((spec): ExpectedTransitionSpec =>
        spec.kind === "spl-token-burn-checked" ? { ...spec, outerInstructionIndex: spec.outerInstructionIndex + unitIndex * 7 } : spec));
      const specs = [
        ...classicSpecs,
        ...(stagedPrefixReadiness ? [] : prefixReadinessSpecs),
        ...readinessSuffixSpecs,
        ...identityTransitionSpecs(dependencies, agent, args.identity.asset),
        accountTransition(displayNameMetadata, "create", dependencies.deployment.agentRegistryProgramId, 332,
          "create immutable identity display name", "identity-display-name-v1"),
        accountTransition(encoded.configAddress, "create", dependencies.deployment.mimirProgramId, 656,
          "create immutable-identity composite feed", "composite-feed-v1"),
        accountTransition(feeVault, "create", dependencies.deployment.mimirProgramId, 160, "create composite fee vault"),
        accountTransition(collateralLock, "create", dependencies.deployment.mimirProgramId, 160, "create composite collateral lock", "mimir-exact-layout-v1"),
        accountTransition(compositeSnapshot, "create", dependencies.deployment.mimirProgramId, 720,
          "create ready Composite root snapshot", "composite-snapshot-v1"),
        tickerTransition(context, tickerPda, dependencies),
        ...rootFundingSpecs(finalAssemblies.length * 7 + 3),
      ];
      return { instructions, specs, transientAddresses: finalAssemblies.flatMap(({ assembly }) => assembly.transientAddresses),
        rentSpecs: finalAssemblies.flatMap(({ assembly }) => assembly.transientAddresses.length ? assembly.proposalSpecs : []),
        identities: [args.identity, ...finalAssemblies.map(({ assembly }) => assembly.identity)], target: finalTarget };
    }
  } else if (candidate.stepId === "composite:configure") {
    const instructions = finalActivationInstructions;
    const specs = [
      ...identityTransitionSpecs(dependencies, agent, args.identity.asset),
      accountTransition(displayNameMetadata, "create", dependencies.deployment.agentRegistryProgramId, 332,
        "create immutable identity display name", "identity-display-name-v1"),
      accountTransition(encoded.configAddress, "create", dependencies.deployment.mimirProgramId, 656,
        "create immutable-identity composite feed", "composite-feed-v1"),
      accountTransition(feeVault, "create", dependencies.deployment.mimirProgramId, 160, "create composite fee vault"),
      accountTransition(collateralLock, "create", dependencies.deployment.mimirProgramId, 160, "create composite collateral lock", "mimir-exact-layout-v1"),
      tickerTransition(context, tickerPda, dependencies),
      ...rootFundingSpecs(3),
    ];
    return { instructions, specs, transientAddresses: [], identities: [args.identity], target: finalTarget };
  } else if (isCompositeReadinessStep(candidate.stepId)) {
    const instructions = [...(stagedPrefixReadiness ? await buildPrefixRefreshes(forFundingEstimate) : []), ...readinessPrefixInstructions];
    const specs = [...(stagedPrefixReadiness ? prefixReadinessSpecs : []), ...readinessPrefixSpecs];
    if (instructions.length === 0 || specs.length === 0) {
      betaError("CREATION_CONTEXT_REQUIRED", "existing readiness receipt requires its finalized poststate");
    }
    return { instructions, specs, transientAddresses: [], identities: [], target: finalTarget };
  } else if (candidate.stepId.startsWith("composite:classic-activate:")) {
    const componentIndex = Number(candidate.stepId.slice(-1));
    const assembly = prefixAssemblies.find((entry) => entry.componentIndex === componentIndex)?.assembly ??
      betaError("PROGRAM_ABI_MISMATCH", "Classic activation component missing");
    tickerTransition(context, assembly.tickerPda, dependencies);
    return { instructions: assembly.instructions, specs: assembly.specs, transientAddresses: assembly.transientAddresses,
      ...(assembly.transientAddresses.length ? { rentSpecs: assembly.proposalSpecs } : {}),
      identities: [assembly.identity], target: targets.get(candidate.stepId)! };
  } else betaError("PROGRAM_ABI_MISMATCH", "unknown composite beta step");
  };
  const selectedStep = await selectCompositeStep(step);
  const { instructions, specs, transientAddresses, target } = selectedStep;
  let collateralRequired = 0n; let oneCharRequired = 0;
  for (const candidate of steps.slice(step.ordinal)) {
    if (isCompositeReadinessStep(candidate.stepId)) continue;
    const tickers = candidate.stepId === "composite:configure" ? [args.ticker]
      : candidate.stepId === "composite:activate"
      ? stagedConfiguration ? [] : [...finalAssemblies.map(({ assembly }) => assembly.ticker), args.ticker]
      : [prefixAssemblies.find(({ componentIndex }) =>
          candidate.stepId === `composite:classic-activate:${componentIndex}`)?.assembly.ticker ??
        betaError("PROGRAM_ABI_MISMATCH", "remaining Classic activation component missing")];
    for (const ticker of tickers) {
      if (isOneCharTicker(ticker)) oneCharRequired += 1;
      const tariff = computeMimirBetaTickerTariff(context.admin.collateralAmountRaw, ticker);
      if (collateralRequired > U64_MAX - tariff) betaError("INVALID_ARGUMENT", "remaining activation tariffs overflow u64");
      collateralRequired += tariff;
    }
  }
  if (oneCharRequired > 0) requireOneCharAllowance(context, oneCharRequired);
  if (args.allowCollateralFunding && (context.collateralAccount?.amount ?? 0n) < collateralRequired) {
    const fundingCosts = args.estimateFundingCosts && collateralRequired > 0n
      ? await (async () => {
        const remaining = steps.slice(step.ordinal);
        const selections = await Promise.all(remaining.map((candidate) => selectCompositeStep(candidate, true)));
        const activationDue = (remaining.some(({ stepId }) => stepId === "composite:configure") ||
          !stagedConfiguration && remaining.some(({ stepId }) => stepId === "composite:activate"))
          ? componentActivationAccounts.reduce((total, entry) => total + (entry.owner === args.authority ? 0n : COMPOSITE_ACTIVATION_OWNER_FEE_LAMPORTS), 0n) +
            (context.admin.feeTreasury === args.authority ? 0n :
              COMPOSITE_ACTIVATION_TREASURY_FEE_LAMPORTS * BigInt(componentActivationAccounts.length) + COMPOSITE_ACTIVATION_CREATION_FEE_LAMPORTS)
          : 0n;
        const refreshDue = remaining.some(({ stepId }) => stepId === "composite:activate")
          ? context.admin.compositeRefreshFeeLamports : 0n;
        return estimateFundingCosts({ dependencies, authority: args.authority, minContextSlot: activationContextSlot,
          steps: selections, identities: selections.flatMap(({ identities: selected }) => selected ?? []),
          ...(context.collateralAccount === null ? { externallyCreatedCollateralAccount: args.creatorCollateralTokenAccount } : {}),
          protocolFeeLamports: activationDue + refreshDue });
      })()
      : undefined;
    throwCollateralFundingRequired({ context, authority: args.authority, tokenAccount: args.creatorCollateralTokenAccount,
      draftHash: draft.draftHash, requiredAmountRaw: collateralRequired, ...(fundingCosts ? { fundingCosts } : {}),
      ...(selectedPools ? { selectedPools } : {}) });
  }
  if (!args.allowCollateralFunding && (context.collateralAccount?.amount ?? 0n) < collateralRequired) {
    betaError("SIMULATION_FAILED", "creator balance cannot cover activation burns for all remaining feeds", args.creatorCollateralTokenAccount);
  }
  const next = await prepareReview({ dependencies, contextSlot: activationContextSlot, draftHash: draft.draftHash, plan, step, instructions, specs,
    transientAddresses, target,
    ...(step.stepId === "composite:activate" ? { compositeFee: { feeVault, collateralLock,
      treasury: context.admin.feeTreasury, total: context.admin.compositeRefreshFeeLamports,
      ownerShareBps: context.admin.compositeOwnerShareBps } } : {}),
    ...(step.stepId === "composite:configure" || step.stepId === "composite:activate" && !stagedConfiguration
      ? { compositeActivationFee: { treasury: context.admin.feeTreasury,
        owners: componentActivationAccounts.map(({ owner }) => owner),
        assets: componentActivationAccounts.map(({ asset, owner }) => ({ address: asset, owner })) } } : {}) });
  assertRetryReviewBinding({ action: reconciliation.action, receipts: args.receipts ?? [], next });
  const reviewedPlan = { ...plan, steps: plan.steps.map((candidate) => candidate.stepId === next.step.stepId ? next.step : candidate) };
  return attachRecoveryProvenance(preparedBase({ draft, selectedPools, plan: reviewedPlan, reconciliation, next }));
}
