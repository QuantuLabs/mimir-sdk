import { Buffer } from "buffer";
import { PublicKey } from "./public-key.js";
import type {
  MimirShadowAccount,
  MimirShadowCoherentSnapshot,
  MimirShadowReadPlan,
  MimirShadowSource,
  MimirShadowSourceSet,
  MimirShadowSourceSetInput,
} from "../types.js";
import { readPlanHashFor, sourceSetIdFor } from "./hash.js";
import type { AccountRead, MainnetPoolFamily, ObserverSource } from "./observe.js";

const CLOCK = "SysvarC1ock11111111111111111111111111111111";
const SYSVAR_OWNER = "Sysvar1111111111111111111111111111111111111";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const U64_MAX = (1n << 64n) - 1n;
const MIMIR_MAINNET_PROGRAM_ID = "TYo5SEVfHyFzpjsbFVzNFKTnmLdBvdYjLxmnv32iQ9r";
const MAINNET_PROGRAM_BY_FAMILY: Readonly<Record<MimirShadowSource["family"], string>> = Object.freeze({
  "orca-whirlpool": "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc",
  "raydium-clmm": "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK",
  "raydium-cpmm": "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C",
  "meteora-dlmm": "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo",
  "meteora-damm-v2": "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG",
  pumpswap: "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA",
  "raydium-amm-v4": "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8",
});
const FAMILY: Record<MimirShadowSource["family"], MainnetPoolFamily> = {
  "orca-whirlpool": "orca_whirlpool",
  "raydium-clmm": "raydium_clmm",
  "raydium-cpmm": "raydium_cpmm",
  "meteora-dlmm": "meteora_dlmm",
  "meteora-damm-v2": "meteora_damm_v2",
  pumpswap: "pumpswap",
  "raydium-amm-v4": "raydium_amm_v4",
};
const ADAPTER_BY_FAMILY: Record<MimirShadowSource["family"], MimirShadowSource["adapterType"]> = {
  "orca-whirlpool": 0,
  "raydium-clmm": 1,
  "raydium-cpmm": 2,
  "meteora-dlmm": 3,
  "raydium-amm-v4": 4,
  pumpswap: 6,
  "meteora-damm-v2": 7,
};

export interface DecodedControls {
  feedId: Uint8Array;
  baseDecimals: number;
  quoteDecimals: number;
  riskTier: number;
  maxSourceAgeSlots: number;
  planData: Uint8Array;
  planId: number;
  planVersion: number;
  clockSlot: bigint;
  clockUnixTimestamp: bigint;
}

export interface ValidatedCalculationInput {
  sourceSet: MimirShadowSourceSet;
  snapshot: MimirShadowCoherentSnapshot;
  accountsByAddress: Map<string, MimirShadowAccount>;
  reads: Map<string, AccountRead>;
  controls: DecodedControls;
  sources: ObserverSource[];
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) if (left[index] !== right[index]) return false;
  return true;
}

function key(value: string): PublicKey {
  const parsed = new PublicKey(value);
  if (parsed.toBase58() !== value || parsed.toBytes().length !== 32) throw new Error("NONCANONICAL_PUBLIC_KEY");
  return parsed;
}

function hex64(value: string): string {
  if (!/^[0-9a-f]{64}$/.test(value)) throw new Error("NONCANONICAL_HASH");
  return value;
}

