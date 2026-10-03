import type { Address } from "@solana/kit";
import { deriveMimirBetaClassicFeedId, deriveMimirBetaFeedPdas } from "./abi.js";
import { betaError } from "./errors.js";
import { readMimirBetaAccountCohort, type MimirBetaFinalizedRpc } from "./rpc.js";
import type { MimirBetaAccount } from "./types.js";

const SYSTEM_PROGRAM = "11111111111111111111111111111111";
const DRAWS = 8;

/** The five final PDAs activation requires uninitialized for `feed_id(base, quote, variant)`. */
export async function deriveMimirBetaVariantFinalPdas(programId: Address, baseMint: Address, quoteMint: Address, variant: number): Promise<readonly Address[]> {
  const feedId = await deriveMimirBetaClassicFeedId(baseMint, quoteMint, variant);
  const pdas = await deriveMimirBetaFeedPdas({ programId, feedId });
  return [pdas.feed[0], pdas.sourcingPlan[0], pdas.twap[0], pdas.snapshot[0], pdas.collateralLock[0]];
}

/** `is_lifecycle_uninitialized_account`: system-owned, empty and not executable; lamports alone do not occupy. */
export function isMimirBetaLifecycleUninitialized(account: MimirBetaAccount | null): boolean {
  return account === null || (account.owner === SYSTEM_PROGRAM && account.data.length === 0 && !account.executable);
}

/** R-FREE: occupied iff any of the five final PDAs is initialized. Pending proposals never occupy. */
export async function isMimirBetaVariantOccupied(args: {
  readonly rpc: MimirBetaFinalizedRpc; readonly programId: Address; readonly baseMint: Address; readonly quoteMint: Address; readonly variant: number;
}): Promise<boolean> {
  const addresses = await deriveMimirBetaVariantFinalPdas(args.programId, args.baseMint, args.quoteMint, args.variant);
  const read = await readMimirBetaAccountCohort(args.rpc, addresses, "finalized");
  return !read.value.every(isMimirBetaLifecycleUninitialized);
}

/**
 * Resolves `variant: "new"`: v0 when allowed and free; otherwise one draw from the indexer's complement (confirmed by R-FREE)
 * or up to eight CSPRNG draws checked in a single read. `VARIANT_UNAVAILABLE` only when every draw is occupied.
 */
export async function findFreeMimirBetaFeedVariant(args: {
  readonly rpc: MimirBetaFinalizedRpc; readonly programId: Address; readonly baseMint: Address; readonly quoteMint: Address;
  readonly allowV0: boolean; readonly randomU16?: () => number; readonly indexerOccupied?: readonly number[];
  readonly preferProposalFree?: (variant: number) => boolean;
}): Promise<number> {
  const random = args.randomU16 ?? (() => globalThis.crypto.getRandomValues(new Uint16Array(1))[0]!);
  const draw = (exclude: ReadonlySet<number>) => {
    if (exclude.size >= 0xffff) betaError("VARIANT_UNAVAILABLE", "every feed variant is occupied");
    for (;;) { const v = random() & 0xffff; if (v !== 0 && !exclude.has(v)) return v; }
  };
  const candidates = [...(args.allowV0 ? [0] : [])];
  if (args.indexerOccupied) {
    const occupied = new Set(args.indexerOccupied);
    if (!(args.allowV0 && !occupied.has(0))) candidates.length = 0;
    candidates.push(draw(occupied));
  } else {
    const seen = new Set<number>();
    while (seen.size < DRAWS) seen.add(draw(seen));
    candidates.push(...seen);
  }
  const pdas = await Promise.all(candidates.map(v => deriveMimirBetaVariantFinalPdas(args.programId, args.baseMint, args.quoteMint, v)));
  const read = await readMimirBetaAccountCohort(args.rpc, pdas.flat(), "finalized");
  const free = candidates.filter((_, i) => read.value.slice(i * 5, i * 5 + 5).every(isMimirBetaLifecycleUninitialized));
  if (free.length === 0) betaError("VARIANT_UNAVAILABLE", "every drawn feed variant is occupied");
  if (free[0] === 0) return 0;
  return (args.preferProposalFree && free.find(args.preferProposalFree)) ?? free[0]!;
}
