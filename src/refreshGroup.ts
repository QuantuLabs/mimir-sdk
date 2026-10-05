import { ComputeBudgetProgram, PublicKey, type Connection, type TransactionInstruction } from "@solana/web3.js";
import { address, type Address } from "@solana/kit";
import { decodeAdminConfigHeader, decodeCompositeFeedConfigHeader } from "./codec.js";
import type { MimirProgramProfile } from "./constants.js";
import { decodeSourceConfigHeader } from "./internal/nativeMonoRefreshCore.js";
import { buildMimirExistingFeedLiveRefreshEnvelope, buildMimirExistingSourceSpotRefreshInstructions } from "./liveRefresh.js";
import { buildMimirBetaCompositeSnapshotV1Instruction, decodeMimirBetaLiveFeed, decodeMimirBetaLiveSource, MIMIR_COMPOSITE_SNAPSHOT_COMPUTE_UNITS,
  MIMIR_CURRENT_POINT_COMPUTE_UNITS } from "./beta/liveAbi.js";
import { classifyMimirClassicCohort, type MimirRefreshGroup, type MimirRefreshGroupBuilder, type MimirRefreshNotReady, type MimirRefreshTarget,
  type MimirRefreshUnit } from "./beta/refreshPlanner.js";
import type { MimirBetaInstruction } from "./beta/types.js";

export type MimirClassicProofRequirement = "mixed-bounded-v1" | "damm-onlyb-interval-v1" | "cpmm-quiet-interval-v2";

export interface MimirClassicPublicationFacts {
  readonly snapshotRevision: bigint;
  readonly snapshotSource: number;
  /** Adapter type of each present source, in source-index order. */
  readonly adapters: readonly number[];
  /** Source-ring flag byte (@369) of each present source, undefined when the ring is absent or foreign. */
  readonly ringFlags: readonly (number | undefined)[];
  readonly cpmmQuiet: boolean;
}

/** Proof requirement the program expects for the next publication of a classic feed. */
export function selectMimirClassicProofRequirement(facts: MimirClassicPublicationFacts): MimirClassicProofRequirement | undefined {
  const { snapshotRevision: rev, snapshotSource: src, adapters, ringFlags, cpmmQuiet } = facts;
  if (rev > 0n && src === 1 && adapters.length > 1 && adapters.every((x) => [1, 2, 3].includes(x))) return "mixed-bounded-v1";
  if (rev > 0n && src === 1 && adapters.length > 1 && !adapters.includes(7) && ringFlags.length === adapters.length &&
      ringFlags.every((f) => f !== undefined)) {
    return adapters.some((x, i) => [1, 2, 3].includes(x) && (ringFlags[i]! & 4) !== 0) ? "mixed-bounded-v1" : undefined;
  }
  const single = adapters.length === 1 ? adapters[0] : undefined;
  if ((rev > 0n && src === 1) || (rev === 0n && src === 0 && single !== undefined)) {
    if (single === 7) return "damm-onlyb-interval-v1";
    if (single === 2) return cpmmQuiet ? "cpmm-quiet-interval-v2" : undefined;
    if (single === 1 || single === 3) return undefined;
    if (rev === 0n) return "mixed-bounded-v1";
  }
  if (rev === 0n && src === 0 && adapters.length > 1) return "mixed-bounded-v1";
  if (rev > 0n && [5, 6, 7].includes(src)) return "mixed-bounded-v1";
  if (rev > 0n && src === 2) return undefined;
  throw new Error(`MimirUnknownPublicationFamily src=${src} adapters=${adapters.join(",")}`);
}

const COMPUTE_BUDGET = ComputeBudgetProgram.programId.toBase58();

function betaInstruction(ix: TransactionInstruction): MimirBetaInstruction {
  return { programAddress: address(ix.programId.toBase58()), data: Uint8Array.from(ix.data),
    accounts: ix.keys.map((k) => ({ address: address(k.pubkey.toBase58()), isSigner: k.isSigner, isWritable: k.isWritable })) };
}

export interface CreateMimirRefreshGroupBuilderArgs {
  readonly connection: Connection;
  readonly profile: MimirProgramProfile;
  readonly payer: Address;
  readonly commitment?: "confirmed" | "finalized";
}

