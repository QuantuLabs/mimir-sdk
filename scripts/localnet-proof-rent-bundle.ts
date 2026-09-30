import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { performance } from "node:perf_hooks";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  ADMIN_CONFIG_HEADER_LEN,
  ADMIN_CONFIG_MAGIC,
  ADMIN_CONFIG_OFFSETS,
  CAP_MODEL_MAX_SOURCES,
  CAP_MODEL_SOURCE_ENTRY_LEN,
  COMPOSITE_COMPONENT_CONFIG_LEN,
  COMPOSITE_COMPONENT_OFFSETS,
  COMPOSITE_CONFIG_OFFSETS,
  COMPOSITE_FEED_CONFIG_HEADER_LEN,
  COMPOSITE_FEED_CONFIG_MAGIC,
  CONFIG_OFFSETS,
  MIMIR_MAINNET_COLA_MINT,
  MIMIR_ORACLE_FLAG_SINGLE_SOURCE_NATIVE_TWAP,
  MIMIR_PROGRAM_ID,
  NATIVE_TWAP_PROOF_HEADER_LEN,
  NATIVE_TWAP_PROOF_MAGIC,
  NATIVE_TWAP_PROOF_OFFSETS,
  PLAN_OFFSETS,
  REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_AND_COMPOSITE_SNAPSHOT_V1_LEN,
  REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_AND_COMPOSITE_SNAPSHOT_V1_TAG,
  REFRESH_SOURCE_RING_FROM_CPMM_LEN,
  RAYDIUM_CPMM_MAINNET_PROGRAM_ID,
  RAYDIUM_CPMM_OBSERVATION_CUMULATIVE_TOKEN0_PRICE_X32_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_CUMULATIVE_TOKEN1_PRICE_X32_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_SEED,
  RAYDIUM_CPMM_OBSERVATION_STATE_DISCRIMINATOR,
  RAYDIUM_CPMM_OBSERVATION_STATE_INDEX_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_STATE_INITIALIZED_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_STATE_LAST_UPDATE_TIMESTAMP_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_STATE_LEN,
  RAYDIUM_CPMM_OBSERVATION_STATE_OBSERVATION_LEN,
  RAYDIUM_CPMM_OBSERVATION_STATE_OBSERVATIONS_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_STATE_POOL_ID_OFFSET,
  RAYDIUM_CPMM_OBSERVATION_TIMESTAMP_OFFSET,
  RAYDIUM_CPMM_POOL_OBSERVATION_KEY_OFFSET,
  RAYDIUM_CPMM_POOL_OFFSET_AMM_CONFIG,
  RAYDIUM_CPMM_POOL_OFFSET_MINT_0_DECIMALS,
  RAYDIUM_CPMM_POOL_OFFSET_MINT_1_DECIMALS,
  RAYDIUM_CPMM_POOL_OFFSET_STATUS,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_MINT,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_PROGRAM,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_VAULT,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_MINT,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_PROGRAM,
  RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_VAULT,
  RAYDIUM_CPMM_POOL_STATE_DISCRIMINATOR,
  RAYDIUM_CPMM_POOL_STATE_LEN,
  RING_OFFSETS,
  RiskTier,
  SOURCE_OFFSETS,
  SourceAdapterType,
  SourceDirection,
  SPL_TOKEN_PROGRAM_ID,
  SOURCE_CAP_ENTRY_OFFSETS,
  TWAP_OFFSETS,
  TwapStatus,
  compactSourceConfigArgsFromHeader,
  computeMintOracleAccountsHash,
  computeMintOraclePlanHash,
  computeMintOracleSourceSetHash,
  createCloseStaleProofOrBucketV1Instruction,
  createRefreshCpmmNativeTwapSourceAndFeedTwapInstruction,
  createUpsertAdminConfigV1Instruction,
  findAdminConfigPda,
  findCompositeFeedConfigPda,
  findCompositeSnapshotPda,
  findFeedConfigPda,
  findFeedTwapPda,
  findNativeTwapProofPda,
  findSourceConfigPda,
  findSourceRingPda,
  findSourcingPlanPda,
} from "../src/index.js";
import {
  buildTestCpmmSourceConfigHeader,
  buildTestFeedConfigHeader,
  buildTestFeedTwapStateHeader,
  buildTestSourcingPlanHeader,
  TEST_FEED_ID,
  TEST_NATIVE_EXCEPTION_HASH,
  TEST_PLAN_ID,
  TEST_PLAN_VERSION,
  TEST_RING_VERSION,
  TEST_TWAP_VERSION,
} from "../src/fixtures.js";
import {
  createLocalnetFixtureUpsertFeedConfigInstruction,
  createLocalnetFixtureUpsertFeedTwapInstruction,
  createLocalnetFixtureUpsertSourceConfigInstruction,
  createLocalnetFixtureUpsertSourcingPlanInstruction,
} from "./localnetFixtureInstructions.js";

process.env.MIMIR_ALLOW_UNVERIFIED_TEST_FIXTURES = "1";

const PROGRAM_ID = process.env.MIMIR_PROGRAM_ID
  ? new PublicKey(process.env.MIMIR_PROGRAM_ID)
  : MIMIR_PROGRAM_ID;
const DEFAULT_RPC_PORT = 8898;
const WINDOW_SECS = 120n;
const RETAINED_BUCKET_TWAP_TOTAL_GAP_SLOTS = 300n;
const RAYDIUM_CPMM_POOL_OFFSET_PROTOCOL_FEES_TOKEN_0 = 341;
const RAYDIUM_CPMM_POOL_OFFSET_PROTOCOL_FEES_TOKEN_1 = 349;
const RAYDIUM_CPMM_POOL_OFFSET_FUND_FEES_TOKEN_0 = 357;
const RAYDIUM_CPMM_POOL_OFFSET_FUND_FEES_TOKEN_1 = 365;
const RAYDIUM_CPMM_POOL_OFFSET_OPEN_TIME = 373;
const RAYDIUM_CPMM_AMM_CONFIG_MIN_LEN = 20;
const RAYDIUM_CPMM_AMM_CONFIG_OFFSET_TRADE_FEE_RATE = 12;
const SPL_TOKEN_ACCOUNT_LEN = 165;
const SPL_TOKEN_ACCOUNT_OFFSET_MINT = 0;
const SPL_TOKEN_ACCOUNT_OFFSET_OWNER = 32;
const SPL_TOKEN_ACCOUNT_OFFSET_AMOUNT = 64;
const SPL_TOKEN_ACCOUNT_OFFSET_STATE = 108;

const FEED_CONFIG_PUBKEY = findFeedConfigPda(TEST_FEED_ID, PROGRAM_ID)[0];
const FEED_TWAP_PUBKEY = findFeedTwapPda(TEST_FEED_ID, TEST_TWAP_VERSION, PROGRAM_ID)[0];
const SOURCE_CONFIG_PUBKEY = findSourceConfigPda(TEST_FEED_ID, 0, PROGRAM_ID)[0];
const SOURCE_RING_PUBKEY = findSourceRingPda(
  TEST_FEED_ID,
  0,
  TEST_RING_VERSION,
  PROGRAM_ID,
)[0];
const SOURCING_PLAN_PUBKEY = findSourcingPlanPda(
  TEST_FEED_ID,
  TEST_PLAN_ID,
  TEST_PLAN_VERSION,
  PROGRAM_ID,
)[0];
const ADMIN_CONFIG_PUBKEY = findAdminConfigPda(1, PROGRAM_ID)[0];

function programSoPath(): string {
  return path.resolve(
    process.env.MIMIR_PROGRAM_SO ??
      "../mimir-program/target/deploy-localnet-fixture/mimir_oracle.so",
  );
}

