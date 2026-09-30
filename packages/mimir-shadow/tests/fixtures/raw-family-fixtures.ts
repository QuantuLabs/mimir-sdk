import { PublicKey } from "@solana/web3.js";
import { readPlanHashFor, sha256Hex, sourceSetIdFor } from "../../src/internal/hash.js";
import { createMimirShadowSourceSet } from "../../src/internal/accounts.js";
import type {
  MimirShadowAccount,
  MimirShadowCoherentSnapshot,
  MimirShadowReadPlan,
  MimirShadowSource,
  MimirShadowAdapterType,
  MimirShadowSourceFamily,
  MimirShadowSourceSet,
} from "../../src/types.js";

// Authenticated raw-byte authority: runner c567370c2404ca682572276969c85be6351ec716.
// tests/shadow-live-sources.test.ts sha256: 0d36004e64e52e2b026f187887cd5954bd9867853d5c9a4ba060c53a0c0e6572
// tests/meteora-damm-v2-shadow.test.ts sha256: 4a50a994888052d42bb1f4a7d950ed5a2022612ee3cf4abad148bec80af2415e
export const RAW_FIXTURE_AUTHORITY = Object.freeze({
  runnerCommit: "c567370c2404ca682572276969c85be6351ec716",
  observerSourceSha256: "90efe6ba22278e4334fc0838f371b7241024791f34f06301c3d3ec9545525637",
  primaryFixtureSha256: "0d36004e64e52e2b026f187887cd5954bd9867853d5c9a4ba060c53a0c0e6572",
  dammV2FixtureSha256: "4a50a994888052d42bb1f4a7d950ed5a2022612ee3cf4abad148bec80af2415e",
});

const Q64 = 1n << 64n;
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const SYSVAR_OWNER = "Sysvar1111111111111111111111111111111111111";
const CLOCK = "SysvarC1ock11111111111111111111111111111111";
const MIMIR_PROGRAM = "TYo5SEVfHyFzpjsbFVzNFKTnmLdBvdYjLxmnv32iQ9r";
const PROGRAMS: Record<MimirShadowSourceFamily, string> = {
  "orca-whirlpool": "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc",
  "raydium-clmm": "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK",
  "raydium-cpmm": "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C",
  "meteora-dlmm": "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo",
  "meteora-damm-v2": "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG",
  pumpswap: "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA",
  "raydium-amm-v4": "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8",
};
const ADAPTER: Record<MimirShadowSourceFamily, MimirShadowAdapterType> = {
  "orca-whirlpool": 0, "raydium-clmm": 1, "raydium-cpmm": 2,
  "meteora-dlmm": 3, "meteora-damm-v2": 7, pumpswap: 6, "raydium-amm-v4": 4,
};
const ORCA_CONFIG = Buffer.from([
  19, 228, 65, 248, 57, 19, 202, 104, 176, 99, 79, 176, 37, 253, 234, 168,
  135, 55, 232, 65, 16, 209, 37, 94, 53, 123, 51, 119, 221, 238, 28, 205,
]);
const CONTROL_BYTES = Object.freeze({
  feed: "TUlNSVJDRkcAAEABAAAAAENKIUGDicgAYCkY8dnzhLGc9HcScsuSGNFnzMh9h1DsEMWQNUHwIs2lA3I2+9f7YsafaWt4d/vmP0AYRHnRZp5C3P6D5py/fQV970SFSJ997jnI29hKxIC4nmbjlrEv//r///8DAwYGAwMDACgjZADoAwAIAAgAADJD6CVu7Io4lv1iS3h7LLMohZwhLzhQ1puJaA3VjzsEDO0tm3HtZcOJsQs5pc13+5KzLIoL85Slb8zLMyX6n6QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGgDB4uRDSGSHP7Juo+uIByNjxIyZ1irDopJ4xE5+aGVBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAAAAAAAAAAEAAAAAAAAA/QAAAAAAAAA=",
  registry: "TUlNSVJSRUcAAIAAAAAAABOqOPm3p8r3LqLHdO+o3JzoPantQIb7ZzOBl+8Ftb45E6o4+benyvcuosd076jcnOg9qe1AhvtnM4GX7wW1vjkPAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAA/wEAAQABAAEAAAAAAAAAAAAAAAAAAAA=",
  plan: "TUlNSVJQTE4AAEABAAAAAENKIUGDicgAYCkY8dnzhLGc9HcScsuSGNFnzMh9h1DsAQABAAEAAwMDA+gDAAgAAPr///8QxZA1QfAizaUDcjb71/tixp9pa3h3++Y/QBhEedFmnkLc/oPmnL99BX3vRIVIn33uOcjb2ErEgLieZuOWsS//MkPoJW7sijiW/WJLeHsssyiFnCEvOFDWm4loDdWPOwTThC4xOgjlIaUjkSZwW2d3bv3xrBM2qhOwHbyjNwA69izq9vrIdwKGzPhSUY1rjDmX3t8CQ38LbJFVcdfSHfHK/6pj5aCmMHT3K5brv/7UDXSMB9t+eHfxt7InKYQLUGBoAweLkQ0hkhz+ybqPriAcjY8SMmdYqw6KSeMROfmhlQsAAAAAAAAA/wAAAAAAAAAAAAAAAAAAAAAAAAA=",
});

