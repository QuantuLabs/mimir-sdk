import type { Address } from '@solana/kit';
import { createInjectedPoolDiscovery, type MimirBetaEligiblePool } from '../beta/discovery.js';
import { mimirBetaCapturePoolCoreLayout, mimirBetaCaptureScanDescriptors } from '../beta/capture.js';
import { decodeMimirBetaCaptureRpcAccount } from '../beta/rpc.js';
import { MIMIR_MAINNET_EVIDENCE_TTL_SLOTS, MIMIR_MAINNET_MAX_SCAN_RESULTS_PER_FAMILY } from './policy.js';

type Rpc = { getMultipleAccounts(xs: readonly Address[], c: object): { send(): Promise<{ context: { slot: bigint }; value: readonly unknown[] }> };
  getAccountInfo(x: Address, c: object): { send(): Promise<{ context: { slot: bigint }; value: unknown }> } };

async function accounts(rpc: Rpc, xs: readonly Address[], minContextSlot?: bigint) {
  let slot = 0n; const out: ReturnType<typeof decodeMimirBetaCaptureRpcAccount>[] = [];
  for (let i = 0; i < xs.length; i += 100) {
    const chunk = xs.slice(i, i + 100);
    const r = await rpc.getMultipleAccounts(chunk, { commitment: 'confirmed', encoding: 'base64', ...(minContextSlot ? { minContextSlot } : {}) }).send();
    slot = BigInt(r.context.slot) > slot ? BigInt(r.context.slot) : slot;
    chunk.forEach((x, j) => out.push(decodeMimirBetaCaptureRpcAccount(x, r.value[j] ?? null)));
  }
  return { slot, accounts: out };
}

/** The SDK's own eligibility (captured layouts, read plans, evidence) over the given pool addresses, read from `rpc`. */
export async function resolveEligiblePools(rpc: Rpc, baseMint: Address, quoteMint: Address, pools: readonly Address[]): Promise<MimirBetaEligiblePool[]> {
  const descriptors = mimirBetaCaptureScanDescriptors('mainnet-beta');
  const families = [...new Set(descriptors.map((d) => d.family))];
  const scanned = (await accounts(rpc, pools)).accounts;
  const discovery = createInjectedPoolDiscovery({ cluster: 'mainnet-beta', evidenceTtlSlots: MIMIR_MAINNET_EVIDENCE_TTL_SLOTS,
    maxScanResultsPerFamily: MIMIR_MAINNET_MAX_SCAN_RESULTS_PER_FAMILY,
    sources: families.map((family) => {
      const layouts = descriptors.filter((d) => d.family === family).map(mimirBetaCapturePoolCoreLayout);
      return { layouts,
        loadProgram: async () => ({ executable: (await accounts(rpc, [layouts[0]!.programId as Address])).accounts[0]!.executable }),
        scan: async () => scanned.filter((a) => layouts.some((l) => l.programId === a.owner)).map(({ address, owner, data }) => ({ address, owner, data })) };
    }),
    getContext: async () => {
      const clock = await rpc.getAccountInfo('SysvarC1ock11111111111111111111111111111111' as Address, { commitment: 'confirmed', encoding: 'base64' }).send();
      const data = decodeMimirBetaCaptureRpcAccount('SysvarC1ock11111111111111111111111111111111' as Address, clock.value).data;
      return { slot: BigInt(clock.context.slot), unixTimestamp: new DataView(data.buffer, data.byteOffset).getBigInt64(32, true) };
    },
    loadCapturePlanAccounts: async ({ minContextSlot, plans }) => {
      const read = await accounts(rpc, [...new Set(plans.flatMap(({ addresses }) => addresses))], minContextSlot);
      return { contextSlot: read.slot, accounts: read.accounts.map(({ address, owner, executable, data }) => ({ address, owner, executable, data })) };
    } });
  const result = await discovery.searchSpotPools({ baseMint, quoteMint, query: '', maxPools: 5 });
  const eligible = result.pools.filter((p): p is MimirBetaEligiblePool => p.eligibility === 'eligible');
  return pools.flatMap((x) => eligible.filter((p) => p.pool === x));
}

/** `resolveEligiblePools` in chunks of 4; a refused chunk (one missing account) splits in halves down to single pools, so one bad pool never hides the others. */
export async function resolveEligiblePoolsSplit(rpc: Rpc, baseMint: Address, quoteMint: Address, pools: readonly Address[]): Promise<MimirBetaEligiblePool[]> {
  const run = async (chunk: readonly Address[]): Promise<MimirBetaEligiblePool[]> => {
    try { return await resolveEligiblePools(rpc, baseMint, quoteMint, chunk); } catch (e) {
      if (chunk.length === 1) { if (/Minimum context slot|context regressed|RPC_CONTEXT_MISMATCH|fetch failed|HTTP error|Too many requests|ECONN|ETIMEDOUT/i.test(String((e as Error)?.message))) throw e; return []; }
      const half = chunk.length >> 1;
      return [...await run(chunk.slice(0, half)), ...await run(chunk.slice(half))];
    }
  };
  const chunks = Array.from({ length: Math.ceil(pools.length / 4) }, (_, i) => pools.slice(i * 4, i * 4 + 4));
  return (await Promise.all(chunks.map(run))).flat();
}
