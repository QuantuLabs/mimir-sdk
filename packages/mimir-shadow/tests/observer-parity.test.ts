import assert from "node:assert/strict";
import test from "node:test";
import { PublicKey as Web3PublicKey } from "@solana/web3.js";
import { calculateMimirShadowPrice, createMimirShadowSourceSet, MIMIR_SHADOW_ENGINE_PROVENANCE, readMimirShadowPriceOnce } from "../src/index.js";
import { validateCalculationInput } from "../src/internal/accounts.js";
import { computeShadowSnapshotJson } from "../src/internal/core.js";
import { cpmmDepthTo50BpsNative } from "../src/internal/cpmm.js";
import { observeExtractedSource } from "../src/internal/observe.js";
import { PublicKey } from "../src/internal/public-key.js";
import { serializeCurrentSourceRing } from "../src/internal/ring.js";
import { validateCoreResultJson } from "../src/internal/result.js";
import { V1_RAW_FAMILIES, buildRawFamilyFixture, buildToken2022ClmmFixture, buildToken2022DlmmFixture, type RawFamilyFixture, type Token2022Fixture } from "./fixtures/raw-family-fixtures.js";

function coreExecution(
  fixture: RawFamilyFixture,
  currentObservationProjection = true,
  mutate?: (input: Record<string, any>) => void,
) {
  const validated = validateCalculationInput(fixture.sourceSet, fixture.snapshot);
  const source = validated.sources[0]!;
  const parts = observeExtractedSource({
    reads: validated.reads,
    source,
    baseDecimals: validated.controls.baseDecimals,
    quoteDecimals: validated.controls.quoteDecimals,
    clockSlot: Number(validated.controls.clockSlot),
    unixTimestamp: validated.controls.clockUnixTimestamp,
  })!;
  const ring = serializeCurrentSourceRing({ feedId: validated.controls.feedId, planData: validated.controls.planData, source, parts, slot: validated.controls.clockSlot });
  const coreAccounts = ["feed_config", "registry", "sourcing_plan"].map((role, index) => {
    const address = [fixture.sourceSet.feedConfig, fixture.sourceSet.registry, fixture.sourceSet.sourcingPlan][index]!;
    const entry = validated.accountsByAddress.get(address)!;
    return { role, pubkey: Array.from(new PublicKey(address).toBytes()), owner: Array.from(new PublicKey(entry.owner).toBytes()), lamports: Number(entry.lamports), executable: entry.executable, data: Array.from(entry.data) };
  });
  const publicSource = fixture.sourceSet.sources[0]!;
  const sourceConfig = validated.accountsByAddress.get(publicSource.sourceConfig)!;
  coreAccounts.push({ role: "source_config", pubkey: Array.from(new PublicKey(publicSource.sourceConfig).toBytes()), owner: Array.from(new PublicKey(sourceConfig.owner).toBytes()), lamports: Number(sourceConfig.lamports), executable: sourceConfig.executable, data: Array.from(sourceConfig.data) });
  coreAccounts.push({ role: "source_ring", pubkey: Array.from(new PublicKey(publicSource.sourceRing).toBytes()), owner: Array.from(new PublicKey(fixture.sourceSet.mimirProgramId).toBytes()), lamports: 1, executable: false, data: Array.from(ring) });
  const coreInput = {
    mimir_program_id: Array.from(new PublicKey(fixture.sourceSet.mimirProgramId).toBytes()),
    clock: { slot: Number(validated.controls.clockSlot), unix_timestamp: Number(validated.controls.clockUnixTimestamp) },
    config: { twap_version: 0, max_twap_age_slots: 5, max_observation_age_slots: validated.controls.maxSourceAgeSlots, current_observation_projection: currentObservationProjection, expected_twap_revision: null, expected_prev_twap_revision: "0", expected_new_twap_revision: "1", expected_prev_snapshot_revision: "0", expected_snapshot_revision: "1" },
    accounts: coreAccounts,
  };
  mutate?.(coreInput);
  const raw = computeShadowSnapshotJson(JSON.stringify(coreInput));
  return { validated, source, parts, coreInput, raw, parsed: JSON.parse(raw) as { status: string; error_code: string | null; snapshot: Record<string, unknown> | null } };
}

function merklePlan(input: Record<string, any>): void {
  const plan = input.accounts.find((account: any) => account.role === "sourcing_plan").data as number[];
  plan[301] = 1;
  plan[302] = 1;
  plan[303] = 0;
}

function fixtureAccount(fixture: RawFamilyFixture, address: string) {
  const found = fixture.snapshot.accounts.find((entry) => entry.address === address);
  assert.ok(found, `missing ${address}`);
  return found;
}

function programFeedConfigV1(fixture: RawFamilyFixture): Buffer {
  const v0 = fixtureAccount(fixture, fixture.sourceSet.feedConfig).data;
  assert.equal(v0.length, 320);
  const v1 = Buffer.alloc(352);
  Buffer.from(v0).copy(v1);
  v1.writeUInt16LE(1, 8);
  v1.writeUInt16LE(352, 10);
  new Web3PublicKey(fixture.sourceSet.baseMint).toBuffer().copy(v1, 320);
  return v1;
}

function derived(program: string, seeds: Buffer[]): string {
  return Web3PublicKey.findProgramAddressSync(seeds, new Web3PublicKey(program))[0].toBase58();
}

const PUMP_SWAP_PROGRAM = new PublicKey("pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA");
const PUMP_PROGRAM = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");
const PUMP_FEE_PROGRAM = new PublicKey("pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ");
const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const TOKEN_2022_PROGRAM = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
const SPL_NATIVE_MINT = new PublicKey("So11111111111111111111111111111111111111112");
const PUMP_NATIVE_MINT_2022 = new PublicKey("9pan9bMn5HatX4EJdBwg9VgCa7Uz5HL8N1m5D3NdXejP");
const USDC_MINT = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const [PUMP_GLOBAL_CONFIG] = PublicKey.findProgramAddressSync([Buffer.from("global_config")], PUMP_SWAP_PROGRAM);
const [PUMP_FEE_CONFIG, PUMP_FEE_CONFIG_BUMP] = PublicKey.findProgramAddressSync(
  [Buffer.from("fee_config"), PUMP_SWAP_PROGRAM.toBuffer()],
  PUMP_FEE_PROGRAM,
);

function writeI128(data: Buffer, offset: number, value: bigint): void {
  const raw = BigInt.asUintN(128, value);
  data.writeBigUInt64LE(raw & ((1n << 64n) - 1n), offset);
  data.writeBigUInt64LE(raw >> 64n, offset + 8);
}

function pumpAccount(owner: PublicKey, data: Buffer): { info: { data: Buffer; executable: false; lamports: number; owner: PublicKey }; slot: number } {
  return { info: { data, executable: false, lamports: 1, owner }, slot: 1 };
}

function pumpVault(mint: PublicKey, owner: PublicKey, amount: bigint): Buffer {
  const data = Buffer.alloc(165);
  mint.toBuffer().copy(data, 0);
  owner.toBuffer().copy(data, 32);
  data.writeBigUInt64LE(amount, 64);
  data[108] = 1;
  return data;
}

function pumpMint(supply: bigint): Buffer {
  const data = Buffer.alloc(82);
  data.writeBigUInt64LE(supply, 36);
  data[44] = 0;
  data[45] = 1;
  return data;
}

function pumpTlv(type: number, value: Buffer): Buffer {
  const tlv = Buffer.alloc(4 + value.length);
  tlv.writeUInt16LE(type, 0);
  tlv.writeUInt16LE(value.length, 2);
  value.copy(tlv, 4);
  return tlv;
}

function pumpToken2022MetadataMint(mint: PublicKey, supply: bigint): Buffer {
  const base = pumpMint(supply);
  const pointer = Buffer.alloc(64);
  mint.toBuffer().copy(pointer, 32);
  const metadata = Buffer.concat([Buffer.alloc(32), mint.toBuffer(), Buffer.alloc(16)]);
  const extensions = Buffer.concat([pumpTlv(18, pointer), pumpTlv(19, metadata)]);
  const data = Buffer.alloc(166 + extensions.length);
  base.copy(data);
  data[165] = 1;
  extensions.copy(data, 166);
  return data;
}

function pumpToken2022Vault(mint: PublicKey, authority: PublicKey, amount: bigint): Buffer {
  const data = Buffer.alloc(170);
  mint.toBuffer().copy(data, 0);
  authority.toBuffer().copy(data, 32);
  data.writeBigUInt64LE(amount, 64);
  data[108] = 1;
  data[165] = 2;
  data.writeUInt16LE(7, 166);
  return data;
}

function pumpFees(lp: bigint, protocol: bigint, creator: bigint): Buffer {
  const data = Buffer.alloc(24);
  data.writeBigUInt64LE(lp, 0);
  data.writeBigUInt64LE(protocol, 8);
  data.writeBigUInt64LE(creator, 16);
  return data;
}

function pumpFeeConfig(args: {
  flat?: readonly [bigint, bigint, bigint];
  tiers?: readonly (readonly [bigint, bigint, bigint, bigint])[];
  stableTiers?: readonly (readonly [bigint, bigint, bigint, bigint])[];
  exotic?: readonly [bigint, bigint, bigint];
  allocationLength?: number;
}): Buffer {
  const flat = args.flat ?? [5n, 6n, 7n];
  const tiers = args.tiers ?? [[100_000n, 10n, 20n, 30n], [200_000n, 20n, 30n, 40n]];
  const stableTiers = args.stableTiers ?? [];
  const exoticOffset = 69 + tiers.length * 40 + 4 + stableTiers.length * 40;
  const data = Buffer.alloc(args.allocationLength ?? exoticOffset);
  Buffer.from([143, 52, 146, 187, 219, 123, 76, 155]).copy(data, 0);
  data[8] = PUMP_FEE_CONFIG_BUMP;
  data.fill(1, 9, 41);
  pumpFees(...flat).copy(data, 41);
  data.writeUInt32LE(tiers.length, 65);
  tiers.forEach(([threshold, lp, protocol, creator], index) => {
    const offset = 69 + index * 40;
    data.writeBigUInt64LE(threshold & ((1n << 64n) - 1n), offset);
    data.writeBigUInt64LE(threshold >> 64n, offset + 8);
    pumpFees(lp, protocol, creator).copy(data, offset + 16);
  });
  const stableCountOffset = 69 + tiers.length * 40;
  data.writeUInt32LE(stableTiers.length, stableCountOffset);
  stableTiers.forEach(([threshold, lp, protocol, creator], index) => {
    const offset = stableCountOffset + 4 + index * 40;
    data.writeBigUInt64LE(threshold & ((1n << 64n) - 1n), offset);
    data.writeBigUInt64LE(threshold >> 64n, offset + 8);
    pumpFees(lp, protocol, creator).copy(data, offset + 16);
  });
  if (args.allocationLength === 4_097) {
    pumpFees(...(args.exotic ?? [0n, 0n, 0n])).copy(data, exoticOffset);
  }
  return data;
}

