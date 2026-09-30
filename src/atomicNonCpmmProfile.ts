import {
  AddressLookupTableAccount,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  createRefreshMeteoraDlmmSourceAndFeedTwapInstruction,
  createRefreshMeteoraRaydiumClmmSourcesAndFeedTwapInstruction,
  createRefreshOrcaMeteoraDlmmSourcesAndFeedTwapInstruction,
  createRefreshOrcaMeteoraRaydiumClmmSourcesAndFeedTwapInstruction,
  createRefreshOrcaRaydiumClmmSourcesAndFeedTwapInstruction,
  createRefreshOrcaWhirlpoolSourceAndFeedTwapInstruction,
  createRefreshRaydiumClmmSourceAndFeedTwapInstruction,
} from "./instructions.js";
import type {
  RefreshSourceRingFromCpmmArgs,
  RefreshTwapPolicy,
} from "./types.js";
import {
  canonicalListIncludes,
  freshStringList,
} from "./internal/canonicalAuthority.js";

export const ATOMIC_NON_CPMM_PACKET_LIMIT_BYTES = 1232;
export const ATOMIC_NON_CPMM_SYNTHETIC_BLOCKHASH =
  "11111111111111111111111111111111";

export type AtomicNonCpmmSourceFamily =
  | "orca-whirlpool"
  | "meteora-dlmm"
  | "raydium-clmm";

export type AtomicNonCpmmCanonicalSourceSetKey =
  | "orca-whirlpool"
  | "meteora-dlmm"
  | "raydium-clmm"
  | "orca-whirlpool+meteora-dlmm"
  | "orca-whirlpool+raydium-clmm"
  | "meteora-dlmm+raydium-clmm"
  | "orca-whirlpool+meteora-dlmm+raydium-clmm";

export type AtomicNonCpmmSourceSetKey =
  | "orca-whirlpool"
  | "meteora-dlmm"
  | "raydium-clmm"
  | "orca-whirlpool+raydium-clmm"
  | "meteora-dlmm+raydium-clmm"
  | "orca-whirlpool+meteora-dlmm"
  | "orca-whirlpool+meteora-dlmm+raydium-clmm";

export const ALL_ATOMIC_NON_CPMM_SOURCE_SETS: readonly AtomicNonCpmmCanonicalSourceSetKey[] =
  freshStringList("ALL_ATOMIC_NON_CPMM_SOURCE_SETS");

export const SUPPORTED_ATOMIC_NON_CPMM_SOURCE_SETS: readonly AtomicNonCpmmSourceSetKey[] =
  freshStringList("SUPPORTED_ATOMIC_NON_CPMM_SOURCE_SETS");

export const PRODUCTION_PRIORITY_ATOMIC_NON_CPMM_SOURCE_FAMILIES: readonly AtomicNonCpmmSourceFamily[] =
  freshStringList("PRODUCTION_PRIORITY_ATOMIC_NON_CPMM_SOURCE_FAMILIES");

export const SUPPORT_ONLY_ATOMIC_NON_CPMM_SOURCE_FAMILIES: readonly AtomicNonCpmmSourceFamily[] =
  freshStringList("SUPPORT_ONLY_ATOMIC_NON_CPMM_SOURCE_FAMILIES");

export const PRODUCTION_PRIORITY_ATOMIC_NON_CPMM_SOURCE_SETS: readonly AtomicNonCpmmSourceSetKey[] =
  freshStringList("PRODUCTION_PRIORITY_ATOMIC_NON_CPMM_SOURCE_SETS");

export const SUPPORT_ONLY_ATOMIC_NON_CPMM_SOURCE_SETS: readonly AtomicNonCpmmCanonicalSourceSetKey[] =
  freshStringList("SUPPORT_ONLY_ATOMIC_NON_CPMM_SOURCE_SETS");

const FAMILY_ORDER: readonly AtomicNonCpmmSourceFamily[] =
  freshStringList("ATOMIC_NON_CPMM_FAMILY_ORDER");

export interface AtomicNonCpmmOrcaWhirlpoolAccounts {
  sourceRing: PublicKey;
  sourceConfig: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  whirlpool: PublicKey;
  whirlpoolsConfig: PublicKey;
}

