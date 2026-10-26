import { Connection, PublicKey, TransactionInstruction } from "@solana/web3.js";
import type { Address } from "@solana/kit";
import { buildMimirBetaComputeUnitLimitInstruction, MIMIR_BETA_COMPUTE_BUDGET_PROGRAM_ID } from "../beta/liveAbi.js";
import type { MimirBetaInstruction } from "../beta/types.js";
import { compileMimirBetaTransactionV1 } from "../beta/transactionV1.js";
import { decodeV1ClassicFeed, decodeV1CompositeFeed, V1_COMPOSITE_MAGIC } from "../v1/decoders.js";
import { prepareMimirV1ClassicRefresh, prepareMimirV1CompositeRefresh } from "../v1/refresh.js";
import { decodePrice, MimirError, readFeeds, rpcCall, type Price, type PriceOptions } from "./price.js";

const MAX_COMPUTE_UNITS = 1_400_000;
const DEFAULT_IX_COMPUTE_UNITS = 200_000;

export type RefreshOptions = PriceOptions & { payer: string };

export type MimirRefresh = {
  /** Refresh instructions, in order, without any compute-budget instruction. */
  instructions: MimirBetaInstruction[];
  /** Compute units the refreshes need. */
  computeUnitLimit: number;
  /** Oldest slot the refreshes were planned at. */
  contextSlot: bigint;
};

const isComposite = (data: Uint8Array) => V1_COMPOSITE_MAGIC.every((b, i) => data[i] === b);

/** The in-tx refresh of one or several feeds (addresses or tickers), deduplicated, in the given order. Anyone can refresh. */
export async function refreshInstructions(feeds: string | readonly string[], opts: RefreshOptions): Promise<MimirRefresh> {
  const read = await readFeeds(typeof feeds === "string" ? [feeds] : feeds, opts);
  const connection = new Connection(read.rpc, "confirmed");
  const unique = [...new Map(read.accounts.map((a) => [a.address, a])).values()];
  const programId = read.program as Address;
  const prepared = await Promise.all(unique.map(async (account) => {
    const feed = account.address as Address;
    try {
      return isComposite(account.data)
        ? await prepareMimirV1CompositeRefresh(connection, feed, opts.payer as Address, { programId })
        : await prepareMimirV1ClassicRefresh(connection, feed, { programId });
    } catch (e) {
      throw MimirError.from(e, { program: read.program });
    }
  }));
  return {
    instructions: prepared.map((p) => p.instruction),
    computeUnitLimit: prepared.reduce((sum, p) => sum + p.computeUnitLimit, 0),
    contextSlot: prepared.reduce((min, p) => (p.contextSlot < min ? p.contextSlot : min), prepared[0]!.contextSlot),
  };
}

/**
 * Your instructions behind a fresh Mimir price: one compute budget first, the refreshes, then your instructions with nothing in
 * between, so the consumer that follows the last refresh sees it at a fixed position. Your SetComputeUnitLimit is merged
 * (default 200,000 per instruction); your other compute-budget instructions move to the front.
 */
export async function withFreshPrice(args: RefreshOptions & { feeds: string | readonly string[]; instructions: readonly MimirBetaInstruction[] }):
  Promise<{ instructions: MimirBetaInstruction[]; computeUnitLimit: number; contextSlot: bigint }> {
  return mergeFreshPrice(await refreshInstructions(args.feeds, args), args.instructions);
}

/** The pure part of `withFreshPrice`. */
export function mergeFreshPrice(refresh: MimirRefresh, instructions: readonly MimirBetaInstruction[]) {
  const isBudget = (ix: MimirBetaInstruction) => ix.programAddress === MIMIR_BETA_COMPUTE_BUDGET_PROGRAM_ID;
  const limit = instructions.find((ix) => isBudget(ix) && ix.data[0] === 2);
  const own = instructions.filter((ix) => !isBudget(ix));
  const userUnits = limit ? new DataView(limit.data.buffer, limit.data.byteOffset).getUint32(1, true) : DEFAULT_IX_COMPUTE_UNITS * own.length;
  const computeUnitLimit = Math.min(MAX_COMPUTE_UNITS, refresh.computeUnitLimit + userUnits);
  const budget = instructions.filter((ix) => isBudget(ix) && ix.data[0] !== 2);
  return { instructions: [buildMimirBetaComputeUnitLimitInstruction(computeUnitLimit), ...budget, ...refresh.instructions, ...own],
    computeUnitLimit, contextSlot: refresh.contextSlot };
}

/** A web3.js `TransactionInstruction` from an SDK instruction. */
export function toWeb3Instruction(ix: MimirBetaInstruction): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(ix.programAddress),
    keys: ix.accounts.map((a) => ({ pubkey: new PublicKey(a.address), isSigner: a.isSigner, isWritable: a.isWritable })),
    data: Buffer.from(ix.data),
  });
}

type Simulation = { context: { slot: number }; value: { err: unknown; logs: string[] | null;
  accounts: ({ owner: string; executable: boolean; data: [string, string] } | null)[] | null } };

/**
 * What the in-tx refresh would publish now, per feed: a Transaction v1 simulated with sigVerify off, never sent, no signature,
 * no fee. The payer defaults to the feed's creator, which always exists.
 */
export async function simulatePrice(feeds: string | readonly string[], opts: PriceOptions & { payer?: string } = {}): Promise<Price[]> {
  const read = await readFeeds(typeof feeds === "string" ? [feeds] : feeds, opts);
  const { value: latest } = await rpcCall<{ value: { blockhash: string; lastValidBlockHeight: number } }>(read.rpc, "getLatestBlockhash", [{ commitment: "confirmed" }]);
  return Promise.all(read.accounts.map(async (account) => {
    const payer = opts.payer ?? (isComposite(account.data) ? decodeV1CompositeFeed(account.data).config.creator : decodeV1ClassicFeed(account.data).owner.creator!);
    const refresh = await refreshInstructions([account.address], { ...opts, payer });
    let bytes: Uint8Array;
    try {
      bytes = (await compileMimirBetaTransactionV1({ feePayer: payer as Address, recentBlockhash: latest.blockhash,
        lastValidBlockHeight: BigInt(latest.lastValidBlockHeight),
        instructions: [buildMimirBetaComputeUnitLimitInstruction(Math.min(MAX_COMPUTE_UNITS, refresh.computeUnitLimit)), ...refresh.instructions] })).serializedTransaction;
    } catch (e) {
      throw MimirError.from(e, { program: read.program });
    }
    const sim = await rpcCall<Simulation>(read.rpc, "simulateTransaction", [btoa(String.fromCharCode(...bytes)), { encoding: "base64", sigVerify: false,
      replaceRecentBlockhash: true, commitment: "confirmed", accounts: { encoding: "base64", addresses: [account.address] } }]);
    if (sim.value.err) throw MimirError.from({ message: JSON.stringify(sim.value.err), logs: sim.value.logs ?? [] }, { program: read.program });
    const post = sim.value.accounts?.[0];
    if (!post) throw new MimirError("RPC", "simulation returned no post-state", "later");
    return decodePrice({ address: account.address, owner: post.owner, executable: post.executable, data: Uint8Array.from(atob(post.data[0]), (c) => c.charCodeAt(0)) },
      { slot: sim.context.slot, program: read.program });
  }));
}
