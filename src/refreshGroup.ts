import { ComputeBudgetProgram, PublicKey, type Connection, type TransactionInstruction } from "@solana/web3.js";
import { address, type Address } from "@solana/kit";
import { decodeAdminConfigHeader, decodeCompositeFeedConfigHeader } from "./codec.js";
import type { MimirProgramProfile } from "./constants.js";
import { decodeSourceConfigHeader } from "./internal/nativeMonoRefreshCore.js";
import { buildMimirExistingFeedLiveRefreshEnvelope } from "./liveRefresh.js";
import { buildMimirBetaCompositeSnapshotV1Instruction, decodeMimirBetaLiveSource } from "./beta/liveAbi.js";
import type { MimirRefreshGroup, MimirRefreshGroupBuilder, MimirRefreshTarget } from "./beta/refreshPlanner.js";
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
    if (single === 0 || single === 1 || single === 3) return undefined;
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
    const present = rows.slice(1, 6).flatMap((s, index) => s ? [{ s, index }] : []);
    return selectMimirClassicProofRequirement({
      snapshotRevision: new DataView(snap.buffer).getBigUint64(96, true), snapshotSource: snap[107]!,
      adapters: present.map(({ s }) => decodeSourceConfigHeader(Uint8Array.from(s.data)).adapterType),
      ringFlags: present.map(({ index }) => { const r = rows[7 + index]?.data; return r && r.length > 369 && r[48] === index ? r[369] : undefined; }),
      cpmmQuiet: !!rows[6]?.data.length,
    });
  }

  async function classicInstructions(feedId: Uint8Array): Promise<MimirBetaInstruction[]> {
    const pr = await proofRequirement(feedId);
    const envelope = await buildMimirExistingFeedLiveRefreshEnvelope({ connection, profile, payer, commitment,
      feeds: [{ feedId, ...(pr ? { proofRequirement: pr } : {}), ...(pr === "damm-onlyb-interval-v1" ? { strongOnlyB: true } : {}) }] });
    return envelope.plans[0]!.instructions.filter((ix) => ix.programId.toBase58() !== COMPUTE_BUDGET).map(betaInstruction);
  }

  async function classic(feedConfig: Address): Promise<MimirRefreshGroup> {
    const feedId = (await read(new PublicKey(feedConfig))).slice(16, 48);
    if (!pda("feed_config", feedId).equals(new PublicKey(feedConfig))) throw new Error("MimirFeedConfigMismatch");
    const ixs = await classicInstructions(feedId);
    return { updates: ixs.slice(0, -1).map((ix) => [ix]), publish: ixs.slice(-1), check: {
      account: address(pda("feed_snapshot", feedId).toBase58()), kind: "classic-snapshot", slotOffset: 116, revisionOffset: 96,
      statusOffset: 104, expectedStatus: 0, capModelVersionOffset: 420, expectedCapModelVersion: 2, alsoRead: [feedConfig] } };
  }

  async function composite(compositeConfig: Address): Promise<MimirRefreshGroup> {
    const cfg = decodeCompositeFeedConfigHeader(await read(new PublicKey(compositeConfig)));
    const cid = Uint8Array.from(cfg.compositeFeedId);
    const csnap = pda("composite_snapshot", cid);
    const prev = new DataView((await read(csnap)).buffer).getBigUint64(96, true);
    const adminKey = pda("admin_config", [1, 0]);
    const admin = decodeAdminConfigHeader(await read(adminKey));
    const updates: MimirBetaInstruction[][] = [];
    for (const c of cfg.components) {
      updates.push((await classicInstructions(Uint8Array.from(c.feedId))).filter((ix) => ix.data[0] === 77));
    }
    let solConversion: { sourceConfig: Address; snapshot: Address } | undefined;
    if (cfg.solConversionSourceConfig.some((b) => b !== 0)) {
      const sc = new PublicKey(cfg.solConversionSourceConfig);
      const fid = (await read(sc)).slice(16, 48);
      solConversion = { sourceConfig: address(sc.toBase58()), snapshot: address(pda("feed_snapshot", fid).toBase58()) };
      updates.push(await classicInstructions(fid));
    }
    const components = await Promise.all(cfg.components.map(async (c) => {
      const sc = new PublicKey(c.sourceConfig); const d = await read(sc);
      return { sourceConfig: address(sc.toBase58()), sourceRing: address(pda("source_ring", c.feedId, [d[48]!], [1, 0]).toBase58()),
        point: decodeMimirBetaLiveSource(d).temporalMode === "current-point" };
    }));
    const root = buildMimirBetaCompositeSnapshotV1Instruction({ programId: address(program.toBase58()), payer: args.payer,
      compositeSnapshot: address(csnap.toBase58()), compositeConfig, registry: address(pda("mimir_registry", [0, 0]).toBase58()),
      adminConfig: address(adminKey.toBase58()), feeVault: address(pda("feed_fee_vault", cid).toBase58()),
      treasury: address(new PublicKey(admin.feeTreasury).toBase58()), components, compositeFeedId: cid,
      expectedConfigRevision: cfg.configRevision, previousSnapshotRevision: prev, nextSnapshotRevision: prev + 1n,
      maxRefreshFeeLamports: admin.compositeRefreshFeeLamports, ...(solConversion ? { solConversion } : {}),
      currentPointComponents: components.some((c) => c.point) });
    return { updates: updates.filter((u) => u.length), publish: [root], check: {
      account: address(csnap.toBase58()), kind: "composite-csp", slotOffset: 112, revisionOffset: 96, statusOffset: 104,
      expectedStatus: 0, alsoRead: [compositeConfig] } };
  }

  return (target: MimirRefreshTarget) => target.kind === "classic" ? classic(target.feedConfig) : composite(target.compositeConfig);
}
