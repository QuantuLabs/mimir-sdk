import { getAddressDecoder, getAddressEncoder, isOffCurveAddress, type Address } from '@solana/kit';
import { quoteTxV1Fee } from './txv1-fee.js';
import { decodeV1ClassicFeed, decodeV1CompositeFeed, decodeV1Descriptor } from '../v1/decoders.js';
import { deriveMimirV1ClassicFeedId, deriveMimirV1CompositeFeedId, findMimirV1AdminConfigPda, findMimirV1AssociatedTokenAddress, findMimirV1ChildSnapshotSourceConfig, findMimirV1ClassicFeedPda, findMimirV1CompositePda, findMimirV1FreeClassicVariant, findMimirV1GenerationCounterPda, findMimirV1OneCharAllowancePda, findMimirV1RegistryPda, findMimirV1SourceConfigAddress, findMimirV1TickerClaimPda, findMimirV1TreasuryPda, computeMimirV1CompositeActivationFeeLamports, computeMimirV1TickerTariff, buildMimirV1FusedClassicRefreshInstruction, buildMimirV1FusedCompositeRefreshInstruction, mimirV1CompositeRefreshFeeCap, mimirV1PointChild , MIMIR_V1_ATA_PROGRAM_ID} from '../v1/build.js';
import { findMimirV1SolFeedPda, planMimirV1CompositeCreationFromFeeds, mimirV1CompositeParamRows, mimirV1CompositeShape, mimirV1SnapshotChildren } from '../v1/composite.js';
import { prepareMimirV1ClassicCreation } from '../v1/definition.js';
import * as V1Layout from '../v1/layout/index.js';
import { mimirV1RefreshComputeUnitLimit } from '../v1/cost.js';
import { mimirV1Mode7ChildOverLimit, mimirV1Mode7ChildRefusal, MIMIR_V1_MODE7_DEFAULT_MAX_COMPONENT_CONFIDENCE_BPS, MIMIR_V1_MODE7_DEFAULT_MAX_COMPONENT_DISPERSION_BPS,
  MIMIR_V1_MODE7_DEFAULT_MAX_COMPONENT_SNAPSHOT_AGE_SLOTS } from '../v1/mode7.js';
import { authenticateMimirBetaReviewedStep, createDraftHash, type MimirBetaProvenObservation, type MimirBetaPreparedCreation, type MimirBetaStageReceipt } from '../beta/review.js';
import { canonicalizeMimirBetaCompositeComponents } from '../beta/abi.js';
import { compileMimirBetaTransactionV1, MIMIR_BETA_TRANSACTION_V1_MAX_ACCOUNTS, MIMIR_BETA_TRANSACTION_V1_MAX_BYTES } from '../beta/transactionV1.js';
import { measureMimirV1Transaction, MimirV1CreationTooLargeError } from '../v1/tx.js';
import { mimirV1SplitRefusal, type MimirV1SplitRow } from '../beta/classicExecution.js';
import { decodeMimirBetaAdminContext, decodeMimirBetaRegistryContext, decodeMimirBetaSplTokenAccount } from '../beta/context.js';
import { FinalizedRpcReader, type MimirBetaReconciliationRpc } from '../beta/rpc.js';
import { betaError, MimirBetaCollateralRequiredError, MimirBetaError, MimirBetaSimulationError, mimirBetaSimulationFailure, MimirBetaExpiryFinalizingError } from '../beta/errors.js';
import { mimirV1ClassicQuietStatus, mimirV1OrcaDecimalsMismatch } from '../v1/consumer.js';
import { mimirAgeSlots, mimirAutoCompositePolicy, mimirMeasureSlotMs } from '../beta/params.js';
import { isMimirClassicIntervalRecipe } from '../beta/live.js';
import { buildMimirBetaComputeUnitLimitInstruction as mimirComputeUnitLimitInstruction } from '../beta/liveAbi.js';
import { observeMimirBetaReceipt, observeMimirBetaReceiptChain } from '../beta/reconciliation.js';
import { type MimirBetaCompositeJourneyNextV1, type MimirBetaCompositeJourneyOperationId, type MimirBetaPreparedCompositeJourney, type PrepareCompositeFeedArgs, type PrepareCompositeFeedJourneyArgs, type PrepareSimpleFeedArgs } from '../beta/creation.js';
import { MIMIR_ONE_CHAR_ALLOWANCE_LEN } from '../beta/oneChar.js';
import type { MimirBetaAccount, MimirBetaInstruction } from '../beta/types.js';
import { prepareReview } from './review.js';
import { CompositeExistsError, ReviewIntentChangedError, UnpriceableFeedError } from './errors.js';
import { MimirError, retryOfProgramCode } from '../easy/error.js';
import { MIMIR_COND } from '../liveness.js';
import { SolCreationContext, type MimirBetaFundingCosts } from './creation-context.js';
import { decodeMimirBrowserSourceRingV1 as decodeSourceObservationRingV1Header } from '../internal/nativeMonoRefreshCore.js';
import { CREATE_COMPUTE_UNIT_LIMIT, classicLiveGap, liveGapRefusal, mediaMemoInstruction, medianX64, readPoolPrices, RENT_SYSVAR, rentExemptLamports,
  resolveV1Owner, toleranceLine, toleranceOf, venueLabel, rowLabel, conditionWords, conditionedRowWords, shortAddress, stampCond } from './helpers.js';
import { decodeMimirBetaTicker } from '../beta/abi.js';
import { MIMIR_PARAM_BOUNDS } from '../beta/params.js';
import { MIMIR_BETA_SYSTEM_PROGRAM_ID } from '../beta/deployment.js';
import { MIMIR_ERROR_NAMES } from '../errorNames.js';
import { encodeMimirFusedRefreshData, MIMIR_INSTRUCTIONS_SYSVAR_ID } from '../beta/compositeExecution.js';
import type { mimirV1RowVectors } from '../v1/refresh.js';

type Review = Parameters<typeof prepareReview>[0];
type RowVectors = (rows: Parameters<typeof mimirV1RowVectors>[1], memberships: Parameters<typeof mimirV1RowVectors>[2],
  opts: NonNullable<Parameters<typeof mimirV1RowVectors>[3]>) => ReturnType<typeof mimirV1RowVectors>;
/** `rowVectors`: the refresh account vectors of rows (the caller's web3.js `mimirV1RowVectors`); `rpcUrl` keys the per-session caches. */
export type V1CreationDependencies = Review['dependencies'] & Readonly<{ rpcUrl?: string; rowVectors?: RowVectors; onSlotMs?: (ms: number) => void;
  isTransportError?: (error: unknown) => boolean;
  /** Simulation only: `payer` pays each first-price simulation's fee and lends `lamports` to its authority, which may hold no SOL yet. */
  simulation?: Readonly<{ payer: Address; lamports: bigint }> }>;
const decodeV1Ticker = (bytes: Uint8Array) => { try { return bytes.some(Boolean) ? decodeMimirBetaTicker(bytes) : null; } catch { return null; } };
type Spec = Review['specs'][number];
/** Owned by one user preparation call, discarded on return; never persisted or shared between journeys. */
export type V1ClassicRefreshReads = Map<string, Awaited<ReturnType<typeof mimirV1RowVectors>>>;
type SlotRpc = { getSlot(c: object): { send(): Promise<bigint | number> } };

const NO_IDENTITY = '11111111111111111111111111111111' as Address;
const SOL_MINT = 'So11111111111111111111111111111111111111112' as Address;
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' as Address;
const TICKER_CLAIM_LEN = V1Layout.TICKER_CLAIM_ACCOUNT_LEN, COUNTER_LEN = V1Layout.GENERATION_COUNTER_LEN, TOKEN_ACCOUNT_LEN = 165, MINT_LEN = 82;

const programOf = (deps: V1CreationDependencies) => deps.deployment.mimirProgramId;

/** The admin frame the shown creation cost was priced with; CREATE_COMPOSITE signs its revision and tariff. */
export type V1PricedAdmin = Readonly<{ configRevision: bigint; collateralAmountRaw: bigint; tickerTierTenths: readonly [number, number, number, number] }>;
/** One observation fence per unpaid journey, including reads made inside the SDK. No new reads. */
async function fundingFrame(deps: V1CreationDependencies, enabled: boolean, context = new SolCreationContext()) {
  if (!enabled) return undefined;
  const [admin] = await findMimirV1AdminConfigPda(programOf(deps));
  let adminTerms: Awaited<ReturnType<typeof decodeMimirBetaAdminContext>> | undefined;
  const rpc = context.rpc(deps.rpc, async (key, args, response) => {
    const index = key === 'getMultipleAccounts' ? (args[0] as Address[]).indexOf(admin) : key === 'getAccountInfo' && args[0] === admin ? 0 : -1;
    if (index < 0) return;
    const account = key === 'getMultipleAccounts' ? response.value[index] : response.value;
    const encoded = account?.data?.[0];
    context.select('admin-bytes', encoded);
    if (typeof encoded === 'string') {
      adminTerms = await decodeMimirBetaAdminContext(admin, Uint8Array.from(atob(encoded), c => c.charCodeAt(0)));
      context.admin(adminTerms);
    }
  });
  return { dependencies: { ...deps, rpc }, context, get slot() { return context.slot; }, get admin() { return adminTerms!; },
    get creditValidThroughSlot() { return context.creditValidThroughSlot; }, assert: () => context.assertTerms(),
    retain: (check: (slot: bigint) => boolean, endpoint?: bigint, diagnostic?: () => Record<string, unknown>) => context.retain(check, endpoint, diagnostic),
    assertFinalTerms: () => context.assertTerms() };
}
const contextOf = (args: object) => (args as { fundingContext?: SolCreationContext }).fundingContext;
type FundingFrame = Awaited<ReturnType<typeof fundingFrame>>;

const tokenOf = (deps: V1CreationDependencies) => (deps.deployment as { tokenProgramId?: Address }).tokenProgramId
  ?? 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' as Address;

/** The one CREATE_* step: target + ticker claim + generation counter created/written, COLA burnt from the payer ATA by the last core ix, or the one-char allowance spent. */
function createSpecs(deps: V1CreationDependencies, a: Readonly<{ target: Address; targetLen: number | null; tickerClaim: Address; counter: Address;
  colaMint: Address; ata: Address; authority: Address; amountRaw: bigint; decimals: number; burnIndex: number; oneChar?: Address }>): Spec[] {
  const program = programOf(deps), token = tokenOf(deps);
  const head: Spec[] = [
    { kind: 'account', address: a.target, transition: 'create', ownerAfter: program, dataLengthAfter: a.targetLen, description: 'create the V1 feed account' },
    { kind: 'account', address: a.tickerClaim, transition: 'create', ownerAfter: program, dataLengthAfter: TICKER_CLAIM_LEN, description: 'claim the ticker' },
    { kind: 'account', address: a.counter, transition: 'write', ownerAfter: program, dataLengthAfter: COUNTER_LEN, description: 'advance the generation counter' }];
  if (a.oneChar) return [...head, { kind: 'account', address: a.oneChar, transition: 'write', ownerAfter: program, dataLengthAfter: MIMIR_ONE_CHAR_ALLOWANCE_LEN,
    description: 'consume one-character ticker allowance', codec: 'one-char-allowance-v1' }];
  return [...head,
    { kind: 'account', address: a.ata, transition: 'write', ownerAfter: token, dataLengthAfter: TOKEN_ACCOUNT_LEN, description: 'debit the exact collateral amount from the creator token account' },
    { kind: 'account', address: a.colaMint, transition: 'write', ownerAfter: token, dataLengthAfter: MINT_LEN, description: 'decrease the exact collateral mint supply' },
    { kind: 'spl-token-burn-checked', address: a.ata, tokenProgram: token, mint: a.colaMint, authority: a.authority, amountRaw: a.amountRaw,
      decimals: a.decimals, outerInstructionIndex: a.burnIndex, description: 'burn configured creation collateral with SPL Token BurnChecked' }
  ];
}

async function reviewed(deps: V1CreationDependencies, a: Readonly<{ kind: 'classic' | 'composite'; authority: Address; feedId: Address; feed: Address;
  ticker: string; displayName: string | null; variant?: number; coherence?: FundingFrame; contextSlot?: bigint; core: readonly MimirBetaInstruction[]; specs: Spec[]; draft: object;
  selectedPools: MimirBetaPreparedCreation['selectedPools']; landed?: string; landedSlot?: bigint; firstPriceCost?: FirstPriceCost;
  funding?: Pick<PrepareSimpleFeedArgs, 'authority' | 'creatorCollateralTokenAccount' | 'allowCollateralFunding' | 'estimateFundingCosts' | 'fullCollateralPurchase'>; protocolFeeLamports?: bigint; definition?: (data: Uint8Array) => boolean; memo?: string; gate?: () => Promise<Gated | void>; tolerance?: string }>): Promise<MimirBetaPreparedCreation> {
  const { canonicalDraftJson, draftHash } = await createDraftHash(a.draft);
  const stepId = a.kind === 'classic' ? 'classic:activate' as const : 'composite:activate' as const;
  const step = { stepId, stage: 'mimir-create' as const, ordinal: 0, prerequisiteStepIds: [], requiredSigners: [a.authority], expectedWrites: [] };
  const target = { kind: a.kind, feedId: a.feedId, feed: a.feed, identityAsset: NO_IDENTITY, ticker: a.ticker, displayName: a.displayName, displayNameInstruction: null };
  const plan = { schema: 'mimir-beta-unsigned-plan' as const, version: 1 as const, kind: a.kind, draftHash, cluster: deps.deployment.cluster,
    programId: programOf(deps), authority: a.authority, feedId: a.feedId, feed: a.feed, identityAsset: NO_IDENTITY, ticker: a.ticker,
    displayName: a.displayName, steps: [step], ...(a.variant === undefined ? {} : { variant: a.variant }) };
  const observed = BigInt(await (deps.rpc as unknown as SlotRpc).getSlot({ commitment: 'confirmed' }).send());
  const contextSlot = a.contextSlot !== undefined && a.contextSlot > observed ? a.contextSlot : observed;
  const base = { schema: 'mimir-beta-prepared-creation' as const, version: 1 as const, canonicalDraftJson, draftHash, selectedPools: a.selectedPools,
    feedId: a.feedId, ...(a.variant === undefined ? {} : { resolvedVariant: a.variant }) };
  const landed = a.landed ? (await new FinalizedRpcReader(deps.rpc as never, 'confirmed').accounts([a.feed], a.landedSlot)).value[0] : undefined;
  if (a.landed && landed?.owner === programOf(deps)) {
    if (a.definition && !a.definition(landed.data)) throw new Error(DEFINITION_CHANGED);
    return { ...base, plan, next: null, reconciliation: { steps: [{ stepId, state: 'finalized', finalizedSignature: a.landed, observedSlot: contextSlot }],
      action: 'complete', nextStepId: null, observedSlot: contextSlot } };
  }
  if (a.landedSlot !== undefined) throw new Error(DEFINITION_CHANGED);
  const gated = await a.gate?.(), unchecked = gated?.unchecked ? { unchecked: gated.unchecked } : {};
  const first = gated?.instruction ? { instruction: gated.instruction, rows: gated.rows! } : undefined;
  if (a.funding) await requireFunding(deps, a.funding, { draftHash, feedId: a.feedId, resolvedVariant: a.variant, ...a.firstPriceCost,
    selectedPools: a.selectedPools ?? undefined, ...unchecked, ...(first ? {} : { splitFirstPrice: true }) }, [{ core: a.core, specs: a.specs, protocolFeeLamports: a.protocolFeeLamports ?? 0n }], contextSlot, a.coherence, a.tolerance);
  const review = (memo?: string, merged?: FirstPrice) => prepareReview({ dependencies: deps, contextSlot, strictSimulation: true, draftHash, plan, step, instructions: a.core,
    specs: a.specs, target, ...(memo ? { callerPrefix: { instructions: [mediaMemoInstruction(memo)], maxAuthorityDebitLamports: 0n } } : {}),
    ...(merged ? { firstPrice: { instructions: [merged.instruction] }, refreshRows: merged.rows } : {}) });
  const today = () => review(a.memo).catch((error: unknown) => {
    if (!a.memo || !(error instanceof MimirBetaError && ['TRANSACTION_TOO_LARGE', 'CREATION_TOO_LARGE', 'CALLER_PREFIX_REFUSED'].includes(error.code))) throw error;
    return review();
  });
  // CREATE + first price in one transaction, all or nothing: too large or out of compute is today's 2-transaction path, memo rule included.
  const next = first ? await review(a.memo, first).catch((error: unknown) => {
    if (error instanceof MimirBetaError && ['TRANSACTION_TOO_LARGE', 'CREATION_TOO_LARGE', 'CALLER_PREFIX_REFUSED'].includes(error.code)) return today();
    if (error instanceof MimirBetaSimulationError && error.logs.some((log) => /exceeded CUs meter|Computational budget exceeded/.test(log))) return today();
    if (error instanceof MimirBetaSimulationError && error.instructionIndex === (a.memo ? 1 : 0) + a.core.length) {
      throw new UnpriceableFeedError(`${a.ticker}: its first price fails (${programWords(error)}). Choose other pools. Nothing was sent.`, { cause: error, ...programRetry(error.customCode) });
    }
    throw error;
  }) : await today();
  a.coherence?.context.observe(next.review.simulation.contextSlot);
  return { ...base, ...a.firstPriceCost, ...unchecked, plan: { ...plan, steps: [next.step] }, next,
    reconciliation: { steps: [{ stepId, state: 'reviewable', finalizedSignature: null, observedSlot: null }], action: 'review-next-step',
      nextStepId: stepId, observedSlot: next.review.simulation.contextSlot }, ...(a.tolerance ? { tolerance: a.tolerance } : {}) };
}

/** The created feed's first tag 89 / 87, built from the definition, and the row count its compute reserve covers. */
type FirstPrice = Readonly<{ instruction: MimirBetaInstruction; rows: number }>;
/** A first-price gate's outcome: the refresh to merge into CREATE, if any, `split` when the pair exceeds one transaction, and why no simulation gave a verdict, when none did. */
type Gated = Partial<FirstPrice> & Readonly<{ unchecked?: string; split?: true }>;
type FirstPriceCost = Readonly<{ maxRefreshFeeLamports: bigint; refreshRows: number }>;

