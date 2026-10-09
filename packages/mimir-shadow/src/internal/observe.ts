// Integer observer extraction derived from runner src/shadow/live-sources.ts
// authenticated blob 171fc264c8fea227056580e17754d2a17f517865, with canonical zero-padding validation.
import { Buffer } from "buffer";
import { PublicKey } from "./public-key.js";
import {
  MIMIR_SOURCE_DIRECTION_QUOTE_PER_BASE,
  cpmmDepthTo50BpsNative,
  normalizedCpmmPriceX64,
} from "./cpmm.js";
import { observeToken2022ClmmJson } from "./core.js";

export type MainnetPoolFamily =
  | "orca_whirlpool" | "raydium_clmm" | "raydium_cpmm"
  | "meteora_dlmm" | "meteora_damm_v2" | "pumpswap" | "raydium_amm_v4";

export interface ObserverSource {
  cursorId: string; sourceIndex: number; adapterType: number; mimirAdapterType?: number;
  adapterVersion?: 0 | 1; token2022Mint?: string | null;
  adapterTypeLabel: string; originFamily?: MainnetPoolFamily; mainnetPoolFamily?: MainnetPoolFamily;
  status: number; direction: number; sourceConfig: string; sourceRing: string; programId: string;
  sourceAddress: string; activityAddress: string; activityAddresses: string[]; baseVault: string;
  quoteVault: string; baseMint: string; quoteMint: string; tokenProgram: string;
  baseTokenProgram?: string; quoteTokenProgram?: string; vaultAuthority: string;
  routeCorrelationGroup?: number; maxSourceWeightBps: number; minLiquidityNative: string;
  minDepthTo50BpsNative: string; sourceConfigRevision: string; sourceSetRevision: string;
}

type MimirReplaySourceTopology = ObserverSource;
interface AccountInfo<T> { data: T; executable: boolean; lamports: number; owner: PublicKey; rentEpoch?: number; }
export interface AccountRead { info: AccountInfo<Buffer> | null; slot: number; failureReason?: string | null; }
interface FeedDecimals { baseDecimals: number; quoteDecimals: number; }
interface CapObservationFields { capEligible: boolean; grossInputToBandNative: bigint; capitalRequiredFloorNative: bigint; economicLossFloorNative: bigint; feeRatePpm: bigint; feeSource: number; econLossBandBps: number; routeCorrelationGroup: number; sourceWeightBps: number; capModelFlags: number; }
export interface ExtractedObservationParts { priceX64: bigint; baseReserve: bigint; quoteReserve: bigint; baseDecimals: number; quoteDecimals: number; confidenceBps: number; spreadBps: number; depthTo50BpsNative: bigint; liquidityNative: bigint; cap: CapObservationFields; }
type LiveObservationParts = ExtractedObservationParts;
let boundUnixTimestamp = 0n;
function sourceMainnetPoolFamily(source: MimirReplaySourceTopology): MainnetPoolFamily | null {
  if (source.mainnetPoolFamily) return source.mainnetPoolFamily;
  if (source.originFamily) return source.originFamily;
  switch (source.mimirAdapterType ?? source.adapterType) {
    case 0: return "orca_whirlpool"; case 1: return "raydium_clmm";
    case 2: return "raydium_cpmm"; case 3: return "meteora_dlmm";
    case 4: return "raydium_amm_v4"; case 6: return "pumpswap";
    case 7: return "meteora_damm_v2"; default: return null;
  }
}
function sourceMimirAdapterType(source: MimirReplaySourceTopology): number { return source.mimirAdapterType ?? source.adapterType; }
const Q64 = 1n << 64n;
const Q128 = Q64 * Q64;
const U64_MAX = (1n << 64n) - 1n;
const U128_MAX = (1n << 128n) - 1n;
const U256_MAX = (1n << 256n) - 1n;
const FEE_RATE_DENOMINATOR_PPM = 1_000_000n;
const ECON_LOSS_BAND_BPS = 50;
const CAP_MODEL_FLAGS_NONE = 0;
const CAP_MODEL_ATTACKER_WEIGHT_THRESHOLD_BPS = 5_000;
const CAP_MODEL_WEIGHT_TOTAL_BPS = 10_000;
const QUOTE_CONVERSION_MAX_DIVERGENCE_BPS = 100;
const RISK_TIER_C = 1;
const RISK_TIER_B = 2;
const RISK_TIER_A = 3;
const SOURCE_RING_HEADER_LEN = 384;
const SOURCE_RING_MAGIC = "MIMIRRNG";
const SOURCE_STATUS_ACTIVE = 0;
const SOURCE_OBSERVATION_KIND_SPOT = 0;
const FEE_SOURCE_UNKNOWN = 0;
const FEE_SOURCE_AMM_CONFIG = 1;
const FEE_SOURCE_POOL_INLINE = 2;
const FEE_SOURCE_DLMM_PAIR = 3;
const SQRT_UP_50_BPS_X64 = 18_492_803_431_484_993_638n;
const SQRT_DOWN_50_BPS_X64 = 18_400_569_422_882_917_161n;
const TOKEN_PROGRAM_ID = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
);
const TOKEN_2022_PROGRAM_ID = new PublicKey(
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
);
const MIMIR_SOURCE_ADAPTER_ORCA_WHIRLPOOL = 0;
const MIMIR_SOURCE_ADAPTER_RAYDIUM_CLMM = 1;
const MIMIR_SOURCE_ADAPTER_RAYDIUM_CPMM = 2;
const MIMIR_SOURCE_ADAPTER_METEORA_DLMM = 3;
const MIMIR_SOURCE_ADAPTER_RAYDIUM_AMM_V4 = 4;
const MIMIR_SOURCE_ADAPTER_PUMPSWAP = 6;
const MIMIR_SOURCE_ADAPTER_METEORA_DAMM_V2 = 7;
const MIMIR_SUPPORTED_LIVE_ADAPTER_TYPES = new Set([
  MIMIR_SOURCE_ADAPTER_ORCA_WHIRLPOOL,
  MIMIR_SOURCE_ADAPTER_RAYDIUM_CLMM,
  MIMIR_SOURCE_ADAPTER_RAYDIUM_CPMM,
  MIMIR_SOURCE_ADAPTER_METEORA_DLMM,
  MIMIR_SOURCE_ADAPTER_RAYDIUM_AMM_V4,
  MIMIR_SOURCE_ADAPTER_PUMPSWAP,
  MIMIR_SOURCE_ADAPTER_METEORA_DAMM_V2,
]);

const PUMPSWAP_PROGRAM_ID = new PublicKey(
  "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA",
);
const PUMPSWAP_POOL_DISCRIMINATOR = Buffer.from([
  241, 154, 109, 4, 17, 177, 109, 188,
]);
const PUMPSWAP_POOL_LEN_EXTENDED = 300;
const PUMPSWAP_POOL_LEN_EXTENDED_WITH_CREATOR = 301;
const PUMPSWAP_POOL_LENGTHS = [
  PUMPSWAP_POOL_LEN_EXTENDED,
  PUMPSWAP_POOL_LEN_EXTENDED_WITH_CREATOR,
];
const PUMPSWAP_OFFSET_BASE_MINT = 43;
const PUMPSWAP_OFFSET_QUOTE_MINT = 75;
const PUMPSWAP_OFFSET_BASE_VAULT = 139;
const PUMPSWAP_OFFSET_QUOTE_VAULT = 171;
const PUMPSWAP_OFFSET_BUMP = 8;
const PUMPSWAP_OFFSET_INDEX = 9;
const PUMPSWAP_OFFSET_CREATOR = 11;
const PUMPSWAP_OFFSET_COIN_CREATOR = 211;
const PUMPSWAP_OFFSET_IS_MAYHEM_MODE = 243;
const PUMPSWAP_OFFSET_IS_CASHBACK_COIN = 244;
const PUMPSWAP_OFFSET_VIRTUAL_QUOTE_RESERVES = 245;
const PUMP_PROGRAM_ID = new PublicKey(
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P",
);
const PUMP_FEE_PROGRAM_ID = new PublicKey(
  "pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ",
);
const [PUMPSWAP_GLOBAL_CONFIG_ADDRESS] = PublicKey.findProgramAddressSync(
  [Buffer.from("global_config")],
  PUMPSWAP_PROGRAM_ID,
);
const [PUMPSWAP_FEE_CONFIG_ADDRESS, PUMPSWAP_FEE_CONFIG_BUMP] = PublicKey.findProgramAddressSync(
  [Buffer.from("fee_config"), PUMPSWAP_PROGRAM_ID.toBuffer()],
  PUMP_FEE_PROGRAM_ID,
);
const PUMPSWAP_GLOBAL_CONFIG_DISCRIMINATOR = Buffer.from([
  149, 8, 156, 202, 160, 252, 176, 217,
]);
const PUMPSWAP_GLOBAL_CONFIG_OFFSET_LP_FEE_BPS = 40;
const PUMPSWAP_GLOBAL_CONFIG_OFFSET_PROTOCOL_FEE_BPS = 48;
const PUMPSWAP_GLOBAL_CONFIG_OFFSET_DISABLE_FLAGS = 56;
const PUMPSWAP_GLOBAL_CONFIG_OFFSET_CREATOR_FEE_BPS = 313;
const PUMPSWAP_GLOBAL_CONFIG_OFFSET_MAYHEM_ENABLED = 417;
const PUMPSWAP_GLOBAL_CONFIG_OFFSET_CASHBACK_ENABLED = 642;
const PUMPSWAP_GLOBAL_CONFIG_OFFSET_BUYBACK_BPS = 899;
const PUMPSWAP_GLOBAL_CONFIG_OFFSET_BOOST_ENABLED = 939;
const PUMPSWAP_GLOBAL_CONFIG_OFFSET_CREATOR_FEE_ENABLED = 940;
const PUMPSWAP_GLOBAL_CONFIG_OFFSET_MAX_CREATOR_FEE_BPS = 941;
const PUMPSWAP_GLOBAL_CONFIG_LEN = 940;
const PUMPSWAP_GLOBAL_CONFIG_LEN_CURRENT = 949;
const PUMPSWAP_MAX_FEE_TIERS = 32;
const PUMPSWAP_MAYHEM_MARKET_CAP_SUPPLY = 1_000_000_000_000_000n;
const PUMPSWAP_DISABLE_BUY_OR_SELL = (1 << 3) | (1 << 4);
const PUMPSWAP_FEE_CONFIG_DISCRIMINATOR = Buffer.from([
  143, 52, 146, 187, 219, 123, 76, 155,
]);
const PUMPSWAP_FEE_CONFIG_OFFSET_FLAT_FEES = 41;
const PUMPSWAP_FEE_CONFIG_OFFSET_FEE_TIERS_LEN = 65;
const PUMPSWAP_FEE_CONFIG_OFFSET_FEE_TIERS = 69;
const PUMPSWAP_FEE_TIER_LEN = 40;
const PUMPSWAP_POOL_OFFSET_CREATOR_FEE_BPS = 261;
const PUMPSWAP_POOL_OFFSET_CAN_EDIT = 269;
const TOKEN_MINT_PREFIX_LEN = 82;
const TOKEN_MINT_OFFSET_SUPPLY = 36;
const TOKEN_MINT_OFFSET_DECIMALS = 44;
const TOKEN_MINT_OFFSET_INITIALIZED = 45;

const RAYDIUM_AMM_V4_STATE_LEN = 752;
const RAYDIUM_AMM_V4_PROGRAM_ID = new PublicKey(
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8",
);
const RAYDIUM_AMM_V4_STATUS_INITIALIZED = 1n;
const RAYDIUM_AMM_V4_STATUS_SWAP_ONLY = 6n;
const RAYDIUM_AMM_V4_OFFSET_STATUS = 0;
const RAYDIUM_AMM_V4_OFFSET_BASE_DECIMAL = 32;
const RAYDIUM_AMM_V4_OFFSET_QUOTE_DECIMAL = 40;
const RAYDIUM_AMM_V4_OFFSET_TRADE_FEE_NUMERATOR = 144;
const RAYDIUM_AMM_V4_OFFSET_TRADE_FEE_DENOMINATOR = 152;
const RAYDIUM_AMM_V4_OFFSET_BASE_NEED_TAKE_PNL = 192;
const RAYDIUM_AMM_V4_OFFSET_QUOTE_NEED_TAKE_PNL = 200;
const RAYDIUM_AMM_V4_OFFSET_POOL_OPEN_TIME = 224;
const RAYDIUM_AMM_V4_OFFSET_BASE_VAULT = 336;
const RAYDIUM_AMM_V4_OFFSET_QUOTE_VAULT = 368;
const RAYDIUM_AMM_V4_OFFSET_BASE_MINT = 400;
const RAYDIUM_AMM_V4_OFFSET_QUOTE_MINT = 432;
const RAYDIUM_AMM_V4_OFFSET_OPEN_ORDERS = 496;
const RAYDIUM_AMM_V4_OFFSET_MARKET_ID = 528;
const RAYDIUM_AMM_V4_OFFSET_MARKET_PROGRAM_ID = 560;
const RAYDIUM_AMM_V4_OFFSET_OWNER = 688;
const OPENBOOK_V3_OPEN_ORDERS_LEN = 3_228;
const OPENBOOK_V3_OPEN_ORDERS_OFFSET_MARKET = 13;
const OPENBOOK_V3_OPEN_ORDERS_OFFSET_OWNER = 45;
const OPENBOOK_V3_OPEN_ORDERS_OFFSET_BASE_TOKEN_TOTAL = 85;
const OPENBOOK_V3_OPEN_ORDERS_OFFSET_QUOTE_TOKEN_TOTAL = 101;

const RAYDIUM_CPMM_POOL_STATE_DISCRIMINATOR = Buffer.from([
  247, 237, 227, 245, 215, 195, 222, 70,
]);
const RAYDIUM_CPMM_POOL_STATE_MAINNET_LEN = 637;
const RAYDIUM_CPMM_STATUS_SWAP_DISABLED_MASK = 4;
const RAYDIUM_CPMM_POOL_OFFSET_AMM_CONFIG = 8;
const RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_VAULT = 72;
const RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_VAULT = 104;
const RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_MINT = 168;
const RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_MINT = 200;
const RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_PROGRAM = 232;
const RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_PROGRAM = 264;
const RAYDIUM_CPMM_POOL_OFFSET_STATUS = 329;
const RAYDIUM_CPMM_POOL_OFFSET_MINT_0_DECIMALS = 331;
const RAYDIUM_CPMM_POOL_OFFSET_MINT_1_DECIMALS = 332;
const RAYDIUM_CPMM_POOL_OFFSET_PROTOCOL_FEES_TOKEN_0 = 341;
const RAYDIUM_CPMM_POOL_OFFSET_PROTOCOL_FEES_TOKEN_1 = 349;
const RAYDIUM_CPMM_POOL_OFFSET_FUND_FEES_TOKEN_0 = 357;
const RAYDIUM_CPMM_POOL_OFFSET_FUND_FEES_TOKEN_1 = 365;
const RAYDIUM_CPMM_POOL_OFFSET_OPEN_TIME = 373;
const RAYDIUM_CPMM_AMM_CONFIG_OFFSET_TRADE_FEE_RATE = 12;

const RAYDIUM_CLMM_POOL_STATE_DISCRIMINATOR =
  RAYDIUM_CPMM_POOL_STATE_DISCRIMINATOR;
const RAYDIUM_CLMM_POOL_STATE_LEN = 1544;
const RAYDIUM_CLMM_STATUS_SWAP_DISABLED_MASK = 16;
const RAYDIUM_CLMM_POOL_OFFSET_AMM_CONFIG = 9;
const RAYDIUM_CLMM_POOL_OFFSET_TOKEN_MINT_0 = 73;
const RAYDIUM_CLMM_POOL_OFFSET_TOKEN_MINT_1 = 105;
const RAYDIUM_CLMM_POOL_OFFSET_TOKEN_VAULT_0 = 137;
const RAYDIUM_CLMM_POOL_OFFSET_TOKEN_VAULT_1 = 169;
const RAYDIUM_CLMM_POOL_OFFSET_MINT_DECIMALS_0 = 233;
const RAYDIUM_CLMM_POOL_OFFSET_MINT_DECIMALS_1 = 234;
const RAYDIUM_CLMM_POOL_OFFSET_TICK_SPACING = 235;
const RAYDIUM_CLMM_POOL_OFFSET_LIQUIDITY = 237;
const RAYDIUM_CLMM_POOL_OFFSET_SQRT_PRICE_X64 = 253;
const RAYDIUM_CLMM_POOL_OFFSET_TICK_CURRENT = 269;
const RAYDIUM_CLMM_POOL_OFFSET_STATUS = 389;
const RAYDIUM_CLMM_POOL_OFFSET_OPEN_TIME = 1080;
const RAYDIUM_CLMM_AMM_CONFIG_OFFSET_TRADE_FEE_RATE = 47;
const RAYDIUM_CLMM_TICK_ARRAY_DISCRIMINATOR = Buffer.from([
  192, 155, 85, 205, 49, 249, 129, 42,
]);
const RAYDIUM_CLMM_TICK_ARRAY_LEN = 10_240;
const RAYDIUM_CLMM_TICK_ARRAY_OFFSET_POOL_ID = 8;
const RAYDIUM_CLMM_TICK_ARRAY_OFFSET_START_TICK_INDEX = 40;
const RAYDIUM_CLMM_TICK_ARRAY_OFFSET_TICKS = 44;
const RAYDIUM_CLMM_TICK_ARRAY_TICK_LEN = 168;
const RAYDIUM_CLMM_TICK_ARRAY_TICK_OFFSET_TICK = 0;
const RAYDIUM_CLMM_TICK_ARRAY_TICK_OFFSET_LIQUIDITY_NET = 4;
const RAYDIUM_CLMM_TICK_ARRAY_TICK_OFFSET_LIQUIDITY_GROSS = 20;
const RAYDIUM_CLMM_TICK_ARRAY_SIZE = 60;

const ORCA_WHIRLPOOL_ACCOUNT_LEN = 653;
const ORCA_WHIRLPOOL_DISCRIMINATOR = Buffer.from([
  63, 149, 209, 12, 225, 128, 99, 9,
]);
const ORCA_WHIRLPOOL_OFFSET_CONFIG = 8;
const ORCA_WHIRLPOOL_OFFSET_TICK_SPACING = 41;
const ORCA_WHIRLPOOL_OFFSET_FEE_RATE = 45;
const ORCA_WHIRLPOOL_OFFSET_LIQUIDITY = 49;
const ORCA_WHIRLPOOL_OFFSET_SQRT_PRICE = 65;
const ORCA_WHIRLPOOL_OFFSET_TICK_CURRENT_INDEX = 81;
const ORCA_WHIRLPOOL_OFFSET_TOKEN_MINT_A = 101;
const ORCA_WHIRLPOOL_OFFSET_TOKEN_VAULT_A = 133;
const ORCA_WHIRLPOOL_OFFSET_TOKEN_MINT_B = 181;
const ORCA_WHIRLPOOL_OFFSET_TOKEN_VAULT_B = 213;
const ORCA_WHIRLPOOL_TICK_ARRAY_DISCRIMINATOR = Buffer.from([
  69, 97, 189, 190, 110, 7, 66, 187,
]);
const ORCA_WHIRLPOOL_DYNAMIC_TICK_ARRAY_DISCRIMINATOR = Buffer.from([
  17, 216, 246, 142, 225, 199, 218, 56,
]);
const ORCA_WHIRLPOOL_TICK_ARRAY_LEN = 9_988;
const ORCA_WHIRLPOOL_TICK_ARRAY_OFFSET_START_TICK_INDEX = 8;
const ORCA_WHIRLPOOL_TICK_ARRAY_OFFSET_TICKS = 12;
const ORCA_WHIRLPOOL_TICK_ARRAY_TICK_LEN = 113;
const ORCA_WHIRLPOOL_TICK_ARRAY_TICK_OFFSET_INITIALIZED = 0;
const ORCA_WHIRLPOOL_TICK_ARRAY_TICK_OFFSET_LIQUIDITY_NET = 1;
const ORCA_WHIRLPOOL_TICK_ARRAY_OFFSET_WHIRLPOOL = 9_956;
const ORCA_WHIRLPOOL_TICK_ARRAY_SIZE = 88;
const ORCA_WHIRLPOOL_DYNAMIC_TICK_ARRAY_OFFSET_WHIRLPOOL = 12;
const ORCA_WHIRLPOOL_DYNAMIC_TICK_ARRAY_OFFSET_BITMAP = 44;
const ORCA_WHIRLPOOL_DYNAMIC_TICK_ARRAY_OFFSET_TICKS = 60;
const ORCA_WHIRLPOOL_DYNAMIC_TICK_ARRAY_UNINITIALIZED_TICK_LEN = 1;
const ORCA_WHIRLPOOLS_CONFIG_MAINNET = Buffer.from([
  19, 228, 65, 248, 57, 19, 202, 104, 176, 99, 79, 176, 37, 253, 234,
  168, 135, 55, 232, 65, 16, 209, 37, 94, 53, 123, 51, 119, 221, 238,
  28, 205,
]);
const METEORA_DLMM_LB_PAIR_DISCRIMINATOR = Buffer.from([
  33, 11, 49, 98, 181, 101, 177, 13,
]);
const METEORA_DLMM_BIN_ARRAY_DISCRIMINATOR = Buffer.from([
  92, 142, 92, 220, 5, 148, 70, 181,
]);
const METEORA_DLMM_LB_PAIR_LEN = 904;
const METEORA_DLMM_LB_PAIR_OFFSET_BASE_FACTOR = 8;
const METEORA_DLMM_LB_PAIR_OFFSET_BASE_FEE_POWER_FACTOR = 34;
const METEORA_DLMM_LB_PAIR_OFFSET_ACTIVE_ID = 76;
const METEORA_DLMM_LB_PAIR_OFFSET_BIN_STEP = 80;
const METEORA_DLMM_LB_PAIR_OFFSET_STATUS = 82;
const METEORA_DLMM_LB_PAIR_STATUS_ENABLED = 0;
const METEORA_DLMM_LB_PAIR_OFFSET_ACTIVATION_TYPE = 86;
const METEORA_DLMM_ACTIVATION_TYPE_SLOT = 0;
const METEORA_DLMM_ACTIVATION_TYPE_TIMESTAMP = 1;
const METEORA_DLMM_LB_PAIR_OFFSET_TOKEN_X_MINT = 88;
const METEORA_DLMM_LB_PAIR_OFFSET_TOKEN_Y_MINT = 120;
const METEORA_DLMM_LB_PAIR_OFFSET_RESERVE_X = 152;
const METEORA_DLMM_LB_PAIR_OFFSET_RESERVE_Y = 184;
const METEORA_DLMM_LB_PAIR_OFFSET_ACTIVATION_POINT = 816;
const METEORA_DLMM_MAX_BIN_STEP = 400;
const METEORA_DLMM_FEE_PRECISION = 1_000_000_000n;
const METEORA_DLMM_MAX_BASE_FEE_PPM = 100_000n;
const METEORA_DLMM_BIN_ARRAY_LEN = 10_136;
const METEORA_DLMM_BIN_ARRAY_OFFSET_INDEX = 8;
const METEORA_DLMM_BIN_ARRAY_OFFSET_LB_PAIR = 24;
const METEORA_DLMM_BIN_ARRAY_OFFSET_BINS = 56;
const METEORA_DLMM_BIN_ARRAY_BIN_LEN = 144;
const METEORA_DLMM_MAX_BIN_PER_ARRAY = 70;
const METEORA_DLMM_BIN_OFFSET_AMOUNT_X = 0;
const METEORA_DLMM_BIN_OFFSET_AMOUNT_Y = 8;
const METEORA_DLMM_BIN_OFFSET_PRICE = 16;