function exactPlan(sourceSetId: string, plan: MimirShadowReadPlan): void {
  if (plan.schema !== "mimir-shadow-read-plan-v1" || plan.addresses.length === 0 || plan.addresses.length > 46) {
    throw new Error("INVALID_READ_PLAN");
  }
  const seen = new Set<string>();
  for (const address of plan.addresses) {
    key(address);
    if (seen.has(address)) throw new Error("DUPLICATE_READ_ADDRESS");
    seen.add(address);
  }
  const roles = new Set<string>();
  const covered = new Set<string>();
  for (const role of plan.roles) {
    key(role.address);
    if (!seen.has(role.address) || typeof role.role !== "string" || role.role.length === 0) {
      throw new Error("INVALID_READ_PLAN_ROLE");
    }
    if (role.sourceIndex != null && (!Number.isInteger(role.sourceIndex) || role.sourceIndex < 0 || role.sourceIndex > 63)) {
      throw new Error("INVALID_READ_PLAN_ROLE");
    }
    const tuple = JSON.stringify([role.address, role.role, role.sourceIndex]);
    if (roles.has(tuple)) throw new Error("DUPLICATE_READ_ROLE");
    roles.add(tuple);
    covered.add(role.address);
  }
  if (plan.addresses.some((address) => !covered.has(address))) throw new Error("INVALID_READ_PLAN_ROLE");
  if (hex64(plan.planHash) !== readPlanHashFor(sourceSetId, plan)) throw new Error("READ_PLAN_HASH_MISMATCH");
}

function validateSourceSet(sourceSet: MimirShadowSourceSet): void {
  if (sourceSet.schema !== "mimir-shadow-source-set-v1") throw new Error("INVALID_SCHEMA");
  if (sourceSet.sources.length < 1 || sourceSet.sources.length > 5 || !Number.isInteger(sourceSet.requiredSourceCount) || sourceSet.requiredSourceCount < 1 || sourceSet.requiredSourceCount > sourceSet.sources.length) throw new Error("INVALID_SOURCE_COUNT");
  if (sourceSet.mimirProgramId !== MIMIR_MAINNET_PROGRAM_ID) throw new Error("UNSUPPORTED_MIMIR_PROGRAM_ID");
  if (sourceSet.sources.some((source) => source.programId !== MAINNET_PROGRAM_BY_FAMILY[source.family])) throw new Error("UNSUPPORTED_SOURCE_PROGRAM_ID");
  key(sourceSet.mimirProgramId); key(sourceSet.feedConfig); key(sourceSet.registry); key(sourceSet.sourcingPlan); key(sourceSet.baseMint); key(sourceSet.quoteMint);
  hex64(sourceSet.programDataSha256);
  if (sourceSet.direction !== "quote-per-base" || sourceSet.baseMint === sourceSet.quoteMint) throw new Error("ORIENTATION_MISMATCH");
  if (hex64(sourceSet.sourceSetId) !== sourceSetIdFor(sourceSet)) throw new Error("SOURCE_SET_HASH_MISMATCH");
  exactPlan(sourceSet.sourceSetId, sourceSet.readPlan);
  const pools = new Set<string>(); const configs = new Set<string>(); const rings = new Set<string>();
  sourceSet.sources.forEach((source, index) => {
    if (source.sourceIndex !== index) throw new Error("INVALID_SOURCE_INDEX");
    if (source.adapterType !== ADAPTER_BY_FAMILY[source.family]) throw new Error("INVALID_ADAPTER_FAMILY");
    key(source.programId); key(source.sourceConfig); key(source.sourceRing); key(source.pool); key(source.baseVault); key(source.quoteVault); key(source.baseMint); key(source.quoteMint); hex64(source.descriptorHash);
    if (source.direction !== sourceSet.direction || source.baseMint !== sourceSet.baseMint || source.quoteMint !== sourceSet.quoteMint) throw new Error("ORIENTATION_MISMATCH");
    if (source.adapterVersion === 0) {
      if (source.token2022Mint !== null) throw new Error("UNEXPECTED_TOKEN_2022_MINT");
    } else if (source.adapterVersion === 1) {
      const isClmm = source.family === "raydium-clmm" && source.adapterType === 1;
      const isDlmm = source.family === "meteora-dlmm" && source.adapterType === 3;
      const isPumpSwap = source.family === "pumpswap" && source.adapterType === 6;
      if (!isClmm && !isDlmm && !isPumpSwap) throw new Error("UNSUPPORTED_ADAPTER_VERSION");
      if (source.token2022Mint == null) throw new Error("INVALID_TOKEN_2022_MINT");
      key(source.token2022Mint);
      if (isPumpSwap) {
        if (source.token2022Mint !== source.baseMint) throw new Error("INVALID_TOKEN_2022_MINT");
      } else {
        const selectedMatches = [source.baseMint, source.quoteMint].filter((mint) => mint === source.token2022Mint);
        if (selectedMatches.length !== 1) throw new Error("INVALID_TOKEN_2022_MINT");
      }
    } else {
      throw new Error("UNSUPPORTED_ADAPTER_VERSION");
    }
    if (pools.has(source.pool) || configs.has(source.sourceConfig) || rings.has(source.sourceRing)) throw new Error("DUPLICATE_SOURCE");
    pools.add(source.pool); configs.add(source.sourceConfig); rings.add(source.sourceRing);
    exactPlan(sourceSet.sourceSetId, source.poolReadPlan);
    if (source.poolReadPlan.roles.some((role) => role.sourceIndex !== index)) throw new Error("INVALID_SOURCE_INDEX");
    const tokenRoles = source.poolReadPlan.roles.filter((role) => role.role === "token2022_mint");
    if (source.adapterVersion === 0) {
      if (tokenRoles.length !== 0) throw new Error("UNEXPECTED_TOKEN_2022_MINT");
    } else if (source.family === "pumpswap") {
      if (source.poolReadPlan.addresses.filter((address) => address === source.baseMint).length !== 1 || tokenRoles.length !== 0) {
        throw new Error("INVALID_TOKEN_2022_MINT");
      }
    } else {
      if (source.poolReadPlan.addresses.filter((address) => address === source.token2022Mint).length !== 1 || tokenRoles.length !== 1 || tokenRoles[0]!.address !== source.token2022Mint || tokenRoles[0]!.sourceIndex !== index) {
        throw new Error("INVALID_TOKEN_2022_MINT");
      }
    }
  });
  const addresses = [sourceSet.feedConfig, sourceSet.registry, sourceSet.sourcingPlan, ...sourceSet.sources.map((source) => source.sourceConfig), ...sourceSet.sources.flatMap((source) => source.poolReadPlan.addresses), CLOCK]
    .filter((address, index, all) => all.indexOf(address) === index);
  const roles = [
    { address: sourceSet.feedConfig, role: "feed_config", sourceIndex: null },
    { address: sourceSet.registry, role: "registry", sourceIndex: null },
    { address: sourceSet.sourcingPlan, role: "sourcing_plan", sourceIndex: null },
    ...sourceSet.sources.map((source) => ({ address: source.sourceConfig, role: "source_config", sourceIndex: source.sourceIndex })),
    ...sourceSet.sources.flatMap((source) => source.poolReadPlan.roles),
    { address: CLOCK, role: "clock", sourceIndex: null },
  ];
  if (sourceSet.readPlan.addresses.length !== addresses.length || sourceSet.readPlan.addresses.some((address, index) => address !== addresses[index])) throw new Error("INVALID_READ_PLAN");
  if (sourceSet.readPlan.roles.length !== roles.length || sourceSet.readPlan.roles.some((role, index) => role.address !== roles[index]!.address || role.role !== roles[index]!.role || role.sourceIndex !== roles[index]!.sourceIndex)) throw new Error("INVALID_READ_PLAN_ROLE");
}