type FundingStep = Readonly<{ core: readonly MimirBetaInstruction[]; specs: readonly Spec[]; protocolFeeLamports: bigint }>;

/** Price the remaining V1 packets without simulating an unfunded burn. The purchase owns missing-ATA rent. */
async function fundingCosts(deps: V1CreationDependencies, authority: Address, steps: readonly FundingStep[], minSlot: bigint, coherence?: FundingFrame): Promise<MimirBetaFundingCosts> {
  const reader = new FinalizedRpcReader(deps.rpc as never, 'confirmed');
  const sizes = new Map<Address, number>();
  for (const { specs } of steps) for (const spec of specs) if (spec.kind === 'account' && typeof spec.dataLengthAfter === 'number'
    && spec.ownerAfter === programOf(deps)) sizes.set(spec.address, Math.max(sizes.get(spec.address) ?? 0, spec.dataLengthAfter));
  const addresses = [...sizes.keys()];
  const read = await reader.accounts([RENT_SYSVAR, ...addresses], minSlot);
  const rent = read.value[0]?.data;
  if (!rent) throw new Error('Rent sysvar is unavailable');
  let accountRentLamports = 0n;
  addresses.forEach((address, i) => {
    const due = rentExemptLamports(rent, sizes.get(address)!) - (read.value[i + 1]?.lamports ?? 0n);
    if (due > 0n) accountRentLamports += due;
  });
  coherence?.context.select('rent-sysvar', [...rent]);
  const credited = new Map(addresses.map(address => [address, coherence?.context.rentCredit(address) ?? 0n]));
  let currentReserve: bigint | undefined;
  coherence?.retain(() => {
    currentReserve = undefined;
    const currentRent = coherence.context.account(RENT_SYSVAR)?.data;
    if (!currentRent) return false;
    currentReserve = addresses.reduce((sum, address) => {
      const due = rentExemptLamports(currentRent, sizes.get(address)!) - (coherence.context.account(address)?.lamports ?? 0n);
      return sum + (due > 0n ? due : 0n) + coherence.context.rentCredit(address) - credited.get(address)!;
    }, 0n);
    return currentReserve === accountRentLamports;
  }, undefined, () => ({ check: 'account-rent', expectedRent: accountRentLamports, currentRent: currentReserve,
    settledCredits: addresses.map(address => ({ address, selectedCredit: credited.get(address), currentCredit: coherence!.context.rentCredit(address) })) }));
  const rpc = deps.rpc;
  const block = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send() as { value: { blockhash: string; lastValidBlockHeight: bigint } };
  let networkFeeLamports = 0n, observedSlot = read.slot;
  for (const step of steps) {
    const tx = await compileMimirBetaTransactionV1({ feePayer: authority, recentBlockhash: block.value.blockhash,
      lastValidBlockHeight: BigInt(block.value.lastValidBlockHeight), instructions: [mimirComputeUnitLimitInstruction(CREATE_COMPUTE_UNIT_LIMIT), ...step.core] });
    if (!rpc.getFeeForMessage) throw new Error('Creation fee estimation is unavailable');
    const fee = await quoteTxV1Fee(rpc as never, tx, { commitment: 'confirmed' });
    if (fee.value === null || BigInt(fee.value) < 0n || BigInt(fee.context.slot) < read.slot) throw new Error('Creation fee estimate is unavailable or stale');
    networkFeeLamports += BigInt(fee.value);
    observedSlot = BigInt(fee.context.slot) > observedSlot ? BigInt(fee.context.slot) : observedSlot;
  }
  const protocolFeeLamports = steps.reduce((sum, step) => sum + step.protocolFeeLamports, 0n);
  return { observedSlot, identityLamports: 0n, accountRentLamports, networkFeeLamports, protocolFeeLamports,
    totalLamports: accountRentLamports + networkFeeLamports + protocolFeeLamports };
}

async function requireFunding(deps: V1CreationDependencies, args: Pick<PrepareSimpleFeedArgs, 'authority' | 'creatorCollateralTokenAccount' |
  'allowCollateralFunding' | 'estimateFundingCosts' | 'fullCollateralPurchase'>,
  facts: Pick<ConstructorParameters<typeof MimirBetaCollateralRequiredError>[0], 'draftHash' | 'feedId' | 'resolvedVariant' | 'selectedPools' | 'compositeJourney' | 'maxRefreshFeeLamports' | 'refreshRows' | 'unchecked' | 'splitFirstPrice'>,
  steps: readonly FundingStep[], minSlot: bigint, coherence: FundingFrame, tolerance?: string): Promise<MimirBetaFundingCosts | null> {
  if (!args.allowCollateralFunding) return null;
  coherence?.assert();
  const burns = steps.flatMap((s) => s.specs.filter((s) => s.kind === 'spl-token-burn-checked'));
  const burn = burns[0]!;
  if (burns.some((b) => b.address !== burn.address || b.mint !== burn.mint || b.authority !== args.authority
    || b.tokenProgram !== tokenOf(deps) || b.decimals !== burn.decimals)) {
    throw new ReviewIntentChangedError('Collateral binding changed; prepare a new review before purchasing collateral');
  }
  const requiredAmountRaw = burns.reduce((sum, burn) => sum + burn.amountRaw, 0n);
  if (!requiredAmountRaw) {
    const costs = args.estimateFundingCosts && facts.compositeJourney ? await fundingCosts(deps, args.authority, steps, minSlot, coherence) : null;
    coherence?.assertFinalTerms();
    return costs;
  }
  if (args.creatorCollateralTokenAccount && args.creatorCollateralTokenAccount !== burn.address) throw new Error('V1 collateral account differs from the creator ATA');
  const read = await new FinalizedRpcReader(deps.rpc as never, 'confirmed').accounts([burn.address], minSlot);
  const account = read.value[0];
  const token = account ? decodeMimirBetaSplTokenAccount(account, tokenOf(deps)) : null;
  if (token && (token.mint !== burn.mint || token.owner !== args.authority)) throw new Error('V1 collateral account mint or authority differs');
  const balanceRaw = token?.amount ?? 0n;
  const needsPurchase = args.fullCollateralPurchase || balanceRaw < requiredAmountRaw;
  let costs = args.estimateFundingCosts && (needsPurchase || facts.compositeJourney) ? await fundingCosts(deps, args.authority, steps, read.slot, coherence) : null;
  // FINAL-BOUNDARY: recompute retained tariffs, burns and slot-dependent fees at the last observed bank.
  coherence?.assertFinalTerms();
  if (costs && coherence) {
    costs = { ...costs, observedSlot: coherence.slot, ...(coherence.creditValidThroughSlot === undefined ? {} : { creditValidThroughSlot: coherence.creditValidThroughSlot }) };
  }
  if (coherence) {
    coherence.context.select('burn:' + facts.draftHash, [burn.address, burn.mint, burn.authority, burn.tokenProgram, burn.decimals, requiredAmountRaw + (facts.compositeJourney ? coherence.context.paidBurn() : 0n)]);
    if (costs) coherence.context.costs(costs);
  }
  if (needsPurchase) {
    const error = new MimirBetaCollateralRequiredError({
    ...facts, authority: args.authority, mint: burn.mint, tokenAccount: burn.address, decimals: burn.decimals, requiredAmountRaw, balanceRaw,
    shortfallRaw: args.fullCollateralPurchase ? requiredAmountRaw : requiredAmountRaw - balanceRaw, accountMissing: !account,
    observedSlot: read.slot, ...(costs ? { fundingCosts: costs } : {}) });
    if (tolerance) (args as { onTolerance?: (line: string) => void }).onTolerance?.(tolerance);
    throw error;
  }
  return costs;
}

export const v1GenerationCounter = async (programId: Address) => (await findMimirV1GenerationCounterPda(programId))[0];
type ReadAccount = Readonly<{ owner: Address; lamports: bigint; data: Uint8Array }> | null | undefined;
/** Accounts a SOL creation estimate reads with the payer: WSOL ATA, generation counter, `feeds`, optional admin config, and registry. */
export const v1CreationAccounts = async (programId: Address, wsolAta: Address, feeds: readonly Address[], admin = true) =>
  [wsolAta, await v1GenerationCounter(programId), ...feeds, ...(admin ? [(await findMimirV1AdminConfigPda(programId))[0]] : []),
    (await findMimirV1RegistryPda(programId))[0]];

/** Decodes `v1CreationAccounts` as preparation does: SOL feed converter rows, each existing component's shape, live owner and F2 credit at `slot`. */
export async function v1CreationFacts(read: (addresses: Address[]) => Promise<readonly ReadAccount[]>, args: Readonly<{ programId: Address;
  mplCore: Address; authority: Address; feeds: readonly Address[]; accounts: readonly (MimirBetaAccount | null)[]; slot: bigint; admin?: Readonly<{ compositeRefreshFeeLamports: bigint }> }>) {
  const [wsol, counter, ...feedAccounts] = args.accounts;
  const adminAccount = args.admin ? undefined : feedAccounts[args.feeds.length];
  if (!args.admin && (!adminAccount || adminAccount.executable || adminAccount.owner !== args.programId ||
      adminAccount.address !== (await findMimirV1AdminConfigPda(args.programId))[0])) throw new Error('Mimir admin evidence is invalid');
  const registry = feedAccounts[args.feeds.length + (args.admin ? 0 : 1)];
  if (!registry || registry.executable || registry.owner !== args.programId ||
      registry.address !== (await findMimirV1RegistryPda(args.programId))[0]) throw new Error('Mimir registry evidence is invalid');
  const { classicRefreshFeeLamports } = await decodeMimirBetaRegistryContext(registry.address, registry.data);
  const admin = args.admin ?? await decodeMimirBetaAdminContext(adminAccount!.address, adminAccount!.data);
  const feeds = args.feeds.flatMap((address, i) => feedAccounts[i]?.owner === args.programId ? [{ address, feed: decodeV1ClassicFeed(feedAccounts[i]!.data, address) }] : []);
  const assets = [...new Set(feeds.flatMap(({ feed }) => feed.owner.identityAsset ? [feed.owner.identityAsset] : []))];
  const assetAccounts = assets.length ? await read(assets) : [];
  const shape = (row: ReturnType<typeof decodeV1ClassicFeed>['rows'][number], i: number, feed: ReturnType<typeof decodeV1ClassicFeed>) =>
    ({ derived: feed.memberships[i]!.derived, width: feed.memberships[i]!.bindingWidth, moduleLen: row.descriptor.moduleLen });
  return { wsolMissing: !wsol, counterLamports: counter?.lamports ?? 0n, classicRefreshFeeLamports, refreshFeeLamports: admin.compositeRefreshFeeLamports,
    feeds: Object.fromEntries(feeds.map(({ address, feed }) => {
      const asset = feed.owner.identityAsset ? assetAccounts[assets.indexOf(feed.owner.identityAsset)] ?? null : null;
      const live = resolveV1Owner({ creator: feed.owner.creator!, identityAsset: feed.owner.identityAsset } as Parameters<typeof resolveV1Owner>[0], asset, args.mplCore);
      const credit = feed.header.f2Credit === V1Layout.F2_CREDIT_AVAILABLE && feed.owner.creator === args.authority
        && args.slot >= feed.owner.createdSlot && args.slot - feed.owner.createdSlot <= BigInt(V1Layout.F2_WINDOW_SLOTS);
      return [address, { rows: feed.rows.map((row, i) => shape(row, i, feed)), component: feed.rows[0]?.descriptor,
        ownerPaid: live.state !== 'ownerless' && live.owner !== args.authority, redirected: live.state === 'ownerless', credit,
        owner: live.state === 'ownerless' ? null : live.owner }];
    })) };
}
const pricedOf = (args: object) => (args as { pricedAdmin?: V1PricedAdmin }).pricedAdmin;
const landedOf = (args: object) => (args as { receipts?: readonly { signature: string }[] }).receipts?.at(-1)?.signature;
const landedSlotOf = (args: object) => {
  const a = args as { landedSlot?: bigint; observations?: readonly MimirBetaProvenObservation[] };
  const observed = a.observations?.slice().reverse().find(o => o.signature === landedOf(args) && o.state === 'finalized');
  return a.landedSlot ?? (observed?.state === 'finalized' ? observed.observedSlot : undefined);
};
const DEFINITION_CHANGED = 'The landed V1 feed does not carry the signed definition';
const addressOf = (bytes: Uint8Array) => getAddressDecoder().decode(bytes);

/** The signed CREATE_COMPOSITE definition, decoded from the landed account: id, creator, exponent and every canonical component quantity. */
export const v1CompositeDefinition = (feed: Address, signed: Readonly<{ feedId: Address; creator: Address; priceExponent: number;
  components: readonly Readonly<{ feedId: Address; quantityX64: string }>[] }>) => (data: Uint8Array) => {
  const { config } = decodeV1CompositeFeed(data, feed);
  return addressOf(config.feedId) === signed.feedId && config.creator === signed.creator && config.priceExponent === signed.priceExponent &&
    config.components.length === signed.components.length && config.components.every((c, i) =>
      addressOf(c.feedId) === signed.components[i]!.feedId && c.quantityX64.toString() === signed.components[i]!.quantityX64);
};

const pct = (bps: number) => `${(bps / 100).toFixed(2).replace(/\.?0+$/, '')}%`;
const ringOf = (ring: Uint8Array) => { try { return decodeSourceObservationRingV1Header(ring); } catch { return null; } };

let slotMeasure: Readonly<{ key: string; at: number; ms: Promise<number> }> | undefined;
let lastSlotMs: Readonly<{ key: string; ms: number }> | undefined;
/** Performance samples, else the Clock; a node with neither reuses the last measurement. */
async function measureSlotMs(deps: V1CreationDependencies, key: string): Promise<number> {
  try {
    const ms = await mimirMeasureSlotMs(deps.rpc as never);
    lastSlotMs = { key, ms };
    deps.onSlotMs?.(ms);
    return ms;
  } catch (error) {
    if (!(error instanceof MimirBetaError && error.code === 'CREATION_CONTEXT_REQUIRED')) throw error;
    if (lastSlotMs?.key === key) return lastSlotMs.ms;
    throw new MimirError('RPC', `this RPC cannot measure the slot duration: ${error.message.replace(/^[A-Z_]+:/, '')}`, 'later', { cause: error,
      hint: 'Retry in a minute, or pass an RPC that answers getRecentPerformanceSamples with recent samples.' });
  }
}
/** One slot-time measurement per session and cluster, reused by every creation step for 10 minutes. */
function sessionSlotMs(deps: V1CreationDependencies) {
  const key = `${deps.deployment.cluster}|${deps.rpcUrl ?? ''}`;
  if (slotMeasure?.key !== key || Date.now() - slotMeasure.at > 600_000) {
    const ms = measureSlotMs(deps, key);
    slotMeasure = { key, at: Date.now(), ms };
    ms.catch(() => { if (slotMeasure?.ms === ms) slotMeasure = undefined; });
  }
  return slotMeasure.ms;
}

/** CREATE_CLASSIC draft: the s3 preparer with the SDK auto policy (measured slot, observed price, live gap), core instructions and transition specs. */
export { toleranceOf, toleranceLine, classicLiveGap, liveGapRefusal };