const METEORA_DAMM_V2_PROGRAM_ID = new PublicKey(
  "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG",
);
const METEORA_DAMM_V2_POOL_DISCRIMINATOR = Buffer.from([
  241, 154, 109, 4, 17, 177, 109, 188,
]);
const METEORA_DAMM_V2_POOL_LEN = 1_112;
const METEORA_DAMM_V2_POOL_OFFSET_CLIFF_FEE_NUMERATOR = 8;
const METEORA_DAMM_V2_POOL_OFFSET_TOKEN_A_MINT = 168;
const METEORA_DAMM_V2_POOL_OFFSET_TOKEN_B_MINT = 200;
const METEORA_DAMM_V2_POOL_OFFSET_TOKEN_A_VAULT = 232;
const METEORA_DAMM_V2_POOL_OFFSET_TOKEN_B_VAULT = 264;
const METEORA_DAMM_V2_POOL_OFFSET_LIQUIDITY = 360;
const METEORA_DAMM_V2_POOL_OFFSET_SQRT_MIN_PRICE = 424;
const METEORA_DAMM_V2_POOL_OFFSET_SQRT_MAX_PRICE = 440;
const METEORA_DAMM_V2_POOL_OFFSET_SQRT_PRICE = 456;
const METEORA_DAMM_V2_POOL_OFFSET_ACTIVATION_POINT = 472;
const METEORA_DAMM_V2_POOL_OFFSET_ACTIVATION_TYPE = 480;
const METEORA_DAMM_V2_POOL_OFFSET_POOL_STATUS = 481;
const METEORA_DAMM_V2_ACTIVATION_TYPE_SLOT = 0;
const METEORA_DAMM_V2_ACTIVATION_TYPE_TIMESTAMP = 1;
const METEORA_DAMM_V2_POOL_STATUS_ENABLED = 0;
const METEORA_DAMM_V2_FEE_NUMERATOR_DENOMINATOR = 1_000_000_000n;

const SPL_TOKEN_ACCOUNT_LEN = 165;
const SPL_TOKEN_ACCOUNT_OFFSET_MINT = 0;
const SPL_TOKEN_ACCOUNT_OFFSET_OWNER = 32;
const SPL_TOKEN_ACCOUNT_OFFSET_AMOUNT = 64;
const SPL_TOKEN_ACCOUNT_OFFSET_DELEGATE_TAG = 72;
const SPL_TOKEN_ACCOUNT_OFFSET_STATE = 108;
const SPL_TOKEN_ACCOUNT_OFFSET_IS_NATIVE_TAG = 109;
const SPL_TOKEN_ACCOUNT_OFFSET_DELEGATED_AMOUNT = 121;
const SPL_TOKEN_ACCOUNT_OFFSET_CLOSE_AUTHORITY_TAG = 129;
const SPL_NATIVE_MINT_ID = new PublicKey(
  "So11111111111111111111111111111111111111112",
);
const PUMPSWAP_NATIVE_MINT_2022_ID = new PublicKey(
  "9pan9bMn5HatX4EJdBwg9VgCa7Uz5HL8N1m5D3NdXejP",
);
const PUMPSWAP_USDC_MINT_ID = new PublicKey(
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
);

const FEED_CONFIG_OFFSET_BASE_DECIMALS = 118;
const FEED_CONFIG_OFFSET_QUOTE_DECIMALS = 119;
const SOURCING_PLAN_OFFSET_PLAN_HASH = 196;
const OPTIONAL_SOURCE_SKIPPED_AFTER_QUORUM =
  "optional source skipped after live quorum reached";
const RING_OFFSETS = {
  magic: 0,
  version: 8,
  headerLen: 10,
  feedId: 16,
  sourceIndex: 48,
  status: 49,
  ringVersion: 50,
  adapterType: 52,
  observationKind: 53,
  sampleCount: 54,
  capacity: 56,
  head: 58,
  minSlotGap: 60,
  newestSlot: 64,
  oldestSlot: 72,
  lastActivitySlot: 80,
  lastPriceX64: 88,
  lastConfidenceBps: 104,
  lastSpreadBps: 106,
  lastDepthTo50BpsNative: 112,
  lastLiquidityNative: 128,
  cumulativePriceX64: 144,
  cumulativeSlotDelta: 160,
  sourceConfigRevision: 168,
  sourceSetRevision: 176,
  lastObservationHash: 184,
  sourceConfig: 216,
  poolOrMarket: 248,
  selectedPlanHash: 280,
  bump: 312,
  lastEconLossFloorNative: 320,
  lastCapitalRequiredFloorNative: 336,
  lastFeeRatePpm: 352,
  econLossBandBps: 360,
  sourceWeightBps: 362,
  routeCorrelationGroup: 364,
  capModelFlags: 366,
  feeSource: 368,
} as const;

function assertU128(value: bigint): void {
  if (value < 0n || value > U128_MAX) {
    throw new Error("ArithmeticOverflow");
  }
}

function checkedMulU128(left: bigint, right: bigint): bigint {
  assertU128(left);
  assertU128(right);
  const result = left * right;
  if (result > U128_MAX) throw new Error("ArithmeticOverflow");
  return result;
}

function pow10U128(decimals: number): bigint {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
    throw new Error("InvalidExponent");
  }
  let value = 1n;
  for (let index = 0; index < decimals; index += 1) {
    value = checkedMulU128(value, 10n);
  }
  return value;
}

function gcdU128(left: bigint, right: bigint): bigint {
  assertU128(left);
  assertU128(right);
  let a = left;
  let b = right;
  while (b !== 0n) {
    const next = a % b;
    a = b;
    b = next;
  }
  return a === 0n ? 1n : a;
}

function ratioToX64(
  numerator: bigint,
  numeratorScale: bigint,
  denominator: bigint,
  denominatorScale: bigint,
): bigint {
  assertU128(numerator);
  assertU128(numeratorScale);
  assertU128(denominator);
  assertU128(denominatorScale);
  if (
    numerator === 0n ||
    numeratorScale === 0n ||
    denominator === 0n ||
    denominatorScale === 0n
  ) {
    throw new Error("InvalidAccountData");
  }
  let reducedNumerator = numerator;
  let reducedNumeratorScale = numeratorScale;
  let reducedDenominator = denominator;
  let reducedDenominatorScale = denominatorScale;

  let divisor = gcdU128(reducedNumeratorScale, reducedDenominator);
  reducedNumeratorScale /= divisor;
  reducedDenominator /= divisor;

  divisor = gcdU128(reducedNumerator, reducedDenominatorScale);
  reducedNumerator /= divisor;
  reducedDenominatorScale /= divisor;

  const numeratorFactors = [reducedNumerator, reducedNumeratorScale, Q64];
  const denominatorFactors = [reducedDenominator, reducedDenominatorScale];
  for (let numeratorIndex = 0; numeratorIndex < numeratorFactors.length; numeratorIndex += 1) {
    for (
      let denominatorIndex = 0;
      denominatorIndex < denominatorFactors.length;
      denominatorIndex += 1
    ) {
      divisor = gcdU128(
        numeratorFactors[numeratorIndex]!,
        denominatorFactors[denominatorIndex]!,
      );
      numeratorFactors[numeratorIndex]! /= divisor;
      denominatorFactors[denominatorIndex]! /= divisor;
    }
  }

  let scaled = 1n;
  for (const factor of numeratorFactors) {
    scaled *= factor!;
  }
  for (const factor of denominatorFactors) {
    if (factor === 0n) throw new Error("ArithmeticOverflow");
    scaled /= factor!;
  }
  assertU128(scaled);
  return scaled;
}

function normalizedDirectQ64PriceX64(
  rawPriceX64: bigint,
  baseDecimals: number,
  quoteDecimals: number,
): bigint {
  return ratioToX64(
    rawPriceX64,
    pow10U128(baseDecimals),
    Q64,
    pow10U128(quoteDecimals),
  );
}

function normalizedInverseQ64PriceX64(
  rawPriceX64: bigint,
  baseDecimals: number,
  quoteDecimals: number,
): bigint {
  return ratioToX64(
    Q64,
    pow10U128(baseDecimals),
    rawPriceX64,
    pow10U128(quoteDecimals),
  );
}

function squareQ64ToX64(value: bigint): bigint {
  assertU128(value);
  const lo = value & U64_MAX;
  const hi = value >> 64n;
  const hiHi = checkedMulU128(hi, hi);
  if (hiHi > U64_MAX) throw new Error("ArithmeticOverflow");
  const term0 = hiHi << 64n;
  const term1 = checkedMulU128(hi, lo);
  const term2 = checkedMulU128(lo, hi);
  const term3 = checkedMulU128(lo, lo) >> 64n;
  const result = term0 + term1 + term2 + term3;
  assertU128(result);
  return result;
}

function quoteUnitLiquidityNative(
  baseReserve: bigint,
  quoteReserve: bigint,
  rawQuotePerBaseX64: bigint,
  depthTo50BpsNative?: bigint,
): bigint {
  const baseValueQuote = (baseReserve * rawQuotePerBaseX64) / Q64;
  const reserveCapacity = quoteReserve < baseValueQuote ? quoteReserve : baseValueQuote;
  return depthTo50BpsNative == null || reserveCapacity < depthTo50BpsNative
    ? reserveCapacity
    : depthTo50BpsNative;
}

function powQ64I32(base: bigint, exp: number): bigint {
  assertU128(base);
  if (!Number.isInteger(exp) || exp < -2_147_483_648 || exp > 2_147_483_647) {
    throw new Error("ArithmeticOverflow");
  }
  if (exp === 0) return Q64;
  if (exp === -2_147_483_648) throw new Error("ArithmeticOverflow");
  let invert = exp < 0;
  const unsignedExp = Math.abs(exp);
  if (unsignedExp >= 0x80000) throw new Error("ArithmeticOverflow");

  let squaredBase = base;
  let result = Q64;
  if (squaredBase >= result) {
    squaredBase = U128_MAX / squaredBase;
    invert = !invert;
  }

  let bit = 1;
  while (bit <= 0x40000) {
    if ((unsignedExp & bit) !== 0) {
      result = checkedMulU128(result, squaredBase) >> 64n;
    }
    if (bit !== 0x40000) {
      squaredBase = checkedMulU128(squaredBase, squaredBase) >> 64n;
    }
    bit <<= 1;
  }
  if (result === 0n) throw new Error("ArithmeticOverflow");
  if (invert) {
    result = U128_MAX / result;
  }
  assertU128(result);
  return result;
}

function meteoraDlmmPriceFromIdX64(activeId: number, binStep: number): bigint {
  if (!Number.isInteger(binStep) || binStep <= 0 || binStep > METEORA_DLMM_MAX_BIN_STEP) {
    throw new Error("InvalidAccountData");
  }
  const bps = (BigInt(binStep) << 64n) / 10_000n;
  const base = Q64 + bps;
  assertU128(base);
  return powQ64I32(base, activeId);
}

function bytesEqual(left: Buffer, right: Buffer): boolean {
  return left.length === right.length && left.equals(right);
}

function pubkeyBuffer(value: string | PublicKey): Buffer {
  return value instanceof PublicKey
    ? value.toBuffer()
    : new PublicKey(value).toBuffer();
}

function pubkeyFromData(data: Buffer, offset: number): PublicKey {
  return new PublicKey(data.subarray(offset, offset + 32));
}

function pubkeyAtEquals(
  data: Buffer,
  offset: number,
  expected: string | PublicKey,
): boolean {
  return bytesEqual(data.subarray(offset, offset + 32), pubkeyBuffer(expected));
}

function readU128LE(data: Buffer, offset: number): bigint {
  return data.readBigUInt64LE(offset) | (data.readBigUInt64LE(offset + 8) << 64n);
}

function readI32LE(data: Buffer, offset: number): number {
  return data.readInt32LE(offset);
}

function readI64LE(data: Buffer, offset: number): bigint {
  return data.readBigInt64LE(offset);
}

function readI128LE(data: Buffer, offset: number): bigint {
  const raw = data.readBigUInt64LE(offset) | (data.readBigUInt64LE(offset + 8) << 64n);
  return BigInt.asIntN(128, raw);
}

function readU64LE(data: Buffer, offset: number): bigint {
  return data.readBigUInt64LE(offset);
}

function writeU128LE(data: Buffer, offset: number, value: bigint): void {
  assertU128(value);
  data.writeBigUInt64LE(value & U64_MAX, offset);
  data.writeBigUInt64LE(value >> 64n, offset + 8);
}

function writeU64LE(data: Buffer, offset: number, value: bigint): void {
  if (value < 0n || value > U64_MAX) throw new Error("ArithmeticOverflow");
  data.writeBigUInt64LE(value, offset);
}

function requireAccount(
  reads: Map<string, AccountRead>,
  address: string,
  expectedOwner?: string | PublicKey,
): AccountInfo<Buffer> {
  const read = reads.get(address);
  if (!read?.info) {
    throw new Error(`missing account ${address}`);
  }
  if (expectedOwner && !read.info.owner.equals(new PublicKey(expectedOwner))) {
    throw new Error(`owner mismatch for ${address}`);
  }
  return read.info;
}

function optionalAccount(
  reads: Map<string, AccountRead>,
  address: string,
  expectedOwner?: string | PublicKey,
): AccountInfo<Buffer> | null {
  const read = reads.get(address);
  if (!read?.info) return null;
  if (expectedOwner && !read.info.owner.equals(new PublicKey(expectedOwner))) {
    throw new Error(`owner mismatch for ${address}`);
  }
  return read.info;
}

function accountData(info: AccountInfo<Buffer>): Buffer {
  return info.data;
}

function accountSlot(reads: Map<string, AccountRead>, addresses: string[]): number {
  return addresses.reduce(
    (max, address) => Math.max(max, reads.get(address)?.slot ?? 0),
    0,
  );
}

function currentUnixTimestamp(): bigint {
  return boundUnixTimestamp;
}

function capV2ObservationFields(args: {
  source: MimirReplaySourceTopology;
  capitalRequiredFloorNative: bigint;
  feeRatePpm: bigint;
  feeSource: number;
  capEligible: boolean;
}): CapObservationFields {
  const routeCorrelationGroup = args.source.routeCorrelationGroup;
  const sourceWeightBps = args.source.maxSourceWeightBps;
  const hasSourceConfigInputs =
    Number.isInteger(routeCorrelationGroup) &&
    routeCorrelationGroup! >= 0 &&
    routeCorrelationGroup! <= 65_535 &&
    Number.isInteger(sourceWeightBps) &&
    sourceWeightBps > 0 &&
    sourceWeightBps <= 10_000;
  const feeParsed = args.feeSource !== FEE_SOURCE_UNKNOWN && args.feeRatePpm >= 0n;
  const capEligible =
    args.capEligible &&
    hasSourceConfigInputs &&
    feeParsed &&
    args.capitalRequiredFloorNative > 0n;
  const economicLossFloorNative = capEligible
    ? (args.capitalRequiredFloorNative * args.feeRatePpm) / FEE_RATE_DENOMINATOR_PPM
    : 0n;
  assertU128(economicLossFloorNative);
  assertU128(args.capitalRequiredFloorNative);
  return {
    capEligible,
    grossInputToBandNative: capEligible ? args.capitalRequiredFloorNative : 0n,
    capitalRequiredFloorNative: capEligible ? args.capitalRequiredFloorNative : 0n,
    economicLossFloorNative,
    feeRatePpm: capEligible ? args.feeRatePpm : 0n,
    feeSource: capEligible ? args.feeSource : FEE_SOURCE_UNKNOWN,
    econLossBandBps: ECON_LOSS_BAND_BPS,
    routeCorrelationGroup: hasSourceConfigInputs ? routeCorrelationGroup! : 0,
    sourceWeightBps: hasSourceConfigInputs ? sourceWeightBps : 0,
    capModelFlags: CAP_MODEL_FLAGS_NONE,
  };
}

function priceOnlyCapFields(source: MimirReplaySourceTopology): CapObservationFields {
  return capV2ObservationFields({
    source,
    capitalRequiredFloorNative: 0n,
    feeRatePpm: 0n,
    feeSource: FEE_SOURCE_UNKNOWN,
    capEligible: false,
  });
}

function parseDecimalU128(value: string | undefined): bigint | null {
  if (value == null || !/^\d+$/.test(value)) return null;
  const parsed = BigInt(value);
  return parsed <= U128_MAX ? parsed : null;
}

function canonicalKernelU128(value: unknown): bigint {
  if (typeof value !== "string" || !/^\d+$/.test(value)) throw new Error("TOKEN2022_KERNEL_INVALID_RESULT");
  const parsed = BigInt(value);
  if (parsed > U128_MAX || parsed.toString() !== value) throw new Error("TOKEN2022_KERNEL_INVALID_RESULT");
  return parsed;
}

function validatePumpSwapV1MintPolicy(
  value: unknown,
  mintData: Buffer,
  expectedMint: string,
  expectedDecimals: number,
): void {
  if (value == null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("TOKEN2022_KERNEL_INVALID_RESULT");
  }
  const policy = value as Record<string, unknown>;
  const policyKeys = [
    "decimals", "metadata_pointer_present", "metadata_pointer_authority", "metadata_pointer_address",
    "permanent_delegate_present", "permanent_delegate", "default_account_state_present", "scaled_ui_amount",
    "pausable", "confidential_transfer", "transfer_hook_disabled", "token_metadata_present", "extension_hash",
  ];
  if (JSON.stringify(Object.keys(policy).sort()) !== JSON.stringify(policyKeys.sort())) {
    throw new Error("TOKEN2022_KERNEL_INVALID_RESULT");
  }
  const boolKeys = [
    "metadata_pointer_present", "permanent_delegate_present", "default_account_state_present",
    "pausable", "confidential_transfer", "transfer_hook_disabled", "token_metadata_present",
  ];
  if (
    !Number.isInteger(policy.decimals) || policy.decimals !== expectedDecimals ||
    boolKeys.some((key) => typeof policy[key] !== "boolean") ||
    ["metadata_pointer_authority", "metadata_pointer_address", "permanent_delegate", "extension_hash"]
      .some((key) => typeof policy[key] !== "string" || !/^[0-9a-f]{64}$/.test(policy[key] as string)) ||
    policy.scaled_ui_amount !== null
  ) {
    throw new Error("TOKEN2022_KERNEL_INVALID_RESULT");
  }
  const hasMetadata = mintData.length !== TOKEN_MINT_PREFIX_LEN;
  const expectedMintHex = new PublicKey(expectedMint).toBuffer().toString("hex");
  if (
    policy.permanent_delegate_present !== false ||
    policy.default_account_state_present !== false ||
    policy.pausable !== false ||
    policy.confidential_transfer !== false ||
    policy.transfer_hook_disabled !== false ||
    policy.metadata_pointer_present !== hasMetadata ||
    policy.token_metadata_present !== hasMetadata ||
    policy.metadata_pointer_address !== (hasMetadata ? expectedMintHex : "0".repeat(64))
  ) {
    throw new Error("TOKEN2022_KERNEL_RESULT_MISMATCH");
  }
}