export function createMimirShadowSourceSet(input: MimirShadowSourceSetInput): MimirShadowSourceSet {
  const owns = (value: object, property: string) => Object.prototype.hasOwnProperty.call(value, property);
  if (owns(input, "sourceSetId") || owns(input, "readPlan")) throw new Error("CALLER_SUPPLIED_HASH");
  const sources = Array.from(input.sources, (raw) => {
    if (owns(raw.poolReadPlan, "planHash")) throw new Error("CALLER_SUPPLIED_HASH");
    const addresses = Array.from(raw.poolReadPlan.addresses);
    const roles = Array.from(raw.poolReadPlan.roles, (role) => ({ address: role.address, role: role.role, sourceIndex: raw.sourceIndex }));
    return {
      sourceIndex: raw.sourceIndex, family: raw.family, descriptorId: raw.descriptorId, descriptorHash: raw.descriptorHash,
      adapterType: raw.adapterType, adapterVersion: raw.adapterVersion, token2022Mint: raw.token2022Mint,
      programId: raw.programId, sourceConfig: raw.sourceConfig, sourceRing: raw.sourceRing,
      pool: raw.pool, baseMint: raw.baseMint, quoteMint: raw.quoteMint, baseVault: raw.baseVault, quoteVault: raw.quoteVault,
      direction: raw.direction,
      poolReadPlan: { schema: "mimir-shadow-read-plan-v1" as const, addresses, roles, planHash: "" },
    };
  }).sort((left, right) => left.sourceIndex - right.sourceIndex);
  const sourceSet = {
    schema: "mimir-shadow-source-set-v1" as const, sourceSetId: "", mimirProgramId: input.mimirProgramId,
    programDataSha256: input.programDataSha256, feedConfig: input.feedConfig, registry: input.registry,
    sourcingPlan: input.sourcingPlan, baseMint: input.baseMint, quoteMint: input.quoteMint, direction: input.direction,
    requiredSourceCount: input.requiredSourceCount, sources, readPlan: undefined as unknown as MimirShadowReadPlan,
  } satisfies MimirShadowSourceSet;
  sourceSet.sourceSetId = sourceSetIdFor(sourceSet);
  for (const source of sources) source.poolReadPlan.planHash = readPlanHashFor(sourceSet.sourceSetId, source.poolReadPlan);
  const addresses = [input.feedConfig, input.registry, input.sourcingPlan, ...sources.map((source) => source.sourceConfig), ...sources.flatMap((source) => source.poolReadPlan.addresses), CLOCK]
    .filter((address, index, all) => all.indexOf(address) === index);
  const roles = [
    { address: input.feedConfig, role: "feed_config", sourceIndex: null },
    { address: input.registry, role: "registry", sourceIndex: null },
    { address: input.sourcingPlan, role: "sourcing_plan", sourceIndex: null },
    ...sources.map((source) => ({ address: source.sourceConfig, role: "source_config", sourceIndex: source.sourceIndex })),
    ...sources.flatMap((source) => source.poolReadPlan.roles),
    { address: CLOCK, role: "clock", sourceIndex: null },
  ];
  const readPlan = { schema: "mimir-shadow-read-plan-v1" as const, addresses, roles };
  sourceSet.readPlan = { ...readPlan, planHash: readPlanHashFor(sourceSet.sourceSetId, readPlan) };
  validateSourceSet(sourceSet);
  for (const source of sources) {
    source.poolReadPlan.roles.forEach(Object.freeze); Object.freeze(source.poolReadPlan.roles); Object.freeze(source.poolReadPlan.addresses); Object.freeze(source.poolReadPlan); Object.freeze(source);
  }
  sourceSet.readPlan.roles.forEach(Object.freeze); Object.freeze(sourceSet.readPlan.roles); Object.freeze(sourceSet.readPlan.addresses); Object.freeze(sourceSet.readPlan);
  Object.freeze(sourceSet.sources);
  return Object.freeze(sourceSet);
}

