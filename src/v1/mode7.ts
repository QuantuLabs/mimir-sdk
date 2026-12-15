import bs58 from "bs58";
import type { Address } from "@solana/kit";
import { addressBytes } from "../beta/bytes.js";
import { decodeMimirBetaAdminContext } from "../beta/context.js";
import { betaError } from "../beta/errors.js";
import type { MimirBetaInstruction } from "../beta/types.js";
import * as C from "./layout/common.js";
import * as K from "./layout/classic.js";
import { decodeV1ClassicFeed, type V1ClassicFeed } from "./decoders.js";
import { mimirV1ClassicQuietStatus } from "./consumer.js";
import { mimirV1CompositeShape, type MimirV1CompositeShape } from "./composite.js";
import { planMimirV1CompositeCreation, type MimirV1CreationPlan } from "./tx.js";
import {
  computeMimirV1TickerTariff, deriveMimirV1CompositeFeedId, findMimirV1AdminConfigPda, findMimirV1AssociatedTokenAddress,
  findMimirV1ChildSnapshotSourceConfig, findMimirV1CompositePda, findMimirV1GenerationCounterPda, findMimirV1OneCharAllowancePda, findMimirV1RegistryPda,
  findMimirV1SourceConfigAddress, findMimirV1TickerClaimPda, MIMIR_V1_MAINNET_PROGRAM_ID, MIMIR_V1_MAX_CREATE_LEN,
} from "./build.js";

const WSOL = "So11111111111111111111111111111111111111112" as Address;
/** Default `max_component_snapshot_age_slots` (K) of a mode-7 index: a child snapshot older than K slots makes its row not ready. */
export const MIMIR_V1_MODE7_DEFAULT_MAX_COMPONENT_SNAPSHOT_AGE_SLOTS = 64;
/** Default index-level caps on a component's confidence interval and on its own spread, in bps. */
export const MIMIR_V1_MODE7_DEFAULT_MAX_COMPONENT_CONFIDENCE_BPS = 1_000;
export const MIMIR_V1_MODE7_DEFAULT_MAX_COMPONENT_DISPERSION_BPS = 2_000;

export interface MimirV1Mode7Child {
  /** The child V1 Classic feed account. */
  readonly feed: Address;
  readonly quantityX64: bigint;
  /** Embed the child's single row as usual (mixed index) instead of reading its published snapshot (mode 7). */
  readonly embedded?: boolean;
}

/** Published quote of a classic (`@993`): wSOL whenever it carries a SOL converter. */
export const mimirV1ClassicPublishedQuote = (data: Uint8Array) => bs58.encode(data.subarray(K.CLASSIC_QUOTE_MINT, K.CLASSIC_QUOTE_MINT + 32)) as Address;

/**
 * Why a classic cannot be a mode-7 child of an index quoted in `quoteMint` (with or without the SOL converter), or null. A child must be
 * ACTIVE, with no sampled or quiet-bit row (94), and publish in the index quote, or in wSOL when the index carries the converter (else 16).
 * Current-point and DUAL rows are admitted (`mimirV1PointChild`). `data` null reads the published quote from the definition (a projected child).
 */
export function mimirV1Mode7ChildRefusal(feed: V1ClassicFeed, data: Uint8Array | null, quoteMint: Address, converter: boolean): string | null {
  if (feed.header.status !== C.STATUS_ACTIVE) return "it is not active";
  if (feed.rows.some((r) => r.descriptor.mode === C.MODE_SAMPLED_INTERVAL)) return "a sampled feed cannot be read as a snapshot";
  if (mimirV1ClassicQuietStatus(feed).sealed) return "it is a legacy source-flag-2 feed, which is unsupported";
  const quote = data ? mimirV1ClassicPublishedQuote(data)
    : bs58.encode(feed.definition.feedImage.subarray(K.CFG_OFFSET_QUOTE_MINT, K.CFG_OFFSET_QUOTE_MINT + 32)) as Address;
  if (quote === quoteMint) return null;
  if (quote === WSOL) return converter ? null
    : "it publishes in SOL: create the index in SOL, or pass the SOL feed so the index converts it (QuoteNotOk 16 otherwise)";
  return `it publishes in ${quote}, not the index quote ${quoteMint}`;
}

