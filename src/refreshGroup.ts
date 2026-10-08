import { ComputeBudgetProgram, PublicKey, SYSVAR_CLOCK_PUBKEY, TransactionInstruction, type Connection } from "@solana/web3.js";
import { address, type Address } from "@solana/kit";
import { decodeAdminConfigHeader, decodeCompositeFeedConfigHeader } from "./codec.js";
import type { MimirProgramProfile } from "./constants.js";
import { findProgramAddressCached } from "./pda.js";
import { mimirPlanSession, type MimirPlanningReuse } from "./planSession.js";
import { decodeSourceConfigHeader } from "./internal/nativeMonoRefreshCore.js";
import { buildMimirExistingFeedLiveRefreshEnvelope, buildMimirExistingSourceSpotRefreshInstructions, getMimirWarmingRecovery,
  MimirMixedBoundedWarmingError } from "./liveRefresh.js";
import { decodeMimirBetaLiveFeed, decodeMimirBetaLivePlan, decodeMimirBetaLiveSource } from "./beta/liveAbi.js";
import { assertMimirAbi1Capable, type MimirAbi1Capability } from "./beta/abi1Release.js";
import { buildMimirFusedCompositeRefreshInstruction, buildMimirInitFusedCompositeClosure, decodeMimirCompositeExecution, mimirCompositeExecutionLayout,
  mimirCompositeSampledReadiness, mimirFusedExternalsFromTag77, mimirFusedRecipeNeedsWarmup, mimirFusedRowFromTag77 } from "./beta/compositeExecution.js";
