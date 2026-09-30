import {
  mkdir,
  readFile,
  writeFile } from "node:fs/promises";
import path from "node:path";
import {
  AddressLookupTableAccount,
  ComputeBudgetProgram,
  PublicKey,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  } from "@solana/web3.js";
import {
  createRefreshFeedTwapFromRingsAndSnapshotInstruction,
  createRefreshFiveCpmmSourcesAndFeedTwapInstruction,
  createRefreshFourCpmmSourcesAndFeedTwapInstruction,
  createRefreshSourceRingFromCpmmInstruction,
  findFeedBucketPda,
  findFeedConfigPda,
  findFeedSnapshotPda,
  findFeedTwapPda,
  findOracleRegistryPda,
  findSourceConfigPda,
  findSourceRingPda,
  findSourcingPlanPda,
  MIMIR_PROGRAM_ID,
} from "../src/index.js";
import {
} from "../src/instructions.js";
import {
  TEST_FEED_ID,
  TEST_PLAN_HASH,
  TEST_PLAN_ID,
  TEST_PLAN_VERSION,
  TEST_RING_VERSION,
  TEST_TWAP_VERSION
} from "../src/fixtures.js";

const PACKET_LIMIT_BYTES = 1232;
const PAYER = new PublicKey("2KmHw8VbShuz9xfj3ecEjBM5nPKR5BcYHRDSFfK1286t");
const COLADA_WRAPPER_PROGRAM_ID = new PublicKey(
  "Ftgz6MUkd3Cuvke51kiDokNQ6dZ9GXUdxCgEsd6iYBAZ",
);
const MATCHER_PROGRAM_ID = new PublicKey(
  "6AMpGE29HJ4esjbn9RmHcsNXzdsBiJm8Dp4KZoYCGKMK",
);
const RECENT_BLOCKHASH = "11111111111111111111111111111111";

const PREVIOUS_TWAP_REVISION = 41n;
const ACCEPTED_TWAP_REVISION = 42n;
const PREVIOUS_SNAPSHOT_REVISION = 13n;
const ACCEPTED_SNAPSHOT_REVISION = 14n;
const ACCEPTED_RUNTIME_REVISION = 12n;
const ACCEPTED_ORACLE_SLOT = 1_000_004n;
const ACCEPTED_ORACLE_PRICE = 1_809_000n;
const ACCEPTED_ORACLE_PUBLISH_TIME = 1_778_000_000n;
const FRESHNESS_WINDOW_SLOTS = 2048;

const SOURCE_INDICES = [0, 1, 2, 3] as const;
const SNAPSHOT_PUBKEY = findFeedSnapshotPda(TEST_FEED_ID, MIMIR_PROGRAM_ID)[0];
const FEED_CONFIG_PUBKEY = findFeedConfigPda(TEST_FEED_ID, MIMIR_PROGRAM_ID)[0];
const FEED_TWAP_PUBKEY = findFeedTwapPda(
  TEST_FEED_ID,
  TEST_TWAP_VERSION,
  MIMIR_PROGRAM_ID,
)[0];
const REGISTRY_PUBKEY = findOracleRegistryPda(0, MIMIR_PROGRAM_ID)[0];
const SOURCING_PLAN_PUBKEY = findSourcingPlanPda(
  TEST_FEED_ID,
  TEST_PLAN_ID,
  TEST_PLAN_VERSION,
  MIMIR_PROGRAM_ID,
)[0];
const SOURCE_CONFIG_PUBKEYS = SOURCE_INDICES.map((sourceIndex) =>
  findSourceConfigPda(TEST_FEED_ID, sourceIndex, MIMIR_PROGRAM_ID)[0],
);
const SOURCE_RING_PUBKEYS = SOURCE_INDICES.map((sourceIndex) =>
  findSourceRingPda(
    TEST_FEED_ID,
    sourceIndex,
    TEST_RING_VERSION,
    MIMIR_PROGRAM_ID,
  )[0],
);

type AccountMeta = {
  pubkey: PublicKey;
  isSigner: boolean;
  isWritable: boolean;
};

type ColadaPacketFitRecord = {
  name: string;
  canonicalPath: string;
  txEncoding: string;
  serializedTransactionBytes: number;
  accountMetaCount: number;
  instructionCount: number;
  signerCount: number;
  usesAltCompression: boolean;
  lookupTableAddressCount: number;
  providerPayloadBytes: number;
  packetLimitBytes: number;
  fitsPacketLimit: boolean;
  headroomBytes: number;
};

type ColadaPacketPolicy =
  | "v0_alt_required"
  | "v0_alt_optional"
  | "does_not_fit";

type MimirRefreshPath = {
  name: string;
  programAdmittedByMatcher: boolean;
  labels: string[];
  notes: string;
  instructions: TransactionInstruction[];
};

type ColadaActionBundle = {
  actionKey: string;
  canonicalPath: string;
  labels: string[];
  instructions: TransactionInstruction[];
  supportedWithMimirRuntime: boolean;
  notes: string;
};

const COLADA = {
  config: stablePublicKey(110),
  traderAccount: stablePublicKey(111),
  traderLegitState: stablePublicKey(112),
  tradingSession: stablePublicKey(113),
  marketScope: stablePublicKey(114),
  authorizationLane: stablePublicKey(115),
  marginBucket: stablePublicKey(116),
  marketMargin: stablePublicKey(117),
  position: stablePublicKey(118),
  feeVault: stablePublicKey(119),
  marketVaultToken: stablePublicKey(120),
  matcherMarket: stablePublicKey(121),
  matcherRuntime: stablePublicKey(122),
  templateTrust: stablePublicKey(123),
  marketFunding: stablePublicKey(124),
  marketSolvency: stablePublicKey(125),
  directTradingEpisode: stablePublicKey(126),
  backerRound: stablePublicKey(127),
  settlerQxToken: stablePublicKey(128),
  liquidationRewardFrontier: stablePublicKey(129),
  liquidationRewardClaim: stablePublicKey(130),
  collection: stablePublicKey(131),
  agentNft: stablePublicKey(132),
  orderIntentIndex: stablePublicKey(133),
  orderIntentFrontier: stablePublicKey(134),
  parentOrderIntent: stablePublicKey(135),
  stopOrderIntent: stablePublicKey(136),
  takeOrderIntent: stablePublicKey(137),
  previousOrderIntent: stablePublicKey(138),
  nextOrderIntent: stablePublicKey(139),
  coladaFeedbackSigner: stablePublicKey(140),
  agent8004: stablePublicKey(141),
  atomCreatorPolicy: stablePublicKey(142),
  atomLegitSnapshot: stablePublicKey(143),
  atomSourceAuthority: stablePublicKey(144),
  agentRegistry8004Program: stablePublicKey(145),
  atomProgram: stablePublicKey(146),
  wsolMint: stablePublicKey(147),
};