function observeToken2022Price(args: {
  reads: Map<string, AccountRead>;
  source: MimirReplaySourceTopology;
  baseDecimals: number;
  quoteDecimals: number;
  unixTimestamp: bigint;
  rawNormalizedPriceX64: bigint;
  selectedReserve: bigint;
}): bigint {
  if (args.source.adapterVersion !== 1 || args.source.token2022Mint == null) throw new Error("TOKEN2022_KERNEL_INVALID_INPUT");
  const selectedBase = args.source.token2022Mint === args.source.baseMint;
  const selectedQuote = args.source.token2022Mint === args.source.quoteMint;
  if (selectedBase === selectedQuote) throw new Error("TOKEN2022_KERNEL_INVALID_INPUT");
  const pumpSwapV1 = args.source.adapterType === 6;
  if (pumpSwapV1 && !selectedBase) throw new Error("TOKEN2022_KERNEL_INVALID_INPUT");
  const selectedVault = selectedBase ? args.source.baseVault : args.source.quoteVault;
  const mint = requireAccount(args.reads, args.source.token2022Mint, TOKEN_2022_PROGRAM_ID);
  const vault = requireAccount(args.reads, selectedVault, TOKEN_2022_PROGRAM_ID);
  const mintData = accountData(mint);
  const vaultData = accountData(vault);
  if (
    pumpSwapV1 &&
    (
      (vaultData.length !== SPL_TOKEN_ACCOUNT_LEN && vaultData.length !== SPL_TOKEN_ACCOUNT_LEN + 5) ||
      (mintData.length === TOKEN_MINT_PREFIX_LEN && vaultData.length === SPL_TOKEN_ACCOUNT_LEN)
    )
  ) {
    throw new Error("TOKEN2022_KERNEL_INVALID_INPUT");
  }
  const input = JSON.stringify({
    selected_base: selectedBase,
    expected_mint: new PublicKey(args.source.token2022Mint).toBuffer().toString("hex"),
    expected_authority: new PublicKey(args.source.vaultAuthority).toBuffer().toString("hex"),
    expected_decimals: selectedBase ? args.baseDecimals : args.quoteDecimals,
    mint_data_hex: mintData.toString("hex"),
    vault_data_hex: vaultData.toString("hex"),
    unix_timestamp: args.unixTimestamp.toString(),
    raw_normalized_price_x64: args.rawNormalizedPriceX64.toString(),
  });
  let parsed: unknown;
  try {
    const raw = observeToken2022ClmmJson(input);
    parsed = JSON.parse(raw);
    if (JSON.stringify(parsed) !== raw) throw new Error("TOKEN2022_KERNEL_INVALID_RESULT");
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("TOKEN2022_KERNEL_")) throw error;
    throw new Error("TOKEN2022_KERNEL_INVALID_RESULT");
  }
  if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("TOKEN2022_KERNEL_INVALID_RESULT");
  const result = parsed as Record<string, unknown>;
  if (result.status === "error") {
    if (typeof result.error_code !== "string" || result.error_code.length === 0 || result.binding !== null) throw new Error("TOKEN2022_KERNEL_INVALID_RESULT");
    throw new Error(`TOKEN2022_KERNEL_${result.error_code}`);
  }
  if (result.status !== "ok" || result.error_code !== null || result.binding == null || typeof result.binding !== "object" || Array.isArray(result.binding)) throw new Error("TOKEN2022_KERNEL_INVALID_RESULT");
  const binding = result.binding as Record<string, unknown>;
  const expectedResultKeys = ["status", "error_code", "binding"];
  const expectedBindingKeys = ["selected_base", "mint_address", "mint_policy", "vault_extension_hash", "selected_multiplier_q64", "raw_normalized_price_x64", "economic_price_x64", "unix_timestamp", "reserve"];
  if (JSON.stringify(Object.keys(result).sort()) !== JSON.stringify(expectedResultKeys.sort()) || JSON.stringify(Object.keys(binding).sort()) !== JSON.stringify(expectedBindingKeys.sort())) throw new Error("TOKEN2022_KERNEL_INVALID_RESULT");
  if (binding.selected_base !== selectedBase || binding.mint_address !== new PublicKey(args.source.token2022Mint).toBuffer().toString("hex") || binding.raw_normalized_price_x64 !== args.rawNormalizedPriceX64.toString() || binding.unix_timestamp !== args.unixTimestamp.toString()) throw new Error("TOKEN2022_KERNEL_RESULT_MISMATCH");
  const reserve = canonicalKernelU128(binding.reserve);
  if (reserve !== args.selectedReserve) throw new Error("TOKEN2022_KERNEL_RESULT_MISMATCH");
  const economicPriceX64 = canonicalKernelU128(binding.economic_price_x64);
  if (pumpSwapV1) {
    validatePumpSwapV1MintPolicy(binding.mint_policy, accountData(mint), args.source.token2022Mint, selectedBase ? args.baseDecimals : args.quoteDecimals);
    if (canonicalKernelU128(binding.selected_multiplier_q64) !== Q64 || economicPriceX64 !== args.rawNormalizedPriceX64) {
      throw new Error("TOKEN2022_KERNEL_RESULT_MISMATCH");
    }
  }
  return economicPriceX64;
}

function parseDecimalU64(value: string | undefined): bigint | null {
  if (value == null || !/^\d+$/.test(value)) return null;
  const parsed = BigInt(value);
  return parsed <= U64_MAX ? parsed : null;
}

function floorDivI32(value: number, divisor: number): number {
  if (!Number.isInteger(value) || !Number.isInteger(divisor) || divisor <= 0) {
    throw new Error("ArithmeticOverflow");
  }
  let quotient = Math.trunc(value / divisor);
  if (value < 0 && value % divisor !== 0) {
    quotient -= 1;
  }
  return quotient;
}

function checkedTickAdd(left: number, right: number): number {
  const result = left + right;
  if (
    !Number.isSafeInteger(result) ||
    result < -2_147_483_648 ||
    result > 2_147_483_647
  ) {
    throw new Error("ArithmeticOverflow");
  }
  return result;
}

function tickArrayStartIndex(
  currentTick: number,
  tickSpacing: number,
  arraySize: number,
): number {
  const span = tickSpacing * arraySize;
  if (!Number.isSafeInteger(span) || span <= 0) {
    throw new Error("ArithmeticOverflow");
  }
  return floorDivI32(currentTick, span) * span;
}

function ceilDivPositive(numerator: number, denominator: number): number {
  if (numerator < 0 || denominator <= 0) throw new Error("ArithmeticOverflow");
  return Math.floor((numerator + denominator - 1) / denominator);
}

function i32BeBytes(value: number): Buffer {
  const bytes = Buffer.alloc(4);
  bytes.writeInt32BE(value);
  return bytes;
}

function clmmLiquidityDepthTo50BpsNative(liquidity: bigint): bigint {
  if (liquidity <= 0n) throw new Error("InvalidAccountData");
  const upDelta = SQRT_UP_50_BPS_X64 - Q64;
  const downDelta = Q64 - SQRT_DOWN_50_BPS_X64;
  const depthDelta = upDelta < downDelta ? upDelta : downDelta;
  const depth = (liquidity * depthDelta) / Q64;
  if (depth <= 0n) throw new Error("InvalidSourceRing");
  assertU128(depth);
  return depth;
}

function priceAdjustedClmmDepthTo50BpsNative(
  liquidity: bigint,
  normalizedPriceX64: bigint,
): bigint {
  if (normalizedPriceX64 <= 0n) throw new Error("InvalidSourceRing");
  const unitDepth = clmmLiquidityDepthTo50BpsNative(liquidity);
  const numerator = normalizedPriceX64 <= Q64 ? normalizedPriceX64 : Q64;
  const denominator = normalizedPriceX64 <= Q64 ? Q64 : normalizedPriceX64;
  const depth = (unitDepth * numerator) / denominator;
  if (depth <= 0n) throw new Error("InvalidSourceRing");
  assertU128(depth);
  return depth;
}

function ceilDivU128(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n || denominator <= 0n) throw new Error("ArithmeticOverflow");
  return (numerator + denominator - 1n) / denominator;
}

function clmmSqrtPriceX64FromTickIndex(tickIndex: number): bigint {
  if (!Number.isInteger(tickIndex) || tickIndex < -443_636 || tickIndex > 443_636) {
    throw new Error("InvalidSourceConfig");
  }
  const absTick = Math.abs(tickIndex);
  let ratio = (absTick & 0x1) !== 0
    ? 0xfffcb933bd6fad37aa2d162d1a594001n
    : 0x100000000000000000000000000000000n;
  const multiplyIfSet = (bit: number, multiplier: bigint): void => {
    if ((absTick & bit) !== 0) {
      ratio = (ratio * multiplier) >> 128n;
    }
  };
  multiplyIfSet(0x2, 0xfff97272373d413259a46990580e213an);
  multiplyIfSet(0x4, 0xfff2e50f5f656932ef12357cf3c7fdccn);
  multiplyIfSet(0x8, 0xffe5caca7e10e4e61c3624eaa0941cd0n);
  multiplyIfSet(0x10, 0xffcb9843d60f6159c9db58835c926644n);
  multiplyIfSet(0x20, 0xff973b41fa98c081472e6896dfb254c0n);
  multiplyIfSet(0x40, 0xff2ea16466c96a3843ec78b326b52861n);
  multiplyIfSet(0x80, 0xfe5dee046a99a2a811c461f1969c3053n);
  multiplyIfSet(0x100, 0xfcbe86c7900a88aedcffc83b479aa3a4n);
  multiplyIfSet(0x200, 0xf987a7253ac413176f2b074cf7815e54n);
  multiplyIfSet(0x400, 0xf3392b0822b70005940c7a398e4b70f3n);
  multiplyIfSet(0x800, 0xe7159475a2c29b7443b29c7fa6e889d9n);
  multiplyIfSet(0x1000, 0xd097f3bdfd2022b8845ad8f792aa5825n);
  multiplyIfSet(0x2000, 0xa9f746462d870fdf8a65dc1f90e061e5n);
  multiplyIfSet(0x4000, 0x70d869a156d2a1b890bb3df62baf32f7n);
  multiplyIfSet(0x8000, 0x31be135f97d08fd981231505542fcfa6n);
  multiplyIfSet(0x10000, 0x9aa508b5b7a84e1c677de54f3e99bc9n);
  multiplyIfSet(0x20000, 0x5d6af8dedb81196699c329225ee604n);
  multiplyIfSet(0x40000, 0x2216e584f5fa1ea926041bedfe98n);
  if (tickIndex > 0) {
    ratio = U256_MAX / ratio;
  }
  const sqrtPrice = ratio >> 64n;
  if (sqrtPrice <= 0n || sqrtPrice > U128_MAX) {
    throw new Error("ArithmeticOverflow");
  }
  return sqrtPrice;
}

function clmmAmountDeltaA(
  sqrtPriceA: bigint,
  sqrtPriceB: bigint,
  liquidity: bigint,
): bigint {
  if (liquidity <= 0n || sqrtPriceA <= 0n || sqrtPriceB <= 0n) {
    throw new Error("InvalidAccountData");
  }
  const lower = sqrtPriceA < sqrtPriceB ? sqrtPriceA : sqrtPriceB;
  const upper = sqrtPriceA < sqrtPriceB ? sqrtPriceB : sqrtPriceA;
  if (lower === upper) return 0n;
  const numerator = liquidity * (upper - lower) * Q64;
  const denominator = upper * lower;
  const amount = ceilDivU128(numerator, denominator);
  assertU128(amount);
  return amount;
}

function clmmAmountDeltaB(
  sqrtPriceA: bigint,
  sqrtPriceB: bigint,
  liquidity: bigint,
): bigint {
  if (liquidity <= 0n || sqrtPriceA <= 0n || sqrtPriceB <= 0n) {
    throw new Error("InvalidAccountData");
  }
  const lower = sqrtPriceA < sqrtPriceB ? sqrtPriceA : sqrtPriceB;
  const upper = sqrtPriceA < sqrtPriceB ? sqrtPriceB : sqrtPriceA;
  if (lower === upper) return 0n;
  const amount = ceilDivU128(liquidity * (upper - lower), Q64);
  assertU128(amount);
  return amount;
}

function clmmAmountAForPriceDown(args: {
  currentTickIndex: number;
  tickSpacing: number;
  liquidity: bigint;
  sqrtPrice: bigint;
  targetSqrtPrice: bigint;
  readLiquidityNet: (tickIndex: number) => bigint;
}): bigint {
  let tick = firstDownCrossingTick(args.currentTickIndex, args.tickSpacing);
  let currentSqrtPrice = args.sqrtPrice;
  let runningLiquidity = args.liquidity;
  let amount = 0n;
  while (currentSqrtPrice > args.targetSqrtPrice) {
    const boundarySqrtPrice = clmmSqrtPriceX64FromTickIndex(tick);
    const nextSqrtPrice = boundarySqrtPrice > args.targetSqrtPrice
      ? boundarySqrtPrice
      : args.targetSqrtPrice;
    if (currentSqrtPrice > nextSqrtPrice) {
      amount += clmmAmountDeltaA(
        currentSqrtPrice,
        nextSqrtPrice,
        runningLiquidity,
      );
      assertU128(amount);
    }
    if (boundarySqrtPrice <= args.targetSqrtPrice) break;
    runningLiquidity -= args.readLiquidityNet(tick);
    if (runningLiquidity <= 0n) throw new Error("InvalidAccountData");
    currentSqrtPrice = boundarySqrtPrice;
    tick = checkedTickAdd(tick, -args.tickSpacing);
  }
  return amount;
}

function clmmAmountBForPriceUp(args: {
  currentTickIndex: number;
  tickSpacing: number;
  liquidity: bigint;
  sqrtPrice: bigint;
  targetSqrtPrice: bigint;
  readLiquidityNet: (tickIndex: number) => bigint;
}): bigint {
  let tick = firstUpCrossingTick(args.currentTickIndex, args.tickSpacing);
  let currentSqrtPrice = args.sqrtPrice;
  let runningLiquidity = args.liquidity;
  let amount = 0n;
  while (currentSqrtPrice < args.targetSqrtPrice) {
    const boundarySqrtPrice = clmmSqrtPriceX64FromTickIndex(tick);
    const nextSqrtPrice = boundarySqrtPrice < args.targetSqrtPrice
      ? boundarySqrtPrice
      : args.targetSqrtPrice;
    if (nextSqrtPrice > currentSqrtPrice) {
      amount += clmmAmountDeltaB(
        currentSqrtPrice,
        nextSqrtPrice,
        runningLiquidity,
      );
      assertU128(amount);
    }
    if (boundarySqrtPrice >= args.targetSqrtPrice) break;
    runningLiquidity += args.readLiquidityNet(tick);
    if (runningLiquidity <= 0n) throw new Error("InvalidAccountData");
    currentSqrtPrice = boundarySqrtPrice;
    tick = checkedTickAdd(tick, args.tickSpacing);
  }
  return amount;
}

function routeableClmmDepthTo50BpsNative(args: {
  currentTickIndex: number;
  tickSpacing: number;
  liquidity: bigint;
  sqrtPrice: bigint;
  token0IsBase: boolean;
  readLiquidityNet: (tickIndex: number) => bigint;
}): bigint {
  const lowerSqrtPrice = (args.sqrtPrice * SQRT_DOWN_50_BPS_X64) / Q64;
  const upperSqrtPrice = ceilDivU128(args.sqrtPrice * SQRT_UP_50_BPS_X64, Q64);
  const amountAForPriceDown = clmmAmountAForPriceDown({
    currentTickIndex: args.currentTickIndex,
    tickSpacing: args.tickSpacing,
    liquidity: args.liquidity,
    sqrtPrice: args.sqrtPrice,
    targetSqrtPrice: lowerSqrtPrice,
    readLiquidityNet: args.readLiquidityNet,
  });
  const amountBForPriceUp = clmmAmountBForPriceUp({
    currentTickIndex: args.currentTickIndex,
    tickSpacing: args.tickSpacing,
    liquidity: args.liquidity,
    sqrtPrice: args.sqrtPrice,
    targetSqrtPrice: upperSqrtPrice,
    readLiquidityNet: args.readLiquidityNet,
  });
  const rawPriceX64 = squareQ64ToX64(args.sqrtPrice);
  const priceUpQuote = args.token0IsBase
    ? amountBForPriceUp
    : amountAForPriceDown;
  const priceDownQuote = args.token0IsBase
    ? (amountAForPriceDown * rawPriceX64) / Q64
    : (amountBForPriceUp * Q64) / rawPriceX64;
  const depth = priceUpQuote < priceDownQuote ? priceUpQuote : priceDownQuote;
  if (depth <= 0n) throw new Error("InvalidSourceRing");
  assertU128(depth);
  return depth;
}

function cpAmmBaseDeltaForRange(
  sqrtPriceA: bigint,
  sqrtPriceB: bigint,
  liquidityX64: bigint,
): bigint {
  if (liquidityX64 <= 0n || sqrtPriceA <= 0n || sqrtPriceB <= 0n) {
    throw new Error("InvalidAccountData");
  }
  const lower = sqrtPriceA < sqrtPriceB ? sqrtPriceA : sqrtPriceB;
  const upper = sqrtPriceA < sqrtPriceB ? sqrtPriceB : sqrtPriceA;
  if (lower === upper) return 0n;
  const amount = ceilDivU128(liquidityX64 * (upper - lower), lower * upper);
  assertU128(amount);
  return amount;
}

function cpAmmQuoteDeltaForRange(
  sqrtPriceA: bigint,
  sqrtPriceB: bigint,
  liquidityX64: bigint,
): bigint {
  if (liquidityX64 <= 0n || sqrtPriceA <= 0n || sqrtPriceB <= 0n) {
    throw new Error("InvalidAccountData");
  }
  const lower = sqrtPriceA < sqrtPriceB ? sqrtPriceA : sqrtPriceB;
  const upper = sqrtPriceA < sqrtPriceB ? sqrtPriceB : sqrtPriceA;
  if (lower === upper) return 0n;
  const amount = ceilDivU128(liquidityX64 * (upper - lower), Q64 * Q64);
  assertU128(amount);
  return amount;
}

function cpAmmDepthTo50BpsNative(args: {
  sqrtPrice: bigint;
  sqrtMinPrice: bigint;
  sqrtMaxPrice: bigint;
  liquidityX64: bigint;
  tokenAIsBase: boolean;
}): bigint {
  if (
    args.sqrtPrice <= 0n ||
    args.sqrtMinPrice <= 0n ||
    args.sqrtMaxPrice <= args.sqrtMinPrice ||
    args.sqrtPrice < args.sqrtMinPrice ||
    args.sqrtPrice > args.sqrtMaxPrice
  ) {
    throw new Error("InvalidAccountData");
  }
  const targetDown = (args.sqrtPrice * SQRT_DOWN_50_BPS_X64) / Q64;
  const targetUp = ceilDivU128(args.sqrtPrice * SQRT_UP_50_BPS_X64, Q64);
  const lowerSqrtPrice =
    targetDown < args.sqrtMinPrice ? args.sqrtMinPrice : targetDown;
  const upperSqrtPrice =
    targetUp > args.sqrtMaxPrice ? args.sqrtMaxPrice : targetUp;
  const amountAForPriceDown = cpAmmBaseDeltaForRange(
    lowerSqrtPrice,
    args.sqrtPrice,
    args.liquidityX64,
  );
  const amountBForPriceUp = cpAmmQuoteDeltaForRange(
    args.sqrtPrice,
    upperSqrtPrice,
    args.liquidityX64,
  );
  const rawPriceX64 = squareQ64ToX64(args.sqrtPrice);
  const priceUpQuote = args.tokenAIsBase
    ? amountBForPriceUp
    : amountAForPriceDown;
  const priceDownQuote = args.tokenAIsBase
    ? (amountAForPriceDown * rawPriceX64) / Q64
    : (amountBForPriceUp * Q64) / rawPriceX64;
  const depth = priceUpQuote < priceDownQuote ? priceUpQuote : priceDownQuote;
  if (depth <= 0n) throw new Error("InvalidSourceRing");
  assertU128(depth);
  return depth;
}

