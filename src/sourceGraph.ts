import { createHash } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { freshCanonicalAuthority } from "./internal/canonicalAuthority.js";
import {
  SPL_TOKEN_2022_PROGRAM_ID,
  sourceAdapterSupportsVersion,
  VERSION_V0,
  VERSION_V1,
} from "./constants.js";
import type { SourceConfigHeader } from "./types.js";

const {
  PUMPSWAP_FEE_PROGRAM_ID,
  PUMPSWAP_PROGRAM_ID,
  SPL_TOKEN_PROGRAM_ID: CANONICAL_SPL_TOKEN_PROGRAM_ID,
  SourceAdapterType,
} = freshCanonicalAuthority(PublicKey);

export type PubkeyInput = PublicKey | Uint8Array;

export interface CpmmSourceAccountsHashInput {
  sourceConfigAddress: PubkeyInput;
  sourceConfig: Pick<
    SourceConfigHeader,
    | "feedId"
    | "sourceIndex"
    | "adapterType"
    | "direction"
    | "adapterVersion"
    | "programId"
    | "poolOrMarket"
    | "baseVault"
    | "quoteVault"
    | "baseMint"
    | "quoteMint"
    | "tokenProgram"
    | "vaultAuthority"
  >;
  poolOrMarket?: PubkeyInput;
  baseVault?: PubkeyInput;
  quoteVault?: PubkeyInput;
}

export interface OrcaWhirlpoolSourceAccountsHashInput
  extends CpmmSourceAccountsHashInput {
  whirlpoolsConfig: PubkeyInput;
}

export interface OrcaWhirlpoolRouteableSourceAccountsHashInput
  extends OrcaWhirlpoolSourceAccountsHashInput {
  lowerTickArray: PubkeyInput;
  activeTickArray: PubkeyInput;
  upperTickArray: PubkeyInput;
}

export interface MeteoraDlmmSourceAccountsHashInput
  extends CpmmSourceAccountsHashInput {
  activeBinArray: PubkeyInput;
  /** Required only for DLMM V1; omitted to preserve V0 hash bytes. */
  token2022Mint?: PubkeyInput;
}

export interface MeteoraDlmmRouteableSourceAccountsHashInput
  extends MeteoraDlmmSourceAccountsHashInput {
  lowerBinArray: PubkeyInput;
  upperBinArray: PubkeyInput;
}

export type MeteoraDammV2SourceAccountsHashInput = CpmmSourceAccountsHashInput;

export type RaydiumClmmSourceAccountsHashInput = CpmmSourceAccountsHashInput;

export type PumpSwapSourceAccountsHashInput = CpmmSourceAccountsHashInput;

export interface RaydiumClmmRouteableSourceAccountsHashInput
  extends RaydiumClmmSourceAccountsHashInput {
  lowerTickArray: PubkeyInput;
  activeTickArray: PubkeyInput;
  upperTickArray: PubkeyInput;
  /** Required for the CLMM Token-2022 V1 routeable policy. */
  token2022Mint?: PubkeyInput;
}

export interface OpenBookRouteableSourceAccountsHashInput {
  sourceConfigAddress: PubkeyInput;
  sourceConfig: Pick<
    SourceConfigHeader,
    | "feedId"
    | "sourceIndex"
    | "adapterType"
    | "direction"
    | "adapterVersion"
    | "programId"
    | "poolOrMarket"
    | "baseVault"
    | "quoteVault"
    | "baseMint"
    | "quoteMint"
    | "tokenProgram"
    | "vaultAuthority"
  >;
  market: PubkeyInput;
  bids: PubkeyInput;
  asks: PubkeyInput;
  eventHeap: PubkeyInput;
}

export type SourceAccountsHashInput =
  | CpmmSourceAccountsHashInput
  | OrcaWhirlpoolSourceAccountsHashInput
  | OrcaWhirlpoolRouteableSourceAccountsHashInput
  | MeteoraDlmmSourceAccountsHashInput
  | MeteoraDlmmRouteableSourceAccountsHashInput
  | MeteoraDammV2SourceAccountsHashInput
  | RaydiumClmmRouteableSourceAccountsHashInput
  | OpenBookRouteableSourceAccountsHashInput;

function bytes32(value: PubkeyInput, name: string): Buffer {
  const bytes = value instanceof PublicKey ? value.toBuffer() : Buffer.from(value);
  if (bytes.length !== 32) throw new Error(`${name}Expected32Bytes`);
  return bytes;
}

function oneByte(value: number, name: string): Buffer {
  if (!Number.isInteger(value) || value < 0 || value > 255) {
    throw new Error(`Invalid${name}`);
  }
  return Buffer.from([value]);
}

function u16le(value: number, name: string): Buffer {
  if (!Number.isInteger(value) || value < 0 || value > 65_535) {
    throw new Error(`Invalid${name}`);
  }
  const out = Buffer.alloc(2);
  out.writeUInt16LE(value, 0);
  return out;
}

