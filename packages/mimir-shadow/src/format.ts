import type { MimirShadowCompositeLiveResult, MimirShadowLiveResult } from "./types.js";

export function formatMimirShadowPrice(result: Pick<MimirShadowLiveResult | MimirShadowCompositeLiveResult, "priceMantissa" | "priceExponent">): string {
  const mantissa = result.priceMantissa;
  const exponent = result.priceExponent;
  const negative = mantissa < 0n;
  const digits = (negative ? -mantissa : mantissa).toString();
  let rendered: string;
  if (exponent >= 0) {
    rendered = digits + "0".repeat(exponent);
  } else {
    const scale = -exponent;
    rendered = digits.length > scale
      ? `${digits.slice(0, digits.length - scale)}.${digits.slice(digits.length - scale)}`
      : `0.${"0".repeat(scale - digits.length)}${digits}`;
  }
  return negative ? `-${rendered}` : rendered;
}