function writeU16(buf: Buffer, offset: number, value: number): void {
  buf.writeUInt16LE(value, offset);
}

function writeU64(buf: Buffer, offset: number, value: bigint): void {
  buf.writeBigUInt64LE(value, offset);
}

function writeU128(buf: Buffer, offset: number, value: bigint): void {
  buf.writeBigUInt64LE(value & ((1n << 64n) - 1n), offset);
  buf.writeBigUInt64LE(value >> 64n, offset + 8);
}

function writeSourceCapEntryV2(args: {
  data: Buffer;
  tableOffset: number;
  index: number;
  sourceIndex: number;
  flags: number;
  weightBps: number;
  routeCorrelationGroup: number;
  econLossFloorNative: bigint;
  capitalRequiredFloorNative: bigint;
  sourceSetRevision: bigint;
}): void {
  const offset = args.tableOffset + args.index * CAP_MODEL_SOURCE_ENTRY_LEN;
  args.data[offset + SOURCE_CAP_ENTRY_OFFSETS.sourceIndex] = args.sourceIndex;
  args.data[offset + SOURCE_CAP_ENTRY_OFFSETS.flags] = args.flags;
  writeU16(args.data, offset + SOURCE_CAP_ENTRY_OFFSETS.weightBps, args.weightBps);
  writeU16(
    args.data,
    offset + SOURCE_CAP_ENTRY_OFFSETS.routeCorrelationGroup,
    args.routeCorrelationGroup,
  );
  writeU128(
    args.data,
    offset + SOURCE_CAP_ENTRY_OFFSETS.econLossFloorNative,
    args.econLossFloorNative,
  );
  writeU128(
    args.data,
    offset + SOURCE_CAP_ENTRY_OFFSETS.capitalRequiredFloorNative,
    args.capitalRequiredFloorNative,
  );
  writeU64(
    args.data,
    offset + SOURCE_CAP_ENTRY_OFFSETS.sourceSetRevision,
    args.sourceSetRevision,
  );
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function logStep(message: string): void {
  console.error(`[proof-rent ${new Date().toISOString()}] ${message}`);
}

function buildAdminConfigHeader(authority: PublicKey): Buffer {
  const data = Buffer.alloc(ADMIN_CONFIG_HEADER_LEN);
  ADMIN_CONFIG_MAGIC.copy(data, ADMIN_CONFIG_OFFSETS.magic);
  writeU16(data, ADMIN_CONFIG_OFFSETS.version, 1);
  writeU16(data, ADMIN_CONFIG_OFFSETS.headerLen, ADMIN_CONFIG_HEADER_LEN);
  data[ADMIN_CONFIG_OFFSETS.status] = 1;
  data[ADMIN_CONFIG_OFFSETS.bump] = findAdminConfigPda(1, PROGRAM_ID)[1];
  authority.toBuffer().copy(data, ADMIN_CONFIG_OFFSETS.adminAuthority);
  data[ADMIN_CONFIG_OFFSETS.collateralRequired] = 1;
  MIMIR_MAINNET_COLA_MINT.toBuffer().copy(
    data,
    ADMIN_CONFIG_OFFSETS.collateralMint,
  );
  writeU64(data, ADMIN_CONFIG_OFFSETS.collateralAmountRaw, 1n);
  writeU16(data, ADMIN_CONFIG_OFFSETS.compositeOwnerShareBps, 8_000);
  writeU64(data, ADMIN_CONFIG_OFFSETS.compositeRefreshFeeLamports, 1_000n);
  authority.toBuffer().copy(data, ADMIN_CONFIG_OFFSETS.feeTreasury);
  writeU64(data, ADMIN_CONFIG_OFFSETS.configRevision, 1n);
  authority.toBuffer().copy(data, ADMIN_CONFIG_OFFSETS.rentRecoveryDestination);
  return data;
}

function buildCompositeConfigHeader(args: {
  compositeFeedId: Buffer;
  creator: PublicKey;
  quoteMint: Buffer;
  componentFeedIds: readonly Buffer[];
  componentSourceConfigs: readonly PublicKey[];
  bump: number;
}): Buffer {
  const data = Buffer.alloc(COMPOSITE_FEED_CONFIG_HEADER_LEN);
  COMPOSITE_FEED_CONFIG_MAGIC.copy(data, COMPOSITE_CONFIG_OFFSETS.magic);
  writeU16(data, COMPOSITE_CONFIG_OFFSETS.version, 0);
  writeU16(data, COMPOSITE_CONFIG_OFFSETS.headerLen, COMPOSITE_FEED_CONFIG_HEADER_LEN);
  args.compositeFeedId.copy(data, COMPOSITE_CONFIG_OFFSETS.feedId);
  args.creator.toBuffer().copy(data, COMPOSITE_CONFIG_OFFSETS.creator);
  args.quoteMint.copy(data, COMPOSITE_CONFIG_OFFSETS.quoteMint);
  data.writeInt32LE(-6, COMPOSITE_CONFIG_OFFSETS.priceExponent);
  data[COMPOSITE_CONFIG_OFFSETS.status] = 1;
  data[COMPOSITE_CONFIG_OFFSETS.routeabilityCap] = 4;
  data[COMPOSITE_CONFIG_OFFSETS.riskTier] = 0;
  data[COMPOSITE_CONFIG_OFFSETS.componentCount] = 5;
  writeU16(data, COMPOSITE_CONFIG_OFFSETS.maxSnapshotAgeSlots, 500);
  writeU16(data, COMPOSITE_CONFIG_OFFSETS.maxComponentSnapshotAgeSlots, 500);
  writeU16(data, COMPOSITE_CONFIG_OFFSETS.maxComponentConfidenceBps, 10_000);
  writeU16(data, COMPOSITE_CONFIG_OFFSETS.maxComponentDispersionBps, 10_000);
  Buffer.alloc(32, 77).copy(data, COMPOSITE_CONFIG_OFFSETS.componentSetHash);
  writeU64(data, COMPOSITE_CONFIG_OFFSETS.registryEpoch, 1n);
  writeU64(data, COMPOSITE_CONFIG_OFFSETS.configRevision, 1n);
  writeU64(data, COMPOSITE_CONFIG_OFFSETS.adminConfigRevisionAtCreation, 1n);
  data[COMPOSITE_CONFIG_OFFSETS.bump] = args.bump;
  for (let index = 0; index < 5; index += 1) {
    const offset =
      COMPOSITE_CONFIG_OFFSETS.components + index * COMPOSITE_COMPONENT_CONFIG_LEN;
    args.componentFeedIds[index].copy(data, offset + COMPOSITE_COMPONENT_OFFSETS.feedId);
    args.componentSourceConfigs[index]
      .toBuffer()
      .copy(data, offset + COMPOSITE_COMPONENT_OFFSETS.feedConfig);
    writeU128(data, offset + COMPOSITE_COMPONENT_OFFSETS.quantityX64, 1n << 64n);
  }
  return data;
}

function buildTokenAccountData(args: {
  mint: PublicKey;
  owner: PublicKey;
  amount: bigint;
}): Buffer {
  const data = Buffer.alloc(SPL_TOKEN_ACCOUNT_LEN);
  args.mint.toBuffer().copy(data, SPL_TOKEN_ACCOUNT_OFFSET_MINT);
  args.owner.toBuffer().copy(data, SPL_TOKEN_ACCOUNT_OFFSET_OWNER);
  writeU64(data, SPL_TOKEN_ACCOUNT_OFFSET_AMOUNT, args.amount);
  data[SPL_TOKEN_ACCOUNT_OFFSET_STATE] = 1;
  return data;
}

function buildPoolData(args: {
  ammConfig: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  baseMint: PublicKey;
  quoteMint: PublicKey;
  observationState: PublicKey;
}): Buffer {
  const data = Buffer.alloc(RAYDIUM_CPMM_POOL_STATE_LEN);
  RAYDIUM_CPMM_POOL_STATE_DISCRIMINATOR.copy(data, 0);
  args.ammConfig.toBuffer().copy(data, RAYDIUM_CPMM_POOL_OFFSET_AMM_CONFIG);
  args.baseVault.toBuffer().copy(data, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_VAULT);
  args.quoteVault.toBuffer().copy(data, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_VAULT);
  args.baseMint.toBuffer().copy(data, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_MINT);
  args.quoteMint.toBuffer().copy(data, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_MINT);
  SPL_TOKEN_PROGRAM_ID.toBuffer().copy(data, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_0_PROGRAM);
  SPL_TOKEN_PROGRAM_ID.toBuffer().copy(data, RAYDIUM_CPMM_POOL_OFFSET_TOKEN_1_PROGRAM);
  args.observationState.toBuffer().copy(data, RAYDIUM_CPMM_POOL_OBSERVATION_KEY_OFFSET);
  data[RAYDIUM_CPMM_POOL_OFFSET_STATUS] = 0;
  data[RAYDIUM_CPMM_POOL_OFFSET_MINT_0_DECIMALS] = 9;
  data[RAYDIUM_CPMM_POOL_OFFSET_MINT_1_DECIMALS] = 6;
  writeU64(data, RAYDIUM_CPMM_POOL_OFFSET_PROTOCOL_FEES_TOKEN_0, 0n);
  writeU64(data, RAYDIUM_CPMM_POOL_OFFSET_PROTOCOL_FEES_TOKEN_1, 0n);
  writeU64(data, RAYDIUM_CPMM_POOL_OFFSET_FUND_FEES_TOKEN_0, 0n);
  writeU64(data, RAYDIUM_CPMM_POOL_OFFSET_FUND_FEES_TOKEN_1, 0n);
  writeU64(data, RAYDIUM_CPMM_POOL_OFFSET_OPEN_TIME, 0n);
  return data;
}

function buildAmmConfigData(): Buffer {
  const data = Buffer.alloc(RAYDIUM_CPMM_AMM_CONFIG_MIN_LEN);
  writeU64(data, RAYDIUM_CPMM_AMM_CONFIG_OFFSET_TRADE_FEE_RATE, 2_500n);
  return data;
}

function writeObservationEntry(args: {
  data: Buffer;
  index: number;
  timestamp: bigint;
  cumulativeToken0PriceX32: bigint;
  cumulativeToken1PriceX32: bigint;
}): void {
  const offset =
    RAYDIUM_CPMM_OBSERVATION_STATE_OBSERVATIONS_OFFSET +
    args.index * RAYDIUM_CPMM_OBSERVATION_STATE_OBSERVATION_LEN;
  writeU64(args.data, offset + RAYDIUM_CPMM_OBSERVATION_TIMESTAMP_OFFSET, args.timestamp);
  writeU128(
    args.data,
    offset + RAYDIUM_CPMM_OBSERVATION_CUMULATIVE_TOKEN0_PRICE_X32_OFFSET,
    args.cumulativeToken0PriceX32,
  );
  writeU128(
    args.data,
    offset + RAYDIUM_CPMM_OBSERVATION_CUMULATIVE_TOKEN1_PRICE_X32_OFFSET,
    args.cumulativeToken1PriceX32,
  );
}

function buildObservationData(pool: PublicKey, unixTimestamp: bigint): Buffer {
  const data = Buffer.alloc(RAYDIUM_CPMM_OBSERVATION_STATE_LEN);
  const oldTimestamp = unixTimestamp - WINDOW_SECS;
  const avgToken0PriceX32 = (1n << 32n) / 1_000n;
  const avgToken1PriceX32 = (1n << 32n) * 1_000n;
  RAYDIUM_CPMM_OBSERVATION_STATE_DISCRIMINATOR.copy(data, 0);
  data[RAYDIUM_CPMM_OBSERVATION_STATE_INITIALIZED_OFFSET] = 1;
  writeU16(data, RAYDIUM_CPMM_OBSERVATION_STATE_INDEX_OFFSET, 1);
  pool.toBuffer().copy(data, RAYDIUM_CPMM_OBSERVATION_STATE_POOL_ID_OFFSET);
  writeObservationEntry({
    data,
    index: 0,
    timestamp: oldTimestamp,
    cumulativeToken0PriceX32: 0n,
    cumulativeToken1PriceX32: 0n,
  });
  writeObservationEntry({
    data,
    index: 1,
    timestamp: unixTimestamp,
    cumulativeToken0PriceX32: avgToken0PriceX32 * WINDOW_SECS,
    cumulativeToken1PriceX32: avgToken1PriceX32 * WINDOW_SECS,
  });
  writeU64(data, RAYDIUM_CPMM_OBSERVATION_STATE_LAST_UPDATE_TIMESTAMP_OFFSET, unixTimestamp);
  return data;
}

function buildStaleNativeProofData(args: {
  proofBump: number;
  revision: bigint;
}): Buffer {
  const data = Buffer.alloc(NATIVE_TWAP_PROOF_HEADER_LEN);
  NATIVE_TWAP_PROOF_MAGIC.copy(data, NATIVE_TWAP_PROOF_OFFSETS.magic);
  writeU16(data, NATIVE_TWAP_PROOF_OFFSETS.version, 0);
  writeU16(data, NATIVE_TWAP_PROOF_OFFSETS.headerLen, NATIVE_TWAP_PROOF_HEADER_LEN);
  writeU16(
    data,
    NATIVE_TWAP_PROOF_OFFSETS.flags,
    MIMIR_ORACLE_FLAG_SINGLE_SOURCE_NATIVE_TWAP,
  );
  data[NATIVE_TWAP_PROOF_OFFSETS.proofKind] = 1;
  data[NATIVE_TWAP_PROOF_OFFSETS.status] = TwapStatus.Active;
  TEST_FEED_ID.copy(data, NATIVE_TWAP_PROOF_OFFSETS.feedId);
  writeU16(data, NATIVE_TWAP_PROOF_OFFSETS.twapVersion, TEST_TWAP_VERSION);
  data[NATIVE_TWAP_PROOF_OFFSETS.sourceIndex] = 0;
  data[NATIVE_TWAP_PROOF_OFFSETS.adapterType] = SourceAdapterType.RaydiumCpmm;
  data[NATIVE_TWAP_PROOF_OFFSETS.proofBump] = args.proofBump;
  writeU64(data, NATIVE_TWAP_PROOF_OFFSETS.proofRevision, args.revision);
  writeU64(data, NATIVE_TWAP_PROOF_OFFSETS.twapRevision, args.revision);
  return data;
}

async function writeAccountJson(args: {
  dir: string;
  name: string;
  pubkey: PublicKey;
  owner: PublicKey;
  data: Buffer;
  lamports: number;
}): Promise<string> {
  const filePath = path.join(args.dir, `${args.name}.json`);
  const payload = {
    pubkey: args.pubkey.toBase58(),
    account: {
      lamports: args.lamports,
      data: [args.data.toString("base64"), "base64"],
      owner: args.owner.toBase58(),
      executable: false,
      rentEpoch: 0,
    },
  };
  await writeFile(filePath, `${JSON.stringify(payload)}\n`, "utf8");
  return filePath;
}

function startValidator(args: {
  ledgerDir: string;
  rpcPort: number;
  mint: PublicKey;
  accountFiles: readonly { pubkey: PublicKey; filePath: string }[];
}): ChildProcess {
  const accountArgs = args.accountFiles.flatMap((account) => [
    "--account",
    account.pubkey.toBase58(),
    account.filePath,
  ]);
  return spawn(
    "solana-test-validator",
    [
      "--reset",
      "--ledger",
      args.ledgerDir,
      "--rpc-port",
      String(args.rpcPort),
      "--faucet-port",
      String(args.rpcPort + 1_000),
      "--gossip-port",
      String(args.rpcPort + 2_000),
      "--dynamic-port-range",
      `${args.rpcPort + 2_001}-${args.rpcPort + 2_030}`,
      "--bind-address",
      "127.0.0.1",
      "--mint",
      args.mint.toBase58(),
      "--ticks-per-slot",
      "64",
      "--warp-slot",
      "310",
      "--bpf-program",
      PROGRAM_ID.toBase58(),
      programSoPath(),
      ...accountArgs,
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForRpc(connection: Connection, validator: ChildProcess): Promise<void> {
  const started = performance.now();
  let stdout = "";
  let stderr = "";
  validator.stdout?.on("data", (chunk: Buffer) => {
    stdout += chunk.toString("utf8");
  });
  validator.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString("utf8");
  });
  while (performance.now() - started < 30_000) {
    if (validator.exitCode !== null) {
      throw new Error(
        `validator exited early with code ${validator.exitCode}: stdout=${stdout} stderr=${stderr}`,
      );
    }
    try {
      await connection.getVersion();
      return;
    } catch {
      await sleep(100);
    }
  }
  throw new Error(`validator did not become ready within 30s: ${stderr}`);
}

async function waitForSignatureStatus(
  connection: Connection,
  signature: string,
  expectFailure: boolean,
): Promise<unknown> {
  const started = performance.now();
  while (performance.now() - started < 30_000) {
    const status = await connection.getSignatureStatuses([signature], {
      searchTransactionHistory: true,
    });
    const value = status.value[0];
    if (value?.err) {
      if (expectFailure) return value.err;
      throw new Error(`transaction failed: ${JSON.stringify(value.err)}`);
    }
    if (value && !expectFailure) {
      return null;
    }
    await sleep(100);
  }
  if (!expectFailure) return null;
  throw new Error(`signature did not reach expected status: ${signature}`);
}

async function transactionLogs(
  connection: Connection,
  signature: string,
): Promise<readonly string[]> {
  const meta = await transactionMeta(connection, signature);
  return meta.logs;
}

async function transactionMeta(
  connection: Connection,
  signature: string,
): Promise<{ fee: number | null; logs: readonly string[] }> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const tx = await connection.getTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    if (tx?.meta) {
      return {
        fee: tx.meta.fee,
        logs: tx.meta.logMessages ?? [],
      };
    }
    await sleep(100);
  }
  return { fee: null, logs: [] };
}