function pumpGlobalConfig(args: {
  length?: 940 | 949;
  disableFlags?: number;
  creatorFeeEnabled?: number;
  maxCreatorFeeBps?: bigint;
} = {}): Buffer {
  const data = Buffer.alloc(args.length ?? 949);
  Buffer.from([149, 8, 156, 202, 160, 252, 176, 217]).copy(data, 0);
  data.writeBigUInt64LE(10n, 40);
  data.writeBigUInt64LE(20n, 48);
  data[56] = args.disableFlags ?? 0;
  data.writeBigUInt64LE(30n, 313);
  data.writeBigUInt64LE(0n, 899);
  if (data.length === 949) {
    data[940] = args.creatorFeeEnabled ?? 0;
    data.writeBigUInt64LE(args.maxCreatorFeeBps ?? 10_000n, 941);
  }
  return data;
}

function pumpObserverFixture(args: {
  canonical?: boolean;
  coinCreatorDefault?: boolean;
  quoteReserve?: bigint;
  virtualQuoteReserve?: bigint;
  mayhem?: number;
  cashback?: number;
  disableFlags?: number;
  quoteMint?: PublicKey;
  globalConfig?: Buffer;
  poolCreatorFeeBps?: bigint;
  canEdit?: number;
  mintSupply?: bigint;
  baseMintData?: Buffer;
  baseMintOwner?: PublicKey;
  quoteMintData?: Buffer;
  quoteMintOwner?: PublicKey;
  baseVaultData?: Buffer;
  baseReserve?: bigint;
  adapterVersion?: 0 | 1;
  token2022Metadata?: boolean;
  token2022Mint?: string;
  adapterType?: number;
  direction?: number;
  feeOwner?: PublicKey;
  feeData?: Buffer;
  inverse?: boolean;
} = {}) {
  const baseMint = new PublicKey(Buffer.alloc(32, 201));
  const quoteMint = args.quoteMint ?? SPL_NATIVE_MINT;
  const adapterVersion = args.adapterVersion ?? 0;
  const baseVault = new PublicKey(Buffer.alloc(32, 203));
  const quoteVault = new PublicKey(Buffer.alloc(32, 204));
  const [canonicalCreator] = PublicKey.findProgramAddressSync(
    [Buffer.from("pool-authority"), baseMint.toBuffer()],
    PUMP_PROGRAM,
  );
  const creator = args.canonical === false ? new PublicKey(Buffer.alloc(32, 205)) : canonicalCreator;
  const index = 0;
  const indexBytes = Buffer.alloc(2);
  indexBytes.writeUInt16LE(index);
  const [pool, bump] = PublicKey.findProgramAddressSync(
    [Buffer.from("pool"), indexBytes, creator.toBuffer(), baseMint.toBuffer(), quoteMint.toBuffer()],
    PUMP_SWAP_PROGRAM,
  );
  const poolData = Buffer.alloc(300);
  Buffer.from([241, 154, 109, 4, 17, 177, 109, 188]).copy(poolData, 0);
  poolData[8] = bump;
  poolData.writeUInt16LE(index, 9);
  creator.toBuffer().copy(poolData, 11);
  baseMint.toBuffer().copy(poolData, 43);
  quoteMint.toBuffer().copy(poolData, 75);
  baseVault.toBuffer().copy(poolData, 139);
  quoteVault.toBuffer().copy(poolData, 171);
  if (!args.coinCreatorDefault) new PublicKey(Buffer.alloc(32, 206)).toBuffer().copy(poolData, 211);
  poolData[243] = args.mayhem ?? 0;
  poolData[244] = args.cashback ?? 0;
  writeI128(poolData, 245, args.virtualQuoteReserve ?? 50_000n);
  poolData.writeBigUInt64LE(args.poolCreatorFeeBps ?? 0n, 261);
  poolData[269] = args.canEdit ?? 0;
  const reads = new Map([
    [pool.toBase58(), pumpAccount(PUMP_SWAP_PROGRAM, poolData)],
    [baseVault.toBase58(), pumpAccount(adapterVersion === 1 ? TOKEN_2022_PROGRAM : TOKEN_PROGRAM,
      args.baseVaultData ?? (adapterVersion === 1
        ? pumpToken2022Vault(baseMint, pool, args.baseReserve ?? 1_000_000n)
        : pumpVault(baseMint, pool, args.baseReserve ?? 1_000_000n)))],
    [quoteVault.toBase58(), pumpAccount(TOKEN_PROGRAM, pumpVault(quoteMint, pool, args.quoteReserve ?? 50_000n))],
    [baseMint.toBase58(), pumpAccount(args.baseMintOwner ?? (adapterVersion === 1 ? TOKEN_2022_PROGRAM : TOKEN_PROGRAM),
      args.baseMintData ?? (adapterVersion === 1 && args.token2022Metadata !== false
        ? pumpToken2022MetadataMint(baseMint, args.mintSupply ?? 1_000_000n)
        : pumpMint(args.mintSupply ?? 1_000_000n)))],
    [PUMP_GLOBAL_CONFIG.toBase58(), pumpAccount(PUMP_SWAP_PROGRAM, args.globalConfig ?? pumpGlobalConfig({ disableFlags: args.disableFlags }))],
    [PUMP_FEE_CONFIG.toBase58(), pumpAccount(args.feeOwner ?? PUMP_FEE_PROGRAM, args.feeData ?? pumpFeeConfig({}))],
  ]);
  if (adapterVersion === 1) {
    reads.set(quoteMint.toBase58(), pumpAccount(args.quoteMintOwner ?? TOKEN_PROGRAM, args.quoteMintData ?? pumpMint(1n)));
  }
  const sourceBaseMint = (args.inverse ? quoteMint : baseMint).toBase58();
  const source = {
    cursorId: "pump", sourceIndex: 0, adapterType: args.adapterType ?? 6, adapterVersion,
    token2022Mint: args.token2022Mint ?? (adapterVersion === 1 ? sourceBaseMint : null),
    mimirAdapterType: args.adapterType ?? 6, mainnetPoolFamily: "pumpswap" as const, adapterTypeLabel: "PumpSwap",
    status: 0, direction: args.direction ?? 1, sourceConfig: new PublicKey(Buffer.alloc(32, 207)).toBase58(),
    sourceRing: new PublicKey(Buffer.alloc(32, 208)).toBase58(), programId: PUMP_SWAP_PROGRAM.toBase58(),
    sourceAddress: pool.toBase58(), activityAddress: pool.toBase58(), activityAddresses: [pool.toBase58()],
    baseVault: (args.inverse ? quoteVault : baseVault).toBase58(), quoteVault: (args.inverse ? baseVault : quoteVault).toBase58(),
    baseMint: (args.inverse ? quoteMint : baseMint).toBase58(), quoteMint: (args.inverse ? baseMint : quoteMint).toBase58(),
    tokenProgram: (adapterVersion === 1 ? TOKEN_2022_PROGRAM : TOKEN_PROGRAM).toBase58(),
    baseTokenProgram: (adapterVersion === 1 ? TOKEN_2022_PROGRAM : TOKEN_PROGRAM).toBase58(),
    quoteTokenProgram: TOKEN_PROGRAM.toBase58(), vaultAuthority: pool.toBase58(),
    routeCorrelationGroup: 1, maxSourceWeightBps: 10_000, minLiquidityNative: "1", minDepthTo50BpsNative: "1",
    sourceConfigRevision: "1", sourceSetRevision: "1",
  };
  return { reads, source };
}

function assertCanonicalFixtureGraph(fixture: RawFamilyFixture): void {
  const source = fixture.sourceSet.sources[0]!;
  const registry = Buffer.from(fixtureAccount(fixture, fixture.sourceSet.registry).data);
  const sourcingPlan = Buffer.from(fixtureAccount(fixture, fixture.sourceSet.sourcingPlan).data);
  assert.equal(registry.readBigUInt64LE(80), 143n);
  assert.equal(sourcingPlan.readBigUInt64LE(292), 143n);
  assert.equal(source.pool, fixture.venue.pool);
  assert.equal(source.baseVault, fixture.venue.baseVault);
  assert.equal(source.quoteVault, fixture.venue.quoteVault);
  const sourceConfig = Buffer.from(fixtureAccount(fixture, source.sourceConfig).data);
  assert.equal(new Web3PublicKey(sourceConfig.subarray(328, 360)).toBase58(), fixture.venue.vaultAuthority);
  assert.equal(new Web3PublicKey(Buffer.from(fixtureAccount(fixture, source.baseVault).data).subarray(32, 64)).toBase58(), fixture.venue.vaultAuthority);
  assert.equal(new Web3PublicKey(Buffer.from(fixtureAccount(fixture, source.quoteVault).data).subarray(32, 64)).toBase58(), fixture.venue.vaultAuthority);

  if (fixture.family === "raydium-cpmm") {
    const configIndex = Buffer.from([0, 1]);
    const config = derived(source.programId, [Buffer.from("amm_config"), configIndex]);
    const pool = derived(source.programId, [Buffer.from("pool"), new Web3PublicKey(config).toBuffer(), new Web3PublicKey(fixture.venue.venueMintA).toBuffer(), new Web3PublicKey(fixture.venue.venueMintB).toBuffer()]);
    assert.equal(fixture.venue.config, config); assert.equal(source.pool, pool);
    assert.equal(fixture.venue.vaultAuthority, derived(source.programId, [Buffer.from("vault_and_lp_mint_auth_seed")]));
    assert.equal(fixture.venue.lpMint, derived(source.programId, [Buffer.from("pool_lp_mint"), new Web3PublicKey(pool).toBuffer()]));
    assert.equal(fixture.venue.observation, derived(source.programId, [Buffer.from("observation"), new Web3PublicKey(pool).toBuffer()]));
    assert.equal(fixtureAccount(fixture, pool).data.length, 637);
    assert.equal(fixtureAccount(fixture, config).data.length, 236);
    assert.equal(fixtureAccount(fixture, fixture.venue.observation!).data.length, 4_483);
  }
  if (fixture.family === "meteora-dlmm") {
    const pair = derived(source.programId, [new Web3PublicKey(fixture.venue.venueMintA).toBuffer(), new Web3PublicKey(fixture.venue.venueMintB).toBuffer(), Buffer.from([25, 0]), Buffer.from([25, 0])]);
    assert.equal(source.pool, pair);
    assert.equal(fixture.venue.oracle, derived(source.programId, [Buffer.from("oracle"), new Web3PublicKey(pair).toBuffer()]));
    assert.equal(fixture.venue.venueVaultA, derived(source.programId, [new Web3PublicKey(pair).toBuffer(), new Web3PublicKey(fixture.venue.venueMintA).toBuffer()]));
    assert.equal(fixture.venue.venueVaultB, derived(source.programId, [new Web3PublicKey(pair).toBuffer(), new Web3PublicKey(fixture.venue.venueMintB).toBuffer()]));
    const pairData = Buffer.from(fixtureAccount(fixture, pair).data);
    assert.equal(pairData.length, 904); assert.equal(pairData[34], 2);
    for (const index of [-1, 0]) {
      const encoded = Buffer.alloc(8); encoded.writeBigInt64LE(BigInt(index));
      assert.equal(fixtureAccount(fixture, derived(source.programId, [Buffer.from("bin_array"), new Web3PublicKey(pair).toBuffer(), encoded])).data.length, 10_136);
    }
  }
  if (fixture.family === "meteora-damm-v2") {
    const index = Buffer.alloc(8); index.writeBigUInt64LE(1n);
    const config = derived(source.programId, [Buffer.from("config"), index]);
    const pool = derived(source.programId, [Buffer.from("pool"), new Web3PublicKey(config).toBuffer(), new Web3PublicKey(fixture.venue.venueMintA).toBuffer(), new Web3PublicKey(fixture.venue.venueMintB).toBuffer()]);
    assert.equal(fixture.venue.config, config); assert.equal(source.pool, pool);
    assert.equal(fixture.venue.vaultAuthority, derived(source.programId, [Buffer.from("pool_authority")]));
    assert.equal(fixture.venue.venueVaultA, derived(source.programId, [Buffer.from("token_vault"), new Web3PublicKey(fixture.venue.venueMintA).toBuffer(), new Web3PublicKey(pool).toBuffer()]));
    assert.equal(fixture.venue.venueVaultB, derived(source.programId, [Buffer.from("token_vault"), new Web3PublicKey(fixture.venue.venueMintB).toBuffer(), new Web3PublicKey(pool).toBuffer()]));
    assert.equal(fixtureAccount(fixture, pool).data.length, 1_112);
    assert.equal(fixtureAccount(fixture, config).data.length, 328);
  }
}