/**
 * The first index limit a mode-7 child's published price exceeds, as tag 87 reads it: its confidence and its interval width
 * `ceil(10000 · max(price − lower, upper − price) / price)` against `maxComponentConfidenceBps`, its dispersion against
 * `maxComponentDispersionBps`. Null within the limits; a value equal to its limit is within it.
 */
export function mimirV1Mode7ChildOverLimit(p: Readonly<{ priceX64: bigint | null; lowerX64: bigint | null; upperX64: bigint | null; confidenceBps: number; dispersionBps: number }>,
  limits: Readonly<{ maxComponentConfidenceBps: number; maxComponentDispersionBps: number }>): Readonly<{ metric: "confidence" | "interval width" | "dispersion"; valueBps: number; limitBps: number }> | null {
  const price = p.priceX64 ?? 0n, lower = p.lowerX64 ?? 0n, upper = p.upperX64 ?? 0n;
  const width = price - lower > upper - price ? price - lower : upper - price;
  const widthBps = price > 0n ? Number((width * 10_000n + price - 1n) / price) : Number.POSITIVE_INFINITY;
  const checks = [["confidence", p.confidenceBps, limits.maxComponentConfidenceBps], ["interval width", widthBps, limits.maxComponentConfidenceBps],
    ["dispersion", p.dispersionBps, limits.maxComponentDispersionBps]] as const;
  const over = checks.find(([, value, limit]) => value > limit);
  return over ? { metric: over[0], valueBps: over[1], limitBps: over[2] } : null;
}

type Mode7CreationArgs = Readonly<{
  programId?: Address; payer: Address; ticker: string; quoteMint: Address; priceExponent: number; children: readonly MimirV1Mode7Child[];
  read: (address: Address) => Promise<Uint8Array | null>; solFeed?: Address;
  maxSnapshotAgeSlots?: number; maxComponentSnapshotAgeSlots?: number; maxComponentConfidenceBps?: number; maxComponentDispersionBps?: number;
}>;
type Mode7Creation = Readonly<{ feedId: Address; composite: Address; colaAmountRaw: bigint; children: readonly Address[] }>;

/** Single tag 95 only. Use `planMimirV1Mode7CompositeCreation` for layouts that need growth. */
export async function prepareMimirV1Mode7CompositeCreation(a: Mode7CreationArgs): Promise<Mode7Creation & Readonly<{ instruction: MimirBetaInstruction }>> {
  const { instructions, shape, feedId, composite, colaAmountRaw, children } = await planMimirV1Mode7CompositeCreation(a);
  if (instructions.length !== 1) betaError("CREATION_TOO_LARGE",
    `Mode-7 account needs ${shape.finalLen} bytes (SINGLE limit ${MIMIR_V1_MAX_CREATE_LEN}). Use planMimirV1Mode7CompositeCreation and send all instructions in one Transaction V1.`);
  return { instruction: instructions[0]!, feedId, composite, colaAmountRaw, children };
}

/**
 * CREATE_COMPOSITE (tag 95) of an index whose components read their child's published snapshot (mode 7, flag 4; source_config
 * `["child_snapshot", child]`), optionally mixed with embedded children. Children are sorted by feed id as on chain. `solFeed` adds the
 * SOL converter for wSOL children (their snapshots are converted to the index quote). Owner-transferred children are refused here
 * (the creation journey admits them, with their owner destination and Core asset).
 * Send all instructions together in one Transaction V1 (SINGLE or BEGIN, GROW, SEAL).
 * Its first price is a tag 87 after the children's tag 89 (`planMimirV1ChildFirstRefresh`).
 */