const MARKET_ORACLE_POLICY_PUBKEY = PublicKey.findProgramAddressSync(
  [Buffer.from("market_oracle_policy"), COLADA.matcherMarket.toBuffer()],
  MATCHER_PROGRAM_ID,
)[0];

function stablePublicKey(seed: number): PublicKey {
  const bytes = Buffer.alloc(32, 0);
  bytes.writeUInt32LE(seed, 0);
  bytes.writeUInt32LE((seed ^ 0x9e3779b9) >>> 0, 4);
  return new PublicKey(bytes);
}

function uniquePublicKeys(instructions: TransactionInstruction[]): PublicKey[] {
  const out: PublicKey[] = [];
  const seen = new Set<string>();
  for (const [instructionIndex, instruction] of instructions.entries()) {
    for (const [pubkeyIndex, pubkey] of [
      instruction.programId,
      ...instruction.keys.map((key) => key.pubkey),
    ].entries()) {
      if (!pubkey) {
        throw new Error(
          `Invalid instruction pubkey at instruction ${instructionIndex}, key ${pubkeyIndex}`,
        );
      }
      const base58 = pubkey.toBase58();
      if (!seen.has(base58)) {
        seen.add(base58);
        out.push(pubkey);
      }
    }
  }
  return out;
}

function uniqueSignerKeys(
  instructions: TransactionInstruction[],
  feePayer: PublicKey,
): PublicKey[] {
  const signers = new Map<string, PublicKey>();
  signers.set(feePayer.toBase58(), feePayer);
  for (const instruction of instructions) {
    for (const key of instruction.keys) {
      if (key.isSigner) signers.set(key.pubkey.toBase58(), key.pubkey);
    }
  }
  return [...signers.values()];
}

function uniqueNonSignerKeys(
  instructions: TransactionInstruction[],
  signers: PublicKey[],
): PublicKey[] {
  const signerSet = new Set(signers.map((signer) => signer.toBase58()));
  return uniquePublicKeys(instructions).filter(
    (pubkey) => !signerSet.has(pubkey.toBase58()),
  );
}

function serializedLegacyBytes(
  instructions: TransactionInstruction[],
  feePayer: PublicKey,
): number {
  const accountKeys = uniquePublicKeys([
    new TransactionInstruction({
      programId: feePayer,
      keys: [{ pubkey: feePayer, isSigner: true, isWritable: true }],
      data: Buffer.alloc(0),
    }),
    ...instructions,
  ]);
  const signerSet = new Set([feePayer.toBase58()]);
  for (const instruction of instructions) {
    for (const key of instruction.keys) {
      if (key.isSigner) signerSet.add(key.pubkey.toBase58());
    }
  }
  return (
    shortVecByteLength(signerSet.size) +
    signerSet.size * 64 +
    3 +
    shortVecByteLength(accountKeys.length) +
    accountKeys.length * 32 +
    32 +
    shortVecByteLength(instructions.length) +
    instructions.reduce(
      (sum, instruction) => sum + rawInstructionByteLength(instruction),
      0,
    )
  );
}

function compileV0Message(args: {
  instructions: TransactionInstruction[];
  feePayer: PublicKey;
  lookupTable?: AddressLookupTableAccount;
}) {
  return new TransactionMessage({
    payerKey: args.feePayer,
    recentBlockhash: RECENT_BLOCKHASH,
    instructions: args.instructions,
  }).compileToV0Message(args.lookupTable ? [args.lookupTable] : []);
}

function shortVecByteLength(value: number): number {
  let remaining = value;
  let length = 0;
  do {
    remaining >>= 7;
    length += 1;
  } while (remaining > 0);
  return length;
}

function compiledInstructionByteLength(instruction: {
  accountKeyIndexes: number[];
  data: Uint8Array;
}): number {
  return (
    1 +
    shortVecByteLength(instruction.accountKeyIndexes.length) +
    instruction.accountKeyIndexes.length +
    shortVecByteLength(instruction.data.length) +
    instruction.data.length
  );
}

function rawInstructionByteLength(instruction: TransactionInstruction): number {
  return (
    1 +
    shortVecByteLength(instruction.keys.length) +
    instruction.keys.length +
    shortVecByteLength(instruction.data.length) +
    instruction.data.length
  );
}

function v0MessageByteLength(
  message: ReturnType<typeof compileV0Message>,
): number {
  return (
    1 +
    3 +
    shortVecByteLength(message.staticAccountKeys.length) +
    message.staticAccountKeys.length * 32 +
    32 +
    shortVecByteLength(message.compiledInstructions.length) +
    message.compiledInstructions.reduce(
      (sum, instruction) => sum + compiledInstructionByteLength(instruction),
      0,
    ) +
    shortVecByteLength(message.addressTableLookups.length) +
    message.addressTableLookups.reduce(
      (sum, lookup) =>
        sum +
        32 +
        shortVecByteLength(lookup.writableIndexes.length) +
        lookup.writableIndexes.length +
        shortVecByteLength(lookup.readonlyIndexes.length) +
        lookup.readonlyIndexes.length,
      0,
    )
  );
}

function compiledLookupByteLength(
  lookup: ReturnType<typeof compileV0Message>["addressTableLookups"][number],
): number {
  return (
    32 +
    shortVecByteLength(lookup.writableIndexes.length) +
    lookup.writableIndexes.length +
    shortVecByteLength(lookup.readonlyIndexes.length) +
    lookup.readonlyIndexes.length
  );
}

function serializedV0Bytes(args: {
  instructions: TransactionInstruction[];
  feePayer: PublicKey;
  lookupTable?: AddressLookupTableAccount;
}): number {
  const message = compileV0Message(args);
  return (
    shortVecByteLength(message.header.numRequiredSignatures) +
    message.header.numRequiredSignatures * 64 +
    v0MessageByteLength(message)
  );
}