export interface AtomicNonCpmmMeteoraDlmmAccounts {
  sourceRing: PublicKey;
  sourceConfig: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  lbPair: PublicKey;
  adapterVersion?: 0 | 1;
  token2022Mint?: PublicKey;
  activeBinArray: PublicKey;
}

export interface AtomicNonCpmmRaydiumClmmAccounts {
  sourceRing: PublicKey;
  sourceConfig: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  pool: PublicKey;
  ammConfig: PublicKey;
  lowerTickArray?: PublicKey;
  activeTickArray?: PublicKey;
  upperTickArray?: PublicKey;
}

export interface AtomicNonCpmmSourceAccounts {
  orcaWhirlpool?: AtomicNonCpmmOrcaWhirlpoolAccounts;
  meteoraDlmm?: AtomicNonCpmmMeteoraDlmmAccounts;
  raydiumClmm?: AtomicNonCpmmRaydiumClmmAccounts;
}

export interface BuildAtomicNonCpmmSourceSetInstructionArgs {
  sourceFamilies: readonly AtomicNonCpmmSourceFamily[];
  payer: PublicKey;
  feedTwap: PublicKey;
  feedConfig: PublicKey;
  sourcingPlan: PublicKey;
  sources: AtomicNonCpmmSourceAccounts;
  refreshes: Partial<Record<AtomicNonCpmmSourceFamily, RefreshSourceRingFromCpmmArgs>>;
  policy: RefreshTwapPolicy;
  programId?: PublicKey;
}

export interface AtomicNonCpmmBuiltInstruction {
  sourceSetKey: AtomicNonCpmmSourceSetKey;
  sourceFamilies: readonly AtomicNonCpmmSourceFamily[];
  instruction: TransactionInstruction;
}

export interface AtomicNonCpmmSourceSetExecutionResolution {
  sourceSetKey: AtomicNonCpmmCanonicalSourceSetKey;
  sourceFamilies: readonly AtomicNonCpmmSourceFamily[];
  supported: boolean;
  fixedFusedBuilderSupported: boolean;
  genericMultiInstructionPlanSupported: boolean;
  productionPriority: boolean;
  supportOnly: boolean;
  sourcePriority: "production-priority" | "support-only";
  supportLevel:
    | "onchain-fixed-builder"
    | "onchain-generic-multi-instruction-plan"
    | "unsupported-generic-arbitrary-source-set";
  blockingReason: string | null;
}

export interface AtomicNonCpmmSerializedProfile {
  bytes: number | null;
  fits: boolean;
  error: string | null;
}

export interface AtomicNonCpmmV0SerializedProfile
  extends AtomicNonCpmmSerializedProfile {
  staticAccountKeys: number | null;
  lookupTableCount: number | null;
  loadedWritableIndexes: number | null;
  loadedReadonlyIndexes: number | null;
  loadedAddressCount: number | null;
}

export interface AtomicNonCpmmInstructionSummary {
  dataBytes: number;
  accountMetas: number;
  writableMetas: number;
  signerMetas: number;
}

export interface ProfileAtomicNonCpmmInstructionsArgs {
  label: string;
  sourceFamilies: readonly AtomicNonCpmmSourceFamily[];
  strategy?: "fixed-fused-builder";
  instructions: readonly TransactionInstruction[];
  payer: PublicKey;
  lookupTableKey: PublicKey;
  lookupTableAuthority: PublicKey;
  packetLimitBytes?: number;
  recentBlockhash?: string;
}

export interface AtomicNonCpmmPacketProfile {
  label: string;
  sourceSetKey: AtomicNonCpmmCanonicalSourceSetKey;
  sourceFamilies: readonly AtomicNonCpmmSourceFamily[];
  strategy?: "fixed-fused-builder";
  instructionSummaries: readonly AtomicNonCpmmInstructionSummary[];
  v0NoAlt: AtomicNonCpmmV0SerializedProfile;
  v0WithAlt: AtomicNonCpmmV0SerializedProfile;
  altAddressCount: number;
  conclusion: string;
}