test("PumpSwap price uses virtual quote while real-reserve depth and liquidity are orientation-correct", () => {
  const observe = (inverse: boolean, virtualQuoteReserve: bigint) => {
    const fixture = pumpObserverFixture({ inverse, virtualQuoteReserve });
    return observeExtractedSource({
      reads: fixture.reads, source: fixture.source, baseDecimals: 0, quoteDecimals: 0,
      clockSlot: 1, unixTimestamp: 1n,
    })!;
  };
  for (const inverse of [false, true]) {
    const virtualReserves = [-25_000n, 0n, 50_000n] as const;
    const [negative, zero, positive] = virtualReserves.map((virtual) => observe(inverse, virtual));
    for (const [index, parts] of [negative, zero, positive].entries()) {
      const effectiveQuote = 50_000n + virtualReserves[index]!;
      assert.equal(
        parts.priceX64,
        inverse
          ? (1_000_000n << 64n) / effectiveQuote
          : (effectiveQuote << 64n) / 1_000_000n,
      );
    }
    assert.notEqual(negative.priceX64, zero.priceX64);
    assert.notEqual(zero.priceX64, positive.priceX64);
    assert.equal(negative.depthTo50BpsNative, zero.depthTo50BpsNative);
    assert.equal(zero.depthTo50BpsNative, positive.depthTo50BpsNative);
    assert.equal(negative.liquidityNative, zero.liquidityNative);
    assert.equal(zero.liquidityNative, positive.liquidityNative);
  }
  const inverse = observe(true, 50_000n);
  assert.equal(inverse.depthTo50BpsNative, cpmmDepthTo50BpsNative(50_000n, 1_000_000n));
});

test("PumpSwap V1 validates metadata-only base mints and Token-2022 vaults on every pool class", () => {
  const observe = (fixture: ReturnType<typeof pumpObserverFixture>) => observeExtractedSource({
    reads: fixture.reads, source: fixture.source, baseDecimals: 0, quoteDecimals: 0,
    clockSlot: 1, unixTimestamp: 123n,
  })!;
  const metadata = pumpObserverFixture({ adapterVersion: 1 });
  const metadataParts = observe(metadata);
  assert.equal(metadataParts.priceX64, (100_000n << 64n) / 1_000_000n);
  assert.equal(metadataParts.baseReserve, 1_000_000n);
  assert.equal(metadataParts.cap.feeRatePpm, 6_000n);

  const baseMint = new PublicKey(metadata.source.baseMint);
  const authority = new PublicKey(metadata.source.vaultAuthority);
  const metadataOnly165Vault = pumpObserverFixture({
    adapterVersion: 1,
    baseVaultData: pumpVault(baseMint, authority, 1_000_000n),
  });
  assert.equal(observe(metadataOnly165Vault).priceX64, metadataParts.priceX64);

  const extensionFree = pumpObserverFixture({ adapterVersion: 1, token2022Metadata: false });
  assert.equal(observe(extensionFree).priceX64, metadataParts.priceX64);
  const extensionFree165Vault = pumpObserverFixture({
    adapterVersion: 1,
    token2022Metadata: false,
    baseVaultData: pumpVault(baseMint, authority, 1_000_000n),
  });
  assert.throws(() => observe(extensionFree165Vault), "extension-free mint and 165-byte vault");
  const paddedVault = pumpObserverFixture({
    adapterVersion: 1,
    baseVaultData: Buffer.concat([
      pumpToken2022Vault(baseMint, authority, 1_000_000n),
      Buffer.alloc(5),
    ]),
  });
  assert.throws(() => observe(paddedVault), "padded Token-2022 vault");
  assert.equal(observe(pumpObserverFixture({ adapterVersion: 1, canonical: false })).cap.feeRatePpm, 1_800n);

  const wrongPointer = pumpToken2022MetadataMint(baseMint, 1_000_000n);
  Buffer.alloc(32, 99).copy(wrongPointer, 202);
  const malformedMintTlv = pumpToken2022MetadataMint(baseMint, 1_000_000n);
  malformedMintTlv.writeUInt16LE(0xffff, 168);
  const malformedVaultTlv = pumpToken2022Vault(baseMint, new PublicKey(metadata.source.vaultAuthority), 1_000_000n);
  malformedVaultTlv.writeUInt16LE(0xffff, 168);
  const economicExtension = Buffer.concat([
    pumpToken2022MetadataMint(baseMint, 1_000_000n),
    pumpTlv(12, Buffer.alloc(32)),
  ]);
  const wrongQuoteDecimals = pumpMint(1n);
  wrongQuoteDecimals[44] = 1;
  const badAuthority = pumpToken2022Vault(baseMint, new PublicKey(Buffer.alloc(32, 98)), 1_000_000n);
  const emptySupply = pumpToken2022MetadataMint(baseMint, 0n);
  for (const [label, fixture] of [
    ["base mint owner", pumpObserverFixture({ adapterVersion: 1, baseMintOwner: TOKEN_PROGRAM })],
    ["economic extension", pumpObserverFixture({ adapterVersion: 1, baseMintData: economicExtension })],
    ["malformed mint TLV", pumpObserverFixture({ adapterVersion: 1, baseMintData: malformedMintTlv })],
    ["mismatched metadata pointer", pumpObserverFixture({ adapterVersion: 1, baseMintData: wrongPointer })],
    ["malformed vault TLV", pumpObserverFixture({ adapterVersion: 1, baseVaultData: malformedVaultTlv })],
    ["zero base reserve", pumpObserverFixture({ adapterVersion: 1, baseReserve: 0n })],
    ["vault authority", pumpObserverFixture({ adapterVersion: 1, baseVaultData: badAuthority })],
    ["quote mint owner", pumpObserverFixture({ adapterVersion: 1, quoteMintOwner: TOKEN_2022_PROGRAM })],
    ["quote mint length", pumpObserverFixture({ adapterVersion: 1, quoteMintData: Buffer.alloc(83) })],
    ["quote mint decimals", pumpObserverFixture({ adapterVersion: 1, quoteMintData: wrongQuoteDecimals })],
    ["inverse pool orientation", pumpObserverFixture({ adapterVersion: 1, inverse: true })],
    ["mayhem zero supply", pumpObserverFixture({ adapterVersion: 1, mayhem: 1, canonical: false, baseMintData: emptySupply })],
    ["selected quote mint", pumpObserverFixture({ adapterVersion: 1, token2022Mint: SPL_NATIVE_MINT.toBase58() })],
    ["wrong adapter", pumpObserverFixture({ adapterVersion: 1, adapterType: 5 })],
    ["wrong direction", pumpObserverFixture({ adapterVersion: 1, direction: 0 })],
  ]) {
    assert.throws(() => observe(fixture), label);
  }
});

test("PumpSwap uses effective reserves for official tiers, flat fees, and creator defaults", () => {
  for (const [effectiveQuote, expectedPpm] of [[90_000n, 6_000n], [100_000n, 6_000n], [250_000n, 9_000n]] as const) {
    const fixture = pumpObserverFixture({ quoteReserve: 50_000n, virtualQuoteReserve: effectiveQuote - 50_000n });
    const parts = observeExtractedSource({
      reads: fixture.reads, source: fixture.source, baseDecimals: 0, quoteDecimals: 0,
      clockSlot: 1, unixTimestamp: 1n,
    })!;
    assert.equal(parts.priceX64, (effectiveQuote << 64n) / 1_000_000n);
    assert.equal(parts.quoteReserve, effectiveQuote);
    assert.equal(parts.cap.feeRatePpm, expectedPpm);
    assert.equal(parts.depthTo50BpsNative, cpmmDepthTo50BpsNative(1_000_000n, 50_000n));
  }

  const flat = pumpObserverFixture({ canonical: false });
  const flatParts = observeExtractedSource({ reads: flat.reads, source: flat.source, baseDecimals: 0, quoteDecimals: 0, clockSlot: 1, unixTimestamp: 1n })!;
  assert.equal(flatParts.cap.feeRatePpm, 1_800n);

  const noCreator = pumpObserverFixture({ coinCreatorDefault: true });
  const noCreatorParts = observeExtractedSource({ reads: noCreator.reads, source: noCreator.source, baseDecimals: 0, quoteDecimals: 0, clockSlot: 1, unixTimestamp: 1n })!;
  assert.equal(noCreatorParts.cap.feeRatePpm, 3_000n);

  const componentFees = [10n, 20n, 30n].map((bps) => (101n * bps + 9_999n) / 10_000n);
  assert.deepEqual(componentFees, [1n, 1n, 1n]);
  assert.equal(componentFees.reduce((sum, fee) => sum + fee, 0n), 3n);
});