const pk = (seed: number) => new PublicKey(Buffer.concat([Buffer.from([seed]), Buffer.alloc(31)])).toBase58();
const key = (value: string) => new PublicKey(value);
const writeKey = (data: Buffer, offset: number, value: string) => key(value).toBuffer().copy(data, offset);
const discriminator = (name: string) => Buffer.from(sha256Hex(new TextEncoder().encode(`account:${name}`)), "hex").subarray(0, 8);
const pda = (program: string, seeds: Buffer[]) => PublicKey.findProgramAddressSync(seeds, key(program));
const u16 = (value: number, endian: "be" | "le" = "le") => {
  const data = Buffer.alloc(2); endian === "be" ? data.writeUInt16BE(value) : data.writeUInt16LE(value); return data;
};
const u64 = (value: bigint) => { const data = Buffer.alloc(8); data.writeBigUInt64LE(value); return data; };
const writeU128 = (data: Buffer, offset: number, value: bigint) => {
  data.writeBigUInt64LE(value & (Q64 - 1n), offset);
  data.writeBigUInt64LE(value >> 64n, offset + 8);
};
const header = (data: Buffer, magic: string) => {
  data.write(magic, 0, "ascii"); data.writeUInt16LE(0, 8); data.writeUInt16LE(data.length, 10);
};
const account = (address: string, owner: string, data: Buffer): MimirShadowAccount => ({
  address, owner, lamports: 1n, executable: false, data: new Uint8Array(data),
});
const role = (address: string, name: string, sourceIndex: number | null = null) => ({ address, role: name, sourceIndex });

function tokenData(mint: string, authority: string, amount: bigint): Buffer {
  const data = Buffer.alloc(165); writeKey(data, 0, mint); writeKey(data, 32, authority);
  data.writeBigUInt64LE(amount, 64); data[108] = 1; return data;
}

function mintData(decimals = 6): Buffer {
  const data = Buffer.alloc(82); data[44] = decimals; data[45] = 1; return data;
}

function token2022MintData(effectiveTimestamp: bigint, decimals = 6): Buffer {
  const data = Buffer.alloc(226);
  data[44] = decimals; data[45] = 1; data[165] = 1;
  data.writeUInt16LE(25, 166); data.writeUInt16LE(56, 168);
  data.writeBigUInt64LE(0x3ff0_0000_0000_0000n, 166 + 4 + 32);
  data.writeBigInt64LE(effectiveTimestamp, 166 + 4 + 40);
  data.writeBigUInt64LE(0x4000_0000_0000_0000n, 166 + 4 + 48);
  return data;
}

function tickStart(tick: number, spacing: number, size: number): number {
  const span = spacing * size; let quotient = Math.trunc(tick / span);
  if (tick < 0 && tick % span !== 0) quotient -= 1;
  return quotient * span;
}

function tickPda(program: string, pool: string, family: "orca" | "raydium", start: number): string {
  const encoded = family === "orca" ? Buffer.from(start.toString()) : (() => { const out = Buffer.alloc(4); out.writeInt32BE(start); return out; })();
  return PublicKey.findProgramAddressSync([Buffer.from("tick_array"), key(pool).toBuffer(), encoded], key(program))[0].toBase58();
}

function binPda(program: string, pool: string, index: number): string {
  const encoded = Buffer.alloc(8); encoded.writeBigInt64LE(BigInt(index));
  return PublicKey.findProgramAddressSync([Buffer.from("bin_array"), key(pool).toBuffer(), encoded], key(program))[0].toBase58();
}

export interface RawVenueIdentity {
  readonly pool: string;
  readonly baseVault: string;
  readonly quoteVault: string;
  readonly vaultAuthority: string;
  readonly config: string | null;
  readonly observation: string | null;
  readonly lpMint: string | null;
  readonly oracle: string | null;
  readonly venueMintA: string;
  readonly venueMintB: string;
  readonly venueVaultA: string;
  readonly venueVaultB: string;
}