export function snapshotInput(input: Readonly<{ sourceSet: MimirShadowSourceSet; snapshot: MimirShadowCoherentSnapshot }>): {
  sourceSet: MimirShadowSourceSet;
  snapshot: MimirShadowCoherentSnapshot;
} {
  const sourceSet = snapshotSourceSet(input.sourceSet);
  const rawSnapshot = input.snapshot;
  const snapshot: MimirShadowCoherentSnapshot = {
    schema: rawSnapshot.schema,
    context: {
      slot: rawSnapshot.context.slot,
      readAtUnixMs: rawSnapshot.context.readAtUnixMs,
      addresses: Array.from(rawSnapshot.context.addresses),
    },
    accounts: Array.from(rawSnapshot.accounts, (account) => ({
      address: account.address,
      owner: account.owner,
      lamports: account.lamports,
      executable: account.executable,
      data: new Uint8Array(account.data),
    })),
  };
  return { sourceSet, snapshot };
}

export function snapshotSourceSet(rawSet: MimirShadowSourceSet): MimirShadowSourceSet {
  const sources = Array.from(rawSet.sources, (source) => ({
    sourceIndex: source.sourceIndex,
    family: source.family,
    descriptorId: source.descriptorId,
    descriptorHash: source.descriptorHash,
    adapterType: source.adapterType,
    adapterVersion: source.adapterVersion,
    token2022Mint: source.token2022Mint,
    programId: source.programId,
    sourceConfig: source.sourceConfig,
    sourceRing: source.sourceRing,
    pool: source.pool,
    baseMint: source.baseMint,
    quoteMint: source.quoteMint,
    baseVault: source.baseVault,
    quoteVault: source.quoteVault,
    direction: source.direction,
    poolReadPlan: copyPlan(source.poolReadPlan),
  })) as MimirShadowSource[];
  const sourceSet = {
    schema: rawSet.schema,
    sourceSetId: rawSet.sourceSetId,
    mimirProgramId: rawSet.mimirProgramId,
    programDataSha256: rawSet.programDataSha256,
    feedConfig: rawSet.feedConfig,
    registry: rawSet.registry,
    sourcingPlan: rawSet.sourcingPlan,
    baseMint: rawSet.baseMint,
    quoteMint: rawSet.quoteMint,
    direction: rawSet.direction,
    requiredSourceCount: rawSet.requiredSourceCount,
    sources,
    readPlan: copyPlan(rawSet.readPlan),
  };
  for (const source of sources) {
    source.poolReadPlan.roles.forEach(Object.freeze); Object.freeze(source.poolReadPlan.roles); Object.freeze(source.poolReadPlan.addresses); Object.freeze(source.poolReadPlan); Object.freeze(source);
  }
  sourceSet.readPlan.roles.forEach(Object.freeze); Object.freeze(sourceSet.readPlan.roles); Object.freeze(sourceSet.readPlan.addresses); Object.freeze(sourceSet.readPlan);
  Object.freeze(sourceSet.sources);
  return Object.freeze(sourceSet);
}

