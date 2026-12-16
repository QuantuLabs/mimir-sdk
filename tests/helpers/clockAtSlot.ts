const CLOCK = "SysvarC1ock11111111111111111111111111111111";

/** Re-stamps the Clock row of a getMultipleAccounts value with the read's slot, as a node serving that slot would. */
export function clockAtSlot<T>(keys: readonly string[], value: readonly T[], slot: bigint | number): T[] {
  const i = keys.indexOf(CLOCK), row = value[i] as { data: [string, string] } | null | undefined;
  if (!row) return [...value];
  const data = Buffer.from(row.data[0], "base64"); data.writeBigUInt64LE(BigInt(slot), 0);
  return value.map((v, j) => j === i ? { ...row, data: [data.toString("base64"), row.data[1]] } as T : v);
}