type PoolFixture = {
  accounts: MimirShadowAccount[];
  aux: string[];
  roles: ReadonlyMap<string, string>;
  expectedPriceX64: bigint;
  expectedFeePpm: bigint;
  expectedDepthPositive: boolean;
};

function sortedMints(left: string, right: string): [string, string] {
  return Buffer.compare(key(left).toBuffer(), key(right).toBuffer()) < 0 ? [left, right] : [right, left];
}

function venueIdentity(
  family: MimirShadowSourceFamily,
  baseMint: string,
  quoteMint: string,
  fallback: { pool: string; baseVault: string; quoteVault: string },
): RawVenueIdentity {
  const program = PROGRAMS[family];
  if (family === "raydium-cpmm") {
    const [mintA, mintB] = sortedMints(baseMint, quoteMint);
    const config = pda(program, [Buffer.from("amm_config"), u16(1, "be")])[0].toBase58();
    const pool = pda(program, [Buffer.from("pool"), key(config).toBuffer(), key(mintA).toBuffer(), key(mintB).toBuffer()])[0].toBase58();
    const authority = pda(program, [Buffer.from("vault_and_lp_mint_auth_seed")])[0].toBase58();
    const lpMint = pda(program, [Buffer.from("pool_lp_mint"), key(pool).toBuffer()])[0].toBase58();
    const vaultA = pda(program, [Buffer.from("pool_vault"), key(pool).toBuffer(), key(mintA).toBuffer()])[0].toBase58();
    const vaultB = pda(program, [Buffer.from("pool_vault"), key(pool).toBuffer(), key(mintB).toBuffer()])[0].toBase58();
    const observation = pda(program, [Buffer.from("observation"), key(pool).toBuffer()])[0].toBase58();
    return { pool, baseVault: baseMint === mintA ? vaultA : vaultB, quoteVault: quoteMint === mintA ? vaultA : vaultB, vaultAuthority: authority, config, observation, lpMint, oracle: null, venueMintA: mintA, venueMintB: mintB, venueVaultA: vaultA, venueVaultB: vaultB };
  }
  if (family === "meteora-dlmm") {
    const [mintX, mintY] = sortedMints(baseMint, quoteMint);
    const pool = pda(program, [key(mintX).toBuffer(), key(mintY).toBuffer(), u16(25), u16(25)])[0].toBase58();
    const reserveX = pda(program, [key(pool).toBuffer(), key(mintX).toBuffer()])[0].toBase58();
    const reserveY = pda(program, [key(pool).toBuffer(), key(mintY).toBuffer()])[0].toBase58();
    const oracle = pda(program, [Buffer.from("oracle"), key(pool).toBuffer()])[0].toBase58();
    return { pool, baseVault: baseMint === mintX ? reserveX : reserveY, quoteVault: quoteMint === mintX ? reserveX : reserveY, vaultAuthority: pool, config: null, observation: null, lpMint: null, oracle, venueMintA: mintX, venueMintB: mintY, venueVaultA: reserveX, venueVaultB: reserveY };
  }
  if (family === "meteora-damm-v2") {
    const [smaller, larger] = sortedMints(baseMint, quoteMint);
    const mintA = larger; const mintB = smaller;
    const config = pda(program, [Buffer.from("config"), u64(1n)])[0].toBase58();
    const pool = pda(program, [Buffer.from("pool"), key(config).toBuffer(), key(mintA).toBuffer(), key(mintB).toBuffer()])[0].toBase58();
    const authority = pda(program, [Buffer.from("pool_authority")])[0].toBase58();
    const vaultA = pda(program, [Buffer.from("token_vault"), key(mintA).toBuffer(), key(pool).toBuffer()])[0].toBase58();
    const vaultB = pda(program, [Buffer.from("token_vault"), key(mintB).toBuffer(), key(pool).toBuffer()])[0].toBase58();
    return { pool, baseVault: baseMint === mintA ? vaultA : vaultB, quoteVault: quoteMint === mintA ? vaultA : vaultB, vaultAuthority: authority, config, observation: null, lpMint: null, oracle: null, venueMintA: mintA, venueMintB: mintB, venueVaultA: vaultA, venueVaultB: vaultB };
  }
  return { ...fallback, vaultAuthority: fallback.pool, config: null, observation: null, lpMint: null, oracle: null, venueMintA: baseMint, venueMintB: quoteMint, venueVaultA: fallback.baseVault, venueVaultB: fallback.quoteVault };
}

