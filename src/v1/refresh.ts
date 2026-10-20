import { PublicKey, type Connection } from "@solana/web3.js";
import { address, type Address } from "@solana/kit";
import { addressBytes } from "../beta/bytes.js";
import { betaError } from "../beta/errors.js";
import { deriveMimirBetaPda } from "../beta/abi.js";
import { decodeMimirBetaAdminContext } from "../beta/context.js";
import { withMimirBetaPoolBindingVariant } from "../beta/discovery.js";
import { classicRowExternals, freshAdapterAccounts, mimirDlmmRouteableEdgeArrays, nativeTailed } from "../beta/live.js";
import { MIMIR_DEFAULT_MAX_REUSE_AGE_SLOTS, type MimirFusedClassicRequest } from "../beta/classicExecution.js";
import type { MimirFusedDescriptor, MimirFusedRefreshRequest } from "../beta/compositeExecution.js";
import type { MimirBetaAccount, MimirBetaInstruction } from "../beta/types.js";
import { getMultipleAccountsInfoAndContextChunked } from "../chunkedAccounts.js";
import { discoverExactExistingPool } from "../existingFeedRows.js";
import { decodeSourceConfigHeader, mimirExecutableGenerationPins, type MimirGenerationCluster } from "../internal/nativeMonoRefreshCore.js";
import * as C from "./layout/common.js";
import * as K from "./layout/classic.js";
import { mimirV1RefreshComputeUnitLimit } from "./cost.js";
import { decodeV1ClassicFeed, decodeV1CompositeFeed, type V1Descriptor, type V1Membership } from "./decoders.js";
import { buildMimirV1FusedClassicRefreshInstruction, buildMimirV1FusedCompositeRefreshInstruction, findMimirV1AdminConfigPda, findMimirV1RegistryPda,
  MIMIR_V1_MAINNET_PROGRAM_ID } from "./build.js";

const RING_NEWEST_SLOT = 64;

export interface MimirV1RefreshOptions {
  /** Default: the V1 mainnet program id. */
  readonly programId?: Address;
  /** Pool-family cluster (generation pins, capture layouts). Default `"mainnet"`. */
  readonly cluster?: MimirGenerationCluster;
  /** Default `"confirmed"`. */
  readonly commitment?: "confirmed" | "finalized";
  /** `publish` (default, `new = previous + 1`) or sample-only (`new = previous`, for maturing sampled/interval rows). */
  readonly mode?: "publish" | "sample";
  /** Sample-only: sign the exact CAS instead of the default ensure floors. */
  readonly exactSample?: boolean;
  /** Publish reuse window in slots; default `MIMIR_DEFAULT_MAX_REUSE_AGE_SLOTS`, capped on chain at the max snapshot age. */
  readonly maxReuseAgeSlots?: number;
}

export interface MimirV1PreparedRefresh {
  readonly instruction: MimirBetaInstruction;
  /** Compute-unit limit to request with `ComputeBudget.setComputeUnitLimit`. */
  readonly computeUnitLimit: number;
  /** Slot of the V1 account read. */
  readonly contextSlot: bigint;
  readonly mode: "publish" | "sample";
}

export { mimirV1RefreshComputeUnitLimit };

const u64 = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset, b.byteLength).getBigUint64(at, true);
const u16 = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint16(at, true);

async function readProgramAccount(connection: Connection, key: Address, programId: Address, commitment: "confirmed" | "finalized") {
  const { context, value } = await connection.getAccountInfoAndContext(new PublicKey(key), commitment);
  if (!value) return betaError("ACCOUNT_NOT_FOUND", "V1 account missing", key);
  if (value.owner.toBase58() !== programId) return betaError("ACCOUNT_OWNER_MISMATCH", "V1 account is not owned by the Mimir program", key);
  return { slot: BigInt(context.slot), data: Uint8Array.from(value.data) };
}

/**
 * The tag89/tag87 external vector of every row (primary/component rows, then converter rows), rebuilt from the row's sealed source
 * image: exact pool rediscovery, the family's live dynamic accounts (tick/bin arrays around the current price), the native tail and
 * the temporal/generation pins the descriptor needs. A full-membership row's bound prefix must equal its sealed tuples.
 */