export async function draftV1Classic(deps: V1CreationDependencies, args: PrepareSimpleFeedArgs, coherence?: FundingFrame) {
  coherence ??= await fundingFrame(deps, !!args.allowCollateralFunding || !!contextOf(args), contextOf(args));
  deps = coherence?.dependencies ?? deps;
  const maxDispersion = MIMIR_PARAM_BOUNDS.classic.maxDispersionBps[1];
  const solFeed = args.quoteMint === SOL_MINT ? args.solConversionSourceConfig : undefined;
  // Prices come from the preparer's own coherent pool read: no extra RPC call.
  let priced = false;
  const observe = async (accounts: ReadonlyMap<Address, { data: Uint8Array; owner: Address } | null>) => {
    const [registry] = await findMimirV1RegistryPda(programOf(deps));
    if (accounts.get(registry)?.owner !== programOf(deps)) betaError('ACCOUNT_OWNER_MISMATCH', 'V1 registry is missing or foreign', registry);
    const prices = await readPoolPrices(args.pools, async (xs) => xs.map((x) => accounts.get(x) ?? null));
    const gap = args.pools.length > 1 ? classicLiveGap(args.pools, prices) : undefined;
    if (gap && gap.narrowest.dispersionBps > maxDispersion) throw new UnpriceableFeedError(liveGapRefusal(args.ticker, gap.narrowest, maxDispersion));
    const observed = medianX64([...prices.values()]);
    priced = !!observed;
    return { ...(observed ? { observedPrice: Number(observed) / 2 ** 64 } : {}), ...(gap ? { observedDispersionBps: [gap.dispersionBps] } : {}) };
  };
  const slotMs = await sessionSlotMs(deps);
  const creation = (pools: typeof args.pools, recipes = args.recipes, weights = args.weights) => prepareMimirV1ClassicCreation(deps.rpc as never, { programId: programOf(deps), payer: args.authority,
    ticker: args.ticker, baseMint: args.baseMint, quoteMint: args.quoteMint, pools, policy: args.policy, variant: args.variant ?? 'new',
    auto: { slotMs, observe }, ...(recipes ? { recipes } : {}), ...(weights ? { weights } : {}), ...(args.temporalMode ? { temporalMode: args.temporalMode } : {}),
    cluster: deps.deployment.cluster === 'mainnet-beta' ? 'mainnet' : deps.deployment.cluster, ...(solFeed ? { solFeed } : {}) });
  const v1 = await creation(args.pools).catch(async (error: unknown) => {
    if (!(error instanceof MimirV1CreationTooLargeError) || args.pools.length < 2) throw error;
    let best: { i: number; bytes?: number; keys: number } | undefined;
    for (const [i] of args.pools.entries()) {
      const others = <T>(xs: readonly T[] | undefined) => xs?.filter((_, j) => j !== i);
      const size = await creation(others(args.pools)!, others(args.recipes), others(args.weights)).then((v) => v.plan.size,
        (e: unknown) => e instanceof MimirV1CreationTooLargeError ? { bytes: e.bytes, keys: e.keys } : null);
      if (size && (!best || (size.bytes ?? Infinity) < (best.bytes ?? Infinity) || ((size.bytes ?? Infinity) === (best.bytes ?? Infinity) && size.keys < best.keys))) best = { i, ...size };
    }
    if (!best) throw error;
    const pool = args.pools[best.i]!;
    throw new MimirV1CreationTooLargeError(error.bytes, error.keys, { pools: args.pools.length, pool: shortAddress(pool.pool), address: pool.pool, venue: venueLabel(pool.family),
      ...(best.bytes === undefined ? {} : { bytes: best.bytes }), keys: best.keys });
  });
  const gate = await assertV1ClassicRefreshFits(deps, args, v1, solFeed, coherence, (args as PrepareSimpleFeedArgs & { refreshFitReads?: V1ClassicRefreshReads }).refreshFitReads).catch((error: unknown) => {
    if (error instanceof MimirBetaError || deps.isTransportError?.(error) || error instanceof UnpriceableFeedError) throw error;
    throw new MimirBetaError('PLAN_STALE', error instanceof Error ? error.message : String(error));
  });
  const core = v1.plan.instructions;
  const [[tickerClaim], [counter], [ata], oneChar] = await Promise.all([findMimirV1TickerClaimPda(programOf(deps), args.ticker),
    findMimirV1GenerationCounterPda(programOf(deps)), findMimirV1AssociatedTokenAddress(args.authority, colaMintOf(core)),
    args.ticker.length === 1 ? findMimirV1OneCharAllowancePda(programOf(deps), args.authority) : undefined]);
  const decimals = await mintDecimals(deps, colaMintOf(core));
  const specs = createSpecs(deps, { target: v1.feed, targetLen: v1.exactLen, tickerClaim, counter, colaMint: colaMintOf(core), ata,
    authority: args.authority, amountRaw: v1.colaAmountRaw, decimals, burnIndex: core.length - 1, oneChar: oneChar?.[0] });
  coherence?.context.select('burn:' + v1.feed, [ata, colaMintOf(core), args.authority, decimals, v1.colaAmountRaw]);
  coherence?.retain(() => v1.colaAmountRaw === computeMimirV1TickerTariff(coherence.admin.collateralAmountRaw, args.ticker, coherence.admin.tickerTierTenths)
    && coherence.context.account(colaMintOf(core))?.data[44] === decimals);
  const draft = { schema: 'mimir-v1-classic-draft', programId: programOf(deps), authority: args.authority, ticker: args.ticker, feedId: v1.feedId,
    variant: v1.definition.variant, pools: args.pools.map((pool) => pool.pool), solFeed: solFeed ?? null };
  return { v1, core, specs, draft, coherence, contextSlot: coherence?.slot, gate, priced };
}

type V1Creation = Omit<Awaited<ReturnType<typeof prepareMimirV1ClassicCreation>>, 'row'>;

/** The minimal first tag89 (no optional DLMM neighbours) must compile, and CREATE + that first refresh, simulated in one unsigned transaction, must publish a Fresh price. */
async function assertV1ClassicRefreshFits(deps: V1CreationDependencies, args: PrepareSimpleFeedArgs,
  v1: Awaited<ReturnType<typeof prepareMimirV1ClassicCreation>>, solFeed: Address | undefined, coherence?: FundingFrame, reads?: V1ClassicRefreshReads) {
  const { instruction, rows, vectors } = await firstRefresh(deps, args.authority, v1, args.pools, solFeed, coherence, reads);
  const instructions = [mimirComputeUnitLimitInstruction(mimirV1RefreshComputeUnitLimit(rows)), instruction];
  await compileMimirBetaTransactionV1({ feePayer: args.authority, recentBlockhash: NO_IDENTITY, lastValidBlockHeight: 0n, instructions }).catch((e: unknown) => {
    const size = measureMimirV1Transaction(args.authority, instructions);
    if ((e as { code?: unknown })?.code !== 'TRANSACTION_TOO_LARGE' || size.fits) throw e;
    const own = args.pools.map((_, i) => new Set((vectors[i] ?? []).filter((k) => !vectors.some((v, j) => j !== i && v.includes(k)))).size), top = own.indexOf(Math.max(...own));
    const pool = args.pools[top]!, need = `${size.bytes === undefined ? '' : `${size.bytes} bytes and `}${size.keys} accounts`;
    betaError('TRANSACTION_TOO_LARGE', `${args.ticker}: its first price needs ${need}; a transaction allows ${MIMIR_BETA_TRANSACTION_V1_MAX_BYTES} bytes and ${MIMIR_BETA_TRANSACTION_V1_MAX_ACCOUNTS
    } accounts. Remove the ${venueLabel(pool.family)} pool ${shortAddress(pool.pool)} first (${own[top]} accounts of its own).`, undefined, { size: sizeOf(size), pools: [pool.pool] });
  });
  const interval = args.recipes?.some((recipe) => isMimirClassicIntervalRecipe(recipe)) ?? false;
  return Object.assign(async (): Promise<Gated> => {
    const lend: Lend = { mint: colaMintOf(v1.plan.instructions), amountRaw: args.ticker.length === 1 ? 0n : v1.colaAmountRaw };
    let split = false;
    const unchecked = await assertFirstPriceFresh(deps, args, v1, instruction, rows, lend, () => { split = true; return assertSplitFirstPriceFresh(deps, args, v1, solFeed, lend, coherence, reads); });
    return { ...(interval || split ? {} : { instruction, rows }), ...(unchecked ? { unchecked } : {}) };
  }, { refresh: instruction });
}

/** The first tag89 of `v1` (no optional DLMM neighbours), from its definition and live vectors, and its row count (converter rows included). */
async function firstRefresh(deps: V1CreationDependencies, authority: Address, v1: V1Creation, pools: PrepareSimpleFeedArgs['pools'],
  solFeed: Address | undefined, coherence?: FundingFrame, reads?: V1ClassicRefreshReads) {
  if (!deps.rowVectors) throw new Error('Price refresh is not available');
  const decoded = projectedClassic({ v1 } as Awaited<ReturnType<typeof draftV1Classic>>, authority, 0n);
  // The creation builder already authenticated this account through the same planning frame.
  const retainedSol = solFeed ? coherence?.context.account(solFeed) : undefined;
  const solAccount = retainedSol === undefined && solFeed
    ? (await new FinalizedRpcReader(deps.rpc as never, 'confirmed').accounts([solFeed])).value[0] : retainedSol;
  if (solFeed && !solAccount) throw new Error('Price refresh is not available');
  const sol = solFeed && solAccount ? decodeV1ClassicFeed(solAccount.data, solFeed) : null;
  const rows = [...decoded.rows, ...(sol?.rows ?? [])];
  const memberships = [...decoded.memberships.map((m, i) => ({ ...m, bindingVariant: pools[i]?.creation.bindingVariant === 'routeable' ? 1 : 0 })),
    ...(sol?.memberships ?? [])];
  // A newer planning slot must authenticate new vectors, even within the same user action.
  reads = coherence ? reads : undefined;
  const key = JSON.stringify([coherence?.slot, deps.rpcUrl, deps.deployment.cluster,
    rows.map(({ descriptor, source }) => [descriptor, source]), memberships], (_key, value) => typeof value === 'bigint' ? value.toString() : value);
  let sourceAccounts = reads?.get(key);
  if (!sourceAccounts) {
    sourceAccounts = await deps.rowVectors(rows as never, memberships as never, { dlmmOptionalNeighbours: false,
      cluster: deps.deployment.cluster === 'mainnet-beta' ? 'mainnet' : deps.deployment.cluster, commitment: 'confirmed' });
    reads?.set(key, sourceAccounts);
  }
  const [registry] = await findMimirV1RegistryPda(programOf(deps));
  const instruction = buildMimirV1FusedClassicRefreshInstruction({ programId: programOf(deps), feed: v1.feed, registry,
    wireFormat: v1.classicRefreshFeeLamports === 0 ? 'legacy' : 'capped',
    decoded: { rows: decoded.rows, converter: sol ? { rows: sol.rows } : null } as never, sourceAccounts,
    request: { feedId: decoded.feedId, declaredMaxSnapshotAge: v1.policy.maxSnapshotAgeSlots, previousSnapshotRevision: 0n, nextSnapshotRevision: 1n, componentCount: v1.n,
      sourceSetRevision: 1n, planHash: v1.planHash, converterSourceCount: sol?.rows.length ?? 0, feedConfigRevision: 1n, ringNewestSlots: rows.map(() => 0n),
      maxRefreshFeeLamports: BigInt(v1.classicRefreshFeeLamports), maxReuseAgeSlots: 0 },
    ...(v1.classicRefreshFeeLamports > 0 ? { feePayer: authority } : {}) });
  return { instruction, rows: rows.length, vectors: sourceAccounts as readonly (readonly Address[])[] };
}

type SimulationRpc = { simulateTransaction(wire: string, config: object): { send(): Promise<{ value: { err: unknown; logs?: unknown; accounts?: readonly ({ data: readonly string[] } | null)[] | null } }> } };

/** A failed Mimir instruction in words: its rejection or program error name; the numbers stay in the error's cause. */
const programWords = (why: Readonly<{ rejection: string | null; customCode: number | null; errorKind?: string | null }>) =>
  why.rejection ?? (why.customCode === null ? why.errorKind ?? 'an error' : MIMIR_ERROR_NAMES[why.customCode] ?? 'a program error');
const json = (x: unknown) => JSON.stringify(x, (_k, v) => typeof v === 'bigint' ? String(v) : v);
/** A program error that passes (its program-code retry is not `never`) as `UnpriceableFeedError` options. */
const programRetry = (code: number | null) => { const retry = code === null ? 'never' : retryOfProgramCode(code); return retry === 'never' ? {} : { retry }; };

/** The COLA a CREATE burns, lent to its authority in the first-price simulation only; `held` keeps what it lacks and who could lend it, or why none. */
type Lend = { readonly mint: Address; readonly amountRaw: bigint; held?: Promise<Holders | string> };
type Holders = Readonly<{ ata: Address; need: bigint; holders: readonly Readonly<{ address: Address; owner: Address; decimals: number }>[] }>;
type LendRpc = { getTokenLargestAccounts(mint: Address, c: object): { send(): Promise<{ value: readonly Readonly<{ address: Address; decimals: number }>[] }> };
  getMultipleAccounts(xs: readonly Address[], c: object): { send(): Promise<{ value: readonly (Readonly<{ owner: Address; executable: boolean; data: readonly string[] }> | null)[] }> } };
const LEND_COMPUTE_UNITS = 40_000, LEND_TRIES = 3, FUND_COMPUTE_UNITS = 1_000;
/** The no-verdict reason of a payer without SOL: its plan is re-made once the payer is funded, or with `simulation` (the session route). */
export const PAYER_WITHOUT_SOL = 'its payer has no SOL to simulate it';
const systemTransfer = (from: Address, to: Address, lamports: bigint): MimirBetaInstruction => {
  const data = new Uint8Array(12);
  data[0] = 2; new DataView(data.buffer).setBigUint64(4, lamports, true);
  return { programAddress: MIMIR_BETA_SYSTEM_PROGRAM_ID, accounts: [{ address: from, isSigner: true, isWritable: true }, { address: to, isSigner: false, isWritable: true }], data };
};

/**
 * The initialized, unfrozen accounts among the mint's largest that hold what the authority lacks, each owned by a plain wallet: an existing,
 * system-owned, non-executable account on the curve (no multisig, no program account, no PDA). Why none, in words.
 */
async function colaHolders(deps: V1CreationDependencies, authority: Address, lend: Lend): Promise<Holders | string> {
  const token = tokenOf(deps);
  try {
    const rpc = deps.rpc as unknown as LendRpc, [ata] = await findMimirV1AssociatedTokenAddress(authority, lend.mint);
    const largest = (await rpc.getTokenLargestAccounts(lend.mint, { commitment: 'confirmed' }).send()).value;
    const read = (await rpc.getMultipleAccounts([ata, ...largest.map((x) => x.address)], { commitment: 'confirmed', encoding: 'base64' }).send()).value;
    const spl = (i: number, address: Address) => {
      const a = read[i];
      try { return a ? decodeMimirBetaSplTokenAccount({ address, owner: a.owner, executable: a.executable, data: Uint8Array.from(atob(a.data[0]!), (c) => c.charCodeAt(0)) } as never, token) : null; } catch { return null; }
    };
    const need = lend.amountRaw - (spl(0, ata)?.amount ?? 0n);
    if (need <= 0n) return 'its CREATE fails with the COLA its authority already holds';
    const holding = largest.flatMap((x, i) => { const t = spl(i + 1, x.address);
      return x.address !== ata && t?.mint === lend.mint && t.amount >= need ? [{ address: x.address, owner: t.owner, decimals: x.decimals }] : []; });
    const owners = [...new Set(holding.map((h) => h.owner))];
    const wallets = owners.length ? (await rpc.getMultipleAccounts(owners, { commitment: 'confirmed', encoding: 'base64' }).send()).value : [];
    const wallet = new Set(owners.filter((o, i) => wallets[i]?.owner === MIMIR_BETA_SYSTEM_PROGRAM_ID && !wallets[i]!.executable && !isOffCurveAddress(o)));
    return { ata, need, holders: holding.filter((h) => wallet.has(h.owner)) };
  } catch (error) {
    if (error instanceof ReviewIntentChangedError) throw error;
    return `the COLA holders could not be read (${error instanceof Error ? error.message : String(error)})`;
  }
}

/**
 * Simulation only, never signed or sent: the authority's canonical COLA account created (idempotent) and credited with the amount it lacks
 * by an SPL TransferChecked from a holder (`colaHolders`) whose account and owner the transaction does not use, its owner the transfer
 * authority; up to `LEND_TRIES` holders, in order. Why none, in words.
 */
async function lending(deps: V1CreationDependencies, authority: Address, lend: Lend, used: readonly MimirBetaInstruction[]): Promise<readonly (readonly MimirBetaInstruction[])[] | string> {
  const held = await (lend.held ??= colaHolders(deps, authority, lend));
  if (typeof held === 'string') return held;
  const taken = new Set<Address>([authority, held.ata, ...used.flatMap((ix) => ix.accounts.map((a) => a.address))]);
  const free = held.holders.filter((h) => !taken.has(h.address) && !taken.has(h.owner)).slice(0, LEND_TRIES);
  if (!free.length) return 'no COLA account could lend the tariff to its simulation';
  const token = tokenOf(deps), meta = (address: Address, isSigner = false, isWritable = false) => ({ address, isSigner, isWritable });
  return free.map((h) => {
    const data = new Uint8Array(10);
    data[0] = 12; new DataView(data.buffer).setBigUint64(1, held.need, true); data[9] = h.decimals;
    return [{ programAddress: MIMIR_V1_ATA_PROGRAM_ID, accounts: [meta(authority, true, true), meta(held.ata, false, true), meta(authority), meta(lend.mint),
      meta(MIMIR_BETA_SYSTEM_PROGRAM_ID), meta(token)], data: Uint8Array.of(1) },
      { programAddress: token, accounts: [meta(h.address, false, true), meta(lend.mint), meta(held.ata, false, true), meta(h.owner, true)], data }];
  });
}

/**
 * CREATE + its first refresh in one unsigned simulation (one RPC call); returns the post-state of `target`. With `deps.simulation`, its
 * payer pays the fee and first sends the lamports to the authority. When CREATE fails before the refresh and `lend` burns COLA, the
 * simulation runs again with that COLA lent (`lending`), from the next holder while the loan itself fails. No verdict gives `unchecked`
 * (why, in words); a pair out of compute for one transaction gives `'split'`, and so does one too large, except with SOL or COLA lent (`unchecked`).
 */