export interface ProfileAtomicNonCpmmSourceSetArgs
  extends BuildAtomicNonCpmmSourceSetInstructionArgs {
  consumerInstruction: TransactionInstruction;
  lookupTableKey: PublicKey;
  lookupTableAuthority: PublicKey;
  label?: string;
  packetLimitBytes?: number;
  recentBlockhash?: string;
}

function assertAtomicNonCpmmSourceFamily(
  family: string,
): asserts family is AtomicNonCpmmSourceFamily {
  if (
    family !== "orca-whirlpool" &&
    family !== "meteora-dlmm" &&
    family !== "raydium-clmm"
  ) {
    throw new Error("UnsupportedAtomicNonCpmmSourceFamily");
  }
}

export function normalizeAtomicNonCpmmSourceFamilies(
  sourceFamilies: readonly AtomicNonCpmmSourceFamily[],
): readonly AtomicNonCpmmSourceFamily[] {
  if (sourceFamilies.length === 0 || sourceFamilies.length > FAMILY_ORDER.length) {
    throw new Error("UnsupportedAtomicNonCpmmSourceSet");
  }
  const seen = new Set<AtomicNonCpmmSourceFamily>();
  for (const family of sourceFamilies) {
    assertAtomicNonCpmmSourceFamily(family);
    if (seen.has(family)) {
      throw new Error("DuplicateAtomicNonCpmmSourceFamily");
    }
    seen.add(family);
  }
  return FAMILY_ORDER.filter((family) => seen.has(family));
}

export function atomicNonCpmmCanonicalSourceSetKey(
  sourceFamilies: readonly AtomicNonCpmmSourceFamily[],
): AtomicNonCpmmCanonicalSourceSetKey {
  const normalized = normalizeAtomicNonCpmmSourceFamilies(sourceFamilies);
  const key = normalized.join("+") as AtomicNonCpmmCanonicalSourceSetKey;
  if (!canonicalListIncludes("ALL_ATOMIC_NON_CPMM_SOURCE_SETS", key)) {
    throw new Error("UnsupportedAtomicNonCpmmSourceSet");
  }
  return key;
}

export function isSupportedAtomicNonCpmmSourceSetKey(
  sourceSetKey: AtomicNonCpmmCanonicalSourceSetKey,
): sourceSetKey is AtomicNonCpmmSourceSetKey {
  return canonicalListIncludes("SUPPORTED_ATOMIC_NON_CPMM_SOURCE_SETS", sourceSetKey);
}

export function isProductionPriorityAtomicNonCpmmSourceSetKey(
  sourceSetKey: AtomicNonCpmmCanonicalSourceSetKey,
): sourceSetKey is AtomicNonCpmmSourceSetKey {
  return canonicalListIncludes(
    "PRODUCTION_PRIORITY_ATOMIC_NON_CPMM_SOURCE_SETS",
    sourceSetKey,
  );
}

export function isSupportOnlyAtomicNonCpmmSourceSetKey(
  sourceSetKey: AtomicNonCpmmCanonicalSourceSetKey,
): boolean {
  return canonicalListIncludes("SUPPORT_ONLY_ATOMIC_NON_CPMM_SOURCE_SETS", sourceSetKey);
}

export function resolveAtomicNonCpmmSourceSetExecution(
  sourceFamilies: readonly AtomicNonCpmmSourceFamily[],
): AtomicNonCpmmSourceSetExecutionResolution {
  const normalized = normalizeAtomicNonCpmmSourceFamilies(sourceFamilies);
  const sourceSetKey = atomicNonCpmmCanonicalSourceSetKey(normalized);
  const supportOnly = isSupportOnlyAtomicNonCpmmSourceSetKey(sourceSetKey);
  const fixedFusedBuilderSupported =
    isSupportedAtomicNonCpmmSourceSetKey(sourceSetKey);
  const genericMultiInstructionPlanSupported = !supportOnly;
  const supported =
    fixedFusedBuilderSupported || genericMultiInstructionPlanSupported;
  const productionPriority =
    isProductionPriorityAtomicNonCpmmSourceSetKey(sourceSetKey);
  return {
    sourceSetKey,
    sourceFamilies: normalized,
    supported,
    fixedFusedBuilderSupported,
    genericMultiInstructionPlanSupported,
    productionPriority,
    supportOnly,
    sourcePriority: productionPriority ? "production-priority" : "support-only",
    supportLevel: fixedFusedBuilderSupported
      ? "onchain-fixed-builder"
      : genericMultiInstructionPlanSupported
        ? "onchain-generic-multi-instruction-plan"
        : "unsupported-generic-arbitrary-source-set",
    blockingReason: supported ? null : "support-only-source-set-not-executable-v0-1",
  };
}