async function sendSuccess(args: {
  connection: Connection;
  payer: Keypair;
  name: string;
  instructions: readonly TransactionInstruction[];
}): Promise<{
  signature: string;
  fee: number;
  payerLamportsDelta: number;
  unitsConsumed: number | null;
  logs: readonly string[];
}> {
  logStep(`${args.name}: simulate`);
  const latest = await args.connection.getLatestBlockhash("processed");
  const message = new TransactionMessage({
    payerKey: args.payer.publicKey,
    recentBlockhash: latest.blockhash,
    instructions: [...args.instructions],
  }).compileToLegacyMessage();
  const tx = new VersionedTransaction(message);
  tx.sign([args.payer]);
  const quotedFee = (await args.connection.getFeeForMessage(tx.message, "processed")).value;
  assert(quotedFee != null, `${args.name}: missing fee quote`);
  const simulation = await args.connection.simulateTransaction(tx, {
    commitment: "processed",
    replaceRecentBlockhash: false,
    sigVerify: true,
  });
  if (simulation.value.err) {
    throw new Error(
      `${args.name} simulation failed: ${JSON.stringify(simulation.value.err)} logs=${JSON.stringify(
        simulation.value.logs ?? [],
      )}`,
    );
  }
  logStep(`${args.name}: send`);
  const balanceBefore = await args.connection.getBalance(args.payer.publicKey, "processed");
  const signature = await args.connection.sendRawTransaction(tx.serialize(), {
    preflightCommitment: "processed",
  });
  logStep(`${args.name}: signature ${signature}`);
  await waitForSignatureStatus(args.connection, signature, false);
  const balanceAfter = await args.connection.getBalance(args.payer.publicKey, "processed");
  const landed = await transactionMeta(args.connection, signature);
  const fee = landed.fee ?? quotedFee;
  logStep(`${args.name}: observed balance delta ${balanceBefore - balanceAfter}`);
  return {
    signature,
    fee,
    payerLamportsDelta: balanceBefore - balanceAfter,
    unitsConsumed: simulation.value.unitsConsumed ?? null,
    logs: landed.logs,
  };
}