async function simulateFirstPrice(deps: V1CreationDependencies, ticker: string, authority: Address, core: readonly MimirBetaInstruction[],
  refresh: MimirBetaInstruction, rowCount: number, target: Address, lend?: Lend): Promise<Uint8Array | 'split' | Readonly<{ unchecked: string }>> {
  const lender = deps.simulation && deps.simulation.payer !== authority ? deps.simulation : undefined;
  const funding = lender ? [systemTransfer(lender.payer, authority, lender.lamports)] : [];
  const compile = (feePayer: Address, instructions: readonly MimirBetaInstruction[]) => compileMimirBetaTransactionV1({ feePayer, recentBlockhash: NO_IDENTITY, lastValidBlockHeight: 0n, instructions })
    .catch((error: unknown) => { if (error instanceof MimirBetaError && error.code === 'TRANSACTION_TOO_LARGE') return null; throw error; });
  const run = async (pre: readonly MimirBetaInstruction[]) => {
    const units = CREATE_COMPUTE_UNIT_LIMIT + mimirV1RefreshComputeUnitLimit(rowCount) + (pre.length ? LEND_COMPUTE_UNITS : 0) + (lender ? FUND_COMPUTE_UNITS : 0);
    const cu = mimirComputeUnitLimitInstruction(Math.min(1_400_000, units)), tx = await compile(lender?.payer ?? authority, [cu, ...funding, ...pre, ...core, refresh]);
    if (!tx && lender && !pre.length && await compile(authority, [cu, ...core, refresh])) return { unchecked: `with its fee paid by ${lender.payer}, its simulation is too large` };
    if (!tx) return pre.length ? { unchecked: 'with COLA lent, its simulation is too large', loan: true } : 'split' as const;
    const { value } = await (deps.rpc as unknown as SimulationRpc).simulateTransaction(btoa(String.fromCharCode(...tx.serializedTransaction)), { commitment: 'confirmed',
      encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, accounts: { encoding: 'base64', addresses: [target] } }).send();
    const failed = (value.err as { InstructionError?: readonly [unknown, unknown] } | null)?.InstructionError;
    if (value.err && (failed?.[1] === 'ComputationalBudgetExceeded'
      || (Array.isArray(value.logs) && value.logs.some((log) => /exceeded CUs meter|Computational budget exceeded/.test(String(log)))))) return 'split' as const;
    if (value.err) {
      const why = mimirBetaSimulationFailure(value.err, value.logs, programOf(deps), tx.instructions), at = why.instructionIndex;
      if (at === null) {
        if (/BlockhashNotFound|AccountInUse/.test(json(value.err))) throw new MimirError('PLAN_STALE', `${ticker}: its first price could not be simulated now (${json(value.err)}). Nothing was sent.`, 'now', { cause: value.err });
        return { unchecked: /AccountNotFound|InsufficientFundsForFee|InvalidAccountForFee/.test(json(value.err)) ? PAYER_WITHOUT_SOL : `its simulation fails (${json(value.err)})` };
      }
      if (at < funding.length) return { unchecked: `${lender!.payer} cannot lend ${lender!.lamports} lamports to its simulation (${json(failed![1])})` };
      if (at < funding.length + pre.length) return { unchecked: `its COLA loan fails in simulation (${json(failed![1])})`, loan: true };
      if (at !== tx.instructions.length - 1) return { unchecked: `${pre.length ? 'with COLA lent, ' : ''}its CREATE fails in simulation (${json(failed![1])})`, create: true };
      throw new UnpriceableFeedError(`${ticker}: its first price fails (${programWords(why)}). Choose other pools. Nothing was sent.`, { cause: json(value.err), ...programRetry(why.customCode) });
    }
    const data = value.accounts?.[0]?.data[0];
    return data ? Uint8Array.from(atob(data), (c) => c.charCodeAt(0)) : { unchecked: 'its simulation returned no account' };
  };
  const out = await run([]);
  if (out instanceof Uint8Array || out === 'split' || !('create' in out) || !lend?.amountRaw || !core.length) return out;
  const loans = await lending(deps, authority, lend, [...funding, ...core, refresh]);
  if (typeof loans === 'string') return { unchecked: `${out.unchecked}; ${loans}` };
  let why = '';
  for (const pre of loans) {
    const lent = await run(pre);
    if (lent instanceof Uint8Array || lent === 'split') return lent;
    if (!('loan' in lent)) return lent;
    why = lent.unchecked;
  }
  return { unchecked: `${out.unchecked}; ${why}` };
}

/**
 * C5: the Classic's first price must be Fresh (status 0, a snapshot slot and a non-zero mantissa); otherwise each row and limit is named.
 * Rows that each price but do not publish together are named by the split check's cross-row rule when it names one.
 */
async function assertFirstPriceFresh(deps: V1CreationDependencies, args: PrepareSimpleFeedArgs, v1: V1Creation,
  refresh: MimirBetaInstruction, rowCount: number, lend: Lend, split: () => Promise<string | undefined>): Promise<string | undefined> {
  const memo = (args as PrepareSimpleFeedArgs & { mediaMemoSha?: string }).mediaMemoSha;
  const bytes = await simulateFirstPrice(deps, args.ticker, args.authority, [...memo ? [mediaMemoInstruction(memo)] : [], ...v1.plan.instructions], refresh, rowCount, v1.feed, lend);
  if (bytes === 'split') return split();
  if (!(bytes instanceof Uint8Array)) return `${args.ticker}: ${bytes.unchecked}`;
  const no = notFresh(decodeV1ClassicFeed(bytes, v1.feed), args.ticker, v1.policy, (row) => `${args.ticker} · ${rowLabel(row)}`);
  if (!no) return;
  if (no.together) await split().catch((e: unknown) => { if (e instanceof UnpriceableFeedError && !e.retry) throw e; });
  throw new UnpriceableFeedError(`${no.words}. Choose other pools. Nothing was sent.`, { cause: no.detail });
}

/**
 * Why a simulated Classic first price is not Fresh, in words: each row over its confidence limit, the dispersion, else each conditioned row; null
 * when Fresh. `together`: none of these named, its rows price alone but not together.
 */
function notFresh(feed: ReturnType<typeof decodeV1ClassicFeed>, ticker: string, policy: V1Creation['policy'], name: (row: ClassicRow) => string) {
  const p = feed.prefix;
  if (p[V1Layout.OFFSET_STATUS] === 0 && u64(p, V1Layout.OFFSET_SNAPSHOT_SLOT) > 0n && u64(p, V1Layout.OFFSET_PRICE_MANTISSA) > 0n) return null;
  const named = feed.rows.flatMap((row) => {
    const ring = ringOf(row.ring);
    return ring && ring.lastConfidenceBps > policy.maxConfidenceBps ? [`${name(row)}: confidence ${pct(ring.lastConfidenceBps)} · limit ${pct(policy.maxConfidenceBps)}`] : [];
  });
  const dispersion = u16(p, V1Layout.OFFSET_DISPERSION_BPS);
  if (dispersion > policy.maxDispersionBps) named.push(`${ticker}: pools ${pct(dispersion)} from their median · limit ${pct(policy.maxDispersionBps)}`);
  const why = classicNoPrice(feed, name), together = !named.length && why.together;
  return { words: named.length ? named.join('; ') : together ? `${ticker}: ${NOT_TOGETHER}`
    : why.rows.join('; ') || `${ticker}: its first price would not be fresh${why.conditions ? ` (${conditionWords(why.conditions)})` : ''}`,
    detail: why.detail, together };
}

/**
 * A split creation (CREATE and its first price too large or too costly for one transaction): each row alone, the CREATE of a one-row
 * definition (same descriptor, recipe, floors and policy caps) + its first refresh, must price; then the program's cross-row rule
 * (`mimirV1SplitRefusal`) over those prices. A quorum feed (`minSources` below n) and a CREATE that fails alone give no verdict.
 */