export function atomicNonCpmmSourceSetKey(
  sourceFamilies: readonly AtomicNonCpmmSourceFamily[],
): AtomicNonCpmmSourceSetKey {
  const sourceSetKey = atomicNonCpmmCanonicalSourceSetKey(sourceFamilies);
  if (!isSupportedAtomicNonCpmmSourceSetKey(sourceSetKey)) {
    throw new Error("UnsupportedAtomicNonCpmmSourceSet");
  }
  return sourceSetKey;
}

function requireRefresh(
  refreshes: Partial<Record<AtomicNonCpmmSourceFamily, RefreshSourceRingFromCpmmArgs>>,
  family: AtomicNonCpmmSourceFamily,
): RefreshSourceRingFromCpmmArgs {
  const refresh = refreshes[family];
  if (refresh == null) throw new Error("MissingAtomicNonCpmmRefreshArgs");
  return refresh;
}

function requireOrca(
  sources: AtomicNonCpmmSourceAccounts,
): AtomicNonCpmmOrcaWhirlpoolAccounts {
  if (sources.orcaWhirlpool == null) {
    throw new Error("MissingAtomicNonCpmmSourceAccounts");
  }
  return sources.orcaWhirlpool;
}

function requireMeteora(
  sources: AtomicNonCpmmSourceAccounts,
): AtomicNonCpmmMeteoraDlmmAccounts {
  if (sources.meteoraDlmm == null) {
    throw new Error("MissingAtomicNonCpmmSourceAccounts");
  }
  return sources.meteoraDlmm;
}

function requireRaydium(
  sources: AtomicNonCpmmSourceAccounts,
): AtomicNonCpmmRaydiumClmmAccounts {
  if (sources.raydiumClmm == null) {
    throw new Error("MissingAtomicNonCpmmSourceAccounts");
  }
  return sources.raydiumClmm;
}

function hasRouteableRaydiumClmmAccounts(
  raydiumClmm: AtomicNonCpmmRaydiumClmmAccounts,
): raydiumClmm is AtomicNonCpmmRaydiumClmmAccounts & {
  lowerTickArray: PublicKey;
  activeTickArray: PublicKey;
  upperTickArray: PublicKey;
} {
  return (
    raydiumClmm.lowerTickArray != null &&
    raydiumClmm.activeTickArray != null &&
    raydiumClmm.upperTickArray != null
  );
}