export async function mimirV1RowVectors(connection: Connection, rows: readonly Readonly<{ descriptor: V1Descriptor; source: Uint8Array }>[],
  memberships: readonly V1Membership[], opts: Pick<MimirV1RefreshOptions, "cluster" | "commitment"> = {}): Promise<Address[][]> {
  const cluster = opts.cluster ?? "mainnet"; const commitment = opts.commitment ?? "confirmed";
  if (memberships.length !== rows.length) betaError("ACCOUNT_MALFORMED", "V1 memberships do not match the rows");
  const profile = { cluster } as Parameters<typeof discoverExactExistingPool>[1];
  const pins = mimirExecutableGenerationPins(cluster);
  const pools = await Promise.all(rows.map(async (row, i) => {
    const { pool } = await discoverExactExistingPool(connection, profile, decodeSourceConfigHeader(row.source), commitment);
    return pool.creation.adapterType === 3 && memberships[i]!.bindingVariant === 1 ? withMimirBetaPoolBindingVariant(pool, "routeable") : pool;
  }));
  const observations = await Promise.all(pools.map(async (pool, i) => {
    if (!nativeTailed(rows[i]!.descriptor as unknown as MimirFusedDescriptor)) return null;
    if (pool.creation.adapterType === 1) {
      return pool.readPlan.auxiliary.find((x) => x.role === "clmm-observation")?.address ?? betaError("PROGRAM_ABI_MISMATCH", "CLMM observation binding is missing", pool.pool);
    }
    return (await deriveMimirBetaPda({ programId: pool.programId, seed: "oracle", values: [addressBytes(pool.pool)] }))[0];
  }));
  const keys = [...new Set([...pools.flatMap((pool) => [pool.pool, ...pool.readPlan.allAddresses, ...(pool.creation.observationState ? [pool.creation.observationState] : [])]),
    ...(await Promise.all(pools.map(mimirDlmmRouteableEdgeArrays))).flat()])];
  const read = await getMultipleAccountsInfoAndContextChunked(connection, keys.map((k) => new PublicKey(k)), { commitment });
  const accounts = new Map<Address, MimirBetaAccount | null>(keys.map((k, i) => {
    const x = read.value[i];
    return [k, x ? { address: k, owner: address(x.owner.toBase58()), executable: x.executable, lamports: BigInt(x.lamports), data: Uint8Array.from(x.data) } : null];
  }));
  const adapterAccounts = await Promise.all(pools.map(async (pool, i) => [...await freshAdapterAccounts(pool, accounts, true),
    ...(observations[i] ? [observations[i]!, ...(pool.creation.adapterType === 3 ? [pins.dlmm[0], pins.dlmm[1]] : [])] : [])]));
  const vectors = classicRowExternals(rows.map((r) => r.descriptor as unknown as MimirFusedDescriptor), { adapterAccounts, cpmmPins: [pins.cpmm[0], pins.cpmm[1]], generationCluster: cluster });
  vectors.forEach((v, i) => {
    const m = memberships[i]!;
    if (!m.derived && m.tuples.some((t, j) => v[j] !== t.address)) betaError("PLAN_STALE", `V1 row ${i} vector differs from its sealed membership`, pools[i]!.pool);
  });
  return vectors;
}