import { type MimirCompositeInitializer, type MimirRefreshGroup, type MimirRefreshGroupBuilder, type MimirRefreshTarget,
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

export interface CreateMimirRefreshGroupBuilderArgs {
  /** Verified ABI-1 capability; required off localnet for tag-87 producers and tag-88 initializers. */
  readonly abi1Capability?: MimirAbi1Capability;
  readonly connection: Connection;
  readonly profile: MimirProgramProfile;
  readonly payer: Address;
  readonly commitment?: "confirmed" | "finalized";
}

/** Node refresh-group builder for `planMimirRefresh`: the existing-feed live refresh envelope for classics, one tag-87 unit for composites. */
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

  async function classic(feedConfig: Address): Promise<MimirRefreshGroup> {
    const { feedId, check, ageLimits } = await classicCheck(feedConfig);
    const { snapshotSource, ...publish } = await classicUnit(feedId);
    return { updates: [], publish, check: { ...check, ...(snapshotSource !== undefined ? { expectedSnapshotSource: snapshotSource, expectedCapModelVersion: snapshotSource === 6 ? 0 : 2 } : {}) }, ageLimits };
  }

  /** One indivisible tag-87 producer over the active execution PDA; its CU comes from simulation, never inferred. */
  async function composite(compositeConfig: Address): Promise<MimirRefreshGroup> {
    const { cfg, cid, csnap, check, ageLimits } = await compositeCheck(compositeConfig);
    const execution = pda("composite_execution", cid);
    const executionData = await read(execution);
    const state = decodeMimirCompositeExecution(executionData);
    if (!state.active || !Buffer.from(state.compositeFeedId).equals(Buffer.from(cid)) || state.cfc !== compositeConfig ||
        state.cfcRevision !== cfg.configRevision || state.componentCount !== cfg.components.length ||
        !!state.converter !== cfg.solConversionSourceConfig.some((b) => b !== 0)) {
      throw new Error("CompositeExecutionNotReady");
    }
    const cspInfo = await connection.getAccountInfo(csnap, commitment);
    const prev = cspInfo && cspInfo.owner.equals(program) ? Buffer.from(cspInfo.data).readBigUInt64LE(96) : 0n;
    const adminKey = pda("admin_config", [1, 0]);
    const admin = decodeAdminConfigHeader(await read(adminKey));
    const width = (externals: readonly Address[], expected: number) => {
      if (externals.length !== expected) throw new Error("CompositeExecutionDefinitionMismatch");
      return externals;
    };
    const componentExternals = await Promise.all(cfg.components.map(async (c, i) => {
      const source = decodeMimirBetaLiveSource(await read(new PublicKey(c.sourceConfig)));
      const [ix] = await buildMimirExistingSourceSpotRefreshInstructions({ connection, profile, payer, commitment, feedId: Uint8Array.from(c.feedId), sourceIndex: source.sourceIndex });
      return width(mimirFusedExternalsFromTag77(ix!, source.adapterType === 2).externals, state.components[i]!.descriptor.externalWidth);
    }));
    const converterExternals = !state.converter ? [] : await (async () => {
      const fid = (await read(new PublicKey(cfg.solConversionSourceConfig))).slice(16, 48);
      const rows = (await classicUnit(fid)).instructions.filter((ix) => ix.data[0] === 77).sort((a, b) => a.data[33]! - b.data[33]!);
      if (rows.length !== state.converter!.sources.length) throw new Error("CompositeExecutionDefinitionMismatch");
      return rows.map((ix, j) => width(mimirFusedExternalsFromTag77(ix).externals, state.converter!.sources[j]!.descriptor.externalWidth));
    })();
    assertMimirAbi1Capable({ cluster: profile.cluster, programId: address(program.toBase58()), capability: args.abi1Capability,
      recipes: [...state.components.map((c) => c.descriptor), ...(state.converter?.sources.map((c) => c.descriptor) ?? [])] });
    const tag87 = (next: bigint, fee: bigint) => buildMimirFusedCompositeRefreshInstruction({ programId: address(program.toBase58()), payer: args.payer,
      compositeSnapshot: address(csnap.toBase58()), compositeConfig, registry: address(pda("mimir_registry", [0, 0]).toBase58()),
      adminConfig: address(adminKey.toBase58()), feeVault: address(pda("feed_fee_vault", cid).toBase58()),
      treasury: address(new PublicKey(admin.feeTreasury).toBase58()), execution: address(execution.toBase58()), layout: state.layout,
      componentExternals, converterExternals, request: { compositeFeedId: cid, expectedConfigRevision: cfg.configRevision,
        previousSnapshotRevision: prev, nextSnapshotRevision: next, componentSourceConfigRevisions: state.components.map((c) => c.sourceConfigRevision),
        maxRefreshFeeLamports: fee, componentRingNewestSlots: state.components.map((c) => c.ringNewestSlot),
        converterRingNewestSlots: state.converter?.sources.map((c) => c.ringNewestSlot) ?? [] } });
    // A1 §5: mode-4 rows mature through permissionless sample-only tag 87 (r/r, fee 0); publish only once every one is ready.
    const clockUnixTs = state.layout.descriptors.some((d) => d.mode === 4) ? Buffer.from(await read(SYSVAR_CLOCK_PUBKEY)).readBigInt64LE(32) : 0n;
    const sampled = mimirCompositeSampledReadiness(executionData, state, clockUnixTs);
    if (sampled.some((row) => row.sampled.status !== "ready")) {
      const sample = tag87(prev, 0n);
      throw new MimirMixedBoundedWarmingError(cid, sampled.map((row) => ({ ...row, committedAnchorUnixTs: null, readyAtUnixTs: null })), [new TransactionInstruction({ programId: new PublicKey(sample.programAddress),
        data: Buffer.from(sample.data), keys: sample.accounts.map((m) => ({ pubkey: new PublicKey(m.address), isSigner: m.isSigner, isWritable: m.isWritable })) })],
        clockUnixTs);
    }
    return { updates: [], publish: { instructions: [tag87(prev + 1n, admin.compositeRefreshFeeLamports)] }, check, ageLimits,
      abi1Recipes: state.layout.descriptors };
  }

  /** Existing CFC cutover: the same complete tag-88 API as fresh creation; no migration mode, no lazy initialization. */
  async function compositeInitializer(compositeConfig: Address): Promise<MimirCompositeInitializer> {
    const { cfg, cid } = await compositeCheck(compositeConfig);
    const execution = pda("composite_execution", cid);
    if (await connection.getAccountInfo(execution, commitment)) throw new Error("CompositeExecutionAlreadyExists");
    const programId = address(program.toBase58());
    const row = async (ix: MimirBetaInstruction, role: "component" | "converter") => {
      const source = decodeMimirBetaLiveSource(await read(new PublicKey(ix.accounts[2]!.address)));
      return mimirFusedRowFromTag77({ programId, ix, role, adapterType: source.adapterType, adapterVersion: source.adapterVersion,
        currentPoint: source.temporalMode === "current-point",
        accountsBindingVersion: (await decodeMimirBetaLivePlan(await read(new PublicKey(ix.accounts[4]!.address)))).accountsBindingVersion });
    };
    const components = await Promise.all(cfg.components.map(async (c) => {
      const source = decodeMimirBetaLiveSource(await read(new PublicKey(c.sourceConfig)));
      const [ix] = await buildMimirExistingSourceSpotRefreshInstructions({ connection, profile, payer, commitment, feedId: Uint8Array.from(c.feedId), sourceIndex: source.sourceIndex });
      return row(ix!, "component");
    }));
    const converter = !cfg.solConversionSourceConfig.some((b) => b !== 0) ? [] : await (async () => {
      const fid = (await read(new PublicKey(cfg.solConversionSourceConfig))).slice(16, 48);
      const rows = (await classicUnit(fid)).instructions.filter((ix) => ix.data[0] === 77).sort((a, b) => a.data[33]! - b.data[33]!);
      if (rows[0]?.accounts[2]?.address !== new PublicKey(cfg.solConversionSourceConfig).toBase58()) throw new Error("CompositeExecutionDefinitionMismatch");
      return Promise.all(rows.map((ix) => row(ix, "converter")));
    })();
    const layout = mimirCompositeExecutionLayout(components.map((r) => r.recipe), converter.map((r) => r.recipe));
    assertMimirAbi1Capable({ cluster: profile.cluster, programId, capability: args.abi1Capability, recipes: [...components, ...converter].map((r) => r.recipe) });
    const instructions = buildMimirInitFusedCompositeClosure({ programId, payer: args.payer, execution: address(execution.toBase58()), compositeConfig,
      registry: address(pda("mimir_registry", [0, 0]).toBase58()), compositeFeedId: cid, layout,
      witnesses: [...components, ...converter].map((r) => r.witness),
      components: components.map(({ sourceConfig, feedConfig, sourcingPlan, externals }) => ({ sourceConfig, feedConfig, sourcingPlan, externals })),
      ...(converter.length ? { converter: { feedConfig: converter[0]!.feedConfig, sourcingPlan: converter[0]!.sourcingPlan,
        sources: converter.map(({ sourceConfig, externals }) => ({ sourceConfig, externals })) } } : {}) });
    return { instructions, execution: address(execution.toBase58()), exactLength: layout.exactLength, growCount: layout.growCount,
      temporalWarmupRequired: [...components, ...converter].some((r) => mimirFusedRecipeNeedsWarmup(r.recipe)) };
  }

  return { classic, composite, classicCheck, compositeCheck, classicUnit, compositeInitializer };
  };
  const session = (target: MimirRefreshTarget, reuse?: MimirPlanningReuse) => forConnection(mimirPlanSession(args.connection,
    { programId: program, commitment, key: target.kind === "classic" ? `classic:${target.feedConfig}` : `composite:${target.compositeConfig}`, ...reuse }));

  return Object.assign((target: MimirRefreshTarget, reuse?: MimirPlanningReuse) => {
    const s = session(target, reuse);
    return target.kind === "classic" ? s.classic(target.feedConfig) : s.composite(target.compositeConfig);
  }, {
    warmingRecovery: mimirRefreshWarmingRecovery,
    compositeInitializer: (compositeConfig: Address) => forConnection(mimirPlanSession(args.connection, { programId: program, commitment,
      key: `composite-init:${compositeConfig}` })).compositeInitializer(compositeConfig),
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
