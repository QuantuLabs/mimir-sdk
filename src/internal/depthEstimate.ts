/** The pool without its display-only depth estimate, as hashed and sealed payloads carry it. */
export function withoutDepthEstimate<T extends object>(pool: T): Omit<T, "depthTo50BpsEstimateNative"> {
  const { depthTo50BpsEstimateNative: _, ...rest } = pool as T & { depthTo50BpsEstimateNative?: bigint };
  return rest;
}