export function computeCpmmSourceAccountsHash(
  input: CpmmSourceAccountsHashInput,
): Buffer {
  const source = input.sourceConfig;
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_ACCOUNTS_V1", "ascii"));
  hasher.update(bytes32(source.feedId, "FeedId"));
  hasher.update(oneByte(source.sourceIndex, "SourceIndex"));
  hasher.update(oneByte(source.adapterType, "AdapterType"));
  hasher.update(oneByte(source.direction, "Direction"));
  hasher.update(u16le(source.adapterVersion, "AdapterVersion"));
  hasher.update(bytes32(input.sourceConfigAddress, "SourceConfigAddress"));
  hasher.update(bytes32(source.programId, "ProgramId"));
  hasher.update(bytes32(input.poolOrMarket ?? source.poolOrMarket, "PoolOrMarket"));
  hasher.update(bytes32(input.baseVault ?? source.baseVault, "BaseVault"));
  hasher.update(bytes32(input.quoteVault ?? source.quoteVault, "QuoteVault"));
  hasher.update(bytes32(source.baseMint, "BaseMint"));
  hasher.update(bytes32(source.quoteMint, "QuoteMint"));
  hasher.update(bytes32(source.tokenProgram, "TokenProgram"));
  hasher.update(bytes32(source.vaultAuthority, "VaultAuthority"));
  return hasher.digest();
}

export function computePumpSwapSourceAccountsHash(
  input: PumpSwapSourceAccountsHashInput,
): Buffer {
  const source = input.sourceConfig;
  const [globalConfig] = PublicKey.findProgramAddressSync(
    [Buffer.from("global_config")],
    PUMPSWAP_PROGRAM_ID,
  );
  const [feeConfig] = PublicKey.findProgramAddressSync(
    [Buffer.from("fee_config"), PUMPSWAP_PROGRAM_ID.toBuffer()],
    PUMPSWAP_FEE_PROGRAM_ID,
  );
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_PUMPSWAP_ACCOUNTS_V1", "ascii"));
  hasher.update(bytes32(source.feedId, "FeedId"));
  hasher.update(oneByte(source.sourceIndex, "SourceIndex"));
  hasher.update(oneByte(source.adapterType, "AdapterType"));
  hasher.update(u16le(source.adapterVersion, "AdapterVersion"));
  hasher.update(oneByte(source.direction, "Direction"));
  hasher.update(bytes32(input.sourceConfigAddress, "SourceConfigAddress"));
  hasher.update(bytes32(source.programId, "ProgramId"));
  hasher.update(bytes32(input.poolOrMarket ?? source.poolOrMarket, "PoolOrMarket"));
  hasher.update(bytes32(source.baseMint, "BaseMint"));
  hasher.update(bytes32(source.quoteMint, "QuoteMint"));
  hasher.update(bytes32(input.baseVault ?? source.baseVault, "BaseVault"));
  hasher.update(bytes32(input.quoteVault ?? source.quoteVault, "QuoteVault"));
  hasher.update(globalConfig.toBuffer());
  hasher.update(feeConfig.toBuffer());
  hasher.update(bytes32(source.tokenProgram, "BaseTokenProgram"));
  hasher.update(CANONICAL_SPL_TOKEN_PROGRAM_ID.toBuffer());
  hasher.update(bytes32(source.vaultAuthority, "VaultAuthority"));
  return hasher.digest();
}

export function computeOrcaWhirlpoolSourceAccountsHash(
  input: OrcaWhirlpoolSourceAccountsHashInput,
): Buffer {
  const source = input.sourceConfig;
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_ACCOUNTS_ORCA_WHIRLPOOL_V1", "ascii"));
  hasher.update(bytes32(source.feedId, "FeedId"));
  hasher.update(oneByte(source.sourceIndex, "SourceIndex"));
  hasher.update(oneByte(source.adapterType, "AdapterType"));
  hasher.update(oneByte(source.direction, "Direction"));
  hasher.update(u16le(source.adapterVersion, "AdapterVersion"));
  hasher.update(bytes32(input.sourceConfigAddress, "SourceConfigAddress"));
  hasher.update(bytes32(source.programId, "ProgramId"));
  hasher.update(bytes32(input.poolOrMarket ?? source.poolOrMarket, "PoolOrMarket"));
  hasher.update(bytes32(input.whirlpoolsConfig, "WhirlpoolsConfig"));
  hasher.update(bytes32(input.baseVault ?? source.baseVault, "BaseVault"));
  hasher.update(bytes32(input.quoteVault ?? source.quoteVault, "QuoteVault"));
  hasher.update(bytes32(source.baseMint, "BaseMint"));
  hasher.update(bytes32(source.quoteMint, "QuoteMint"));
  hasher.update(bytes32(source.tokenProgram, "TokenProgram"));
  hasher.update(bytes32(source.vaultAuthority, "VaultAuthority"));
  return hasher.digest();
}