export async function planMimirV1Mode7CompositeCreation(a: Mode7CreationArgs): Promise<Mode7Creation & MimirV1CreationPlan & Readonly<{ shape: MimirV1CompositeShape }>> {
  const programId = a.programId ?? MIMIR_V1_MAINNET_PROGRAM_ID;
  if (a.children.length < 2 || a.children.length > 5) betaError("INVALID_ARGUMENT", "a V1 index needs 2-5 components");
  if (!a.children.some((c) => !c.embedded)) betaError("INVALID_ARGUMENT", "a mode-7 index needs at least one snapshot child");
  const [[adminConfig], [registry]] = await Promise.all([findMimirV1AdminConfigPda(programId), findMimirV1RegistryPda(programId)]);
  const admin = await decodeMimirBetaAdminContext(adminConfig, await a.read(adminConfig) ?? betaError("CREATION_CONTEXT_REQUIRED", "AdminConfig missing"));
  const sol = a.solFeed ? decodeV1ClassicFeed(await a.read(a.solFeed) ?? betaError("CREATION_CONTEXT_REQUIRED", "SOL feed missing", a.solFeed), a.solFeed) : null;
  if (sol && a.quoteMint === WSOL) betaError("INVALID_ARGUMENT", "a SOL-quoted index carries no SOL converter");
  const kids = await Promise.all(a.children.map(async (c) => {
    const data = await a.read(c.feed) ?? betaError("CREATION_CONTEXT_REQUIRED", "V1 index child missing", c.feed);
    const feed = decodeV1ClassicFeed(data, c.feed);
    const refusal = c.embedded
      ? (feed.header.status !== C.STATUS_ACTIVE ? "it is not active" : mimirV1ClassicQuietStatus(feed).sealed ? "it is a legacy source-flag-2 feed, which is unsupported" : null)
      : mimirV1Mode7ChildRefusal(feed, data, a.quoteMint, sol !== null);
    if (refusal) betaError("INVALID_ARGUMENT", `child ${c.feed} cannot be ${c.embedded ? "an embedded" : "a snapshot"} component: ${refusal}`, c.feed);
    if (feed.owner.identityAsset) betaError("INVALID_ARGUMENT", "owner-transferred children are not supported in a mode-7 index", c.feed);
    const feedId = bs58.encode(feed.feedId) as Address;
    const [sourceConfig] = c.embedded ? await findMimirV1SourceConfigAddress(programId, feedId, 0) : await findMimirV1ChildSnapshotSourceConfig(programId, c.feed);
    return { ...c, feedId, owner: feed.owner.creator!, sourceConfig, decoded: feed };
  }));
  kids.sort((x, y) => {
    const l = addressBytes(x.feedId), r = addressBytes(y.feedId), i = l.findIndex((b, j) => b !== r[j]);
    return i < 0 ? 0 : l[i]! - r[i]!;
  });
  const foreign = (k: (typeof kids)[number]) => k.owner !== a.payer;
  const components = kids.map((k) => ({ quantityX64: k.quantityX64, ownerDestination: foreign(k), coreAsset: false, childSnapshot: !k.embedded }));
  const shape = mimirV1CompositeShape({ quoteMint: a.quoteMint, children: kids.map((k) => k.decoded), components,
    ...(sol ? { solFeed: { address: sol.selfAddress, feed: sol } } : {}) });
  if (sol && !shape.s) betaError("INVALID_ARGUMENT", "the SOL converter needs a SOL-quoted child");
  const solConversionSourceConfig = sol ? (await findMimirV1SourceConfigAddress(programId, bs58.encode(sol.feedId) as Address, 0))[0] : undefined;
  const feedId = await deriveMimirV1CompositeFeedId({ creator: a.payer, quoteMint: a.quoteMint, priceExponent: a.priceExponent,
    components: kids.map((k) => ({ feedId: k.feedId, sourceConfig: k.sourceConfig, quantityX64: k.quantityX64 })),
    ...(solConversionSourceConfig ? { solConversionSourceConfig } : {}) });
  const [[composite, targetBump], [tickerClaim, tickerBump], [generationCounter, counterBump]] = await Promise.all([findMimirV1CompositePda(programId, feedId),
    findMimirV1TickerClaimPda(programId, a.ticker), findMimirV1GenerationCounterPda(programId)]);
  const colaMint = admin.collateralMint ?? betaError("CREATION_CONTEXT_REQUIRED", "V1 admin has no COLA mint");
  const [[payerColaAta], oneChar] = await Promise.all([findMimirV1AssociatedTokenAddress(a.payer, colaMint),
    a.ticker.length === 1 ? findMimirV1OneCharAllowancePda(programId, a.payer) : undefined]);
  const colaAmountRaw = computeMimirV1TickerTariff(admin.collateralAmountRaw, a.ticker, admin.tickerTierTenths);
  const plan = planMimirV1CompositeCreation({ programId, feedId, finalLen: shape.finalLen,
    head: { n: kids.length, s: shape.s, targetBump, tickerBump, counterBump },
    payer: a.payer, composite, tickerClaim, generationCounter, adminConfig, registry, treasury: admin.feeTreasury, colaMint, payerColaAta,
    colaAmountRaw, admin,
    params: { ticker: a.ticker, priceExponent: a.priceExponent, riskTier: 0, routeabilityCap: 4, quoteMint: a.quoteMint,
      maxSnapshotAgeSlots: a.maxSnapshotAgeSlots ?? 150, maxComponentSnapshotAgeSlots: a.maxComponentSnapshotAgeSlots ?? MIMIR_V1_MODE7_DEFAULT_MAX_COMPONENT_SNAPSHOT_AGE_SLOTS,
      maxComponentConfidenceBps: a.maxComponentConfidenceBps ?? MIMIR_V1_MODE7_DEFAULT_MAX_COMPONENT_CONFIDENCE_BPS,
      maxComponentDispersionBps: a.maxComponentDispersionBps ?? MIMIR_V1_MODE7_DEFAULT_MAX_COMPONENT_DISPERSION_BPS,
      components },
    // This builder flag only grants write access. Tag 95 decides F2 consumption at the execution slot.
    children: kids.map((k) => ({ feed: k.feed, ...(foreign(k) ? { ownerDestination: k.owner } : { f2CreditConsumed: k.decoded.header.f2Credit === K.F2_CREDIT_AVAILABLE }) })),
    ...(shape.solFeed ? { solFeed: shape.solFeed } : {}), ...(oneChar ? { oneCharAllowance: oneChar[0] } : {}) });
  return { ...plan, shape, feedId, composite, colaAmountRaw, children: kids.map((k) => k.feed) };
}

/**
 * Child-receipt binding rule: a mode-7 index publishes no window and no quiet marker of its own. A child's receipt describes the index
 * row only when the receipt slot equals the child's snapshot slot and the index ring `newest_slot` of that row, and the receipt
 * revision equals the child's snapshot revision; otherwise the child's quiet status for that row is unknown.
 */
export function mimirV1Mode7ChildReceiptBound(child: Uint8Array, rowNewestSlot: bigint): boolean {
  const v = new DataView(child.buffer, child.byteOffset, child.byteLength);
  const slot = v.getBigUint64(K.OFFSET_SNAPSHOT_SLOT, true);
  return v.getBigUint64(K.CLASSIC_PROOF + K.P_SLOT, true) === slot && slot === rowNewestSlot
    && v.getBigUint64(K.CLASSIC_PROOF + K.P_REVISION, true) === v.getBigUint64(K.OFFSET_SNAPSHOT_REVISION, true);
}