test("PumpSwap flags preserve economics while lifecycle and fee authority fail closed", () => {
  const baseline = pumpObserverFixture();
  const cashback = pumpObserverFixture({ cashback: 1 });
  const mayhem = pumpObserverFixture({ mayhem: 1 });
  const observe = (fixture: ReturnType<typeof pumpObserverFixture>) => observeExtractedSource({
    reads: fixture.reads, source: fixture.source, baseDecimals: 0, quoteDecimals: 0,
    clockSlot: 1, unixTimestamp: 1n,
  })!;
  assert.deepEqual(observe(cashback), observe(baseline));
  assert.equal(observe(mayhem).cap.feeRatePpm, 9_000n);

  for (const fixture of [
    pumpObserverFixture({ disableFlags: 1 << 3 }),
    pumpObserverFixture({ disableFlags: 1 << 4 }),
    pumpObserverFixture({ disableFlags: 1 << 5 }),
    pumpObserverFixture({ feeOwner: PUMP_SWAP_PROGRAM }),
    pumpObserverFixture({ feeData: Buffer.alloc(69) }),
    pumpObserverFixture({ mayhem: 2 }),
    pumpObserverFixture({ cashback: 2 }),
    pumpObserverFixture({ canEdit: 2 }),
    pumpObserverFixture({ virtualQuoteReserve: -50_000n }),
    pumpObserverFixture({ virtualQuoteReserve: (1n << 127n) - 1n }),
  ]) {
    assert.throws(() => observe(fixture));
  }
});

test("PumpSwap current fee allocations select quote classes, mayhem tiers, and creator overrides", () => {
  const feeData = pumpFeeConfig({
    stableTiers: [[100_000n, 31n, 32n, 33n]],
    exotic: [21n, 22n, 23n],
    allocationLength: 4_097,
  });
  const globalConfig = pumpGlobalConfig({
    length: 949,
    creatorFeeEnabled: 1,
    maxCreatorFeeBps: 100n,
  });
  const observe = (fixture: ReturnType<typeof pumpObserverFixture>) => observeExtractedSource({
    reads: fixture.reads, source: fixture.source, baseDecimals: 0, quoteDecimals: 0,
    clockSlot: 1, unixTimestamp: 1n,
  })!;

  for (const quoteMint of [
    SPL_NATIVE_MINT,
    PUMP_NATIVE_MINT_2022,
    new PublicKey(Buffer.alloc(32)),
  ]) {
    assert.equal(observe(pumpObserverFixture({ quoteMint, feeData, globalConfig })).cap.feeRatePpm, 6_000n);
  }
  assert.equal(observe(pumpObserverFixture({ quoteMint: USDC_MINT, feeData, globalConfig })).cap.feeRatePpm, 9_600n);
  assert.equal(observe(pumpObserverFixture({ quoteMint: new PublicKey("EPjFWdd5AufqSSqeM2qfQzybapC8G4wEGGkZwyTDt1v"), feeData, globalConfig })).cap.feeRatePpm, 6_600n);
  assert.equal(observe(pumpObserverFixture({ quoteMint: new PublicKey(Buffer.alloc(32, 209)), feeData, globalConfig })).cap.feeRatePpm, 6_600n);
  assert.equal(observe(pumpObserverFixture({ quoteMint: new PublicKey(Buffer.alloc(32, 209)), feeData: pumpFeeConfig({ allocationLength: 4_097 }), globalConfig })).cap.feeRatePpm, 1_800n);
  assert.equal(observe(pumpObserverFixture({ quoteMint: USDC_MINT, feeData: pumpFeeConfig({ allocationLength: 4_097 }), globalConfig })).cap.feeRatePpm, 6_000n);

  const creatorOverride = pumpObserverFixture({
    feeData,
    globalConfig,
    poolCreatorFeeBps: 500n,
  });
  assert.equal(observe(creatorOverride).cap.feeRatePpm, 53_000n);
  const defaultCreator = pumpObserverFixture({
    feeData,
    globalConfig,
    poolCreatorFeeBps: 500n,
    coinCreatorDefault: true,
  });
  assert.equal(observe(defaultCreator).cap.feeRatePpm, 3_000n);
  assert.equal(observe(pumpObserverFixture({
    feeData,
    globalConfig: pumpGlobalConfig({ length: 940 }),
    poolCreatorFeeBps: 500n,
  })).cap.feeRatePpm, 6_000n);
  assert.equal(observe(pumpObserverFixture({ mayhem: 1, feeData, globalConfig })).cap.feeRatePpm, 9_000n);
  assert.deepEqual(
    observe(pumpObserverFixture({ canEdit: 1, feeData, globalConfig })),
    observe(pumpObserverFixture({ feeData, globalConfig })),
  );

  const invalidMayhemMints = [
    { baseMintOwner: PUMP_FEE_PROGRAM },
    { baseMintData: Buffer.alloc(81) },
    { baseMintData: (() => { const data = pumpMint(1_000_000n); data[45] = 0; return data; })() },
    { baseMintData: (() => { const data = pumpMint(1_000_000n); data[44] = 1; return data; })() },
    { baseMintData: pumpMint(0n) },
  ];
  for (const mint of invalidMayhemMints) {
    assert.throws(() => observe(pumpObserverFixture({ mayhem: 1, feeData, globalConfig, ...mint })));
  }
});

test("PumpSwap fee config accepts only zero allocation padding", () => {
  const compact = pumpFeeConfig({});
  const padded = pumpFeeConfig({ allocationLength: 4_073 });
  const observe = (feeData: Buffer, feeOwner = PUMP_FEE_PROGRAM) => {
    const fixture = pumpObserverFixture({ feeData, feeOwner });
    return observeExtractedSource({
      reads: fixture.reads, source: fixture.source, baseDecimals: 0, quoteDecimals: 0,
      clockSlot: 1, unixTimestamp: 1n,
    })!;
  };

  assert.deepEqual(observe(padded), observe(compact));

  const nonzeroTail = Buffer.from(padded);
  nonzeroTail[nonzeroTail.length - 1] = 1;
  const current = pumpFeeConfig({ exotic: [21n, 22n, 23n], allocationLength: 4_097 });
  const truncatedCurrent = current.subarray(0, current.length - 1);
  const zeroExoticCurrent = pumpFeeConfig({ allocationLength: 4_097 });
  const invalidAdmin = pumpFeeConfig({});
  invalidAdmin.fill(0, 9, 41);
  const invalidBump = pumpFeeConfig({});
  invalidBump[8] = (invalidBump[8]! + 1) % 256;
  const excessiveRegularTiers = pumpFeeConfig({});
  excessiveRegularTiers.writeUInt32LE(33, 65);
  for (const [data, owner] of [
    [nonzeroTail, PUMP_FEE_PROGRAM],
    [truncatedCurrent, PUMP_FEE_PROGRAM],
    [invalidAdmin, PUMP_FEE_PROGRAM],
    [invalidBump, PUMP_FEE_PROGRAM],
    [excessiveRegularTiers, PUMP_FEE_PROGRAM],
    [compact.subarray(0, 68), PUMP_FEE_PROGRAM],
    [compact.subarray(0, 69 + 40), PUMP_FEE_PROGRAM],
    [compact, PUMP_SWAP_PROGRAM],
  ] as const) {
    assert.throws(() => observe(data, owner));
  }
  assert.ok(observe(current));
  assert.ok(observe(zeroExoticCurrent));
});

test("PumpSwap global config accepts only current allocations and strict booleans", () => {
  const observe = (globalConfig: Buffer) => {
    const fixture = pumpObserverFixture({ globalConfig });
    return observeExtractedSource({
      reads: fixture.reads, source: fixture.source, baseDecimals: 0, quoteDecimals: 0,
      clockSlot: 1, unixTimestamp: 1n,
    })!;
  };
  assert.ok(observe(pumpGlobalConfig({ length: 940 })));
  assert.ok(observe(pumpGlobalConfig({ length: 949 })));

  for (const offset of [417, 642, 939, 940]) {
    const invalid = pumpGlobalConfig({ length: 949 });
    invalid[offset] = 2;
    assert.throws(() => observe(invalid));
  }
  const invalidMaximum = pumpGlobalConfig({ length: 949 });
  invalidMaximum.writeBigUInt64LE(10_001n, 941);
  assert.throws(() => observe(invalidMaximum));
  for (const invalidLength of [321, 941, 948]) {
    assert.throws(() => observe(pumpGlobalConfig({ length: 949 }).subarray(0, invalidLength)));
  }
  assert.throws(() => observe(Buffer.concat([pumpGlobalConfig({ length: 949 }), Buffer.alloc(1)])));
});

test("package-local public-key and PDA derivation matches Web3 authority", () => {
  const programs = [
    "11111111111111111111111111111111",
    "GqGbSz8rncAyJRpDgJ1RN7vBvkaAi3dXRF4xNQfFuMVe",
    "whirLbMiicVdio4qvUfM5KAg6CtR3SXYpRZyLSgHMzY",
  ];
  const cohorts = [
    [Buffer.from("feed_config"), Buffer.alloc(32, 7)],
    [Buffer.from("source_config"), Buffer.alloc(32, 11), Buffer.from([4])],
    [Buffer.from("tick_array"), Buffer.alloc(32, 19), Buffer.from([255, 255, 255, 255])],
  ];
  for (const program of programs) for (const seeds of cohorts) {
    const expected = Web3PublicKey.findProgramAddressSync(seeds, new Web3PublicKey(program));
    const actual = PublicKey.findProgramAddressSync(seeds, new PublicKey(program));
    assert.equal(actual[0].toBase58(), expected[0].toBase58());
    assert.equal(actual[1], expected[1]);
  }
});