async function assertSplitFirstPriceFresh(deps: V1CreationDependencies, args: PrepareSimpleFeedArgs, v1: Awaited<ReturnType<typeof prepareMimirV1ClassicCreation>>,
  solFeed: Address | undefined, lend: Lend, coherence?: FundingFrame, reads?: V1ClassicRefreshReads): Promise<string | undefined> {
  if ((v1.policy.minSources ?? v1.n) < v1.n) return `${args.ticker}: a quorum feed too large for one simulation is checked only when its first price is sent`;
  const who = (i: number) => `${args.ticker} · ${venueLabel(args.pools[i]!.family)} pool ${shortAddress(args.pools[i]!.pool)}`;
  const rows: MimirV1SplitRow[] = [], refused: { words: string; detail: string }[] = [], unchecked: string[] = [], failures: unknown[] = [];
  for (const [i, pool] of args.pools.entries()) {
    let one: Awaited<ReturnType<typeof v1.row>>, bytes: Awaited<ReturnType<typeof simulateFirstPrice>>;
    try {
      one = await v1.row(i);
      const refresh = await firstRefresh(deps, args.authority, one, [pool], solFeed, coherence, reads);
      bytes = await simulateFirstPrice(deps, who(i), args.authority, one.plan.instructions, refresh.instruction, refresh.rows, one.feed, lend);
    } catch (error) {
      if (error instanceof UnpriceableFeedError && !error.retry) refused.push({ words: refusalWords(error), detail: String(error.cause ?? '') });
      else failures.push(deps.isTransportError?.(error) ? new MimirError('RPC', `${who(i)}: its first price could not be simulated (the RPC failed). Nothing was sent.`, 'later', { cause: error }) : error);
      continue;
    }
    if (!(bytes instanceof Uint8Array)) { unchecked.push(`${who(i)}: ${bytes === 'split' ? 'too large to simulate alone' : bytes.unchecked}`); continue; }
    const feed = decodeV1ClassicFeed(bytes, one.feed), no = notFresh(feed, who(i), one.policy, () => who(i));
    if (no) { refused.push(no); continue; }
    const p = feed.prefix, ring = ringOf(feed.rows[0]!.ring), image = v1.definition.rows[i]!;
    if (!ring) { unchecked.push(`${who(i)}: its price ring is not readable`); continue; }
    const mode = image.descriptor[V1Layout.D_MODE]!, kind = [0, 1, 6].includes(mode) ? 0 : mode === 4 ? 9 : mode === 5 ? 10 : 1;
    const price = u128(p, V1Layout.OFFSET_PRICE_X64);
    rows.push({ weightBps: u16(image.sourceImage, V1Layout.SRC_OFFSET_MAX_SOURCE_WEIGHT_BPS), group: u16(image.sourceImage, V1Layout.SRC_OFFSET_ROUTE_CORRELATION_GROUP),
      kind, priceX64: price, lowerX64: u128(p, V1Layout.OFFSET_PRICE_LOWER_X64), upperX64: u128(p, V1Layout.OFFSET_PRICE_UPPER_X64),
      confidenceBps: kind === 10 ? Number((10_000n + price - 1n) / price) : ring.completedMaxConfidenceBps,
      lossFloor: ring.completedMinEconLossFloorNative, capitalFloor: ring.completedMinCapitalRequiredFloorNative, pointOnly: ring.pointOnly === true,
      support: kind === 0 || kind === 10 ? null : [u32(p, V1Layout.OFFSET_LB_PUBLICATION_SLOT), u32(p, V1Layout.OFFSET_LB_PUBLICATION_SLOT + 4)] });
  }
  if (refused.length) {
    throw new UnpriceableFeedError(`${refused.map((r) => r.words).join('; ')}. Choose other pools. Nothing was sent.`, { cause: refused.map((r) => r.detail).join('; ') });
  }
  if (failures.length) throw failures[0];
  if (unchecked.length) return unchecked.join('; ');
  const no = mimirV1SplitRefusal(rows, v1.policy.maxDispersionBps, v1.policy.maxConfidenceBps);
  if (!no) return;
  throw new UnpriceableFeedError(`${no.rule === 'dispersion' ? `${who(no.row)}: ${pct(no.valueBps)} from the pools' median · limit ${pct(no.limitBps)}`
    : no.rule === 'weight' ? `${args.ticker}: its bounded, sampled or current-point pools hold ${pct(no.valueBps)} of its weight; Mimir publishes a mixed feed only above 50%`
    : no.rule === 'support' ? `${args.ticker}: its pools' price windows overlap ${no.seconds}s; Mimir needs 120s (retry in a few minutes)`
    : no.rule === 'bounds' ? `${args.ticker}: its pools' price bounds do not contain their median`
    : `${args.ticker}: its pools' bounds give a confidence of ${pct(no.valueBps)} · limit ${pct(no.limitBps)}`}. Choose other pools. Nothing was sent.`, { cause: JSON.stringify(no) });
}

const u16 = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint16(at, true);
const u64 = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset, b.byteLength).getBigUint64(at, true);
const u32 = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(at, true);
const u128 = (b: Uint8Array, at: number) => u64(b, at) | u64(b, at + 8) << 64n;
type ClassicRow = ReturnType<typeof decodeV1ClassicFeed>['rows'][number];
const NOT_TOGETHER = "its pools price alone but not together within Mimir's limits";
/** A Degraded Classic's conditioned rows in words. `together`: not ready over rows that are each clean, ready and not sampled, so no row is named. */
const classicNoPrice = (f: ReturnType<typeof decodeV1ClassicFeed>, name: (row: ClassicRow) => string = rowLabel) => {
  const p = f.prefix, degraded = p[V1Layout.OFFSET_STATUS] === 1, conditions = degraded ? u16(p, V1Layout.OFFSET_LB_CONDITIONS) : 0, marked = degraded ? p[V1Layout.OFFSET_LB_SOURCES]! : 0;
  const together = f.rows.length > 1 && (conditions & MIMIR_COND.NOT_READY) !== 0 && f.rows.every((row) =>
    row.descriptor.mode !== V1Layout.MODE_SAMPLED_INTERVAL && stampCond(row.ring) === 0 && ((ringOf(row.ring)?.windowFlags ?? 0) & 1) !== 0);
  return { rows: together ? [] : conditionedRowWords(f.rows, marked, conditions, (i) => name(f.rows[i]!)), conditions, together,
    detail: `status ${p[V1Layout.OFFSET_STATUS]}, conditions ${conditions}, conditioned rows ${marked}` };
};
type Named = Readonly<{ who: string; address?: Address }>;
/**
 * Why an index holds no fresh price, once each: each row it marks (its pool's conditions, its confidence or spread above the index's
 * limits, else the snapshot's conditions) and its SOL conversion (bit 7: its conditions, confidence or dispersion), with their addresses.
 * `converter`: the SOL feed the index converts through, by default the one its account names.
 */
const compositeNoPrice = (c: ReturnType<typeof decodeV1CompositeFeed>, row: (i: number) => Named, converter: Named | null = c.converter && (() => {
  const address = getAddressDecoder().decode(c.converter.snapshot.subarray(V1Layout.PREFIX_SELF_ADDRESS, V1Layout.PREFIX_SELF_ADDRESS + 32));
  return { who: decodeV1Ticker(c.converter.definition.ticker) ?? address, address };
})()) => {
  const s = c.snapshot, k = c.config, rows: string[] = [], components: Address[] = [];
  const mark = ({ who, address }: Named, cond: number, [confidence, spread]: readonly [string, string], confidenceBps = 0, spreadBps = 0) => {
    const why = [...cond ? [conditionWords(cond)] : [],
      ...confidenceBps > k.maxComponentConfidenceBps ? [`${confidence} ${pct(confidenceBps)} · limit ${pct(k.maxComponentConfidenceBps)}`] : [],
      ...spreadBps > k.maxComponentDispersionBps ? [`${spread} ${pct(spreadBps)} · limit ${pct(k.maxComponentDispersionBps)}`] : []];
    rows.push(...(why.length ? why : [conditionWords(s.conditions)]).map((w) => `${who}: ${w}`));
    if (address && !components.includes(address)) components.push(address);
  };
  c.rows.forEach((r, i) => {
    if (s.conditionedRows >> i & 1) mark(row(i), stampCond(r.ring), ['pool confidence', 'pool spread'], ringOf(r.ring)?.lastConfidenceBps, ringOf(r.ring)?.lastSpreadBps);
  });
  const snapshot = c.converter?.snapshot;
  if (s.conditionedRows & 0x80 && converter) mark({ ...converter, who: `${converter.who} (SOL conversion)` }, c.converter?.rows.reduce((m, r) => m | stampCond(r.ring), 0) ?? 0,
    ['confidence', 'dispersion'], snapshot && u16(snapshot, V1Layout.OFFSET_CONFIDENCE_BPS), snapshot && u16(snapshot, V1Layout.OFFSET_DISPERSION_BPS));
  return { rows, components, conditions: s.conditions,
    detail: `status ${s.status}, price state ${s.priceState}, conditions ${s.conditions}, conditioned rows ${s.conditionedRows}` };
};
/**
 * Why a simulated feed or index account holds no fresh price: its conditioned rows (venue and pool, or component) in words; `detail` holds the
 * numbers. An index names its `components` (by feed id) and SOL conversion, with their addresses in `components`.
 */
export function noPriceWords(data: Uint8Array, address: Address, components: readonly Readonly<{ feed: string; feedId: string; ticker: string }>[] = []):
  Readonly<{ words: string; detail: string; components?: Address[] }> | null {
  let why: Readonly<{ rows: string[]; conditions: number; detail: string; components?: Address[]; together?: boolean }>;
  try { why = classicNoPrice(decodeV1ClassicFeed(data, address)); } catch {
    try {
      const c = decodeV1CompositeFeed(data, address);
      why = compositeNoPrice(c, (i) => {
        const k = components.find((x) => x.feedId === getAddressDecoder().decode(c.config.components[i]!.feedId));
        return k ? { who: k.ticker, address: k.feed as Address } : { who: `component ${i + 1}` };
      });
    } catch { return null; }
  }
  return { words: why.rows.join('; ') || (why.together ? NOT_TOGETHER : conditionWords(why.conditions)), detail: why.detail,
    ...why.components?.length ? { components: why.components } : {} };
}

/** A mode-7 child's tag 89 as `prepareMimirV1ClassicRefresh` publishes it (no reuse), from its decoded account and live vectors. */
async function childRefresh(deps: V1CreationDependencies, f: ReturnType<typeof decodeV1ClassicFeed>, registry: Address, feeLamports: number, payer: Address) {
  const cap = (image: Uint8Array) => u16(image, V1Layout.CFG_OFFSET_MAX_CONFIDENCE_BPS), image = f.definition.feedImage;
  const rows = [...f.rows.map((r) => ({ ...r, maxConfidenceBps: cap(image) })),
    ...(f.converter?.rows ?? []).map((r) => ({ ...r, maxConfidenceBps: cap(f.converter!.definition.feedImage) }))];
  const sourceAccounts = await deps.rowVectors!(rows as never, f.memberships as never,
    { cluster: deps.deployment.cluster === 'mainnet-beta' ? 'mainnet' : deps.deployment.cluster, commitment: 'confirmed' });
  const previous = u64(f.prefix, V1Layout.OFFSET_SNAPSHOT_REVISION);
  return buildMimirV1FusedClassicRefreshInstruction({ programId: programOf(deps), feed: f.selfAddress, registry, wireFormat: feeLamports === 0 ? 'legacy' : 'capped',
    decoded: f as never, sourceAccounts,
    request: { feedId: f.feedId, declaredMaxSnapshotAge: u16(image, V1Layout.CFG_OFFSET_MAX_SNAPSHOT_AGE_SLOTS), previousSnapshotRevision: previous, nextSnapshotRevision: previous + 1n,
      componentCount: f.header.n, sourceSetRevision: f.header.sourceSetRevision, converterSourceCount: f.header.s, feedConfigRevision: u64(image, V1Layout.CFG_OFFSET_FEED_CONFIG_REVISION),
      planHash: Uint8Array.from(f.definition.planImage.subarray(V1Layout.PLAN_OFFSET_PLAN_HASH, V1Layout.PLAN_OFFSET_PLAN_HASH + 32)),
      ringNewestSlots: rows.map((r) => u64(r.ring, 64)), maxRefreshFeeLamports: BigInt(feeLamports), maxReuseAgeSlots: 0 },
    ...(feeLamports > 0 ? { feePayer: payer } : {}) });
}

/** A refusal's words without its closing advice, to join several. */
const refusalWords = (error: UnpriceableFeedError) => error.message.replace(/\. Choose other \w+\. Nothing was sent\.$/, '');
type Limits = Readonly<{ maxComponentConfidenceBps: number; maxComponentDispersionBps: number }>;
type Verdict = Readonly<{ component: Address; refused?: string; cause?: string; unchecked?: string }>;

/**
 * One existing component's own refresh, simulated. `embedded`: the index refreshes the row itself under its own limits, so the row's pool
 * must be unconditioned and priced, its confidence and spread within the index limits; the feed's own cap, converter and status do not
 * apply, and a refresh that fails, cannot be built or publishes degraded while carrying that converter leaves the row unchecked. A sampled row
 * starts empty in a new index. A non-DUAL Raydium CPMM native row with a measured window is priced as its feed publishes it, so that publication
 * (its row, not its quote) is judged as below. `snapshot` (a child read through its published price) and `converter` (the index's SOL/quote feed): the published price must be
 * fresh, and within the index limits (`mimirV1Mode7ChildOverLimit`; a converter's interval is not one of them).
 */
async function componentVerdict(deps: V1CreationDependencies, args: PrepareCompositeFeedArgs, f: ReturnType<typeof decodeV1ClassicFeed>, registry: Address,
  feeLamports: number, policy: Limits, read: 'embedded' | 'snapshot' | 'converter'): Promise<Verdict> {
  const who = decodeV1Ticker(f.definition.ticker) ?? f.selfAddress, rows = f.rows.length + (f.converter?.rows.length ?? 0), component = f.selfAddress;
  const embedded = read === 'embedded', d = f.rows[0]!.descriptor;
  const conversion = embedded && f.converter ? ` with its own SOL conversion, which ${args.ticker} does not read` : '';
  if (embedded && d.mode === V1Layout.MODE_SAMPLED_INTERVAL) {
    return { component, refused: `${who}: its pool is read as a sampled interval, which starts empty in a new index and needs at least 2 minutes of samples before a price` };
  }
  let refresh: Awaited<ReturnType<typeof childRefresh>>;
  try { refresh = await childRefresh(deps, f, registry, feeLamports, args.authority); } catch (error) {
    if (!conversion) throw error;
    return { component, unchecked: `${who}: its refresh cannot be built (${error instanceof Error ? error.message : String(error)})${conversion}` };
  }
  const bytes = await simulateFirstPrice(deps, who, args.authority, [], refresh, rows, f.selfAddress)
    .catch((error: unknown) => {
      if (!(error instanceof UnpriceableFeedError)) throw error;
      if (conversion) return { unchecked: `${refusalWords(error).replace(`${who}: `, '')}${conversion}` };
      if (!error.retry) return { refused: refusalWords(error), cause: error.cause as string | undefined };
      throw new UnpriceableFeedError(error.message, { cause: error.cause, components: [component], retry: error.retry });
    });
  if (bytes === 'split') return { component, unchecked: `${who}: its refresh is too large to simulate` };
  if (!(bytes instanceof Uint8Array)) return { component, ...'refused' in bytes ? bytes : { unchecked: `${who}: ${bytes.unchecked}` } };
  const after = decodeV1ClassicFeed(bytes, f.selfAddress), p = after.prefix;
  if (embedded) {
    const ring = ringOf(after.rows[0]!.ring), cond = stampCond(after.rows[0]!.ring);
    const named = !ring ? [`${who}: ${cond ? conditionWords(cond) : "its pool's price is not readable"}`] : [...cond ? [`${who}: ${conditionWords(cond)}`] : [], ...ring.lastPriceX64 === 0n ? [`${who}: its pool has no price`] : [],
      ...ring.lastConfidenceBps > policy.maxComponentConfidenceBps ? [`${who}: pool confidence ${pct(ring.lastConfidenceBps)} · limit ${pct(policy.maxComponentConfidenceBps)}`] : [],
      ...ring.lastSpreadBps > policy.maxComponentDispersionBps ? [`${who}: pool spread ${pct(ring.lastSpreadBps)} · limit ${pct(policy.maxComponentDispersionBps)}`] : []];
    if (named.length) return { component, refused: named.join('; '), cause: `ring conditions ${cond}` };
    if (!(d.adapterType === 2 && d.mode === V1Layout.MODE_NATIVE_BOUNDED && d.temporalKind === V1Layout.TEMPORAL_NONE && ring!.windowFlags & 2)) return { component };
  }
  if (embedded ? p[V1Layout.OFFSET_STATUS] !== 0 && p[V1Layout.OFFSET_LB_SOURCES]! & 1 : p[V1Layout.OFFSET_STATUS] !== 0 || p[V1Layout.OFFSET_QUOTE_STATUS] !== 0
    || u64(p, V1Layout.OFFSET_SNAPSHOT_SLOT) === 0n) {
    const why = classicNoPrice(after, () => who), words = why.rows.join('; ') || `${who}: its price is not fresh now`;
    return conversion ? { component, unchecked: words + conversion } : { component, refused: words, cause: `${why.detail}, quote status ${p[V1Layout.OFFSET_QUOTE_STATUS]}` };
  }
  const price = u128(p, V1Layout.OFFSET_PRICE_X64), spot = read === 'converter';
  const over = mimirV1Mode7ChildOverLimit({ priceX64: price, lowerX64: spot ? price : u128(p, V1Layout.OFFSET_PRICE_LOWER_X64), upperX64: spot ? price : u128(p, V1Layout.OFFSET_PRICE_UPPER_X64),
    confidenceBps: u16(p, V1Layout.OFFSET_CONFIDENCE_BPS), dispersionBps: u16(p, V1Layout.OFFSET_DISPERSION_BPS) }, policy);
  return over ? { component, refused: `${who}: its ${over.metric} ${over.valueBps} bps is above the index limit ${over.limitBps} bps` } : { component };
}

/**
 * Every component judged before one outcome: all refusals together (words, causes, addresses), else the first failure (an RPC error)
 * as thrown, else why some gave no verdict, in words.
 */
async function reduceVerdicts(ticker: string, checks: readonly (() => Promise<Verdict>)[]): Promise<string | undefined> {
  const verdicts: Verdict[] = [], failures: unknown[] = [];
  for (const check of checks) await check().then((v) => { verdicts.push(v); }, (error: unknown) => { failures.push(error); });
  const refused = verdicts.filter((v) => v.refused);
  if (refused.length) {
    throw new UnpriceableFeedError(`${refused.map((v) => v.refused).join('; ')}, so ${ticker} would get no first price. Choose other components. Nothing was sent.`,
      { cause: refused.flatMap((v) => v.cause ? [v.cause] : []).join('; ') || undefined, components: refused.map((v) => v.component) });
  }
  if (failures.length) throw failures[0];
  return verdicts.map((v) => v.unchecked).filter(Boolean).join('; ') || undefined;
}

/**
 * I6: CREATE_COMPOSITE + its first tag87, simulated in one unsigned transaction, must be Fresh (status, price state, conditions and
 * conditioned rows 0, a non-zero mantissa). Its rows are the children's rows: one vector read, then one simulation. Without that
 * simulation (a component still to create, a pair too large, no verdict) and in mode 7, each existing component and the index's
 * converter are judged alone (`componentVerdict`), all before one outcome.
 */
async function compositeFirstPriceGate(deps: V1CreationDependencies, args: PrepareCompositeFeedArgs, a: Readonly<{ composite: Address; feedId: Address;
  core: readonly MimirBetaInstruction[]; feeds: readonly ReturnType<typeof decodeV1ClassicFeed>[]; converter: ReturnType<typeof decodeV1ClassicFeed> | null;
  /** `projected`: a child drafted, not created yet; its price is checked once it exists. */
  children: readonly Readonly<{ feed: Address; decoded: ReturnType<typeof decodeV1ClassicFeed>; refresh?: MimirBetaInstruction; projected?: true }>[];
  admin: Awaited<ReturnType<typeof decodeMimirBetaAdminContext>>; adminConfig: Address; registry: Address; refreshFeeCap: bigint; classicRefreshFeeLamports: number;
  policy: Readonly<{ maxComponentConfidenceBps: number; maxComponentDispersionBps: number }>; lend: Lend; pending: ReadonlySet<Address> }>) {
  if (!deps.rowVectors) throw new Error('Price refresh is not available');
  const rows = a.feeds.map((f) => f.rows[0]!), converterRows = a.converter?.rows ?? [];
  const vectors = await deps.rowVectors([...rows, ...converterRows] as never, [...a.feeds.map((f) => f.memberships[0]!), ...(a.converter?.memberships ?? [])] as never,
    { ...(a.children.length ? {} : { dlmmOptionalNeighbours: false }), cluster: deps.deployment.cluster === 'mainnet-beta' ? 'mainnet' : deps.deployment.cluster, commitment: 'confirmed' });
  const parts: RefreshPart[] = [...a.feeds.map((f, i) => ({ feed: f.selfAddress, who: decodeV1Ticker(f.definition.ticker) ?? f.selfAddress, accounts: vectors[i]! })),
    ...a.children.map((c) => ({ feed: c.feed, who: decodeV1Ticker(c.decoded.definition.ticker) ?? c.feed, accounts: [c.feed] }))];
  const verdict = (f: ReturnType<typeof decodeV1ClassicFeed>, read: 'embedded' | 'snapshot' | 'converter') =>
    componentVerdict(deps, args, f, a.registry, a.classicRefreshFeeLamports, a.policy, read);
  /** The existing embedded rows, then `more`, then the index's converter: one verdict. */
  const existing = (more: readonly (() => Promise<Verdict>)[] = []) => reduceVerdicts(args.ticker, [
    ...a.feeds.flatMap((f) => a.pending.has(f.selfAddress) ? [] : [() => verdict(f, 'embedded')]), ...more, ...a.converter ? [() => verdict(a.converter!, 'converter')] : []]);
  const request = (n: number) => ({ compositeFeedId: Uint8Array.from(getAddressEncoder().encode(a.feedId)), expectedConfigRevision: 1n, previousSnapshotRevision: 0n, nextSnapshotRevision: 1n,
    componentSourceConfigRevisions: Array.from({ length: n }, () => 1n), maxRefreshFeeLamports: a.refreshFeeCap,
    componentRingNewestSlots: Array.from({ length: n }, () => 0n), converterRingNewestSlots: converterRows.map(() => 0n), maxReuseAgeSlots: 0 });
  if (a.children.length) {
    // The first price of such an index follows its children: its refresh is measured here (keys and bytes), never sent.
    const refresh = { programAddress: programOf(deps), data: encodeMimirFusedRefreshData(request(rows.length + a.children.length)),
      accounts: [{ address: args.authority, isSigner: true, isWritable: true }, ...[a.composite, a.registry, a.adminConfig, a.admin.feeTreasury, MIMIR_BETA_SYSTEM_PROGRAM_ID, ...vectors.flat(), ...a.children.map((c) => c.feed),
        ...([...rows, ...converterRows].some((r) => r.descriptor.requiresIxSysvar === 1) ? [MIMIR_INSTRUCTIONS_SYSVAR_ID] : [])].map((address) => ({ address, isSigner: false, isWritable: false }))] };
    const points = await Promise.all(a.children.filter((c) => mimirV1PointChild(c.decoded)).map(async (c) =>
      ({ feed: c.feed, who: decodeV1Ticker(c.decoded.definition.ticker) ?? c.feed, ix: c.refresh ?? await childRefresh(deps, c.decoded, a.registry, a.classicRefreshFeeLamports, args.authority) })));
    const size = points.length ? measureMimirV1Transaction(args.authority, [mimirComputeUnitLimitInstruction(1_400_000), ...points.map((p) => p.ix), refresh]) : null;
    if (size && !size.fits) {
      betaError('TRANSACTION_TOO_LARGE', `${points.map((p) => p.who).join(', ')} publish a current point, refreshed in the index's own transaction: it needs ${size.keys} accounts and ${size.bytes ?? 'over ' + MIMIR_BETA_TRANSACTION_V1_MAX_BYTES
      } bytes; a transaction allows ${MIMIR_BETA_TRANSACTION_V1_MAX_ACCOUNTS} and ${MIMIR_BETA_TRANSACTION_V1_MAX_BYTES}. Remove a component or pick feeds on fewer pools.`, undefined,
      { components: points.map((p) => p.feed), size: sizeOf(size) });
    }
    return Object.assign(async (): Promise<Gated> => {
      const unchecked = await existing(a.children.flatMap((c) => c.projected ? [] : [() => verdict(c.decoded, 'snapshot')]));
      return unchecked ? { unchecked } : {};
    }, { refresh, parts });
  }
  const refresh = buildMimirV1FusedCompositeRefreshInstruction({ programId: programOf(deps), payer: args.authority, composite: a.composite, registry: a.registry,
    adminConfig: a.adminConfig, treasury: a.admin.feeTreasury, decoded: { rows, converter: a.converter ? { rows: converterRows } : null },
    componentAccounts: vectors.slice(0, rows.length), converterAccounts: vectors.slice(rows.length),
    request: request(rows.length) });
  return Object.assign(async (): Promise<Gated> => {
    const bytes = a.pending.size ? null : await simulateFirstPrice(deps, args.ticker, args.authority, a.core, refresh, vectors.length, a.composite, a.lend);
    if (!(bytes instanceof Uint8Array)) {
      if (bytes && bytes !== 'split' && bytes.unchecked === PAYER_WITHOUT_SOL) return { unchecked: `${args.ticker}: ${bytes.unchecked}` };
      const own = !bytes ? `${args.ticker}: its own first price is simulated once its new components exist` : bytes === 'split' ? '' : `${args.ticker}: ${bytes.unchecked}`;
      const unchecked = [own, await existing()].filter(Boolean).join('; ');
      return { ...(unchecked ? { unchecked } : {}), ...(bytes === 'split' ? { split: true as const } : {}) };
    }
    const after = decodeV1CompositeFeed(bytes, a.composite), s = after.snapshot;
    if (s.status === 0 && s.priceState === 0 && s.conditions === 0 && s.conditionedRows === 0 && s.priceMantissa > 0n) return { instruction: refresh, rows: vectors.length };
    const why = compositeNoPrice(after, (i) => a.feeds[i] ? { who: decodeV1Ticker(a.feeds[i]!.definition.ticker) ?? `Component ${i + 1}`, address: a.feeds[i]!.selfAddress }
      : { who: `Component ${i + 1}` }, a.converter && { who: decodeV1Ticker(a.converter.definition.ticker) ?? a.converter.selfAddress, address: a.converter.selfAddress });
    throw new UnpriceableFeedError(`${why.rows.join('; ') || `${args.ticker}: its first price would not be fresh${why.conditions ? ` (${conditionWords(why.conditions)})` : ''}`
    }. Choose other components. Nothing was sent.`, { cause: why.detail, components: why.components });
  }, { refresh, parts });
}

/** One component's accounts in the index refresh, to name the one whose removal shrinks it most. */
type RefreshPart = Readonly<{ feed: Address; who: string; accounts: readonly Address[] }>;
const sizeOf = (s: Readonly<{ keys: number; bytes?: number }>) =>
  ({ keys: s.keys, bytes: s.bytes ?? null, maxKeys: MIMIR_BETA_TRANSACTION_V1_MAX_ACCOUNTS, maxBytes: MIMIR_BETA_TRANSACTION_V1_MAX_BYTES });

/**
 * Exact account counts, from the compiled messages, of CREATE + first price in one transaction and of the refresh alone. `split`: CREATE,
 * then the first price in its own transaction. A refresh above the limit is refused, since the index could never be priced.
 */
export async function compositeFit(deps: V1CreationDependencies, args: PrepareCompositeFeedArgs) {
  const d = await draftV1Composite(deps, args);
  const { refresh, parts } = await d.gate();
  return { ...compositeFitOf(args.authority, d.core, refresh, d.mode7, parts), limits: { maxComponentConfidenceBps: d.policy.maxComponentConfidenceBps,
    maxComponentDispersionBps: d.policy.maxComponentDispersionBps }, refreshInstruction: refresh };
}
export function compositeFitOf(payer: Address, core: readonly MimirBetaInstruction[], refresh: MimirBetaInstruction, mode7 = false, parts: readonly RefreshPart[] = []) {
  const cu = mimirComputeUnitLimitInstruction(1_400_000), limit = MIMIR_BETA_TRANSACTION_V1_MAX_ACCOUNTS;
  const fused = measureMimirV1Transaction(payer, [cu, ...core, refresh]), alone = measureMimirV1Transaction(payer, [cu, refresh]);
  if (!alone.fits) {
    const own = parts.map((p, i) => new Set(p.accounts.filter((k) => !parts.some((q, j) => j !== i && q.accounts.includes(k)))).size), top = own.indexOf(Math.max(...own));
    const need = alone.keys > limit ? `${alone.keys} accounts` : `${alone.bytes} bytes`, allows = alone.keys > limit ? `${limit}` : `${MIMIR_BETA_TRANSACTION_V1_MAX_BYTES} bytes`;
    betaError('TRANSACTION_TOO_LARGE', `This index needs ${need} to refresh; a transaction allows ${allows}. ${top < 0 ? 'Remove a component' : `Remove ${parts[top]!.who} first (${own[top]} accounts of its own)`
    } or pick pools on fewer accounts.`, undefined, { ...(top < 0 ? {} : { components: [parts[top]!.feed] }), size: sizeOf(alone) });
  }
  return { createAndPrice: fused.keys, refresh: alone.keys, limit, mode: fused.fits && !mode7 ? 'single' as const : 'split' as const };
}

/** Cost-only child projection from the SDK's exact definition, as it stands once created. Never used as landed state or receipt evidence. */
function projectedClassic(d: Awaited<ReturnType<typeof draftV1Classic>>, authority: Address, slot: bigint): ReturnType<typeof decodeV1ClassicFeed> {
  const v = d.v1;
  const rows = v.definition.rows.map((row) => ({ descriptor: decodeV1Descriptor(row.descriptor), source: row.sourceImage, ring: new Uint8Array(544) }));
  return { prefix: new Uint8Array(512), feedId: getAddressEncoder().encode(v.feedId) as Uint8Array, selfAddress: v.feed,
    owner: { creator: authority, identityAsset: null, createdSlot: slot, generation: 0n, generationSeq: 0, closeAfterSlot: 0n, noticeKind: 0 },
    header: { version: 1, hlen: 64, exactLen: v.exactLen, definitionDigest: new Uint8Array(32), sourceSetRevision: 1n, n: v.n, s: v.s, bump: v.feedBump,
      status: V1Layout.STATUS_ACTIVE, regionMask: 0, f2Credit: V1Layout.F2_CREDIT_AVAILABLE }, proof: null,
    definition: { feedImage: v.definition.feedImage, planImage: v.definition.planImage, ticker: v.definition.feedImage.subarray(313) }, rows,
    converter: null, memberships: rows.map(({ descriptor: d }) => ({ bindingWidth: d.bindingWidth, derived: d.derived,
      planBinding: 0, bindingVariant: 0, tuples: [] })), modules: [] };
}

const colaMintOf = (core: readonly MimirBetaInstruction[]) => core.at(-1)!.accounts[6]!.address;

async function mintDecimals(deps: V1CreationDependencies, mint: Address) {
  const [account] = (await new FinalizedRpcReader(deps.rpc as never, 'confirmed').accounts([mint])).value;
  if (!account) throw new Error('COLA mint missing');
  return account.data[44]!;
}

export async function prepareV1SimpleFeed(deps: V1CreationDependencies, args: PrepareSimpleFeedArgs): Promise<MimirBetaPreparedCreation> {
  // A proven final CREATE is historical: validate its definition without selecting unpaid terms again.
  if (landedOf(args) && landedSlotOf(args) !== undefined) {
    if (args.variant === 'new') throw new Error(DEFINITION_CHANGED);
    const variant = args.variant ?? 0, program = programOf(deps);
    const feedId = await deriveMimirV1ClassicFeedId(args.baseMint, args.quoteMint, variant);
    const [feed] = await findMimirV1ClassicFeedPda(program, feedId);
    const solFeed = args.quoteMint === SOL_MINT ? args.solConversionSourceConfig : undefined;
    const draft = { schema: 'mimir-v1-classic-draft', programId: program, authority: args.authority, ticker: args.ticker, feedId,
      variant, pools: args.pools.map(pool => pool.pool), solFeed: solFeed ?? null };
    return reviewed({ ...deps, rpc: contextOf(args)?.rpc(deps.rpc, undefined, false) ?? deps.rpc }, {
      kind: 'classic', authority: args.authority, feedId, feed, ticker: args.ticker, displayName: null, variant,
      core: [], specs: [], draft, selectedPools: args.pools, landed: landedOf(args), landedSlot: landedSlotOf(args),
      definition: data => addressOf(decodeV1ClassicFeed(data, feed).feedId) === feedId });
  }
  const key = JSON.stringify([programOf(deps), args.authority, args.ticker, args.baseMint, args.quoteMint, args.pools.map((pool) => pool.pool), args.variant ?? 'new',
    args.policy, args.recipes ?? null, args.weights ?? null, args.temporalMode ?? null, args.solConversionSourceConfig ?? null], (_key, value) => typeof value === 'bigint' ? value.toString() : value);
  const kept = (args as { reusePurchaseDraft?: boolean }).reusePurchaseDraft ? purchaseDrafts.get(key) : undefined;
  purchaseDrafts.delete(key);
  if (kept && Date.now() - kept.at < PURCHASE_DRAFT_TTL_MS) {
    const coherence = await fundingFrame(deps, true, contextOf(args));
    return reviewedClassic(coherence?.dependencies ?? deps, args, { ...kept.d, coherence });
  }
  const d = await draftV1Classic(deps, args);
  return reviewedClassic(d.coherence?.dependencies ?? deps, args, d).catch((error: unknown) => {
    if (error instanceof MimirBetaCollateralRequiredError && args.allowCollateralFunding) purchaseDrafts.set(key, { d, at: Date.now() });
    throw error;
  });
}

/** Pre-swap classic drafts kept for the post-swap review: one use, within the purchase window. */
const purchaseDrafts = new Map<string, { d: Awaited<ReturnType<typeof draftV1Classic>>; at: number }>();
const PURCHASE_DRAFT_TTL_MS = 60_000;

function reviewedClassic(deps: V1CreationDependencies, args: PrepareSimpleFeedArgs, d: Awaited<ReturnType<typeof draftV1Classic>>) {
  return reviewed(deps, { coherence: d.coherence, contextSlot: d.contextSlot, kind: 'classic', authority: args.authority, feedId: d.v1.feedId, feed: d.v1.feed, ticker: args.ticker, displayName: null,
    firstPriceCost: { maxRefreshFeeLamports: BigInt(d.v1.classicRefreshFeeLamports), refreshRows: d.v1.n + d.v1.s },
    variant: d.v1.definition.variant, core: d.core, specs: d.specs, draft: d.draft, selectedPools: args.pools, funding: args, landed: landedOf(args),
    landedSlot: landedSlotOf(args), definition: (data) => addressOf(decodeV1ClassicFeed(data, d.v1.feed).feedId) === d.v1.feedId,
    memo: (args as PrepareSimpleFeedArgs & { mediaMemoSha?: string }).mediaMemoSha, gate: d.gate,
    tolerance: toleranceLine('feed', d.v1.policy.maxDispersionBps, d.v1.policy.maxConfidenceBps, d.v1.widenedBy.map((w) => ({
      who: `The ${args.pools[w.position - 1] ? venueLabel(args.pools[w.position - 1]!.family) : `source ${w.position}`} pool`, requiredBps: w.requiredBps, capBps: w.capBps })), d.priced ? undefined : d.v1.policy.priceExponent) });
}

/** The SOL/quote variant-0 feed: converter of SOL-quoted children (none for a SOL-quoted composite). */
const solFeedOf = async (program: Address, quoteMint: Address) => quoteMint === SOL_MINT ? undefined : (await findMimirV1SolFeedPda(program, quoteMint))[0];

/** An index component as read: the decoded Classic, or a refusal when its account is absent or foreign. */
function componentClassic(program: Address, feed: Address, account: ReadAccount) {
  if (!account || account.owner !== program) throw new Error('V1 composite component is not a V1 Classic feed');
  return decodeV1ClassicFeed(account.data, feed);
}

/** Canonical (ascending feed_id) children with their V1 feed and R-08 SourceConfig addresses (`["child_snapshot", feed]` for `snapshot` feed ids). */
async function orderedChildren(program: Address, components: readonly Readonly<{ feedId: Address; quantityX64: bigint }>[], snapshot: ReadonlySet<Address> = new Set()) {
  const children = await Promise.all(components.map(async (c) => {
    const [feed] = await findMimirV1ClassicFeedPda(program, c.feedId);
    const [sourceConfig] = snapshot.has(c.feedId) ? await findMimirV1ChildSnapshotSourceConfig(program, feed) : await findMimirV1SourceConfigAddress(program, c.feedId, 0);
    return { feedId: c.feedId, quantityX64: c.quantityX64, feed, sourceConfig };
  }));
  return canonicalizeMimirBetaCompositeComponents(children.map(({ feedId, sourceConfig, quantityX64 }) => ({ feedId, sourceConfig, quantityX64 })))
    .map((c) => children.find((x) => x.feedId === c.feedId)!);
}

/** Composite id and account; with a SOL-quoted child the SOL feed's row-0 SourceConfig is part of the id, as on chain. */
async function compositeTarget(program: Address, args: Pick<PrepareCompositeFeedArgs, 'authority' | 'quoteMint' | 'policy'>,
  ordered: Awaited<ReturnType<typeof orderedChildren>>, solQuoted: boolean) {
  const converter = solQuoted ? (await findMimirV1SourceConfigAddress(program, await deriveMimirV1ClassicFeedId(SOL_MINT, args.quoteMint, 0), 0))[0] : undefined;
  const feedId = await deriveMimirV1CompositeFeedId({ creator: args.authority, quoteMint: args.quoteMint, priceExponent: args.policy.priceExponent,
    components: ordered.map(({ feedId, sourceConfig, quantityX64 }) => ({ feedId, sourceConfig, quantityX64 })),
    ...(converter ? { solConversionSourceConfig: converter } : {}) });
  const [composite, bump] = await findMimirV1CompositePda(program, feedId);
  return { feedId, composite, bump };
}

const rowQuote = (f: ReturnType<typeof decodeV1ClassicFeed>) =>
  getAddressDecoder().decode(f.rows[0]!.source.subarray(V1Layout.SRC_OFFSET_QUOTE_MINT, V1Layout.SRC_OFFSET_QUOTE_MINT + 32));
/** A child read through its published snapshot (mode 7, `mimirV1SnapshotChildren`) quotes its published quote (`@993`, its definition's quote mint). */
const childQuote = (f: ReturnType<typeof decodeV1ClassicFeed>, snapshot: boolean) => snapshot
  ? getAddressDecoder().decode(f.definition.feedImage.subarray(V1Layout.CFG_OFFSET_QUOTE_MINT, V1Layout.CFG_OFFSET_QUOTE_MINT + 32)) : rowQuote(f);
const snapshotIds = (feeds: readonly (ReturnType<typeof decodeV1ClassicFeed> | undefined)[], snapshot: readonly boolean[]) =>
  new Set(feeds.flatMap((f, i) => f && snapshot[i] ? [addressOf(f.feedId)] : []));
const rowPool = (f: ReturnType<typeof decodeV1ClassicFeed>) =>
  getAddressDecoder().decode(f.rows[0]!.source.subarray(V1Layout.SRC_OFFSET_POOL_OR_MARKET, V1Layout.SRC_OFFSET_POOL_OR_MARKET + 32));

/** The same creator, quote, exponent and components already have a composite: refused before any approval, naming it. */
function existingComposite(program: Address, composite: Address, account: ReadAccount) {
  if (account?.owner !== program) return;
  let ticker: string | null = null;
  try { ticker = decodeV1Ticker(decodeV1CompositeFeed(account.data).config.ticker); } catch { /* unnamed */ }
  throw new CompositeExistsError(composite, ticker);
}

/** A child not created yet, as `projectedClassic` sees it once created, with its first refresh. */
type ProjectedChild = ReturnType<typeof decodeV1ClassicFeed> & Readonly<{ refresh?: MimirBetaInstruction }>;

/** CREATE_COMPOSITE over existing V1 Classics: canonical child order, per-child owner/asset metas, the SOL feed converter (s) and the exact
 * length (SINGLE or BEGIN/GROW/SEAL) from the SDK shape, tariff on the composite ticker. */
export async function draftV1Composite(deps: V1CreationDependencies, args: PrepareCompositeFeedArgs,
  projected = new Map<Address, ProjectedChild>(), minContextSlot?: bigint, coherence?: FundingFrame) {
  coherence ??= await fundingFrame(deps, !!args.allowCollateralFunding || !!contextOf(args), contextOf(args));
  deps = coherence?.dependencies ?? deps;
  if (args.components.some((c) => c.createClassic)) throw new Error('V1 composites with new components are created child by child first');
  const program = programOf(deps);
  const ordered = await orderedChildren(program, args.components);
  const solFeed = await solFeedOf(program, args.quoteMint);
  const [[adminConfig], [registry], [treasury], [counter], [tickerClaim]] = await Promise.all([findMimirV1AdminConfigPda(program),
    findMimirV1RegistryPda(program), findMimirV1TreasuryPda(program), findMimirV1GenerationCounterPda(program), findMimirV1TickerClaimPda(program, args.ticker)]);
  const reader = new FinalizedRpcReader(deps.rpc as never, 'confirmed');
  const solChild = ordered.some((c) => c.feed === solFeed);
  const adminRead = await reader.accounts([adminConfig, ...ordered.map((c) => c.feed), ...(solFeed && !solChild ? [solFeed] : []), registry], minContextSlot ?? coherence?.context.paidSlot());
  const read = adminRead.value;
  if (read[0]?.owner !== program) betaError('ACCOUNT_OWNER_MISMATCH', 'V1 admin config is missing or foreign', adminConfig);
  if (read.at(-1)?.owner !== program) betaError('ACCOUNT_OWNER_MISMATCH', 'V1 registry is missing or foreign', registry);
  const admin = await decodeMimirBetaAdminContext(adminConfig, read[0]?.data ?? new Uint8Array());
  const { classicRefreshFeeLamports } = await decodeMimirBetaRegistryContext(registry, read.at(-1)?.data ?? new Uint8Array());
  const colaMint = admin.collateralMint ?? (() => { throw new Error('V1 admin has no COLA mint'); })();
  const feeds = ordered.map((c, i) => projected.get(c.feed) ?? componentClassic(program, c.feed, read[i + 1]));
  const quiet = feeds.findIndex((f) => mimirV1ClassicQuietStatus(f).sealed);
  if (quiet >= 0) betaError('INVALID_ARGUMENT', `${ordered[quiet]!.feed} is a legacy source-flag-2 feed, which is unsupported and cannot be used by an index`, ordered[quiet]!.feed, { components: [ordered[quiet]!.feed] });
  const solAccount = solFeed ? read[solChild ? 1 + ordered.findIndex((c) => c.feed === solFeed) : ordered.length + 1] : undefined;
  const sol = solFeed && solAccount?.owner === program ? { address: solFeed, feed: decodeV1ClassicFeed(solAccount.data, solFeed) } : undefined;
  const snapshot = mimirV1SnapshotChildren(feeds), mode7 = snapshot.some(Boolean), embedded = feeds.filter((_, i) => !snapshot[i]);
  feeds.forEach((f, i) => {
    const refusal = snapshot[i] ? mimirV1Mode7ChildRefusal(f, projected.has(ordered[i]!.feed) ? null : read[i + 1]!.data, args.quoteMint, args.quoteMint !== SOL_MINT) : null;
    if (refusal) betaError('COMPOSITE_CHILD_MULTI_ROW', `${ordered[i]!.feed} cannot be read through its published price: ${refusal}`, ordered[i]!.feed, { components: [ordered[i]!.feed] });
  });
  const solQuoted = feeds.some((f, i) => childQuote(f, snapshot[i]!) !== args.quoteMint);
  mimirV1CompositeShape({ quoteMint: args.quoteMint, children: feeds, components: snapshot.map((childSnapshot) => ({ childSnapshot })), ...(sol ? { solFeed: sol } : {}) });
  const { feedId, composite, bump } = await compositeTarget(program, args, mode7 ? await orderedChildren(program, args.components, snapshotIds(feeds, snapshot)) : ordered, solQuoted);
  const records = feeds.map((f) => ({ creator: f.owner.creator!, identityAsset: f.owner.identityAsset }));
  const assets = records.map((r) => r.identityAsset);
  const observedSlot = BigInt(await (deps.rpc as unknown as SlotRpc).getSlot({ commitment: 'confirmed' }).send());
  const slot = adminRead.slot > observedSlot ? adminRead.slot : observedSlot;
  const credit = feeds.map((f) => f.header.f2Credit === V1Layout.F2_CREDIT_AVAILABLE && f.owner.creator === args.authority
    && slot >= f.owner.createdSlot && slot - f.owner.createdSlot <= BigInt(V1Layout.F2_WINDOW_SLOTS));
  const unique = [...new Set(assets.filter((x): x is Address => x !== null))];
  const converterPools = sol && solQuoted ? sol.feed.rows.map((r) => getAddressDecoder()
    .decode(r.source.subarray(V1Layout.SRC_OFFSET_POOL_OR_MARKET, V1Layout.SRC_OFFSET_POOL_OR_MARKET + 32))) : [];
  const poolList = [...new Set([...embedded.map(rowPool), ...converterPools])];
  const mintList = [...new Set(embedded.flatMap((f) => f.rows[0]?.descriptor.adapterVersion === 1 ? [V1Layout.SRC_OFFSET_BASE_MINT, V1Layout.SRC_OFFSET_QUOTE_MINT]
    .map((at) => getAddressDecoder().decode(f.rows[0]!.source.subarray(at, at + 32))) : []))];
  const orca = feeds.filter((f) => f.rows.some((r) => r.source[V1Layout.SRC_OFFSET_ADAPTER_TYPE] === 0));
  const orcaMintsOf = (f: ReturnType<typeof decodeV1ClassicFeed>) => [V1Layout.CFG_OFFSET_BASE_MINT, V1Layout.CFG_OFFSET_QUOTE_MINT].map((at) => getAddressDecoder().decode(f.definition.feedImage.subarray(at, at + 32)));
  const addresses = [...new Set([...unique, colaMint, ...poolList, ...mintList, ...orca.flatMap(orcaMintsOf), composite])];
  const assetsRead = await reader.accounts(addresses, slot);
  const account = (address: Address) => assetsRead.value[addresses.indexOf(address)] ?? null;
  orca.forEach((f) => {
    const [base, quote] = orcaMintsOf(f);
    const bad = mimirV1OrcaDecimalsMismatch(f.definition.feedImage, [0], account(base!)?.data ?? null, account(quote!)?.data ?? null);
    if (bad) betaError('INVALID_ARGUMENT', `${ordered[feeds.indexOf(f)]!.feed}: ${bad}; it cannot enter an index`, ordered[feeds.indexOf(f)]!.feed, { components: [ordered[feeds.indexOf(f)]!.feed] });
  });
  if (!landedOf(args)) existingComposite(program, composite, account(composite));
  const quality = await mimirV1CompositeParamRows({ programId: program, quoteMint: args.quoteMint, children: embedded, solQuoted, ...(sol ? { solFeed: sol } : {}),
    pools: new Map(poolList.map((pool) => [pool, account(pool)?.data])),
    mints: new Map(mintList.map((m) => [m, account(m)])),
    positions: ordered.flatMap((o, i) => snapshot[i] ? [] : [args.components.findIndex((c) => c.feedId === o.feedId) + 1]) });
  const slotMs = await sessionSlotMs(deps);
  const auto = quality.rows.length ? mimirAutoCompositePolicy({ rows: quality.rows, ...(quality.converter ? { converter: quality.converter } : {}), slotMs, priceExponent: args.policy.priceExponent }) : undefined;
  const seals = feeds.flatMap((f, i) => snapshot[i] ? [f.definition.feedImage] : []), bounds = MIMIR_PARAM_BOUNDS.composite;
  const policy = !mode7 ? auto!.policy : { priceExponent: args.policy.priceExponent, maxSnapshotAgeSlots: mimirAgeSlots(slotMs),
    maxComponentSnapshotAgeSlots: Math.max(MIMIR_V1_MODE7_DEFAULT_MAX_COMPONENT_SNAPSHOT_AGE_SLOTS, auto?.policy.maxComponentSnapshotAgeSlots ?? 0),
    maxComponentConfidenceBps: Math.min(bounds.maxComponentConfidenceBps[1], Math.max(MIMIR_V1_MODE7_DEFAULT_MAX_COMPONENT_CONFIDENCE_BPS,
      auto?.policy.maxComponentConfidenceBps ?? 0, ...seals.map((image) => u16(image, V1Layout.CFG_OFFSET_MAX_CONFIDENCE_BPS)))),
    maxComponentDispersionBps: Math.min(bounds.maxComponentDispersionBps[1], Math.max(MIMIR_V1_MODE7_DEFAULT_MAX_COMPONENT_DISPERSION_BPS,
      auto?.policy.maxComponentDispersionBps ?? 0, ...seals.map((image) => u16(image, V1Layout.CFG_OFFSET_MAX_DISPERSION_BPS)))) };
  const widenedBy = auto?.widenedBy ?? [];
  const decimals = account(colaMint)?.data[44] ?? (() => { throw new Error('COLA mint missing'); })();
  const owners = records.map((record, i) => {
    const asset = assets[i] ? account(assets[i]!) : null;
    const live = resolveV1Owner(record as Parameters<typeof resolveV1Owner>[0], asset, deps.deployment.mplCoreProgramId);
    return live.state === 'ownerless' ? undefined : live.owner;
  });
  const metas = records.map((_, i) => {
    const owner = owners[i];
    return { feed: ordered[i]!.feed, ...(credit[i] ? { f2CreditConsumed: true } : {}), ...(owner && owner !== args.authority ? { ownerDestination: owner } : {}), ...(assets[i] ? { coreAsset: assets[i]! } : {}) };
  });
  const [[ata], oneChar] = await Promise.all([findMimirV1AssociatedTokenAddress(args.authority, colaMint),
    args.ticker.length === 1 ? findMimirV1OneCharAllowancePda(program, args.authority) : undefined]);
  const [, tickerBump] = await findMimirV1TickerClaimPda(program, args.ticker);
  const [, counterBump] = await findMimirV1GenerationCounterPda(program);
  const priced = pricedOf(args) ?? admin;
  if (args.allowCollateralFunding && (priced.configRevision !== admin.configRevision || priced.collateralAmountRaw !== admin.collateralAmountRaw
    || priced.tickerTierTenths.some((tier, i) => tier !== admin.tickerTierTenths[i]))) {
    throw new ReviewIntentChangedError('Composite pricing changed; prepare a new review before purchasing collateral');
  }
  const colaAmountRaw = computeMimirV1TickerTariff(priced.collateralAmountRaw, args.ticker, priced.tickerTierTenths);
  const plan = planMimirV1CompositeCreationFromFeeds({ programId: program, payer: args.authority, composite, tickerClaim, generationCounter: counter, adminConfig, registry,
    treasury, colaMint, payerColaAta: ata, children: metas, ...(oneChar ? { oneCharAllowance: oneChar[0] } : {}), quality,
    head: { targetBump: bump, tickerBump, counterBump }, colaAmountRaw, admin: { configRevision: priced.configRevision }, feedId, childFeeds: feeds, ...(sol ? { solFeed: sol } : {}),
    params: { priceExponent: args.policy.priceExponent, riskTier: 0, routeabilityCap: 4,
      maxSnapshotAgeSlots: policy.maxSnapshotAgeSlots, maxComponentSnapshotAgeSlots: policy.maxComponentSnapshotAgeSlots,
      maxComponentConfidenceBps: policy.maxComponentConfidenceBps, maxComponentDispersionBps: policy.maxComponentDispersionBps,
      ticker: args.ticker, quoteMint: args.quoteMint,
      components: ordered.map((c, i) => ({ quantityX64: c.quantityX64, ownerDestination: 'ownerDestination' in metas[i]!, coreAsset: 'coreAsset' in metas[i]!, ...(snapshot[i] ? { childSnapshot: true } : {}) })) } });
  const core = plan.instructions;
  const specs = createSpecs(deps, { target: composite, targetLen: plan.shape.finalLen, tickerClaim, counter, colaMint, ata, authority: args.authority,
    amountRaw: colaAmountRaw, decimals, burnIndex: core.length - 1, oneChar: oneChar?.[0] }).concat(ordered.flatMap((c, i) => credit[i] ? [{ kind: 'account' as const,
    address: c.feed, transition: 'write' as const, ownerAfter: program, dataLengthAfter: read[i + 1]?.data.length ?? feeds[i]!.header.exactLen, description: 'consume the child F2 credit' }] : []));
  const draft = { schema: 'mimir-v1-composite-draft', programId: program, authority: args.authority, ticker: args.ticker, feedId,
    components: ordered.map((c) => ({ feedId: c.feedId, quantityX64: c.quantityX64.toString() })) };
  const protocolFeeLamports = computeMimirV1CompositeActivationFeeLamports(admin, feeds.length,
    metas.filter((m) => 'ownerDestination' in m).length, credit.filter(Boolean).length,
    owners.filter((owner) => !owner).length).total;
  coherence?.context.select('burn:' + composite, [ata, colaMint, args.authority, decimals, colaAmountRaw]);
  const selectedEndpoints = feeds.flatMap((f, i) => credit[i] ? [f.owner.createdSlot + BigInt(V1Layout.F2_WINDOW_SLOTS)] : []);
  coherence?.retain(finalSlot => {
    const latestFeeds = ordered.map(c => {
      if (projected.has(c.feed)) return projected.get(c.feed)!;
      const account = coherence.context.account(c.feed);
      if (!account || account.owner !== program) return coherence.context.changed();
      return decodeV1ClassicFeed(account.data, c.feed);
    });
    const finalCredit = latestFeeds.map(f => f.header.f2Credit === V1Layout.F2_CREDIT_AVAILABLE && f.owner.creator === args.authority
      && finalSlot >= f.owner.createdSlot && finalSlot - f.owner.createdSlot <= BigInt(V1Layout.F2_WINDOW_SLOTS));
    const finalOwners = latestFeeds.map(f => {
      const record = { creator: f.owner.creator!, identityAsset: f.owner.identityAsset };
      const live = resolveV1Owner(record as Parameters<typeof resolveV1Owner>[0],
        record.identityAsset ? coherence.context.account(record.identityAsset) ?? null : null, deps.deployment.mplCoreProgramId);
      return live.state === 'ownerless' ? undefined : live.owner;
    });
    const currentAdmin = coherence.admin;
    return finalCredit.every((eligible, i) => eligible === credit[i])
      && latestFeeds.every((f, i) => f.owner.identityAsset === assets[i] && finalOwners[i] === owners[i])
      && coherence.context.account(colaMint)?.data[44] === decimals
      && colaAmountRaw === computeMimirV1TickerTariff(currentAdmin.collateralAmountRaw, args.ticker, currentAdmin.tickerTierTenths)
      && protocolFeeLamports === computeMimirV1CompositeActivationFeeLamports(currentAdmin, latestFeeds.length,
        finalOwners.filter(owner => owner && owner !== args.authority).length, finalCredit.filter(Boolean).length, finalOwners.filter(owner => !owner).length).total;
  }, selectedEndpoints.length ? selectedEndpoints.reduce((a, b) => a < b ? a : b) : undefined);
  const refreshFeeCap = mimirV1CompositeRefreshFeeCap({ compositeRefreshFeeLamports: admin.compositeRefreshFeeLamports, classicRefreshFeeLamports, embeddedRows: embedded.length });
  const children = ordered.flatMap((c, i) => !snapshot[i] ? [] : [{ feed: c.feed, decoded: feeds[i]!,
    ...(projected.has(c.feed) ? { projected: true as const, ...(projected.get(c.feed)!.refresh ? { refresh: projected.get(c.feed)!.refresh } : {}) } : {}) }]);
  const gate = () => compositeFirstPriceGate(deps, args, { composite, feedId, core, feeds: embedded, children, converter: converterPools.length ? sol!.feed : null, admin, adminConfig, registry,
    policy, refreshFeeCap, classicRefreshFeeLamports, lend: { mint: colaMint, amountRaw: oneChar ? 0n : colaAmountRaw }, pending: new Set(projected.keys()) });
  const tickerAt = (position: number) => {
    const i = ordered.findIndex((o) => o.feedId === args.components[position - 1]?.feedId);
    return (i >= 0 ? decodeV1Ticker(feeds[i]!.definition.ticker) : null) ?? `Component ${position}`;
  };
  const tolerance = toleranceLine('index', policy.maxComponentDispersionBps, policy.maxComponentConfidenceBps,
    widenedBy.map((w) => ({ who: `${tickerAt(w.position)}'s pool`, requiredBps: w.requiredBps, capBps: w.capBps })));
  const firstPriceCost = { maxRefreshFeeLamports: refreshFeeCap + BigInt(classicRefreshFeeLamports) * BigInt(feeds.length - embedded.length), refreshRows: feeds.length + converterPools.length };
  return { feedId, composite, core, specs, draft, metas, protocolFeeLamports, firstPriceCost, priced, coherence, contextSlot: assetsRead.slot > slot ? assetsRead.slot : slot, policy, tolerance, gate, mode7 };
}