export function computeOrcaWhirlpoolRouteableSourceAccountsHash(
  input: OrcaWhirlpoolRouteableSourceAccountsHashInput,
): Buffer {
  const source = input.sourceConfig;
  const hasher = createHash("sha256");
  hasher.update(
    Buffer.from("MIMIR_ACCOUNTS_ORCA_WHIRLPOOL_ROUTEABLE_V1", "ascii"),
  );
  hasher.update(bytes32(source.feedId, "FeedId"));
  hasher.update(oneByte(source.sourceIndex, "SourceIndex"));
  hasher.update(oneByte(source.adapterType, "AdapterType"));
  hasher.update(oneByte(source.direction, "Direction"));
  hasher.update(u16le(source.adapterVersion, "AdapterVersion"));
  hasher.update(bytes32(input.sourceConfigAddress, "SourceConfigAddress"));
  hasher.update(bytes32(source.programId, "ProgramId"));
  hasher.update(bytes32(input.poolOrMarket ?? source.poolOrMarket, "PoolOrMarket"));
  hasher.update(bytes32(input.whirlpoolsConfig, "WhirlpoolsConfig"));
  hasher.update(bytes32(input.lowerTickArray, "LowerTickArray"));
  hasher.update(bytes32(input.activeTickArray, "ActiveTickArray"));
  hasher.update(bytes32(input.upperTickArray, "UpperTickArray"));
  hasher.update(bytes32(input.baseVault ?? source.baseVault, "BaseVault"));
  hasher.update(bytes32(input.quoteVault ?? source.quoteVault, "QuoteVault"));
  hasher.update(bytes32(source.baseMint, "BaseMint"));
  hasher.update(bytes32(source.quoteMint, "QuoteMint"));
  hasher.update(bytes32(source.tokenProgram, "TokenProgram"));
  hasher.update(bytes32(source.vaultAuthority, "VaultAuthority"));
  return hasher.digest();
}

export function computeMeteoraDlmmSourceAccountsHash(
  input: MeteoraDlmmSourceAccountsHashInput,
): Buffer {
  const source = input.sourceConfig;
  const token2022Mint = meteoraDlmmToken2022Mint(input);
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_ACCOUNTS_METEORA_DLMM_V1", "ascii"));
  hasher.update(bytes32(source.feedId, "FeedId"));
  hasher.update(oneByte(source.sourceIndex, "SourceIndex"));
  hasher.update(oneByte(source.adapterType, "AdapterType"));
  hasher.update(oneByte(source.direction, "Direction"));
  hasher.update(u16le(source.adapterVersion, "AdapterVersion"));
  hasher.update(bytes32(input.sourceConfigAddress, "SourceConfigAddress"));
  hasher.update(bytes32(source.programId, "ProgramId"));
  hasher.update(bytes32(input.poolOrMarket ?? source.poolOrMarket, "LbPair"));
  if (token2022Mint !== null) hasher.update(token2022Mint);
  hasher.update(bytes32(input.activeBinArray, "ActiveBinArray"));
  hasher.update(bytes32(input.baseVault ?? source.baseVault, "BaseVault"));
  hasher.update(bytes32(input.quoteVault ?? source.quoteVault, "QuoteVault"));
  hasher.update(bytes32(source.baseMint, "BaseMint"));
  hasher.update(bytes32(source.quoteMint, "QuoteMint"));
  hasher.update(bytes32(source.tokenProgram, "TokenProgram"));
  hasher.update(bytes32(source.vaultAuthority, "VaultAuthority"));
  return hasher.digest();
}

export function computeMeteoraDlmmRouteableSourceAccountsHash(
  input: MeteoraDlmmRouteableSourceAccountsHashInput,
): Buffer {
  const source = input.sourceConfig;
  const token2022Mint = meteoraDlmmToken2022Mint(input);
  const hasher = createHash("sha256");
  hasher.update(
    Buffer.from("MIMIR_ACCOUNTS_METEORA_DLMM_ROUTEABLE_V1", "ascii"),
  );
  hasher.update(bytes32(source.feedId, "FeedId"));
  hasher.update(oneByte(source.sourceIndex, "SourceIndex"));
  hasher.update(oneByte(source.adapterType, "AdapterType"));
  hasher.update(oneByte(source.direction, "Direction"));
  hasher.update(u16le(source.adapterVersion, "AdapterVersion"));
  hasher.update(bytes32(input.sourceConfigAddress, "SourceConfigAddress"));
  hasher.update(bytes32(source.programId, "ProgramId"));
  hasher.update(bytes32(input.poolOrMarket ?? source.poolOrMarket, "LbPair"));
  if (token2022Mint !== null) hasher.update(token2022Mint);
  hasher.update(bytes32(input.lowerBinArray, "LowerBinArray"));
  hasher.update(bytes32(input.activeBinArray, "ActiveBinArray"));
  hasher.update(bytes32(input.upperBinArray, "UpperBinArray"));
  hasher.update(bytes32(input.baseVault ?? source.baseVault, "BaseVault"));
  hasher.update(bytes32(input.quoteVault ?? source.quoteVault, "QuoteVault"));
  hasher.update(bytes32(source.baseMint, "BaseMint"));
  hasher.update(bytes32(source.quoteMint, "QuoteMint"));
  hasher.update(bytes32(source.tokenProgram, "TokenProgram"));
  hasher.update(bytes32(source.vaultAuthority, "VaultAuthority"));
  return hasher.digest();
}