function unpackStrictSplTokenVault(args: {
  info: AccountInfo<Buffer>;
  tokenProgram: string | PublicKey;
  mint: string | PublicKey;
  owner: string | PublicKey;
}): bigint {
  const tokenProgram = new PublicKey(args.tokenProgram);
  if (!args.info.owner.equals(tokenProgram)) {
    throw new Error("InvalidAccountOwner");
  }
  const data = accountData(args.info);
  const supportsExtensions = tokenProgram.equals(TOKEN_2022_PROGRAM_ID);
  if (
    data.length < SPL_TOKEN_ACCOUNT_LEN ||
    (!supportsExtensions && data.length !== SPL_TOKEN_ACCOUNT_LEN)
  ) {
    throw new Error("InvalidHeaderLength");
  }
  const mint = pubkeyBuffer(args.mint);
  const owner = pubkeyBuffer(args.owner);
  if (
    !bytesEqual(
      data.subarray(SPL_TOKEN_ACCOUNT_OFFSET_MINT, SPL_TOKEN_ACCOUNT_OFFSET_MINT + 32),
      mint,
    ) ||
    !bytesEqual(
      data.subarray(SPL_TOKEN_ACCOUNT_OFFSET_OWNER, SPL_TOKEN_ACCOUNT_OFFSET_OWNER + 32),
      owner,
    )
  ) {
    throw new Error("InvalidSourceConfig");
  }
  const isNativeTag = data.readUInt32LE(SPL_TOKEN_ACCOUNT_OFFSET_IS_NATIVE_TAG);
  const nativeVaultOk =
    isNativeTag === 0 ||
    (isNativeTag === 1 && bytesEqual(mint, SPL_NATIVE_MINT_ID.toBuffer()));
  if (
    data.readUInt32LE(SPL_TOKEN_ACCOUNT_OFFSET_DELEGATE_TAG) !== 0 ||
    data[SPL_TOKEN_ACCOUNT_OFFSET_STATE] !== 1 ||
    !nativeVaultOk ||
    data.readBigUInt64LE(SPL_TOKEN_ACCOUNT_OFFSET_DELEGATED_AMOUNT) !== 0n ||
    data.readUInt32LE(SPL_TOKEN_ACCOUNT_OFFSET_CLOSE_AUTHORITY_TAG) !== 0
  ) {
    throw new Error("InvalidAccountData");
  }
  const amount = data.readBigUInt64LE(SPL_TOKEN_ACCOUNT_OFFSET_AMOUNT);
  if (amount === 0n) throw new Error("InvalidAccountData");
  return amount;
}

function sourceVaultAmounts(
  reads: Map<string, AccountRead>,
  source: MimirReplaySourceTopology,
): { baseReserve: bigint; quoteReserve: bigint } {
  const baseTokenProgram = source.baseTokenProgram ?? source.tokenProgram;
  const quoteTokenProgram = source.quoteTokenProgram ?? source.tokenProgram;
  const baseVault = requireAccount(reads, source.baseVault, baseTokenProgram);
  const quoteVault = requireAccount(reads, source.quoteVault, quoteTokenProgram);
  return {
    baseReserve: unpackStrictSplTokenVault({
      info: baseVault,
      tokenProgram: baseTokenProgram,
      mint: source.baseMint,
      owner: source.vaultAuthority,
    }),
    quoteReserve: unpackStrictSplTokenVault({
      info: quoteVault,
      tokenProgram: quoteTokenProgram,
      mint: source.quoteMint,
      owner: source.vaultAuthority,
    }),
  };
}

function isZeroPubkey(pubkey: PublicKey): boolean {
  return pubkey.toBuffer().every((byte) => byte === 0);
}

function requireRaydiumAmmV4OpenOrdersTotals(args: {
  reads: Map<string, AccountRead>;
  poolData: Buffer;
  owner: string | PublicKey;
}): { baseTotal: bigint; quoteTotal: bigint } {
  const openOrders = pubkeyFromData(
    args.poolData,
    RAYDIUM_AMM_V4_OFFSET_OPEN_ORDERS,
  );
  // Documented fallback: a pool with no OpenOrders can only use vault balances.
  if (isZeroPubkey(openOrders)) {
    return { baseTotal: 0n, quoteTotal: 0n };
  }
  const marketProgram = pubkeyFromData(
    args.poolData,
    RAYDIUM_AMM_V4_OFFSET_MARKET_PROGRAM_ID,
  );
  const openOrdersInfo = requireAccount(
    args.reads,
    openOrders.toBase58(),
    marketProgram,
  );
  const data = accountData(openOrdersInfo);
  if (data.length !== OPENBOOK_V3_OPEN_ORDERS_LEN &&
      data.length < OPENBOOK_V3_OPEN_ORDERS_OFFSET_QUOTE_TOKEN_TOTAL + 8) {
    throw new Error("InvalidHeaderLength");
  }
  if (
    !pubkeyAtEquals(
      data,
      OPENBOOK_V3_OPEN_ORDERS_OFFSET_MARKET,
      pubkeyFromData(args.poolData, RAYDIUM_AMM_V4_OFFSET_MARKET_ID),
    ) ||
    !pubkeyAtEquals(
      data,
      OPENBOOK_V3_OPEN_ORDERS_OFFSET_OWNER,
      args.owner,
    )
  ) {
    throw new Error("InvalidSourceConfig");
  }
  return {
    baseTotal: readU64LE(
      data,
      OPENBOOK_V3_OPEN_ORDERS_OFFSET_BASE_TOKEN_TOTAL,
    ),
    quoteTotal: readU64LE(
      data,
      OPENBOOK_V3_OPEN_ORDERS_OFFSET_QUOTE_TOKEN_TOTAL,
    ),
  };
}

function raydiumAmmV4FeeRatePpm(poolData: Buffer): bigint {
  const numerator = readU64LE(
    poolData,
    RAYDIUM_AMM_V4_OFFSET_TRADE_FEE_NUMERATOR,
  );
  const denominator = readU64LE(
    poolData,
    RAYDIUM_AMM_V4_OFFSET_TRADE_FEE_DENOMINATOR,
  );
  if (denominator === 0n || numerator > denominator) {
    throw new Error("InvalidAccountData");
  }
  return (numerator * FEE_RATE_DENOMINATOR_PPM) / denominator;
}

function requireDiscriminator(data: Buffer, discriminator: Buffer): void {
  if (!bytesEqual(data.subarray(0, discriminator.length), discriminator)) {
    throw new Error("InvalidMagic");
  }
}

function requireOpenTime(openTime: bigint): void {
  if (openTime > currentUnixTimestamp()) {
    throw new Error("InvalidStatus");
  }
}

function requireThresholds(
  source: MimirReplaySourceTopology,
  liquidityNative: bigint,
  depthTo50BpsNative: bigint,
): void {
  if (
    liquidityNative < BigInt(source.minLiquidityNative) ||
    depthTo50BpsNative < BigInt(source.minDepthTo50BpsNative)
  ) {
    throw new Error("SourceThresholdUnmet");
  }
}

function requireLiquidityThreshold(
  source: MimirReplaySourceTopology,
  liquidityNative: bigint,
): void {
  if (liquidityNative < BigInt(source.minLiquidityNative)) {
    throw new Error("SourceThresholdUnmet");
  }
}

function requireAmmConfigAccount(args: {
  reads: Map<string, AccountRead>;
  pubkey: PublicKey;
  source: MimirReplaySourceTopology;
  minLength: number;
}): Buffer {
  const account = requireAccount(args.reads, args.pubkey.toBase58(), args.source.programId);
  const data = accountData(account);
  if (data.length < args.minLength) throw new Error("InvalidHeaderLength");
  return data;
}

function raydiumCpmmFeeRatePpm(args: {
  reads: Map<string, AccountRead>;
  source: MimirReplaySourceTopology;
  poolData: Buffer;
}): bigint {
  const ammConfig = pubkeyFromData(args.poolData, RAYDIUM_CPMM_POOL_OFFSET_AMM_CONFIG);
  const configData = requireAmmConfigAccount({
    reads: args.reads,
    pubkey: ammConfig,
    source: args.source,
    minLength: RAYDIUM_CPMM_AMM_CONFIG_OFFSET_TRADE_FEE_RATE + 8,
  });
  return readU64LE(configData, RAYDIUM_CPMM_AMM_CONFIG_OFFSET_TRADE_FEE_RATE);
}

function raydiumClmmFeeRatePpm(args: {
  reads: Map<string, AccountRead>;
  source: MimirReplaySourceTopology;
  poolData: Buffer;
}): bigint {
  const ammConfig = pubkeyFromData(args.poolData, RAYDIUM_CLMM_POOL_OFFSET_AMM_CONFIG);
  const configData = requireAmmConfigAccount({
    reads: args.reads,
    pubkey: ammConfig,
    source: args.source,
    minLength: RAYDIUM_CLMM_AMM_CONFIG_OFFSET_TRADE_FEE_RATE + 4,
  });
  return BigInt(configData.readUInt32LE(RAYDIUM_CLMM_AMM_CONFIG_OFFSET_TRADE_FEE_RATE));
}

function orcaWhirlpoolFeeRatePpm(poolData: Buffer): bigint {
  return BigInt(poolData.readUInt16LE(ORCA_WHIRLPOOL_OFFSET_FEE_RATE));
}

function meteoraDlmmFeeRatePpm(pairData: Buffer): bigint {
  const baseFactor = BigInt(pairData.readUInt16LE(METEORA_DLMM_LB_PAIR_OFFSET_BASE_FACTOR));
  const binStep = BigInt(pairData.readUInt16LE(METEORA_DLMM_LB_PAIR_OFFSET_BIN_STEP));
  const baseFeePowerFactor =
    pairData[METEORA_DLMM_LB_PAIR_OFFSET_BASE_FEE_POWER_FACTOR]!;
  let powerFactor = 1n;
  for (let index = 0; index < baseFeePowerFactor; index += 1) {
    if (powerFactor > U64_MAX / 10n) throw new Error("ArithmeticOverflow");
    powerFactor *= 10n;
  }
  const baseProduct = baseFactor * binStep;
  if (baseProduct > U64_MAX / 10n) throw new Error("ArithmeticOverflow");
  const scaledBaseProduct = baseProduct * 10n;
  if (powerFactor !== 0n && scaledBaseProduct > U64_MAX / powerFactor) {
    throw new Error("ArithmeticOverflow");
  }
  const rawFeeNumerator = scaledBaseProduct * powerFactor;
  const feeRatePpm =
    rawFeeNumerator / (METEORA_DLMM_FEE_PRECISION / FEE_RATE_DENOMINATOR_PPM);
  if (feeRatePpm <= 0n || feeRatePpm > METEORA_DLMM_MAX_BASE_FEE_PPM) {
    throw new Error("InvalidAccountData");
  }
  return feeRatePpm;
}

function meteoraDammV2FeeRatePpm(poolData: Buffer): bigint {
  const cliffFeeNumerator = readU64LE(
    poolData,
    METEORA_DAMM_V2_POOL_OFFSET_CLIFF_FEE_NUMERATOR,
  );
  const feeRatePpm =
    (cliffFeeNumerator * 1_000_000n) / METEORA_DAMM_V2_FEE_NUMERATOR_DENOMINATOR;
  if (feeRatePpm <= 0n || feeRatePpm > 1_000_000n) {
    throw new Error("InvalidAccountData");
  }
  return feeRatePpm;
}

function raydiumClmmTickArrayPda(
  source: MimirReplaySourceTopology,
  startTickIndex: number,
): PublicKey {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("tick_array", "utf8"),
      new PublicKey(source.sourceAddress).toBuffer(),
      i32BeBytes(startTickIndex),
    ],
    new PublicKey(source.programId),
  )[0];
}

function orcaWhirlpoolTickArrayPda(
  source: MimirReplaySourceTopology,
  startTickIndex: number,
): PublicKey {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("tick_array", "utf8"),
      new PublicKey(source.sourceAddress).toBuffer(),
      Buffer.from(startTickIndex.toString()),
    ],
    new PublicKey(source.programId),
  )[0];
}

function requirePrefixDerivedAccountData(args: {
  reads: Map<string, AccountRead>;
  pubkey: PublicKey;
  owner: string | PublicKey;
  minLength: number;
}): Buffer {
  const account = requireAccount(args.reads, args.pubkey.toBase58(), args.owner);
  const data = accountData(account);
  if (data.length < args.minLength) throw new Error("InvalidHeaderLength");
  return data;
}

function raydiumClmmTickArrayData(args: {
  reads: Map<string, AccountRead>;
  pubkey: PublicKey;
  owner: string | PublicKey;
  minLength: number;
}): Buffer | null {
  const address = args.pubkey.toBase58();
  if (!args.reads.has(address)) throw new Error(`missing account ${address}`);
  const read = args.reads.get(address)!;
  if (read.failureReason != null) throw new Error(read.failureReason);
  if (!read.info) throw new Error(`missing account ${address}`);
  if (read.info.executable) throw new Error("InvalidAccountData");
  if (read.info.owner.equals(PublicKey.default)) {
    if (read.info.data.length === 0) return null;
    throw new Error("InvalidAccountData");
  }
  return requirePrefixDerivedAccountData(args);
}

function requireMinDerivedAccountData(args: {
  reads: Map<string, AccountRead>;
  pubkey: PublicKey;
  owner: string | PublicKey;
  minLength: number;
}): Buffer {
  const account = requireAccount(args.reads, args.pubkey.toBase58(), args.owner);
  const data = accountData(account);
  if (data.length < args.minLength) throw new Error("InvalidHeaderLength");
  return data;
}

function optionalOrcaWhirlpoolTickArrayData(args: {
  reads: Map<string, AccountRead>;
  pubkey: PublicKey;
  owner: string | PublicKey;
}): Buffer | null {
  const read = args.reads.get(args.pubkey.toBase58());
  if (read?.failureReason) throw new Error(read.failureReason);
  if (!read?.info) return null;
  if (!read.info.owner.equals(new PublicKey(args.owner))) {
    throw new Error(`owner mismatch for ${args.pubkey.toBase58()}`);
  }
  const data = accountData(read.info);
  if (data.length < ORCA_WHIRLPOOL_TICK_ARRAY_OFFSET_TICKS) return null;
  const discriminator = data.subarray(0, ORCA_WHIRLPOOL_TICK_ARRAY_DISCRIMINATOR.length);
  if (bytesEqual(discriminator, ORCA_WHIRLPOOL_TICK_ARRAY_DISCRIMINATOR)) {
    return data;
  }
  if (
    bytesEqual(discriminator, ORCA_WHIRLPOOL_DYNAMIC_TICK_ARRAY_DISCRIMINATOR) &&
    data.length >= ORCA_WHIRLPOOL_DYNAMIC_TICK_ARRAY_OFFSET_TICKS
  ) {
    return data;
  }
  if (data.length < ORCA_WHIRLPOOL_TICK_ARRAY_LEN) {
    return null;
  }
  return data;
}

function readRaydiumClmmTickArrayStart(
  data: Buffer,
  pool: PublicKey,
): number {
  requireDiscriminator(data, RAYDIUM_CLMM_TICK_ARRAY_DISCRIMINATOR);
  if (!pubkeyAtEquals(data, RAYDIUM_CLMM_TICK_ARRAY_OFFSET_POOL_ID, pool)) {
    throw new Error("InvalidSourceConfig");
  }
  return readI32LE(data, RAYDIUM_CLMM_TICK_ARRAY_OFFSET_START_TICK_INDEX);
}

function readOrcaWhirlpoolTickArrayStart(
  data: Buffer,
  pool: PublicKey,
): number {
  if (
    bytesEqual(
      data.subarray(0, ORCA_WHIRLPOOL_TICK_ARRAY_DISCRIMINATOR.length),
      ORCA_WHIRLPOOL_TICK_ARRAY_DISCRIMINATOR,
    )
  ) {
    if (
      data.length >= ORCA_WHIRLPOOL_TICK_ARRAY_OFFSET_WHIRLPOOL + 32 &&
      !pubkeyAtEquals(data, ORCA_WHIRLPOOL_TICK_ARRAY_OFFSET_WHIRLPOOL, pool)
    ) {
      throw new Error("InvalidSourceConfig");
    }
    return readI32LE(data, ORCA_WHIRLPOOL_TICK_ARRAY_OFFSET_START_TICK_INDEX);
  }
  requireDiscriminator(data, ORCA_WHIRLPOOL_DYNAMIC_TICK_ARRAY_DISCRIMINATOR);
  if (
    data.length < ORCA_WHIRLPOOL_DYNAMIC_TICK_ARRAY_OFFSET_TICKS ||
    !pubkeyAtEquals(data, ORCA_WHIRLPOOL_DYNAMIC_TICK_ARRAY_OFFSET_WHIRLPOOL, pool)
  ) {
    throw new Error("InvalidSourceConfig");
  }
  return readI32LE(data, ORCA_WHIRLPOOL_TICK_ARRAY_OFFSET_START_TICK_INDEX);
}

function clmmTickArrayContainsTick(args: {
  arrayStart: number;
  tickSpacing: number;
  tickIndex: number;
  arraySize: number;
}): boolean {
  const span = args.tickSpacing * args.arraySize;
  const arrayEnd = checkedTickAdd(args.arrayStart, span);
  return args.tickIndex >= args.arrayStart && args.tickIndex < arrayEnd;
}

function clmmTickOffset(args: {
  arrayStart: number;
  tickSpacing: number;
  tickIndex: number;
  arraySize: number;
  tickArrayOffsetTicks: number;
  tickLen: number;
}): number | null {
  const tickDelta = args.tickIndex - args.arrayStart;
  if (tickDelta < 0 || tickDelta % args.tickSpacing !== 0) return null;
  const index = tickDelta / args.tickSpacing;
  if (index < 0 || index >= args.arraySize) return null;
  return args.tickArrayOffsetTicks + index * args.tickLen;
}

function floorInitializedTick(tickIndex: number, tickSpacing: number): number {
  return floorDivI32(tickIndex, tickSpacing) * tickSpacing;
}

function ceilInitializedTick(tickIndex: number, tickSpacing: number): number {
  const floorTick = floorInitializedTick(tickIndex, tickSpacing);
  return floorTick === tickIndex ? floorTick : checkedTickAdd(floorTick, tickSpacing);
}

function firstDownCrossingTick(tickIndex: number, tickSpacing: number): number {
  return floorInitializedTick(tickIndex, tickSpacing);
}

function firstUpCrossingTick(tickIndex: number, tickSpacing: number): number {
  const ceilTick = ceilInitializedTick(tickIndex, tickSpacing);
  return ceilTick === tickIndex ? checkedTickAdd(ceilTick, tickSpacing) : ceilTick;
}

function clmmCrossingTicksIn50BpsWindow(args: {
  currentTickIndex: number;
  tickSpacing: number;
}): number[] {
  const targetSteps = ceilDivPositive(ECON_LOSS_BAND_BPS, args.tickSpacing);
  const targetDelta = targetSteps * args.tickSpacing;
  const lowerTick = checkedTickAdd(args.currentTickIndex, -targetDelta);
  const upperTick = checkedTickAdd(args.currentTickIndex, targetDelta);
  const ticks: number[] = [];

  let tick = firstDownCrossingTick(args.currentTickIndex, args.tickSpacing);
  while (tick >= lowerTick) {
    ticks.push(tick);
    if (tick === lowerTick) break;
    tick = checkedTickAdd(tick, -args.tickSpacing);
  }

  tick = firstUpCrossingTick(args.currentTickIndex, args.tickSpacing);
  while (tick <= upperTick) {
    ticks.push(tick);
    if (tick === upperTick) break;
    tick = checkedTickAdd(tick, args.tickSpacing);
  }

  return ticks;
}

function clmmTickArrayPrefixLengthForWindow(args: {
  arrayStart: number;
  currentTickIndex: number;
  tickSpacing: number;
  arraySize: number;
  tickArrayOffsetTicks: number;
  tickLen: number;
  minLength: number;
  fullLength: number;
}): number {
  let length = args.minLength;
  for (const tickIndex of clmmCrossingTicksIn50BpsWindow(args)) {
    const offset = clmmTickOffset({
      arrayStart: args.arrayStart,
      tickSpacing: args.tickSpacing,
      tickIndex,
      arraySize: args.arraySize,
      tickArrayOffsetTicks: args.tickArrayOffsetTicks,
      tickLen: args.tickLen,
    });
    if (offset != null) {
      length = Math.max(length, offset + args.tickLen);
    }
  }
  return Math.min(args.fullLength, length);
}