function copyPlan(plan: MimirShadowReadPlan): MimirShadowReadPlan {
  return {
    schema: plan.schema,
    addresses: Array.from(plan.addresses),
    roles: Array.from(plan.roles, (role) => ({ address: role.address, role: role.role, sourceIndex: role.sourceIndex })),
    planHash: plan.planHash,
  };
}

function requireAccount(accounts: Map<string, MimirShadowAccount>, address: string, owner?: string): MimirShadowAccount {
  const account = accounts.get(address);
  if (!account) throw new Error("MISSING_ACCOUNT");
  if (owner != null && account.owner !== owner) throw new Error("OWNER_MISMATCH");
  if (account.executable) throw new Error("EXECUTABLE_ACCOUNT");
  return account;
}

function pda(seeds: Uint8Array[], program: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(seeds.map((seed) => Buffer.from(seed)), program)[0];
}

function u16(data: Buffer, offset: number): number { return data.readUInt16LE(offset); }
function u64(data: Buffer, offset: number): bigint { return data.readBigUInt64LE(offset); }
function u128(data: Buffer, offset: number): bigint { return u64(data, offset) | (u64(data, offset + 8) << 64n); }
function bytes32(data: Buffer, offset: number): Uint8Array { return new Uint8Array(data.subarray(offset, offset + 32)); }
function ascii(data: Buffer, magic: string, length: number): void {
  if (data.length !== length || data.toString("ascii", 0, 8) !== magic || u16(data, 8) !== 0 || u16(data, 10) !== length) {
    throw new Error("INVALID_ACCOUNT_LAYOUT");
  }
}

function feedConfigLayout(data: Buffer): void {
  const version = u16(data, 8);
  const length = version === 0 ? 320 : version === 1 ? 352 : 0;
  if (data.length !== length || data.toString("ascii", 0, 8) !== "MIMIRCFG" || u16(data, 10) !== length || (version === 1 && !data.subarray(320).some((byte) => byte !== 0))) {
    throw new Error("INVALID_ACCOUNT_LAYOUT");
  }
}