test("public calculation accepts canonical FeedConfig V1 and rejects malformed layout tuples", () => {
  const fixture = buildRawFamilyFixture("orca-whirlpool");
  const v1 = programFeedConfigV1(fixture);
  const calculateWith = (data: Buffer) => {
    const candidate = structuredClone(fixture) as RawFamilyFixture;
    fixtureAccount(candidate, candidate.sourceSet.feedConfig).data = new Uint8Array(data);
    return calculateMimirShadowPrice({ sourceSet: candidate.sourceSet, snapshot: candidate.snapshot, evaluatedAtUnixMs: candidate.expected.unixMs });
  };
  const assertLive = (data: Buffer) => {
    const result = calculateWith(data);
    assert.equal(result.status, "live");
    if (result.status === "live") assert.equal(result.priceX64, fixture.expected.priceX64);
  };
  const reject = (data: Buffer) => assert.notEqual(calculateWith(data).status, "live");

  assertLive(Buffer.from(fixtureAccount(fixture, fixture.sourceSet.feedConfig).data));
  assertLive(v1);

  const zeroIdentity = Buffer.from(v1); zeroIdentity.fill(0, 320);
  const v0WithV1Length = Buffer.from(v1); v0WithV1Length.writeUInt16LE(0, 8);
  const v1WithV0Length = Buffer.from(v1.subarray(0, 320)); v1WithV0Length.writeUInt16LE(320, 10);
  const wrongHeader = Buffer.from(v1); wrongHeader.writeUInt16LE(320, 10);
  const unknownVersion = Buffer.from(v1); unknownVersion.writeUInt16LE(2, 8);
  for (const malformed of [zeroIdentity, v0WithV1Length, v1WithV0Length, wrongHeader, Buffer.concat([v1, Buffer.of(1)]), unknownVersion]) reject(malformed);
});

test("five V1 raw-account families execute through the public API and embedded WASM", () => {
  for (const [ordinal, family] of V1_RAW_FAMILIES.entries()) {
    const fixture = buildRawFamilyFixture(family, ordinal);
    const validated = validateCalculationInput(fixture.sourceSet, fixture.snapshot);
    assert.equal(validated.sources.length, 1, family);
    const source = validated.sources[0]!;
    const parts = observeExtractedSource({
      reads: validated.reads,
      source,
      baseDecimals: validated.controls.baseDecimals,
      quoteDecimals: validated.controls.quoteDecimals,
      clockSlot: Number(validated.controls.clockSlot),
      unixTimestamp: validated.controls.clockUnixTimestamp,
    });
    assert.ok(parts, family);
    assert.equal(parts.priceX64, fixture.expected.priceX64, `${family}: observer price`);
    assert.equal(parts.cap.feeRatePpm, fixture.expected.feeRatePpm, `${family}: fee`);
    assert.equal(parts.depthTo50BpsNative > 0n, fixture.expected.depthPositive, `${family}: depth`);
    assert.equal(source.baseMint, fixture.sourceSet.baseMint, `${family}: base orientation`);
    assert.equal(source.quoteMint, fixture.sourceSet.quoteMint, `${family}: quote orientation`);
    assert.equal(source.baseVault, fixture.sourceSet.sources[0]!.baseVault, `${family}: base vault`);
    assert.equal(source.quoteVault, fixture.sourceSet.sources[0]!.quoteVault, `${family}: quote vault`);
    const poolAccount = validated.accountsByAddress.get(source.sourceAddress)!;
    assert.equal(poolAccount.owner, source.programId, `${family}: pool owner`);
    assert.ok(poolAccount.data.length > 0, `${family}: allocation`);
    assert.notDeepEqual(Array.from(poolAccount.data.subarray(0, 8)), Array(8).fill(0), `${family}: discriminator`);

    const ring = serializeCurrentSourceRing({
      feedId: validated.controls.feedId,
      planData: validated.controls.planData,
      source,
      parts,
      slot: validated.controls.clockSlot,
    });
    assert.equal(ring.length, 384, `${family}: ring length`);
    assert.equal(Buffer.from(ring).readUInt16LE(50), 0, `${family}: ring version`);
    const core = coreExecution(fixture, true, merklePlan).parsed;
    assert.equal(core.status, "ok", `${family}: ${core.error_code}`);
    assert.ok(core.snapshot, family);

    const result = calculateMimirShadowPrice({ sourceSet: fixture.sourceSet, snapshot: fixture.snapshot, evaluatedAtUnixMs: fixture.expected.unixMs });
    assert.equal(result.status, "live", `${family}: ${result.status === "live" ? "" : `${result.reasonCode}; coreKeys=${Object.keys(core.snapshot).sort().join(",")}`}`);
    if (result.status !== "live") continue;
    assert.deepEqual(result, {
      status: "live", freshness: "fresh",
      baseMint: fixture.sourceSet.baseMint, quoteMint: fixture.sourceSet.quoteMint,
      sourceSetId: fixture.sourceSet.sourceSetId, mimirProgramId: fixture.sourceSet.mimirProgramId,
      programDataSha256: fixture.sourceSet.programDataSha256, direction: "quote-per-base",
      priceX64: BigInt(core.snapshot.price_x64 as string), priceMantissa: BigInt(core.snapshot.price_mantissa as string),
      priceExponent: core.snapshot.price_exponent, confidenceBps: core.snapshot.confidence_bps,
      dispersionBps: core.snapshot.dispersion_bps,
      ...(parts.cap.capEligible ? {
        maxRecommendedNotional: BigInt(core.snapshot.max_recommended_notional as string),
        manipulationCostFloor: BigInt(core.snapshot.manipulation_cost_floor as string),
      } : {}),
      sourceMask: BigInt(core.snapshot.source_mask as string),
      sourceCount: core.snapshot.source_count, requiredSourceCount: 1, computedSlot: fixture.expected.slot,
      computedAtUnixMs: fixture.expected.unixMs, readAtUnixMs: fixture.expected.unixMs,
      oldestSourceActivitySlot: BigInt(core.snapshot.oldest_source_activity_slot as string),
      validUntilSlot: BigInt(core.snapshot.valid_until_slot as string),
      provenance: MIMIR_SHADOW_ENGINE_PROVENANCE, nextReadPlan: fixture.sourceSet.readPlan,
    }, `${family}: complete public result`);
    assert.equal(result.priceX64, fixture.expected.priceX64, `${family}: exact integer price`);
  }
});

test("quality-ranked N5 assembles canonical core source positions", () => {
  const spreads = [4, 2, 1, 3, 10];
  const fixtures = spreads.map((_, index) => buildRawFamilyFixture("orca-whirlpool", index));
  const base = fixtures[0]!;
  const feed = structuredClone(fixtureAccount(base, base.sourceSet.feedConfig));
  const registry = structuredClone(fixtureAccount(base, base.sourceSet.registry));
  const sourcingPlan = structuredClone(fixtureAccount(base, base.sourceSet.sourcingPlan));
  const clockAddress = base.sourceSet.readPlan.addresses.at(-1)!;
  const clock = structuredClone(fixtureAccount(base, clockAddress));
  const feedData = Buffer.from(feed.data); feedData[120] = 5; feedData[121] = 1; feedData[122] = 1; feed.data = feedData;
  const planData = Buffer.from(sourcingPlan.data); planData[55] = 5; planData[56] = 1; planData[57] = 1; sourcingPlan.data = planData;
  const feedId = feedData.subarray(16, 48);
  const program = new Web3PublicKey(base.sourceSet.mimirProgramId);
  const baseMint = new Web3PublicKey(base.sourceSet.baseMint).toBuffer();
  const quoteMint = new Web3PublicKey(base.sourceSet.quoteMint).toBuffer();
  const accounts = new Map([[feed.address, feed], [registry.address, registry], [sourcingPlan.address, sourcingPlan], [clock.address, clock]]);
  const sources = fixtures.map((fixture, sourceIndex) => {
    const source = fixture.sourceSet.sources[0]!;
    const pool = structuredClone(fixtureAccount(fixture, source.pool));
    const poolData = Buffer.from(pool.data); poolData.writeUInt16LE(spreads[sourceIndex]!, 41); baseMint.copy(poolData, 101); quoteMint.copy(poolData, 181); pool.data = poolData;
    const baseVault = structuredClone(fixtureAccount(fixture, source.baseVault));
    const baseVaultData = Buffer.from(baseVault.data); baseMint.copy(baseVaultData); baseVault.data = baseVaultData;
    const quoteVault = structuredClone(fixtureAccount(fixture, source.quoteVault));
    const quoteVaultData = Buffer.from(quoteVault.data); quoteMint.copy(quoteVaultData); quoteVault.data = quoteVaultData;
    const tickAccounts = source.poolReadPlan.addresses.slice(3).map((address, tickIndex) => {
      const tick = structuredClone(fixtureAccount(fixture, address));
      const start = (tickIndex - 1) * spreads[sourceIndex]! * 88;
      const [key] = Web3PublicKey.findProgramAddressSync([Buffer.from("tick_array"), new Web3PublicKey(source.pool).toBuffer(), Buffer.from(start.toString())], new Web3PublicKey(source.programId));
      const data = Buffer.from(tick.data); data.writeInt32LE(start, 8); tick.address = key.toBase58(); tick.data = data; return tick;
    });
    for (const account of [pool, baseVault, quoteVault, ...tickAccounts]) accounts.set(account.address, account);
    const [sourceConfig, sourceConfigBump] = Web3PublicKey.findProgramAddressSync([Buffer.from("source_config"), feedId, Buffer.from([sourceIndex])], program);
    const ringVersion = Buffer.alloc(2); ringVersion.writeUInt16LE(1);
    const [sourceRing] = Web3PublicKey.findProgramAddressSync([Buffer.from("source_ring"), feedId, Buffer.from([sourceIndex]), ringVersion], program);
    const sourceConfigAccount = structuredClone(fixtureAccount(fixture, source.sourceConfig));
    const sourceData = Buffer.from(sourceConfigAccount.data); feedId.copy(sourceData, 16); sourceData[48] = sourceIndex;
    sourceData.writeUInt16LE(sourceIndex + 1, 60); sourceData.writeUInt16LE(2_000, 70); baseMint.copy(sourceData, 232); quoteMint.copy(sourceData, 264); sourceData[376] = sourceConfigBump;
    sourceConfigAccount.address = sourceConfig.toBase58(); sourceConfigAccount.owner = base.sourceSet.mimirProgramId; sourceConfigAccount.data = sourceData;
    accounts.set(sourceConfigAccount.address, sourceConfigAccount);
    const poolAddresses = [pool.address, baseVault.address, quoteVault.address, ...tickAccounts.map((account) => account.address)];
    return {
      ...source, sourceIndex, sourceConfig: sourceConfig.toBase58(), sourceRing: sourceRing.toBase58(),
      baseMint: base.sourceSet.baseMint, quoteMint: base.sourceSet.quoteMint,
      poolReadPlan: { addresses: poolAddresses, roles: poolAddresses.map((address, index) => ({ address, role: index === 0 ? "pool" : index === 1 ? "base_vault" : index === 2 ? "quote_vault" : "aux" })) },
    };
  });
  const sourceSet = createMimirShadowSourceSet({
    mimirProgramId: base.sourceSet.mimirProgramId, programDataSha256: base.sourceSet.programDataSha256,
    feedConfig: feed.address, registry: registry.address, sourcingPlan: sourcingPlan.address,
    baseMint: base.sourceSet.baseMint, quoteMint: base.sourceSet.quoteMint, direction: "quote-per-base",
    requiredSourceCount: 5, sources,
  });
  const snapshot = {
    schema: "mimir-shadow-coherent-snapshot-v1" as const,
    context: { ...base.snapshot.context, addresses: [...sourceSet.readPlan.addresses] },
    accounts: sourceSet.readPlan.addresses.map((address) => accounts.get(address)!),
  };
  const validated = validateCalculationInput(sourceSet, snapshot);
  const rank = validated.sources.map((source) => ({ source, parts: observeExtractedSource({ reads: validated.reads, source, baseDecimals: validated.controls.baseDecimals, quoteDecimals: validated.controls.quoteDecimals, clockSlot: Number(validated.controls.clockSlot), unixTimestamp: validated.controls.clockUnixTimestamp })! }))
    .sort((left, right) => left.parts.confidenceBps - right.parts.confidenceBps || left.parts.spreadBps - right.parts.spreadBps || left.source.sourceIndex - right.source.sourceIndex)
    .map((entry) => entry.source.sourceIndex);
  assert.deepEqual(rank, [2, 1, 3, 0, 4]);
  const result = calculateMimirShadowPrice({ sourceSet, snapshot, evaluatedAtUnixMs: base.expected.unixMs });
  assert.equal(result.status, "live");
  if (result.status === "live") { assert.equal(result.sourceMask, 31n); assert.equal(result.sourceCount, 5); }
  const hostile = structuredClone(snapshot); hostile.accounts.find((account) => account.address === sourceSet.sources[0]!.sourceConfig)!.data[48] = 1;
  assert.notEqual(calculateMimirShadowPrice({ sourceSet, snapshot: hostile, evaluatedAtUnixMs: base.expected.unixMs }).status, "live");
});

