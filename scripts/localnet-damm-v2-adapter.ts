import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { performance } from "node:perf_hooks";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import {
  CAP_MODEL_SOURCE_ENTRY_LEN,
  CONFIG_OFFSETS,
  METEORA_DAMM_V2_PROGRAM_ID,
  METEORA_DLMM_PROGRAM_ID,
  MIMIR_PROGRAM_ID,
  ObservationKind,
  OFFSETS,
  PLAN_OFFSETS,
  REGISTRY_OFFSETS,
  RING_OFFSETS,
  RouteabilityStatus,
  RiskTier,
  SOURCE_CAP_ENTRY_OFFSETS,
  SOURCE_OFFSETS,
  SourceAdapterType,
  SourceDirection,
  SPL_TOKEN_PROGRAM_ID,
  TWAP_OFFSETS,
  compactSourceConfigArgsFromHeader,
  computeMeteoraDammV2SourceAccountsHash,
  computeMeteoraDlmmSourceAccountsHash,
  computeMintOraclePlanHash,
  computeMintOracleSourceSetHash,
  computeRetainedRingSourcesAccountsHash,
  createRefreshFeedTwapFromRingsAndSnapshotInstruction,
  createRefreshSourceRingFromMeteoraDammV2Instruction,
  decodeFeedSnapshotHeader,
  decodeFeedTwapStateHeader,
  decodeSourceObservationRingHeader,
  findFeedConfigPda,
  findFeedSnapshotPda,
  findFeedTwapPda,
  findOracleRegistryPda,
  findSourceConfigPda,
  findSourceRingPda,
  findSourcingPlanPda,
} from "../src/index.js";
import type {
  CompactSourceConfigArgs,
  SourceConfigHeader,
} from "../src/types.js";
import type {
  MeteoraDammV2SourceAccountsHashInput,
  MeteoraDlmmSourceAccountsHashInput,
  SourceAccountsHashInput,
} from "../src/sourceGraph.js";
import {
  buildTestCompactSourceRingArgs,
  buildTestFeedConfigHeader,
  buildTestFeedTwapStateHeader,
  buildTestMeteoraDlmmSourceConfigHeader,
  buildTestOracleRegistryHeader,
  buildTestSnapshotHeader,
  buildTestSourceConfigHeader,
  buildTestSourcingPlanHeader,
  TEST_ANCHOR_POLICY_HASH,
  TEST_FEED_ID,
  TEST_PLAN_ID,
  TEST_PLAN_VERSION,
  TEST_RING_VERSION,
  TEST_TWAP_VERSION,
} from "../src/fixtures.js";
import {
  createLocalnetFixtureUpsertFeedConfigInstruction,
  createLocalnetFixtureUpsertFeedTwapInstruction,
  createLocalnetFixtureUpsertRegistryInstruction,
  createLocalnetFixtureUpsertSnapshotInstruction,
  createLocalnetFixtureUpsertSourceConfigInstruction,
  createLocalnetFixtureUpsertSourceRingCompactInstruction,
  createLocalnetFixtureUpsertSourcingPlanInstruction,
} from "./localnetFixtureInstructions.js";

process.env.MIMIR_ALLOW_UNVERIFIED_TEST_FIXTURES = "1";

const PROGRAM_ID = process.env.MIMIR_PROGRAM_ID
  ? new PublicKey(process.env.MIMIR_PROGRAM_ID)
  : MIMIR_PROGRAM_ID;
const DEFAULT_RPC_PORT = 8898;
const REPORT_PATH = path.join("reports", "localnet-damm-v2-adapter-latest.json");
const DAMM_POOL_LEN = 1112;
const DAMM_POOL_DISCRIMINATOR = Buffer.from([
  241, 154, 109, 4, 17, 177, 109, 188,
]);
const DAMM_OFFSET_CLIFF_FEE_NUMERATOR = 8;
const DAMM_OFFSET_TOKEN_A_MINT = 168;
const DAMM_OFFSET_TOKEN_B_MINT = 200;
const DAMM_OFFSET_TOKEN_A_VAULT = 232;
const DAMM_OFFSET_TOKEN_B_VAULT = 264;
const DAMM_OFFSET_LIQUIDITY = 360;
const DAMM_OFFSET_SQRT_MIN_PRICE = 424;
const DAMM_OFFSET_SQRT_MAX_PRICE = 440;
const DAMM_OFFSET_SQRT_PRICE = 456;
const DAMM_OFFSET_ACTIVATION_POINT = 472;
const DAMM_OFFSET_ACTIVATION_TYPE = 473;
const DAMM_OFFSET_POOL_STATUS = 481;
const Q64 = 1n << 64n;
const LOCALNET_PRICE_X64 = Q64 * 1_000n;
const LOCALNET_TOKEN_UI_AMOUNT = "1000000";

interface TxResult {
  signature: string;
  unitsConsumed: number | null;
  logs: readonly string[];
}

function programSoPath(): string {
  return (
    process.env.MIMIR_PROGRAM_SO ??
    path.resolve("../mimir-program/target/deploy-localnet-fixture/mimir_oracle.so")
  );
}

function writeU64(data: Buffer, offset: number, value: bigint): void {
  data.writeBigUInt64LE(value, offset);
}

