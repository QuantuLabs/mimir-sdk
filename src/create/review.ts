import { prepareReview as prepareSdkReview } from '../beta/creation.js';
import { createReviewHash } from '../beta/review.js';
import { compileMimirBetaTransactionV1 } from '../beta/transactionV1.js';
import { buildMimirBetaComputeUnitLimitInstruction as mimirComputeUnitLimitInstruction } from '../beta/liveAbi.js';
import { mimirV1RefreshComputeUnitLimit } from '../v1/cost.js';
import { CREATE_COMPUTE_UNIT_LIMIT, tightComputeUnitLimit } from './helpers.js';

/**
 * The SDK review with its message re-packed to reserve 1.2× the simulated compute instead of the TxV1 maximum; the review hash follows.
 * `refreshRows`: the merged first price's row count, added to the fallback reserve.
 */
export const prepareReview = async (args: Parameters<typeof prepareSdkReview>[0] & { readonly refreshRows?: number }) => {
  const { refreshRows, ...reviewArgs } = args;
  const next = await prepareSdkReview(reviewArgs), t = next.transaction;
  const fallback = reviewArgs.firstPrice?.instructions.length ? Math.min(1_400_000, CREATE_COMPUTE_UNIT_LIMIT + mimirV1RefreshComputeUnitLimit(refreshRows ?? 1)) : CREATE_COMPUTE_UNIT_LIMIT;
  const transaction = await compileMimirBetaTransactionV1({ feePayer: t.feePayer, recentBlockhash: t.recentBlockhash, lastValidBlockHeight: t.lastValidBlockHeight,
    instructions: [mimirComputeUnitLimitInstruction(tightComputeUnitLimit(next.review.simulation.unitsConsumed, fallback)), ...t.instructions] });
  const review = { ...next.review, messageHash: transaction.messageHash, packet: transaction.packet };
  return { ...next, transaction, review, ...await createReviewHash(review) };
};