function meteoraDlmmToken2022Mint(input: MeteoraDlmmSourceAccountsHashInput): Buffer | null {
  const source = input.sourceConfig;
  if (!sourceAdapterSupportsVersion(source.adapterType, source.adapterVersion) || source.adapterType !== SourceAdapterType.MeteoraDlmm) {
    throw new Error("UnsupportedMeteoraDlmmAdapterVersion");
  }
  if (source.adapterVersion === VERSION_V0) {
    if (input.token2022Mint !== undefined) throw new Error("UnexpectedToken2022Mint");
    return null;
  }
  if (input.token2022Mint === undefined) throw new Error("MissingToken2022Mint");
  const mint = bytes32(input.token2022Mint, "Token2022Mint");
  const base = bytes32(source.baseMint, "BaseMint"), quote = bytes32(source.quoteMint, "QuoteMint");
  if (base.equals(mint) === quote.equals(mint) || !bytes32(source.tokenProgram, "TokenProgram").equals(SPL_TOKEN_2022_PROGRAM_ID.toBuffer())) {
    throw new Error("InvalidToken2022Mint");
  }
  return mint;
}

export function computeMeteoraDammV2SourceAccountsHash(
  input: MeteoraDammV2SourceAccountsHashInput,
): Buffer {
  const source = input.sourceConfig;
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_ACCOUNTS_METEORA_DAMM_V2_V1", "ascii"));
  hasher.update(bytes32(source.feedId, "FeedId"));
  hasher.update(oneByte(source.sourceIndex, "SourceIndex"));
  hasher.update(oneByte(source.adapterType, "AdapterType"));
  hasher.update(oneByte(source.direction, "Direction"));
  hasher.update(u16le(source.adapterVersion, "AdapterVersion"));
  hasher.update(bytes32(input.sourceConfigAddress, "SourceConfigAddress"));
  hasher.update(bytes32(source.programId, "ProgramId"));
  hasher.update(bytes32(input.poolOrMarket ?? source.poolOrMarket, "Pool"));
  hasher.update(bytes32(input.baseVault ?? source.baseVault, "BaseVault"));
  hasher.update(bytes32(input.quoteVault ?? source.quoteVault, "QuoteVault"));
  hasher.update(bytes32(source.baseMint, "BaseMint"));
  hasher.update(bytes32(source.quoteMint, "QuoteMint"));
  hasher.update(bytes32(source.tokenProgram, "TokenProgram"));
  hasher.update(bytes32(source.vaultAuthority, "VaultAuthority"));
  return hasher.digest();
}

export function computeRaydiumClmmSourceAccountsHash(
  input: CpmmSourceAccountsHashInput,
): Buffer {
  const source = input.sourceConfig;
  if (source.adapterVersion !== VERSION_V0) {
    throw new Error("RaydiumClmmV1RequiresRouteableAccounts");
  }
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_ACCOUNTS_RAYDIUM_CLMM_V1", "ascii"));
  hasher.update(bytes32(source.feedId, "FeedId"));
  hasher.update(oneByte(source.sourceIndex, "SourceIndex"));
  hasher.update(oneByte(source.adapterType, "AdapterType"));
  hasher.update(oneByte(source.direction, "Direction"));
  hasher.update(u16le(source.adapterVersion, "AdapterVersion"));
  hasher.update(bytes32(input.sourceConfigAddress, "SourceConfigAddress"));
  hasher.update(bytes32(source.programId, "ProgramId"));
  hasher.update(bytes32(input.poolOrMarket ?? source.poolOrMarket, "PoolOrMarket"));
  hasher.update(bytes32(input.baseVault ?? source.baseVault, "BaseVault"));
  hasher.update(bytes32(input.quoteVault ?? source.quoteVault, "QuoteVault"));
  hasher.update(bytes32(source.baseMint, "BaseMint"));
  hasher.update(bytes32(source.quoteMint, "QuoteMint"));
  hasher.update(bytes32(source.tokenProgram, "TokenProgram"));
  hasher.update(bytes32(source.vaultAuthority, "VaultAuthority"));
  return hasher.digest();
}