function readRaydiumClmmLiquidityNetForTick(args: {
  lowerData: Buffer | null;
  activeData: Buffer | null;
  upperData: Buffer | null;
  lowerStart: number;
  activeStart: number;
  upperStart: number;
  tickSpacing: number;
  tickIndex: number;
}): bigint {
  for (const [data, start] of [
    [args.lowerData, args.lowerStart],
    [args.activeData, args.activeStart],
    [args.upperData, args.upperStart],
  ] as const) {
    const offset = clmmTickOffset({
      arrayStart: start,
      tickSpacing: args.tickSpacing,
      tickIndex: args.tickIndex,
      arraySize: RAYDIUM_CLMM_TICK_ARRAY_SIZE,
      tickArrayOffsetTicks: RAYDIUM_CLMM_TICK_ARRAY_OFFSET_TICKS,
      tickLen: RAYDIUM_CLMM_TICK_ARRAY_TICK_LEN,
    });
    if (offset == null) continue;
    if (data === null) return 0n;
    const liquidityGross = readU128LE(
      data,
      offset + RAYDIUM_CLMM_TICK_ARRAY_TICK_OFFSET_LIQUIDITY_GROSS,
    );
    if (liquidityGross === 0n) return 0n;
    const storedTick = readI32LE(
      data,
      offset + RAYDIUM_CLMM_TICK_ARRAY_TICK_OFFSET_TICK,
    );
    if (storedTick !== args.tickIndex) throw new Error("InvalidSourceConfig");
    return readI128LE(
      data,
      offset + RAYDIUM_CLMM_TICK_ARRAY_TICK_OFFSET_LIQUIDITY_NET,
    );
  }
  throw new Error("InvalidSourceConfig");
}

function readOrcaWhirlpoolLiquidityNetForTick(args: {
  lowerData: Buffer | null;
  activeData: Buffer | null;
  upperData: Buffer | null;
  lowerStart: number;
  activeStart: number;
  upperStart: number;
  tickSpacing: number;
  tickIndex: number;
}): bigint {
  for (const [data, start] of [
    [args.lowerData, args.lowerStart],
    [args.activeData, args.activeStart],
    [args.upperData, args.upperStart],
  ] as const) {
    if (data == null) {
      if (
        clmmTickArrayContainsTick({
          arrayStart: start,
          tickSpacing: args.tickSpacing,
          tickIndex: args.tickIndex,
          arraySize: ORCA_WHIRLPOOL_TICK_ARRAY_SIZE,
        })
      ) {
        return 0n;
      }
      continue;
    }
    const offset = clmmTickOffset({
      arrayStart: start,
      tickSpacing: args.tickSpacing,
      tickIndex: args.tickIndex,
      arraySize: ORCA_WHIRLPOOL_TICK_ARRAY_SIZE,
      tickArrayOffsetTicks: ORCA_WHIRLPOOL_TICK_ARRAY_OFFSET_TICKS,
      tickLen: ORCA_WHIRLPOOL_TICK_ARRAY_TICK_LEN,
    });
    if (offset == null) continue;
    if (
      bytesEqual(
        data.subarray(0, ORCA_WHIRLPOOL_TICK_ARRAY_DISCRIMINATOR.length),
        ORCA_WHIRLPOOL_DYNAMIC_TICK_ARRAY_DISCRIMINATOR,
      )
    ) {
      if (data.length < ORCA_WHIRLPOOL_DYNAMIC_TICK_ARRAY_OFFSET_TICKS) {
        throw new Error("InvalidHeaderLength");
      }
      const index = (args.tickIndex - start) / args.tickSpacing;
      const initializedBitmap = readU128LE(
        data,
        ORCA_WHIRLPOOL_DYNAMIC_TICK_ARRAY_OFFSET_BITMAP,
      );
      if ((initializedBitmap & (1n << BigInt(index))) === 0n) return 0n;
      let dynamicOffset = ORCA_WHIRLPOOL_DYNAMIC_TICK_ARRAY_OFFSET_TICKS;
      for (let cursor = 0; cursor < index; cursor += 1) {
        dynamicOffset += (initializedBitmap & (1n << BigInt(cursor))) === 0n
          ? ORCA_WHIRLPOOL_DYNAMIC_TICK_ARRAY_UNINITIALIZED_TICK_LEN
          : ORCA_WHIRLPOOL_TICK_ARRAY_TICK_LEN;
      }
      if (
        dynamicOffset + ORCA_WHIRLPOOL_TICK_ARRAY_TICK_OFFSET_LIQUIDITY_NET + 16 >
        data.length
      ) {
        throw new Error("InvalidHeaderLength");
      }
      return readI128LE(
        data,
        dynamicOffset + ORCA_WHIRLPOOL_TICK_ARRAY_TICK_OFFSET_LIQUIDITY_NET,
      );
    }
    requireDiscriminator(data, ORCA_WHIRLPOOL_TICK_ARRAY_DISCRIMINATOR);
    if (
      offset + ORCA_WHIRLPOOL_TICK_ARRAY_TICK_OFFSET_INITIALIZED >=
      data.length
    ) {
      return 0n;
    }
    if (data[offset + ORCA_WHIRLPOOL_TICK_ARRAY_TICK_OFFSET_INITIALIZED] === 0) {
      return 0n;
    }
    if (
      offset + ORCA_WHIRLPOOL_TICK_ARRAY_TICK_OFFSET_LIQUIDITY_NET + 16 >
      data.length
    ) {
      return 0n;
    }
    return readI128LE(
      data,
      offset + ORCA_WHIRLPOOL_TICK_ARRAY_TICK_OFFSET_LIQUIDITY_NET,
    );
  }
  throw new Error("InvalidSourceConfig");
}

function routeableClmmMinLiquidityIn50BpsWindow(args: {
  currentTickIndex: number;
  tickSpacing: number;
  liquidity: bigint;
  readLiquidityNet: (tickIndex: number) => bigint;
}): bigint {
  const targetSteps = ceilDivPositive(ECON_LOSS_BAND_BPS, args.tickSpacing);
  const targetDelta = targetSteps * args.tickSpacing;
  const lowerTick = checkedTickAdd(args.currentTickIndex, -targetDelta);
  const upperTick = checkedTickAdd(args.currentTickIndex, targetDelta);
  let minLiquidity = args.liquidity;
  let runningLiquidity = args.liquidity;

  let tick = firstDownCrossingTick(args.currentTickIndex, args.tickSpacing);
  while (tick >= lowerTick) {
    const liquidityNet = args.readLiquidityNet(tick);
    runningLiquidity -= liquidityNet;
    if (runningLiquidity <= 0n) throw new Error("InvalidAccountData");
    if (runningLiquidity < minLiquidity) minLiquidity = runningLiquidity;
    if (tick === lowerTick) break;
    tick = checkedTickAdd(tick, -args.tickSpacing);
  }

  tick = firstUpCrossingTick(args.currentTickIndex, args.tickSpacing);
  runningLiquidity = args.liquidity;
  while (tick <= upperTick) {
    const liquidityNet = args.readLiquidityNet(tick);
    runningLiquidity += liquidityNet;
    if (runningLiquidity <= 0n) throw new Error("InvalidAccountData");
    if (runningLiquidity < minLiquidity) minLiquidity = runningLiquidity;
    if (tick === upperTick) break;
    tick = checkedTickAdd(tick, args.tickSpacing);
  }

  assertU128(minLiquidity);
  return minLiquidity;
}

function routeableRaydiumClmmDepthTo50BpsNative(args: {
  reads: Map<string, AccountRead>;
  source: MimirReplaySourceTopology;
  currentTickIndex: number;
  tickSpacing: number;
  liquidity: bigint;
  sqrtPrice: bigint;
  token0IsBase: boolean;
}): bigint {
  const pool = new PublicKey(args.source.sourceAddress);
  const activeStart = tickArrayStartIndex(
    args.currentTickIndex,
    args.tickSpacing,
    RAYDIUM_CLMM_TICK_ARRAY_SIZE,
  );
  const span = args.tickSpacing * RAYDIUM_CLMM_TICK_ARRAY_SIZE;
  const lowerStart = checkedTickAdd(activeStart, -span);
  const upperStart = checkedTickAdd(activeStart, span);
  const lowerData = raydiumClmmTickArrayData({
    reads: args.reads,
    pubkey: raydiumClmmTickArrayPda(args.source, lowerStart),
    owner: args.source.programId,
    minLength: RAYDIUM_CLMM_TICK_ARRAY_OFFSET_TICKS,
  });
  const activeData = raydiumClmmTickArrayData({
    reads: args.reads,
    pubkey: raydiumClmmTickArrayPda(args.source, activeStart),
    owner: args.source.programId,
    minLength: RAYDIUM_CLMM_TICK_ARRAY_OFFSET_TICKS,
  });
  const upperData = raydiumClmmTickArrayData({
    reads: args.reads,
    pubkey: raydiumClmmTickArrayPda(args.source, upperStart),
    owner: args.source.programId,
    minLength: RAYDIUM_CLMM_TICK_ARRAY_OFFSET_TICKS,
  });
  const decodedActiveStart = activeData === null ? activeStart : readRaydiumClmmTickArrayStart(activeData, pool);
  const decodedLowerStart = lowerData === null ? lowerStart : readRaydiumClmmTickArrayStart(lowerData, pool);
  const decodedUpperStart = upperData === null ? upperStart : readRaydiumClmmTickArrayStart(upperData, pool);
  if (
    decodedActiveStart !== activeStart ||
    decodedLowerStart !== lowerStart ||
    decodedUpperStart !== upperStart ||
    !clmmTickArrayContainsTick({
      arrayStart: decodedActiveStart,
      tickSpacing: args.tickSpacing,
      tickIndex: args.currentTickIndex,
      arraySize: RAYDIUM_CLMM_TICK_ARRAY_SIZE,
    })
  ) {
    throw new Error("InvalidSourceConfig");
  }
  return routeableClmmDepthTo50BpsNative({
    currentTickIndex: args.currentTickIndex,
    tickSpacing: args.tickSpacing,
    liquidity: args.liquidity,
    sqrtPrice: args.sqrtPrice,
    token0IsBase: args.token0IsBase,
    readLiquidityNet: (tickIndex) =>
      readRaydiumClmmLiquidityNetForTick({
        lowerData,
        activeData,
        upperData,
        lowerStart,
        activeStart,
        upperStart,
        tickSpacing: args.tickSpacing,
        tickIndex,
      }),
  });
}

function routeableOrcaWhirlpoolDepthTo50BpsNative(args: {
  reads: Map<string, AccountRead>;
  source: MimirReplaySourceTopology;
  currentTickIndex: number;
  tickSpacing: number;
  liquidity: bigint;
  sqrtPrice: bigint;
  tokenAIsBase: boolean;
}): bigint {
  const pool = new PublicKey(args.source.sourceAddress);
  const activeStart = tickArrayStartIndex(
    args.currentTickIndex,
    args.tickSpacing,
    ORCA_WHIRLPOOL_TICK_ARRAY_SIZE,
  );
  const span = args.tickSpacing * ORCA_WHIRLPOOL_TICK_ARRAY_SIZE;
  const lowerStart = checkedTickAdd(activeStart, -span);
  const upperStart = checkedTickAdd(activeStart, span);
  const lowerData = optionalOrcaWhirlpoolTickArrayData({
    reads: args.reads,
    pubkey: orcaWhirlpoolTickArrayPda(args.source, lowerStart),
    owner: args.source.programId,
  });
  const activeData = optionalOrcaWhirlpoolTickArrayData({
    reads: args.reads,
    pubkey: orcaWhirlpoolTickArrayPda(args.source, activeStart),
    owner: args.source.programId,
  });
  const upperData = optionalOrcaWhirlpoolTickArrayData({
    reads: args.reads,
    pubkey: orcaWhirlpoolTickArrayPda(args.source, upperStart),
    owner: args.source.programId,
  });
  const decodedActiveStart = activeData
    ? readOrcaWhirlpoolTickArrayStart(activeData, pool)
    : activeStart;
  const decodedLowerStart = lowerData
    ? readOrcaWhirlpoolTickArrayStart(lowerData, pool)
    : lowerStart;
  const decodedUpperStart = upperData
    ? readOrcaWhirlpoolTickArrayStart(upperData, pool)
    : upperStart;
  if (
    decodedActiveStart !== activeStart ||
    decodedLowerStart !== lowerStart ||
    decodedUpperStart !== upperStart ||
    !clmmTickArrayContainsTick({
      arrayStart: decodedActiveStart,
      tickSpacing: args.tickSpacing,
      tickIndex: args.currentTickIndex,
      arraySize: ORCA_WHIRLPOOL_TICK_ARRAY_SIZE,
    })
  ) {
    throw new Error("InvalidSourceConfig");
  }
  return routeableClmmDepthTo50BpsNative({
    currentTickIndex: args.currentTickIndex,
    tickSpacing: args.tickSpacing,
    liquidity: args.liquidity,
    sqrtPrice: args.sqrtPrice,
    token0IsBase: args.tokenAIsBase,
    readLiquidityNet: (tickIndex) =>
      readOrcaWhirlpoolLiquidityNetForTick({
        lowerData,
        activeData,
        upperData,
        lowerStart,
        activeStart,
        upperStart,
        tickSpacing: args.tickSpacing,
        tickIndex,
      }),
  });
}

function observeRaydiumCpmmSource(args: {
  reads: Map<string, AccountRead>;
  source: MimirReplaySourceTopology;
  feedDecimals: FeedDecimals;
}): LiveObservationParts {
  const source = args.source;
  const pool = requireAccount(args.reads, source.sourceAddress, source.programId);
  const poolData = accountData(pool);
  if (poolData.length !== RAYDIUM_CPMM_POOL_STATE_MAINNET_LEN) {
    throw new Error("InvalidHeaderLength");
  }
  requireDiscriminator(poolData, RAYDIUM_CPMM_POOL_STATE_DISCRIMINATOR);
  if ((poolData[RAYDIUM_CPMM_POOL_OFFSET_STATUS]! & RAYDIUM_CPMM_STATUS_SWAP_DISABLED_MASK) !== 0) {
    throw new Error("InvalidStatus");
  }
  requireOpenTime(readU64LE(poolData, RAYDIUM_CPMM_POOL_OFFSET_OPEN_TIME));
  if (
    !pubkeyAtEquals(poolData, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_PROGRAM, TOKEN_PROGRAM_ID) ||
    !pubkeyAtEquals(poolData, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_PROGRAM, TOKEN_PROGRAM_ID) ||
    new PublicKey(source.tokenProgram).toBase58() !== TOKEN_PROGRAM_ID.toBase58()
  ) {
    throw new Error("InvalidSourceConfig");
  }

  const token0IsBase =
    pubkeyAtEquals(poolData, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_VAULT, source.baseVault) &&
    pubkeyAtEquals(poolData, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_VAULT, source.quoteVault) &&
    pubkeyAtEquals(poolData, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_MINT, source.baseMint) &&
    pubkeyAtEquals(poolData, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_MINT, source.quoteMint);
  const token1IsBase =
    pubkeyAtEquals(poolData, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_VAULT, source.baseVault) &&
    pubkeyAtEquals(poolData, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_VAULT, source.quoteVault) &&
    pubkeyAtEquals(poolData, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_MINT, source.baseMint) &&
    pubkeyAtEquals(poolData, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_MINT, source.quoteMint);
  if (!token0IsBase && !token1IsBase) {
    throw new Error("InvalidSourceConfig");
  }

  const mint0Decimals = poolData[RAYDIUM_CPMM_POOL_OFFSET_MINT_0_DECIMALS]!;
  const mint1Decimals = poolData[RAYDIUM_CPMM_POOL_OFFSET_MINT_1_DECIMALS]!;
  const baseDecimals = token0IsBase ? mint0Decimals : mint1Decimals;
  const quoteDecimals = token0IsBase ? mint1Decimals : mint0Decimals;
  if (
    baseDecimals !== args.feedDecimals.baseDecimals ||
    quoteDecimals !== args.feedDecimals.quoteDecimals
  ) {
    throw new Error("InvalidSourceConfig");
  }
  const protocol0 = readU64LE(poolData, RAYDIUM_CPMM_POOL_OFFSET_PROTOCOL_FEES_TOKEN_0);
  const protocol1 = readU64LE(poolData, RAYDIUM_CPMM_POOL_OFFSET_PROTOCOL_FEES_TOKEN_1);
  const fund0 = readU64LE(poolData, RAYDIUM_CPMM_POOL_OFFSET_FUND_FEES_TOKEN_0);
  const fund1 = readU64LE(poolData, RAYDIUM_CPMM_POOL_OFFSET_FUND_FEES_TOKEN_1);
  const fee0 = protocol0 + fund0;
  const fee1 = protocol1 + fund1;
  const { baseReserve: grossBaseReserve, quoteReserve: grossQuoteReserve } =
    sourceVaultAmounts(args.reads, source);
  const baseFee = token0IsBase ? fee0 : fee1;
  const quoteFee = token0IsBase ? fee1 : fee0;
  if (grossBaseReserve < baseFee || grossQuoteReserve < quoteFee) {
    throw new Error("InvalidAccountData");
  }
  const baseReserve = grossBaseReserve - baseFee;
  const quoteReserve = grossQuoteReserve - quoteFee;
  const priceX64 = normalizedCpmmPriceX64(
    baseReserve,
    quoteReserve,
    baseDecimals,
    quoteDecimals,
    source.direction,
  );
  const depthTo50BpsNative = cpmmDepthTo50BpsNative(baseReserve, quoteReserve);
  const liquidityNative = baseReserve < quoteReserve ? baseReserve : quoteReserve;
  let cap = priceOnlyCapFields(source);
  try {
    const feeRatePpm = raydiumCpmmFeeRatePpm({
      reads: args.reads,
      source,
      poolData,
    });
    cap = capV2ObservationFields({
      source,
      capitalRequiredFloorNative: depthTo50BpsNative,
      feeRatePpm,
      feeSource: FEE_SOURCE_AMM_CONFIG,
      capEligible: true,
    });
  } catch {
    cap = priceOnlyCapFields(source);
  }
  requireThresholds(source, liquidityNative, depthTo50BpsNative);
  return {
    priceX64,
    baseReserve,
    quoteReserve,
    baseDecimals,
    quoteDecimals,
    confidenceBps: 1,
    spreadBps: 0,
    depthTo50BpsNative,
    liquidityNative,
    cap,
  };
}

interface PumpSwapFeeComponents {
  lpFeeBps: bigint;
  protocolFeeBps: bigint;
  creatorFeeBps: bigint;
}

interface PumpSwapFeeTier extends PumpSwapFeeComponents {
  marketCapThreshold: bigint;
}

function validatePumpSwapFeeComponents(
  fees: PumpSwapFeeComponents,
): PumpSwapFeeComponents {
  const components = [
    fees.lpFeeBps,
    fees.protocolFeeBps,
    fees.creatorFeeBps,
  ];
  if (components.some((component) => component < 0n || component > 10_000n)) {
    throw new Error("InvalidAccountData");
  }
  if (components.reduce((total, component) => total + component, 0n) > 10_000n) {
    throw new Error("InvalidAccountData");
  }
  return fees;
}

function pumpSwapFeeComponentsFromData(
  data: Buffer,
  offset: number,
): PumpSwapFeeComponents {
  if (offset < 0 || offset + 24 > data.length) {
    throw new Error("InvalidAccountData");
  }
  return validatePumpSwapFeeComponents({
    lpFeeBps: readU64LE(data, offset),
    protocolFeeBps: readU64LE(data, offset + 8),
    creatorFeeBps: readU64LE(data, offset + 16),
  });
}

function decodePumpSwapFeeTiers(
  data: Buffer,
  offset: number,
  count: number,
): { tiers: PumpSwapFeeTier[]; endOffset: number } {
  if (
    !Number.isInteger(count) ||
    count < 0 ||
    count > PUMPSWAP_MAX_FEE_TIERS ||
    offset < 0 ||
    count > Math.floor((data.length - offset) / PUMPSWAP_FEE_TIER_LEN)
  ) {
    throw new Error("InvalidAccountData");
  }
  const tiers: PumpSwapFeeTier[] = [];
  for (let index = 0; index < count; index += 1) {
    const entryOffset = offset + index * PUMPSWAP_FEE_TIER_LEN;
    const tier = {
      marketCapThreshold: readU128LE(data, entryOffset),
      ...pumpSwapFeeComponentsFromData(data, entryOffset + 16),
    };
    if (
      tiers.length > 0 &&
      tier.marketCapThreshold <= tiers[tiers.length - 1]!.marketCapThreshold
    ) {
      throw new Error("InvalidAccountData");
    }
    tiers.push(tier);
  }
  return {
    tiers,
    endOffset: offset + count * PUMPSWAP_FEE_TIER_LEN,
  };
}