/** Node refresh-group builder for `planMimirRefresh`, reusing the existing-feed live refresh envelope and the tag-65 composite builder. */
export function createMimirRefreshGroupBuilder(args: CreateMimirRefreshGroupBuilderArgs): MimirRefreshGroupBuilder {
  const { connection, profile } = args;
  const commitment = args.commitment ?? "confirmed";
  const program = new PublicKey(profile.programId);
  const payer = new PublicKey(args.payer);
  const pda = (...seeds: (string | Uint8Array | number[])[]) =>
    PublicKey.findProgramAddressSync(seeds.map((s) => typeof s === "string" ? Buffer.from(s) : Buffer.from(s)), program)[0];
  const read = async (key: PublicKey) => {
    const info = await connection.getAccountInfo(key, commitment);
    if (!info) throw new Error(`MimirAccountMissing ${key.toBase58()}`);
    return Uint8Array.from(info.data);
  };

  async function proofRequirement(feedId: Uint8Array) {
    const keys = [pda("feed_snapshot", feedId), ...[0, 1, 2, 3, 4].map((i) => pda("source_config", feedId, [i])),
      pda("source_temporal", feedId, [0], [2, 0]), ...[0, 1, 2, 3, 4].map((i) => pda("source_ring", feedId, [i], [1, 0]))];
    const rows = await connection.getMultipleAccountsInfo(keys, commitment);
    if (!rows[0]) throw new Error("MimirFeedSnapshotMissing");
    const snap = Uint8Array.from(rows[0].data);
    const present = rows.slice(1, 6).flatMap((s, index) => s ? [{ s, index, h: decodeSourceConfigHeader(Uint8Array.from(s.data)) }] : []);
    const ringFlags = present.map(({ index }) => { const r = rows[7 + index]?.data; return r && r.length > 369 && r[48] === index ? r[369] : undefined; });
    let notReady: MimirRefreshNotReady | null = null;
    if (present.length > 1 && present.every(({ h }) => [0, 1, 2, 3].includes(h.adapterType))) {
      const pools = await connection.getMultipleAccountsInfo(present.map(({ h }) => new PublicKey(h.poolOrMarket)), commitment);
      notReady = classifyMimirClassicCohort(present.map(({ h }, i) => {
        const pool = pools[i]?.data;
        return { weightBps: h.maxSourceWeightBps, ringFlags: ringFlags[i],
          ...(h.adapterType === 0 && pool && pool.length >= 269 ? { whirlpoolMarkerUnixTs: pool.readBigUInt64LE(261) } : {}) };
      }));
    }
    return { notReady, requirement: selectMimirClassicProofRequirement({
      snapshotRevision: new DataView(snap.buffer).getBigUint64(96, true), snapshotSource: snap[107]!,
      adapters: present.map(({ h }) => h.adapterType), ringFlags, cpmmQuiet: !!rows[6]?.data.length }) };
  }

  /** The feed's full atomic refresh unit; its CU bound is the envelope's own compute-unit limit, when it sets one. */
  async function classicUnit(feedId: Uint8Array): Promise<MimirRefreshUnit & { snapshotSource?: number; notReady?: MimirRefreshNotReady }> {
    const { requirement: pr, notReady } = await proofRequirement(feedId);
    if (notReady) return { instructions: [], notReady };
    const envelope = await buildMimirExistingFeedLiveRefreshEnvelope({ connection, profile, payer, commitment,
      feeds: [{ feedId, ...(pr ? { proofRequirement: pr } : {}), ...(pr === "damm-onlyb-interval-v1" ? { strongOnlyB: true } : {}) }] });
    const plan = envelope.plans[0]! as { instructions: readonly TransactionInstruction[]; mixedBounded?: { sourceKinds: readonly number[] };
      proof?: { sourceKinds?: readonly number[] } };
    const budget = plan.instructions.find((ix) => ix.programId.toBase58() === COMPUTE_BUDGET && ix.data[0] === 2);
    const instructions = plan.instructions.filter((ix) => ix.programId.toBase58() !== COMPUTE_BUDGET).map(betaInstruction);
    const kinds = plan.mixedBounded?.sourceKinds ?? plan.proof?.sourceKinds ?? [];
    const tag = instructions.at(-1)?.data[0];
    const snapshotSource = tag === 60 ? 2 : tag === 83 ? (kinds.includes(10) ? 7 : kinds.includes(9) ? 6 : 5) : undefined;
    return { instructions, ...(budget ? { computeUnitBound: Buffer.from(budget.data).readUInt32LE(1) } : {}),
      ...(snapshotSource !== undefined ? { snapshotSource } : {}) };
  }

  async function classic(feedConfig: Address): Promise<MimirRefreshGroup> {
    const cfg = await read(new PublicKey(feedConfig));
    const feedId = cfg.slice(16, 48);
    if (!pda("feed_config", feedId).equals(new PublicKey(feedConfig))) throw new Error("MimirFeedConfigMismatch");
    const { snapshotSource, notReady, ...publish } = await classicUnit(feedId);
    const feed = decodeMimirBetaLiveFeed(cfg);
    return { updates: [], publish, ...(notReady ? { notReady } : {}), check: {
      account: address(pda("feed_snapshot", feedId).toBase58()), kind: "classic-snapshot", slotOffset: 116, revisionOffset: 96,
      statusOffset: 104, expectedStatus: 0, validUntilSlotOffset: 124, snapshotSourceOffset: 107,
      ...(snapshotSource !== undefined ? { expectedSnapshotSource: snapshotSource } : {}),
      capModelVersionOffset: 420, expectedCapModelVersion: 2, alsoRead: [feedConfig] },
      ageLimits: { maxSnapshotAgeSlots: feed.maxSnapshotAgeSlots, maxSourceActivityAgeSlots: feed.maxSourceActivityAgeSlots } };
  }

  async function composite(compositeConfig: Address): Promise<MimirRefreshGroup> {
    const cfg = decodeCompositeFeedConfigHeader(await read(new PublicKey(compositeConfig)));
    const cid = Uint8Array.from(cfg.compositeFeedId);
    const csnap = pda("composite_snapshot", cid);
    const prev = new DataView((await read(csnap)).buffer).getBigUint64(96, true);
    const adminKey = pda("admin_config", [1, 0]);
    const admin = decodeAdminConfigHeader(await read(adminKey));
    const components = await Promise.all(cfg.components.map(async (c) => {
      const sc = new PublicKey(c.sourceConfig); const d = await read(sc);
      return { sourceConfig: address(sc.toBase58()), sourceRing: address(pda("source_ring", c.feedId, [d[48]!], [1, 0]).toBase58()),
        point: decodeMimirBetaLiveSource(d).temporalMode === "current-point", sourceIndex: d[48]! };
    }));
    const updates: MimirRefreshUnit[] = [];
    const pointUpdates: MimirBetaInstruction[] = [];
    for (const [i, c] of cfg.components.entries()) {
      const ixs = await buildMimirExistingSourceSpotRefreshInstructions({ connection, profile, payer, commitment,
        feedId: Uint8Array.from(c.feedId), sourceIndex: components[i]!.sourceIndex });
      if (components[i]!.point) pointUpdates.push(...ixs); else if (ixs.length) updates.push({ instructions: ixs });
    }
    let solConversion: { sourceConfig: Address; snapshot: Address } | undefined;
    if (cfg.solConversionSourceConfig.some((b) => b !== 0)) {
      const sc = new PublicKey(cfg.solConversionSourceConfig);
      const fid = (await read(sc)).slice(16, 48);
      solConversion = { sourceConfig: address(sc.toBase58()), snapshot: address(pda("feed_snapshot", fid).toBase58()) };
      const { snapshotSource: _, notReady, ...converter } = await classicUnit(fid);
      if (notReady) return { updates: [], publish: { instructions: [] }, notReady, check: { account: address(csnap.toBase58()), kind: "composite-csp",
        slotOffset: 112, revisionOffset: 96, statusOffset: 104, expectedStatus: 0, validUntilSlotOffset: 120 } };
      updates.push(converter);
    }
    const root = buildMimirBetaCompositeSnapshotV1Instruction({ programId: address(program.toBase58()), payer: args.payer,
      compositeSnapshot: address(csnap.toBase58()), compositeConfig, registry: address(pda("mimir_registry", [0, 0]).toBase58()),
      adminConfig: address(adminKey.toBase58()), feeVault: address(pda("feed_fee_vault", cid).toBase58()),
      treasury: address(new PublicKey(admin.feeTreasury).toBase58()), components, compositeFeedId: cid,
      expectedConfigRevision: cfg.configRevision, previousSnapshotRevision: prev, nextSnapshotRevision: prev + 1n,
      maxRefreshFeeLamports: admin.compositeRefreshFeeLamports, ...(solConversion ? { solConversion } : {}),
      currentPointComponents: components.some((c) => c.point) });
    return { updates, publish: { instructions: [...pointUpdates, root],
      computeUnitBound: MIMIR_COMPOSITE_SNAPSHOT_COMPUTE_UNITS + pointUpdates.length * MIMIR_CURRENT_POINT_COMPUTE_UNITS.perSource }, check: {
      account: address(csnap.toBase58()), kind: "composite-csp", slotOffset: 112, revisionOffset: 96, statusOffset: 104,
      expectedStatus: 0, validUntilSlotOffset: 120, alsoRead: [compositeConfig] },
      ageLimits: { maxSnapshotAgeSlots: cfg.maxSnapshotAgeSlots, maxComponentSnapshotAgeSlots: cfg.maxComponentSnapshotAgeSlots } };
  }

  return (target: MimirRefreshTarget) => target.kind === "classic" ? classic(target.feedConfig) : composite(target.compositeConfig);
}
