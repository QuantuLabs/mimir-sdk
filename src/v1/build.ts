import type { Address } from "@solana/kit";
import { addressBytes, concatBytes, utf8 } from "../beta/bytes.js";
import { betaError } from "../beta/errors.js";
import { getProgramDerivedAddressCached } from "../beta/pdaMemo.js";
import type { MimirBetaInstruction, MimirBetaInstructionAccount } from "../beta/types.js";
import { deriveMimirBetaClassicFeedId, deriveMimirBetaCompositeFeedId } from "../beta/abi.js";
import { encodeMimirFusedClassicData, type MimirFusedClassicRequest } from "../beta/classicExecution.js";
import { encodeMimirFusedRefreshData, MIMIR_INSTRUCTIONS_SYSVAR_ID, type MimirFusedRefreshRequest } from "../beta/compositeExecution.js";
import { MIMIR_BETA_SYSTEM_PROGRAM_ID } from "../beta/deployment.js";

/** V1 mainnet program id (public); builders take the id from config. */
export const MIMIR_V1_MAINNET_PROGRAM_ID = "hMuPDstPQEb5uaYc6d5N18Rz4srL1Bewc5fYibMimiR" as Address;
export const MIMIR_V1_SPL_TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as Address;
export const MIMIR_V1_ATA_PROGRAM_ID = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL" as Address;
export const MIMIR_V1_MPL_CORE_PROGRAM_ID = "CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d" as Address;

export const MIMIR_V1_TAG = Object.freeze({
  CLAIM_REFRESH_FEES: 63, REFRESH_FUSED_COMPOSITE: 87, REFRESH_FUSED_CLASSIC: 89, RECLAIM_EXCESS_RENT: 91,
  CREATE_CLASSIC: 93, GROW_CONSTRUCTING: 94, CREATE_COMPOSITE: 95, TRANSFER_FEED: 96, NOTICE_CLOSE: 97, CANCEL_CLOSE: 98,
  CLEAR_RESCUED_NOTICE: 99, CLOSE_FEED: 100, CLOSE_COMPOSITE: 101, RENOUNCE_CLOSE_POWER: 102, INIT_GENERATION_COUNTER: 103,
} as const);
export const MIMIR_V1_WIRE_VERSION = 1;
export const MIMIR_V1_CREATE_MODE = Object.freeze({ SINGLE: 0, BEGIN: 1, SEAL: 2 } as const);
export type MimirV1CreateMode = typeof MIMIR_V1_CREATE_MODE[keyof typeof MIMIR_V1_CREATE_MODE];
/** Largest account one ix can create or grow by (MAX_PERMITTED_DATA_INCREASE). */
export const MIMIR_V1_MAX_CREATE_LEN = 10_240;

export const MIMIR_V1_FEED_IMAGE_LEN = 325;
export const MIMIR_V1_PLAN_IMAGE_LEN = 320;
export const MIMIR_V1_DESCRIPTOR_LEN = 16;
export const MIMIR_V1_SOURCE_IMAGE_LEN = 384;
const CLASSIC_ROWS_START = 1_558;
const SOURCE_ROW_LEN = 944;
const CONVERTER_FIXED_LEN = 1_797;

const SEED = Object.freeze({
  feed: utf8("feed_snapshot"), composite: utf8("composite_snapshot"), ticker: utf8("ticker"), generation: utf8("generation"),
  identity: utf8("identity_claim"), admin: utf8("admin_config"), registry: utf8("mimir_registry"), treasury: utf8("protocol_treasury"),
  sourceConfig: utf8("source_config"),
});
const u16le = (v: number) => Uint8Array.of(v & 0xff, v >> 8);
const u32le = (v: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, true); return b; };
const u64le = (v: bigint) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, v, true); return b; };
const w = (address: Address, isSigner = false): MimirBetaInstructionAccount => ({ address, isSigner, isWritable: true });
const r = (address: Address, isSigner = false): MimirBetaInstructionAccount => ({ address, isSigner, isWritable: false });
const ix = (programId: Address, accounts: MimirBetaInstructionAccount[], data: Uint8Array): MimirBetaInstruction =>
  ({ programAddress: programId, accounts, data });

