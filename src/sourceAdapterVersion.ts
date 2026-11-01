export function sourceAdapterSupportsVersion(adapterType: number, adapterVersion: number): boolean {
  if (!Number.isInteger(adapterType) || !Number.isInteger(adapterVersion)) return false;
  if (adapterVersion === 0) return [0, 1, 2, 3, 4, 6, 7].includes(adapterType);
  return adapterVersion === 1 && (adapterType === 0 || adapterType === 1 || adapterType === 3 || adapterType === 6);
}

let orcaV1Creation = false;
/** Creation of Orca Whirlpool Token-2022 (adapter V1) sources, off by default. Reading and refreshing Orca V1 feeds is always on. */
export function setMimirOrcaV1Creation(enabled: boolean): void { orcaV1Creation = enabled; }
export const mimirOrcaV1Creation = (): boolean => orcaV1Creation;