export function computeRaydiumClmmRouteableSourceAccountsHash(
  input: RaydiumClmmRouteableSourceAccountsHashInput,
): Buffer {
  const source = input.sourceConfig;
  if (!sourceAdapterSupportsVersion(source.adapterType, source.adapterVersion)) {
    throw new Error("UnsupportedSourceAdapterVersion");
  }
  let token2022Mint: Buffer | null = null;
  if (source.adapterVersion === VERSION_V0) {
    if (input.token2022Mint !== undefined) {
      throw new Error("UnexpectedToken2022Mint");
    }
  } else if (source.adapterVersion === VERSION_V1) {
    if (input.token2022Mint === undefined) {
      throw new Error("MissingToken2022Mint");
    }
    token2022Mint = bytes32(input.token2022Mint, "Token2022Mint");
    const baseMint = bytes32(source.baseMint, "BaseMint");
    const quoteMint = bytes32(source.quoteMint, "QuoteMint");
    const baseMatches = baseMint.equals(token2022Mint);
    const quoteMatches = quoteMint.equals(token2022Mint);
    if (baseMatches === quoteMatches) {
      throw new Error("InvalidToken2022Mint");
    }
    if (!bytes32(source.tokenProgram, "TokenProgram").equals(SPL_TOKEN_2022_PROGRAM_ID.toBuffer())) {
      throw new Error("InvalidToken2022Program");
    }
  }
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_ACCOUNTS_RAYDIUM_CLMM_ROUTEABLE_V1", "ascii"));
  hasher.update(bytes32(source.feedId, "FeedId"));
  hasher.update(oneByte(source.sourceIndex, "SourceIndex"));
  hasher.update(oneByte(source.adapterType, "AdapterType"));
  hasher.update(oneByte(source.direction, "Direction"));
  hasher.update(u16le(source.adapterVersion, "AdapterVersion"));
  hasher.update(bytes32(input.sourceConfigAddress, "SourceConfigAddress"));
  hasher.update(bytes32(source.programId, "ProgramId"));
  hasher.update(bytes32(input.poolOrMarket ?? source.poolOrMarket, "PoolOrMarket"));
  if (token2022Mint !== null) hasher.update(token2022Mint);
  hasher.update(bytes32(input.lowerTickArray, "LowerTickArray"));
  hasher.update(bytes32(input.activeTickArray, "ActiveTickArray"));
  hasher.update(bytes32(input.upperTickArray, "UpperTickArray"));
  hasher.update(bytes32(input.baseVault ?? source.baseVault, "BaseVault"));
  hasher.update(bytes32(input.quoteVault ?? source.quoteVault, "QuoteVault"));
  hasher.update(bytes32(source.baseMint, "BaseMint"));
  hasher.update(bytes32(source.quoteMint, "QuoteMint"));
  hasher.update(bytes32(source.tokenProgram, "TokenProgram"));
  hasher.update(bytes32(source.vaultAuthority, "VaultAuthority"));
  return hasher.digest();
}

export function computeSingleExecutableSourceAccountsHash(
  input: SourceAccountsHashInput,
): Buffer {
  const adapterType = input.sourceConfig.adapterType;
  if (adapterType === SourceAdapterType.OrcaWhirlpool) {
    if (!("whirlpoolsConfig" in input)) {
      throw new Error("MissingOrcaWhirlpoolAccountsHashInput");
    }
    return computeOrcaWhirlpoolSourceAccountsHash(input);
  }
  if (adapterType === SourceAdapterType.MeteoraDlmm) {
    if (!("activeBinArray" in input)) {
      throw new Error("MissingMeteoraDlmmAccountsHashInput");
    }
    return computeMeteoraDlmmSourceAccountsHash(input);
  }
  if (adapterType === SourceAdapterType.MeteoraDammV2) {
    return computeMeteoraDammV2SourceAccountsHash(
      input as MeteoraDammV2SourceAccountsHashInput,
    );
  }
  if (adapterType === SourceAdapterType.RaydiumClmm) {
    return "lowerTickArray" in input &&
      "activeTickArray" in input &&
      "upperTickArray" in input
      ? computeRaydiumClmmRouteableSourceAccountsHash(input)
      : computeRaydiumClmmSourceAccountsHash(
          input as RaydiumClmmSourceAccountsHashInput,
        );
  }
  if (adapterType === SourceAdapterType.RaydiumCpmm) {
    return computeCpmmSourceAccountsHash(input as CpmmSourceAccountsHashInput);
  }
  throw new Error("UnsupportedExecutableSourceAccountsHashInput");
}

export function computeRetainedRingSourcesAccountsHash(
  inputs: readonly SourceAccountsHashInput[],
): Buffer {
  if (inputs.length < 2 || inputs.length > 8) {
    throw new Error("InvalidRetainedRingSourceCount");
  }
  const sorted = [...inputs].sort(
    (a, b) => a.sourceConfig.sourceIndex - b.sourceConfig.sourceIndex,
  );
  const feedId = bytes32(sorted[0]!.sourceConfig.feedId, "FeedId");
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_ACCOUNTS_RETAINED_RINGS_V1", "ascii"));
  hasher.update(feedId);
  hasher.update(oneByte(sorted.length, "SourceCount"));
  let previous = -1;
  for (const input of sorted) {
    const source = input.sourceConfig;
    if (source.sourceIndex <= previous) {
      throw new Error("InvalidRetainedRingSourceOrder");
    }
    if (!bytes32(source.feedId, "FeedId").equals(feedId)) {
      throw new Error("MismatchedRetainedRingFeedId");
    }
    hasher.update(oneByte(source.sourceIndex, "SourceIndex"));
    hasher.update(oneByte(source.adapterType, "AdapterType"));
    hasher.update(computeSingleExecutableSourceAccountsHash(input));
    previous = source.sourceIndex;
  }
  return hasher.digest();
}