// ---- PDAs (docs/LAYOUT_V1_CLASSIC.md §2.1) ----
type Pda = Promise<readonly [Address, number]>;
const pda = (programId: Address, ...seeds: Uint8Array[]): Pda => getProgramDerivedAddressCached(programId, seeds);
export const findMimirV1ClassicFeedPda = (programId: Address, feedId: Address): Pda => pda(programId, SEED.feed, addressBytes(feedId));
export const findMimirV1CompositePda = (programId: Address, feedId: Address): Pda => pda(programId, SEED.composite, addressBytes(feedId));
export function findMimirV1TickerClaimPda(programId: Address, ticker: string): Pda {
  if (!/^[A-Z0-9]{1,12}$/.test(ticker)) betaError("INVALID_ARGUMENT", "V1 ticker must be 1-12 uppercase ASCII");
  return pda(programId, SEED.ticker, utf8(ticker));
}
export const findMimirV1GenerationCounterPda = (programId: Address): Pda => pda(programId, SEED.generation);
export const findMimirV1IdentityClaimPda = (programId: Address, asset: Address): Pda => pda(programId, SEED.identity, addressBytes(asset));
export const findMimirV1AdminConfigPda = (programId: Address): Pda => pda(programId, SEED.admin, u16le(1));
export const findMimirV1RegistryPda = (programId: Address): Pda => pda(programId, SEED.registry, u16le(0));
export const findMimirV1TreasuryPda = (programId: Address): Pda => pda(programId, SEED.treasury, u16le(1));
/** R-08 address rule: the canonical would-be SourceConfig PDA, never materialised. */
export const findMimirV1SourceConfigAddress = (programId: Address, feedId: Address, index: number): Pda =>
  pda(programId, SEED.sourceConfig, addressBytes(feedId), Uint8Array.of(index));
export const findMimirV1AssociatedTokenAddress = (owner: Address, mint: Address): Pda =>
  pda(MIMIR_V1_ATA_PROGRAM_ID, addressBytes(owner), addressBytes(MIMIR_V1_SPL_TOKEN_PROGRAM_ID), addressBytes(mint));

/** CORE feed_id (S-6): v1 mint-pair rule; variant 0 is admin-only on chain. */
export const deriveMimirV1ClassicFeedId = deriveMimirBetaClassicFeedId;
/** Composite feed_id: v1 rule over the R-08 SourceConfig addresses under the V1 program id. */
export const deriveMimirV1CompositeFeedId = deriveMimirBetaCompositeFeedId;

// ---- Classic exact length (LAYOUT_V1_CLASSIC §1, §1.4) ----
/** Membership + module bytes a row adds after `rows_end`, from its 16-B descriptor. */
function rowTailLen(descriptor: Uint8Array): number {
  if (descriptor.length !== MIMIR_V1_DESCRIPTOR_LEN) betaError("INVALID_ARGUMENT", "V1 descriptor must be 16 bytes");
  const derived = (descriptor[15]! & 2) !== 0;
  return (derived ? 4 : 4 + 65 * descriptor[14]!) + (descriptor[8]! | descriptor[9]! << 8);
}

export function mimirV1ClassicExactLen(primaryDescriptors: readonly Uint8Array[], converterDescriptors: readonly Uint8Array[] = []): number {
  const n = primaryDescriptors.length; const s = converterDescriptors.length;
  if (n < 1 || n > 5 || s > 5) betaError("INVALID_ARGUMENT", "V1 Classic needs 1-5 primary and 0-5 converter rows");
  const rowsEnd = CLASSIC_ROWS_START + SOURCE_ROW_LEN * n + (s === 0 ? 0 : CONVERTER_FIXED_LEN + SOURCE_ROW_LEN * s);
  return [...primaryDescriptors, ...converterDescriptors].reduce((len, d) => len + rowTailLen(d), rowsEnd);
}

// ---- 93 CREATE_CLASSIC / 94 GROW_CONSTRUCTING (SPEC §4.3) ----
export interface MimirV1ClassicDefinition {
  readonly feedImage: Uint8Array;
  readonly planImage: Uint8Array;
  readonly rows: readonly Readonly<{ descriptor: Uint8Array; sourceImage: Uint8Array }>[];
}

export interface MimirV1CreateClassicHead {
  readonly n: number; readonly s: number;
  readonly feedBump: number; readonly tickerBump: number; readonly counterBump: number;
  readonly colaAmountRaw: bigint;
}

function classicHead(mode: MimirV1CreateMode, h: MimirV1CreateClassicHead): Uint8Array {
  const byte = (v: number, max: number, label: string) => {
    if (!Number.isInteger(v) || v < 0 || v > max) betaError("INVALID_ARGUMENT", `V1 CREATE_CLASSIC ${label} out of range`);
    return v;
  };
  if (h.colaAmountRaw <= 0n || h.colaAmountRaw >= 1n << 64n) betaError("INVALID_ARGUMENT", "V1 COLA amount out of range");
  return concatBytes(Uint8Array.of(MIMIR_V1_TAG.CREATE_CLASSIC, MIMIR_V1_WIRE_VERSION, mode, byte(h.n, 5, "n"), byte(h.s, 5, "s"),
    byte(h.feedBump, 255, "feed bump"), byte(h.tickerBump, 255, "ticker bump"), byte(h.counterBump, 255, "counter bump")), u64le(h.colaAmountRaw));
}