async function sendExpectedFailure(args: {
  connection: Connection;
  payer: Keypair;
  name: string;
  instructions: readonly TransactionInstruction[];
}): Promise<{
  signature: string;
  simulatedErr: unknown;
  confirmedErr: unknown;
  logs: readonly string[];
}> {
  logStep(`${args.name}: simulate expected failure`);
  const latest = await args.connection.getLatestBlockhash("processed");
  const message = new TransactionMessage({
    payerKey: args.payer.publicKey,
    recentBlockhash: latest.blockhash,
    instructions: [...args.instructions],
  }).compileToLegacyMessage();
  const tx = new VersionedTransaction(message);
  tx.sign([args.payer]);
  const simulation = await args.connection.simulateTransaction(tx, {
    commitment: "processed",
    replaceRecentBlockhash: false,
    sigVerify: true,
  });
  assert(simulation.value.err, `${args.name}: expected simulation failure`);
  logStep(`${args.name}: send expected failure`);
  const signature = await args.connection.sendRawTransaction(tx.serialize(), {
    skipPreflight: true,
    preflightCommitment: "processed",
  });
  logStep(`${args.name}: signature ${signature}`);
  const confirmedErr = await waitForSignatureStatus(args.connection, signature, true);
  logStep(`${args.name}: observed expected failure`);
  return {
    signature,
    simulatedErr: simulation.value.err,
    confirmedErr,
    logs: await transactionLogs(args.connection, signature),
  };
}

async function waitUntilSlot(connection: Connection, minSlot: bigint): Promise<bigint> {
  logStep(`wait slot >= ${minSlot.toString()}`);
  let lastLogged = 0n;
  while (true) {
    const slot = BigInt(await connection.getSlot("processed"));
    if (slot >= minSlot) {
      logStep(`slot ${slot.toString()} reached`);
      return slot;
    }
    if (slot >= lastLogged + 50n) {
      logStep(`current slot ${slot.toString()}`);
      lastLogged = slot;
    }
    await sleep(100);
  }
}

async function waitForBalance(
  connection: Connection,
  pubkey: PublicKey,
  minLamports: number,
): Promise<void> {
  const started = performance.now();
  while (performance.now() - started < 30_000) {
    if ((await connection.getBalance(pubkey, "processed")) >= minLamports) return;
    await sleep(100);
  }
  throw new Error(`airdrop balance did not arrive for ${pubkey.toBase58()}`);
}

async function waitForProgramDeployed(connection: Connection, programId: PublicKey): Promise<void> {
  const started = performance.now();
  while (performance.now() - started < 30_000) {
    const account = await connection.getAccountInfo(programId, "processed");
    if (account?.executable) return;
    await sleep(100);
  }
  throw new Error(`program was not deployed: ${programId.toBase58()}`);
}

function readU64(data: Buffer, offset: number): bigint {
  return data.readBigUInt64LE(offset);
}

