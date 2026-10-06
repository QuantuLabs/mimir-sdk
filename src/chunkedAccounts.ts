import type { AccountInfo, Commitment, Connection, GetMultipleAccountsConfig, PublicKey } from "@solana/web3.js";

export const MAX_MULTIPLE_ACCOUNTS = 100;

export function chunkAddresses<T>(keys: readonly T[], size = MAX_MULTIPLE_ACCOUNTS): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < keys.length; index += size) out.push(keys.slice(index, index + size));
  return out.length ? out : [[]];
}

export async function getMultipleAccountsInfoChunked<A = AccountInfo<Buffer>, C = Commitment | GetMultipleAccountsConfig>(
  connection: { getMultipleAccountsInfo(keys: PublicKey[], config?: C): Promise<(A | null)[]> },
  keys: readonly PublicKey[], config?: C): Promise<(A | null)[]> {
  if (keys.length <= MAX_MULTIPLE_ACCOUNTS) return connection.getMultipleAccountsInfo([...keys], config);
  const out: (A | null)[] = [];
  for (const chunk of chunkAddresses(keys)) out.push(...await connection.getMultipleAccountsInfo(chunk, config));
  return out;
}

export async function getMultipleAccountsInfoAndContextChunked(connection: Pick<Connection, "getMultipleAccountsInfoAndContext">,
  keys: readonly PublicKey[], config: GetMultipleAccountsConfig): Promise<{ context: { slot: number }; value: (AccountInfo<Buffer> | null)[] }> {
  let first: number | undefined, slot = 0;
  const value: (AccountInfo<Buffer> | null)[] = [];
  for (const chunk of chunkAddresses(keys)) {
    const minContextSlot = first === undefined ? config.minContextSlot : Math.max(first, config.minContextSlot ?? 0);
    const response = await connection.getMultipleAccountsInfoAndContext(chunk, { ...config, minContextSlot });
    if (minContextSlot !== undefined && response.context.slot < minContextSlot) throw new Error("MimirRpcContextRegressed");
    first ??= response.context.slot;
    slot = Math.max(slot, response.context.slot);
    value.push(...response.value);
  }
  return { context: { slot }, value };
}