function decodeSource(args: {
  sourceSet: MimirShadowSourceSet;
  source: MimirShadowSource;
  account: MimirShadowAccount;
  feedId: Uint8Array;
  program: PublicKey;
}): ObserverSource {
  const data = Buffer.from(args.account.data);
  ascii(data, "MIMIRSRC", 384);
  const source = args.source;
  const sourceIndex = data[48]!;
  const adapterType = data[49]!;
  const status = data[50]!;
  const direction = data[51]!;
  const adapterVersion = u16(data, 52);
  const routeCorrelationGroup = u16(data, 60);
  const maxSourceWeightBps = u16(data, 70);
  const programId = new PublicKey(bytes32(data, 104)).toBase58();
  const pool = new PublicKey(bytes32(data, 136)).toBase58();
  const baseVault = new PublicKey(bytes32(data, 168)).toBase58();
  const quoteVault = new PublicKey(bytes32(data, 200)).toBase58();
  const baseMint = new PublicKey(bytes32(data, 232)).toBase58();
  const quoteMint = new PublicKey(bytes32(data, 264)).toBase58();
  const tokenProgram = new PublicKey(bytes32(data, 296)).toBase58();
  const vaultAuthority = new PublicKey(bytes32(data, 328)).toBase58();
  const sourceConfigRevision = u64(data, 360);
  const sourceSetRevision = u64(data, 368);
  if (!bytesEqual(bytes32(data, 16), args.feedId) || sourceIndex !== source.sourceIndex || adapterType !== source.adapterType || status !== 0 || direction !== 1 || adapterVersion !== source.adapterVersion) {
    throw new Error("INVALID_SOURCE_CONFIG");
  }
  if (programId !== source.programId || pool !== source.pool || baseVault !== source.baseVault || quoteVault !== source.quoteVault || baseMint !== source.baseMint || quoteMint !== source.quoteMint) {
    throw new Error("ORIENTATION_MISMATCH");
  }
  if (source.direction !== "quote-per-base" || source.baseMint !== args.sourceSet.baseMint || source.quoteMint !== args.sourceSet.quoteMint) {
    throw new Error("ORIENTATION_MISMATCH");
  }
  const expectedConfig = pda([Buffer.from("source_config"), args.feedId, Uint8Array.of(sourceIndex)], args.program);
  const ringVersion = Buffer.alloc(2);
  ringVersion.writeUInt16LE(1);
  const expectedRing = pda([Buffer.from("source_ring"), args.feedId, Uint8Array.of(sourceIndex), ringVersion], args.program);
  if (expectedConfig.toBase58() !== source.sourceConfig || expectedRing.toBase58() !== source.sourceRing) throw new Error("INVALID_SOURCE_PDA");
  if (source.adapterVersion === 0) {
    if (source.token2022Mint !== null || tokenProgram !== TOKEN_PROGRAM || source.poolReadPlan.roles.some((role) => role.role === "token2022_mint")) {
      throw new Error("INVALID_SOURCE_CONFIG");
    }
  } else if (source.adapterVersion === 1 && (source.family === "raydium-clmm" || source.family === "meteora-dlmm")) {
    const expectedAdapterType = source.family === "raydium-clmm" ? 1 : 3;
    if (source.adapterType !== expectedAdapterType || tokenProgram !== TOKEN_2022_PROGRAM || source.token2022Mint == null) {
      throw new Error("INVALID_SOURCE_CONFIG");
    }
    const selectedBase = source.token2022Mint === source.baseMint;
    const selectedQuote = source.token2022Mint === source.quoteMint;
    if (selectedBase === selectedQuote) throw new Error("INVALID_TOKEN_2022_MINT");
  } else if (source.adapterVersion === 1 && source.family === "pumpswap") {
    if (source.adapterType !== 6 || tokenProgram !== TOKEN_2022_PROGRAM || source.token2022Mint !== source.baseMint ||
      source.poolReadPlan.addresses.filter((address) => address === source.baseMint).length !== 1 ||
      source.poolReadPlan.roles.some((role) => role.role === "token2022_mint")) {
      throw new Error("INVALID_SOURCE_CONFIG");
    }
  } else {
    throw new Error("UNSUPPORTED_ADAPTER_VERSION");
  }
  const family = FAMILY[source.family];
  const activityAddresses = source.poolReadPlan.addresses.filter((address) => ![
    source.pool, source.baseVault, source.quoteVault, source.baseMint, source.quoteMint,
  ].includes(address));
  return {
    cursorId: source.descriptorId,
    sourceIndex,
    adapterType,
    adapterVersion,
    token2022Mint: source.token2022Mint,
    mimirAdapterType: adapterType,
    adapterTypeLabel: family,
    originFamily: family,
    mainnetPoolFamily: family,
    status,
    direction,
    sourceConfig: source.sourceConfig,
    sourceRing: source.sourceRing,
    programId,
    sourceAddress: pool,
    activityAddress: activityAddresses[0] ?? pool,
    activityAddresses,
    baseVault,
    quoteVault,
    baseMint,
    quoteMint,
    tokenProgram,
    baseTokenProgram: source.adapterVersion === 1 && source.token2022Mint === source.baseMint ? TOKEN_2022_PROGRAM : TOKEN_PROGRAM,
    quoteTokenProgram: source.adapterVersion === 1 && source.token2022Mint === source.quoteMint ? TOKEN_2022_PROGRAM : TOKEN_PROGRAM,
    vaultAuthority,
    routeCorrelationGroup,
    maxSourceWeightBps,
    minLiquidityNative: u128(data, 72).toString(),
    minDepthTo50BpsNative: u128(data, 88).toString(),
    sourceConfigRevision: sourceConfigRevision.toString(),
    sourceSetRevision: sourceSetRevision.toString(),
  };
}