function createLookupTable(
  addresses: PublicKey[],
  authority: PublicKey,
): AddressLookupTableAccount {
  return new AddressLookupTableAccount({
    key: stablePublicKey(9001),
    state: {
      deactivationSlot: BigInt("18446744073709551615"),
      lastExtendedSlot: 1,
      lastExtendedSlotStartIndex: 0,
      authority,
      addresses,
    },
  });
}

function computeBudgetPrefix(): TransactionInstruction[] {
  return [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 300_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1_000 }),
  ];
}

function refreshTwapPolicy(sourceCount: number) {
  return {
    expectedFeedId: TEST_FEED_ID,
    twapVersion: TEST_TWAP_VERSION,
    maxObservationAgeSlots: FRESHNESS_WINDOW_SLOTS,
    minSourceCount: sourceCount,
    expectedPrevRevision: PREVIOUS_TWAP_REVISION,
    expectedNewRevision: ACCEPTED_TWAP_REVISION,
  };
}

function createFusedRingTwapSnapshotPath(): MimirRefreshPath {
  const refreshIx = createRefreshFeedTwapFromRingsAndSnapshotInstruction({
    snapshot: SNAPSHOT_PUBKEY,
    feedConfig: FEED_CONFIG_PUBKEY,
    registry: REGISTRY_PUBKEY,
    sourcingPlan: SOURCING_PLAN_PUBKEY,
    feedTwap: FEED_TWAP_PUBKEY,
    sourceConfigs: SOURCE_CONFIG_PUBKEYS,
    sourceRings: SOURCE_RING_PUBKEYS,
    refresh: {
      twapPolicy: refreshTwapPolicy(SOURCE_RING_PUBKEYS.length),
      maxTwapAgeSlots: FRESHNESS_WINDOW_SLOTS,
      expectedPrevSnapshotRevision: PREVIOUS_SNAPSHOT_REVISION,
      expectedNewSnapshotRevision: ACCEPTED_SNAPSHOT_REVISION,
      sourceCount: SOURCE_RING_PUBKEYS.length,
    },
    programId: MIMIR_PROGRAM_ID,
  });
  return {
    name: "fused-ring-twap-snapshot",
    programAdmittedByMatcher: false,
    labels: ["RefreshFeedTwapFromRingsAndSnapshot"],
    notes:
      "Optimized Mimir path measured with Colada action bundles. It becomes production-admitted only after Colada matcher sysvar proof accepts Mimir tag 60.",
    instructions: [refreshIx],
  };
}