function decodePumpSwapFeeConfig(info: AccountInfo<Buffer>): {
  flatFees: PumpSwapFeeComponents;
  regularFeeTiers: PumpSwapFeeTier[];
  stableFeeTiers: PumpSwapFeeTier[];
  exoticFees: PumpSwapFeeComponents;
} {
  if (!info.owner.equals(PUMP_FEE_PROGRAM_ID)) {
    throw new Error("InvalidAccountData");
  }
  const data = accountData(info);
  if (
    data.length < PUMPSWAP_FEE_CONFIG_OFFSET_FEE_TIERS + 4 ||
    data[8] !== PUMPSWAP_FEE_CONFIG_BUMP ||
    data.subarray(9, 41).every((byte) => byte === 0) ||
    !bytesEqual(
      data.subarray(0, PUMPSWAP_FEE_CONFIG_DISCRIMINATOR.length),
      PUMPSWAP_FEE_CONFIG_DISCRIMINATOR,
    )
  ) {
    throw new Error("InvalidAccountData");
  }
  const flatFees = pumpSwapFeeComponentsFromData(
    data,
    PUMPSWAP_FEE_CONFIG_OFFSET_FLAT_FEES,
  );
  const regularFeeTierCount = data.readUInt32LE(
    PUMPSWAP_FEE_CONFIG_OFFSET_FEE_TIERS_LEN,
  );
  if (regularFeeTierCount === 0) throw new Error("InvalidAccountData");
  const regular = decodePumpSwapFeeTiers(
    data,
    PUMPSWAP_FEE_CONFIG_OFFSET_FEE_TIERS,
    regularFeeTierCount,
  );
  if (
    regular.tiers.length === 0 ||
    regular.endOffset + 4 > data.length
  ) {
    throw new Error("InvalidAccountData");
  }
  const stableFeeTierCount = data.readUInt32LE(regular.endOffset);
  const stable = decodePumpSwapFeeTiers(
    data,
    regular.endOffset + 4,
    stableFeeTierCount,
  );
  let offset = stable.endOffset;
  let exoticFees: PumpSwapFeeComponents = {
    lpFeeBps: 0n,
    protocolFeeBps: 0n,
    creatorFeeBps: 0n,
  };
  if (data.length === 4_097) {
    exoticFees = pumpSwapFeeComponentsFromData(data, offset);
    offset += 24;
  }
  if (
    offset !== data.length &&
    !(
      (data.length === 4_073 || data.length === 4_097) &&
      data.subarray(offset).every((byte) => byte === 0)
    )
  ) {
    throw new Error("InvalidAccountData");
  }
  return {
    flatFees,
    regularFeeTiers: regular.tiers,
    stableFeeTiers: stable.tiers,
    exoticFees,
  };
}

function pumpSwapStrictBool(data: Buffer, offset: number): boolean {
  const value = data[offset];
  if (value !== 0 && value !== 1) throw new Error("InvalidAccountData");
  return value === 1;
}

function decodePumpSwapGlobalConfig(
  info: AccountInfo<Buffer>,
): { fees: PumpSwapFeeComponents; disableFlags: number; creatorFeeEnabled: boolean } {
  if (!info.owner.equals(PUMPSWAP_PROGRAM_ID)) {
    throw new Error("InvalidAccountData");
  }
  const data = accountData(info);
  if (
    (data.length !== PUMPSWAP_GLOBAL_CONFIG_LEN &&
      data.length !== PUMPSWAP_GLOBAL_CONFIG_LEN_CURRENT) ||
    !bytesEqual(
      data.subarray(0, PUMPSWAP_GLOBAL_CONFIG_DISCRIMINATOR.length),
      PUMPSWAP_GLOBAL_CONFIG_DISCRIMINATOR,
    )
  ) {
    throw new Error("InvalidAccountData");
  }
  const config = {
    fees: validatePumpSwapFeeComponents({
      lpFeeBps: readU64LE(data, PUMPSWAP_GLOBAL_CONFIG_OFFSET_LP_FEE_BPS),
      protocolFeeBps: readU64LE(
        data,
        PUMPSWAP_GLOBAL_CONFIG_OFFSET_PROTOCOL_FEE_BPS,
      ),
      creatorFeeBps: readU64LE(
        data,
        PUMPSWAP_GLOBAL_CONFIG_OFFSET_CREATOR_FEE_BPS,
      ),
    }),
    disableFlags: data[PUMPSWAP_GLOBAL_CONFIG_OFFSET_DISABLE_FLAGS]!,
  };
  if ((config.disableFlags & ~0x1f) !== 0) throw new Error("InvalidAccountData");
  pumpSwapStrictBool(data, PUMPSWAP_GLOBAL_CONFIG_OFFSET_MAYHEM_ENABLED);
  pumpSwapStrictBool(data, PUMPSWAP_GLOBAL_CONFIG_OFFSET_CASHBACK_ENABLED);
  pumpSwapStrictBool(data, PUMPSWAP_GLOBAL_CONFIG_OFFSET_BOOST_ENABLED);
  if (readU64LE(data, PUMPSWAP_GLOBAL_CONFIG_OFFSET_BUYBACK_BPS) > 10_000n) {
    throw new Error("InvalidAccountData");
  }
  if (data.length === PUMPSWAP_GLOBAL_CONFIG_LEN_CURRENT) {
    const creatorFeeEnabled = pumpSwapStrictBool(
      data,
      PUMPSWAP_GLOBAL_CONFIG_OFFSET_CREATOR_FEE_ENABLED,
    );
    if (readU64LE(data, PUMPSWAP_GLOBAL_CONFIG_OFFSET_MAX_CREATOR_FEE_BPS) > 10_000n) {
      throw new Error("InvalidAccountData");
    }
    return { ...config, creatorFeeEnabled };
  }
  return { ...config, creatorFeeEnabled: false };
}

function validatePumpSwapClassicMint(args: {
  reads: Map<string, AccountRead>;
  mint: PublicKey;
  decimals: number;
}): void {
  const mint = requireAccount(args.reads, args.mint.toBase58(), TOKEN_PROGRAM_ID);
  const data = accountData(mint);
  if (
    data.length !== TOKEN_MINT_PREFIX_LEN ||
    data[TOKEN_MINT_OFFSET_INITIALIZED] !== 1 ||
    data[TOKEN_MINT_OFFSET_DECIMALS] !== args.decimals ||
    args.decimals > 18
  ) {
    throw new Error("InvalidAccountData");
  }
}

function pumpSwapMintSupply(args: {
  reads: Map<string, AccountRead>;
  baseMint: PublicKey;
  baseTokenProgram: PublicKey;
  baseDecimals: number;
}): bigint {
  if (
    !args.baseTokenProgram.equals(TOKEN_PROGRAM_ID) &&
    !args.baseTokenProgram.equals(TOKEN_2022_PROGRAM_ID)
  ) {
    throw new Error("InvalidSourceConfig");
  }
  const mint = requireAccount(
    args.reads,
    args.baseMint.toBase58(),
    args.baseTokenProgram,
  );
  const data = accountData(mint);
  if (
    data.length < TOKEN_MINT_PREFIX_LEN ||
    data[TOKEN_MINT_OFFSET_INITIALIZED] !== 1 ||
    data[TOKEN_MINT_OFFSET_DECIMALS] !== args.baseDecimals
  ) {
    throw new Error("InvalidAccountData");
  }
  const supply = readU64LE(data, TOKEN_MINT_OFFSET_SUPPLY);
  if (supply === 0n) {
    throw new Error("InvalidAccountData");
  }
  return supply;
}

function validatePumpSwapPoolIdentity(args: {
  source: MimirReplaySourceTopology;
  poolData: Buffer;
}): { baseMint: PublicKey; canonical: boolean } {
  const poolIndex = args.poolData.readUInt16LE(PUMPSWAP_OFFSET_INDEX);
  const poolCreator = pubkeyFromData(args.poolData, PUMPSWAP_OFFSET_CREATOR);
  const poolBaseMint = pubkeyFromData(args.poolData, PUMPSWAP_OFFSET_BASE_MINT);
  const poolQuoteMint = pubkeyFromData(args.poolData, PUMPSWAP_OFFSET_QUOTE_MINT);
  const indexBytes = Buffer.alloc(2);
  indexBytes.writeUInt16LE(poolIndex);
  const [derivedPoolAddress, derivedPoolBump] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("pool"),
      indexBytes,
      poolCreator.toBuffer(),
      poolBaseMint.toBuffer(),
      poolQuoteMint.toBuffer(),
    ],
    PUMPSWAP_PROGRAM_ID,
  );
  if (
    !derivedPoolAddress.equals(new PublicKey(args.source.sourceAddress)) ||
    args.poolData[PUMPSWAP_OFFSET_BUMP] !== derivedPoolBump
  ) {
    throw new Error("InvalidSourceConfig");
  }
  const [canonicalCreator] = PublicKey.findProgramAddressSync(
    [Buffer.from("pool-authority"), poolBaseMint.toBuffer()],
    PUMP_PROGRAM_ID,
  );
  const canonical = poolCreator.equals(canonicalCreator);
  if (canonical && poolIndex !== 0) {
    throw new Error("InvalidSourceConfig");
  }
  return { baseMint: poolBaseMint, canonical };
}

function pumpSwapFeeRatePpm(args: {
  reads: Map<string, AccountRead>;
  poolData: Buffer;
  poolIdentity: { baseMint: PublicKey; canonical: boolean };
  globalConfig: { fees: PumpSwapFeeComponents; disableFlags: number; creatorFeeEnabled: boolean };
  poolBaseReserve: bigint;
  poolBaseTokenProgram: PublicKey;
  poolBaseDecimals: number;
  effectiveQuoteReserve: bigint;
  isMayhemMode: boolean;
  poolCreatorFeeBps: bigint;
}): bigint {
  const feeConfig = decodePumpSwapFeeConfig(requireAccount(
    args.reads,
    PUMPSWAP_FEE_CONFIG_ADDRESS.toBase58(),
    PUMP_FEE_PROGRAM_ID,
  ));
  let fees: PumpSwapFeeComponents;
  if (!args.poolIdentity.canonical) {
    fees = feeConfig.flatFees;
  } else {
    if (
      args.effectiveQuoteReserve <= 0n ||
      args.effectiveQuoteReserve > U128_MAX ||
      args.poolBaseReserve <= 0n ||
      args.poolBaseReserve > U128_MAX
    ) {
      throw new Error("InvalidAccountData");
    }
    const supply = pumpSwapMintSupply({
      reads: args.reads,
      baseMint: args.poolIdentity.baseMint,
      baseTokenProgram: args.poolBaseTokenProgram,
      baseDecimals: args.poolBaseDecimals,
    });
    const marketCapNumerator = args.effectiveQuoteReserve *
      (args.isMayhemMode ? PUMPSWAP_MAYHEM_MARKET_CAP_SUPPLY : supply);
    if (marketCapNumerator > U256_MAX) throw new Error("ArithmeticOverflow");
    const marketCap = marketCapNumerator / args.poolBaseReserve;
    if (marketCap > U128_MAX) throw new Error("ArithmeticOverflow");
    const selectTier = (tiers: PumpSwapFeeTier[]): PumpSwapFeeComponents => {
      let selected = tiers[0]!;
      for (const tier of tiers) {
        if (tier.marketCapThreshold > marketCap) break;
        selected = tier;
      }
      return selected;
    };
    const poolQuoteMint = pubkeyFromData(
      args.poolData,
      PUMPSWAP_OFFSET_QUOTE_MINT,
    );
    if (
      isZeroPubkey(poolQuoteMint) ||
      poolQuoteMint.equals(SPL_NATIVE_MINT_ID) ||
      poolQuoteMint.equals(PUMPSWAP_NATIVE_MINT_2022_ID)
    ) {
      fees = selectTier(feeConfig.regularFeeTiers);
    } else if (poolQuoteMint.equals(PUMPSWAP_USDC_MINT_ID)) {
      fees = selectTier(
        feeConfig.stableFeeTiers.length > 0
          ? feeConfig.stableFeeTiers
          : feeConfig.regularFeeTiers,
      );
    } else {
      const exotic = feeConfig.exoticFees;
      fees = exotic.lpFeeBps === 0n && exotic.protocolFeeBps === 0n &&
        exotic.creatorFeeBps === 0n
        ? feeConfig.flatFees
        : exotic;
    }
  }

  const selectedCreatorFeeBps =
    args.globalConfig.creatorFeeEnabled &&
      args.poolCreatorFeeBps > 0n
      ? args.poolCreatorFeeBps
      : fees.creatorFeeBps;
  const coinCreator = pubkeyFromData(
    args.poolData,
    PUMPSWAP_OFFSET_COIN_CREATOR,
  );
  const effectiveFees = validatePumpSwapFeeComponents({
    ...fees,
    creatorFeeBps: isZeroPubkey(coinCreator) ? 0n : selectedCreatorFeeBps,
  });
  const totalBps =
    effectiveFees.lpFeeBps + effectiveFees.protocolFeeBps + effectiveFees.creatorFeeBps;
  if (totalBps < 1n || totalBps > 10_000n) {
    throw new Error("InvalidAccountData");
  }
  return totalBps * 100n;
}

function observePumpSwapSource(args: {
  reads: Map<string, AccountRead>;
  source: MimirReplaySourceTopology;
  feedDecimals: FeedDecimals;
}): LiveObservationParts {
  const source = args.source;
  if (new PublicKey(source.programId).toBase58() !== PUMPSWAP_PROGRAM_ID.toBase58()) {
    throw new Error("InvalidSourceConfig");
  }
  const baseTokenProgram = new PublicKey(
    source.baseTokenProgram ?? source.tokenProgram,
  );
  const quoteTokenProgram = new PublicKey(
    source.quoteTokenProgram ?? source.tokenProgram,
  );
  const pumpSwapV1 = source.adapterVersion === 1;
  if (
    (!baseTokenProgram.equals(TOKEN_PROGRAM_ID) &&
      !baseTokenProgram.equals(TOKEN_2022_PROGRAM_ID)) ||
    (!quoteTokenProgram.equals(TOKEN_PROGRAM_ID) &&
      !quoteTokenProgram.equals(TOKEN_2022_PROGRAM_ID))
  ) {
    throw new Error("InvalidSourceConfig");
  }
  if (pumpSwapV1 && (
    source.adapterType !== 6 || sourceMimirAdapterType(source) !== 6 ||
    source.token2022Mint !== source.baseMint ||
    !new PublicKey(source.tokenProgram).equals(TOKEN_2022_PROGRAM_ID) ||
    !baseTokenProgram.equals(TOKEN_2022_PROGRAM_ID) ||
    !quoteTokenProgram.equals(TOKEN_PROGRAM_ID) ||
    source.direction !== MIMIR_SOURCE_DIRECTION_QUOTE_PER_BASE
  )) {
    throw new Error("InvalidSourceConfig");
  }
  const pool = requireAccount(args.reads, source.sourceAddress, source.programId);
  const poolData = accountData(pool);
  if (!PUMPSWAP_POOL_LENGTHS.includes(poolData.length)) {
    throw new Error("InvalidHeaderLength");
  }
  requireDiscriminator(poolData, PUMPSWAP_POOL_DISCRIMINATOR);

  const poolBaseIsSourceBase =
    pubkeyAtEquals(poolData, PUMPSWAP_OFFSET_BASE_VAULT, source.baseVault) &&
    pubkeyAtEquals(poolData, PUMPSWAP_OFFSET_QUOTE_VAULT, source.quoteVault) &&
    pubkeyAtEquals(poolData, PUMPSWAP_OFFSET_BASE_MINT, source.baseMint) &&
    pubkeyAtEquals(poolData, PUMPSWAP_OFFSET_QUOTE_MINT, source.quoteMint);
  const poolQuoteIsSourceBase =
    pubkeyAtEquals(poolData, PUMPSWAP_OFFSET_QUOTE_VAULT, source.baseVault) &&
    pubkeyAtEquals(poolData, PUMPSWAP_OFFSET_BASE_VAULT, source.quoteVault) &&
    pubkeyAtEquals(poolData, PUMPSWAP_OFFSET_QUOTE_MINT, source.baseMint) &&
    pubkeyAtEquals(poolData, PUMPSWAP_OFFSET_BASE_MINT, source.quoteMint);
  if (!poolBaseIsSourceBase && !poolQuoteIsSourceBase) {
    throw new Error("InvalidSourceConfig");
  }
  if (pumpSwapV1 && !poolBaseIsSourceBase) throw new Error("InvalidSourceConfig");
  const poolIdentity = validatePumpSwapPoolIdentity({ source, poolData });

  const baseDecimals = args.feedDecimals.baseDecimals;
  const quoteDecimals = args.feedDecimals.quoteDecimals;
  if (
    !Number.isInteger(baseDecimals) ||
    !Number.isInteger(quoteDecimals) ||
    baseDecimals < 0 ||
    baseDecimals > 18 ||
    quoteDecimals < 0 ||
    quoteDecimals > 18
  ) {
    throw new Error("InvalidSourceConfig");
  }

  const { baseReserve, quoteReserve } = sourceVaultAmounts(args.reads, source);
  const poolBaseReserve = poolBaseIsSourceBase ? baseReserve : quoteReserve;
  const poolQuoteReserve = poolBaseIsSourceBase ? quoteReserve : baseReserve;
  const poolBaseTokenProgram = poolBaseIsSourceBase
    ? baseTokenProgram
    : quoteTokenProgram;
  const poolBaseDecimals = poolBaseIsSourceBase ? baseDecimals : quoteDecimals;
  if (pumpSwapV1) {
    validatePumpSwapClassicMint({
      reads: args.reads,
      mint: new PublicKey(source.quoteMint),
      decimals: quoteDecimals,
    });
    pumpSwapMintSupply({
      reads: args.reads,
      baseMint: poolIdentity.baseMint,
      baseTokenProgram: poolBaseTokenProgram,
      baseDecimals: poolBaseDecimals,
    });
  }
  const virtualQuoteReserve = readI128LE(
    poolData,
    PUMPSWAP_OFFSET_VIRTUAL_QUOTE_RESERVES,
  );
  const effectiveQuoteReserve = poolQuoteReserve + virtualQuoteReserve;
  if (effectiveQuoteReserve <= 0n || effectiveQuoteReserve > U128_MAX) {
    throw new Error("InvalidAccountData");
  }
  const isMayhemMode = pumpSwapStrictBool(
    poolData,
    PUMPSWAP_OFFSET_IS_MAYHEM_MODE,
  );
  pumpSwapStrictBool(poolData, PUMPSWAP_OFFSET_IS_CASHBACK_COIN);
  pumpSwapStrictBool(poolData, PUMPSWAP_POOL_OFFSET_CAN_EDIT);
  const poolCreatorFeeBps = readU64LE(
    poolData,
    PUMPSWAP_POOL_OFFSET_CREATOR_FEE_BPS,
  );
  const globalConfig = decodePumpSwapGlobalConfig(requireAccount(
    args.reads,
    PUMPSWAP_GLOBAL_CONFIG_ADDRESS.toBase58(),
    PUMPSWAP_PROGRAM_ID,
  ));
  if ((globalConfig.disableFlags & PUMPSWAP_DISABLE_BUY_OR_SELL) !== 0) {
    throw new Error("InvalidStatus");
  }
  const priceBaseReserve = poolBaseIsSourceBase
    ? poolBaseReserve
    : effectiveQuoteReserve;
  const priceQuoteReserve = poolBaseIsSourceBase
    ? effectiveQuoteReserve
    : poolBaseReserve;
  const rawNormalizedPriceX64 = normalizedCpmmPriceX64(
    priceBaseReserve,
    priceQuoteReserve,
    baseDecimals,
    quoteDecimals,
    source.direction,
  );
  const priceX64 = pumpSwapV1
    ? observeToken2022Price({
        reads: args.reads,
        source,
        baseDecimals,
        quoteDecimals,
        unixTimestamp: currentUnixTimestamp(),
        rawNormalizedPriceX64,
        selectedReserve: baseReserve,
      })
    : rawNormalizedPriceX64;
  const realExecutableBase = poolBaseIsSourceBase
    ? poolBaseReserve
    : poolQuoteReserve;
  const realExecutableQuote = poolBaseIsSourceBase
    ? poolQuoteReserve
    : poolBaseReserve;
  const depthTo50BpsNative = cpmmDepthTo50BpsNative(
    realExecutableBase,
    realExecutableQuote,
  );
  const liquidityNative = realExecutableBase < realExecutableQuote
    ? realExecutableBase
    : realExecutableQuote;
  const feeRatePpm = pumpSwapFeeRatePpm({
    reads: args.reads,
    poolData,
    poolIdentity,
    poolBaseReserve,
    poolBaseTokenProgram,
    poolBaseDecimals,
    effectiveQuoteReserve,
    globalConfig,
    isMayhemMode,
    poolCreatorFeeBps,
  });
  const cap = capV2ObservationFields({
    source,
    capitalRequiredFloorNative: depthTo50BpsNative,
    feeRatePpm,
    feeSource: FEE_SOURCE_AMM_CONFIG,
    capEligible: true,
  });
  requireThresholds(source, liquidityNative, depthTo50BpsNative);
  return {
    priceX64,
    baseReserve: priceBaseReserve,
    quoteReserve: priceQuoteReserve,
    baseDecimals,
    quoteDecimals,
    confidenceBps: 1,
    spreadBps: 0,
    depthTo50BpsNative,
    liquidityNative,
    cap,
  };
}