export function computeOpenBookRouteableSourceAccountsHash(
  input: OpenBookRouteableSourceAccountsHashInput,
): Buffer {
  const source = input.sourceConfig;
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_ACCOUNTS_OPENBOOK_ROUTEABLE_V1", "ascii"));
  hasher.update(bytes32(source.feedId, "FeedId"));
  hasher.update(oneByte(source.sourceIndex, "SourceIndex"));
  hasher.update(oneByte(source.adapterType, "AdapterType"));
  hasher.update(oneByte(source.direction, "Direction"));
  hasher.update(u16le(source.adapterVersion, "AdapterVersion"));
  hasher.update(bytes32(input.sourceConfigAddress, "SourceConfigAddress"));
  hasher.update(bytes32(source.programId, "ProgramId"));
  const configuredMarket = bytes32(source.poolOrMarket, "PoolOrMarket");
  const market = bytes32(input.market, "Market");
  if (!market.equals(configuredMarket)) {
    throw new Error("InvalidOpenBookMarket");
  }
  hasher.update(configuredMarket);
  hasher.update(bytes32(input.bids, "Bids"));
  hasher.update(bytes32(input.asks, "Asks"));
  hasher.update(bytes32(input.eventHeap, "EventHeap"));
  hasher.update(bytes32(source.baseVault, "BaseVault"));
  hasher.update(bytes32(source.quoteVault, "QuoteVault"));
  hasher.update(bytes32(source.baseMint, "BaseMint"));
  hasher.update(bytes32(source.quoteMint, "QuoteMint"));
  hasher.update(bytes32(source.tokenProgram, "TokenProgram"));
  hasher.update(bytes32(source.vaultAuthority, "VaultAuthority"));
  return hasher.digest();
}

export function computeRaydiumClmmOpenBookSourcesAccountsHash(
  inputs: readonly [
    RaydiumClmmSourceAccountsHashInput,
    OpenBookRouteableSourceAccountsHashInput,
  ],
): Buffer {
  if (inputs.length !== 2) {
    throw new Error("InvalidRaydiumClmmOpenBookSourceCount");
  }
  const [raydiumClmm, openBook] = inputs;
  if (raydiumClmm.sourceConfig.sourceIndex >= openBook.sourceConfig.sourceIndex) {
    throw new Error("InvalidRaydiumClmmOpenBookSourceOrder");
  }
  const raydiumClmmFeedId = bytes32(
    raydiumClmm.sourceConfig.feedId,
    "RaydiumClmmFeedId",
  );
  const openBookFeedId = bytes32(openBook.sourceConfig.feedId, "OpenBookFeedId");
  if (!raydiumClmmFeedId.equals(openBookFeedId)) {
    throw new Error("MismatchedRaydiumClmmOpenBookFeedId");
  }
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_ACCOUNTS_RAYDIUM_CLMM_OPENBOOK2_V1", "ascii"));
  hasher.update(raydiumClmmFeedId);
  hasher.update(computeRaydiumClmmSourceAccountsHash(raydiumClmm));
  hasher.update(computeOpenBookRouteableSourceAccountsHash(openBook));
  return hasher.digest();
}

export function computeOrcaRaydiumClmmSourcesAccountsHash(
  inputs: readonly [
    OrcaWhirlpoolSourceAccountsHashInput,
    RaydiumClmmSourceAccountsHashInput,
  ],
): Buffer {
  if (inputs.length !== 2) throw new Error("InvalidOrcaRaydiumClmmSourceCount");
  const [orca, raydiumClmm] = inputs;
  if (orca.sourceConfig.sourceIndex >= raydiumClmm.sourceConfig.sourceIndex) {
    throw new Error("InvalidOrcaRaydiumClmmSourceOrder");
  }
  const orcaFeedId = bytes32(orca.sourceConfig.feedId, "OrcaFeedId");
  const raydiumClmmFeedId = bytes32(
    raydiumClmm.sourceConfig.feedId,
    "RaydiumClmmFeedId",
  );
  if (!orcaFeedId.equals(raydiumClmmFeedId)) {
    throw new Error("MismatchedOrcaRaydiumClmmFeedId");
  }
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_ACCOUNTS_ORCA_RAYDIUM_CLMM2_V1", "ascii"));
  hasher.update(orcaFeedId);
  hasher.update(computeOrcaWhirlpoolSourceAccountsHash(orca));
  hasher.update(computeRaydiumClmmSourceAccountsHash(raydiumClmm));
  return hasher.digest();
}

export function computeMeteoraRaydiumClmmSourcesAccountsHash(
  inputs: readonly [
    MeteoraDlmmSourceAccountsHashInput,
    RaydiumClmmSourceAccountsHashInput,
  ],
): Buffer {
  if (inputs.length !== 2) {
    throw new Error("InvalidMeteoraRaydiumClmmSourceCount");
  }
  const [meteora, raydiumClmm] = inputs;
  if (meteora.sourceConfig.sourceIndex >= raydiumClmm.sourceConfig.sourceIndex) {
    throw new Error("InvalidMeteoraRaydiumClmmSourceOrder");
  }
  const meteoraFeedId = bytes32(meteora.sourceConfig.feedId, "MeteoraFeedId");
  const raydiumClmmFeedId = bytes32(
    raydiumClmm.sourceConfig.feedId,
    "RaydiumClmmFeedId",
  );
  if (!meteoraFeedId.equals(raydiumClmmFeedId)) {
    throw new Error("MismatchedMeteoraRaydiumClmmFeedId");
  }
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_ACCOUNTS_METEORA_RAYDIUM_CLMM2_V1", "ascii"));
  hasher.update(meteoraFeedId);
  hasher.update(computeMeteoraDlmmSourceAccountsHash(meteora));
  hasher.update(computeRaydiumClmmSourceAccountsHash(raydiumClmm));
  return hasher.digest();
}