function createColadaRefreshMarketStateMimirInstruction(): TransactionInstruction {
  const data = Buffer.alloc(50);
  data.writeUInt8(2, 0);
  data.writeUInt8(1, 1);
  data.writeBigUInt64LE(ACCEPTED_RUNTIME_REVISION, 2);
  data.writeBigUInt64LE(ACCEPTED_TWAP_REVISION, 10);
  data.writeBigUInt64LE(ACCEPTED_SNAPSHOT_REVISION, 18);
  data.writeBigUInt64LE(ACCEPTED_ORACLE_SLOT, 26);
  data.writeBigUInt64LE(ACCEPTED_ORACLE_PRICE, 34);
  data.writeBigInt64LE(ACCEPTED_ORACLE_PUBLISH_TIME, 42);
  return new TransactionInstruction({
    programId: MATCHER_PROGRAM_ID,
    keys: [
      { pubkey: COLADA.matcherMarket, isSigner: false, isWritable: false },
      { pubkey: COLADA.matcherRuntime, isSigner: false, isWritable: true },
      { pubkey: MARKET_ORACLE_POLICY_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: SNAPSHOT_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: FEED_CONFIG_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: REGISTRY_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: SOURCING_PLAN_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: FEED_TWAP_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
}

function writeMimirExecuteTuple(data: Buffer, offset: number): void {
  data.writeBigUInt64LE(ACCEPTED_RUNTIME_REVISION, offset);
  data.writeBigUInt64LE(ACCEPTED_TWAP_REVISION, offset + 8);
  data.writeBigUInt64LE(ACCEPTED_SNAPSHOT_REVISION, offset + 16);
  data.writeBigUInt64LE(ACCEPTED_ORACLE_SLOT, offset + 24);
  data.writeBigUInt64LE(ACCEPTED_ORACLE_PRICE, offset + 32);
  data.writeBigInt64LE(ACCEPTED_ORACLE_PUBLISH_TIME, offset + 40);
}

function createMatcherExecuteMarketMatchMimirInstruction(): TransactionInstruction {
  const data = Buffer.alloc(90);
  data.writeUInt8(4, 0);
  data.writeBigInt64LE(125n, 1);
  data.writeUInt8(1, 9);
  MARKET_ORACLE_POLICY_PUBKEY.toBuffer().copy(data, 10);
  writeMimirExecuteTuple(data, 42);
  return new TransactionInstruction({
    programId: MATCHER_PROGRAM_ID,
    keys: [
      { pubkey: PAYER, isSigner: true, isWritable: false },
      { pubkey: COLADA.matcherMarket, isSigner: false, isWritable: false },
      { pubkey: COLADA.matcherRuntime, isSigner: false, isWritable: true },
      { pubkey: COLADA.templateTrust, isSigner: false, isWritable: false },
      { pubkey: MARKET_ORACLE_POLICY_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
}

function createColadaMimirExecuteTradeInstruction(args: {
  withMarketFunding: boolean;
  withBackerRound: boolean;
}): TransactionInstruction {
  const data = Buffer.alloc(195);
  data.writeUInt8(11, 0);
  data.writeBigInt64LE(5_000_000n, 1);
  data.writeBigUInt64LE(ACCEPTED_ORACLE_SLOT, 9);
  data.writeBigInt64LE(ACCEPTED_ORACLE_PUBLISH_TIME, 17);
  data.writeBigUInt64LE(ACCEPTED_ORACLE_SLOT + 5n, 25);
  data.writeBigInt64LE(ACCEPTED_ORACLE_PUBLISH_TIME + 2n, 33);
  data.writeBigUInt64LE(ACCEPTED_RUNTIME_REVISION, 41);
  data.writeBigUInt64LE(ACCEPTED_ORACLE_PRICE, 49);
  data.writeUInt16LE(50, 57);
  data.writeUInt16LE(200, 59);
  data.writeUInt8(2, 61);
  data.writeUInt8(1, 62);
  data.writeBigUInt64LE(0n, 63);
  data.writeBigUInt64LE(1n, 71);
  data.writeBigUInt64LE(2n, 79);
  data.writeBigUInt64LE(3n, 87);
  data.writeUInt16LE(1, 95);
  data.writeBigUInt64LE(1n, 97);
  data.writeBigUInt64LE(1n, 105);
  data.writeBigUInt64LE(1n, 113);
  data.writeBigUInt64LE(0n, 121);
  data.writeBigUInt64LE(9n, 129);
  data.writeUInt16LE(1, 137);
  data.writeBigUInt64LE(4n, 139);
  writeMimirExecuteTuple(data, 147);

  const keys: AccountMeta[] = [
    { pubkey: PAYER, isSigner: true, isWritable: false },
    { pubkey: COLADA.config, isSigner: false, isWritable: false },
    { pubkey: COLADA.traderAccount, isSigner: false, isWritable: true },
    { pubkey: COLADA.traderLegitState, isSigner: false, isWritable: false },
    { pubkey: MARKET_ORACLE_POLICY_PUBKEY, isSigner: false, isWritable: false },
    ...(args.withMarketFunding
      ? [
          { pubkey: COLADA.marketFunding, isSigner: false, isWritable: true },
          {
            pubkey: SYSVAR_INSTRUCTIONS_PUBKEY,
            isSigner: false,
            isWritable: false,
          },
        ]
      : [
          {
            pubkey: SYSVAR_INSTRUCTIONS_PUBKEY,
            isSigner: false,
            isWritable: false,
          },
        ]),
    { pubkey: COLADA.tradingSession, isSigner: false, isWritable: false },
    { pubkey: COLADA.marketScope, isSigner: false, isWritable: false },
    { pubkey: COLADA.authorizationLane, isSigner: false, isWritable: true },
    { pubkey: COLADA.marginBucket, isSigner: false, isWritable: true },
    { pubkey: COLADA.marketMargin, isSigner: false, isWritable: true },
    { pubkey: COLADA.position, isSigner: false, isWritable: true },
    { pubkey: COLADA.matcherMarket, isSigner: false, isWritable: false },
    { pubkey: COLADA.matcherRuntime, isSigner: false, isWritable: true },
    { pubkey: MATCHER_PROGRAM_ID, isSigner: false, isWritable: false },
    { pubkey: COLADA.templateTrust, isSigner: false, isWritable: false },
    { pubkey: COLADA.marketSolvency, isSigner: false, isWritable: false },
    { pubkey: COLADA.directTradingEpisode, isSigner: false, isWritable: true },
    ...(args.withBackerRound
      ? [{ pubkey: COLADA.backerRound, isSigner: false, isWritable: false }]
      : []),
  ];

  return new TransactionInstruction({
    programId: COLADA_WRAPPER_PROGRAM_ID,
    keys,
    data,
  });
}

function createCloseFullInstruction(): TransactionInstruction {
  const data = Buffer.alloc(111);
  data.writeUInt8(15, 0);
  data.writeBigUInt64LE(ACCEPTED_ORACLE_SLOT, 1);
  data.writeBigInt64LE(ACCEPTED_ORACLE_PUBLISH_TIME, 9);
  data.writeBigUInt64LE(ACCEPTED_ORACLE_SLOT + 5n, 17);
  data.writeBigInt64LE(ACCEPTED_ORACLE_PUBLISH_TIME + 2n, 25);
  data.writeBigUInt64LE(ACCEPTED_RUNTIME_REVISION, 33);
  data.writeBigUInt64LE(ACCEPTED_ORACLE_PRICE, 41);
  data.writeUInt16LE(100, 49);
  data.writeUInt8(1, 51);
  data.writeUInt8(1, 52);
  data.writeBigUInt64LE(1n, 53);
  data.writeBigUInt64LE(1n, 61);
  data.writeBigUInt64LE(1n, 69);
  data.writeBigUInt64LE(9n, 77);
  data.writeUInt16LE(0, 85);
  data.writeBigUInt64LE(1n, 87);
  data.writeBigUInt64LE(1n, 95);
  data.writeBigUInt64LE(1n, 103);
  return new TransactionInstruction({
    programId: COLADA_WRAPPER_PROGRAM_ID,
    keys: [
      { pubkey: PAYER, isSigner: true, isWritable: false },
      { pubkey: COLADA.config, isSigner: false, isWritable: false },
      { pubkey: COLADA.traderAccount, isSigner: false, isWritable: true },
      { pubkey: COLADA.traderLegitState, isSigner: false, isWritable: false },
      { pubkey: COLADA.tradingSession, isSigner: false, isWritable: false },
      { pubkey: COLADA.authorizationLane, isSigner: false, isWritable: true },
      { pubkey: COLADA.marginBucket, isSigner: false, isWritable: true },
      { pubkey: COLADA.position, isSigner: false, isWritable: true },
      { pubkey: COLADA.feeVault, isSigner: false, isWritable: true },
      { pubkey: COLADA.marketMargin, isSigner: false, isWritable: true },
      { pubkey: COLADA.marketVaultToken, isSigner: false, isWritable: false },
      { pubkey: COLADA.matcherMarket, isSigner: false, isWritable: false },
      { pubkey: COLADA.matcherRuntime, isSigner: false, isWritable: false },
      { pubkey: MATCHER_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: COLADA.templateTrust, isSigner: false, isWritable: false },
      { pubkey: COLADA.directTradingEpisode, isSigner: false, isWritable: true },
      { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
}

function createLiquidateFullInstruction(): TransactionInstruction {
  const data = Buffer.alloc(69);
  data.writeUInt8(29, 0);
  data.writeBigUInt64LE(ACCEPTED_ORACLE_SLOT, 1);
  data.writeBigInt64LE(ACCEPTED_ORACLE_PUBLISH_TIME, 9);
  data.writeBigUInt64LE(ACCEPTED_ORACLE_SLOT + 5n, 17);
  data.writeBigInt64LE(ACCEPTED_ORACLE_PUBLISH_TIME + 2n, 25);
  data.writeBigUInt64LE(ACCEPTED_RUNTIME_REVISION, 33);
  data.writeBigUInt64LE(29_700n, 41);
  data.writeUInt16LE(100, 49);
  data.writeUInt8(1, 51);
  data.writeUInt8(1, 52);
  data.writeBigUInt64LE(1n, 53);
  data.writeBigUInt64LE(0n, 61);
  return new TransactionInstruction({
    programId: COLADA_WRAPPER_PROGRAM_ID,
    keys: [
      { pubkey: PAYER, isSigner: true, isWritable: false },
      { pubkey: COLADA.config, isSigner: false, isWritable: false },
      { pubkey: COLADA.traderAccount, isSigner: false, isWritable: true },
      { pubkey: COLADA.marginBucket, isSigner: false, isWritable: true },
      { pubkey: COLADA.position, isSigner: false, isWritable: true },
      { pubkey: COLADA.feeVault, isSigner: false, isWritable: true },
      { pubkey: COLADA.marketMargin, isSigner: false, isWritable: true },
      { pubkey: COLADA.marketVaultToken, isSigner: false, isWritable: false },
      { pubkey: COLADA.matcherMarket, isSigner: false, isWritable: false },
      { pubkey: COLADA.matcherRuntime, isSigner: false, isWritable: false },
      { pubkey: MATCHER_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: COLADA.templateTrust, isSigner: false, isWritable: false },
      { pubkey: COLADA.liquidationRewardFrontier, isSigner: false, isWritable: true },
      { pubkey: COLADA.liquidationRewardClaim, isSigner: false, isWritable: true },
      { pubkey: COLADA.marketSolvency, isSigner: false, isWritable: true },
      { pubkey: COLADA.traderLegitState, isSigner: false, isWritable: false },
      { pubkey: COLADA.directTradingEpisode, isSigner: false, isWritable: true },
      { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
}

function createSettlePermissionlessInstruction(): TransactionInstruction {
  return new TransactionInstruction({
    programId: COLADA_WRAPPER_PROGRAM_ID,
    keys: [
      { pubkey: PAYER, isSigner: true, isWritable: false },
      { pubkey: COLADA.config, isSigner: false, isWritable: false },
      { pubkey: COLADA.traderAccount, isSigner: false, isWritable: true },
      { pubkey: COLADA.marginBucket, isSigner: false, isWritable: true },
      { pubkey: COLADA.position, isSigner: false, isWritable: true },
      { pubkey: COLADA.feeVault, isSigner: false, isWritable: true },
      { pubkey: COLADA.marketMargin, isSigner: false, isWritable: true },
      { pubkey: COLADA.marketVaultToken, isSigner: false, isWritable: true },
      { pubkey: COLADA.agentNft, isSigner: false, isWritable: false },
      { pubkey: COLADA.collection, isSigner: false, isWritable: false },
      { pubkey: COLADA.matcherMarket, isSigner: false, isWritable: false },
      { pubkey: COLADA.matcherRuntime, isSigner: false, isWritable: false },
      { pubkey: COLADA.settlerQxToken, isSigner: false, isWritable: false },
      { pubkey: stablePublicKey(148), isSigner: false, isWritable: true },
      { pubkey: MATCHER_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: COLADA.templateTrust, isSigner: false, isWritable: false },
      { pubkey: COLADA.traderLegitState, isSigner: false, isWritable: true },
      { pubkey: COLADA.directTradingEpisode, isSigner: false, isWritable: true },
      { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([14]),
  });
}

function createConsumeCloseIntentInstruction(): TransactionInstruction {
  const data = Buffer.alloc(19);
  data.writeUInt8(87, 0);
  data.writeBigUInt64LE(2n, 1);
  data.writeUInt16LE(1, 9);
  data.writeBigUInt64LE(1n, 11);
  return new TransactionInstruction({
    programId: COLADA_WRAPPER_PROGRAM_ID,
    keys: [
      { pubkey: PAYER, isSigner: true, isWritable: false },
      { pubkey: COLADA.config, isSigner: false, isWritable: false },
      { pubkey: COLADA.traderAccount, isSigner: false, isWritable: true },
      { pubkey: COLADA.traderLegitState, isSigner: false, isWritable: false },
      { pubkey: COLADA.marginBucket, isSigner: false, isWritable: true },
      { pubkey: COLADA.marketMargin, isSigner: false, isWritable: true },
      { pubkey: COLADA.position, isSigner: false, isWritable: true },
      { pubkey: COLADA.orderIntentIndex, isSigner: false, isWritable: true },
      { pubkey: COLADA.stopOrderIntent, isSigner: false, isWritable: true },
      { pubkey: COLADA.orderIntentFrontier, isSigner: false, isWritable: false },
      { pubkey: COLADA.feeVault, isSigner: false, isWritable: true },
      { pubkey: COLADA.marketVaultToken, isSigner: false, isWritable: false },
      { pubkey: COLADA.matcherMarket, isSigner: false, isWritable: false },
      { pubkey: COLADA.matcherRuntime, isSigner: false, isWritable: false },
      { pubkey: MATCHER_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: COLADA.templateTrust, isSigner: false, isWritable: false },
      { pubkey: COLADA.marketSolvency, isSigner: false, isWritable: false },
      { pubkey: COLADA.marketFunding, isSigner: false, isWritable: true },
      { pubkey: COLADA.takeOrderIntent, isSigner: false, isWritable: true },
      { pubkey: COLADA.directTradingEpisode, isSigner: false, isWritable: true },
      { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
}

function createFinalizeDirectTradingEpisodeInstruction(): TransactionInstruction {
  const data = Buffer.alloc(65);
  data.writeUInt8(40, 0);
  data.writeBigUInt64LE(0n, 1);
  data.writeBigUInt64LE(2n, 9);
  COLADA.matcherMarket.toBuffer().copy(data, 17);
  data.writeBigUInt64LE(9n, 49);
  data.writeBigUInt64LE(1n, 57);
  return new TransactionInstruction({
    programId: COLADA_WRAPPER_PROGRAM_ID,
    keys: [
      { pubkey: COLADA.traderLegitState, isSigner: false, isWritable: true },
      { pubkey: COLADA.directTradingEpisode, isSigner: false, isWritable: true },
      { pubkey: COLADA.traderAccount, isSigner: false, isWritable: false },
      { pubkey: COLADA.position, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: COLADA.config, isSigner: false, isWritable: false },
      { pubkey: COLADA.coladaFeedbackSigner, isSigner: false, isWritable: true },
      { pubkey: COLADA.agent8004, isSigner: false, isWritable: true },
      { pubkey: COLADA.agentNft, isSigner: false, isWritable: false },
      { pubkey: COLADA.collection, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: COLADA.agentRegistry8004Program, isSigner: false, isWritable: false },
      { pubkey: COLADA.agentRegistry8004Program, isSigner: false, isWritable: false },
      { pubkey: COLADA.agentRegistry8004Program, isSigner: false, isWritable: false },
      { pubkey: COLADA.agentRegistry8004Program, isSigner: false, isWritable: false },
      { pubkey: COLADA.atomProgram, isSigner: false, isWritable: false },
      { pubkey: COLADA.atomCreatorPolicy, isSigner: false, isWritable: false },
      { pubkey: COLADA.atomLegitSnapshot, isSigner: false, isWritable: true },
      { pubkey: COLADA.atomSourceAuthority, isSigner: false, isWritable: false },
    ],
    data,
  });
}

function coladaActionBundles(): ColadaActionBundle[] {
  const finalize = createFinalizeDirectTradingEpisodeInstruction();
  return [
    {
      actionKey: "matcher_execute_market_match_mimir",
      canonicalPath:
        "Mimir refresh + matcher refresh_market_state(Mimir) + execute_market_match(Mimir)",
      labels: ["ExecuteMarketMatchMimirAttestation"],
      instructions: [createMatcherExecuteMarketMatchMimirInstruction()],
      supportedWithMimirRuntime: true,
      notes: "Matcher SDK path carries the compact Mimir attestation tuple.",
    },
    {
      actionKey: "wrapper_execute_trade_mimir",
      canonicalPath:
        "Mimir refresh + matcher refresh_market_state(Mimir) + wrapper execute_trade(Mimir)",
      labels: ["ExecuteTradeMarketMimirAttestation"],
      instructions: [
        createColadaMimirExecuteTradeInstruction({
          withMarketFunding: true,
          withBackerRound: false,
        }),
      ],
      supportedWithMimirRuntime: true,
      notes: "Wrapper HFT trade path carries the compact Mimir attestation tuple.",
    },
    {
      actionKey: "wrapper_close_full_oracle_runtime",
      canonicalPath:
        "Mimir refresh + matcher refresh_market_state(Mimir) + close_full + finalize_direct_trading_episode",
      labels: ["CloseFull", "FinalizeDirectTradingEpisode"],
      instructions: [createCloseFullInstruction(), finalize],
      supportedWithMimirRuntime: true,
      notes: "Consumes the fresh matcher runtime; no Pyth account is needed in this wrapper action.",
    },
    {
      actionKey: "wrapper_liquidate_full_oracle_runtime",
      canonicalPath:
        "Mimir refresh + matcher refresh_market_state(Mimir) + liquidate_full + finalize_direct_trading_episode",
      labels: ["LiquidateFull", "FinalizeDirectTradingEpisode"],
      instructions: [createLiquidateFullInstruction(), finalize],
      supportedWithMimirRuntime: true,
      notes: "Consumes the fresh matcher runtime; no Pyth account is needed in this wrapper action.",
    },
    {
      actionKey: "wrapper_settle_permissionless_oracle_runtime",
      canonicalPath:
        "Mimir refresh + matcher refresh_market_state(Mimir) + settle_permissionless + finalize_direct_trading_episode",
      labels: ["SettlePermissionless", "FinalizeDirectTradingEpisode"],
      instructions: [createSettlePermissionlessInstruction(), finalize],
      supportedWithMimirRuntime: true,
      notes: "Consumes the fresh matcher runtime settlement snapshot.",
    },
    {
      actionKey: "conditional_armed_close_consume_oracle_runtime",
      canonicalPath:
        "Mimir refresh + matcher refresh_market_state(Mimir) + consume_close_intent + finalize_direct_trading_episode",
      labels: ["ConsumeCloseIntent", "FinalizeDirectTradingEpisode"],
      instructions: [createConsumeCloseIntentInstruction(), finalize],
      supportedWithMimirRuntime: true,
      notes: "Consumes the fresh matcher runtime mark price for an armed close intent.",
    },
  ];
}

function unsupportedColadaMimirActions() {
  return [
    {
      actionKey: "conditional_limit_open_consume_armed_bracket_oracle",
      status: "not_admitted_yet",
      reason:
        "consume_limit_open still CPIs into matcher execute without the Mimir attestation tuple; with an Mimir runtime it needs the same tuple support as execute_trade.",
    },
    {
      actionKey: "wrapper_execute_trade_routebook_guard_mimir",
      status: "not_admitted_yet",
      reason:
        "Current Colada SDK/program rejects routeGuard with Mimir execute_trade, so routed HFT trade is not a production Mimir path yet.",
    },
  ];
}

function coladaActionKey(name: string): string {
  return name.replace(/_v0_(?:no_alt|single_alt)_payload_\d+$/, "");
}

function classifyColadaMimirStatus(actionKey: string): string {
  if (actionKey === "wrapper_execute_trade_oracle") {
    return "superseded_by_wrapper_execute_trade_mimir_profile_in_this_report";
  }
  if (actionKey === "matcher_execute_market_match_oracle") {
    return "superseded_by_matcher_execute_market_match_mimir_profile_in_this_report";
  }
  if (
    actionKey === "wrapper_close_full_oracle" ||
    actionKey === "wrapper_liquidate_full_oracle" ||
    actionKey === "wrapper_settle_permissionless_oracle" ||
    actionKey === "conditional_armed_close_consume_oracle"
  ) {
    return "profiled_with_mimir_runtime_refresh_in_this_report";
  }
  if (/conditional_limit_open_consume/.test(actionKey)) {
    return "needs_colada_program_sdk_mimir_attestation_tuple_before_admission";
  }
  if (/routebook/.test(actionKey)) {
    return "mimir_routed_trade_not_admitted_yet";
  }
  return "no_oracle_provider_payload_or_setup_action";
}

async function loadColadaPacketFitInventory(): Promise<{
  sourcePath: string;
  groups: Array<{
    actionKey: string;
    canonicalPath: string;
    mimirStatus: string;
    payloads: Array<{
      providerPayloadBytes: number;
      noAltBytes: number | null;
      noAltFits: boolean | null;
      noAltHeadroomBytes: number | null;
      singleAltBytes: number | null;
      singleAltFits: boolean | null;
      singleAltHeadroomBytes: number | null;
      lookupTableAddressCount: number | null;
      packetPolicy: ColadaPacketPolicy;
    }>;
  }>;
}> {
  const sourcePath = path.resolve("../colada-8004/docs/packet-fit-snapshot.json");
  const parsed = JSON.parse(await readFile(sourcePath, "utf8")) as {
    records: ColadaPacketFitRecord[];
  };
  const recordsByAction = new Map<string, ColadaPacketFitRecord[]>();
  for (const record of parsed.records) {
    const actionKey = coladaActionKey(record.name);
    const rows = recordsByAction.get(actionKey) ?? [];
    rows.push(record);
    recordsByAction.set(actionKey, rows);
  }
  const groups = [...recordsByAction.entries()].map(([actionKey, rows]) => {
    const payloads = [
      ...new Set(rows.map((record) => record.providerPayloadBytes)),
    ].sort((a, b) => a - b);
    return {
      actionKey,
      canonicalPath: rows[0].canonicalPath,
      mimirStatus: classifyColadaMimirStatus(actionKey),
      payloads: payloads.map((providerPayloadBytes) => {
        const noAlt =
          rows.find(
            (record) =>
              record.providerPayloadBytes === providerPayloadBytes &&
              record.txEncoding === "v0_no_alt",
          ) ?? null;
        const singleAlt =
          rows.find(
            (record) =>
              record.providerPayloadBytes === providerPayloadBytes &&
              record.txEncoding === "v0_single_alt",
          ) ?? null;
        const singleAltFits = singleAlt?.fitsPacketLimit ?? null;
        const noAltFits = noAlt?.fitsPacketLimit ?? null;
        const packetPolicy: ColadaPacketPolicy =
          singleAltFits === false
            ? "does_not_fit"
            : noAltFits === false && singleAltFits === true
              ? "v0_alt_required"
              : "v0_alt_optional";
        return {
          providerPayloadBytes,
          noAltBytes: noAlt?.serializedTransactionBytes ?? null,
          noAltFits,
          noAltHeadroomBytes: noAlt?.headroomBytes ?? null,
          singleAltBytes: singleAlt?.serializedTransactionBytes ?? null,
          singleAltFits,
          singleAltHeadroomBytes: singleAlt?.headroomBytes ?? null,
          lookupTableAddressCount: singleAlt?.lookupTableAddressCount ?? null,
          packetPolicy,
        };
      }),
    };
  });
  return { sourcePath, groups };
}

function profileBundle(args: {
  action: ColadaActionBundle;
  mimirPath: MimirRefreshPath;
}) {
  const { action, mimirPath } = args;
  const instructionLabels = [
    "ComputeBudget.setComputeUnitLimit",
    "ComputeBudget.setComputeUnitPrice",
    ...mimirPath.labels,
    "RefreshMarketStateMimir",
    ...action.labels,
  ];
  const instructions = [
    ...computeBudgetPrefix(),
    ...mimirPath.instructions,
    createColadaRefreshMarketStateMimirInstruction(),
    ...action.instructions,
  ];
  for (const [instructionIndex, instruction] of instructions.entries()) {
    for (const [keyIndex, key] of instruction.keys.entries()) {
      if (!key.pubkey) {
        throw new Error(
          `Invalid key for ${action.actionKey}/${mimirPath.name}: instruction ${instructionIndex}, account ${keyIndex}, dataLen ${instruction.data.length}`,
        );
      }
    }
  }
  const signerKeys = uniqueSignerKeys(instructions, PAYER);
  const lookupAddresses = uniqueNonSignerKeys(instructions, signerKeys);
  const lookupTable = createLookupTable(lookupAddresses, PAYER);
  const v0AltMessage = compileV0Message({
    instructions,
    feePayer: PAYER,
    lookupTable,
  });
  const writableLookupIndexes =
    v0AltMessage.addressTableLookups[0]?.writableIndexes.length ?? 0;
  const readonlyLookupIndexes =
    v0AltMessage.addressTableLookups[0]?.readonlyIndexes.length ?? 0;
  const legacyBytes = serializedLegacyBytes(instructions, PAYER);
  const v0NoAltBytes = serializedV0Bytes({ instructions, feePayer: PAYER });
  const v0AltBytes =
    shortVecByteLength(v0AltMessage.header.numRequiredSignatures) +
    v0AltMessage.header.numRequiredSignatures * 64 +
    v0MessageByteLength(v0AltMessage);
  const compiledInstructionLengths = v0AltMessage.compiledInstructions.map(
    (instruction) => compiledInstructionByteLength(instruction),
  );
  const computeEnd = 2;
  const mimirStart = computeEnd;
  const mimirEnd = mimirStart + mimirPath.instructions.length;
  const matcherRefreshStart = mimirEnd;
  const matcherRefreshEnd = matcherRefreshStart + 1;
  const actionStart = matcherRefreshEnd;
  const sumRange = (values: number[], start: number, end: number) =>
    values.slice(start, end).reduce((sum, value) => sum + value, 0);
  const dataLengths = instructions.map((instruction) => instruction.data.length);
  const accountMetaCounts = instructions.map(
    (instruction) => instruction.keys.length,
  );
  const signatureBytes =
    shortVecByteLength(v0AltMessage.header.numRequiredSignatures) +
    v0AltMessage.header.numRequiredSignatures * 64;
  const staticAccountBytes =
    shortVecByteLength(v0AltMessage.staticAccountKeys.length) +
    v0AltMessage.staticAccountKeys.length * 32;
  const lookupTableBytes =
    shortVecByteLength(v0AltMessage.addressTableLookups.length) +
    v0AltMessage.addressTableLookups.reduce(
      (sum, lookup) => sum + compiledLookupByteLength(lookup),
      0,
    );
  const compiledInstructionBytes = compiledInstructionLengths.reduce(
    (sum, value) => sum + value,
    0,
  );
  const categoryCompiledInstructionBytes = {
    computeBudget: sumRange(compiledInstructionLengths, 0, computeEnd),
    mimirRefresh: sumRange(compiledInstructionLengths, mimirStart, mimirEnd),
    matcherRefreshMimir: sumRange(
      compiledInstructionLengths,
      matcherRefreshStart,
      matcherRefreshEnd,
    ),
    coladaAction: sumRange(
      compiledInstructionLengths,
      actionStart,
      compiledInstructionLengths.length,
    ),
  };
  const categoryDataBytes = {
    computeBudget: sumRange(dataLengths, 0, computeEnd),
    mimirRefresh: sumRange(dataLengths, mimirStart, mimirEnd),
    matcherRefreshMimir: sumRange(dataLengths, matcherRefreshStart, matcherRefreshEnd),
    coladaAction: sumRange(dataLengths, actionStart, dataLengths.length),
  };
  const categoryAccountMetaCount = {
    computeBudget: sumRange(accountMetaCounts, 0, computeEnd),
    mimirRefresh: sumRange(accountMetaCounts, mimirStart, mimirEnd),
    matcherRefreshMimir: sumRange(
      accountMetaCounts,
      matcherRefreshStart,
      matcherRefreshEnd,
    ),
    coladaAction: sumRange(accountMetaCounts, actionStart, accountMetaCounts.length),
  };
  const v0AltSerializedBreakdown = {
    signatures: signatureBytes,
    versionAndHeader: 4,
    staticAccountKeys: staticAccountBytes,
    recentBlockhash: 32,
    instructionVectorPrefix: shortVecByteLength(instructions.length),
    compiledInstructions: compiledInstructionBytes,
    addressLookupTables: lookupTableBytes,
    total:
      signatureBytes +
      4 +
      staticAccountBytes +
      32 +
      shortVecByteLength(instructions.length) +
      compiledInstructionBytes +
      lookupTableBytes,
    categoryCompiledInstructionBytes,
    categoryDataBytes,
    categoryAccountMetaCount,
  };

  return {
    actionKey: action.actionKey,
    canonicalPath: action.canonicalPath,
    mimirPath: mimirPath.name,
    programAdmittedByMatcher: mimirPath.programAdmittedByMatcher,
    supportedWithMimirRuntime: action.supportedWithMimirRuntime,
    productionAdmitted:
      mimirPath.programAdmittedByMatcher && action.supportedWithMimirRuntime,
    notes: [mimirPath.notes, action.notes],
    instructionLabels,
    instructionByteBreakdown: instructions.map((instruction, index) => ({
      label: instructionLabels[index] ?? `instruction_${index}`,
      programId: instruction.programId.toBase58(),
      accountMetaCount: instruction.keys.length,
      dataBytes: instruction.data.length,
      compiledV0InstructionBytes: compiledInstructionLengths[index],
    })),
    v0AltSerializedBreakdown,
    mimirAndMatcherRefreshCompiledBytes:
      categoryCompiledInstructionBytes.mimirRefresh +
      categoryCompiledInstructionBytes.matcherRefreshMimir,
    instructionCount: instructions.length,
    instructionDataBytes: instructions.reduce(
      (sum, instruction) => sum + instruction.data.length,
      0,
    ),
    signerCount: signerKeys.length,
    uniqueAccountKeysWithPrograms: uniquePublicKeys(instructions).length,
    legacyBytes,
    v0NoAltBytes,
    v0AltBytes,
    legacyHeadroomBytes: PACKET_LIMIT_BYTES - legacyBytes,
    v0NoAltHeadroomBytes: PACKET_LIMIT_BYTES - v0NoAltBytes,
    v0AltHeadroomBytes: PACKET_LIMIT_BYTES - v0AltBytes,
    fitsLegacy: legacyBytes <= PACKET_LIMIT_BYTES,
    fitsV0NoAlt: v0NoAltBytes <= PACKET_LIMIT_BYTES,
    fitsV0Alt: v0AltBytes <= PACKET_LIMIT_BYTES,
    staticKeysWithAlt: v0AltMessage.staticAccountKeys.length,
    altLoadedWritable: writableLookupIndexes,
    altLoadedReadonly: readonlyLookupIndexes,
    lookupTableAddressCount: lookupAddresses.length,
    baseFeeLamports: signerKeys.length * 5000,
    savedVsLegacyBytes: legacyBytes - v0AltBytes,
  };
}

async function main(): Promise<void> {
  const refreshPaths = [
    createFusedRingTwapSnapshotPath(),
  ];
  const actions = coladaActionBundles();
  const profiles = refreshPaths.flatMap((mimirPath) =>
    actions.map((action) => profileBundle({ action, mimirPath })),
  );
  const report = {
    schema: "mimir-colada-action-compose-size-profile/v2",
    generatedAt: new Date().toISOString(),
    packetLimitBytes: PACKET_LIMIT_BYTES,
    mimirProgramId: MIMIR_PROGRAM_ID.toBase58(),
    matcherProgramId: MATCHER_PROGRAM_ID.toBase58(),
    coladaWrapperProgramId: COLADA_WRAPPER_PROGRAM_ID.toBase58(),
    payer: PAYER.toBase58(),
    marketOraclePolicy: MARKET_ORACLE_POLICY_PUBKEY.toBase58(),
    methodology: {
      transactionEncoding:
        "Every measured row serializes legacy, v0 without ALT, and v0 with one synthetic ALT. The production target is v0+ALT.",
      transactionShape:
        "Rows include compute-budget prefix, Mimir ensure-fresh path, matcher refresh_market_state(Mimir), then the Colada action bundle.",
      attestationNaming:
        "The Colada/matcher link is a compact Mimir attestation tuple inside instruction data, not a cross-chain connector.",
      matcherAdmission:
        "The supported fused Mimir tag-60 path is measured as a Colada candidate until matcher same-transaction proof admits it.",
    },
    refreshPaths: refreshPaths.map((pathItem) => ({
      name: pathItem.name,
      programAdmittedByMatcher: pathItem.programAdmittedByMatcher,
      labels: pathItem.labels,
      notes: pathItem.notes,
      instructionCount: pathItem.instructions.length,
      dataBytes: pathItem.instructions.reduce(
        (sum, instruction) => sum + instruction.data.length,
        0,
      ),
    })),
    profiles,
    unsupportedActions: unsupportedColadaMimirActions(),
    coladaExistingActionPacketFitInventory:
      await loadColadaPacketFitInventory(),
    recommendations: [
      "Use v0 + one ALT for all Mimir + Colada production actions.",
      "Use compact Mimir attestation wording in docs and SDK-facing reports.",
      "Do not present combined 4/5 CPMM+TWAP refresh as a production Colada path until matcher same-transaction proof accepts those tags.",
      "If raw-pool same-tx refresh is required today, use separate source-ring refreshes before RefreshFeedTwapFromRings, then snapshot and matcher refresh; packet headroom is the limiting factor.",
      "Add Mimir attestation tuple support to consume_limit_open before treating armed limit-open consumption as Mimir-only.",
    ],
  };
  const outPath = path.resolve(
    "reports/colada-trade-compose-size-profile-latest.json",
  );
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