/** tag89 for a V1 Classic feed: one read of the feed account, then the per-row vectors (primary then converter). */
export async function prepareMimirV1ClassicRefresh(connection: Connection, feed: Address, opts: MimirV1RefreshOptions & Readonly<{
  /** Proof `EV_AGE`; default the feed's `max_snapshot_age_slots`. */
  declaredMaxSnapshotAge?: number;
}> = {}): Promise<MimirV1PreparedRefresh> {
  const programId = opts.programId ?? MIMIR_V1_MAINNET_PROGRAM_ID; const mode = opts.mode ?? "publish";
  const account = await readProgramAccount(connection, feed, programId, opts.commitment ?? "confirmed");
  const decoded = decodeV1ClassicFeed(account.data, feed);
  if (decoded.header.status !== C.STATUS_ACTIVE) betaError("PLAN_STALE", "V1 Classic feed is not active", feed);
  if (mode === "sample" && decoded.header.s === 0 && decoded.definition.planImage[K.PLAN_OFFSET_MIN_SOURCES]! >= decoded.header.n &&
      decoded.rows.every((r) => r.descriptor.moduleLen === 0)) betaError("INVALID_ARGUMENT", "V1 Classic feed has no sample-eligible row: this feed requires publish", feed);
  const rows = [...decoded.rows, ...(decoded.converter?.rows ?? [])];
  const [vectors, [registry]] = await Promise.all([mimirV1RowVectors(connection, rows, decoded.memberships, opts), findMimirV1RegistryPda(programId)]);
  const { feedImage, planImage } = decoded.definition;
  const previous = u64(decoded.prefix, K.OFFSET_SNAPSHOT_REVISION);
  const request: MimirFusedClassicRequest = {
    feedId: decoded.feedId, declaredMaxSnapshotAge: opts.declaredMaxSnapshotAge ?? u16(feedImage, K.CFG_OFFSET_MAX_SNAPSHOT_AGE_SLOTS),
    previousSnapshotRevision: previous, nextSnapshotRevision: mode === "publish" ? previous + 1n : previous,
    componentCount: decoded.header.n, sourceSetRevision: decoded.header.sourceSetRevision,
    planHash: Uint8Array.from(planImage.subarray(K.PLAN_OFFSET_PLAN_HASH, K.PLAN_OFFSET_PLAN_HASH + 32)),
    converterSourceCount: decoded.header.s, feedConfigRevision: u64(feedImage, K.CFG_OFFSET_FEED_CONFIG_REVISION),
    ringNewestSlots: rows.map((r) => u64(r.ring, RING_NEWEST_SLOT)),
    ...(mode === "sample" && opts.exactSample !== true ? { ensureSample: true } : {}),
    ...(mode === "publish" ? { maxReuseAgeSlots: opts.maxReuseAgeSlots ?? MIMIR_DEFAULT_MAX_REUSE_AGE_SLOTS } : {}),
  };
  const instruction = buildMimirV1FusedClassicRefreshInstruction({ programId, feed, registry, decoded, sourceAccounts: vectors, request });
  return { instruction, computeUnitLimit: mimirV1RefreshComputeUnitLimit(rows.length), contextSlot: account.slot, mode };
}

/** tag87 for a V1 composite: one read of the composite + AdminConfig (fee cap, treasury), then the per-row vectors. `payer` signs and pays the fee. */
export async function prepareMimirV1CompositeRefresh(connection: Connection, composite: Address, payer: Address,
  opts: MimirV1RefreshOptions = {}): Promise<MimirV1PreparedRefresh> {
  const programId = opts.programId ?? MIMIR_V1_MAINNET_PROGRAM_ID; const mode = opts.mode ?? "publish";
  const commitment = opts.commitment ?? "confirmed";
  const [[adminConfig], [registry]] = await Promise.all([findMimirV1AdminConfigPda(programId), findMimirV1RegistryPda(programId)]);
  const [account, adminAccount] = await Promise.all([readProgramAccount(connection, composite, programId, commitment),
    readProgramAccount(connection, adminConfig, programId, commitment)]);
  const decoded = decodeV1CompositeFeed(account.data, composite);
  if (decoded.header.status !== C.STATUS_ACTIVE) betaError("PLAN_STALE", "V1 composite is not active", composite);
  const admin = await decodeMimirBetaAdminContext(adminConfig, adminAccount.data);
  const converterRows = decoded.converter?.rows ?? [];
  const vectors = await mimirV1RowVectors(connection, [...decoded.rows, ...converterRows], decoded.memberships, opts);
  const previous = decoded.snapshot.revision;
  const request: MimirFusedRefreshRequest = {
    compositeFeedId: decoded.config.feedId, expectedConfigRevision: decoded.config.configRevision,
    previousSnapshotRevision: previous, nextSnapshotRevision: mode === "publish" ? previous + 1n : previous,
    componentSourceConfigRevisions: decoded.rows.map((r) => decodeSourceConfigHeader(r.source).sourceConfigRevision),
    maxRefreshFeeLamports: mode === "publish" ? admin.compositeRefreshFeeLamports : 0n,
    componentRingNewestSlots: decoded.rows.map((r) => u64(r.ring, RING_NEWEST_SLOT)),
    converterRingNewestSlots: converterRows.map((r) => u64(r.ring, RING_NEWEST_SLOT)),
    ...(mode === "sample" && opts.exactSample !== true ? { ensureSample: true } : {}),
    ...(mode === "publish" ? { maxReuseAgeSlots: opts.maxReuseAgeSlots ?? MIMIR_DEFAULT_MAX_REUSE_AGE_SLOTS } : {}),
  };
  const n = decoded.rows.length;
  const instruction = buildMimirV1FusedCompositeRefreshInstruction({ programId, payer, composite, registry, adminConfig, treasury: admin.feeTreasury, decoded,
    componentAccounts: vectors.slice(0, n), converterAccounts: vectors.slice(n), request });
  return { instruction, computeUnitLimit: mimirV1RefreshComputeUnitLimit(vectors.length), contextSlot: account.slot, mode };
}
