import type { AccountInfo, Commitment, Connection, GetMultipleAccountsConfig, PublicKey } from "@solana/web3.js";
import { betaError, MimirBetaError } from "./beta/errors.js";
import { MIMIR_BETA_HEADER_ONLY_PROGRAM_DATA } from "./beta/rpc.js";
import type { Address } from "@solana/kit";

export const MAX_MULTIPLE_ACCOUNTS = 100;
export const MAX_COHORT_ATTEMPTS = 4;
export const COHORT_NOT_CONVERGED = "chunked read contexts did not converge";
/** Waits before cohort attempts 2, 3 and 4 after a Clock that disagrees with its own response context. */
export const COHORT_CLOCK_RETRY_DELAYS_MS = [200, 400, 800] as const;
let cohortSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** @internal Test hook: replaces the cohort retry wait. */
export const setCohortSleepForTests = (sleep: (ms: number) => Promise<void>) => { cohortSleep = sleep; };
/** Wait before cohort attempt `attempt` (1-based retry index) after an incoherent Clock. */
export const cohortClockRetryWait = (attempt: number) => cohortSleep(COHORT_CLOCK_RETRY_DELAYS_MS[attempt - 1]!);

/** Exact convergence-exhaustion refusal: the only RPC_CONTEXT_MISMATCH that a fresh preparation may resolve. */
export function isMimirBetaCohortNotConverged(error: unknown): error is MimirBetaError {
  return error instanceof MimirBetaError && error.code === "RPC_CONTEXT_MISMATCH" && error.message === `RPC_CONTEXT_MISMATCH:${COHORT_NOT_CONVERGED}`;
}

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
  read: (chunk: K[], minContextSlot: bigint | undefined) => Promise<{ slot: bigint; value: unknown; coherent?: boolean }>): Promise<{ slot: bigint; value: V[] }> {
  const result = await readCoherentPartitions<K, V>([keys], minContextSlot, (chunk, floor) => read(chunk, floor));
  return { slot: result.slot, value: result.value[0]! };
}

export async function readCoherentPartitions<K, V>(partitions: readonly (readonly K[])[], minContextSlot: bigint | undefined,
  read: (chunk: K[], minContextSlot: bigint | undefined, partition: number) => Promise<{ slot: bigint; value: unknown; coherent?: boolean; clockSlot?: bigint }>,
  handOffOnSlotDisagreement?: () => boolean): Promise<{ slot: bigint; value: V[][] }> {
  const active = partitions.map((keys, index) => ({ keys, index })).filter(({ keys }) => keys.length > 0);
  const plan = (active.length ? active : partitions.slice(0, 1).map((keys) => ({ keys, index: 0 })))
    .flatMap(({ keys, index }) => chunkAddresses(keys).map((chunk) => ({ chunk, index })));
  let floor = minContextSlot;
  let responses: { slot: bigint; value: unknown; coherent?: boolean; clockSlot?: bigint }[] = [];
  for (let attempt = 0; attempt < MAX_COHORT_ATTEMPTS; attempt++) {
    if (attempt > 0 && !responses.length) await cohortClockRetryWait(attempt);
    await Promise.all(plan.map(async ({ chunk, index }, ordinal) => {
      const previous = responses[ordinal];
      if (previous && previous.slot === floor && previous.coherent !== false) return;
      const response = await read(chunk, floor, index);
      if (floor !== undefined && response.slot < floor) betaError("RPC_CONTEXT_MISMATCH", "context regressed");
      requireChunkLength(response.value, chunk);
      responses[ordinal] = response;
    }));
    let max = responses[0]!.slot;
    for (const response of responses) {
      if (response.slot > max) max = response.slot;
    }
    if (responses.every((response) => response.slot === max && response.coherent !== false)) {
      const value: V[][] = partitions.map(() => []);
      responses.forEach((response, index) => value[plan[index]!.index]!.push(...(response.value as V[])));
      return { slot: max, value };
    }
    if (handOffOnSlotDisagreement && responses.some((response) => response.slot !== max) && handOffOnSlotDisagreement()) break;
    if (floor === undefined || max > floor) floor = max;
    const clocks = responses.filter((response) => response.coherent === false);
    for (const { clockSlot } of clocks) if (clockSlot !== undefined && clockSlot > floor) floor = clockSlot;
    if (clocks.length) responses = [];
  }
  betaError("RPC_CONTEXT_MISMATCH", COHORT_NOT_CONVERGED);
}

export const MAX_COHORT_PREFIX_BYTES = 65_536;