function rawPool(family: MimirShadowSourceFamily, ids: RawVenueIdentity & { baseMint: string; quoteMint: string }): PoolFixture {
  const program = PROGRAMS[family];
  const poolAccounts: MimirShadowAccount[] = [];
  const aux: string[] = [];
  const roles = new Map<string, string>();
  const authority = ids.vaultAuthority;
  const baseAmount = 100_000_000n;
  const quoteAmount = 200_000_000n;
  poolAccounts.push(account(ids.baseVault, TOKEN_PROGRAM, tokenData(ids.baseMint, authority, baseAmount)));
  poolAccounts.push(account(ids.quoteVault, TOKEN_PROGRAM, tokenData(ids.quoteMint, authority, quoteAmount)));
  roles.set(ids.baseVault, "base_vault"); roles.set(ids.quoteVault, "quote_vault");

  if (family === "raydium-cpmm") {
    const config = ids.config!; const observation = ids.observation!; const lpMint = ids.lpMint!;
    const data = Buffer.alloc(637); Buffer.from([247, 237, 227, 245, 215, 195, 222, 70]).copy(data);
    writeKey(data, 8, config); writeKey(data, 72, ids.venueVaultA); writeKey(data, 104, ids.venueVaultB); writeKey(data, 136, lpMint);
    writeKey(data, 168, ids.venueMintA); writeKey(data, 200, ids.venueMintB);
    writeKey(data, 232, TOKEN_PROGRAM); writeKey(data, 264, TOKEN_PROGRAM); writeKey(data, 296, observation);
    data[328] = pda(program, [Buffer.from("pool"), key(config).toBuffer(), key(ids.venueMintA).toBuffer(), key(ids.venueMintB).toBuffer()])[1];
    data[329] = 0; data[330] = 6; data[331] = 6; data[332] = 6;
    const configData = Buffer.alloc(236); discriminator("AmmConfig").copy(configData); configData[8] = pda(program, [Buffer.from("amm_config"), u16(1, "be")])[1]; configData.writeUInt16LE(1, 10); configData.writeBigUInt64LE(2_500n, 12);
    const observationData = Buffer.alloc(4_483); discriminator("ObservationState").copy(observationData);
    poolAccounts.push(account(ids.pool, program, data), account(config, program, configData), account(observation, program, observationData), account(lpMint, TOKEN_PROGRAM, mintData()));
    aux.push(config, observation, lpMint); roles.set(config, "amm_config"); roles.set(observation, "observation"); roles.set(lpMint, "lp_mint");
    return { accounts: poolAccounts, aux, roles, expectedPriceX64: 2n * Q64, expectedFeePpm: 2_500n, expectedDepthPositive: true };
  }

  if (family === "orca-whirlpool") {
    const data = Buffer.alloc(653); Buffer.from([63, 149, 209, 12, 225, 128, 99, 9]).copy(data);
    ORCA_CONFIG.copy(data, 8); data.writeUInt16LE(64, 41); data.writeUInt16LE(2_500, 45);
    writeU128(data, 49, 10_000_000_000_000_000_000n); writeU128(data, 65, Q64); data.writeInt32LE(0, 81);
    writeKey(data, 101, ids.baseMint); writeKey(data, 133, ids.baseVault); writeKey(data, 181, ids.quoteMint); writeKey(data, 213, ids.quoteVault);
    poolAccounts.push(account(ids.pool, program, data));
    const span = 64 * 88;
    for (const start of [-span, 0, span]) {
      const address = tickPda(program, ids.pool, "orca", start); const ticks = Buffer.alloc(9_988);
      Buffer.from([69, 97, 189, 190, 110, 7, 66, 187]).copy(ticks); ticks.writeInt32LE(start, 8); writeKey(ticks, 9_956, ids.pool);
      poolAccounts.push(account(address, program, ticks)); aux.push(address);
    }
    return { accounts: poolAccounts, aux, roles, expectedPriceX64: Q64, expectedFeePpm: 2_500n, expectedDepthPositive: true };
  }

  if (family === "raydium-clmm") {
    const config = PublicKey.findProgramAddressSync([Buffer.from("amm_config"), key(ids.pool).toBuffer()], key(program))[0].toBase58();
    const data = Buffer.alloc(1_544); Buffer.from([247, 237, 227, 245, 215, 195, 222, 70]).copy(data);
    writeKey(data, 9, config); writeKey(data, 73, ids.baseMint); writeKey(data, 105, ids.quoteMint);
    writeKey(data, 137, ids.baseVault); writeKey(data, 169, ids.quoteVault); data[233] = 6; data[234] = 6;
    data.writeUInt16LE(64, 235); writeU128(data, 237, 10_000_000_000_000_000_000n); writeU128(data, 253, Q64);
    const configData = Buffer.alloc(64); configData.writeUInt32LE(2_500, 47);
    poolAccounts.push(account(ids.pool, program, data), account(config, program, configData)); aux.push(config);
    const span = 64 * 60;
    for (const start of [-span, 0, span]) {
      const address = tickPda(program, ids.pool, "raydium", start); const ticks = Buffer.alloc(10_240);
      Buffer.from([192, 155, 85, 205, 49, 249, 129, 42]).copy(ticks); writeKey(ticks, 8, ids.pool); ticks.writeInt32LE(start, 40);
      poolAccounts.push(account(address, program, ticks)); aux.push(address);
    }
    return { accounts: poolAccounts, aux, roles, expectedPriceX64: Q64, expectedFeePpm: 2_500n, expectedDepthPositive: true };
  }

  if (family === "meteora-dlmm") {
    const data = Buffer.alloc(904); Buffer.from([33, 11, 49, 98, 181, 101, 177, 13]).copy(data);
    data.writeUInt16LE(25, 8); data[34] = 2; data[72] = pda(program, [key(ids.venueMintA).toBuffer(), key(ids.venueMintB).toBuffer(), u16(25), u16(25)])[1];
    u16(25).copy(data, 73); data[75] = 0; data.writeInt32LE(0, 76); data.writeUInt16LE(25, 80); data[82] = 0; data[83] = 1; u16(25).copy(data, 84); data[86] = 0;
    writeKey(data, 88, ids.venueMintA); writeKey(data, 120, ids.venueMintB); writeKey(data, 152, ids.venueVaultA); writeKey(data, 184, ids.venueVaultB); writeKey(data, 552, ids.oracle!);
    data[647] = 0x80; data[648] = 0x01;
    const bins = [-1, 0].map((index) => {
      const address = binPda(program, ids.pool, index); const bin = Buffer.alloc(10_136);
      Buffer.from([92, 142, 92, 220, 5, 148, 70, 181]).copy(bin); bin.writeBigInt64LE(BigInt(index), 8); writeKey(bin, 24, ids.pool);
      if (index === 0) { bin.writeBigUInt64LE(10_000_000n, 56); bin.writeBigUInt64LE(20_000_000n, 64); writeU128(bin, 72, Q64); }
      roles.set(address, index === -1 ? "bin_array_-1" : "bin_array_0"); return account(address, program, bin);
    });
    const oracleData = Buffer.alloc(32); discriminator("Oracle").copy(oracleData);
    poolAccounts.push(account(ids.pool, program, data), account(ids.oracle!, program, oracleData), ...bins); aux.push(ids.oracle!, ...bins.map((entry) => entry.address)); roles.set(ids.oracle!, "oracle");
    return { accounts: poolAccounts, aux, roles, expectedPriceX64: Q64, expectedFeePpm: 625n, expectedDepthPositive: true };
  }

  if (family === "meteora-damm-v2") {
    const data = Buffer.alloc(1_112); Buffer.from([241, 154, 109, 4, 17, 177, 109, 188]).copy(data);
    data.writeBigUInt64LE(10_000_000n, 8); writeKey(data, 168, ids.venueMintA); writeKey(data, 200, ids.venueMintB);
    writeKey(data, 232, ids.venueVaultA); writeKey(data, 264, ids.venueVaultB);
    writeU128(data, 360, 44_119_822_666n << 64n); writeU128(data, 424, 4_295_048_016n);
    writeU128(data, 440, 1n << 100n); writeU128(data, 456, Q64); data.writeBigUInt64LE(1n, 472); data[480] = 1; data[481] = 0;
    const configData = Buffer.alloc(328); discriminator("Config").copy(configData);
    poolAccounts.push(account(ids.pool, program, data), account(ids.config!, program, configData)); aux.push(ids.config!); roles.set(ids.config!, "config");
    return { accounts: poolAccounts, aux, roles, expectedPriceX64: Q64, expectedFeePpm: 10_000n, expectedDepthPositive: true };
  }
  throw new Error(`fixture family not in V1 acceptance cohort: ${family}`);
}