export async function prepareV1CompositeFeed(deps: V1CreationDependencies, args: PrepareCompositeFeedArgs): Promise<MimirBetaPreparedCreation> {
  if (landedOf(args) && landedSlotOf(args) !== undefined) {
    const observer = { ...deps, rpc: contextOf(args)?.rpc(deps.rpc, undefined, false) ?? deps.rpc };
    const program = programOf(deps), byRow = await orderedChildren(program, args.components);
    const children = (await new FinalizedRpcReader(observer.rpc as never, 'confirmed').accounts(byRow.map(c => c.feed), landedSlotOf(args))).value;
    const decoded = children.map((child, i) => child?.owner === program ? decodeV1ClassicFeed(child.data, byRow[i]!.feed) : undefined);
    const snapshot = mimirV1SnapshotChildren(decoded);
    const solQuoted = decoded.some((f, i) => f && childQuote(f, snapshot[i]!) !== args.quoteMint);
    const ordered = await orderedChildren(program, args.components, snapshotIds(decoded, snapshot));
    const { feedId, composite } = await compositeTarget(program, args, ordered, solQuoted);
    const draft = { schema: 'mimir-v1-composite-draft', programId: program, authority: args.authority, ticker: args.ticker, feedId,
      components: ordered.map(c => ({ feedId: c.feedId, quantityX64: c.quantityX64.toString() })) };
    return reviewed(observer, { kind: 'composite', authority: args.authority, feedId, feed: composite, ticker: args.ticker,
      displayName: args.displayName || null, core: [], specs: [], draft, selectedPools: null, landed: landedOf(args), landedSlot: landedSlotOf(args),
      definition: v1CompositeDefinition(composite, { feedId, creator: args.authority, priceExponent: args.policy.priceExponent, components: draft.components }) });
  }
  const d = await draftV1Composite(deps, args);
  const program = programOf(deps);
  return reviewed(d.coherence?.dependencies ?? deps, { coherence: d.coherence, contextSlot: d.contextSlot, kind: 'composite', authority: args.authority, feedId: d.feedId, feed: d.composite, ticker: args.ticker,
    displayName: args.displayName || null, core: d.core, specs: d.specs, draft: d.draft, selectedPools: null, funding: args, protocolFeeLamports: d.protocolFeeLamports, firstPriceCost: d.firstPriceCost, landed: landedOf(args), landedSlot: landedSlotOf(args),
    definition: v1CompositeDefinition(d.composite, { feedId: d.feedId, creator: args.authority, priceExponent: args.policy.priceExponent, components: d.draft.components }),
    memo: (args as PrepareCompositeFeedArgs & { mediaMemoSha?: string }).mediaMemoSha, gate: async () => (args as { gated?: Gated }).gated ?? (await d.gate())(), tolerance: d.tolerance }).catch(async (error: unknown) => {
    if (!(error instanceof MimirBetaSimulationError && error.customCode === 65 && error.programId === program)) throw error;
    const [account] = (await new FinalizedRpcReader((d.coherence?.dependencies ?? deps).rpc as never, 'confirmed').accounts([d.composite]).catch(() => undefined))?.value ?? [];
    existingComposite(program, d.composite, account?.owner === program ? account : { owner: program, lamports: 0n, data: new Uint8Array() });
    throw error;
  });
}