export function buildAtomicNonCpmmSourceSetInstruction(
  args: BuildAtomicNonCpmmSourceSetInstructionArgs,
): AtomicNonCpmmBuiltInstruction {
  const sourceFamilies = normalizeAtomicNonCpmmSourceFamilies(args.sourceFamilies);
  const sourceSetKey = atomicNonCpmmSourceSetKey(sourceFamilies);
  const common = {
    payer: args.payer,
    feedTwap: args.feedTwap,
    feedConfig: args.feedConfig,
    sourcingPlan: args.sourcingPlan,
    policy: args.policy,
    programId: args.programId,
  };

  switch (sourceSetKey) {
    case "orca-whirlpool": {
      const orca = requireOrca(args.sources);
      return {
        sourceSetKey,
        sourceFamilies,
        instruction: createRefreshOrcaWhirlpoolSourceAndFeedTwapInstruction({
          ...common,
          ...orca,
          refresh: requireRefresh(args.refreshes, "orca-whirlpool"),
        }),
      };
    }
    case "meteora-dlmm": {
      const meteora = requireMeteora(args.sources);
      return {
        sourceSetKey,
        sourceFamilies,
        instruction: createRefreshMeteoraDlmmSourceAndFeedTwapInstruction({
          ...common,
          ...meteora,
          refresh: requireRefresh(args.refreshes, "meteora-dlmm"),
        }),
      };
    }
    case "raydium-clmm": {
      const raydiumClmm = requireRaydium(args.sources);
      if (hasRouteableRaydiumClmmAccounts(raydiumClmm)) {
        throw new Error("RouteableRaydiumClmmRequiresExecutionPlan");
      }
      return {
        sourceSetKey,
        sourceFamilies,
        instruction: createRefreshRaydiumClmmSourceAndFeedTwapInstruction({
          ...common,
          ...raydiumClmm,
          refresh: requireRefresh(args.refreshes, "raydium-clmm"),
        }),
      };
    }
    case "orca-whirlpool+raydium-clmm": {
      const orca = requireOrca(args.sources);
      const raydiumClmm = requireRaydium(args.sources);
      return {
        sourceSetKey,
        sourceFamilies,
        instruction: createRefreshOrcaRaydiumClmmSourcesAndFeedTwapInstruction({
          ...common,
          orcaSourceRing: orca.sourceRing,
          orcaSourceConfig: orca.sourceConfig,
          orcaBaseVault: orca.baseVault,
          orcaQuoteVault: orca.quoteVault,
          orcaWhirlpool: orca.whirlpool,
          orcaWhirlpoolsConfig: orca.whirlpoolsConfig,
          raydiumClmmSourceRing: raydiumClmm.sourceRing,
          raydiumClmmSourceConfig: raydiumClmm.sourceConfig,
          raydiumClmmBaseVault: raydiumClmm.baseVault,
          raydiumClmmQuoteVault: raydiumClmm.quoteVault,
          raydiumClmmPool: raydiumClmm.pool,
          raydiumClmmAmmConfig: raydiumClmm.ammConfig,
          refreshes: [
            requireRefresh(args.refreshes, "orca-whirlpool"),
            requireRefresh(args.refreshes, "raydium-clmm"),
          ],
        }),
      };
    }
    case "meteora-dlmm+raydium-clmm": {
      const meteora = requireMeteora(args.sources);
      const raydiumClmm = requireRaydium(args.sources);
      return {
        sourceSetKey,
        sourceFamilies,
        instruction: createRefreshMeteoraRaydiumClmmSourcesAndFeedTwapInstruction({
          ...common,
          meteoraSourceRing: meteora.sourceRing,
          meteoraSourceConfig: meteora.sourceConfig,
          meteoraBaseVault: meteora.baseVault,
          meteoraQuoteVault: meteora.quoteVault,
          meteoraLbPair: meteora.lbPair,
          meteoraAdapterVersion: meteora.adapterVersion,
          meteoraToken2022Mint: meteora.token2022Mint,
          meteoraActiveBinArray: meteora.activeBinArray,
          raydiumClmmSourceRing: raydiumClmm.sourceRing,
          raydiumClmmSourceConfig: raydiumClmm.sourceConfig,
          raydiumClmmBaseVault: raydiumClmm.baseVault,
          raydiumClmmQuoteVault: raydiumClmm.quoteVault,
          raydiumClmmPool: raydiumClmm.pool,
          raydiumClmmAmmConfig: raydiumClmm.ammConfig,
          refreshes: [
            requireRefresh(args.refreshes, "meteora-dlmm"),
            requireRefresh(args.refreshes, "raydium-clmm"),
          ],
        }),
      };
    }
    case "orca-whirlpool+meteora-dlmm": {
      const orca = requireOrca(args.sources);
      const meteora = requireMeteora(args.sources);
      return {
        sourceSetKey,
        sourceFamilies,
        instruction: createRefreshOrcaMeteoraDlmmSourcesAndFeedTwapInstruction({
          ...common,
          orcaSourceRing: orca.sourceRing,
          orcaSourceConfig: orca.sourceConfig,
          orcaBaseVault: orca.baseVault,
          orcaQuoteVault: orca.quoteVault,
          orcaWhirlpool: orca.whirlpool,
          orcaWhirlpoolsConfig: orca.whirlpoolsConfig,
          meteoraSourceRing: meteora.sourceRing,
          meteoraSourceConfig: meteora.sourceConfig,
          meteoraBaseVault: meteora.baseVault,
          meteoraQuoteVault: meteora.quoteVault,
          meteoraLbPair: meteora.lbPair,
          meteoraAdapterVersion: meteora.adapterVersion,
          meteoraToken2022Mint: meteora.token2022Mint,
          meteoraActiveBinArray: meteora.activeBinArray,
          refreshes: [
            requireRefresh(args.refreshes, "orca-whirlpool"),
            requireRefresh(args.refreshes, "meteora-dlmm"),
          ],
        }),
      };
    }
    case "orca-whirlpool+meteora-dlmm+raydium-clmm": {
      const orca = requireOrca(args.sources);
      const meteora = requireMeteora(args.sources);
      const raydiumClmm = requireRaydium(args.sources);
      return {
        sourceSetKey,
        sourceFamilies,
        instruction: createRefreshOrcaMeteoraRaydiumClmmSourcesAndFeedTwapInstruction({
          ...common,
          orcaSourceRing: orca.sourceRing,
          orcaSourceConfig: orca.sourceConfig,
          orcaBaseVault: orca.baseVault,
          orcaQuoteVault: orca.quoteVault,
          orcaWhirlpool: orca.whirlpool,
          orcaWhirlpoolsConfig: orca.whirlpoolsConfig,
          meteoraSourceRing: meteora.sourceRing,
          meteoraSourceConfig: meteora.sourceConfig,
          meteoraBaseVault: meteora.baseVault,
          meteoraQuoteVault: meteora.quoteVault,
          meteoraLbPair: meteora.lbPair,
          meteoraAdapterVersion: meteora.adapterVersion,
          meteoraToken2022Mint: meteora.token2022Mint,
          meteoraActiveBinArray: meteora.activeBinArray,
          raydiumClmmSourceRing: raydiumClmm.sourceRing,
          raydiumClmmSourceConfig: raydiumClmm.sourceConfig,
          raydiumClmmBaseVault: raydiumClmm.baseVault,
          raydiumClmmQuoteVault: raydiumClmm.quoteVault,
          raydiumClmmPool: raydiumClmm.pool,
          raydiumClmmAmmConfig: raydiumClmm.ammConfig,
          refreshes: [
            requireRefresh(args.refreshes, "orca-whirlpool"),
            requireRefresh(args.refreshes, "meteora-dlmm"),
            requireRefresh(args.refreshes, "raydium-clmm"),
          ],
        }),
      };
    }
  }
}

function serializeErrorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.includes("offset")
    ? `TransactionTooLarge: ${message}`
    : message;
}

export function uniqueNonSignerInstructionKeys(
  instructions: readonly TransactionInstruction[],
): PublicKey[] {
  const seen = new Set<string>();
  const keys: PublicKey[] = [];
  for (const instruction of instructions) {
    for (const meta of instruction.keys) {
      if (meta.isSigner) continue;
      const key = meta.pubkey.toBase58();
      if (seen.has(key)) continue;
      seen.add(key);
      keys.push(meta.pubkey);
    }
  }
  return keys;
}

export function makeSyntheticLookupTable(args: {
  key: PublicKey;
  authority: PublicKey;
  addresses: readonly PublicKey[];
}): AddressLookupTableAccount {
  return new AddressLookupTableAccount({
    key: args.key,
    state: {
      deactivationSlot: BigInt("18446744073709551615"),
      lastExtendedSlot: 0,
      lastExtendedSlotStartIndex: 0,
      authority: args.authority,
      addresses: [...args.addresses],
    },
  });
}

export function serializedV0InstructionBytes(args: {
  instructions: readonly TransactionInstruction[];
  payer: PublicKey;
  lookupTables?: readonly AddressLookupTableAccount[];
  packetLimitBytes?: number;
  recentBlockhash?: string;
}): AtomicNonCpmmV0SerializedProfile {
  const packetLimitBytes =
    args.packetLimitBytes ?? ATOMIC_NON_CPMM_PACKET_LIMIT_BYTES;
  try {
    const message = new TransactionMessage({
      payerKey: args.payer,
      recentBlockhash:
        args.recentBlockhash ?? ATOMIC_NON_CPMM_SYNTHETIC_BLOCKHASH,
      instructions: [...args.instructions],
    }).compileToV0Message(args.lookupTables == null ? [] : [...args.lookupTables]);
    const tx = new VersionedTransaction(message);
    const bytes = tx.serialize().length;
    const loadedWritableIndexes = message.addressTableLookups.reduce(
      (sum, lookup) => sum + lookup.writableIndexes.length,
      0,
    );
    const loadedReadonlyIndexes = message.addressTableLookups.reduce(
      (sum, lookup) => sum + lookup.readonlyIndexes.length,
      0,
    );
    return {
      bytes,
      fits: bytes <= packetLimitBytes,
      error: null,
      staticAccountKeys: message.staticAccountKeys.length,
      lookupTableCount: message.addressTableLookups.length,
      loadedWritableIndexes,
      loadedReadonlyIndexes,
      loadedAddressCount: loadedWritableIndexes + loadedReadonlyIndexes,
    };
  } catch (err) {
    return {
      bytes: null,
      fits: false,
      error: serializeErrorMessage(err),
      staticAccountKeys: null,
      lookupTableCount: null,
      loadedWritableIndexes: null,
      loadedReadonlyIndexes: null,
      loadedAddressCount: null,
    };
  }
}

