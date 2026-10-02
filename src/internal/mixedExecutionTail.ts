/** Producer tail width for an execution-native source, or null when the family/version has no execution form. */
export function mixedExecutionNativeTailWidth(kind: number, adapterVersion: number): number | null {
  if (adapterVersion !== 0 && adapterVersion !== 1) return null;
  if (kind === 1) return 2 + adapterVersion;
  if (kind === 2) return adapterVersion === 0 ? 4 : null;
  return kind === 3 ? 4 + adapterVersion : null;
}

/** Zero-based tag77 meta positions bound to the execution tail, in tail order; null when the meta count is not a native closure. */
export function mixedExecutionNativeTag77Positions(kind: number, adapterVersion: number, tag77MetaCount: number): readonly number[] | null {
  if (kind === 1) return adapterVersion === 0 && tag77MetaCount === 15 ? [8, 13] : adapterVersion === 1 && tag77MetaCount === 16 ? [8, 14, 10] : null;
  if (kind === 2) return adapterVersion === 0 && tag77MetaCount === 12 ? [8, 10, 6, 7] : null;
  if (kind !== 3 || (adapterVersion !== 0 && adapterVersion !== 1)) return null;
  const b = tag77MetaCount - 13 - adapterVersion;
  if (b !== 1 && b !== 3) return null;
  return adapterVersion === 0 ? [8, 9 + b, 10 + b, 11 + b] : [8, 10 + b, 11 + b, 12 + b, 9];
}