type OperationId = MimirBetaCompositeJourneyOperationId;
type JourneyComponent = PrepareCompositeFeedArgs['components'][number];

type StatusRpc = { getSignatureStatuses(s: readonly string[], c: { searchTransactionHistory: boolean }): { send(): Promise<{ value: readonly ({ err: unknown; confirmationStatus?: string } | null)[] }> } };

type ReviewedCreate = Awaited<ReturnType<typeof authenticateMimirBetaReviewedStep>>['review'];
const NOT_SAME_CREATE = 'The replacement is not the same reviewed V1 CREATE; a new intent needs a new review';

/** Subject and core CREATE instructions (caller prefix, first-price suffix and compute-budget config excluded); only runtime-dependent hashes may move. */
const createIntent = (r: ReviewedCreate) => JSON.stringify([r.cluster, r.programId, r.authority, r.draftHash, r.stepId, r.kind, r.feedId, r.feed,
  r.identityAsset, r.ticker, r.instructions.slice(r.callerPrefix?.instructionCount ?? 0, r.instructions.length - (r.firstPrice?.instructionCount ?? 0))]);

async function assertV1Replacement(prior: MimirBetaStageReceipt, next: ReviewedCreate) {
  if (createIntent((await authenticateMimirBetaReviewedStep(prior)).review) !== createIntent(next)) throw new Error(NOT_SAME_CREATE);
}

/**
 * One V1 operation's receipts, for preparation, reconciliation and restoration alike. A same-hash retry stays on the SDK chain guard. A fresh review
 * after attempt 1 whose runtime-dependent hashes changed is a replacement: linked to attempt 1, the same CREATE, attempt 1 re-proven expired or failed
 * through the finalized fence, each receipt observed on its own (both kept), and the landed feed decoded at a context >= its transaction slot.
 */
export async function observeV1Operation(rpc: MimirBetaReconciliationRpc, receipts: readonly MimirBetaStageReceipt[],
  bound: Readonly<{ finalityAttempts?: number }> = {}, context?: SolCreationContext): Promise<readonly MimirBetaProvenObservation[]> {
  if (context) {
    const observations = await observeV1Operation(context.rpc(rpc, undefined, false), receipts, bound);
    for (const observation of observations) {
      const receipt = receipts.find(r => r.signature === observation.signature)!;
      await context.settle(receipt, observation);
    }
    return observations;
  }
  const [prior, retry] = receipts;
  if (!prior || !retry || receipts.length > 2 || retry.stepIntentHash === prior.stepIntentHash && retry.expectedWritesHash === prior.expectedWritesHash) {
    return observeMimirBetaReceiptChain({ rpc, receipts, ...bound });
  }
  const successor = (await authenticateMimirBetaReviewedStep(retry)).review;
  if (prior.attempt !== 1 || retry.attempt !== 2 || retry.stepId !== prior.stepId || retry.retryOfSignature !== prior.signature) throw new Error(NOT_SAME_CREATE);
  await assertV1Replacement(prior, successor);
  const first = await observeMimirBetaReceipt({ rpc, receipt: prior, ...bound });
  if (first.state !== 'expired' && first.state !== 'failed') throw new Error('The replaced V1 attempt is not proven expired or failed; verification stays fenced');
  const second = await observeMimirBetaReceipt({ rpc, receipt: retry, ...bound });
  if (second.state === 'finalized') {
    const [feed] = (await new FinalizedRpcReader(rpc as never).accounts([successor.feed], second.observedSlot)).value;
    const decoded = feed?.owner === successor.programId ? (successor.kind === 'classic' ? decodeV1ClassicFeed(feed.data, successor.feed).feedId
      : decodeV1CompositeFeed(feed.data, successor.feed).config.feedId) : undefined;
    if (!decoded || addressOf(decoded) !== successor.feedId) throw new Error(DEFINITION_CHANGED);
  }
  return Object.freeze([first, second]);
}

/** Lands, waits or retries one operation from its receipts: `confirmed` once the last signature is confirmed without error. */
async function receiptState(rpc: MimirBetaReconciliationRpc, receipts: readonly MimirBetaStageReceipt[], context?: SolCreationContext, publish?: (observations: readonly MimirBetaProvenObservation[]) => void) {
  const last = receipts.at(-1);
  if (!last) return { state: 'none' as const };
  const observations = await observeV1Operation(rpc, receipts, {}, context).catch((error: unknown) => {
    if (error instanceof MimirBetaExpiryFinalizingError) return [];
    throw error;
  });
  publish?.(observations);
  const observed = observations.at(-1);
  if (observed?.state === 'finalized') return { state: 'finalized' as const, slot: observed.observedSlot };
  if (observed?.state === 'expired' || observed?.state === 'failed') return { state: receipts.length < 2 ? 'retry' as const : 'blocked' as const };
  const status = (await (rpc as unknown as StatusRpc).getSignatureStatuses([last.signature], { searchTransactionHistory: false }).send().catch(() => undefined))?.value[0];
  if (context && context.paidSlot(last.signature) === undefined) return { state: 'pending' as const };
  return { state: status && status.err === null && status.confirmationStatus !== 'processed' ? 'confirmed' as const : 'pending' as const };
}