function nativeFoldInstruction(args: {
  payer: PublicKey;
  nativeTwapProof: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
  pool: PublicKey;
  ammConfig: PublicKey;
  observationState: PublicKey;
  expectedPrevNewestSlot: bigint;
  expectedPrevRevision: bigint;
  expectedNewRevision: bigint;
  planHash: Buffer;
}): TransactionInstruction {
  return createRefreshCpmmNativeTwapSourceAndFeedTwapInstruction({
    payer: args.payer,
    sourceRing: SOURCE_RING_PUBKEY,
    feedTwap: FEED_TWAP_PUBKEY,
    nativeTwapProof: args.nativeTwapProof,
    sourceConfig: SOURCE_CONFIG_PUBKEY,
    feedConfig: FEED_CONFIG_PUBKEY,
    sourcingPlan: SOURCING_PLAN_PUBKEY,
    baseVault: args.baseVault,
    quoteVault: args.quoteVault,
    poolOrMarket: args.pool,
    ammConfig: args.ammConfig,
    observationState: args.observationState,
    refresh: {
      feedId: TEST_FEED_ID,
      sourceIndex: 0,
      ringVersion: TEST_RING_VERSION,
      minSlotGap: 0,
      expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 1n,
      expectedPrevNewestSlot: args.expectedPrevNewestSlot,
      expectedPlanHash: args.planHash,
    },
    policy: {
      expectedFeedId: TEST_FEED_ID,
      twapVersion: TEST_TWAP_VERSION,
      maxObservationAgeSlots: 500,
      minSourceCount: 1,
      expectedPrevRevision: args.expectedPrevRevision,
      expectedNewRevision: args.expectedNewRevision,
    },
    windowSecs: WINDOW_SECS,
    maxNativeLastUpdateAgeSecs: 3_600n,
    maxExecutableVsNativeBps: 10_000,
    programId: PROGRAM_ID,
  });
}

function buildTag70ProbeData(args: {
  compositeFeedId: Buffer;
  componentFeedIds: readonly Buffer[];
}): Buffer {
  const data = Buffer.alloc(
    1 + REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_AND_COMPOSITE_SNAPSHOT_V1_LEN,
  );
  data[0] = REFRESH_FIVE_CPMM_COMPONENT_SOURCE_RINGS_AND_COMPOSITE_SNAPSHOT_V1_TAG;
  let offset = 1;
  for (let index = 0; index < 5; index += 1) {
    const start = offset;
    args.componentFeedIds[index].copy(data, offset);
    offset += 32;
    data[offset] = index;
    offset += 1;
    writeU16(data, offset, 0);
    offset += 2;
    writeU16(data, offset, 0);
    offset += 2;
    writeU64(data, offset, 1n);
    offset += 8;
    writeU64(data, offset, 1n);
    offset += 8;
    writeU64(data, offset, 0n);
    offset += 8;
    Buffer.alloc(32, 40 + index).copy(data, offset);
    offset += 32;
    assert(
      offset - start === REFRESH_SOURCE_RING_FROM_CPMM_LEN,
      "bad tag70 source chunk length",
    );
  }
  args.compositeFeedId.copy(data, offset);
  offset += 32;
  writeU64(data, offset, 1n);
  offset += 8;
  writeU64(data, offset, 0n);
  offset += 8;
  writeU64(data, offset, 1n);
  offset += 8;
  data[offset] = 5;
  offset += 1;
  for (let index = 0; index < 5; index += 1) {
    writeU64(data, offset, 1n);
    offset += 8;
  }
  writeU64(data, offset, 0n);
  offset += 8;
  assert(offset === data.length, "bad tag70 data length");
  return data;
}

function tag70ProbeInstruction(args: {
  payer: PublicKey;
  compositeSnapshot: PublicKey;
  compositeConfig: PublicKey;
  feedFeeVault: PublicKey;
  componentFeedIds: readonly Buffer[];
  componentSourceRings: readonly PublicKey[];
  componentSourceConfigs: readonly PublicKey[];
  compositeFeedId: Buffer;
}): TransactionInstruction {
  const dummy = SystemProgram.programId;
  const keys = [
    { pubkey: args.payer, isSigner: true, isWritable: true },
    { pubkey: args.compositeSnapshot, isSigner: false, isWritable: true },
    { pubkey: args.compositeConfig, isSigner: false, isWritable: false },
    { pubkey: args.feedFeeVault, isSigner: false, isWritable: true },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
  ];
  for (let index = 0; index < 5; index += 1) {
    keys.push(
      { pubkey: args.componentSourceRings[index], isSigner: false, isWritable: true },
      { pubkey: args.componentSourceConfigs[index], isSigner: false, isWritable: false },
      { pubkey: dummy, isSigner: false, isWritable: false },
      { pubkey: dummy, isSigner: false, isWritable: false },
      { pubkey: dummy, isSigner: false, isWritable: false },
      { pubkey: dummy, isSigner: false, isWritable: false },
      { pubkey: dummy, isSigner: false, isWritable: false },
      { pubkey: dummy, isSigner: false, isWritable: false },
    );
  }
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys,
    data: buildTag70ProbeData({
      compositeFeedId: args.compositeFeedId,
      componentFeedIds: args.componentFeedIds,
    }),
  });
}