export function computeOrcaMeteoraDlmmSourcesAccountsHash(
  inputs: readonly [
    OrcaWhirlpoolSourceAccountsHashInput,
    MeteoraDlmmSourceAccountsHashInput,
  ],
): Buffer {
  if (inputs.length !== 2) {
    throw new Error("InvalidOrcaMeteoraDlmmSourceCount");
  }
  const [orca, meteora] = inputs;
  if (orca.sourceConfig.sourceIndex >= meteora.sourceConfig.sourceIndex) {
    throw new Error("InvalidOrcaMeteoraDlmmSourceOrder");
  }
  const orcaFeedId = bytes32(orca.sourceConfig.feedId, "OrcaFeedId");
  const meteoraFeedId = bytes32(meteora.sourceConfig.feedId, "MeteoraFeedId");
  if (!orcaFeedId.equals(meteoraFeedId)) {
    throw new Error("MismatchedOrcaMeteoraDlmmFeedId");
  }
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_ACCOUNTS_ORCA_METEORA_DLMM2_V1", "ascii"));
  hasher.update(orcaFeedId);
  hasher.update(computeOrcaWhirlpoolSourceAccountsHash(orca));
  hasher.update(computeMeteoraDlmmSourceAccountsHash(meteora));
  return hasher.digest();
}

export function computeOrcaMeteoraRaydiumClmmSourcesAccountsHash(
  inputs: readonly [
    OrcaWhirlpoolSourceAccountsHashInput,
    MeteoraDlmmSourceAccountsHashInput,
    RaydiumClmmSourceAccountsHashInput,
  ],
): Buffer {
  if (inputs.length !== 3) {
    throw new Error("InvalidOrcaMeteoraRaydiumClmmSourceCount");
  }
  const [orca, meteora, raydiumClmm] = inputs;
  if (
    orca.sourceConfig.sourceIndex >= meteora.sourceConfig.sourceIndex ||
    meteora.sourceConfig.sourceIndex >= raydiumClmm.sourceConfig.sourceIndex
  ) {
    throw new Error("InvalidOrcaMeteoraRaydiumClmmSourceOrder");
  }
  const orcaFeedId = bytes32(orca.sourceConfig.feedId, "OrcaFeedId");
  const meteoraFeedId = bytes32(meteora.sourceConfig.feedId, "MeteoraFeedId");
  const raydiumClmmFeedId = bytes32(
    raydiumClmm.sourceConfig.feedId,
    "RaydiumClmmFeedId",
  );
  if (!orcaFeedId.equals(meteoraFeedId) || !orcaFeedId.equals(raydiumClmmFeedId)) {
    throw new Error("MismatchedOrcaMeteoraRaydiumClmmFeedId");
  }
  const hasher = createHash("sha256");
  hasher.update(
    Buffer.from("MIMIR_ACCOUNTS_ORCA_METEORA_RAYDIUM_CLMM3_V1", "ascii"),
  );
  hasher.update(orcaFeedId);
  hasher.update(computeOrcaWhirlpoolSourceAccountsHash(orca));
  hasher.update(computeMeteoraDlmmSourceAccountsHash(meteora));
  hasher.update(computeRaydiumClmmSourceAccountsHash(raydiumClmm));
  return hasher.digest();
}

export function computeTwoCpmmSourcesAccountsHash(
  inputs: readonly [CpmmSourceAccountsHashInput, CpmmSourceAccountsHashInput],
): Buffer {
  if (inputs.length !== 2) throw new Error("InvalidCpmmSourceCount");
  const [first, second] = [...inputs].sort(
    (a, b) => a.sourceConfig.sourceIndex - b.sourceConfig.sourceIndex,
  ) as [CpmmSourceAccountsHashInput, CpmmSourceAccountsHashInput];
  if (first.sourceConfig.sourceIndex >= second.sourceConfig.sourceIndex) {
    throw new Error("InvalidCpmmSourceOrder");
  }
  const firstFeedId = bytes32(first.sourceConfig.feedId, "FirstFeedId");
  const secondFeedId = bytes32(second.sourceConfig.feedId, "SecondFeedId");
  if (!firstFeedId.equals(secondFeedId)) {
    throw new Error("MismatchedCpmmFeedId");
  }
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_ACCOUNTS_CPMM2_V1", "ascii"));
  hasher.update(firstFeedId);
  hasher.update(computeCpmmSourceAccountsHash(first));
  hasher.update(computeCpmmSourceAccountsHash(second));
  return hasher.digest();
}