test("current projection is explicit, V0-only, and preserves original bindings", () => {
  const fixture = buildRawFamilyFixture("orca-whirlpool");
  assert.equal(coreExecution(fixture, true, merklePlan).parsed.status, "ok");
  assert.equal(coreExecution(fixture, false, merklePlan).parsed.error_code, "INVALID_SOURCE_RING");

  const failure = (mutate: (input: Record<string, any>) => void) => {
    const result = coreExecution(fixture, true, (input) => {
      merklePlan(input);
      mutate(input);
    }).parsed;
    assert.equal(result.status, "error");
    assert.equal(result.snapshot, null);
  };
  const ringData = (input: Record<string, any>) => input.accounts.find((account: any) => account.role === "source_ring").data as number[];
  failure((input) => { ringData(input)[50] = 1; });
  failure((input) => { input.accounts.find((account: any) => account.role === "source_ring").owner[0] ^= 1; });
  failure((input) => { ringData(input)[16] ^= 1; });
  failure((input) => { ringData(input)[168] ^= 1; });
  failure((input) => { ringData(input)[248] ^= 1; });
  failure((input) => { ringData(input)[280] ^= 1; });
  failure((input) => { ringData(input).fill(0, 88, 104); });
  failure((input) => {
    const ring = input.accounts.find((account: any) => account.role === "source_ring");
    const source = input.accounts.find((account: any) => account.role === "source_config");
    input.accounts.push(structuredClone(source), structuredClone(ring));
  });
  failure((input) => {
    const stale = BigInt(input.clock.slot - input.config.max_observation_age_slots - 1);
    const bytes = Buffer.from(ringData(input));
    bytes.writeBigUInt64LE(stale, 64);
    bytes.writeBigUInt64LE(stale, 72);
    bytes.writeBigUInt64LE(stale, 80);
    input.accounts.find((account: any) => account.role === "source_ring").data = Array.from(bytes);
  });
});

test("canonical raw graphs reject fixture-owned mask, PDA, allocation, authority, bin and fee hostiles", () => {
  for (const family of V1_RAW_FAMILIES) assert.doesNotThrow(() => assertCanonicalFixtureGraph(buildRawFamilyFixture(family)));

  const legacyCpmm = structuredClone(buildRawFamilyFixture("raydium-cpmm"));
  const cpmmPool = fixtureAccount(legacyCpmm, legacyCpmm.venue.pool);
  cpmmPool.data = new Uint8Array(Buffer.concat([Buffer.from(cpmmPool.data), Buffer.alloc(104)]));
  assert.notEqual(calculateMimirShadowPrice({ sourceSet: legacyCpmm.sourceSet, snapshot: legacyCpmm.snapshot, evaluatedAtUnixMs: legacyCpmm.expected.unixMs }).status, "live");

  const devnetOrca = structuredClone(buildRawFamilyFixture("orca-whirlpool"));
  Buffer.from([217, 51, 106, 61, 244, 143, 54, 30, 87, 6, 230, 156, 60, 182, 182, 217, 23, 116, 228, 121, 53, 200, 82, 109, 229, 160, 245, 159, 33, 90, 35, 106])
    .copy(fixtureAccount(devnetOrca, devnetOrca.venue.pool).data, 8);
  assert.notEqual(calculateMimirShadowPrice({ sourceSet: devnetOrca.sourceSet, snapshot: devnetOrca.snapshot, evaluatedAtUnixMs: devnetOrca.expected.unixMs }).status, "live");

  const wrongMask = structuredClone(buildRawFamilyFixture("orca-whirlpool")) as any;
  Buffer.from(wrongMask.snapshot.accounts.find((entry: any) => entry.address === wrongMask.sourceSet.registry).data).writeBigUInt64LE(15n, 80);
  const registryData = wrongMask.snapshot.accounts.find((entry: any) => entry.address === wrongMask.sourceSet.registry).data as Uint8Array;
  new DataView(registryData.buffer, registryData.byteOffset, registryData.byteLength).setBigUint64(80, 15n, true);
  assert.throws(() => assertCanonicalFixtureGraph(wrongMask));
  assert.notEqual(calculateMimirShadowPrice({ sourceSet: wrongMask.sourceSet, snapshot: wrongMask.snapshot, evaluatedAtUnixMs: wrongMask.expected.unixMs }).status, "live");

  const missingBin = structuredClone(buildRawFamilyFixture("meteora-dlmm")) as any;
  const negativeBin = missingBin.snapshot.accounts.find((entry: any) => entry.address !== missingBin.venue.pool && Buffer.from(entry.data).readBigInt64LE?.(8) === -1n);
  assert.ok(negativeBin); negativeBin.data = new Uint8Array();
  assert.notEqual(calculateMimirShadowPrice({ sourceSet: missingBin.sourceSet, snapshot: missingBin.snapshot, evaluatedAtUnixMs: missingBin.expected.unixMs }).status, "live");

  const wrongFee = structuredClone(buildRawFamilyFixture("meteora-dlmm")) as any;
  fixtureAccount(wrongFee, wrongFee.venue.pool).data[34] = 0;
  assert.throws(() => assertCanonicalFixtureGraph(wrongFee));
  assert.equal(coreExecution(wrongFee).parts.cap.feeRatePpm, 6n);

  for (const family of ["raydium-cpmm", "meteora-damm-v2"] as const) {
    const wrongAuthority = structuredClone(buildRawFamilyFixture(family)) as any;
    new Web3PublicKey(wrongAuthority.venue.pool).toBuffer().copy(Buffer.from(fixtureAccount(wrongAuthority, wrongAuthority.venue.baseVault).data), 32);
    const vaultData = fixtureAccount(wrongAuthority, wrongAuthority.venue.baseVault).data;
    new Web3PublicKey(wrongAuthority.venue.pool).toBuffer().copy(vaultData, 32);
    assert.throws(() => assertCanonicalFixtureGraph(wrongAuthority));
    assert.notEqual(calculateMimirShadowPrice({ sourceSet: wrongAuthority.sourceSet, snapshot: wrongAuthority.snapshot, evaluatedAtUnixMs: wrongAuthority.expected.unixMs }).status, "live");

    const wrongAllocation = structuredClone(buildRawFamilyFixture(family)) as any;
    fixtureAccount(wrongAllocation, wrongAllocation.venue.config).data = new Uint8Array(64);
    assert.throws(() => assertCanonicalFixtureGraph(wrongAllocation));

    const wrongPda = structuredClone(buildRawFamilyFixture(family)) as any;
    wrongPda.venue.pool = wrongPda.sourceSet.baseMint;
    assert.throws(() => assertCanonicalFixtureGraph(wrongPda));
  }
});

test("DAMM v2 activation compares slot mode with Clock slot, timestamp mode with Clock time, and rejects unknown modes", () => {
  const observable = (type: number, point: (slot: bigint, time: bigint) => bigint) => {
    const fixture = structuredClone(buildRawFamilyFixture("meteora-damm-v2")) as any;
    const validated = validateCalculationInput(fixture.sourceSet, fixture.snapshot);
    const data = validated.reads.get(validated.sources[0]!.sourceAddress)!.info!.data;
    data.writeBigUInt64LE(point(validated.controls.clockSlot, validated.controls.clockUnixTimestamp), 472);
    data[480] = type;
    try {
      return observeExtractedSource({ reads: validated.reads, source: validated.sources[0]!, baseDecimals: validated.controls.baseDecimals, quoteDecimals: validated.controls.quoteDecimals, clockSlot: Number(validated.controls.clockSlot), unixTimestamp: validated.controls.clockUnixTimestamp }) != null;
    } catch {
      return false;
    }
  };
  assert.equal(observable(0, (slot) => slot), true);
  assert.equal(observable(0, (slot) => slot + 1n), false);
  assert.equal(observable(1, (_slot, time) => time), true);
  assert.equal(observable(1, (_slot, time) => time + 1n), false);
  assert.equal(observable(2, () => 0n), false);
});

test("raw-sorted DLMM identity preserves reversed economic quote-per-base orientation", () => {
  const fixture = buildRawFamilyFixture("meteora-dlmm", 17, true);
  assert.notEqual(fixture.sourceSet.baseMint, fixture.venue.venueMintA);
  assert.equal(fixture.sourceSet.baseMint, fixture.venue.venueMintB);
  assert.equal(fixture.sourceSet.quoteMint, fixture.venue.venueMintA);
  assertCanonicalFixtureGraph(fixture);
  const execution = coreExecution(fixture);
  assert.equal(execution.parts.priceX64, 1n << 64n);
  assert.equal(execution.parsed.status, "ok");
  const result = calculateMimirShadowPrice({ sourceSet: fixture.sourceSet, snapshot: fixture.snapshot, evaluatedAtUnixMs: fixture.expected.unixMs });
  assert.equal(result.status, "live");
  if (result.status === "live") assert.equal(result.priceX64, 1n << 64n);
});