export function encodeMimirV1CreateClassicData(mode: typeof MIMIR_V1_CREATE_MODE.SINGLE | typeof MIMIR_V1_CREATE_MODE.SEAL,
  head: MimirV1CreateClassicHead, def: MimirV1ClassicDefinition): Uint8Array {
  if (def.feedImage.length !== MIMIR_V1_FEED_IMAGE_LEN || def.planImage.length !== MIMIR_V1_PLAN_IMAGE_LEN ||
      def.rows.length !== head.n || def.rows.some((x) => x.descriptor.length !== MIMIR_V1_DESCRIPTOR_LEN || x.sourceImage.length !== MIMIR_V1_SOURCE_IMAGE_LEN)) {
    betaError("INVALID_ARGUMENT", "V1 Classic definition does not match the frozen wire");
  }
  return concatBytes(classicHead(mode, head), def.feedImage, def.planImage, ...def.rows.flatMap((x) => [x.descriptor, x.sourceImage]));
}

/** BEGIN: `[0..16]` head + target_len u32 + feed_id (the PDA seed the program signs with). */
export function encodeMimirV1CreateClassicBeginData(head: MimirV1CreateClassicHead, targetLen: number, feedId: Address): Uint8Array {
  if (!Number.isInteger(targetLen) || targetLen <= MIMIR_V1_MAX_CREATE_LEN || targetLen > 0xffff_ffff) betaError("INVALID_ARGUMENT", "V1 BEGIN target length must exceed 10,240");
  return concatBytes(classicHead(MIMIR_V1_CREATE_MODE.BEGIN, head), u32le(targetLen), addressBytes(feedId));
}

export function encodeMimirV1GrowData(newLen: number): Uint8Array {
  if (!Number.isInteger(newLen) || newLen <= MIMIR_V1_MAX_CREATE_LEN || newLen > 0xffff_ffff) betaError("INVALID_ARGUMENT", "V1 GROW length out of range");
  return concatBytes(Uint8Array.of(MIMIR_V1_TAG.GROW_CONSTRUCTING, MIMIR_V1_WIRE_VERSION), u32le(newLen));
}

export interface MimirV1CreateClassicAccounts {
  readonly programId: Address; readonly payer: Address; readonly feed: Address; readonly tickerClaim: Address;
  readonly generationCounter: Address; readonly adminConfig: Address; readonly registry: Address;
  readonly colaMint: Address; readonly payerColaAta: Address;
  /** Per primary source, its w vector accounts in definition order. */
  readonly sourceAccounts: readonly (readonly Address[])[];
  /** Required iff s ≥ 1. */
  readonly solFeed?: Address;
}

function classicCreateMetas(a: MimirV1CreateClassicAccounts, s: number, withSysvar: boolean): MimirBetaInstructionAccount[] {
  if ((s > 0) !== (a.solFeed !== undefined)) betaError("INVALID_ARGUMENT", "V1 SOL feed account is required iff s ≥ 1");
  return [w(a.payer, true), w(a.feed), w(a.tickerClaim), w(a.generationCounter), r(a.adminConfig), r(a.registry),
    w(a.colaMint), w(a.payerColaAta), r(MIMIR_V1_SPL_TOKEN_PROGRAM_ID), r(MIMIR_BETA_SYSTEM_PROGRAM_ID),
    ...a.sourceAccounts.flat().map((x) => r(x)), ...(a.solFeed ? [r(a.solFeed)] : []),
    ...(withSysvar ? [r(MIMIR_INSTRUCTIONS_SYSVAR_ID)] : [])];
}

export function buildMimirV1CreateClassicInstruction(a: MimirV1CreateClassicAccounts & Readonly<{
  mode: typeof MIMIR_V1_CREATE_MODE.SINGLE | typeof MIMIR_V1_CREATE_MODE.SEAL; head: MimirV1CreateClassicHead; definition: MimirV1ClassicDefinition;
}>): MimirBetaInstruction {
  if (a.sourceAccounts.length !== a.head.n) betaError("INVALID_ARGUMENT", "V1 source vectors must match n");
  return ix(a.programId, classicCreateMetas(a, a.head.s, a.mode !== MIMIR_V1_CREATE_MODE.SINGLE), encodeMimirV1CreateClassicData(a.mode, a.head, a.definition));
}

