import { ComputeBudgetProgram, PublicKey, type Connection, type TransactionInstruction } from "@solana/web3.js";
import { address, type Address } from "@solana/kit";
import { decodeAdminConfigHeader, decodeCompositeFeedConfigHeader } from "./codec.js";
import type { MimirProgramProfile } from "./constants.js";
import { findProgramAddressCached } from "./pda.js";
import { mimirPlanSession, type MimirPlanningReuse } from "./planSession.js";
import { decodeSourceConfigHeader } from "./internal/nativeMonoRefreshCore.js";
import { buildMimirExistingFeedLiveRefreshEnvelope, buildMimirExistingSourceSpotRefreshInstructions, getMimirWarmingRecovery,
  MimirMixedBoundedWarmingError } from "./liveRefresh.js";
import { buildMimirBetaCompositeSnapshotV1Instruction, decodeMimirBetaLiveFeed, decodeMimirBetaLivePlan, decodeMimirBetaLiveSource,
  MIMIR_COMPOSITE_SNAPSHOT_COMPUTE_UNITS, MIMIR_CURRENT_POINT_COMPUTE_UNITS } from "./beta/liveAbi.js";
import { mimirBoundedComponentUnit, verifyMimirPublicationForConsumer, type MimirRefreshGroup, type MimirRefreshGroupBuilder, type MimirRefreshTarget,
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
  const { snapshotRevision: rev, snapshotSource: src, adapters, ringFlags } = facts;
  if (rev > 0n && src === 1 && adapters.length > 1 && adapters.every((x) => [1, 2, 3].includes(x))) return "mixed-bounded-v1";
  if (rev > 0n && src === 1 && adapters.length > 1 && !adapters.includes(7) && ringFlags.length === adapters.length &&
      ringFlags.every((f) => f !== undefined)) {
    return adapters.some((x, i) => [1, 2, 3].includes(x) && (ringFlags[i]! & 4) !== 0) ? "mixed-bounded-v1" : undefined;
  }
  const single = adapters.length === 1 ? adapters[0] : undefined;
  if ((rev > 0n && src === 1) || (rev === 0n && src === 0 && single !== undefined)) {
    if (single === 7) return "damm-onlyb-interval-v1";
    if (single === 2) return "mixed-bounded-v1";
    if (single === 1 || single === 3) return undefined;
    if (rev === 0n || [0, 4, 6].includes(single!)) return "mixed-bounded-v1";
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

/** Warming recovery in the beta instruction shape; the joint cohort folds into one projection: any quality hold blocks, quiet deadlines bound the span. */
export function mimirRefreshWarmingRecovery(error: unknown) {
  const recovery = getMimirWarmingRecovery(error);
  if (!recovery) return null;
  const sources = error instanceof MimirMixedBoundedWarmingError ? error.sources : [];
  const sampled = sources.flatMap((s) => s.sampled ? [s.sampled] : []);
  const quiet = sources.some((s) => !s.sampled) && recovery.remainingWarmupSeconds !== null ? [recovery.remainingWarmupSeconds] : [];
  const max = <T extends number | bigint>(xs: T[]) => xs.reduce((a, b) => b > a ? b : a);
  return { refreshOnlyInstructions: recovery.refreshOnlyInstructions.map(betaInstruction), remainingWarmupSeconds: recovery.remainingWarmupSeconds,
    ...(sampled.length ? { sampled: { status: sampled.some((x) => x.status === "quality-hold") ? "quality-hold" :
      sampled.some((x) => x.status === "history-reset-required") ? "history-reset-required" : "warming",
      observationsRemaining: max(sampled.map((x) => x.observationsRemaining)), spanSecondsRemaining: max([...sampled.map((x) => x.spanSecondsRemaining), ...quiet]),
      nextEligibleUnixTs: max(sampled.map((x) => x.nextEligibleUnixTs)) } } : {}) };
}

/** Whether a stored SOL converter publication passes tag 65 (source 0/2, publication and activity within L) for `minSlots` more slots. */
export function mimirConverterReusable(a: { data: Uint8Array; config: Uint8Array; snapshot: Address; feedConfig: Address; clockSlot: bigint;
  componentLimit: number; minSlots: number }): boolean {
  if (![0, 2].includes(a.data[107]!) || new DataView(a.data.buffer, a.data.byteOffset).getBigUint64(156, true) === 0n) return false;
  const verdict = verifyMimirPublicationForConsumer({ data: a.data, config: a.config,
    check: { account: a.snapshot, kind: "classic-snapshot", slotOffset: 116, revisionOffset: 96, statusOffset: 104, expectedStatus: 0,
      validUntilSlotOffset: 124, config: a.feedConfig },
    clockSlot: a.clockSlot, maxPublicationAgeSlots: a.componentLimit, consumerMaxSourceActivityAgeSlots: a.componentLimit });
  return verdict.ok && verdict.lastUsableSlot - verdict.publicationSlot - verdict.ageSlots >= BigInt(a.minSlots);
}

export interface CreateMimirRefreshGroupBuilderArgs {
  readonly connection: Connection;
  readonly profile: MimirProgramProfile;
  readonly payer: Address;
  readonly commitment?: "confirmed" | "finalized";
  /** A stored SOL converter publication is reused when it stays usable this many slots; else it is republished. Default 16. */
  readonly converterReuseMinSlots?: number;
}

/** Node refresh-group builder for `planMimirRefresh`, reusing the existing-feed live refresh envelope and the tag-65 composite builder. */
export function createMimirRefreshGroupBuilder(args: CreateMimirRefreshGroupBuilderArgs): MimirRefreshGroupBuilder {
  const { profile } = args;
  const commitment = args.commitment ?? "confirmed";
  const program = new PublicKey(profile.programId);
  const payer = new PublicKey(args.payer);
  const forConnection = (connection: Connection) => {
  const pda = (...seeds: (string | Uint8Array | number[])[]) =>
    findProgramAddressCached(seeds.map((s) => Buffer.from(s as Uint8Array)), program)[0];
  const read = async (key: PublicKey) => {
    const info = await connection.getAccountInfo(key, commitment);
    if (!info) throw new Error(`MimirAccountMissing ${key.toBase58()}`);
    if (!info.owner.equals(program)) throw new Error(`MimirAccountOwnerMismatch ${key.toBase58()}`);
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
    return selectMimirClassicProofRequirement({
      snapshotRevision: new DataView(snap.buffer).getBigUint64(96, true), snapshotSource: snap[107]!,
      adapters: present.map(({ h }) => h.adapterType), ringFlags, cpmmQuiet: !!rows[6]?.data.length });
  }

  /** The feed's full atomic refresh unit; its CU bound is the envelope's own compute-unit limit, when it sets one. */
  async function classicUnit(feedId: Uint8Array): Promise<MimirRefreshUnit & { snapshotSource?: number; frontierWireKinds?: readonly number[] }> {
    const pr = await proofRequirement(feedId);
    const envelope = await buildMimirExistingFeedLiveRefreshEnvelope({ connection, profile, payer, commitment,
      feeds: [{ feedId, ...(pr ? { proofRequirement: pr } : {}), ...(pr === "damm-onlyb-interval-v1" ? { strongOnlyB: true } : {}) }] });
    const plan = envelope.plans[0]! as { instructions: readonly TransactionInstruction[]; mixedBounded?: { sourceKinds: readonly number[]; executionNativeTail?: readonly { sourceIndex: number }[] };
      proof?: { sourceKinds?: readonly number[] }; semantics?: string };
    if (plan.semantics === "mixedDegraded") throw plan;
    const budget = plan.instructions.find((ix) => ix.programId.toBase58() === COMPUTE_BUDGET && ix.data[0] === 2);
    const instructions = plan.instructions.filter((ix) => ix.programId.toBase58() !== COMPUTE_BUDGET).map(betaInstruction);
    const kinds = plan.mixedBounded?.sourceKinds ?? plan.proof?.sourceKinds ?? [];
    const tag = instructions.at(-1)?.data[0];
    const snapshotSource = tag === 60 ? 2 : tag === 82 ? 1 : tag === 83 ? (kinds.includes(10) ? 7 : kinds.includes(9) ? 6 : 5) : undefined;
    const frontierWireKinds = plan.mixedBounded && classicFrontierWireKinds(plan.mixedBounded);
    return { instructions, ...(budget ? { computeUnitBound: Buffer.from(budget.data).readUInt32LE(1) } : {}),
      ...(snapshotSource !== undefined ? { snapshotSource } : {}), ...(frontierWireKinds ? { frontierWireKinds } : {}) };
  }

  async function classicCheck(feedConfig: Address) {
    const cfg = await read(new PublicKey(feedConfig));
    const feedId = cfg.slice(16, 48);
    if (!pda("feed_config", feedId).equals(new PublicKey(feedConfig))) throw new Error("MimirFeedConfigMismatch");
    const feed = decodeMimirBetaLiveFeed(cfg);
    const planHash = (await Promise.all([feed.defaultSourcingPlan, feed.fallbackSourcingPlan].filter((k) => k.some((b) => b !== 0))
      .map(async (k) => { try { return (await decodeMimirBetaLivePlan(await read(new PublicKey(k)))).planHash; } catch { return null; } })))
      .filter((h): h is NonNullable<typeof h> => h !== null);
    const snapshot = pda("feed_snapshot", feedId);
    const source = await read(snapshot).then((d) => d[107], () => undefined);
    return { feedId, expected: { feedId, configRevision: feed.feedConfigRevision, priceExponent: feed.priceExponent, planHash }, check: { account: address(snapshot.toBase58()), kind: "classic-snapshot" as const, slotOffset: 116,
      revisionOffset: 96, statusOffset: 104, expectedStatus: 0, validUntilSlotOffset: 124, snapshotSourceOffset: 107,
      capModelVersionOffset: 420, expectedCapModelVersion: source === 6 ? 0 : 2, config: feedConfig },
      ageLimits: { maxSnapshotAgeSlots: feed.maxSnapshotAgeSlots, maxSourceActivityAgeSlots: feed.maxSourceActivityAgeSlots } };
  }

  async function compositeCheck(compositeConfig: Address) {
    const cfg = decodeCompositeFeedConfigHeader(await read(new PublicKey(compositeConfig)), program);
    const cid = Uint8Array.from(cfg.compositeFeedId);
    if (!pda("composite_feed_config", cid).equals(new PublicKey(compositeConfig))) throw new Error("MimirCompositeConfigMismatch");
    const csnap = pda("composite_snapshot", cid);
    return { cfg, cid, csnap, expected: { feedId: cid, configRevision: cfg.configRevision, priceExponent: cfg.priceExponent }, check: { account: address(csnap.toBase58()), kind: "composite-csp" as const, slotOffset: 112, revisionOffset: 96,
      statusOffset: 104, expectedStatus: 0, validUntilSlotOffset: 120, snapshotSourceOffset: 107, expectedSnapshotSource: 4, config: compositeConfig },
      ageLimits: { maxSnapshotAgeSlots: cfg.maxSnapshotAgeSlots, maxComponentSnapshotAgeSlots: cfg.maxComponentSnapshotAgeSlots } };
  }

  async function converterReusable(feedConfig: PublicKey, snapshot: PublicKey, componentLimit: number) {
    const rows = await connection.getMultipleAccountsInfo([snapshot, feedConfig, new PublicKey("SysvarC1ock11111111111111111111111111111111")], commitment);
    if (rows.slice(0, 2).some((r) => !r?.owner.equals(program)) || !rows[2]) return false;
    return mimirConverterReusable({ data: Uint8Array.from(rows[0]!.data), config: Uint8Array.from(rows[1]!.data), snapshot: address(snapshot.toBase58()),
      feedConfig: address(feedConfig.toBase58()), clockSlot: Buffer.from(rows[2].data).readBigUInt64LE(0), componentLimit,
      minSlots: args.converterReuseMinSlots ?? 16 });
  }

  async function classic(feedConfig: Address): Promise<MimirRefreshGroup> {
    const { feedId, check, ageLimits } = await classicCheck(feedConfig);
    const { snapshotSource, ...publish } = await classicUnit(feedId);
    return { updates: [], publish, check: { ...check, ...(snapshotSource !== undefined ? { expectedSnapshotSource: snapshotSource, expectedCapModelVersion: snapshotSource === 6 ? 0 : 2 } : {}) }, ageLimits };
  }

  async function composite(compositeConfig: Address): Promise<MimirRefreshGroup> {
    const { cfg, cid, csnap, check, ageLimits } = await compositeCheck(compositeConfig);
    const prev = new DataView((await read(csnap)).buffer).getBigUint64(96, true);
    const adminKey = pda("admin_config", [1, 0]);
    const admin = decodeAdminConfigHeader(await read(adminKey));
    const components = await Promise.all(cfg.components.map(async (c) => {
      const feedId = Uint8Array.from(c.feedId);
      const sc = new PublicKey(c.sourceConfig); const d = await read(sc); const index = d[48]!;
      const point = decodeMimirBetaLiveSource(d).temporalMode === "current-point";
      const planned = !point && decodeSourceConfigHeader(d).adapterType === 2 ? await classicUnit(feedId) : undefined;
      const bounded = mimirBoundedComponentUnit(planned);
      const unit = bounded ? (({ snapshotSource: _, ...u }) => u)(planned!) : await (async () => {
        const instructions = await buildMimirExistingSourceSpotRefreshInstructions({ connection, profile, payer, commitment, feedId, sourceIndex: index });
        return { instructions, computeUnitBound: instructions.length * MIMIR_CURRENT_POINT_COMPUTE_UNITS.perSource };
      })();
      return { sourceConfig: address(sc.toBase58()),
        input: address((bounded ? pda("feed_snapshot", c.feedId) : pda("source_ring", c.feedId, [index], [1, 0])).toBase58()), bounded, point, unit };
    }));
    const updates: MimirRefreshUnit[] = [];
    const pointUpdates: MimirBetaInstruction[] = [];
    const conversion = async () => {
      if (!cfg.solConversionSourceConfig.some((b) => b !== 0)) return undefined;
      const sc = new PublicKey(cfg.solConversionSourceConfig);
      const fid = (await read(sc)).slice(16, 48);
      const snapshot = pda("feed_snapshot", fid);
      const reusable = await converterReusable(pda("feed_config", fid), snapshot, cfg.maxComponentSnapshotAgeSlots);
      const alias = cfg.components.some((c, i) => components[i]!.bounded && Buffer.from(c.feedId).equals(Buffer.from(fid)));
      const converter = reusable || alias ? undefined : (({ snapshotSource: _, ...unit }) => unit)(await classicUnit(fid));
      return { solConversion: { sourceConfig: address(sc.toBase58()), snapshot: address(snapshot.toBase58()) }, converter };
    };
    const converted = await conversion();
    const ringWrites = (unit: MimirRefreshUnit) => unit.instructions.flatMap((ix) => ix.data[0] === 77 ? [ix.accounts[1]!.address] : []);
    const converterRings = new Set(converted?.converter ? ringWrites(converted.converter) : []);
    if (converted?.converter && converterRings.size !== ringWrites(converted.converter).length) throw new Error("MimirAmbiguousRingWriters");
    let pointConverter = false;
    const componentUnits = components.map((c) => c.unit);
    for (const [i, unit] of componentUnits.entries()) {
      const rings = ringWrites(unit);
      const shared = rings.filter((ring) => converterRings.has(ring)).length;
      if (shared) {
        if (shared !== rings.length || rings.length !== unit.instructions.length || ![60, 82, 83].includes(converted!.converter!.instructions.at(-1)?.data[0] ?? -1)) {
          throw new Error("MimirAmbiguousRingWriters");
        }
        pointConverter ||= components[i]!.point;
        continue;
      }
      if (components[i]!.point) pointUpdates.push(...unit.instructions); else if (unit.instructions.length) updates.push(unit);
    }
    const solConversion = converted?.solConversion;
    const pointCu = pointUpdates.length * MIMIR_CURRENT_POINT_COMPUTE_UNITS.perSource +
      (converted?.converter && pointConverter ? converted.converter.computeUnitBound ?? 0 : 0);
    if (converted?.converter && pointConverter) pointUpdates.push(...converted.converter.instructions);
    else if (converted?.converter) updates.push(converted.converter);
    const root = buildMimirBetaCompositeSnapshotV1Instruction({ programId: address(program.toBase58()), payer: args.payer,
      compositeSnapshot: address(csnap.toBase58()), compositeConfig, registry: address(pda("mimir_registry", [0, 0]).toBase58()),
      adminConfig: address(adminKey.toBase58()), feeVault: address(pda("feed_fee_vault", cid).toBase58()),
      treasury: address(new PublicKey(admin.feeTreasury).toBase58()), components: components.map(({ input, sourceConfig }) => ({ input, sourceConfig })), compositeFeedId: cid,
      expectedConfigRevision: cfg.configRevision, previousSnapshotRevision: prev, nextSnapshotRevision: prev + 1n,
      maxRefreshFeeLamports: admin.compositeRefreshFeeLamports, ...(solConversion ? { solConversion } : {}),
      currentPointComponents: components.some((c) => c.point) });
    return { updates, publish: { instructions: [...pointUpdates, root],
      computeUnitBound: MIMIR_COMPOSITE_SNAPSHOT_COMPUTE_UNITS + pointCu }, check, ageLimits };
  }

  return { classic, composite, classicCheck, compositeCheck, classicUnit };
  };
  const session = (target: MimirRefreshTarget, reuse?: MimirPlanningReuse) => forConnection(mimirPlanSession(args.connection,
    { programId: program, commitment, key: target.kind === "classic" ? `classic:${target.feedConfig}` : `composite:${target.compositeConfig}`, ...reuse }));

  return Object.assign((target: MimirRefreshTarget, reuse?: MimirPlanningReuse) => {
    const s = session(target, reuse);
    return target.kind === "classic" ? s.classic(target.feedConfig) : s.composite(target.compositeConfig);
  }, {
    warmingRecovery: mimirRefreshWarmingRecovery,
    classicPublication: (feedId: Uint8Array) => forConnection(mimirPlanSession(args.connection, { programId: program, commitment,
      key: `classic-unit:${Buffer.from(feedId).toString("hex")}` })).classicUnit(feedId),
    publication: async (target: MimirRefreshTarget) => {
      const s = session(target);
      const { check, ageLimits, expected } = target.kind === "classic" ? await s.classicCheck(target.feedConfig) : await s.compositeCheck(target.compositeConfig);
      return { check, ageLimits, expected };
    } });
}

/** Tag-83 frontier wire kinds of a mixed-bounded plan: execution-native rows carry `0x80 | kind`. */
export function classicFrontierWireKinds(mb: { sourceKinds: readonly number[]; executionNativeTail?: readonly { sourceIndex: number }[] }): number[] {
  return mb.sourceKinds.map((kind, index) => mb.executionNativeTail?.some((row) => row.sourceIndex === index) ? 0x80 | kind : kind);
}