function observeRaydiumAmmV4Source(args: {
  reads: Map<string, AccountRead>;
  source: MimirReplaySourceTopology;
  feedDecimals: FeedDecimals;
}): LiveObservationParts {
  const source = args.source;
  if (new PublicKey(source.programId).toBase58() !== RAYDIUM_AMM_V4_PROGRAM_ID.toBase58()) {
    throw new Error("InvalidSourceConfig");
  }
  if (new PublicKey(source.tokenProgram).toBase58() !== TOKEN_PROGRAM_ID.toBase58()) {
    throw new Error("InvalidSourceConfig");
  }
  const pool = requireAccount(args.reads, source.sourceAddress, source.programId);
  const poolData = accountData(pool);
  if (poolData.length !== RAYDIUM_AMM_V4_STATE_LEN) {
    throw new Error("InvalidHeaderLength");
  }
  const status = readU64LE(poolData, RAYDIUM_AMM_V4_OFFSET_STATUS);
  if (
    status !== RAYDIUM_AMM_V4_STATUS_INITIALIZED &&
    status !== RAYDIUM_AMM_V4_STATUS_SWAP_ONLY
  ) {
    throw new Error("InvalidStatus");
  }
  requireOpenTime(readU64LE(poolData, RAYDIUM_AMM_V4_OFFSET_POOL_OPEN_TIME));

  const poolBaseIsSourceBase =
    pubkeyAtEquals(poolData, RAYDIUM_AMM_V4_OFFSET_BASE_VAULT, source.baseVault) &&
    pubkeyAtEquals(poolData, RAYDIUM_AMM_V4_OFFSET_QUOTE_VAULT, source.quoteVault) &&
    pubkeyAtEquals(poolData, RAYDIUM_AMM_V4_OFFSET_BASE_MINT, source.baseMint) &&
    pubkeyAtEquals(poolData, RAYDIUM_AMM_V4_OFFSET_QUOTE_MINT, source.quoteMint);
  const poolQuoteIsSourceBase =
    pubkeyAtEquals(poolData, RAYDIUM_AMM_V4_OFFSET_QUOTE_VAULT, source.baseVault) &&
    pubkeyAtEquals(poolData, RAYDIUM_AMM_V4_OFFSET_BASE_VAULT, source.quoteVault) &&
    pubkeyAtEquals(poolData, RAYDIUM_AMM_V4_OFFSET_QUOTE_MINT, source.baseMint) &&
    pubkeyAtEquals(poolData, RAYDIUM_AMM_V4_OFFSET_BASE_MINT, source.quoteMint);
  if (!poolBaseIsSourceBase && !poolQuoteIsSourceBase) {
    throw new Error("InvalidSourceConfig");
  }

  const poolBaseDecimals = Number(readU64LE(poolData, RAYDIUM_AMM_V4_OFFSET_BASE_DECIMAL));
  const poolQuoteDecimals = Number(readU64LE(poolData, RAYDIUM_AMM_V4_OFFSET_QUOTE_DECIMAL));
  if (
    !Number.isInteger(poolBaseDecimals) ||
    !Number.isInteger(poolQuoteDecimals) ||
    poolBaseDecimals < 0 ||
    poolBaseDecimals > 18 ||
    poolQuoteDecimals < 0 ||
    poolQuoteDecimals > 18
  ) {
    throw new Error("InvalidAccountData");
  }
  const baseDecimals = poolBaseIsSourceBase ? poolBaseDecimals : poolQuoteDecimals;
  const quoteDecimals = poolBaseIsSourceBase ? poolQuoteDecimals : poolBaseDecimals;
  if (
    baseDecimals !== args.feedDecimals.baseDecimals ||
    quoteDecimals !== args.feedDecimals.quoteDecimals
  ) {
    throw new Error("InvalidSourceConfig");
  }

  const { baseReserve: sourceBaseVault, quoteReserve: sourceQuoteVault } =
    sourceVaultAmounts(args.reads, source);
  const poolBaseVault = poolBaseIsSourceBase ? sourceBaseVault : sourceQuoteVault;
  const poolQuoteVault = poolBaseIsSourceBase ? sourceQuoteVault : sourceBaseVault;
  const openOrders = requireRaydiumAmmV4OpenOrdersTotals({
    reads: args.reads,
    poolData,
    owner: source.vaultAuthority,
  });
  const basePnl = readU64LE(poolData, RAYDIUM_AMM_V4_OFFSET_BASE_NEED_TAKE_PNL);
  const quotePnl = readU64LE(poolData, RAYDIUM_AMM_V4_OFFSET_QUOTE_NEED_TAKE_PNL);
  const poolBaseGross = poolBaseVault + openOrders.baseTotal;
  const poolQuoteGross = poolQuoteVault + openOrders.quoteTotal;
  if (poolBaseGross <= basePnl || poolQuoteGross <= quotePnl) {
    throw new Error("InvalidAccountData");
  }
  const poolBaseReserve = poolBaseGross - basePnl;
  const poolQuoteReserve = poolQuoteGross - quotePnl;
  const baseReserve = poolBaseIsSourceBase ? poolBaseReserve : poolQuoteReserve;
  const quoteReserve = poolBaseIsSourceBase ? poolQuoteReserve : poolBaseReserve;
  const priceX64 = normalizedCpmmPriceX64(
    baseReserve,
    quoteReserve,
    baseDecimals,
    quoteDecimals,
    source.direction,
  );
  const depthTo50BpsNative = cpmmDepthTo50BpsNative(baseReserve, quoteReserve);
  const liquidityNative = baseReserve < quoteReserve ? baseReserve : quoteReserve;
  let cap = priceOnlyCapFields(source);
  try {
    cap = capV2ObservationFields({
      source,
      capitalRequiredFloorNative: depthTo50BpsNative,
      feeRatePpm: raydiumAmmV4FeeRatePpm(poolData),
      feeSource: FEE_SOURCE_POOL_INLINE,
      capEligible: true,
    });
  } catch {
    cap = priceOnlyCapFields(source);
  }
  requireThresholds(source, liquidityNative, depthTo50BpsNative);
  return {
    priceX64,
    baseReserve,
    quoteReserve,
    baseDecimals,
    quoteDecimals,
    confidenceBps: 1,
    spreadBps: 0,
    depthTo50BpsNative,
    liquidityNative,
    cap,
  };
}

function observeRaydiumClmmSource(args: {
  reads: Map<string, AccountRead>;
  source: MimirReplaySourceTopology;
  feedDecimals: FeedDecimals;
}): LiveObservationParts {
  const source = args.source;
  if (source.direction !== MIMIR_SOURCE_DIRECTION_QUOTE_PER_BASE) {
    throw new Error("InvalidSourceConfig");
  }
  if (source.vaultAuthority !== source.sourceAddress) {
    throw new Error("InvalidSourceConfig");
  }
  const pool = requireAccount(args.reads, source.sourceAddress, source.programId);
  const poolData = accountData(pool);
  if (poolData.length !== RAYDIUM_CLMM_POOL_STATE_LEN) {
    throw new Error("InvalidHeaderLength");
  }
  requireDiscriminator(poolData, RAYDIUM_CLMM_POOL_STATE_DISCRIMINATOR);
  if ((poolData[RAYDIUM_CLMM_POOL_OFFSET_STATUS]! & RAYDIUM_CLMM_STATUS_SWAP_DISABLED_MASK) !== 0) {
    throw new Error("InvalidStatus");
  }
  requireOpenTime(readU64LE(poolData, RAYDIUM_CLMM_POOL_OFFSET_OPEN_TIME));
  const token0IsBase =
    pubkeyAtEquals(poolData, RAYDIUM_CLMM_POOL_OFFSET_TOKEN_VAULT_0, source.baseVault) &&
    pubkeyAtEquals(poolData, RAYDIUM_CLMM_POOL_OFFSET_TOKEN_VAULT_1, source.quoteVault) &&
    pubkeyAtEquals(poolData, RAYDIUM_CLMM_POOL_OFFSET_TOKEN_MINT_0, source.baseMint) &&
    pubkeyAtEquals(poolData, RAYDIUM_CLMM_POOL_OFFSET_TOKEN_MINT_1, source.quoteMint);
  const token1IsBase =
    pubkeyAtEquals(poolData, RAYDIUM_CLMM_POOL_OFFSET_TOKEN_VAULT_1, source.baseVault) &&
    pubkeyAtEquals(poolData, RAYDIUM_CLMM_POOL_OFFSET_TOKEN_VAULT_0, source.quoteVault) &&
    pubkeyAtEquals(poolData, RAYDIUM_CLMM_POOL_OFFSET_TOKEN_MINT_1, source.baseMint) &&
    pubkeyAtEquals(poolData, RAYDIUM_CLMM_POOL_OFFSET_TOKEN_MINT_0, source.quoteMint);
  if (!token0IsBase && !token1IsBase) {
    throw new Error("InvalidSourceConfig");
  }
  const mint0Decimals = poolData[RAYDIUM_CLMM_POOL_OFFSET_MINT_DECIMALS_0]!;
  const mint1Decimals = poolData[RAYDIUM_CLMM_POOL_OFFSET_MINT_DECIMALS_1]!;
  const baseDecimals = token0IsBase ? mint0Decimals : mint1Decimals;
  const quoteDecimals = token0IsBase ? mint1Decimals : mint0Decimals;
  if (
    baseDecimals !== args.feedDecimals.baseDecimals ||
    quoteDecimals !== args.feedDecimals.quoteDecimals
  ) {
    throw new Error("InvalidSourceConfig");
  }
  const tickSpacing = poolData.readUInt16LE(RAYDIUM_CLMM_POOL_OFFSET_TICK_SPACING);
  const liquidity = readU128LE(poolData, RAYDIUM_CLMM_POOL_OFFSET_LIQUIDITY);
  const sqrtPrice = readU128LE(poolData, RAYDIUM_CLMM_POOL_OFFSET_SQRT_PRICE_X64);
  const tickCurrent = readI32LE(poolData, RAYDIUM_CLMM_POOL_OFFSET_TICK_CURRENT);
  if (tickSpacing === 0 || liquidity === 0n || sqrtPrice === 0n) {
    throw new Error("InvalidAccountData");
  }
  const { baseReserve, quoteReserve } = sourceVaultAmounts(args.reads, source);
  const rawPriceX64 = squareQ64ToX64(sqrtPrice);
  const rawNormalizedPriceX64 = token0IsBase
    ? normalizedDirectQ64PriceX64(rawPriceX64, baseDecimals, quoteDecimals)
    : normalizedInverseQ64PriceX64(rawPriceX64, baseDecimals, quoteDecimals);
  const priceX64 = source.adapterVersion === 1
    ? observeToken2022Price({
        reads: args.reads,
        source,
        baseDecimals,
        quoteDecimals,
        unixTimestamp: currentUnixTimestamp(),
        rawNormalizedPriceX64,
        selectedReserve: source.token2022Mint === source.baseMint ? baseReserve : quoteReserve,
      })
    : rawNormalizedPriceX64;
  const spreadBps = Math.min(tickSpacing, 10_000);
  let depthTo50BpsNative = 1n;
  let cap = priceOnlyCapFields(source);
  try {
    const feeRatePpm = raydiumClmmFeeRatePpm({
      reads: args.reads,
      source,
      poolData,
    });
    depthTo50BpsNative = routeableRaydiumClmmDepthTo50BpsNative({
      reads: args.reads,
      source,
      currentTickIndex: tickCurrent,
      tickSpacing,
      liquidity,
      sqrtPrice,
      token0IsBase,
    });
    cap = capV2ObservationFields({
      source,
      capitalRequiredFloorNative: depthTo50BpsNative,
      feeRatePpm,
      feeSource: FEE_SOURCE_AMM_CONFIG,
      capEligible: true,
    });
  } catch {
    depthTo50BpsNative = 1n;
    cap = priceOnlyCapFields(source);
  }
  const rawQuotePerBaseX64 = token0IsBase ? rawPriceX64 : (Q64 * Q64) / rawPriceX64;
  const liquidityNative = quoteUnitLiquidityNative(
    baseReserve,
    quoteReserve,
    rawQuotePerBaseX64,
    cap.capEligible ? depthTo50BpsNative : undefined,
  );
  if (cap.capEligible) {
    requireThresholds(source, liquidityNative, depthTo50BpsNative);
  } else {
    requireLiquidityThreshold(source, liquidityNative);
  }
  return {
    priceX64,
    baseReserve,
    quoteReserve,
    baseDecimals,
    quoteDecimals,
    confidenceBps: 5,
    spreadBps,
    depthTo50BpsNative,
    liquidityNative,
    cap,
  };
}

function observeOrcaWhirlpoolSource(args: {
  reads: Map<string, AccountRead>;
  source: MimirReplaySourceTopology;
  feedDecimals: FeedDecimals;
}): LiveObservationParts {
  const source = args.source;
  if (source.direction !== MIMIR_SOURCE_DIRECTION_QUOTE_PER_BASE) {
    throw new Error("InvalidSourceConfig");
  }
  const pool = requireAccount(args.reads, source.sourceAddress, source.programId);
  const poolData = accountData(pool);
  if (poolData.length !== ORCA_WHIRLPOOL_ACCOUNT_LEN) {
    throw new Error("InvalidHeaderLength");
  }
  requireDiscriminator(poolData, ORCA_WHIRLPOOL_DISCRIMINATOR);
  const config = poolData.subarray(
    ORCA_WHIRLPOOL_OFFSET_CONFIG,
    ORCA_WHIRLPOOL_OFFSET_CONFIG + 32,
  );
  if (!bytesEqual(config, ORCA_WHIRLPOOLS_CONFIG_MAINNET)) {
    throw new Error("InvalidSourceConfig");
  }
  const tokenAIsBase =
    pubkeyAtEquals(poolData, ORCA_WHIRLPOOL_OFFSET_TOKEN_VAULT_A, source.baseVault) &&
    pubkeyAtEquals(poolData, ORCA_WHIRLPOOL_OFFSET_TOKEN_VAULT_B, source.quoteVault) &&
    pubkeyAtEquals(poolData, ORCA_WHIRLPOOL_OFFSET_TOKEN_MINT_A, source.baseMint) &&
    pubkeyAtEquals(poolData, ORCA_WHIRLPOOL_OFFSET_TOKEN_MINT_B, source.quoteMint);
  const tokenBIsBase =
    pubkeyAtEquals(poolData, ORCA_WHIRLPOOL_OFFSET_TOKEN_VAULT_B, source.baseVault) &&
    pubkeyAtEquals(poolData, ORCA_WHIRLPOOL_OFFSET_TOKEN_VAULT_A, source.quoteVault) &&
    pubkeyAtEquals(poolData, ORCA_WHIRLPOOL_OFFSET_TOKEN_MINT_B, source.baseMint) &&
    pubkeyAtEquals(poolData, ORCA_WHIRLPOOL_OFFSET_TOKEN_MINT_A, source.quoteMint);
  if (!tokenAIsBase && !tokenBIsBase) {
    throw new Error("InvalidSourceConfig");
  }
  const tickSpacing = poolData.readUInt16LE(ORCA_WHIRLPOOL_OFFSET_TICK_SPACING);
  const liquidity = readU128LE(poolData, ORCA_WHIRLPOOL_OFFSET_LIQUIDITY);
  const sqrtPrice = readU128LE(poolData, ORCA_WHIRLPOOL_OFFSET_SQRT_PRICE);
  const tickCurrent = readI32LE(poolData, ORCA_WHIRLPOOL_OFFSET_TICK_CURRENT_INDEX);
  if (tickSpacing === 0 || liquidity === 0n || sqrtPrice === 0n) {
    throw new Error("InvalidAccountData");
  }
  const { baseReserve, quoteReserve } = sourceVaultAmounts(args.reads, source);
  const rawPriceX64 = squareQ64ToX64(sqrtPrice);
  const priceX64 = tokenAIsBase
    ? normalizedDirectQ64PriceX64(
        rawPriceX64,
        args.feedDecimals.baseDecimals,
        args.feedDecimals.quoteDecimals,
      )
    : normalizedInverseQ64PriceX64(
        rawPriceX64,
        args.feedDecimals.baseDecimals,
        args.feedDecimals.quoteDecimals,
      );
  const spreadBps = Math.min(tickSpacing, 10_000);
  let depthTo50BpsNative = 1n;
  let cap = priceOnlyCapFields(source);
  try {
    const feeRatePpm = orcaWhirlpoolFeeRatePpm(poolData);
    depthTo50BpsNative = routeableOrcaWhirlpoolDepthTo50BpsNative({
      reads: args.reads,
      source,
      currentTickIndex: tickCurrent,
      tickSpacing,
      liquidity,
      sqrtPrice,
      tokenAIsBase,
    });
    cap = capV2ObservationFields({
      source,
      capitalRequiredFloorNative: depthTo50BpsNative,
      feeRatePpm,
      feeSource: FEE_SOURCE_POOL_INLINE,
      capEligible: true,
    });
  } catch {
    depthTo50BpsNative = 1n;
    cap = priceOnlyCapFields(source);
  }
  const rawQuotePerBaseX64 = tokenAIsBase ? rawPriceX64 : (Q64 * Q64) / rawPriceX64;
  const liquidityNative = quoteUnitLiquidityNative(
    baseReserve,
    quoteReserve,
    rawQuotePerBaseX64,
    cap.capEligible ? depthTo50BpsNative : undefined,
  );
  if (cap.capEligible) {
    requireThresholds(source, liquidityNative, depthTo50BpsNative);
  } else {
    requireLiquidityThreshold(source, liquidityNative);
  }
  return {
    priceX64,
    baseReserve,
    quoteReserve,
    baseDecimals: args.feedDecimals.baseDecimals,
    quoteDecimals: args.feedDecimals.quoteDecimals,
    confidenceBps: 5,
    spreadBps,
    depthTo50BpsNative,
    liquidityNative,
    cap,
  };
}

function observeMeteoraDammV2Source(args: {
  reads: Map<string, AccountRead>;
  source: MimirReplaySourceTopology;
  feedDecimals: FeedDecimals;
  clockSlot: number;
}): LiveObservationParts {
  const source = args.source;
  if (source.direction !== MIMIR_SOURCE_DIRECTION_QUOTE_PER_BASE) {
    throw new Error("InvalidSourceConfig");
  }
  if (
    new PublicKey(source.programId).toBase58() !==
    METEORA_DAMM_V2_PROGRAM_ID.toBase58()
  ) {
    throw new Error("InvalidSourceConfig");
  }
  const pool = requireAccount(args.reads, source.sourceAddress, source.programId);
  const poolData = accountData(pool);
  if (poolData.length !== METEORA_DAMM_V2_POOL_LEN) {
    throw new Error("InvalidHeaderLength");
  }
  requireDiscriminator(poolData, METEORA_DAMM_V2_POOL_DISCRIMINATOR);
  if (poolData[METEORA_DAMM_V2_POOL_OFFSET_POOL_STATUS] !== METEORA_DAMM_V2_POOL_STATUS_ENABLED) {
    throw new Error("InvalidStatus");
  }
  const activationType = poolData[METEORA_DAMM_V2_POOL_OFFSET_ACTIVATION_TYPE]!;
  const currentActivationPoint =
    activationType === METEORA_DAMM_V2_ACTIVATION_TYPE_SLOT
      ? BigInt(args.clockSlot)
      : activationType === METEORA_DAMM_V2_ACTIVATION_TYPE_TIMESTAMP
        ? currentUnixTimestamp()
        : null;
  if (
    currentActivationPoint == null ||
    readU64LE(poolData, METEORA_DAMM_V2_POOL_OFFSET_ACTIVATION_POINT) > currentActivationPoint
  ) {
    throw new Error("InvalidStatus");
  }
  const tokenAIsBase =
    pubkeyAtEquals(poolData, METEORA_DAMM_V2_POOL_OFFSET_TOKEN_A_VAULT, source.baseVault) &&
    pubkeyAtEquals(poolData, METEORA_DAMM_V2_POOL_OFFSET_TOKEN_B_VAULT, source.quoteVault) &&
    pubkeyAtEquals(poolData, METEORA_DAMM_V2_POOL_OFFSET_TOKEN_A_MINT, source.baseMint) &&
    pubkeyAtEquals(poolData, METEORA_DAMM_V2_POOL_OFFSET_TOKEN_B_MINT, source.quoteMint);
  const tokenBIsBase =
    pubkeyAtEquals(poolData, METEORA_DAMM_V2_POOL_OFFSET_TOKEN_B_VAULT, source.baseVault) &&
    pubkeyAtEquals(poolData, METEORA_DAMM_V2_POOL_OFFSET_TOKEN_A_VAULT, source.quoteVault) &&
    pubkeyAtEquals(poolData, METEORA_DAMM_V2_POOL_OFFSET_TOKEN_B_MINT, source.baseMint) &&
    pubkeyAtEquals(poolData, METEORA_DAMM_V2_POOL_OFFSET_TOKEN_A_MINT, source.quoteMint);
  if (!tokenAIsBase && !tokenBIsBase) {
    throw new Error("InvalidSourceConfig");
  }
  const liquidityX64 = readU128LE(poolData, METEORA_DAMM_V2_POOL_OFFSET_LIQUIDITY);
  const sqrtPrice = readU128LE(poolData, METEORA_DAMM_V2_POOL_OFFSET_SQRT_PRICE);
  const sqrtMinPrice = readU128LE(poolData, METEORA_DAMM_V2_POOL_OFFSET_SQRT_MIN_PRICE);
  const sqrtMaxPrice = readU128LE(poolData, METEORA_DAMM_V2_POOL_OFFSET_SQRT_MAX_PRICE);
  if (liquidityX64 === 0n || sqrtPrice === 0n) {
    throw new Error("InvalidAccountData");
  }
  const { baseReserve, quoteReserve } = sourceVaultAmounts(args.reads, source);
  const rawPriceX64 = squareQ64ToX64(sqrtPrice);
  const priceX64 = tokenAIsBase
    ? normalizedDirectQ64PriceX64(
        rawPriceX64,
        args.feedDecimals.baseDecimals,
        args.feedDecimals.quoteDecimals,
      )
    : normalizedInverseQ64PriceX64(
        rawPriceX64,
        args.feedDecimals.baseDecimals,
        args.feedDecimals.quoteDecimals,
      );
  const liquidityNative = baseReserve < quoteReserve ? baseReserve : quoteReserve;
  let depthTo50BpsNative = 1n;
  let cap = priceOnlyCapFields(source);
  try {
    const feeRatePpm = meteoraDammV2FeeRatePpm(poolData);
    depthTo50BpsNative = cpAmmDepthTo50BpsNative({
      sqrtPrice,
      sqrtMinPrice,
      sqrtMaxPrice,
      liquidityX64,
      tokenAIsBase,
    });
    cap = capV2ObservationFields({
      source,
      capitalRequiredFloorNative: depthTo50BpsNative,
      feeRatePpm,
      feeSource: FEE_SOURCE_POOL_INLINE,
      capEligible: true,
    });
  } catch {
    depthTo50BpsNative = 1n;
    cap = priceOnlyCapFields(source);
  }
  if (cap.capEligible) {
    requireThresholds(source, liquidityNative, depthTo50BpsNative);
  } else {
    requireLiquidityThreshold(source, liquidityNative);
  }
  return {
    priceX64,
    baseReserve,
    quoteReserve,
    baseDecimals: args.feedDecimals.baseDecimals,
    quoteDecimals: args.feedDecimals.quoteDecimals,
    confidenceBps: 5,
    spreadBps: 0,
    depthTo50BpsNative,
    liquidityNative,
    cap,
  };
}

