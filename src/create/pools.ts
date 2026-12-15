import type { MimirBetaEligiblePool, MimirBetaIneligiblePool } from '../beta/discovery.js';
import { explainMimirBetaTokenRefusal } from '../beta/errors.js';
import { mimirV1Token2022MixRefusal } from '../beta/abi.js';
import { MimirError } from '../easy/error.js';
import { shortAddress, venueLabel } from './helpers.js';

/** Discovery's answer for one pool: `eligible`; `refused`, with the reason in words; `unavailable` now (paused, not open yet, no depth now, a failed RPC read); `not-shown` (beyond a size limit). */
export type PoolStatus = { pool: string; venue: string | null; status: 'eligible' | 'refused' | 'unavailable' | 'not-shown'; reason?: string };
export const RPC_READ_FAILED = 'the RPC read failed';
const EXCLUDED: Record<string, string> = { ACCOUNT_MALFORMED: 'not a pool account Mimir can read', WRONG_OWNER: 'not owned by its venue program', NOT_ACTIVE: 'not active or not open yet',
  MINT_MISMATCH: 'trades another pair', ZERO_LIQUIDITY: 'no liquidity now', DUPLICATE: 'listed twice', CONFIDENCE_EXCEEDS_POLICY: 'bin step above the confidence limit',
  POOL_INELIGIBLE: "fails Mimir's pool checks for this pair" };
/** A pool discovery excluded: `unavailable` when the exclusion passes with time (not open yet, paused, no depth now), else `refused`; the reason in the app's words. */
export function excludedPoolStatus(r: MimirBetaIneligiblePool): PoolStatus {
  const now = r.exclusionCode === 'NOT_ACTIVE' || r.exclusionCode === 'ZERO_LIQUIDITY' || (typeof r.exclusionReason === 'object' && r.exclusionReason.kind === 'UNAVAILABLE_NOW');
  return { pool: r.pool, venue: venueLabel(r.family), status: now ? 'unavailable' : 'refused',
    reason: explainMimirBetaTokenRefusal(r.exclusionCode, r.exclusionReason)?.replace(/\.?\s*Choose [^.]*\.$/, '') ?? EXCLUDED[r.exclusionCode] ?? r.exclusionCode };
}
/** `CNTP…nMue (Orca Whirlpool): reason` */
export const describePoolStatus = (s: PoolStatus) => `${shortAddress(s.pool)}${s.venue ? ` (${s.venue})` : ''}: ${s.reason ?? s.status}`;

/** Search candidates: the pools to check, and the status of the others (beyond the 8 pools, 4 per exchange, a search checks; no quote reserve now). */
export function candidatePools(candidates: readonly { pool: string; venue: string; status?: 'not-shown' | 'unavailable' }[]): { wanted: string[]; statuses: PoolStatus[] } {
  return { wanted: candidates.filter((c) => !c.status).map((c) => c.pool), statuses: candidates.flatMap((c) => !c.status ? [] : [{ pool: c.pool, venue: venueLabel(c.venue),
    status: c.status, reason: c.status === 'not-shown' ? 'beyond the 8 pools (4 per exchange) a search checks; list it in pools to check it' : 'no quote reserve now' }]) };
}

/**
 * The eligible pools a plan uses, in order: each pool the Token-2022 venue rule refuses is set aside with its status and reason, the others
 * stay. A listed pool whose RPC read failed is never dropped: retry later. NO_POOL, naming every pool's status, only when none is left.
 */
export function plannedPools<P extends Pick<MimirBetaEligiblePool, 'pool' | 'baseMint' | 'creation' | 'family'>>(eligible: readonly P[], statuses: PoolStatus[], listed: boolean, pair: string, hint?: string): P[] {
  let pools = [...eligible];
  for (let mix = mimirV1Token2022MixRefusal(pools); mix; mix = mimirV1Token2022MixRefusal(pools)) {
    const at = statuses.findIndex((s) => s.pool === mix!.pool), refused: PoolStatus = { pool: mix.pool, venue: venueLabel(pools.find((p) => p.pool === mix!.pool)!.family), status: 'refused', reason: mix.reason };
    if (at < 0) statuses.push(refused); else statuses[at] = refused;
    pools = pools.filter((p) => p.pool !== mix!.pool);
  }
  const failed = (listed || !pools.length) && statuses.find((s) => s.status === 'unavailable' && s.reason?.startsWith(RPC_READ_FAILED));
  if (failed) throw new MimirError('RPC', `could not read the pool ${describePoolStatus(failed)}`, 'later', { hint: 'Retry in a few seconds, or use another RPC.' });
  if (!pools.length) throw new MimirError('NO_POOL', `no pool can price ${pair}${statuses.length ? `: ${statuses.map(describePoolStatus).join('; ')}` : ''}`, 'never', hint ? { hint } : {});
  return pools;
}