/**
 * All-new-component V1 composite (SPEC I-7): each new child Classic is its own reviewed CREATE_CLASSIC transaction, then CREATE_COMPOSITE
 * over the created feeds. `state` carries the receipts per operation; a child's `"new"` variant is pinned from its draft once it has a receipt.
 */
export async function prepareV1CompositeFeedJourney(deps: V1CreationDependencies, args: PrepareCompositeFeedJourneyArgs,
  rpc: MimirBetaReconciliationRpc): Promise<MimirBetaPreparedCompositeJourney> {
  const coherence = await fundingFrame(deps, !!args.input.allowCollateralFunding || !!contextOf(args.input), contextOf(args.input));
  rpc = coherence ? coherence.context.rpc(rpc, undefined, false) : rpc;
  const input = args.input, program = programOf(deps);
  const publish = (args as PrepareCompositeFeedJourneyArgs & { onOperationObserved?: (id: OperationId, observations: readonly MimirBetaProvenObservation[]) => void }).onOperationObserved;
  const childIndexes = input.components.flatMap((c, i) => c.createClassic ? [i] : []);
  const childDef = (i: number) => {
    const c = input.components[i]!.createClassic!;
    return { baseMint: c.baseMint, quoteMint: c.pool.quoteMint, ticker: c.ticker, pool: c.pool.pool, variant: c.variant ?? null,
      quantityX64: input.components[i]!.quantityX64.toString(), recipe: input.componentRecipes?.[i] ?? null, temporalMode: c.temporalMode ?? null };
  };
  const intent = await createDraftHash({ schema: 'mimir-v1-composite-journey-intent', programId: program, authority: input.authority, ticker: input.ticker,
    displayName: input.displayName, quoteMint: input.quoteMint, policy: input.policy,
    components: input.components.map((c, i) => c.createClassic ? { create: childDef(i) } : { feedId: c.feedId, quantityX64: c.quantityX64.toString() }) });
  if (args.state && args.state.intentHash !== intent.draftHash) throw new Error('Composite journey intent changed; a new intent needs a new review');
  const saved = new Map(args.state?.operations.map((o) => [o.operationId, o]) ?? []);
  const receiptsOf = (id: OperationId) => saved.get(id)?.receipts ?? [];
  const drafts = new Map<OperationId, string>();
  const ids: OperationId[] = [...childIndexes.map((i) => `child:${i}` as OperationId), 'root'];
  const operationStates = () => Promise.all(ids.map(async (operationId) => ({ operationId,
    definitionHash: operationId === 'root' ? intent.draftHash : (await createDraftHash({ schema: 'mimir-v1-composite-journey-child', ...childDef(Number(operationId.slice(6))) })).draftHash,
    identity: operationId === 'root' ? input.identity : input.components[Number(operationId.slice(6))]!.createClassic!.identity,
    canonicalDraftJson: drafts.get(operationId) ?? saved.get(operationId)?.canonicalDraftJson ?? null, receipts: receiptsOf(operationId) })));
  const solFeed = await solFeedOf(program, input.quoteMint), childSolFeed = solFeed ?? (await findMimirV1SolFeedPda(program, USDC_MINT))[0];
  const observerRpc = coherence?.context.rpc(deps.rpc, undefined, false) ?? deps.rpc;
  const reader = new FinalizedRpcReader(observerRpc as never, 'confirmed');
  const wrap = (operationId: OperationId, p: MimirBetaPreparedCreation): MimirBetaCompositeJourneyNextV1 => ({ operationId,
    canonicalDraftJson: p.canonicalDraftJson, draftHash: p.draftHash, plan: p.plan, selectedPools: p.selectedPools, preparedStep: p.next!,
    provisional: false, prerequisites: [], ...(toleranceOf(p) ? { tolerance: toleranceOf(p) } : {}) });
  const childArgs = (i: number, variant: number | 'new', receipts: readonly MimirBetaStageReceipt[]): PrepareSimpleFeedArgs => {
    const c = input.components[i]!.createClassic!, { mediaMemoSha } = c as { mediaMemoSha?: string };
    return { ...(coherence ? { fundingContext: coherence.context } : {}), authority: input.authority, ticker: c.ticker, baseMint: c.baseMint, quoteMint: c.pool.quoteMint, pools: [c.pool], identity: c.identity,
      creatorCollateralTokenAccount: input.creatorCollateralTokenAccount, policy: c.policy, variant,
      ...(input.componentRecipes?.[i] ? { recipes: [input.componentRecipes[i]!] } : {}), ...(c.temporalMode ? { temporalMode: c.temporalMode } : {}),
      ...(c.pool.quoteMint === SOL_MINT ? { solConversionSourceConfig: childSolFeed } : {}), ...(receipts.length ? { receipts } : {}),
      ...(mediaMemoSha ? { mediaMemoSha } : {}) };
  };

  let action: MimirBetaPreparedCompositeJourney['action'] = 'review-next-step';
  let next: MimirBetaCompositeJourneyNextV1 | null = null;
  let allFinal = true;
  const feedIds = new Map<number, Address>();
  const pending: { i: number; variant: number; receipts: readonly MimirBetaStageReceipt[]; retry: boolean }[] = [];
  for (const i of childIndexes) {
    const id = `child:${i}` as OperationId, receipts = receiptsOf(id), c = input.components[i]!.createClassic!;
    const pinned = receipts.length ? Number((JSON.parse(saved.get(id)!.canonicalDraftJson!) as { variant: unknown }).variant) : undefined;
    const variant = pinned ?? (c.variant || (await findMimirV1FreeClassicVariant({ programId: program, baseMint: c.baseMint, quoteMint: c.pool.quoteMint,
      accountOwners: async (xs) => (await reader.accounts(xs, coherence?.context.paidSlot())).value.map((x) => x?.owner ?? null) })).variant);
    feedIds.set(i, await deriveMimirV1ClassicFeedId(c.baseMint, c.pool.quoteMint, variant));
    if (next || action !== 'review-next-step') continue;
    const { state } = await receiptState(rpc, receipts, coherence?.context, observations => publish?.(id, observations));
    if (state === 'finalized' || state === 'confirmed') {
      if (state === 'confirmed') allFinal = false;
      continue;
    }
    if (state === 'pending' || state === 'blocked') { action = state === 'pending' ? 'await-finality' : 'blocked'; continue; }
    pending.push({ i, variant, receipts: state === 'retry' ? receipts : [], retry: state === 'retry' });
  }
  const components: JourneyComponent[] = await Promise.all(input.components.map(async (c, i) => c.createClassic
    ? { feedId: feedIds.get(i)!, sourceConfig: (await findMimirV1SourceConfigAddress(program, feedIds.get(i)!, 0))[0], quantityX64: c.quantityX64 } : c));
  const existing = await Promise.all(input.components.filter((c) => !c.createClassic).map(async (c) => ({ feedId: c.feedId,
    feed: (await findMimirV1ClassicFeedPda(program, c.feedId))[0] })));
  const existingRead = existing.length ? (await reader.accounts(existing.map((c) => c.feed), coherence?.context.paidSlot())).value : [];
  const existingFeeds = existing.map((c, i) => componentClassic(program, c.feed, existingRead[i]));
  const decoded = new Map(existing.map((c, i) => [c.feedId, existingFeeds[i]]));
  /** A new child created native-bounded or DUAL carries one such row on its pool's adapter; `mimirV1SnapshotChildren` reads no other new row. */
  const created = (i: number) => {
    const recipe = input.componentRecipes?.[i], dual = recipe === 'dual-native-point';
    return { header: { n: 1 }, rows: recipe === 'native-bounded' || dual ? [{ descriptor: { adapterType: input.components[i]!.createClassic!.pool.creation.adapterType,
      mode: V1Layout.MODE_NATIVE_BOUNDED, temporalKind: dual ? V1Layout.TEMPORAL_DUAL_NATIVE_POINT_V1 : V1Layout.TEMPORAL_NONE } }] : [] };
  };
  const snapshot = mimirV1SnapshotChildren(input.components.map((c, i) => c.createClassic ? created(i) : decoded.get(c.feedId)));
  const published = new Set(components.flatMap((c, i) => snapshot[i] ? [c.feedId] : []));
  const solQuotedFeeds = new Set(existing.flatMap((c, i) => childQuote(existingFeeds[i]!, published.has(c.feedId)) === SOL_MINT ? [c.feedId] : []));
  const target = await compositeTarget(program, input, await orderedChildren(program, components, published), input.quoteMint !== SOL_MINT && input.components.some((c) =>
    c.createClassic ? c.createClassic.pool.quoteMint === SOL_MINT : solQuotedFeeds.has(c.feedId)));
  const rootReceipts = receiptsOf('root');
  const rootState = await receiptState(rpc, rootReceipts, undefined, observations => publish?.('root', observations));
  const terminal = !next && !pending.length && action === 'review-next-step' && ['confirmed', 'finalized'].includes(rootState.state);
  let remainingCosts: MimirBetaFundingCosts | null = null;
  let firstPriceCost: FirstPriceCost | undefined, unchecked: string | undefined, gated: Gated | undefined;
  // Every pending child and the index are drafted together before the first payable step, on both funding paths.
  if (action === 'review-next-step' && !terminal) {
    const projected = new Map<Address, ProjectedChild>();
    const steps: FundingStep[] = [];
    // Before a purchase or a new child's CREATE, once all are drafted: each pending child's first price and the index's, as far as created accounts allow.
    const judge = !!input.allowCollateralFunding || pending.length > 0, gates: (() => Promise<Gated>)[] = [];
    let rootTolerance: string | undefined;
    const slot = BigInt(await ((coherence?.dependencies ?? deps).rpc as unknown as SlotRpc).getSlot({ commitment: 'confirmed' }).send());
    let fundingSlot = slot;
    let childFees = 0n;
    for (const item of pending) {
      const d = await draftV1Classic(deps, childArgs(item.i, item.variant, item.receipts), coherence);
      childFees += BigInt(d.v1.classicRefreshFeeLamports);
      projected.set(d.v1.feed, { ...projectedClassic(d, input.authority, slot), refresh: d.gate.refresh });
      if (judge) gates.push(d.gate);
      drafts.set(`child:${item.i}` as OperationId, (await createDraftHash(d.draft)).canonicalDraftJson);
      steps.push({ core: d.core, specs: d.specs, protocolFeeLamports: 0n });
    }
    if (rootState.state === 'none' || rootState.state === 'retry') {
      const d = await draftV1Composite(deps, { ...input, components }, projected, coherence?.slot ?? slot, coherence);
      firstPriceCost = { ...d.firstPriceCost, maxRefreshFeeLamports: childFees + d.firstPriceCost.maxRefreshFeeLamports };
      rootTolerance = d.tolerance;
      if (d.contextSlot > fundingSlot) fundingSlot = d.contextSlot;
      drafts.set('root', (await createDraftHash(d.draft)).canonicalDraftJson);
      const gate = await d.gate();
      compositeFitOf(input.authority, d.core, gate.refresh, d.mode7, gate.parts);
      if (judge) gates.push(gate);
      // Paid children are historical receipts; only pending packets must match the root pricing frame: an allowance-covered ticker
      // reserves its allowance and burns nothing, a paid one burns its exact tariff through the same collateral binding.
      const burnOf = (specs: readonly Spec[]) => specs.find((spec) => spec.kind === 'spl-token-burn-checked');
      const reserves = (specs: readonly Spec[]) => specs.some((spec) => 'codec' in spec && spec.codec === 'one-char-allowance-v1');
      const binding = burnOf(d.specs) ?? steps.map((step) => burnOf(step.specs)).find(Boolean);
      for (const [index, item] of (input.allowCollateralFunding ? pending : []).entries()) {
        const ticker = input.components[item.i]!.createClassic!.ticker, specs = steps[index]!.specs, burn = burnOf(specs);
        if (ticker.length === 1 ? burn || !reserves(specs) : !burn || !binding
          || burn.amountRaw !== computeMimirV1TickerTariff(d.priced.collateralAmountRaw, ticker, d.priced.tickerTierTenths)
          || burn.mint !== binding.mint || burn.address !== binding.address || burn.authority !== binding.authority
          || burn.tokenProgram !== binding.tokenProgram || burn.decimals !== binding.decimals) {
          throw new ReviewIntentChangedError('Composite pricing changed; prepare a new review before purchasing collateral');
        }
      }
      steps.push(d);
    } else if (pending.length) {
      throw new ReviewIntentChangedError('Composite pricing changed; prepare a new review before purchasing collateral');
    }
    const ids: OperationId[] = [...pending.map(({ i }) => `child:${i}` as OperationId),
      ...(rootState.state === 'none' || rootState.state === 'retry' ? ['root' as const] : [])];
    const preview = { intentHash: intent.draftHash,
      state: { schema: 'mimir-beta-composite-journey-state' as const, version: 1 as const, intentHash: intent.draftHash,
        inputRevision: args.state?.inputRevision ?? 0, operations: await operationStates() },
      root: { feedId: target.feedId, feed: target.composite, identityAsset: input.identity.asset, ticker: input.ticker,
        stepIds: ['composite:activate' as const], fusedComposite: undefined as never },
      packets: ids.map((operationId) => ({ operationId, stepId: operationId === 'root' ? 'composite:activate' as const : 'classic:activate' as const,
        bytes: 0, accounts: 0, instructions: 0, signatures: 0 })) };
    const verdicts: Gated[] = [];
    for (const gate of gates) verdicts.push(await gate());
    unchecked = verdicts.map((v) => v.unchecked).filter(Boolean).join('; ') || undefined;
    if (judge && (rootState.state === 'none' || rootState.state === 'retry')) gated = verdicts.at(-1);
    remainingCosts = await requireFunding(coherence?.dependencies ?? deps, input, { draftHash: intent.draftHash, compositeJourney: preview, ...firstPriceCost,
      ...(unchecked ? { unchecked } : {}), ...(verdicts.some((v) => v.split) ? { splitFirstPrice: true } : {}) }, steps, fundingSlot, coherence, rootTolerance);
  }
  if (action === 'review-next-step' && pending.length) {
    const { i, variant, receipts, retry } = pending[0]!;
    const prepared = await prepareV1SimpleFeed(deps, childArgs(i, variant, receipts));
    if (retry && prepared.next) await assertV1Replacement(receipts[0]!, prepared.next.review as ReviewedCreate);
    drafts.set(`child:${i}` as OperationId, prepared.canonicalDraftJson);
    if (retry) action = 'retry-once';
    next = wrap(`child:${i}` as OperationId, prepared);
  }
  if (!next && action === 'review-next-step') {
    const { state, slot } = rootState;
    if (state === 'pending' || state === 'confirmed' || state === 'blocked') action = state === 'blocked' ? 'blocked' : 'await-finality';
    else {
      const prepared = await prepareV1CompositeFeed(deps, { ...input, ...(coherence ? { fundingContext: coherence.context } : {}), fullCollateralPurchase: false, components, ...(state === 'none' ? {} : { receipts: rootReceipts }),
        ...(slot === undefined ? {} : { landedSlot: slot }), ...(gated ? { gated } : {}) } as PrepareCompositeFeedArgs);
      drafts.set('root', prepared.canonicalDraftJson);
      unchecked ??= prepared.unchecked;
      if (prepared.next) {
        firstPriceCost = { maxRefreshFeeLamports: prepared.maxRefreshFeeLamports!, refreshRows: prepared.refreshRows! };
        if (state === 'retry') await assertV1Replacement(rootReceipts[0]!, prepared.next.review as ReviewedCreate);
        next = wrap('root', prepared);
        if (state === 'retry') action = 'retry-once';
      } else action = state === 'finalized' && allFinal ? 'complete' : 'await-finality';
    }
  }
  const operations = await operationStates();
  const remaining = ids.filter((id) => !receiptsOf(id).length);
  const packet = (id: OperationId) => next?.operationId === id ? { bytes: next.preparedStep.transaction.serializedTransaction.length,
    accounts: next.preparedStep.transaction.packet.accountCount, instructions: next.preparedStep.transaction.packet.instructionCount,
    signatures: next.preparedStep.transaction.packet.signatureCount } : { bytes: 0, accounts: 0, instructions: 0, signatures: 0 };
  const [adminConfig] = await findMimirV1AdminConfigPda(program);
  const adminReader = new FinalizedRpcReader((coherence?.dependencies ?? deps).rpc as never, 'confirmed');
  const admin = terminal ? undefined : await decodeMimirBetaAdminContext(adminConfig, (await adminReader.accounts([adminConfig])).value[0]?.data ?? new Uint8Array());
  const tickers = remaining.map((id) => id === 'root' ? input.ticker : input.components[Number(id.slice(6))]!.createClassic!.ticker);
  return { schema: 'mimir-beta-prepared-composite-journey', version: 1, canonicalIntentJson: intent.canonicalDraftJson, intentHash: intent.draftHash,
    state: { schema: 'mimir-beta-composite-journey-state', version: 1, intentHash: intent.draftHash, inputRevision: args.state?.inputRevision ?? 0, operations },
    root: { feedId: target.feedId, feed: target.composite, identityAsset: input.identity.asset, ticker: input.ticker, stepIds: ['composite:activate'],
      fusedComposite: undefined as never },
    packets: remaining.map((operationId) => ({ operationId, stepId: operationId === 'root' ? 'composite:activate' : 'classic:activate', ...packet(operationId) })),
    action, reusedComponentIndexes: [], remainingCollateralRaw: terminal ? 0n : tickers.reduce((sum, t) => sum + computeMimirV1TickerTariff(admin!.collateralAmountRaw, t, admin!.tickerTierTenths), 0n),
    remainingOneCharActivations: tickers.filter((t) => t.length === 1).length, ...firstPriceCost, fundingCosts: remainingCosts, peakTemporaryLamports: remainingCosts ? 0n : null,
    retainedAccountRentLamports: remainingCosts?.accountRentLamports ?? null, next, childBatch: null, ...(unchecked ? { unchecked } : {}) };
}
