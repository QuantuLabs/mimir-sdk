// Exact extraction from runner src/replay/cpmm-observations.ts (blob cohort c567370).
const U128_MAX = (1n << 128n) - 1n;
const Q64 = 1n << 64n;
const SQRT_UP_50_BPS_X64 = 18_492_803_431_484_993_638n;
const SQRT_DOWN_50_BPS_X64 = 18_400_569_422_882_917_161n;
const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const MIMIR_SOURCE_ADAPTER_RAYDIUM_CPMM = 2;
const FEE_RATE_DENOMINATOR_PPM = 1_000_000n;
const ECON_LOSS_BAND_BPS = 50;
const CAP_MODEL_FLAGS_NONE = 0;
const FEE_SOURCE_UNKNOWN = 0;
export const MIMIR_SOURCE_DIRECTION_BASE_PER_QUOTE = 0;
export const MIMIR_SOURCE_DIRECTION_QUOTE_PER_BASE = 1;

interface VaultBalanceState {
  amount: bigint;
  decimals: number;
}

interface VaultTransferDelta {
  amount: bigint;
  decimals: number | null;
}

interface VaultTransferDeltas {
  base: VaultTransferDelta;
  quote: VaultTransferDelta;
}

interface ResolvedVaultBalance {
  balance: VaultBalanceState;
  postLike: boolean;
}

function assertU128(value: bigint): void {
  if (value < 0n || value > U128_MAX) throw new Error("ArithmeticOverflow");
}

function checkedSubU128(left: bigint, right: bigint): bigint {
  assertU128(left);
  assertU128(right);
  if (right > left) throw new Error("ArithmeticOverflow");
  return left - right;
}

function checkedMulU128(left: bigint, right: bigint): bigint {
  assertU128(left);
  assertU128(right);
  const result = left * right;
  if (result > U128_MAX) throw new Error("ArithmeticOverflow");
  return result;
}

function checkedDivU128(left: bigint, right: bigint): bigint {
  assertU128(left);
  assertU128(right);
  if (right === 0n) throw new Error("ArithmeticOverflow");
  return left / right;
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

function checkedMulU256ByU128(left: bigint, right: bigint): bigint {
  if (left < 0n) throw new Error("ArithmeticOverflow");
  assertU128(right);
  return left * right;
}

function checkedDivU256ByU128(left: bigint, right: bigint): bigint {
  if (left < 0n) throw new Error("ArithmeticOverflow");
  assertU128(right);
  if (right === 0n) throw new Error("ArithmeticOverflow");
  return left / right;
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
    scaled = checkedMulU256ByU128(scaled, factor!);
  }
  for (const factor of denominatorFactors) {
    scaled = checkedDivU256ByU128(scaled, factor!);
  }
  assertU128(scaled);
  return scaled;
}

export function normalizedCpmmPriceX64(
  baseReserve: bigint,
  quoteReserve: bigint,
  baseDecimals: number,
  quoteDecimals: number,
  direction: number = MIMIR_SOURCE_DIRECTION_QUOTE_PER_BASE,
): bigint {
  if (direction === MIMIR_SOURCE_DIRECTION_BASE_PER_QUOTE) {
    return ratioToX64(
      baseReserve,
      pow10U128(quoteDecimals),
      quoteReserve,
      pow10U128(baseDecimals),
    );
  }
  if (direction === MIMIR_SOURCE_DIRECTION_QUOTE_PER_BASE) {
    return ratioToX64(
      quoteReserve,
      pow10U128(baseDecimals),
      baseReserve,
      pow10U128(quoteDecimals),
    );
  }
  throw new Error("InvalidAccountData");
}

function normalizedSwapDeltaPriceX64(
  baseDelta: bigint,
  quoteDelta: bigint,
  baseDecimals: number,
  quoteDecimals: number,
): bigint {
  return ratioToX64(
    quoteDelta,
    pow10U128(baseDecimals),
    baseDelta,
    pow10U128(quoteDecimals),
  );
}

export function cpmmDepthTo50BpsNative(
  reserveBase: bigint,
  reserveQuote: bigint,
): bigint {
  if (reserveBase <= 0n || reserveQuote <= 0n) {
    throw new Error("InvalidAccountData");
  }
  assertU128(reserveBase);
  assertU128(reserveQuote);
  const upDelta = checkedSubU128(SQRT_UP_50_BPS_X64, Q64);
  const downDelta = checkedSubU128(Q64, SQRT_DOWN_50_BPS_X64);
  const capitalRequiredUpQuote = checkedDivU128(
    checkedMulU128(reserveQuote, upDelta),
    Q64,
  );
  const baseInDown = checkedDivU128(
    checkedMulU128(reserveBase, downDelta),
    SQRT_DOWN_50_BPS_X64,
  );
  const priceX64 = checkedDivU128(
    checkedMulU128(reserveQuote, Q64),
    reserveBase,
  );
  const capitalRequiredDownQuote = checkedDivU128(
    checkedMulU128(baseInDown, priceX64),
    Q64,
  );
  return capitalRequiredUpQuote < capitalRequiredDownQuote
    ? capitalRequiredUpQuote
    : capitalRequiredDownQuote;
}