test("range liquidity is quote-unit capacity in direct and reverse orientation", () => {
  for (const family of ["raydium-clmm", "orca-whirlpool", "meteora-dlmm"] as const) {
    for (const reverse of [false, true]) {
      const fixture = buildRawFamilyFixture(family, reverse ? 18 : 17, reverse);
      if (family === "meteora-dlmm" && reverse) {
        const rawPriceX64 = (1n << 64n) + (25n * (1n << 64n)) / 10_000n;
        const pairData = Buffer.from(fixtureAccount(fixture, fixture.venue.pool).data);
        pairData.writeInt32LE(1, 76);
        fixtureAccount(fixture, fixture.venue.pool).data = new Uint8Array(pairData);
        const encoded = Buffer.alloc(8);
        encoded.writeBigInt64LE(0n);
        const binAddress = derived(fixture.sourceSet.sources[0]!.programId, [
          Buffer.from("bin_array"),
          new Web3PublicKey(fixture.venue.pool).toBuffer(),
          encoded,
        ]);
        const binData = Buffer.from(fixtureAccount(fixture, binAddress).data);
        binData.fill(0, 56, 56 + 144);
        binData.writeBigUInt64LE(11_000_000n, 200);
        binData.writeBigUInt64LE(23_000_000n, 208);
        writeI128(binData, 216, rawPriceX64);
        fixtureAccount(fixture, binAddress).data = new Uint8Array(binData);
        const baseVaultData = Buffer.from(fixtureAccount(fixture, fixture.venue.baseVault).data);
        baseVaultData.writeBigUInt64LE(123_456_789n, 64);
        fixtureAccount(fixture, fixture.venue.baseVault).data = new Uint8Array(baseVaultData);
        const quoteVaultData = Buffer.from(fixtureAccount(fixture, fixture.venue.quoteVault).data);
        quoteVaultData.writeBigUInt64LE(300_000_000n, 64);
        fixtureAccount(fixture, fixture.venue.quoteVault).data = new Uint8Array(quoteVaultData);
      }
      const validated = validateCalculationInput(fixture.sourceSet, fixture.snapshot);
      const source = validated.sources[0]!;
      const observe = (minLiquidityNative: bigint, reads = validated.reads) => observeExtractedSource({
        reads,
        source: { ...source, minLiquidityNative },
        baseDecimals: validated.controls.baseDecimals,
        quoteDecimals: validated.controls.quoteDecimals,
        clockSlot: Number(validated.controls.clockSlot),
        unixTimestamp: validated.controls.clockUnixTimestamp,
      })!;
      const parts = observe(1n);
      const baseValueQuote = (parts.baseReserve * parts.priceX64) / (1n << 64n);
      const expected = [parts.depthTo50BpsNative, parts.quoteReserve, baseValueQuote]
        .reduce((minimum, value) => value < minimum ? value : minimum);
      assert.equal(parts.liquidityNative, expected, `${family} reverse=${reverse}: quote capacity`);
      assert.doesNotThrow(() => observe(expected), `${family} reverse=${reverse}: at threshold`);
      assert.throws(() => observe(expected + 1n), `${family} reverse=${reverse}: below threshold`);
      if (family === "meteora-dlmm" && reverse) {
        const oldMetric = parts.baseReserve < parts.quoteReserve ? parts.baseReserve : parts.quoteReserve;
        assert.notEqual(parts.priceX64, 1n << 64n, "reverse DLMM fixture must exercise inversion");
        assert.notEqual(parts.liquidityNative, oldMetric, "old raw-reserve metric must fail");
      }
      if (family === "raydium-clmm") {
        const poolData = Buffer.from(fixtureAccount(fixture, source.sourceAddress).data);
        const tickSpacing = poolData.readUInt16LE(235);
        const currentTick = poolData.readInt32LE(269);
        const span = tickSpacing * 60;
        const activeStart = Math.floor(currentTick / span) * span;
        const arrayStarts = [activeStart - span, activeStart, activeStart + span];
        const arrayAddresses = arrayStarts.map((start) => {
          const encodedStart = Buffer.alloc(4); encodedStart.writeInt32BE(start);
          return derived(source.programId, [Buffer.from("tick_array"), new Web3PublicKey(source.sourceAddress).toBuffer(), encodedStart]);
        });
        const [lowerAddress, activeAddress, upperAddress] = arrayAddresses as [string, string, string];
        const sparseTickReads = (base: typeof validated.reads, addresses: readonly string[]) => {
          const reads = new Map(base);
          for (const address of addresses) {
            const read = reads.get(address)!;
            assert.ok(read.info, `missing initialized fixture row ${address}`);
            reads.set(address, { ...read, info: { ...read.info!, owner: PublicKey.default, executable: false, lamports: 1, data: Buffer.alloc(0) } });
          }
          return reads;
        };
        const sparseLower = observe(1n, sparseTickReads(validated.reads, [lowerAddress]));
        assert.equal(sparseLower.depthTo50BpsNative, parts.depthTo50BpsNative);
        const sparseAll = observe(1n, sparseTickReads(validated.reads, arrayAddresses));
        assert.equal(sparseAll.depthTo50BpsNative, parts.depthTo50BpsNative);
        assert.equal(sparseAll.cap.capEligible, true);

        const crossingReads = new Map(validated.reads);
        const activeRead = crossingReads.get(activeAddress)!;
        assert.ok(activeRead.info);
        const crossingData = Buffer.from(activeRead.info!.data);
        const crossingOffset = 44 + ((currentTick - activeStart) / tickSpacing) * 168;
        crossingData.writeInt32LE(currentTick, crossingOffset);
        writeI128(crossingData, crossingOffset + 4, 1_000_000_000_000_000_000n);
        crossingData.writeBigUInt64LE(1n, crossingOffset + 20);
        crossingReads.set(activeAddress, { ...activeRead, info: { ...activeRead.info!, data: crossingData } });
        const initializedCrossing = observe(1n, crossingReads);
        assert.ok(initializedCrossing.depthTo50BpsNative < parts.depthTo50BpsNative);
        const mixedSparse = observe(1n, sparseTickReads(crossingReads, [lowerAddress, upperAddress]));
        assert.equal(mixedSparse.depthTo50BpsNative, initializedCrossing.depthTo50BpsNative);
        assert.equal(mixedSparse.cap.capEligible, true);

        const assertPriceOnly = (reads: typeof validated.reads, label: string) => {
          const downgraded = observe(1n, reads);
          assert.equal(downgraded.cap.capEligible, false, label);
          assert.equal(downgraded.depthTo50BpsNative, 1n, label);
        };
        const lowerRead = validated.reads.get(lowerAddress)!;
        assert.ok(lowerRead.info);
        const wrongOwner = new Map(validated.reads);
        wrongOwner.set(lowerAddress, { ...lowerRead, info: { ...lowerRead.info!, owner: new PublicKey(Buffer.alloc(32, 1)) } });
        assertPriceOnly(wrongOwner, "wrong tick owner stays price-only");
        const nonemptySystem = new Map(validated.reads);
        nonemptySystem.set(lowerAddress, { ...lowerRead, info: { ...lowerRead.info!, owner: PublicKey.default, data: Buffer.from([1]) } });
        assertPriceOnly(nonemptySystem, "nonempty System tick row stays price-only");
        const executable = new Map(validated.reads);
        executable.set(lowerAddress, { ...lowerRead, info: { ...lowerRead.info!, executable: true } });
        assertPriceOnly(executable, "executable tick row stays price-only");
        const missing = new Map(validated.reads); missing.delete(lowerAddress);
        assertPriceOnly(missing, "missing tick row stays price-only");
        const nullInfo = new Map(validated.reads);
        nullInfo.set(lowerAddress, { ...lowerRead, info: null });
        assertPriceOnly(nullInfo, "null-info tick row stays price-only");
        const failedRead = new Map(validated.reads);
        failedRead.set(lowerAddress, { ...lowerRead, failureReason: "RPC failure" });
        assertPriceOnly(failedRead, "failed tick read stays price-only");
      }
    }
  }
});

test("CAP-v2 exact 35-key boundary accepts authentic output and rejects every hostile class", () => {
  const fixture = buildRawFamilyFixture("orca-whirlpool");
  const authentic = coreExecution(fixture).raw;
  const expected = { sourceMask: 1n, sourceCount: 1, effectiveSourceCount: 1, computedSlot: fixture.expected.slot };
  assert.equal(validateCoreResultJson(authentic, expected).status, "ok");
  assert.deepEqual(validateCoreResultJson('{"status":"error","error_code":"CONTROL","snapshot":null}', expected), { status: "error", errorCode: "CONTROL" });
  const original = JSON.parse(authentic) as { status: string; error_code: null; snapshot: Record<string, any> };
  const rejectMutation = (mutate: (copy: typeof original) => void) => {
    const copy = structuredClone(original); mutate(copy); assert.throws(() => validateCoreResultJson(JSON.stringify(copy), expected), /NONCANONICAL_CORE/);
  };

  const capHostiles: Array<[string, (snapshot: Record<string, any>) => void]> = [
    ["capital floor", (snapshot) => { snapshot.attacker_set_capital_required_floor_native = (BigInt(snapshot.attacker_set_capital_required_floor_native) + 1n).toString(); }],
    ["economic floor", (snapshot) => { snapshot.attacker_set_econ_loss_floor_native = (BigInt(snapshot.attacker_set_econ_loss_floor_native) + 1n).toString(); }],
    ["attacker count", (snapshot) => { snapshot.attacker_set_source_count = 2; }],
    ["attacker weight", (snapshot) => { snapshot.attacker_set_weight_bps = 9_999; }],
    ["attacker mask", (snapshot) => { snapshot.attacker_source_mask = "2"; }],
    ["flags", (snapshot) => { snapshot.cap_model_flags = 1; }],
    ["safety", (snapshot) => { snapshot.cap_model_safety_factor_bps += 1; }],
    ["version", (snapshot) => { snapshot.cap_model_version = 3; }],
    ["effective count", (snapshot) => { snapshot.effective_source_count = 2; }],
    ["band", (snapshot) => { snapshot.econ_loss_band_bps = 51; }],
  ];
  for (const [name, mutate] of capHostiles) assert.doesNotThrow(() => rejectMutation((copy) => mutate(copy.snapshot)), name);

  const capKeys = [
    "attacker_set_capital_required_floor_native", "attacker_set_econ_loss_floor_native", "attacker_set_source_count",
    "attacker_set_weight_bps", "attacker_source_mask", "cap_model_flags", "cap_model_safety_factor_bps",
    "cap_model_version", "effective_source_count", "econ_loss_band_bps",
  ];
  for (const key of capKeys) rejectMutation((copy) => { delete copy.snapshot[key]; });
  rejectMutation((copy) => { copy.snapshot.unknown_cap_field = 1; });
  rejectMutation((copy) => { copy.snapshot.source_mask = "2"; });
  rejectMutation((copy) => { copy.snapshot.risk_tier = 3; });
  rejectMutation((copy) => { copy.snapshot.manipulation_cost_floor = "0"; });
  rejectMutation((copy) => { copy.snapshot.max_recommended_notional = (BigInt(copy.snapshot.max_recommended_notional) + 1n).toString(); });
  rejectMutation((copy) => { copy.snapshot.price_x64 = "01"; });
  rejectMutation((copy) => { copy.snapshot.price_x64 = 1; });
  rejectMutation((copy) => { copy.snapshot.cap_model_version = "2"; });
  rejectMutation((copy) => { copy.snapshot.attacker_source_mask = (1n << 64n).toString(); });
  rejectMutation((copy) => { copy.snapshot.attacker_set_capital_required_floor_native = (1n << 128n).toString(); });
  assert.throws(() => validateCoreResultJson(authentic.replace('"cap_model_version":2', '"cap_model_version":2,"cap_model_version":2'), expected), /NONCANONICAL_CORE_JSON/);
  assert.throws(() => validateCoreResultJson(authentic.replace(/"price_exponent":(-?\d+)/, '"price_exponent":$1e0'), expected), /NONCANONICAL_CORE_JSON/);
  assert.throws(() => validateCoreResultJson(` ${authentic}`, expected), /NONCANONICAL_CORE_JSON/);
  for (const snapshot of [null, [], 1]) {
    assert.throws(() => validateCoreResultJson(JSON.stringify({ status: "ok", error_code: null, snapshot }), expected), /NONCANONICAL_CORE_SNAPSHOT/);
  }
  assert.throws(() => validateCoreResultJson(JSON.stringify({ ...original, extra: 1 }), expected), /NONCANONICAL_CORE_ENVELOPE/);
  assert.throws(() => validateCoreResultJson(JSON.stringify({ status: "error", error_code: null, snapshot: null }), expected), /NONCANONICAL_CORE_ERROR/);
});