function plan(sourceSetId: string, addresses: string[], roles: MimirShadowReadPlan["roles"]): MimirShadowReadPlan {
  const base = { schema: "mimir-shadow-read-plan-v1" as const, addresses, roles };
  return { ...base, planHash: readPlanHashFor(sourceSetId, base) };
}

export interface RawFamilyFixture {
  family: MimirShadowSourceFamily;
  sourceSet: MimirShadowSourceSet;
  snapshot: MimirShadowCoherentSnapshot;
  expected: Readonly<{ priceX64: bigint; feeRatePpm: bigint; depthPositive: boolean; slot: bigint; unixMs: number }>;
  rawSha256: string;
  venue: RawVenueIdentity;
}

export function buildRawFamilyFixture(family: MimirShadowSourceFamily, ordinal = 0, reverseEconomicOrientation = false, quoteMintOverride?: string): RawFamilyFixture {
  if (!["orca-whirlpool", "raydium-clmm", "raydium-cpmm", "meteora-dlmm", "meteora-damm-v2"].includes(family)) throw new Error("unsupported fixture family");
  const mimirProgramId = MIMIR_PROGRAM; const feedId = Buffer.alloc(32, 31 + ordinal);
  const mintLow = pk(10 + ordinal); const mintHigh = pk(30 + ordinal);
  const baseMint = reverseEconomicOrientation ? mintHigh : mintLow; const quoteMint = quoteMintOverride ?? (reverseEconomicOrientation ? mintLow : mintHigh);
  const programId = PROGRAMS[family];
  const venue = venueIdentity(family, baseMint, quoteMint, { pool: pk(50 + ordinal), baseVault: pk(70 + ordinal), quoteVault: pk(90 + ordinal) });
  const { pool, baseVault, quoteVault } = venue;
  const feedConfig = PublicKey.findProgramAddressSync([Buffer.from("feed_config"), feedId], key(mimirProgramId))[0].toBase58();
  const registryVersion = Buffer.alloc(2); const registry = PublicKey.findProgramAddressSync([Buffer.from("mimir_registry"), registryVersion], key(mimirProgramId))[0].toBase58();
  const id = Buffer.alloc(2); id.writeUInt16LE(1); const planVersion = Buffer.alloc(2); planVersion.writeUInt16LE(1);
  const sourcingPlan = PublicKey.findProgramAddressSync([Buffer.from("sourcing_plan"), feedId, id, planVersion], key(mimirProgramId))[0].toBase58();
  const sourceConfig = PublicKey.findProgramAddressSync([Buffer.from("source_config"), feedId, Buffer.from([0])], key(mimirProgramId))[0].toBase58();
  const ringVersion = Buffer.alloc(2); ringVersion.writeUInt16LE(1);
  const sourceRing = PublicKey.findProgramAddressSync([Buffer.from("source_ring"), feedId, Buffer.from([0]), ringVersion], key(mimirProgramId))[0].toBase58();
  const raw = rawPool(family, { ...venue, baseMint, quoteMint });
  const poolAddresses = [pool, baseVault, quoteVault, ...raw.aux];
  const emptyPlan = { schema: "mimir-shadow-read-plan-v1" as const, addresses: poolAddresses, roles: poolAddresses.map((address, index) => role(address, index === 0 ? "pool" : raw.roles.get(address) ?? "aux", 0)), planHash: "0".repeat(64) };
  const source: MimirShadowSource = {
    sourceIndex: 0, family, descriptorId: `raw-${family}`, descriptorHash: sha256Hex(new TextEncoder().encode(`raw-${family}`)), adapterType: ADAPTER[family], adapterVersion: 0, token2022Mint: null,
    programId, sourceConfig, sourceRing, pool, baseMint, quoteMint, baseVault, quoteVault, direction: "quote-per-base", poolReadPlan: emptyPlan,
  };
  const provisional: MimirShadowSourceSet = {
    schema: "mimir-shadow-source-set-v1", sourceSetId: "0".repeat(64), mimirProgramId, programDataSha256: "a".repeat(64),
    feedConfig, registry, sourcingPlan, baseMint, quoteMint, direction: "quote-per-base", requiredSourceCount: 1, sources: [source], readPlan: emptyPlan,
  };
  const sourceSetId = sourceSetIdFor(provisional);
  source.poolReadPlan = plan(sourceSetId, poolAddresses, emptyPlan.roles);
  const addresses = [feedConfig, registry, sourcingPlan, sourceConfig, ...poolAddresses, CLOCK];
  const readRoles = [role(feedConfig, "feed_config"), role(registry, "registry"), role(sourcingPlan, "sourcing_plan"), role(sourceConfig, "source_config", 0), ...emptyPlan.roles, role(CLOCK, "clock")];
  provisional.sourceSetId = sourceSetId; provisional.readPlan = plan(sourceSetId, addresses, readRoles);

  const feed = Buffer.from(CONTROL_BYTES.feed, "base64"); feedId.copy(feed, 16); writeKey(feed, 48, baseMint); writeKey(feed, 80, quoteMint);
  writeKey(feed, 168, sourcingPlan); writeKey(feed, 200, sourcingPlan);
  feed.writeInt32LE(-6, 112); feed[116] = 3; feed[117] = 3; feed[118] = 6; feed[119] = 6;
  feed[120] = 1; feed[121] = 1; feed[122] = 1; feed.writeUInt16LE(1_000, 124); feed.writeUInt16LE(100, 126);
  feed.writeUInt16LE(1_000, 128); feed.writeUInt16LE(64, 130); feed.writeUInt16LE(64, 132);
  const registryData = Buffer.from(CONTROL_BYTES.registry, "base64"); registryData.writeBigUInt64LE(143n, 80); registryData[104] = 0;
  const sourcing = Buffer.from(CONTROL_BYTES.plan, "base64"); feedId.copy(sourcing, 16); sourcing.writeUInt16LE(1, 48); sourcing.writeUInt16LE(1, 50);
  sourcing[52] = 1; sourcing[53] = 0; sourcing[54] = 1; sourcing[55] = 1; sourcing[56] = 1; sourcing[57] = 1;
  sourcing.writeUInt16LE(1_000, 58); sourcing.writeUInt16LE(64, 60); sourcing.writeInt32LE(-6, 64);
  writeKey(sourcing, 68, baseMint); writeKey(sourcing, 100, quoteMint); Buffer.alloc(32, 7).copy(sourcing, 196);
  sourcing.writeBigUInt64LE(143n, 292);
  const sourceData = Buffer.alloc(384); header(sourceData, "MIMIRSRC"); feedId.copy(sourceData, 16); sourceData[48] = 0; sourceData[49] = ADAPTER[family]; sourceData[50] = 0; sourceData[51] = 1;
  sourceData.writeUInt16LE(0, 52); sourceData.writeUInt16LE(0, 60); sourceData.writeUInt16LE(10_000, 70); writeU128(sourceData, 72, 1n); writeU128(sourceData, 88, 1n);
  writeKey(sourceData, 104, programId); writeKey(sourceData, 136, pool); writeKey(sourceData, 168, baseVault); writeKey(sourceData, 200, quoteVault);
  writeKey(sourceData, 232, baseMint); writeKey(sourceData, 264, quoteMint); writeKey(sourceData, 296, TOKEN_PROGRAM); writeKey(sourceData, 328, venue.vaultAuthority);
  sourceData.writeBigUInt64LE(1n, 360); sourceData.writeBigUInt64LE(1n, 368);
  const clock = Buffer.alloc(40); const slot = 1_000n; const unix = 2_000_000_000n; clock.writeBigUInt64LE(slot, 0); clock.writeBigInt64LE(unix, 32);
  const unordered = [account(feedConfig, mimirProgramId, feed), account(registry, mimirProgramId, registryData), account(sourcingPlan, mimirProgramId, sourcing), account(sourceConfig, mimirProgramId, sourceData), ...raw.accounts, account(CLOCK, SYSVAR_OWNER, clock)];
  const byAddress = new Map(unordered.map((entry) => [entry.address, entry]));
  const accounts = addresses.map((address) => byAddress.get(address)!);
  const snapshot = { schema: "mimir-shadow-coherent-snapshot-v1" as const, context: { slot, readAtUnixMs: Number(unix) * 1000, addresses: [...addresses] }, accounts };
  const rawSha256 = sha256Hex(Buffer.concat(accounts.map((entry) => Buffer.from(entry.data))));
  return { family, sourceSet: provisional, snapshot, expected: { priceX64: raw.expectedPriceX64, feeRatePpm: raw.expectedFeePpm, depthPositive: raw.expectedDepthPositive, slot, unixMs: Number(unix) * 1000 }, rawSha256, venue };
}