export async function readAtomicCohort<K, V>(keys: readonly K[], observed: () => bigint | undefined,
  read: (keys: readonly K[], floor: bigint | undefined) => Promise<{ slot: bigint; value: unknown; coherent?: boolean }>, attempts = MAX_COHORT_ATTEMPTS): Promise<{ slot: bigint; value: V[] }> {
  for (let attempt = 0; ; attempt++) {
    if (attempt > 0) await cohortClockRetryWait(attempt);
    const floor = observed();
    const atomic = await read(keys, floor);
    if (floor !== undefined && atomic.slot < floor) betaError("RPC_CONTEXT_MISMATCH", "context regressed");
    const value = requireChunkLength<V>(atomic.value, keys);
    if (atomic.coherent !== false) return { slot: atomic.slot, value };
    if (attempt + 1 >= attempts) betaError("RPC_CONTEXT_MISMATCH", COHORT_NOT_CONVERGED);
  }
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
  const clockAddress = "SysvarC1ock11111111111111111111111111111111";
  const header = (key: PublicKey) => MIMIR_BETA_HEADER_ONLY_PROGRAM_DATA.has(key.toBase58() as Address);
  const headers = keys.filter(header);
  if (!headers.length && keys.length <= MAX_MULTIPLE_ACCOUNTS && !keys.some((key) => key.toBase58() === clockAddress)) {
    return connection.getMultipleAccountsInfoAndContext([...keys], config);
  }
  const full = keys.filter((key) => !header(key));
  let observed = config.minContextSlot === undefined ? undefined : BigInt(config.minContextSlot), fullLength = 0;
  const readChunk = async (chunk: readonly PublicKey[], floor: bigint | undefined, length?: number) => {
      const response = await connection.getMultipleAccountsInfoAndContext([...chunk],
        { ...config, ...(floor === undefined ? {} : { minContextSlot: Number(floor) }), ...(length === undefined ? {} : { dataSlice: { offset: 0, length } }) });
      requireChunkLength(response.value, chunk);
      if (observed === undefined || BigInt(response.context.slot) > observed) observed = BigInt(response.context.slot);
      const index = chunk.findIndex((key) => key.toBase58() === clockAddress);
      let coherent = true, clockSlot: bigint | undefined;
      if (index !== -1) {
        const clock = response.value[index];
        if (!clock || clock.executable || clock.owner.toBase58() !== "Sysvar1111111111111111111111111111111111111" || clock.data.length !== 40 ||
            clock.data.readBigInt64LE(32) < 0n) {
          betaError("RPC_CONTEXT_MISMATCH", "cohort Clock is not authentic", clockAddress);
        }
        // Retry the entire cohort, including Clock; never relabel bytes with another call's context.
        clockSlot = clock.data.readBigUInt64LE(0);
        coherent = clockSlot === BigInt(response.context.slot);
        if (clockSlot > observed!) observed = clockSlot;
      }
      return { slot: BigInt(response.context.slot), value: response.value, coherent, clockSlot };
    };
  let result;
  try {
    result = await readCoherentPartitions<PublicKey, AccountInfo<Buffer> | null>([full, headers],
      config.minContextSlot === undefined ? undefined : BigInt(config.minContextSlot), async (chunk, floor, partition) => {
        const response = await readChunk(chunk, floor, partition === 1 ? 45 : undefined);
        if (partition === 0 && headers.length && keys.length <= MAX_MULTIPLE_ACCOUNTS) for (const account of response.value) fullLength = Math.max(fullLength, account?.data.length ?? 0);
        return response;
      });
  } catch (error) {
    const length = Math.max(45, fullLength + 1);
    if (config.dataSlice || !headers.length || keys.length > MAX_MULTIPLE_ACCOUNTS || length > MAX_COHORT_PREFIX_BYTES || !isMimirBetaCohortNotConverged(error)) throw error;
    const atomic = await readAtomicCohort<PublicKey, AccountInfo<Buffer> | null>(keys, () => observed, (chunk, floor) => readChunk(chunk, floor, length), 1);
    return { context: { slot: Number(atomic.slot) }, value: atomic.value.map((account, index) => {
      if (account && header(keys[index]!)) {
        if (account.data.length < 45) betaError("RPC_CONTEXT_MISMATCH", "cohort ProgramData header is short");
        return { ...account, data: account.data.subarray(0, 45) };
      }
      if (account && account.data.length >= length) betaError("RPC_CONTEXT_MISMATCH", "cohort account may be truncated");
      return account;
    }) };
  }
  const byKey = new Map<string, AccountInfo<Buffer> | null>([...full.map((key, i) => [key.toBase58(), result.value[0]![i]!] as const),
    ...headers.map((key, i) => [key.toBase58(), result.value[1]![i]!] as const)]);
  return { context: { slot: Number(result.slot) }, value: keys.map((key) => byKey.get(key.toBase58())!) };
}