function meteoraBinArrayIndex(activeId: number): number {
  let quotient = Math.trunc(activeId / METEORA_DLMM_MAX_BIN_PER_ARRAY);
  if (activeId < 0 && activeId % METEORA_DLMM_MAX_BIN_PER_ARRAY !== 0) {
    quotient -= 1;
  }
  return quotient;
}

function meteoraBinArrayPda(source: MimirReplaySourceTopology, activeId: number): PublicKey {
  return meteoraBinArrayPdaForIndex(source, meteoraBinArrayIndex(activeId));
}

function meteoraBinArrayPdaForIndex(
  source: MimirReplaySourceTopology,
  index: number,
): PublicKey {
  const indexBytes = Buffer.alloc(8);
  indexBytes.writeBigInt64LE(BigInt(index));
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("bin_array"),
      new PublicKey(source.sourceAddress).toBuffer(),
      indexBytes,
    ],
    new PublicKey(source.programId),
  )[0];
}

function meteoraBinArrayLowerBinId(arrayIndex: number): number {
  return arrayIndex * METEORA_DLMM_MAX_BIN_PER_ARRAY;
}

function meteoraBinArrayLocalIndex(binId: number, arrayIndex: number): number {
  return binId - meteoraBinArrayLowerBinId(arrayIndex);
}

function meteoraDepthWindow(activeId: number, binStep: number): {
  lowerBinId: number;
  upperBinId: number;
} {
  if (binStep === 0) throw new Error("InvalidAccountData");
  const targetBins = Math.ceil(ECON_LOSS_BAND_BPS / binStep);
  return {
    lowerBinId: activeId - targetBins,
    upperBinId: activeId + targetBins,
  };
}

function meteoraBinArrayIndicesForDepthWindow(
  activeId: number,
  binStep: number,
): number[] {
  const { lowerBinId, upperBinId } = meteoraDepthWindow(activeId, binStep);
  const lowerArrayIndex = meteoraBinArrayIndex(lowerBinId);
  const upperArrayIndex = meteoraBinArrayIndex(upperBinId);
  const indices: number[] = [];
  for (let index = lowerArrayIndex; index <= upperArrayIndex; index += 1) {
    indices.push(index);
  }
  return indices;
}

function meteoraBinArraySliceLengthForLocalIndex(upperLocalIndex: number): number {
  if (
    !Number.isInteger(upperLocalIndex) ||
    upperLocalIndex < 0 ||
    upperLocalIndex >= METEORA_DLMM_MAX_BIN_PER_ARRAY
  ) {
    throw new Error("InvalidAccountData");
  }
  return METEORA_DLMM_BIN_ARRAY_OFFSET_BINS +
    (upperLocalIndex + 1) * METEORA_DLMM_BIN_ARRAY_BIN_LEN;
}

function readMeteoraBinArrayData(
  reads: Map<string, AccountRead>,
  source: MimirReplaySourceTopology,
  arrayIndex: number,
  requiredUpperLocalIndex: number,
): Buffer {
  const binArray = requireAccount(
    reads,
    meteoraBinArrayPdaForIndex(source, arrayIndex).toBase58(),
    source.programId,
  );
  const binArrayData = accountData(binArray);
  if (binArrayData.length < METEORA_DLMM_BIN_ARRAY_OFFSET_BINS) {
    throw new Error("InvalidHeaderLength");
  }
  requireDiscriminator(binArrayData, METEORA_DLMM_BIN_ARRAY_DISCRIMINATOR);
  const arrayPair = pubkeyFromData(binArrayData, METEORA_DLMM_BIN_ARRAY_OFFSET_LB_PAIR);
  if (!arrayPair.equals(new PublicKey(source.sourceAddress))) {
    throw new Error("InvalidSourceConfig");
  }
  const actualArrayIndex = Number(
    binArrayData.readBigInt64LE(METEORA_DLMM_BIN_ARRAY_OFFSET_INDEX),
  );
  if (actualArrayIndex !== arrayIndex) {
    throw new Error("InvalidSourceConfig");
  }
  if (
    binArrayData.length !== METEORA_DLMM_BIN_ARRAY_LEN &&
    binArrayData.length < meteoraBinArraySliceLengthForLocalIndex(requiredUpperLocalIndex)
  ) {
    throw new Error("InvalidHeaderLength");
  }
  return binArrayData;
}

function meteoraBinAmount(
  binArrayData: Buffer,
  localIndex: number,
  amountOffset: number,
): bigint {
  if (
    localIndex < 0 ||
    localIndex >= METEORA_DLMM_MAX_BIN_PER_ARRAY ||
    amountOffset + 8 > METEORA_DLMM_BIN_ARRAY_BIN_LEN
  ) {
    throw new Error("InvalidAccountData");
  }
  const offset =
    METEORA_DLMM_BIN_ARRAY_OFFSET_BINS + localIndex * METEORA_DLMM_BIN_ARRAY_BIN_LEN;
  if (offset + amountOffset + 8 > binArrayData.length) {
    throw new Error("InvalidHeaderLength");
  }
  return binArrayData.readBigUInt64LE(offset + amountOffset);
}

function baseNativeAmountToQuoteNative(args: {
  baseAmount: bigint;
  priceX64: bigint;
  baseDecimals: number;
  quoteDecimals: number;
}): bigint {
  assertU128(args.baseAmount);
  assertU128(args.priceX64);
  if (args.baseAmount === 0n) return 0n;
  const numeratorFactors = [
    args.baseAmount,
    args.priceX64,
    pow10U128(args.quoteDecimals),
  ];
  const denominatorFactors = [Q64, pow10U128(args.baseDecimals)];
  for (let numeratorIndex = 0; numeratorIndex < numeratorFactors.length; numeratorIndex += 1) {
    for (
      let denominatorIndex = 0;
      denominatorIndex < denominatorFactors.length;
      denominatorIndex += 1
    ) {
      const divisor = gcdU128(
        numeratorFactors[numeratorIndex]!,
        denominatorFactors[denominatorIndex]!,
      );
      numeratorFactors[numeratorIndex]! /= divisor;
      denominatorFactors[denominatorIndex]! /= divisor;
    }
  }
  let converted = 1n;
  for (const factor of numeratorFactors) {
    converted = checkedMulU128(converted, factor!);
  }
  for (const factor of denominatorFactors) {
    if (factor === 0n) throw new Error("ArithmeticOverflow");
    converted /= factor!;
  }
  assertU128(converted);
  return converted;
}

function visibleMeteoraDlmmDepthTo50BpsNative(
  reads: Map<string, AccountRead>,
  source: MimirReplaySourceTopology,
  activeId: number,
  binStep: number,
  args: {
    tokenXIsBase: boolean;
    priceX64: bigint;
    baseDecimals: number;
    quoteDecimals: number;
  },
): bigint {
  const { lowerBinId, upperBinId } = meteoraDepthWindow(activeId, binStep);
  const binArrays = new Map<number, Buffer>();
  const arrayForBin = (binId: number): Buffer => {
    const arrayIndex = meteoraBinArrayIndex(binId);
    const cached = binArrays.get(arrayIndex);
    if (cached) return cached;
    const requiredUpperBinId = Math.min(
      upperBinId,
      meteoraBinArrayLowerBinId(arrayIndex) + METEORA_DLMM_MAX_BIN_PER_ARRAY - 1,
    );
    const requiredUpperLocalIndex = meteoraBinArrayLocalIndex(
      requiredUpperBinId,
      arrayIndex,
    );
    const data = readMeteoraBinArrayData(
      reads,
      source,
      arrayIndex,
      requiredUpperLocalIndex,
    );
    binArrays.set(arrayIndex, data);
    return data;
  };

  let amountYDepth = 0n;
  for (let binId = lowerBinId; binId <= activeId; binId += 1) {
    const arrayIndex = meteoraBinArrayIndex(binId);
    amountYDepth += meteoraBinAmount(
      arrayForBin(binId),
      meteoraBinArrayLocalIndex(binId, arrayIndex),
      METEORA_DLMM_BIN_OFFSET_AMOUNT_Y,
    );
  }
  let amountXDepth = 0n;
  for (let binId = activeId; binId <= upperBinId; binId += 1) {
    const arrayIndex = meteoraBinArrayIndex(binId);
    amountXDepth += meteoraBinAmount(
      arrayForBin(binId),
      meteoraBinArrayLocalIndex(binId, arrayIndex),
      METEORA_DLMM_BIN_OFFSET_AMOUNT_X,
    );
  }
  const amountYQuoteDepth = args.tokenXIsBase
    ? amountYDepth
    : baseNativeAmountToQuoteNative({
        baseAmount: amountYDepth,
        priceX64: args.priceX64,
        baseDecimals: args.baseDecimals,
        quoteDecimals: args.quoteDecimals,
      });
  const amountXQuoteDepth = args.tokenXIsBase
    ? baseNativeAmountToQuoteNative({
        baseAmount: amountXDepth,
        priceX64: args.priceX64,
        baseDecimals: args.baseDecimals,
        quoteDecimals: args.quoteDecimals,
      })
    : amountXDepth;
  const depth =
    amountYQuoteDepth < amountXQuoteDepth ? amountYQuoteDepth : amountXQuoteDepth;
  if (depth <= 0n) throw new Error("InvalidSourceRing");
  return depth;
}

function observeMeteoraDlmmSource(args: {
  reads: Map<string, AccountRead>;
  source: MimirReplaySourceTopology;
  feedDecimals: FeedDecimals;
  clockSlot: number;
  allowPriceOnlyWithoutDerivedDepth?: boolean;
}): LiveObservationParts {
  const source = args.source;
  if (
    source.direction !== MIMIR_SOURCE_DIRECTION_QUOTE_PER_BASE ||
    source.vaultAuthority !== source.sourceAddress
  ) {
    throw new Error("InvalidSourceConfig");
  }
  const pair = requireAccount(args.reads, source.sourceAddress, source.programId);
  const pairData = accountData(pair);
  if (pairData.length !== METEORA_DLMM_LB_PAIR_LEN) {
    throw new Error("InvalidHeaderLength");
  }
  requireDiscriminator(pairData, METEORA_DLMM_LB_PAIR_DISCRIMINATOR);
  const activeId = readI32LE(pairData, METEORA_DLMM_LB_PAIR_OFFSET_ACTIVE_ID);
  const binStep = pairData.readUInt16LE(METEORA_DLMM_LB_PAIR_OFFSET_BIN_STEP);
  const status = pairData[METEORA_DLMM_LB_PAIR_OFFSET_STATUS]!;
  if (
    status !== METEORA_DLMM_LB_PAIR_STATUS_ENABLED ||
    binStep === 0 ||
    binStep > METEORA_DLMM_MAX_BIN_STEP
  ) {
    throw new Error("InvalidAccountData");
  }
  const activationType = pairData[METEORA_DLMM_LB_PAIR_OFFSET_ACTIVATION_TYPE]!;
  const activationPoint = readU64LE(pairData, METEORA_DLMM_LB_PAIR_OFFSET_ACTIVATION_POINT);
  const currentActivationPoint =
    activationType === METEORA_DLMM_ACTIVATION_TYPE_SLOT
      ? BigInt(args.clockSlot)
      : activationType === METEORA_DLMM_ACTIVATION_TYPE_TIMESTAMP
        ? currentUnixTimestamp()
        : null;
  if (currentActivationPoint == null || activationPoint > currentActivationPoint) {
    throw new Error("InvalidStatus");
  }
  const tokenXIsBase =
    pubkeyAtEquals(pairData, METEORA_DLMM_LB_PAIR_OFFSET_TOKEN_X_MINT, source.baseMint) &&
    pubkeyAtEquals(pairData, METEORA_DLMM_LB_PAIR_OFFSET_TOKEN_Y_MINT, source.quoteMint) &&
    pubkeyAtEquals(pairData, METEORA_DLMM_LB_PAIR_OFFSET_RESERVE_X, source.baseVault) &&
    pubkeyAtEquals(pairData, METEORA_DLMM_LB_PAIR_OFFSET_RESERVE_Y, source.quoteVault);
  const tokenYIsBase =
    pubkeyAtEquals(pairData, METEORA_DLMM_LB_PAIR_OFFSET_TOKEN_Y_MINT, source.baseMint) &&
    pubkeyAtEquals(pairData, METEORA_DLMM_LB_PAIR_OFFSET_TOKEN_X_MINT, source.quoteMint) &&
    pubkeyAtEquals(pairData, METEORA_DLMM_LB_PAIR_OFFSET_RESERVE_Y, source.baseVault) &&
    pubkeyAtEquals(pairData, METEORA_DLMM_LB_PAIR_OFFSET_RESERVE_X, source.quoteVault);
  if (!tokenXIsBase && !tokenYIsBase) {
    throw new Error("InvalidSourceConfig");
  }
  const activeArrayIndex = meteoraBinArrayIndex(activeId);
  const activeBinIndex = meteoraBinArrayLocalIndex(activeId, activeArrayIndex);
  const rawPriceX64 = meteoraDlmmPriceFromIdX64(activeId, binStep);
  const rawNormalizedPriceX64 = tokenXIsBase
    ? normalizedDirectQ64PriceX64(
        rawPriceX64,
        args.feedDecimals.baseDecimals,
        args.feedDecimals.quoteDecimals,
      )
    : normalizedInverseQ64PriceX64(
        rawPriceX64,
        args.feedDecimals.baseDecimals,
        args.feedDecimals.quoteDecimals,
      );
  let activeBinArrayData: Buffer | null = null;
  try {
    activeBinArrayData = readMeteoraBinArrayData(
      args.reads,
      source,
      activeArrayIndex,
      activeBinIndex,
    );
  } catch (error) {
    if (!args.allowPriceOnlyWithoutDerivedDepth) {
      throw error;
    }
  }
  if (activeBinArrayData != null) {
    const activeBinOffset =
      METEORA_DLMM_BIN_ARRAY_OFFSET_BINS +
      activeBinIndex * METEORA_DLMM_BIN_ARRAY_BIN_LEN;
    const activeAmountX = activeBinArrayData.readBigUInt64LE(
      activeBinOffset + METEORA_DLMM_BIN_OFFSET_AMOUNT_X,
    );
    const activeAmountY = activeBinArrayData.readBigUInt64LE(
      activeBinOffset + METEORA_DLMM_BIN_OFFSET_AMOUNT_Y,
    );
    if (activeAmountX === 0n && activeAmountY === 0n) {
      throw new Error("InvalidAccountData");
    }
    const storedPrice = readU128LE(
      activeBinArrayData,
      activeBinOffset + METEORA_DLMM_BIN_OFFSET_PRICE,
    );
    if (storedPrice !== 0n && storedPrice !== rawPriceX64) {
      throw new Error("InvalidAccountData");
    }
  }
  let depthTo50BpsNative = 1n;
  let capDepthTo50BpsNative: bigint | null = null;
  try {
    capDepthTo50BpsNative = visibleMeteoraDlmmDepthTo50BpsNative(
      args.reads,
      source,
      activeId,
      binStep,
      {
        tokenXIsBase,
        priceX64: rawNormalizedPriceX64,
        baseDecimals: args.feedDecimals.baseDecimals,
        quoteDecimals: args.feedDecimals.quoteDecimals,
      },
    );
    depthTo50BpsNative = capDepthTo50BpsNative;
  } catch {
    capDepthTo50BpsNative = null;
  }
  const { baseReserve, quoteReserve } = sourceVaultAmounts(args.reads, source);
  const priceX64 = source.adapterVersion === 1
    ? observeToken2022Price({
        reads: args.reads,
        source,
        baseDecimals: args.feedDecimals.baseDecimals,
        quoteDecimals: args.feedDecimals.quoteDecimals,
        unixTimestamp: currentUnixTimestamp(),
        rawNormalizedPriceX64,
        selectedReserve: source.token2022Mint === source.baseMint ? baseReserve : quoteReserve,
      })
    : rawNormalizedPriceX64;
  const rawQuotePerBaseX64 = tokenXIsBase ? rawPriceX64 : (Q64 * Q64) / rawPriceX64;
  const liquidityNative = quoteUnitLiquidityNative(
    baseReserve,
    quoteReserve,
    rawQuotePerBaseX64,
    capDepthTo50BpsNative ?? undefined,
  );
  const spreadBps = Math.min(binStep, 10_000);
  let cap = priceOnlyCapFields(source);
  try {
    if (capDepthTo50BpsNative != null) {
      cap = capV2ObservationFields({
        source,
        capitalRequiredFloorNative: capDepthTo50BpsNative,
        feeRatePpm: meteoraDlmmFeeRatePpm(pairData),
        feeSource: FEE_SOURCE_DLMM_PAIR,
        capEligible: true,
      });
    }
  } catch {
    cap = priceOnlyCapFields(source);
  }
  if (cap.capEligible) {
    requireThresholds(source, liquidityNative, depthTo50BpsNative);
  } else {
    requireLiquidityThreshold(source, liquidityNative);
  }
  return {
    priceX64,
    baseReserve,
    quoteReserve,
    baseDecimals: args.feedDecimals.baseDecimals,
    quoteDecimals: args.feedDecimals.quoteDecimals,
    confidenceBps: spreadBps,
    spreadBps,
    depthTo50BpsNative,
    liquidityNative,
    cap,
  };
}


function observeLiveSourceParts(args: {
  reads: Map<string, AccountRead>;
  source: MimirReplaySourceTopology;
  feedDecimals: FeedDecimals;
  clockSlot: number;
  allowPriceOnlyWithoutDerivedDepth?: boolean;
}): LiveObservationParts | null {
  switch (sourceMainnetPoolFamily(args.source)) {
    case "raydium_cpmm":
      return observeRaydiumCpmmSource(args);
    case "pumpswap":
      return observePumpSwapSource(args);
    case "raydium_amm_v4":
      return observeRaydiumAmmV4Source(args);
    case "raydium_clmm":
      return observeRaydiumClmmSource(args);
    case "orca_whirlpool":
      return observeOrcaWhirlpoolSource(args);
    case "meteora_damm_v2":
      return observeMeteoraDammV2Source(args);
    case "meteora_dlmm":
      return observeMeteoraDlmmSource(args);
    default:
      return null;
  }
}

export function observeExtractedSource(args: { reads: Map<string, AccountRead>; source: ObserverSource; baseDecimals: number; quoteDecimals: number; clockSlot: number; unixTimestamp: bigint; }): ExtractedObservationParts | null {
  const prior = boundUnixTimestamp;
  boundUnixTimestamp = args.unixTimestamp;
  try {
    return observeLiveSourceParts({ reads: args.reads, source: args.source, feedDecimals: { baseDecimals: args.baseDecimals, quoteDecimals: args.quoteDecimals }, clockSlot: args.clockSlot });
  } finally { boundUnixTimestamp = prior; }
}