export interface Token2022Fixture extends RawFamilyFixture {
  readonly selectedBase: boolean;
  readonly effectiveTimestamp: bigint;
  readonly rawPriceX64: bigint;
}

function buildToken2022Fixture(family: "raydium-clmm" | "meteora-dlmm", selectedSide: "base" | "quote", unixTimestamp = 2_000_000_000n): Token2022Fixture {
  const base = buildRawFamilyFixture(family, selectedSide === "base" ? 40 : 41);
  const selectedBase = selectedSide === "base";
  const selectedMint = selectedBase ? base.sourceSet.baseMint : base.sourceSet.quoteMint;
  const source = base.sourceSet.sources[0]!;
  const sourceSet = createMimirShadowSourceSet({
    mimirProgramId: base.sourceSet.mimirProgramId,
    programDataSha256: base.sourceSet.programDataSha256,
    feedConfig: base.sourceSet.feedConfig,
    registry: base.sourceSet.registry,
    sourcingPlan: base.sourceSet.sourcingPlan,
    baseMint: base.sourceSet.baseMint,
    quoteMint: base.sourceSet.quoteMint,
    direction: base.sourceSet.direction,
    requiredSourceCount: base.sourceSet.requiredSourceCount,
    sources: [{
      sourceIndex: source.sourceIndex,
      family: source.family,
      descriptorId: source.descriptorId,
      descriptorHash: source.descriptorHash,
      adapterType: source.adapterType,
      adapterVersion: 1,
      token2022Mint: selectedMint,
      programId: source.programId,
      sourceConfig: source.sourceConfig,
      sourceRing: source.sourceRing,
      pool: source.pool,
      baseMint: source.baseMint,
      quoteMint: source.quoteMint,
      baseVault: source.baseVault,
      quoteVault: source.quoteVault,
      direction: source.direction,
      poolReadPlan: {
        addresses: [...source.poolReadPlan.addresses, selectedMint],
        roles: [...source.poolReadPlan.roles.map(({ address, role }) => ({ address, role })), { address: selectedMint, role: "token2022_mint" }],
      },
    }],
  });
  const accounts = new Map(base.snapshot.accounts.map((entry) => [entry.address, {
    address: entry.address,
    owner: entry.owner,
    lamports: entry.lamports,
    executable: entry.executable,
    data: new Uint8Array(entry.data),
  }]));
  const sourceConfig = accounts.get(sourceSet.sources[0]!.sourceConfig)!;
  const sourceConfigData = Buffer.from(sourceConfig.data);
  sourceConfigData.writeUInt16LE(1, 52); writeKey(sourceConfigData, 296, TOKEN_2022_PROGRAM);
  sourceConfig.data = new Uint8Array(sourceConfigData);
  const registry = accounts.get(sourceSet.registry)!;
  const registryData = Buffer.from(registry.data);
  registryData.writeBigUInt64LE(143n, 80); registryData.writeUInt16LE(3, 106 + source.adapterType * 2);
  registry.data = new Uint8Array(registryData);
  const selectedVault = selectedBase ? sourceSet.sources[0]!.baseVault : sourceSet.sources[0]!.quoteVault;
  const selectedAmount = family === "meteora-dlmm"
    ? Buffer.from(accounts.get(selectedVault)!.data).readBigUInt64LE(64)
    : selectedBase ? 100_000_000n : 200_000_000n;
  const vault = accounts.get(selectedVault)!;
  vault.owner = TOKEN_2022_PROGRAM;
  vault.data = new Uint8Array(tokenData(selectedMint, base.venue.vaultAuthority, selectedAmount));
  accounts.set(selectedMint, account(selectedMint, TOKEN_2022_PROGRAM, token2022MintData(2_000_000_000n)));
  const clock = accounts.get(CLOCK)!;
  const clockData = Buffer.from(clock.data);
  clockData.writeBigInt64LE(unixTimestamp, 32); clock.data = new Uint8Array(clockData);
  const snapshot = {
    schema: "mimir-shadow-coherent-snapshot-v1" as const,
    context: { slot: base.snapshot.context.slot, readAtUnixMs: Number(unixTimestamp) * 1000, addresses: [...sourceSet.readPlan.addresses] },
    accounts: sourceSet.readPlan.addresses.map((address) => accounts.get(address)!),
  };
  const rawPriceX64 = base.expected.priceX64;
  const effectiveTimestamp = 2_000_000_000n;
  const transitioned = unixTimestamp >= effectiveTimestamp;
  const priceX64 = selectedBase
    ? (transitioned ? rawPriceX64 / 2n : rawPriceX64)
    : (transitioned ? rawPriceX64 * 2n : rawPriceX64);
  const rawSha256 = sha256Hex(Buffer.concat(snapshot.accounts.map((entry) => Buffer.from(entry.data))));
  return {
    ...base,
    sourceSet,
    snapshot,
    expected: { ...base.expected, priceX64 },
    rawSha256,
    selectedBase,
    effectiveTimestamp,
    rawPriceX64,
  };
}

export function buildToken2022ClmmFixture(selectedSide: "base" | "quote", unixTimestamp = 2_000_000_000n): Token2022Fixture {
  return buildToken2022Fixture("raydium-clmm", selectedSide, unixTimestamp);
}

export function buildToken2022DlmmFixture(selectedSide: "base" | "quote", unixTimestamp = 2_000_000_000n): Token2022Fixture {
  return buildToken2022Fixture("meteora-dlmm", selectedSide, unixTimestamp);
}

export const V1_RAW_FAMILIES = ["orca-whirlpool", "raydium-clmm", "raydium-cpmm", "meteora-dlmm", "meteora-damm-v2"] as const;