/** BEGIN: payer(s,w), feed(w), System, instructions sysvar. */
export function buildMimirV1CreateClassicBeginInstruction(a: Readonly<{
  programId: Address; payer: Address; feed: Address; head: MimirV1CreateClassicHead; targetLen: number; feedId: Address;
}>): MimirBetaInstruction {
  return ix(a.programId, [w(a.payer, true), w(a.feed), r(MIMIR_BETA_SYSTEM_PROGRAM_ID), r(MIMIR_INSTRUCTIONS_SYSVAR_ID)],
    encodeMimirV1CreateClassicBeginData(a.head, a.targetLen, a.feedId));
}

/** GROW: payer(s,w), feed or composite(w), System, instructions sysvar. */
export function buildMimirV1GrowInstruction(a: Readonly<{ programId: Address; payer: Address; target: Address; newLen: number }>): MimirBetaInstruction {
  return ix(a.programId, [w(a.payer, true), w(a.target), r(MIMIR_BETA_SYSTEM_PROGRAM_ID), r(MIMIR_INSTRUCTIONS_SYSVAR_ID)], encodeMimirV1GrowData(a.newLen));
}

// ---- 96-103, V1 63/91 (SPEC §4.2) ----
const tagOnly = (tag: number, ...rest: number[]) => Uint8Array.of(tag, MIMIR_V1_WIRE_VERSION, ...rest);

export function buildMimirV1TransferFeedInstruction(a: Readonly<{
  programId: Address; creator: Address; target: Address; identityClaim: Address; asset: Address;
  agent: Address; root: Address; collection: Address;
}>): MimirBetaInstruction {
  return ix(a.programId, [w(a.creator, true), w(a.target), w(a.identityClaim), r(a.asset), r(a.agent), r(a.root), r(a.collection),
    r(MIMIR_V1_MPL_CORE_PROGRAM_ID), r(MIMIR_BETA_SYSTEM_PROGRAM_ID)], tagOnly(MIMIR_V1_TAG.TRANSFER_FEED));
}

export const MIMIR_V1_NOTICE_KIND = Object.freeze({ DISCRETIONARY: 1, ABANDONED: 2 } as const);
export function buildMimirV1NoticeCloseInstruction(a: Readonly<{ programId: Address; admin: Address; adminConfig: Address; target: Address; kind: 1 | 2 }>): MimirBetaInstruction {
  if (a.kind !== 1 && a.kind !== 2) betaError("INVALID_ARGUMENT", "V1 notice kind must be 1 or 2");
  return ix(a.programId, [r(a.admin, true), r(a.adminConfig), w(a.target)], tagOnly(MIMIR_V1_TAG.NOTICE_CLOSE, a.kind));
}
export function buildMimirV1CancelCloseInstruction(a: Readonly<{ programId: Address; admin: Address; adminConfig: Address; target: Address }>): MimirBetaInstruction {
  return ix(a.programId, [r(a.admin, true), r(a.adminConfig), w(a.target)], tagOnly(MIMIR_V1_TAG.CANCEL_CLOSE));
}
export function buildMimirV1ClearRescuedNoticeInstruction(a: Readonly<{ programId: Address; target: Address }>): MimirBetaInstruction {
  return ix(a.programId, [w(a.target)], tagOnly(MIMIR_V1_TAG.CLEAR_RESCUED_NOTICE));
}
export function buildMimirV1CloseFeedInstruction(a: Readonly<{
  programId: Address; admin: Address; adminConfig: Address; feed: Address; tickerClaim: Address; creator: Address; identityClaim?: Address;
}>): MimirBetaInstruction {
  return ix(a.programId, [r(a.admin, true), r(a.adminConfig), w(a.feed), w(a.tickerClaim), w(a.creator),
    ...(a.identityClaim ? [w(a.identityClaim)] : [])], tagOnly(MIMIR_V1_TAG.CLOSE_FEED));
}
export function buildMimirV1CloseCompositeInstruction(a: Readonly<{
  programId: Address; admin: Address; adminConfig: Address; composite: Address; tickerClaim: Address; creator: Address;
  ownerDestination: Address; treasury: Address; identity?: Readonly<{ claim: Address; asset: Address }>;
}>): MimirBetaInstruction {
  return ix(a.programId, [r(a.admin, true), r(a.adminConfig), w(a.composite), w(a.tickerClaim), w(a.creator), w(a.ownerDestination), w(a.treasury),
    ...(a.identity ? [w(a.identity.claim), r(a.identity.asset)] : [])], tagOnly(MIMIR_V1_TAG.CLOSE_COMPOSITE));
}
export function buildMimirV1RenounceClosePowerInstruction(a: Readonly<{ programId: Address; admin: Address; adminConfig: Address }>): MimirBetaInstruction {
  return ix(a.programId, [r(a.admin, true), w(a.adminConfig)], tagOnly(MIMIR_V1_TAG.RENOUNCE_CLOSE_POWER));
}
export function buildMimirV1InitGenerationCounterInstruction(a: Readonly<{ programId: Address; admin: Address; adminConfig: Address; counter: Address; counterBump: number }>): MimirBetaInstruction {
  return ix(a.programId, [w(a.admin, true), r(a.adminConfig), w(a.counter), r(MIMIR_BETA_SYSTEM_PROGRAM_ID)],
    tagOnly(MIMIR_V1_TAG.INIT_GENERATION_COUNTER, a.counterBump));
}
/** V1 tag63: payout fixed to the live resolved owner (or the treasury when OWNERLESS). */
export function buildMimirV1ClaimRefreshFeesInstruction(a: Readonly<{
  programId: Address; composite: Address; destination: Address; asset?: Address; treasury?: Address; maxLamports: bigint;
}>): MimirBetaInstruction {
  if (a.maxLamports <= 0n || a.maxLamports >= 1n << 64n) betaError("INVALID_ARGUMENT", "V1 claim amount out of range");
  return ix(a.programId, [w(a.composite), w(a.destination), ...(a.asset ? [r(a.asset)] : []), ...(a.treasury ? [w(a.treasury)] : [])],
    concatBytes(tagOnly(MIMIR_V1_TAG.CLAIM_REFRESH_FEES), u64le(a.maxLamports)));
}
export function buildMimirV1ReclaimExcessRentInstruction(a: Readonly<{ programId: Address; target: Address; creator: Address }>): MimirBetaInstruction {
  return ix(a.programId, [w(a.target), w(a.creator)], tagOnly(MIMIR_V1_TAG.RECLAIM_EXCESS_RENT));
}