export function summarizeInstruction(
  instruction: TransactionInstruction,
): AtomicNonCpmmInstructionSummary {
  return {
    dataBytes: instruction.data.length,
    accountMetas: instruction.keys.length,
    writableMetas: instruction.keys.filter((meta) => meta.isWritable).length,
    signerMetas: instruction.keys.filter((meta) => meta.isSigner).length,
  };
}

export function profileAtomicNonCpmmInstructions(
  args: ProfileAtomicNonCpmmInstructionsArgs,
): AtomicNonCpmmPacketProfile {
  const sourceFamilies = normalizeAtomicNonCpmmSourceFamilies(args.sourceFamilies);
  const sourceSetKey = atomicNonCpmmCanonicalSourceSetKey(sourceFamilies);
  const lookupTable = makeSyntheticLookupTable({
    key: args.lookupTableKey,
    authority: args.lookupTableAuthority,
    addresses: uniqueNonSignerInstructionKeys(args.instructions),
  });
  const common = {
    instructions: args.instructions,
    payer: args.payer,
    packetLimitBytes: args.packetLimitBytes,
    recentBlockhash: args.recentBlockhash,
  };
  const v0NoAlt = serializedV0InstructionBytes(common);
  const v0WithAlt = serializedV0InstructionBytes({
    ...common,
    lookupTables: [lookupTable],
  });
  return {
    label: args.label,
    sourceSetKey,
    sourceFamilies,
    strategy: args.strategy,
    instructionSummaries: args.instructions.map(summarizeInstruction),
    v0NoAlt,
    v0WithAlt,
    altAddressCount: lookupTable.state.addresses.length,
    conclusion:
      v0WithAlt.fits
          ? "v0+ALT fits"
          : "v0+ALT does not fit with this consumer shape",
  };
}

export function profileAtomicNonCpmmSourceSet(
  args: ProfileAtomicNonCpmmSourceSetArgs,
): AtomicNonCpmmPacketProfile {
  const built = buildAtomicNonCpmmSourceSetInstruction(args);
  return profileAtomicNonCpmmInstructions({
    label: args.label ?? `${built.sourceSetKey} + consumer`,
    strategy: "fixed-fused-builder",
    sourceFamilies: built.sourceFamilies,
    instructions: [built.instruction, args.consumerInstruction],
    payer: args.payer,
    lookupTableKey: args.lookupTableKey,
    lookupTableAuthority: args.lookupTableAuthority,
    packetLimitBytes: args.packetLimitBytes,
    recentBlockhash: args.recentBlockhash,
  });
}