export function computeThreeCpmmSourcesAccountsHash(
  inputs: readonly [
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
  ],
): Buffer {
  if (inputs.length !== 3) throw new Error("InvalidCpmmSourceCount");
  const [first, second, third] = [...inputs].sort(
    (a, b) => a.sourceConfig.sourceIndex - b.sourceConfig.sourceIndex,
  ) as [
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
  ];
  if (
    first.sourceConfig.sourceIndex >= second.sourceConfig.sourceIndex ||
    second.sourceConfig.sourceIndex >= third.sourceConfig.sourceIndex
  ) {
    throw new Error("InvalidCpmmSourceOrder");
  }
  const firstFeedId = bytes32(first.sourceConfig.feedId, "FirstFeedId");
  const secondFeedId = bytes32(second.sourceConfig.feedId, "SecondFeedId");
  const thirdFeedId = bytes32(third.sourceConfig.feedId, "ThirdFeedId");
  if (!firstFeedId.equals(secondFeedId) || !firstFeedId.equals(thirdFeedId)) {
    throw new Error("MismatchedCpmmFeedId");
  }
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_ACCOUNTS_CPMM3_V1", "ascii"));
  hasher.update(firstFeedId);
  hasher.update(computeCpmmSourceAccountsHash(first));
  hasher.update(computeCpmmSourceAccountsHash(second));
  hasher.update(computeCpmmSourceAccountsHash(third));
  return hasher.digest();
}

export function computeFourCpmmSourcesAccountsHash(
  inputs: readonly [
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
  ],
): Buffer {
  if (inputs.length !== 4) throw new Error("InvalidCpmmSourceCount");
  const [first, second, third, fourth] = [...inputs].sort(
    (a, b) => a.sourceConfig.sourceIndex - b.sourceConfig.sourceIndex,
  ) as [
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
  ];
  if (
    first.sourceConfig.sourceIndex >= second.sourceConfig.sourceIndex ||
    second.sourceConfig.sourceIndex >= third.sourceConfig.sourceIndex ||
    third.sourceConfig.sourceIndex >= fourth.sourceConfig.sourceIndex
  ) {
    throw new Error("InvalidCpmmSourceOrder");
  }
  const firstFeedId = bytes32(first.sourceConfig.feedId, "FirstFeedId");
  const secondFeedId = bytes32(second.sourceConfig.feedId, "SecondFeedId");
  const thirdFeedId = bytes32(third.sourceConfig.feedId, "ThirdFeedId");
  const fourthFeedId = bytes32(fourth.sourceConfig.feedId, "FourthFeedId");
  if (
    !firstFeedId.equals(secondFeedId) ||
    !firstFeedId.equals(thirdFeedId) ||
    !firstFeedId.equals(fourthFeedId)
  ) {
    throw new Error("MismatchedCpmmFeedId");
  }
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_ACCOUNTS_CPMM4_V1", "ascii"));
  hasher.update(firstFeedId);
  hasher.update(computeCpmmSourceAccountsHash(first));
  hasher.update(computeCpmmSourceAccountsHash(second));
  hasher.update(computeCpmmSourceAccountsHash(third));
  hasher.update(computeCpmmSourceAccountsHash(fourth));
  return hasher.digest();
}

export function computeFiveCpmmSourcesAccountsHash(
  inputs: readonly [
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
  ],
): Buffer {
  if (inputs.length !== 5) throw new Error("InvalidCpmmSourceCount");
  const [first, second, third, fourth, fifth] = [...inputs].sort(
    (a, b) => a.sourceConfig.sourceIndex - b.sourceConfig.sourceIndex,
  ) as [
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
    CpmmSourceAccountsHashInput,
  ];
  if (
    first.sourceConfig.sourceIndex >= second.sourceConfig.sourceIndex ||
    second.sourceConfig.sourceIndex >= third.sourceConfig.sourceIndex ||
    third.sourceConfig.sourceIndex >= fourth.sourceConfig.sourceIndex ||
    fourth.sourceConfig.sourceIndex >= fifth.sourceConfig.sourceIndex
  ) {
    throw new Error("InvalidCpmmSourceOrder");
  }
  const firstFeedId = bytes32(first.sourceConfig.feedId, "FirstFeedId");
  const secondFeedId = bytes32(second.sourceConfig.feedId, "SecondFeedId");
  const thirdFeedId = bytes32(third.sourceConfig.feedId, "ThirdFeedId");
  const fourthFeedId = bytes32(fourth.sourceConfig.feedId, "FourthFeedId");
  const fifthFeedId = bytes32(fifth.sourceConfig.feedId, "FifthFeedId");
  if (
    !firstFeedId.equals(secondFeedId) ||
    !firstFeedId.equals(thirdFeedId) ||
    !firstFeedId.equals(fourthFeedId) ||
    !firstFeedId.equals(fifthFeedId)
  ) {
    throw new Error("MismatchedCpmmFeedId");
  }
  const hasher = createHash("sha256");
  hasher.update(Buffer.from("MIMIR_ACCOUNTS_CPMM5_V1", "ascii"));
  hasher.update(firstFeedId);
  hasher.update(computeCpmmSourceAccountsHash(first));
  hasher.update(computeCpmmSourceAccountsHash(second));
  hasher.update(computeCpmmSourceAccountsHash(third));
  hasher.update(computeCpmmSourceAccountsHash(fourth));
  hasher.update(computeCpmmSourceAccountsHash(fifth));
  return hasher.digest();
}
