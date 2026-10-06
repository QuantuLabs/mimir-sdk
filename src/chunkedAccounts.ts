import type { AccountInfo, Commitment, Connection, GetMultipleAccountsConfig, PublicKey } from "@solana/web3.js";
import { betaError } from "./beta/errors.js";

export const MAX_MULTIPLE_ACCOUNTS = 100;
export const MAX_COHORT_ATTEMPTS = 4;

export function chunkAddresses<T>(keys: readonly T[], size = MAX_MULTIPLE_ACCOUNTS): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < keys.length; index += size) out.push(keys.slice(index, index + size));
  return out.length ? out : [[]];
}

export function requireChunkLength<T>(value: unknown, chunk: readonly unknown[]): T[] {
  if (!Array.isArray(value) || value.length !== chunk.length) betaError("RPC_CONTEXT_MISMATCH", "incomplete coherent read");
  return value as T[];
}

/** Reads every chunk concurrently at a shared floor; accepts only a cohort where all chunks report one slot. */
export async function readCoherentChunks<K, V>(keys: readonly K[], minContextSlot: bigint | undefined,
  read: (chunk: K[], minContextSlot: bigint | undefined) => Promise<{ slot: bigint; value: unknown }>): Promise<{ slot: bigint; value: V[] }> {
  let floor = minContextSlot;
  for (let attempt = 0; attempt < MAX_COHORT_ATTEMPTS; attempt++) {
    const chunks = chunkAddresses(keys);
    const responses = await Promise.all(chunks.map((chunk) => read(chunk, floor)));
    let max = responses[0]!.slot;
    for (const [index, response] of responses.entries()) {
      if (floor !== undefined && response.slot < floor) betaError("RPC_CONTEXT_MISMATCH", "context regressed");
      requireChunkLength(response.value, chunks[index]!);
      if (response.slot > max) max = response.slot;
    }
    if (responses.every((response) => response.slot === max)) {
      return { slot: max, value: responses.flatMap((response) => response.value as V[]) };
    }
    floor = max;
  }
  betaError("RPC_CONTEXT_MISMATCH", "chunked read contexts did not converge");
}

export async function getMultipleAccountsInfoChunked<A = AccountInfo<Buffer>, C = Commitment | GetMultipleAccountsConfig>(
  connection: { getMultipleAccountsInfo(keys: PublicKey[], config?: C): Promise<(A | null)[]> },
  keys: readonly PublicKey[], config?: C): Promise<(A | null)[]> {
  if (keys.length <= MAX_MULTIPLE_ACCOUNTS) return connection.getMultipleAccountsInfo([...keys], config);
  const out: (A | null)[] = [];
  for (const chunk of chunkAddresses(keys)) out.push(...requireChunkLength<A | null>(await connection.getMultipleAccountsInfo(chunk, config), chunk));
  return out;
}

export async function getMultipleAccountsInfoAndContextChunked(connection: Pick<Connection, "getMultipleAccountsInfoAndContext">,
  keys: readonly PublicKey[], config: GetMultipleAccountsConfig): Promise<{ context: { slot: number }; value: (AccountInfo<Buffer> | null)[] }> {
  if (keys.length <= MAX_MULTIPLE_ACCOUNTS) return connection.getMultipleAccountsInfoAndContext([...keys], config);
  const result = await readCoherentChunks<PublicKey, AccountInfo<Buffer> | null>(keys,
    config.minContextSlot === undefined ? undefined : BigInt(config.minContextSlot), async (chunk, floor) => {
      const response = await connection.getMultipleAccountsInfoAndContext(chunk,
        { ...config, ...(floor === undefined ? {} : { minContextSlot: Number(floor) }) });
      return { slot: BigInt(response.context.slot), value: response.value };
    });
  return { context: { slot: Number(result.slot) }, value: result.value };
}