function calculateToken2022(fixture: Token2022Fixture) {
  return calculateMimirShadowPrice({
    sourceSet: fixture.sourceSet,
    snapshot: fixture.snapshot,
    evaluatedAtUnixMs: fixture.expected.unixMs,
  });
}

function clonedToken2022(fixture: Token2022Fixture) {
  return structuredClone(fixture) as Token2022Fixture;
}

function accountOf(fixture: Token2022Fixture, address: string) {
  const account = fixture.snapshot.accounts.find((entry) => entry.address === address);
  assert.ok(account, `missing fixture account ${address}`);
  return account;
}

test("Raydium CLMM Token-2022 V1 uses the shared kernel for both orientations and transition boundaries", () => {
  for (const selectedSide of ["base", "quote"] as const) {
    const before = buildToken2022ClmmFixture(selectedSide, 1_999_999_999n);
    const at = buildToken2022ClmmFixture(selectedSide, 2_000_000_000n);
    for (const [label, fixture] of [["before", before], ["at", at]] as const) {
      const result = calculateToken2022(fixture);
      assert.equal(result.status, "live", `${selectedSide}/${label}: ${result.status === "live" ? "" : result.reasonCode}`);
      if (result.status === "live") {
        assert.equal(result.priceX64, fixture.expected.priceX64, `${selectedSide}/${label}: economic price`);
        assert.equal(result.baseMint, fixture.sourceSet.baseMint);
        assert.equal(result.quoteMint, fixture.sourceSet.quoteMint);
      }
    }
  }
});

test("Meteora DLMM Token-2022 V1 uses economic price and preserves raw depth inputs", () => {
  for (const selectedSide of ["base", "quote"] as const) {
    const ordinal = selectedSide === "base" ? 40 : 41;
    const rawParts = coreExecution(buildRawFamilyFixture("meteora-dlmm", ordinal)).parts;
    for (const [label, timestamp] of [["before", 1_999_999_999n], ["at", 2_000_000_000n]] as const) {
      const fixture = buildToken2022DlmmFixture(selectedSide, timestamp);
      const observed = coreExecution(fixture).parts;
      assert.equal(observed.priceX64, fixture.expected.priceX64, `${selectedSide}/${label}: economic price`);
      assert.equal(observed.depthTo50BpsNative, rawParts.depthTo50BpsNative, `${selectedSide}/${label}: raw depth`);
      assert.equal(observed.liquidityNative, rawParts.liquidityNative, `${selectedSide}/${label}: raw reserve conversion`);
      const result = calculateToken2022(fixture);
      assert.equal(result.status, "live", `${selectedSide}/${label}: ${result.status === "live" ? "" : result.reasonCode}`);
      if (result.status === "live") assert.equal(result.priceX64, fixture.expected.priceX64);
    }
  }
});

test("Meteora DLMM Token-2022 V1 rejects unsafe or mismatched selected mint and vault", () => {
  const valid = buildToken2022DlmmFixture("base", 2_000_000_000n);
  const selectedMint = valid.sourceSet.sources[0]!.token2022Mint!;
  const selectedVault = valid.sourceSet.sources[0]!.baseVault;
  const reject = (label: string, mutate: (fixture: Token2022Fixture) => void) => {
    const candidate = clonedToken2022(valid);
    mutate(candidate);
    assert.notEqual(calculateToken2022(candidate).status, "live", label);
  };
  reject("selected mint missing", (fixture) => {
    fixture.snapshot.accounts = fixture.snapshot.accounts.filter((entry) => entry.address !== selectedMint);
    fixture.snapshot.context.addresses = fixture.snapshot.context.addresses.filter((address) => address !== selectedMint);
  });
  reject("selected mint wrong owner", (fixture) => { accountOf(fixture, selectedMint).owner = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"; });
  reject("selected vault wrong owner", (fixture) => { accountOf(fixture, selectedVault).owner = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"; });
  reject("unsafe selected mint extension", (fixture) => {
    const data = Buffer.from(accountOf(fixture, selectedMint).data);
    data.writeUInt16LE(24, 166);
    accountOf(fixture, selectedMint).data = new Uint8Array(data);
  });
});

test("Token-2022 V1 admission and kernel policy failures stay fail-closed", () => {
  const valid = buildToken2022ClmmFixture("base", 2_000_000_000n);
  const selectedMint = valid.sourceSet.sources[0]!.token2022Mint!;
  const selectedVault = valid.sourceSet.sources[0]!.baseVault;
  const registryAddress = valid.sourceSet.registry;
  const sourceConfigAddress = valid.sourceSet.sources[0]!.sourceConfig;
  const reject = (label: string, mutate: (fixture: ReturnType<typeof buildToken2022ClmmFixture>) => void) => {
    const candidate = clonedToken2022(valid);
    mutate(candidate);
    const result = calculateToken2022(candidate);
    assert.notEqual(result.status, "live", label);
  };

  reject("SourceConfig/public adapter version mismatch", (fixture) => {
    const data = Buffer.from(accountOf(fixture, sourceConfigAddress).data);
    data.writeUInt16LE(0, 52);
    accountOf(fixture, sourceConfigAddress).data = new Uint8Array(data);
  });
  reject("classic SourceConfig token program", (fixture) => {
    const data = Buffer.from(accountOf(fixture, sourceConfigAddress).data);
    new Web3PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA").toBuffer().copy(data, 296);
    accountOf(fixture, sourceConfigAddress).data = new Uint8Array(data);
  });
  reject("foreign SourceConfig token program", (fixture) => {
    const data = Buffer.from(accountOf(fixture, sourceConfigAddress).data);
    new Web3PublicKey(Buffer.alloc(32, 88)).toBuffer().copy(data, 296);
    accountOf(fixture, sourceConfigAddress).data = new Uint8Array(data);
  });
  for (const [label, rawMask] of [["raw mask zero", 0], ["raw mask one", 1], ["raw mask two", 2]] as const) {
    reject(label, (fixture) => {
      const data = Buffer.from(accountOf(fixture, registryAddress).data);
      data.writeUInt16LE(rawMask, 108);
      accountOf(fixture, registryAddress).data = new Uint8Array(data);
    });
  }
  reject("absent CLMM adapter bit", (fixture) => {
    const data = Buffer.from(accountOf(fixture, registryAddress).data);
    data.writeBigUInt64LE(1n, 80);
    accountOf(fixture, registryAddress).data = new Uint8Array(data);
  });
  reject("selected mint missing from coherent snapshot", (fixture) => {
    fixture.snapshot.accounts = fixture.snapshot.accounts.filter((entry) => entry.address !== selectedMint);
    fixture.snapshot.context.addresses = fixture.snapshot.context.addresses.filter((address) => address !== selectedMint);
  });
  reject("selected mint wrong owner", (fixture) => {
    accountOf(fixture, selectedMint).owner = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  });
  reject("selected mint executable", (fixture) => {
    accountOf(fixture, selectedMint).executable = true;
  });
  reject("selected vault classic owner", (fixture) => {
    accountOf(fixture, selectedVault).owner = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  });
  reject("both economic vaults Token-2022", (fixture) => {
    const quoteVault = fixture.sourceSet.sources[0]!.quoteVault;
    accountOf(fixture, quoteVault).owner = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
  });
  reject("malformed selected mint policy", (fixture) => {
    accountOf(fixture, selectedMint).data = new Uint8Array(82);
  });
  reject("unsupported selected mint extension", (fixture) => {
    const data = Buffer.from(accountOf(fixture, selectedMint).data);
    data.writeUInt16LE(24, 166);
    accountOf(fixture, selectedMint).data = new Uint8Array(data);
  });
  reject("malformed selected vault policy", (fixture) => {
    accountOf(fixture, selectedVault).data = new Uint8Array(1);
  });
});

test("readMimirShadowPriceOnce performs one finalized coherent read and no retry", async () => {
  const fixture = buildRawFamilyFixture("orca-whirlpool");
  let calls = 0;
  const result = await readMimirShadowPriceOnce({
    sourceSet: fixture.sourceSet,
    evaluatedAtUnixMs: fixture.expected.unixMs,
    reader: {
      async readCoherent(request) {
        calls += 1;
        assert.equal(request.commitment, "finalized");
        assert.deepEqual(request.addresses, fixture.sourceSet.readPlan.addresses);
        return fixture.snapshot;
      },
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.status, "live");
  if (result.status === "live") assert.equal(result.priceX64, 18_446_744_073_709_551_616n);
});