async function main(): Promise<void> {
  const rpcPort = Number(process.env.MIMIR_LOCALNET_RPC_PORT ?? DEFAULT_RPC_PORT);
  const rpcUrl = `http://127.0.0.1:${rpcPort}`;
  const tempDir = await mkdtemp(path.join(tmpdir(), "mimir-proof-rent-"));
  const ledgerDir = path.join(tempDir, "ledger");

  const payer = Keypair.generate();
  const tag70CompositeFeedId = Keypair.generate().publicKey.toBuffer();
  const tag70QuoteMint = Keypair.generate().publicKey.toBuffer();
  const tag70ComponentFeedIds = Array.from({ length: 5 }, () =>
    Keypair.generate().publicKey.toBuffer(),
  );
  const tag70ComponentSourceRings = Array.from(
    { length: 5 },
    () => Keypair.generate().publicKey,
  );
  const tag70ComponentSourceConfigs = Array.from(
    { length: 5 },
    () => Keypair.generate().publicKey,
  );
  const [tag70CompositeConfig, tag70CompositeConfigBump] = findCompositeFeedConfigPda(
    tag70CompositeFeedId,
    PROGRAM_ID,
  );
  const [tag70CompositeSnapshot] = findCompositeSnapshotPda(
    tag70CompositeFeedId,
    PROGRAM_ID,
  );
  const tag70FeedFeeVault = tag70CompositeSnapshot;
  const pool = Keypair.generate().publicKey;
  const ammConfig = Keypair.generate().publicKey;
  const baseVault = Keypair.generate().publicKey;
  const quoteVault = Keypair.generate().publicKey;
  const vaultAuthority = PublicKey.findProgramAddressSync(
    [Buffer.from("vault_and_lp_mint_auth_seed", "ascii")],
    RAYDIUM_CPMM_MAINNET_PROGRAM_ID,
  )[0];
  const observationState = PublicKey.findProgramAddressSync(
    [RAYDIUM_CPMM_OBSERVATION_SEED, pool.toBuffer()],
    RAYDIUM_CPMM_MAINNET_PROGRAM_ID,
  )[0];
  const [stableProofPda, stableProofBump] = findNativeTwapProofPda(
    TEST_FEED_ID,
    TEST_TWAP_VERSION,
    0,
    observationState,
    PROGRAM_ID,
  );
  const revisionSeed = Buffer.alloc(8);
  writeU64(revisionSeed, 0, 1n);
  const [oldDerivationStaleProofPda, oldDerivationStaleProofBump] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.from("native_twap_proof", "ascii"),
        TEST_FEED_ID,
        Buffer.from([TEST_TWAP_VERSION & 0xff, TEST_TWAP_VERSION >> 8]),
        revisionSeed,
        Buffer.from([0]),
        observationState.toBuffer(),
      ],
      PROGRAM_ID,
    );

  const sourceConfigHeader = buildTestCpmmSourceConfigHeader(0, (data) => {
    data[SOURCE_OFFSETS.adapterType] = SourceAdapterType.RaydiumCpmm;
    data[SOURCE_OFFSETS.direction] = SourceDirection.QuotePerBase;
    data[SOURCE_OFFSETS.bump] = findSourceConfigPda(TEST_FEED_ID, 0, PROGRAM_ID)[1];
    writeU128(data, SOURCE_OFFSETS.minLiquidityNative, 1n);
    writeU128(data, SOURCE_OFFSETS.minDepthTo50BpsNative, 1n);
    writeU16(data, SOURCE_OFFSETS.maxSourceWeightBps, 10_000);
    RAYDIUM_CPMM_MAINNET_PROGRAM_ID.toBuffer().copy(data, SOURCE_OFFSETS.programId);
    pool.toBuffer().copy(data, SOURCE_OFFSETS.poolOrMarket);
    baseVault.toBuffer().copy(data, SOURCE_OFFSETS.baseVault);
    quoteVault.toBuffer().copy(data, SOURCE_OFFSETS.quoteVault);
    SPL_TOKEN_PROGRAM_ID.toBuffer().copy(data, SOURCE_OFFSETS.tokenProgram);
    vaultAuthority.toBuffer().copy(data, SOURCE_OFFSETS.vaultAuthority);
  });
  const sourceConfigArgs = [compactSourceConfigArgsFromHeader(sourceConfigHeader)];
  const sourceSetHash = computeMintOracleSourceSetHash(sourceConfigArgs);
  const baseMint = new PublicKey(
    sourceConfigHeader.subarray(SOURCE_OFFSETS.baseMint, SOURCE_OFFSETS.baseMint + 32),
  );
  const quoteMint = new PublicKey(
    sourceConfigHeader.subarray(SOURCE_OFFSETS.quoteMint, SOURCE_OFFSETS.quoteMint + 32),
  );
  const accountsHash = computeMintOracleAccountsHash({
    sourceConfigArgs,
    pools: [
      {
        family: "raydium-cpmm",
        poolOrMarket: pool,
        baseVault,
        quoteVault,
        sourceIndex: 0,
      },
    ],
    baseMint,
    quoteMint,
    cluster: "localnet",
    programId: PROGRAM_ID,
    allowUnverifiedPools: "unsafe-unverified-test-fixture",
  });
  const adapterMask = 1n << BigInt(SourceAdapterType.RaydiumCpmm);
  const planHash = computeMintOraclePlanHash({
    feedId: TEST_FEED_ID,
    sourceSetHash,
    accountsHash,
    planId: TEST_PLAN_ID,
    planVersion: TEST_PLAN_VERSION,
    adapterMask,
  });

  const feedConfigHeader = buildTestFeedConfigHeader((data) => {
    data[CONFIG_OFFSETS.bump] = findFeedConfigPda(TEST_FEED_ID, PROGRAM_ID)[1];
    data[CONFIG_OFFSETS.riskTier] = RiskTier.TierC;
    data[CONFIG_OFFSETS.minSourceCount] = 1;
    data[CONFIG_OFFSETS.minVenueCount] = 1;
    data[CONFIG_OFFSETS.minCorrelationGroupCount] = 1;
    writeU16(data, CONFIG_OFFSETS.maxSnapshotAgeSlots, 500);
    writeU16(data, CONFIG_OFFSETS.maxSourceActivityAgeSlots, 500);
    sourceSetHash.copy(data, CONFIG_OFFSETS.sourceSetHash);
    planHash.copy(data, CONFIG_OFFSETS.defaultSourcingPlan);
    planHash.copy(data, CONFIG_OFFSETS.fallbackSourcingPlan);
    TEST_NATIVE_EXCEPTION_HASH.copy(data, CONFIG_OFFSETS.nativeExceptionHash);
  });
  const sourcingPlanHeader = buildTestSourcingPlanHeader((data) => {
    data[PLAN_OFFSETS.bump] = findSourcingPlanPda(
      TEST_FEED_ID,
      TEST_PLAN_ID,
      TEST_PLAN_VERSION,
      PROGRAM_ID,
    )[1];
    data[PLAN_OFFSETS.riskTier] = RiskTier.TierC;
    data[PLAN_OFFSETS.minSources] = 1;
    data[PLAN_OFFSETS.minVenues] = 1;
    data[PLAN_OFFSETS.minCorrelationGroups] = 1;
    writeU16(data, PLAN_OFFSETS.maxSourceActivityAgeSlots, 500);
    sourceSetHash.copy(data, PLAN_OFFSETS.sourceSetHash);
    accountsHash.copy(data, PLAN_OFFSETS.accountsHash);
    planHash.copy(data, PLAN_OFFSETS.planHash);
    FEED_TWAP_PUBKEY.toBuffer().copy(data, PLAN_OFFSETS.twapState);
    writeU64(data, PLAN_OFFSETS.adapterMask, adapterMask);
  });
  const feedTwapHeader = buildTestFeedTwapStateHeader((data) => {
    data.fill(
      0,
      TWAP_OFFSETS.sourceTable,
      TWAP_OFFSETS.sourceTable + CAP_MODEL_MAX_SOURCES * CAP_MODEL_SOURCE_ENTRY_LEN,
    );
    writeU16(data, TWAP_OFFSETS.flags, MIMIR_ORACLE_FLAG_SINGLE_SOURCE_NATIVE_TWAP);
    data[TWAP_OFFSETS.bump] = findFeedTwapPda(TEST_FEED_ID, TEST_TWAP_VERSION, PROGRAM_ID)[1];
    writeU64(data, TWAP_OFFSETS.shortEndSlot, 1n);
    writeU64(data, TWAP_OFFSETS.mediumEndSlot, 1n);
    writeU64(data, TWAP_OFFSETS.longEndSlot, 1n);
    writeU64(data, TWAP_OFFSETS.sourceActivitySlotMin, 1n);
    writeU64(data, TWAP_OFFSETS.sourceMask, 1n);
    planHash.copy(data, TWAP_OFFSETS.selectedPlanHash);
    sourceSetHash.copy(data, TWAP_OFFSETS.correlationMaskHash);
    writeU64(data, TWAP_OFFSETS.revision, 1n);
    writeU64(data, TWAP_OFFSETS.sourceSetRevision, 1n);
    data[TWAP_OFFSETS.attackerSetSourceCount] = 1;
    data[TWAP_OFFSETS.effectiveSourceCount] = 1;
    writeU64(data, TWAP_OFFSETS.attackerSourceMask, 1n);
    data[TWAP_OFFSETS.sourceTableCount] = 1;
    writeSourceCapEntryV2({
      data,
      tableOffset: TWAP_OFFSETS.sourceTable,
      index: 0,
      sourceIndex: 0,
      flags: 1,
      weightBps: 5_000,
      routeCorrelationGroup: 1,
      econLossFloorNative: 600_000n,
      capitalRequiredFloorNative: 12_000_000n,
      sourceSetRevision: 1n,
    });
  });

  const now = BigInt(Math.floor(Date.now() / 1_000));
  const staleProofLamports = 3_563_520;
  const preloadedAccounts = [
    {
      name: "base-vault",
      pubkey: baseVault,
      owner: SPL_TOKEN_PROGRAM_ID,
      data: buildTokenAccountData({
        mint: baseMint,
        owner: vaultAuthority,
        amount: 1_000_000_000_000n,
      }),
      lamports: 2_039_280,
    },
    {
      name: "quote-vault",
      pubkey: quoteVault,
      owner: SPL_TOKEN_PROGRAM_ID,
      data: buildTokenAccountData({
        mint: quoteMint,
        owner: vaultAuthority,
        amount: 1_000_000_000n,
      }),
      lamports: 2_039_280,
    },
    {
      name: "pool",
      pubkey: pool,
      owner: RAYDIUM_CPMM_MAINNET_PROGRAM_ID,
      data: buildPoolData({
        ammConfig,
        baseVault,
        quoteVault,
        baseMint,
        quoteMint,
        observationState,
      }),
      lamports: 10_000_000,
    },
    {
      name: "amm-config",
      pubkey: ammConfig,
      owner: RAYDIUM_CPMM_MAINNET_PROGRAM_ID,
      data: buildAmmConfigData(),
      lamports: 1_000_000,
    },
    {
      name: "observation-state",
      pubkey: observationState,
      owner: RAYDIUM_CPMM_MAINNET_PROGRAM_ID,
      data: buildObservationData(pool, now),
      lamports: 30_000_000,
    },
    {
      name: "old-derivation-stale-proof",
      pubkey: oldDerivationStaleProofPda,
      owner: PROGRAM_ID,
      data: buildStaleNativeProofData({
        proofBump: oldDerivationStaleProofBump,
        revision: 1n,
      }),
      lamports: staleProofLamports,
    },
    {
      name: "tag70-composite-config",
      pubkey: tag70CompositeConfig,
      owner: PROGRAM_ID,
      data: buildCompositeConfigHeader({
        compositeFeedId: tag70CompositeFeedId,
        creator: payer.publicKey,
        quoteMint: tag70QuoteMint,
        componentFeedIds: tag70ComponentFeedIds,
        componentSourceConfigs: tag70ComponentSourceConfigs,
        bump: tag70CompositeConfigBump,
      }),
      lamports: 6_000_000,
    },
    ...tag70ComponentSourceRings.map((pubkey, index) => ({
      name: `tag70-source-ring-${index}`,
      pubkey,
      owner: SystemProgram.programId,
      data: Buffer.alloc(0),
      lamports: 1,
    })),
    ...tag70ComponentSourceConfigs.map((pubkey, index) => ({
      name: `tag70-source-config-${index}`,
      pubkey,
      owner: SystemProgram.programId,
      data: Buffer.alloc(0),
      lamports: 1,
    })),
  ];
  const accountFiles = [];
  for (const account of preloadedAccounts) {
    accountFiles.push({
      pubkey: account.pubkey,
      filePath: await writeAccountJson({ dir: tempDir, ...account }),
    });
  }

  const validator = startValidator({ ledgerDir, rpcPort, mint: payer.publicKey, accountFiles });
  const connection = new Connection(rpcUrl, "processed");
  const reportPath = path.resolve("reports/localnet-proof-rent-bundle-latest.json");
  const signatures: Record<string, string> = {};
  let report: unknown = null;

  try {
    await waitForRpc(connection, validator);
    await waitForProgramDeployed(connection, PROGRAM_ID);
    await sleep(1_500);
    await waitForBalance(connection, payer.publicKey, 1_000_000_000);
    signatures.payerFunding = "validator-genesis-mint";

    const upsertAdmin = await sendSuccess({
      connection,
      payer,
      name: "upsert admin config",
      instructions: [
        createUpsertAdminConfigV1Instruction({
          payer: payer.publicKey,
          authority: payer.publicKey,
          adminConfig: ADMIN_CONFIG_PUBKEY,
          adminConfigHeader: buildAdminConfigHeader(payer.publicKey),
          programId: PROGRAM_ID,
        }),
      ],
    });
    signatures.upsertAdmin = upsertAdmin.signature;

    const upsertFeedConfig = await sendSuccess({
      connection,
      payer,
      name: "upsert feed config",
      instructions: [
        createLocalnetFixtureUpsertFeedConfigInstruction({
          payer: payer.publicKey,
          feedConfig: FEED_CONFIG_PUBKEY,
          feedConfigHeader,
          cluster: "localnet",
          programId: PROGRAM_ID,
        }),
      ],
    });
    signatures.upsertFeedConfig = upsertFeedConfig.signature;

    const upsertSourceConfig = await sendSuccess({
      connection,
      payer,
      name: "upsert source config",
      instructions: [
        createLocalnetFixtureUpsertSourceConfigInstruction({
          payer: payer.publicKey,
          sourceConfig: SOURCE_CONFIG_PUBKEY,
          sourceConfigHeader,
          cluster: "localnet",
          programId: PROGRAM_ID,
        }),
      ],
    });
    signatures.upsertSourceConfig = upsertSourceConfig.signature;

    const upsertPlan = await sendSuccess({
      connection,
      payer,
      name: "upsert sourcing plan",
      instructions: [
        createLocalnetFixtureUpsertSourcingPlanInstruction({
          payer: payer.publicKey,
          sourcingPlan: SOURCING_PLAN_PUBKEY,
          sourcingPlanHeader,
          cluster: "localnet",
          programId: PROGRAM_ID,
        }),
      ],
    });
    signatures.upsertPlan = upsertPlan.signature;

    const upsertTwap = await sendSuccess({
      connection,
      payer,
      name: "upsert feed twap",
      instructions: [
        createLocalnetFixtureUpsertFeedTwapInstruction({
          payer: payer.publicKey,
          feedTwap: FEED_TWAP_PUBKEY,
          feedTwapHeader,
          cluster: "localnet",
          programId: PROGRAM_ID,
        }),
      ],
    });
    signatures.upsertTwap = upsertTwap.signature;

    const tag70Ix = tag70ProbeInstruction({
      payer: payer.publicKey,
      compositeSnapshot: tag70CompositeSnapshot,
      compositeConfig: tag70CompositeConfig,
      feedFeeVault: tag70FeedFeeVault,
      componentFeedIds: tag70ComponentFeedIds,
      componentSourceRings: tag70ComponentSourceRings,
      componentSourceConfigs: tag70ComponentSourceConfigs,
      compositeFeedId: tag70CompositeFeedId,
    });
    const tag70Probe = await sendExpectedFailure({
      connection,
      payer,
      name: "tag70 stride-8 probe",
      instructions: [tag70Ix],
    });
    signatures.tag70Probe = tag70Probe.signature;
    assert(tag70Ix.keys.length === 45, `expected tag70 45 metas, got ${tag70Ix.keys.length}`);

    const foldStartSlot = await waitUntilSlot(
      connection,
      RETAINED_BUCKET_TWAP_TOTAL_GAP_SLOTS + 5n,
    );

    const proofBefore = await connection.getAccountInfo(stableProofPda, "processed");
    assert(proofBefore == null, "stable proof PDA unexpectedly pre-exists");
    const fold1 = await sendSuccess({
      connection,
      payer,
      name: "native fold 1",
      instructions: [
        nativeFoldInstruction({
          payer: payer.publicKey,
          nativeTwapProof: stableProofPda,
          baseVault,
          quoteVault,
          pool,
          ammConfig,
          observationState,
          expectedPrevNewestSlot: 0n,
          expectedPrevRevision: 1n,
          expectedNewRevision: 2n,
          planHash,
        }),
      ],
    });
    signatures.fold1 = fold1.signature;
    const proofAfterFold1 = await connection.getAccountInfo(stableProofPda, "processed");
    assert(proofAfterFold1, "stable proof PDA missing after fold 1");
    assert(proofAfterFold1.data.length === NATIVE_TWAP_PROOF_HEADER_LEN, "bad proof length");
    assert(
      readU64(proofAfterFold1.data, NATIVE_TWAP_PROOF_OFFSETS.twapRevision) === 2n,
      "fold 1 proof revision mismatch",
    );
    assert(
      proofAfterFold1.data[NATIVE_TWAP_PROOF_OFFSETS.proofBump] === stableProofBump,
      "stable proof bump mismatch",
    );

    const ringAfterFold1 = await connection.getAccountInfo(SOURCE_RING_PUBKEY, "processed");
    assert(ringAfterFold1, "source ring missing after fold 1");
    const fold1NewestSlot = readU64(ringAfterFold1.data, RING_OFFSETS.newestSlot);
    await waitUntilSlot(connection, fold1NewestSlot + 1n);

    const fold2 = await sendSuccess({
      connection,
      payer,
      name: "native fold 2",
      instructions: [
        nativeFoldInstruction({
          payer: payer.publicKey,
          nativeTwapProof: stableProofPda,
          baseVault,
          quoteVault,
          pool,
          ammConfig,
          observationState,
          expectedPrevNewestSlot: fold1NewestSlot,
          expectedPrevRevision: 2n,
          expectedNewRevision: 3n,
          planHash,
        }),
      ],
    });
    signatures.fold2 = fold2.signature;
    assert(
      Math.abs(fold2.payerLamportsDelta - fold2.fee) <= 16,
      `fold 2 payer delta ${fold2.payerLamportsDelta} was not fee-sized ${fold2.fee}`,
    );
    const proofAfterFold2 = await connection.getAccountInfo(stableProofPda, "processed");
    assert(proofAfterFold2, "stable proof missing after fold 2");
    assert(
      proofAfterFold2.lamports === proofAfterFold1.lamports,
      "proof lamports changed on fold 2",
    );
    assert(
      readU64(proofAfterFold2.data, NATIVE_TWAP_PROOF_OFFSETS.twapRevision) === 3n,
      "fold 2 proof revision mismatch",
    );

    const replay = await sendExpectedFailure({
      connection,
      payer,
      name: "revision replay",
      instructions: [
        nativeFoldInstruction({
          payer: payer.publicKey,
          nativeTwapProof: stableProofPda,
          baseVault,
          quoteVault,
          pool,
          ammConfig,
          observationState,
          expectedPrevNewestSlot: fold1NewestSlot,
          expectedPrevRevision: 2n,
          expectedNewRevision: 3n,
          planHash,
        }),
      ],
    });
    signatures.replayRejected = replay.signature;

    const closeCurrent = await sendExpectedFailure({
      connection,
      payer,
      name: "close current proof",
      instructions: [
        createCloseStaleProofOrBucketV1Instruction({
          caller: payer.publicKey,
          target: stableProofPda,
          feedTwap: FEED_TWAP_PUBKEY,
          adminConfig: ADMIN_CONFIG_PUBKEY,
          recipient: payer.publicKey,
          programId: PROGRAM_ID,
        }),
      ],
    });
    signatures.closeCurrentRejected = closeCurrent.signature;

    const staleBefore = await connection.getAccountInfo(oldDerivationStaleProofPda, "processed");
    assert(staleBefore, "preloaded stale proof missing before close");
    const recipientLamportsBeforeClose = await connection.getBalance(
      payer.publicKey,
      "processed",
    );
    const closeStale = await sendSuccess({
      connection,
      payer,
      name: "close stale proof",
      instructions: [
        createCloseStaleProofOrBucketV1Instruction({
          caller: payer.publicKey,
          target: oldDerivationStaleProofPda,
          feedTwap: FEED_TWAP_PUBKEY,
          adminConfig: ADMIN_CONFIG_PUBKEY,
          recipient: payer.publicKey,
          programId: PROGRAM_ID,
        }),
      ],
    });
    signatures.closeStale = closeStale.signature;
    const recipientLamportsAfterClose = await connection.getBalance(payer.publicKey, "processed");
    const grossReclaimedLamports =
      recipientLamportsAfterClose - recipientLamportsBeforeClose + closeStale.fee;
    assert(
      Math.abs(grossReclaimedLamports - staleBefore.lamports) <= 16,
      `stale close reclaimed ${grossReclaimedLamports}, expected ${staleBefore.lamports}`,
    );
    const staleAfter = await connection.getAccountInfo(oldDerivationStaleProofPda, "processed");
    assert(
      staleAfter == null || (staleAfter.lamports === 0 && staleAfter.data.length === 0),
      "stale proof was not closed",
    );

    report = {
      cluster: "localnet",
      rpcUrl,
      programId: PROGRAM_ID.toBase58(),
      raydiumProgramId: RAYDIUM_CPMM_MAINNET_PROGRAM_ID.toBase58(),
      payer: payer.publicKey.toBase58(),
      feedTwap: FEED_TWAP_PUBKEY.toBase58(),
      sourceConfig: SOURCE_CONFIG_PUBKEY.toBase58(),
      sourceRing: SOURCE_RING_PUBKEY.toBase58(),
      sourcingPlan: SOURCING_PLAN_PUBKEY.toBase58(),
      stableProofPda: stableProofPda.toBase58(),
      stableProofBump,
      oldDerivationStaleProofPda: oldDerivationStaleProofPda.toBase58(),
      observationState: observationState.toBase58(),
      pool: pool.toBase58(),
      ammConfig: ammConfig.toBase58(),
      baseVault: baseVault.toBase58(),
      quoteVault: quoteVault.toBase58(),
      signatures,
      foldStartSlot: foldStartSlot.toString(),
      fold1: {
        signature: fold1.signature,
        unitsConsumed: fold1.unitsConsumed,
        fee: fold1.fee,
        payerLamportsDelta: fold1.payerLamportsDelta,
        proofLamports: proofAfterFold1.lamports,
        proofRevision: "2",
      },
      fold2: {
        signature: fold2.signature,
        unitsConsumed: fold2.unitsConsumed,
        fee: fold2.fee,
        payerLamportsDelta: fold2.payerLamportsDelta,
        feeOnlyPayerDelta: Math.abs(fold2.payerLamportsDelta - fold2.fee) <= 16,
        sameProofPda: true,
        proofLamportsBefore: proofAfterFold1.lamports,
        proofLamportsAfter: proofAfterFold2.lamports,
        proofRevision: "3",
      },
      replayRejected: {
        signature: replay.signature,
        simulatedErr: replay.simulatedErr,
        confirmedErr: replay.confirmedErr,
        logs: replay.logs,
      },
      closeCurrentRejected: {
        signature: closeCurrent.signature,
        simulatedErr: closeCurrent.simulatedErr,
        confirmedErr: closeCurrent.confirmedErr,
        logs: closeCurrent.logs,
      },
      closeStale: {
        signature: closeStale.signature,
        unitsConsumed: closeStale.unitsConsumed,
        staleLamportsBefore: staleBefore.lamports,
        recipientLamportsBefore: recipientLamportsBeforeClose,
        recipientLamportsAfter: recipientLamportsAfterClose,
        grossReclaimedLamports,
        staleClosed: staleAfter == null || staleAfter.lamports === 0,
      },
      tag70Stride8: {
        signature: tag70Probe.signature,
        accountMetaCount: tag70Ix.keys.length,
        simulatedErr: tag70Probe.simulatedErr,
        confirmedErr: tag70Probe.confirmedErr,
        logs: tag70Probe.logs,
      },
    };
    await mkdir(path.dirname(reportPath), { recursive: true });
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    console.log(JSON.stringify(report, null, 2));
  } finally {
    validator.kill("SIGTERM");
    if (process.env.MIMIR_KEEP_LOCALNET_LEDGER !== "1") {
      await rm(tempDir, { recursive: true, force: true });
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