// ---- tag89 / tag87 refresh metas on the V1 accounts (SPEC §4.4; data as 9bea223) ----
/** tag89: feed(w) = meta 0, registry, per-source vectors, instructions sysvar when a descriptor needs it. */
export function buildMimirV1FusedClassicRefreshInstruction(a: Readonly<{
  programId: Address; feed: Address; registry: Address; sourceAccounts: readonly (readonly Address[])[];
  requiresInstructionsSysvar: boolean; request: MimirFusedClassicRequest;
}>): MimirBetaInstruction {
  if (a.sourceAccounts.length !== a.request.componentCount + a.request.converterSourceCount) betaError("INVALID_ARGUMENT", "V1 tag89 vector count");
  if (a.sourceAccounts.flat().includes(a.feed)) betaError("INVALID_ARGUMENT", "V1 tag89 writable alias");
  return ix(a.programId, [w(a.feed), r(a.registry), ...a.sourceAccounts.flat().map((x) => r(x)),
    ...(a.requiresInstructionsSysvar ? [r(MIMIR_INSTRUCTIONS_SYSVAR_ID)] : [])], encodeMimirFusedClassicData(a.request));
}

/** tag87: payer(s,w), composite(w) = meta 1, registry, admin_config, treasury(w), System, N×w (+s), instructions sysvar when needed. */
export function buildMimirV1FusedCompositeRefreshInstruction(a: Readonly<{
  programId: Address; payer: Address; composite: Address; registry: Address; adminConfig: Address; treasury: Address;
  componentAccounts: readonly (readonly Address[])[]; converterAccounts: readonly (readonly Address[])[];
  requiresInstructionsSysvar: boolean; request: MimirFusedRefreshRequest;
}>): MimirBetaInstruction {
  const externals = [...a.componentAccounts, ...a.converterAccounts].flat();
  if (a.componentAccounts.length !== a.request.componentSourceConfigRevisions.length ||
      a.converterAccounts.length !== a.request.converterRingNewestSlots.length) betaError("INVALID_ARGUMENT", "V1 tag87 vector count");
  if (new Set([a.payer, a.composite, a.treasury]).size !== 3 || externals.some((x) => x === a.composite || x === a.treasury)) {
    betaError("INVALID_ARGUMENT", "V1 tag87 writable alias");
  }
  return ix(a.programId, [w(a.payer, true), w(a.composite), r(a.registry), r(a.adminConfig), w(a.treasury), r(MIMIR_BETA_SYSTEM_PROGRAM_ID),
    ...externals.map((x) => r(x)), ...(a.requiresInstructionsSysvar ? [r(MIMIR_INSTRUCTIONS_SYSVAR_ID)] : [])], encodeMimirFusedRefreshData(a.request));
}