function writeU128(data: Buffer, offset: number, value: bigint): void {
  data.writeBigUInt64LE(value & ((1n << 64n) - 1n), offset);
  data.writeBigUInt64LE(value >> 64n, offset + 8);
}

function writeSourceCapEntry(
  data: Buffer,
  tableOffset: number,
  index: number,
  sourceIndex: number,
  weightBps: number,
  correlationGroup: number,
): void {
  const offset = tableOffset + index * CAP_MODEL_SOURCE_ENTRY_LEN;
  data[offset + SOURCE_CAP_ENTRY_OFFSETS.sourceIndex] = sourceIndex;
  data[offset + SOURCE_CAP_ENTRY_OFFSETS.flags] = index < 2 ? 1 : 0;
  data.writeUInt16LE(weightBps, offset + SOURCE_CAP_ENTRY_OFFSETS.weightBps);
  data.writeUInt16LE(
    correlationGroup,
    offset + SOURCE_CAP_ENTRY_OFFSETS.routeCorrelationGroup,
  );
  writeU128(data, offset + SOURCE_CAP_ENTRY_OFFSETS.econLossFloorNative, 250_000n);
  writeU128(
    data,
    offset + SOURCE_CAP_ENTRY_OFFSETS.capitalRequiredFloorNative,
    5_000_000n,
  );
  writeU64(data, offset + SOURCE_CAP_ENTRY_OFFSETS.sourceSetRevision, 1n);
}

function writeThreeSourceCapTable(
  data: Buffer,
  countOffset: number,
  tableOffset: number,
): void {
  data[countOffset] = 3;
  writeSourceCapEntry(data, tableOffset, 0, 0, 3_400, 1);
  writeSourceCapEntry(data, tableOffset, 1, 1, 3_300, 2);
  writeSourceCapEntry(data, tableOffset, 2, 2, 3_300, 2);
}

function buildDammPoolAccountData(args: {
  baseMint: PublicKey;
  quoteMint: PublicKey;
  baseVault: PublicKey;
  quoteVault: PublicKey;
}): Buffer {
  const data = Buffer.alloc(DAMM_POOL_LEN);
  DAMM_POOL_DISCRIMINATOR.copy(data, 0);
  writeU64(data, DAMM_OFFSET_CLIFF_FEE_NUMERATOR, 2_500_000n);
  args.baseMint.toBuffer().copy(data, DAMM_OFFSET_TOKEN_A_MINT);
  args.quoteMint.toBuffer().copy(data, DAMM_OFFSET_TOKEN_B_MINT);
  args.baseVault.toBuffer().copy(data, DAMM_OFFSET_TOKEN_A_VAULT);
  args.quoteVault.toBuffer().copy(data, DAMM_OFFSET_TOKEN_B_VAULT);
  writeU128(data, DAMM_OFFSET_LIQUIDITY, 1_000_000_000_000_000_000_000_000_000_000n);
  writeU128(data, DAMM_OFFSET_SQRT_MIN_PRICE, Q64 / 2n);
  writeU128(data, DAMM_OFFSET_SQRT_MAX_PRICE, Q64 * 2n);
  writeU128(data, DAMM_OFFSET_SQRT_PRICE, Q64);
  writeU64(data, DAMM_OFFSET_ACTIVATION_POINT, 0n);
  data[DAMM_OFFSET_ACTIVATION_TYPE] = 1;
  data[DAMM_OFFSET_POOL_STATUS] = 0;
  return data;
}

async function writeKeypairFile(filePath: string, keypair: Keypair): Promise<void> {
  await writeFile(filePath, `${JSON.stringify(Array.from(keypair.secretKey))}\n`, "utf8");
}

async function writeAccountJsonFile(args: {
  filePath: string;
  pubkey: PublicKey;
  owner: PublicKey;
  data: Buffer;
}): Promise<void> {
  const payload = {
    pubkey: args.pubkey.toBase58(),
    account: {
      lamports: 10_000_000,
      data: [args.data.toString("base64"), "base64"],
      owner: args.owner.toBase58(),
      executable: false,
      rentEpoch: 0,
      space: args.data.length,
    },
  };
  await writeFile(args.filePath, `${JSON.stringify(payload)}\n`, "utf8");
}