export function validateCalculationInput(sourceSet: MimirShadowSourceSet, snapshot: MimirShadowCoherentSnapshot): ValidatedCalculationInput {
  validateSourceSet(sourceSet);
  if (snapshot.schema !== "mimir-shadow-coherent-snapshot-v1") throw new Error("INVALID_SCHEMA");
  if (snapshot.context.slot < 0n || snapshot.context.slot > BigInt(Number.MAX_SAFE_INTEGER) || !Number.isSafeInteger(snapshot.context.readAtUnixMs)) throw new Error("UNSAFE_CONTEXT");
  if (snapshot.context.addresses.length !== sourceSet.readPlan.addresses.length || snapshot.accounts.length !== sourceSet.readPlan.addresses.length) throw new Error("INCOMPLETE_SNAPSHOT");
  for (let index = 0; index < sourceSet.readPlan.addresses.length; index += 1) {
    if (snapshot.context.addresses[index] !== sourceSet.readPlan.addresses[index] || snapshot.accounts[index]?.address !== sourceSet.readPlan.addresses[index]) throw new Error("ACCOUNT_ORDER_MISMATCH");
  }
  const accountsByAddress = new Map<string, MimirShadowAccount>();
  for (const account of snapshot.accounts) {
    key(account.address); key(account.owner);
    if (account.lamports < 0n || account.lamports > BigInt(Number.MAX_SAFE_INTEGER) || accountsByAddress.has(account.address)) throw new Error("INVALID_ACCOUNT_ENVELOPE");
    accountsByAddress.set(account.address, account);
  }
  const program = key(sourceSet.mimirProgramId);
  const feedAccount = requireAccount(accountsByAddress, sourceSet.feedConfig, sourceSet.mimirProgramId);
  const feed = Buffer.from(feedAccount.data); feedConfigLayout(feed);
  const feedId = bytes32(feed, 16);
  if (!bytesEqual(bytes32(feed, 48), key(sourceSet.baseMint).toBytes()) || !bytesEqual(bytes32(feed, 80), key(sourceSet.quoteMint).toBytes()) || feed[117] !== 3) throw new Error("ORIENTATION_MISMATCH");
  if (pda([Buffer.from("feed_config"), feedId], program).toBase58() !== sourceSet.feedConfig) throw new Error("INVALID_FEED_PDA");
  const registryAccount = requireAccount(accountsByAddress, sourceSet.registry, sourceSet.mimirProgramId);
  const registry = Buffer.from(registryAccount.data); ascii(registry, "MIMIRREG", 128);
  const registryVersion = Buffer.alloc(2); registryVersion.writeUInt16LE(0);
  if (registry[104] !== 0 || pda([Buffer.from("mimir_registry"), registryVersion], program).toBase58() !== sourceSet.registry) throw new Error("INVALID_REGISTRY");
  const supportedAdapterMask = registry.readBigUInt64LE(80);
  for (const source of sourceSet.sources) {
    if ((supportedAdapterMask & (1n << BigInt(source.adapterType))) === 0n) throw new Error("INVALID_REGISTRY");
    const rawVersionMask = registry.readUInt16LE(106 + source.adapterType * 2);
    const versionMask = rawVersionMask === 0 ? 1 : rawVersionMask;
    const versionBit = 1 << source.adapterVersion;
    if ((versionMask & 1) === 0 || (versionMask & versionBit) === 0) throw new Error("UNSUPPORTED_ADAPTER_VERSION");
  }
  const planAccount = requireAccount(accountsByAddress, sourceSet.sourcingPlan, sourceSet.mimirProgramId);
  const plan = Buffer.from(planAccount.data); ascii(plan, "MIMIRPLN", 320);
  const planId = u16(plan, 48); const planVersion = u16(plan, 50);
  if (!bytesEqual(bytes32(plan, 16), feedId) || !bytesEqual(bytes32(plan, 68), key(sourceSet.baseMint).toBytes()) || !bytesEqual(bytes32(plan, 100), key(sourceSet.quoteMint).toBytes()) || plan[53] !== 0 || plan[55] !== sourceSet.requiredSourceCount) throw new Error("INVALID_SOURCING_PLAN");
  const idBytes = Buffer.alloc(2); idBytes.writeUInt16LE(planId); const versionBytes = Buffer.alloc(2); versionBytes.writeUInt16LE(planVersion);
  if (pda([Buffer.from("sourcing_plan"), feedId, idBytes, versionBytes], program).toBase58() !== sourceSet.sourcingPlan) throw new Error("INVALID_PLAN_PDA");
  const clockAccount = requireAccount(accountsByAddress, CLOCK, SYSVAR_OWNER);
  const clock = Buffer.from(clockAccount.data);
  if (clock.length !== 40) throw new Error("INVALID_CLOCK");
  const clockSlot = u64(clock, 0); const clockUnixTimestamp = clock.readBigInt64LE(32);
  if (clockSlot !== snapshot.context.slot) throw new Error("CLOCK_CONTEXT_MISMATCH");
  for (const source of sourceSet.sources) {
    if (source.adapterVersion === 1) requireAccount(accountsByAddress, source.token2022Mint!, TOKEN_2022_PROGRAM);
  }
  const sources = sourceSet.sources.map((source) => {
    return decodeSource({ sourceSet, source, account: requireAccount(accountsByAddress, source.sourceConfig, sourceSet.mimirProgramId), feedId, program });
  });
  const reads = new Map<string, AccountRead>();
  for (const account of snapshot.accounts) reads.set(account.address, {
    slot: Number(snapshot.context.slot),
    info: { owner: key(account.owner), lamports: Number(account.lamports), executable: account.executable, data: Buffer.from(account.data) },
  });
  return { sourceSet, snapshot, accountsByAddress, reads, controls: {
    feedId,
    baseDecimals: feed[118]!, quoteDecimals: feed[119]!, riskTier: feed[116]!,
    maxSourceAgeSlots: Math.min(u16(feed, 132), u16(plan, 60)), planData: new Uint8Array(plan),
    planId, planVersion, clockSlot, clockUnixTimestamp,
  }, sources };
}

export const MIMIR_SHADOW_CLOCK_ADDRESS = CLOCK;