function startValidator(args: {
  ledgerDir: string;
  rpcPort: number;
  pool: PublicKey;
  poolAccountPath: string;
}): ChildProcess {
  return spawn(
    "solana-test-validator",
    [
      "--reset",
      "--quiet",
      "--ledger",
      args.ledgerDir,
      "--rpc-port",
      String(args.rpcPort),
      "--faucet-port",
      String(args.rpcPort + 1_000),
      "--bpf-program",
      PROGRAM_ID.toBase58(),
      programSoPath(),
      "--account",
      args.pool.toBase58(),
      args.poolAccountPath,
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForRpc(connection: Connection, validator: ChildProcess): Promise<void> {
  const started = performance.now();
  let stderr = "";
  validator.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString("utf8");
  });
  while (performance.now() - started < 20_000) {
    if (validator.exitCode !== null) {
      throw new Error(`validator exited early with code ${validator.exitCode}: ${stderr}`);
    }
    try {
      await connection.getVersion();
      return;
    } catch {
      await sleep(100);
    }
  }
  throw new Error(`validator did not become ready within 20s: ${stderr}`);
}

async function waitForConfirmedSignature(
  connection: Connection,
  signature: string,
): Promise<void> {
  const started = performance.now();
  while (performance.now() - started < 20_000) {
    const status = await connection.getSignatureStatuses([signature], {
      searchTransactionHistory: true,
    });
    const value = status.value[0];
    if (value?.err) throw new Error(`transaction failed: ${JSON.stringify(value.err)}`);
    if (
      value?.confirmationStatus === "confirmed" ||
      value?.confirmationStatus === "finalized"
    ) {
      return;
    }
    await sleep(100);
  }
  throw new Error(`signature was not confirmed within 20s: ${signature}`);
}

function runCli(command: string, args: readonly string[]): string {
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed\n${(result.stderr || result.stdout).trim()}`,
    );
  }
  return result.stdout.trim();
}

function runJsonCli<T>(command: string, args: readonly string[]): T {
  return JSON.parse(runCli(command, args)) as T;
}

function extractCliSignature(payload: unknown): string | null {
  if (
    payload &&
    typeof payload === "object" &&
    "signature" in payload &&
    typeof (payload as { signature: unknown }).signature === "string"
  ) {
    return (payload as { signature: string }).signature;
  }
  if (
    payload &&
    typeof payload === "object" &&
    "commandOutput" in payload &&
    payload.commandOutput &&
    typeof payload.commandOutput === "object"
  ) {
    const commandOutput = payload.commandOutput as {
      signature?: unknown;
      transactionData?: { signature?: unknown };
    };
    if (typeof commandOutput.signature === "string") return commandOutput.signature;
    if (typeof commandOutput.transactionData?.signature === "string") {
      return commandOutput.transactionData.signature;
    }
  }
  return null;
}

async function sendInstructions(args: {
  connection: Connection;
  payer: Keypair;
  instructions: readonly TransactionInstruction[];
}): Promise<TxResult> {
  const blockhash = await args.connection.getLatestBlockhash("processed");
  const tx = new Transaction({
    feePayer: args.payer.publicKey,
    blockhash: blockhash.blockhash,
    lastValidBlockHeight: blockhash.lastValidBlockHeight,
  }).add(...args.instructions);
  tx.sign(args.payer);
  const simulation = await args.connection.simulateTransaction(tx);
  if (simulation.value.err) {
    throw new Error(
      `simulation failed: ${JSON.stringify(simulation.value.err)}\n${(
        simulation.value.logs ?? []
      ).join("\n")}`,
    );
  }
  const signature = await args.connection.sendRawTransaction(tx.serialize(), {
    preflightCommitment: "processed",
  });
  await waitForConfirmedSignature(args.connection, signature);
  return {
    signature,
    unitsConsumed: simulation.value.unitsConsumed ?? null,
    logs: simulation.value.logs ?? [],
  };
}

async function readAccountData(
  connection: Connection,
  pubkey: PublicKey,
): Promise<Buffer> {
  const account = await connection.getAccountInfo(pubkey, "processed");
  if (!account) throw new Error(`missing account ${pubkey.toBase58()}`);
  return Buffer.from(account.data);
}

function sourceHeaderForHash(args: {
  source: CompactSourceConfigArgs;
  baseMint: PublicKey;
  quoteMint: PublicKey;
}): Pick<
  SourceConfigHeader,
  | "feedId"
  | "sourceIndex"
  | "adapterType"
  | "direction"
  | "adapterVersion"
  | "programId"
  | "poolOrMarket"
  | "baseVault"
  | "quoteVault"
  | "baseMint"
  | "quoteMint"
  | "tokenProgram"
  | "vaultAuthority"
> {
  return {
    feedId: args.source.feedId,
    sourceIndex: args.source.sourceIndex,
    adapterType: args.source.adapterType,
    direction: args.source.direction,
    adapterVersion: args.source.adapterVersion,
    programId: args.source.programId,
    poolOrMarket: args.source.poolOrMarket,
    baseVault: args.source.baseVault,
    quoteVault: args.source.quoteVault,
    baseMint: args.baseMint.toBuffer(),
    quoteMint: args.quoteMint.toBuffer(),
    tokenProgram: args.source.tokenProgram,
    vaultAuthority: args.source.vaultAuthority,
  };
}

function jsonReplacer(_key: string, value: unknown): unknown {
  return typeof value === "bigint" ? value.toString() : value;
}

async function main(): Promise<void> {
  const rpcPort = Number(process.env.MIMIR_LOCALNET_RPC_PORT ?? DEFAULT_RPC_PORT);
  const rpcUrl = `http://127.0.0.1:${rpcPort}`;
  const tempDir = await mkdtemp(path.join(tmpdir(), "mimir-damm-v2-localnet-"));
  const ledgerDir = path.join(tempDir, "ledger");
  const payer = Keypair.generate();
  const baseMint = Keypair.generate();
  const quoteMint = Keypair.generate();
  const dammPool = Keypair.generate();
  const dammBaseVault = Keypair.generate();
  const dammQuoteVault = Keypair.generate();
  const poolAccountPath = path.join(tempDir, "damm-v2-pool-account.json");
  const cliConfigPath = path.join(tempDir, "solana-cli.yml");
  const payerKeypairPath = path.join(tempDir, "payer.json");
  const baseMintKeypairPath = path.join(tempDir, "base-mint.json");
  const quoteMintKeypairPath = path.join(tempDir, "quote-mint.json");
  const dammBaseVaultKeypairPath = path.join(tempDir, "damm-base-vault.json");
  const dammQuoteVaultKeypairPath = path.join(tempDir, "damm-quote-vault.json");

  await writeKeypairFile(payerKeypairPath, payer);
  await writeKeypairFile(baseMintKeypairPath, baseMint);
  await writeKeypairFile(quoteMintKeypairPath, quoteMint);
  await writeKeypairFile(dammBaseVaultKeypairPath, dammBaseVault);
  await writeKeypairFile(dammQuoteVaultKeypairPath, dammQuoteVault);
  await writeAccountJsonFile({
    filePath: poolAccountPath,
    pubkey: dammPool.publicKey,
    owner: METEORA_DAMM_V2_PROGRAM_ID,
    data: buildDammPoolAccountData({
      baseMint: baseMint.publicKey,
      quoteMint: quoteMint.publicKey,
      baseVault: dammBaseVault.publicKey,
      quoteVault: dammQuoteVault.publicKey,
    }),
  });
  const validator = startValidator({
    ledgerDir,
    rpcPort,
    pool: dammPool.publicKey,
    poolAccountPath,
  });
  const connection = new Connection(rpcUrl, "processed");
  const startedAt = performance.now();

  try {
    await waitForRpc(connection, validator);
    const validatorReadyMs = performance.now() - startedAt;
    const airdropSig = await connection.requestAirdrop(payer.publicKey, 2_000_000_000);
    await waitForConfirmedSignature(connection, airdropSig);
    runCli("solana", [
      "config",
      "set",
      "--config",
      cliConfigPath,
      "--url",
      rpcUrl,
      "--keypair",
      payerKeypairPath,
    ]);
    const cliSignatures = [
      extractCliSignature(
        runJsonCli("spl-token", [
          "create-token",
          "--config",
          cliConfigPath,
          "--fee-payer",
          payerKeypairPath,
          "--decimals",
          "9",
          "--mint-authority",
          payer.publicKey.toBase58(),
          "--output",
          "json-compact",
          baseMintKeypairPath,
        ]),
      ),
      extractCliSignature(
        runJsonCli("spl-token", [
          "create-token",
          "--config",
          cliConfigPath,
          "--fee-payer",
          payerKeypairPath,
          "--decimals",
          "6",
          "--mint-authority",
          payer.publicKey.toBase58(),
          "--output",
          "json-compact",
          quoteMintKeypairPath,
        ]),
      ),
      extractCliSignature(
        runJsonCli("spl-token", [
          "create-account",
          "--config",
          cliConfigPath,
          "--fee-payer",
          payerKeypairPath,
          "--owner",
          dammPool.publicKey.toBase58(),
          "--output",
          "json-compact",
          baseMint.publicKey.toBase58(),
          dammBaseVaultKeypairPath,
        ]),
      ),
      extractCliSignature(
        runJsonCli("spl-token", [
          "create-account",
          "--config",
          cliConfigPath,
          "--fee-payer",
          payerKeypairPath,
          "--owner",
          dammPool.publicKey.toBase58(),
          "--output",
          "json-compact",
          quoteMint.publicKey.toBase58(),
          dammQuoteVaultKeypairPath,
        ]),
      ),
      extractCliSignature(
        runJsonCli("spl-token", [
          "mint",
          "--config",
          cliConfigPath,
          "--fee-payer",
          payerKeypairPath,
          "--output",
          "json-compact",
          baseMint.publicKey.toBase58(),
          LOCALNET_TOKEN_UI_AMOUNT,
          dammBaseVault.publicKey.toBase58(),
        ]),
      ),
      extractCliSignature(
        runJsonCli("spl-token", [
          "mint",
          "--config",
          cliConfigPath,
          "--fee-payer",
          payerKeypairPath,
          "--output",
          "json-compact",
          quoteMint.publicKey.toBase58(),
          LOCALNET_TOKEN_UI_AMOUNT,
          dammQuoteVault.publicKey.toBase58(),
        ]),
      ),
    ].filter((signature): signature is string => signature != null);

    const feedConfig = findFeedConfigPda(TEST_FEED_ID, PROGRAM_ID)[0];
    const registry = findOracleRegistryPda(0, PROGRAM_ID)[0];
    const sourcingPlan = findSourcingPlanPda(
      TEST_FEED_ID,
      TEST_PLAN_ID,
      TEST_PLAN_VERSION,
      PROGRAM_ID,
    )[0];
    const feedTwap = findFeedTwapPda(TEST_FEED_ID, TEST_TWAP_VERSION, PROGRAM_ID)[0];
    const snapshot = findFeedSnapshotPda(TEST_FEED_ID, PROGRAM_ID)[0];
    const sourceConfigs = [0, 1, 2].map((sourceIndex) =>
      findSourceConfigPda(TEST_FEED_ID, sourceIndex, PROGRAM_ID)[0],
    );
    const sourceRings = [0, 1, 2].map((sourceIndex) =>
      findSourceRingPda(TEST_FEED_ID, sourceIndex, TEST_RING_VERSION, PROGRAM_ID)[0],
    );

    const fakeDlmmPools = [Keypair.generate().publicKey, Keypair.generate().publicKey];
    const fakeDlmmBaseVaults = [Keypair.generate().publicKey, Keypair.generate().publicKey];
    const fakeDlmmQuoteVaults = [Keypair.generate().publicKey, Keypair.generate().publicKey];
    const fakeDlmmActiveBinArrays = [
      Keypair.generate().publicKey,
      Keypair.generate().publicKey,
    ];
    const dammSourceHeader = buildTestSourceConfigHeader(0, (data) => {
      data[SOURCE_OFFSETS.adapterType] = SourceAdapterType.MeteoraDammV2;
      data[SOURCE_OFFSETS.direction] = SourceDirection.QuotePerBase;
      METEORA_DAMM_V2_PROGRAM_ID.toBuffer().copy(data, SOURCE_OFFSETS.programId);
      dammPool.publicKey.toBuffer().copy(data, SOURCE_OFFSETS.poolOrMarket);
      dammBaseVault.publicKey.toBuffer().copy(data, SOURCE_OFFSETS.baseVault);
      dammQuoteVault.publicKey.toBuffer().copy(data, SOURCE_OFFSETS.quoteVault);
      baseMint.publicKey.toBuffer().copy(data, SOURCE_OFFSETS.baseMint);
      quoteMint.publicKey.toBuffer().copy(data, SOURCE_OFFSETS.quoteMint);
      SPL_TOKEN_PROGRAM_ID.toBuffer().copy(data, SOURCE_OFFSETS.tokenProgram);
      dammPool.publicKey.toBuffer().copy(data, SOURCE_OFFSETS.vaultAuthority);
      data.writeUInt16LE(1, SOURCE_OFFSETS.venueGroup);
      data.writeUInt16LE(1, SOURCE_OFFSETS.routeCorrelationGroup);
      writeU128(data, SOURCE_OFFSETS.minLiquidityNative, 1n);
      writeU128(data, SOURCE_OFFSETS.minDepthTo50BpsNative, 1n);
    });
    const dlmmSourceHeaders = [1, 2].map((sourceIndex, localIndex) =>
      buildTestMeteoraDlmmSourceConfigHeader(sourceIndex, (data) => {
        data[SOURCE_OFFSETS.direction] = SourceDirection.QuotePerBase;
        METEORA_DLMM_PROGRAM_ID.toBuffer().copy(data, SOURCE_OFFSETS.programId);
        fakeDlmmPools[localIndex]!.toBuffer().copy(data, SOURCE_OFFSETS.poolOrMarket);
        fakeDlmmBaseVaults[localIndex]!.toBuffer().copy(data, SOURCE_OFFSETS.baseVault);
        fakeDlmmQuoteVaults[localIndex]!.toBuffer().copy(data, SOURCE_OFFSETS.quoteVault);
        baseMint.publicKey.toBuffer().copy(data, SOURCE_OFFSETS.baseMint);
        quoteMint.publicKey.toBuffer().copy(data, SOURCE_OFFSETS.quoteMint);
        SPL_TOKEN_PROGRAM_ID.toBuffer().copy(data, SOURCE_OFFSETS.tokenProgram);
        fakeDlmmPools[localIndex]!.toBuffer().copy(data, SOURCE_OFFSETS.vaultAuthority);
        data.writeUInt16LE(2, SOURCE_OFFSETS.venueGroup);
        data.writeUInt16LE(2, SOURCE_OFFSETS.routeCorrelationGroup);
        writeU128(data, SOURCE_OFFSETS.minLiquidityNative, 1n);
        writeU128(data, SOURCE_OFFSETS.minDepthTo50BpsNative, 1n);
      }),
    );
    const sourceHeaders = [dammSourceHeader, ...dlmmSourceHeaders];
    const compactSources = sourceHeaders.map(compactSourceConfigArgsFromHeader);
    const sourceSetHash = computeMintOracleSourceSetHash(compactSources);
    const dammHashInput: MeteoraDammV2SourceAccountsHashInput = {
      sourceConfigAddress: sourceConfigs[0]!,
      sourceConfig: sourceHeaderForHash({
        source: compactSources[0]!,
        baseMint: baseMint.publicKey,
        quoteMint: quoteMint.publicKey,
      }),
      poolOrMarket: dammPool.publicKey,
      baseVault: dammBaseVault.publicKey,
      quoteVault: dammQuoteVault.publicKey,
    };
    const dlmmHashInputs: MeteoraDlmmSourceAccountsHashInput[] = [1, 2].map(
      (sourceIndex) => ({
        sourceConfigAddress: sourceConfigs[sourceIndex]!,
        sourceConfig: sourceHeaderForHash({
          source: compactSources[sourceIndex]!,
          baseMint: baseMint.publicKey,
          quoteMint: quoteMint.publicKey,
        }),
        poolOrMarket: fakeDlmmPools[sourceIndex - 1]!,
        baseVault: fakeDlmmBaseVaults[sourceIndex - 1]!,
        quoteVault: fakeDlmmQuoteVaults[sourceIndex - 1]!,
        activeBinArray: fakeDlmmActiveBinArrays[sourceIndex - 1]!,
      }),
    );
    const sourceHashInputs: SourceAccountsHashInput[] = [
      dammHashInput,
      ...dlmmHashInputs,
    ];
    const dammAccountsHash = computeMeteoraDammV2SourceAccountsHash(dammHashInput);
    const dlmmAccountsHashes = [
      computeMeteoraDlmmSourceAccountsHash(dlmmHashInputs[0]!),
      computeMeteoraDlmmSourceAccountsHash(dlmmHashInputs[1]!),
    ];
    const accountsHash = computeRetainedRingSourcesAccountsHash(sourceHashInputs);
    const adapterMask =
      (1n << BigInt(SourceAdapterType.MeteoraDammV2)) |
      (1n << BigInt(SourceAdapterType.MeteoraDlmm));
    const planHash = computeMintOraclePlanHash({
      feedId: TEST_FEED_ID,
      sourceSetHash,
      accountsHash,
      planId: TEST_PLAN_ID,
      planVersion: TEST_PLAN_VERSION,
      adapterMask,
    });

    const registryHeader = buildTestOracleRegistryHeader((data) => {
      payer.publicKey.toBuffer().copy(data, REGISTRY_OFFSETS.authority);
      writeU64(data, REGISTRY_OFFSETS.supportedAdapterMask, adapterMask);
    });
    const feedConfigHeader = buildTestFeedConfigHeader((data) => {
      baseMint.publicKey.toBuffer().copy(data, CONFIG_OFFSETS.baseMint);
      quoteMint.publicKey.toBuffer().copy(data, CONFIG_OFFSETS.quoteMint);
      data[CONFIG_OFFSETS.minSourceCount] = 3;
      data[CONFIG_OFFSETS.minVenueCount] = 2;
      data[CONFIG_OFFSETS.minCorrelationGroupCount] = 2;
      sourceSetHash.copy(data, CONFIG_OFFSETS.sourceSetHash);
      sourcingPlan.toBuffer().copy(data, CONFIG_OFFSETS.defaultSourcingPlan);
      sourcingPlan.toBuffer().copy(data, CONFIG_OFFSETS.fallbackSourcingPlan);
    });
    const planHeader = buildTestSourcingPlanHeader((data) => {
      data[PLAN_OFFSETS.minSources] = 3;
      data[PLAN_OFFSETS.minVenues] = 2;
      data[PLAN_OFFSETS.minCorrelationGroups] = 2;
      baseMint.publicKey.toBuffer().copy(data, PLAN_OFFSETS.baseMint);
      quoteMint.publicKey.toBuffer().copy(data, PLAN_OFFSETS.quoteMint);
      sourceSetHash.copy(data, PLAN_OFFSETS.sourceSetHash);
      accountsHash.copy(data, PLAN_OFFSETS.accountsHash);
      planHash.copy(data, PLAN_OFFSETS.planHash);
      writeU64(data, PLAN_OFFSETS.adapterMask, adapterMask);
    });
    const seedTwapHeader = buildTestFeedTwapStateHeader((data) => {
      planHash.copy(data, TWAP_OFFSETS.selectedPlanHash);
      writeU64(data, TWAP_OFFSETS.sourceMask, 0b111n);
      writeU128(data, TWAP_OFFSETS.minDepthTo50BpsWindow, 250_000n);
      writeU128(data, TWAP_OFFSETS.manipulationCostFloorWindow, 250_000n);
      data.writeUInt16LE(50, TWAP_OFFSETS.maxConfidenceBps);
      data.writeUInt16LE(100, TWAP_OFFSETS.maxDispersionBps);
      writeU128(data, TWAP_OFFSETS.attackerSetEconLossFloorWindowNative, 500_000n);
      writeU128(
        data,
        TWAP_OFFSETS.attackerSetCapitalRequiredFloorWindowNative,
        10_000_000n,
      );
      data.writeUInt16LE(6_700, TWAP_OFFSETS.attackerSetWeightBps);
      data[TWAP_OFFSETS.attackerSetSourceCount] = 2;
      data[TWAP_OFFSETS.effectiveSourceCount] = 3;
      writeU64(data, TWAP_OFFSETS.attackerSourceMask, 0b011n);
      writeThreeSourceCapTable(data, TWAP_OFFSETS.sourceTableCount, TWAP_OFFSETS.sourceTable);
    });
    const seedSnapshotHeader = buildTestSnapshotHeader((data) => {
      feedConfig.toBuffer().copy(data, OFFSETS.feedConfig);
      planHash.copy(data, OFFSETS.sourcingPlanHash);
      data[OFFSETS.sourceCount] = 3;
      data[OFFSETS.venueCount] = 2;
      data[OFFSETS.correlationGroupCount] = 2;
      writeU64(data, OFFSETS.sourceMask, 0b111n);
      writeU128(data, OFFSETS.attackerSetEconLossFloorNative, 500_000n);
      writeU128(data, OFFSETS.attackerSetCapitalRequiredFloorNative, 10_000_000n);
      data.writeUInt16LE(6_700, OFFSETS.attackerSetWeightBps);
      data[OFFSETS.attackerSetSourceCount] = 2;
      data[OFFSETS.effectiveSourceCount] = 3;
      writeU64(data, OFFSETS.attackerSourceMask, 0b011n);
    });

    const setupResults = [];
    setupResults.push(
      await sendInstructions({
        connection,
        payer,
        instructions: [
          createLocalnetFixtureUpsertRegistryInstruction({
            payer: payer.publicKey,
            registry,
            registryHeader,
            cluster: "localnet",
            programId: PROGRAM_ID,
          }),
        ],
      }),
    );
    setupResults.push(
      await sendInstructions({
        connection,
        payer,
        instructions: [
          createLocalnetFixtureUpsertFeedConfigInstruction({
            payer: payer.publicKey,
            feedConfig,
            feedConfigHeader,
            cluster: "localnet",
            programId: PROGRAM_ID,
          }),
        ],
      }),
    );
    for (const [index, sourceConfigHeader] of sourceHeaders.entries()) {
      setupResults.push(
        await sendInstructions({
          connection,
          payer,
          instructions: [
            createLocalnetFixtureUpsertSourceConfigInstruction({
              payer: payer.publicKey,
              sourceConfig: sourceConfigs[index]!,
              sourceConfigHeader,
              cluster: "localnet",
              programId: PROGRAM_ID,
            }),
          ],
        }),
      );
    }
    setupResults.push(
      await sendInstructions({
        connection,
        payer,
        instructions: [
          createLocalnetFixtureUpsertSourcingPlanInstruction({
            payer: payer.publicKey,
            sourcingPlan,
            sourcingPlanHeader: planHeader,
            cluster: "localnet",
            programId: PROGRAM_ID,
          }),
        ],
      }),
    );
    setupResults.push(
      await sendInstructions({
        connection,
        payer,
        instructions: [
          createLocalnetFixtureUpsertFeedTwapInstruction({
            payer: payer.publicKey,
            feedTwap,
            feedTwapHeader: seedTwapHeader,
            cluster: "localnet",
            programId: PROGRAM_ID,
          }),
        ],
      }),
    );
    setupResults.push(
      await sendInstructions({
        connection,
        payer,
        instructions: [
          createLocalnetFixtureUpsertSnapshotInstruction({
            payer: payer.publicKey,
            snapshot,
            snapshotHeader: seedSnapshotHeader,
            cluster: "localnet",
            programId: PROGRAM_ID,
          }),
        ],
      }),
    );

    const fixtureRingSlot = BigInt(Math.max(await connection.getSlot("processed"), 4));
    const upsertDlmmRings = await sendInstructions({
      connection,
      payer,
      instructions: [1, 2].map((sourceIndex) =>
        createLocalnetFixtureUpsertSourceRingCompactInstruction({
          payer: payer.publicKey,
          sourceRing: sourceRings[sourceIndex]!,
          sourceConfig: sourceConfigs[sourceIndex]!,
          ring: buildTestCompactSourceRingArgs(sourceIndex, (args) => {
            args.observationKind = ObservationKind.Spot;
            args.sampleCount = 4;
            args.capacity = 16;
            args.head = 3;
            args.newestSlot = fixtureRingSlot;
            args.oldestSlot = fixtureRingSlot - 4n;
            args.lastActivitySlot = fixtureRingSlot;
            args.selectedPlanHash = planHash;
            args.lastConfidenceBps = 5;
            args.lastSpreadBps = 5;
            args.lastDepthTo50BpsNative = 250_000n;
            args.lastLiquidityNative = 1_000_000n;
            args.lastPriceX64 = LOCALNET_PRICE_X64;
            args.cumulativePriceX64 = LOCALNET_PRICE_X64 * 4n;
          }),
          cluster: "localnet",
          programId: PROGRAM_ID,
        }),
      ),
    });

    const refreshDamm = await sendInstructions({
      connection,
      payer,
      instructions: [
        createRefreshSourceRingFromMeteoraDammV2Instruction({
          payer: payer.publicKey,
          sourceRing: sourceRings[0]!,
          sourceConfig: sourceConfigs[0]!,
          feedConfig,
          sourcingPlan,
          baseVault: dammBaseVault.publicKey,
          quoteVault: dammQuoteVault.publicKey,
          pool: dammPool.publicKey,
          refresh: {
            feedId: TEST_FEED_ID,
            sourceIndex: 0,
            ringVersion: TEST_RING_VERSION,
            minSlotGap: 1,
            expectedSourceConfigRevision: 1n,
            expectedSourceSetRevision: 1n,
            expectedPrevNewestSlot: 0n,
            expectedPlanHash: planHash,
          },
          programId: PROGRAM_ID,
        }),
      ],
    });
    const dammRing = decodeSourceObservationRingHeader(
      await readAccountData(connection, sourceRings[0]!),
    );
    if (
      dammRing.adapterType !== SourceAdapterType.MeteoraDammV2 ||
      dammRing.lastPriceX64 === 0n ||
      dammRing.lastDepthTo50BpsNative === 0n
    ) {
      throw new Error("DammV2RingRefreshDidNotMaterialize");
    }
    const preRefreshRings = await Promise.all(
      sourceRings.map(async (sourceRing) =>
        decodeSourceObservationRingHeader(await readAccountData(connection, sourceRing)),
      ),
    );
    const refreshMultiSource = await sendInstructions({
      connection,
      payer,
      instructions: [
        createRefreshFeedTwapFromRingsAndSnapshotInstruction({
          snapshot,
          feedConfig,
          registry,
          sourcingPlan,
          feedTwap,
          sourceConfigs,
          sourceRings,
          refresh: {
            twapPolicy: {
              expectedFeedId: TEST_FEED_ID,
              twapVersion: TEST_TWAP_VERSION,
              maxObservationAgeSlots: 10_000,
              minSourceCount: 3,
              expectedPrevRevision: 1n,
              expectedNewRevision: 2n,
            },
            maxTwapAgeSlots: 10_000,
            expectedPrevSnapshotRevision: 1n,
            expectedNewSnapshotRevision: 2n,
            sourceCount: 3,
          },
          programId: PROGRAM_ID,
        }),
      ],
    });
    const twap = decodeFeedTwapStateHeader(await readAccountData(connection, feedTwap));
    const refreshedSnapshot = decodeFeedSnapshotHeader(
      await readAccountData(connection, snapshot),
    );
    if (
      twap.revision !== 2n ||
      twap.sourceMask !== 0b111n ||
      refreshedSnapshot.snapshotRevision !== 2n ||
      refreshedSnapshot.sourceCount !== 3 ||
      refreshedSnapshot.routeabilityStatus !== RouteabilityStatus.TierA ||
      refreshedSnapshot.riskTier !== RiskTier.TierA
    ) {
      throw new Error("MultiSourceMeteoraRefreshDidNotActivate");
    }

    const report = {
      schema: "mimir-localnet-damm-v2-adapter-report-v1",
      cluster: "localnet",
      programId: PROGRAM_ID.toBase58(),
      validatorReadyMs: Math.round(validatorReadyMs),
      safety: {
        deploysToPublicCluster: false,
        usesLocalValidatorBpfProgramLoad: true,
      },
      accounts: {
        feedId: Buffer.from(TEST_FEED_ID).toString("hex"),
        feedConfig: feedConfig.toBase58(),
        sourcingPlan: sourcingPlan.toBase58(),
        feedTwap: feedTwap.toBase58(),
        snapshot: snapshot.toBase58(),
        dammPool: dammPool.publicKey.toBase58(),
        dammBaseVault: dammBaseVault.publicKey.toBase58(),
        dammQuoteVault: dammQuoteVault.publicKey.toBase58(),
      },
      hashes: {
        sourceSetHash: sourceSetHash.toString("hex"),
        dammAccountsHash: dammAccountsHash.toString("hex"),
        dlmmAccountsHashes: dlmmAccountsHashes.map((hash) => hash.toString("hex")),
        retainedRingAccountsHash: accountsHash.toString("hex"),
        planHash: planHash.toString("hex"),
      },
      setup: {
        airdropSignature: airdropSig,
        splTokenSignatures: cliSignatures,
        fixtureTransactions: setupResults,
        dlmmRingFixtureTransaction: upsertDlmmRings,
      },
      dammV2ExecutableRefresh: {
        ...refreshDamm,
        adapterType: dammRing.adapterType,
        observationKind: dammRing.observationKind,
        newestSlot: dammRing.newestSlot,
        lastPriceX64: dammRing.lastPriceX64,
        lastDepthTo50BpsNative: dammRing.lastDepthTo50BpsNative,
        lastLiquidityNative: dammRing.lastLiquidityNative,
        lastFeeRatePpm: dammRing.lastFeeRatePpm,
      },
      preRefreshRings,
      multiSourceMeteoraRefresh: {
        ...refreshMultiSource,
        twapRevision: twap.revision,
        twapSourceMask: twap.sourceMask,
        snapshotRevision: refreshedSnapshot.snapshotRevision,
        snapshotSourceCount: refreshedSnapshot.sourceCount,
        snapshotVenueCount: refreshedSnapshot.venueCount,
        snapshotCorrelationGroupCount: refreshedSnapshot.correlationGroupCount,
        snapshotRouteabilityStatus: refreshedSnapshot.routeabilityStatus,
        snapshotRiskTier: refreshedSnapshot.riskTier,
      },
    };
    await mkdir(path.dirname(REPORT_PATH), { recursive: true });
    await writeFile(REPORT_PATH, `${JSON.stringify(report, jsonReplacer, 2)}\n`, "utf8");
    console.log(
      JSON.stringify(
        {
          report: REPORT_PATH,
          dammV2Units: refreshDamm.unitsConsumed,
          multiSourceUnits: refreshMultiSource.unitsConsumed,
          dammV2Signature: refreshDamm.signature,
          multiSourceSignature: refreshMultiSource.signature,
        },
        null,
        2,
      ),
    );
  } finally {
    validator.kill("SIGTERM");
    await sleep(250);
    await rm(tempDir, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
