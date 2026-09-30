import {
  mkdir,
  writeFile } from "node:fs/promises";
import {
  AddressLookupTableAccount,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  } from "@solana/web3.js";
import {
  createRefreshFiveCpmmSourcesAndFeedTwapInstruction,
  findFeedConfigPda,
  findFeedTwapPda,
  findSourceConfigPda,
  findSourceRingPda,
  findSourcingPlanPda,
  MIMIR_PROGRAM_ID,
} from "../src/index.js";
import {
  defaultTestRefreshTwapPolicy,
  TEST_FEED_ID,
  TEST_PLAN_HASH,
  TEST_PLAN_ID,
  TEST_PLAN_VERSION,
  TEST_RING_VERSION,
  TEST_TWAP_VERSION
} from "../src/fixtures.js";
import type { RefreshSourceRingFromCpmmArgs } from "../src/index.js";

const RECENT_BLOCKHASH = "11111111111111111111111111111111";
const PACKET_LIMIT_BYTES = 1232;
const DEFAULT_CONSUMER_ACCOUNT_COUNT = 8;
const PROGRAM_ID = process.env.MIMIR_PROGRAM_ID
  ? new PublicKey(process.env.MIMIR_PROGRAM_ID)
  : MIMIR_PROGRAM_ID;

function pubkey(fill: number): PublicKey {
  return new PublicKey(new Uint8Array(32).fill(fill));
}

function serializedLegacyBytes(instructions: TransactionInstruction[], payer: Keypair): {
  bytes: number | null;
  fits: boolean;
  error: string | null;
} {
  try {
    const tx = new Transaction({
      feePayer: payer.publicKey,
      recentBlockhash: RECENT_BLOCKHASH,
    }).add(...instructions);
    tx.sign(payer);
    const bytes = tx.serialize({ requireAllSignatures: true }).length;
    return { bytes, fits: bytes <= PACKET_LIMIT_BYTES, error: null };
  } catch (err) {
    return {
      bytes: null,
      fits: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function serializedV0Bytes(args: {
  instructions: TransactionInstruction[];
  payer: Keypair;
  lookupTables?: AddressLookupTableAccount[];
}): {
  bytes: number | null;
  fits: boolean;
  error: string | null;
  staticAccountKeys: number | null;
  lookupTableCount: number | null;
  loadedWritableIndexes: number | null;
  loadedReadonlyIndexes: number | null;
  loadedAddressCount: number | null;
} {
  try {
    const message = new TransactionMessage({
      payerKey: args.payer.publicKey,
      recentBlockhash: RECENT_BLOCKHASH,
      instructions: args.instructions,
    }).compileToV0Message(args.lookupTables ?? []);
    const tx = new VersionedTransaction(message);
    tx.sign([args.payer]);
    const bytes = tx.serialize().length;
    const loadedWritableIndexes = message.addressTableLookups.reduce(
      (sum, lookup) => sum + lookup.writableIndexes.length,
      0,
    );
    const loadedReadonlyIndexes = message.addressTableLookups.reduce(
      (sum, lookup) => sum + lookup.readonlyIndexes.length,
      0,
    );
    return {
      bytes,
      fits: bytes <= PACKET_LIMIT_BYTES,
      error: null,
      staticAccountKeys: message.staticAccountKeys.length,
      lookupTableCount: message.addressTableLookups.length,
      loadedWritableIndexes,
      loadedReadonlyIndexes,
      loadedAddressCount: loadedWritableIndexes + loadedReadonlyIndexes,
    };
  } catch (err) {
    return {
      bytes: null,
      fits: false,
      error: err instanceof Error ? err.message : String(err),
      staticAccountKeys: null,
      lookupTableCount: null,
      loadedWritableIndexes: null,
      loadedReadonlyIndexes: null,
      loadedAddressCount: null,
    };
  }
}

function uniqueNonSignerKeys(instructions: TransactionInstruction[]): PublicKey[] {
  const seen = new Set<string>();
  const keys: PublicKey[] = [];
  for (const instruction of instructions) {
    for (const meta of instruction.keys) {
      if (meta.isSigner) continue;
      const key = meta.pubkey.toBase58();
      if (seen.has(key)) continue;
      seen.add(key);
      keys.push(meta.pubkey);
    }
  }
  return keys;
}

function makeLookupTable(addresses: PublicKey[]): AddressLookupTableAccount {
  return new AddressLookupTableAccount({
    key: pubkey(240),
    state: {
      deactivationSlot: BigInt("18446744073709551615"),
      lastExtendedSlot: 0,
      lastExtendedSlotStartIndex: 0,
      authority: pubkey(241),
      addresses,
    },
  });
}

function makeConsumerInstruction(accountCount: number): TransactionInstruction {
  const keys = Array.from({ length: accountCount }, (_, index) => ({
    pubkey: pubkey(160 + index),
    isSigner: false,
    isWritable: index < 2,
  }));
  return new TransactionInstruction({
    programId: pubkey(250),
    keys,
    data: Buffer.alloc(16, 7),
  });
}

function makeRefreshArgs(sourceIndex: number): RefreshSourceRingFromCpmmArgs {
  return {
    feedId: TEST_FEED_ID,
    sourceIndex,
    ringVersion: TEST_RING_VERSION,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 1n,
    expectedPrevNewestSlot: BigInt(99 - sourceIndex),
    expectedPlanHash: TEST_PLAN_HASH,
  };
}

async function main(): Promise<void> {
  const payer = Keypair.fromSeed(new Uint8Array(32).fill(1));
  const feedTwap = findFeedTwapPda(TEST_FEED_ID, TEST_TWAP_VERSION, PROGRAM_ID)[0];
  const feedConfig = findFeedConfigPda(TEST_FEED_ID, PROGRAM_ID)[0];
  const sourcingPlan = findSourcingPlanPda(
    TEST_FEED_ID,
    TEST_PLAN_ID,
    TEST_PLAN_VERSION,
    PROGRAM_ID,
  )[0];
  const sourceRings = [0, 1, 2, 3, 4].map((sourceIndex) =>
    findSourceRingPda(TEST_FEED_ID, sourceIndex, TEST_RING_VERSION, PROGRAM_ID)[0],
  );
  const sourceConfigs = [0, 1, 2, 3, 4].map((sourceIndex) =>
    findSourceConfigPda(TEST_FEED_ID, sourceIndex, PROGRAM_ID)[0],
  );
  const refreshes: [
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
    RefreshSourceRingFromCpmmArgs,
  ] = [
    makeRefreshArgs(0),
    makeRefreshArgs(1),
    makeRefreshArgs(2),
    makeRefreshArgs(3),
    makeRefreshArgs(4),
  ];
  const atomicInstruction = createRefreshFiveCpmmSourcesAndFeedTwapInstruction({
    payer: payer.publicKey,
    feedTwap,
    feedConfig,
    sourcingPlan,
    sourceRing0: sourceRings[0],
    sourceConfig0: sourceConfigs[0],
    baseVault0: pubkey(22),
    quoteVault0: pubkey(23),
    poolOrMarket0: pubkey(21),
    ammConfig0: pubkey(24),
    sourceRing1: sourceRings[1],
    sourceConfig1: sourceConfigs[1],
    baseVault1: pubkey(32),
    quoteVault1: pubkey(33),
    poolOrMarket1: pubkey(31),
    ammConfig1: pubkey(34),
    sourceRing2: sourceRings[2],
    sourceConfig2: sourceConfigs[2],
    baseVault2: pubkey(42),
    quoteVault2: pubkey(43),
    poolOrMarket2: pubkey(41),
    ammConfig2: pubkey(44),
    sourceRing3: sourceRings[3],
    sourceConfig3: sourceConfigs[3],
    baseVault3: pubkey(52),
    quoteVault3: pubkey(53),
    poolOrMarket3: pubkey(51),
    ammConfig3: pubkey(54),
    sourceRing4: sourceRings[4],
    sourceConfig4: sourceConfigs[4],
    baseVault4: pubkey(62),
    quoteVault4: pubkey(63),
    poolOrMarket4: pubkey(61),
    ammConfig4: pubkey(64),
    refreshes,
    policy: defaultTestRefreshTwapPolicy(),
    programId: PROGRAM_ID,
  });
  const consumerAccountCount = Number(
    process.env.MIMIR_ATOMICLITE5_CONSUMER_ACCOUNTS ?? DEFAULT_CONSUMER_ACCOUNT_COUNT,
  );
  const consumerInstruction = makeConsumerInstruction(consumerAccountCount);
  const instructions = [atomicInstruction, consumerInstruction];
  const lookupTable = makeLookupTable(uniqueNonSignerKeys(instructions));

  const legacy = serializedLegacyBytes(instructions, payer);
  const v0NoAlt = serializedV0Bytes({ instructions, payer });
  const v0WithAlt = serializedV0Bytes({
    instructions,
    payer,
    lookupTables: [lookupTable],
  });
  const report = {
    profile: "AtomicLite5 CPMM refresh + consumer",
    packetLimitBytes: PACKET_LIMIT_BYTES,
    programId: PROGRAM_ID.toBase58(),
    recentBlockhash: RECENT_BLOCKHASH,
    atomicInstruction: {
      dataBytes: atomicInstruction.data.length,
      accountMetas: atomicInstruction.keys.length,
      writableMetas: atomicInstruction.keys.filter((meta) => meta.isWritable).length,
      signerMetas: atomicInstruction.keys.filter((meta) => meta.isSigner).length,
      includesSystemProgram: atomicInstruction.keys.some((meta) =>
        meta.pubkey.equals(SystemProgram.programId),
      ),
    },
    consumerInstruction: {
      dataBytes: consumerInstruction.data.length,
      accountMetas: consumerInstruction.keys.length,
      writableMetas: consumerInstruction.keys.filter((meta) => meta.isWritable).length,
      signerMetas: consumerInstruction.keys.filter((meta) => meta.isSigner).length,
    },
    legacy,
    v0NoAlt,
    v0WithAlt,
    altAddressCount: lookupTable.state.addresses.length,
    conclusion:
      v0WithAlt.fits && !legacy.fits
        ? "v0+ALT fits where legacy does not"
        : v0WithAlt.fits
          ? "v0+ALT fits"
          : "v0+ALT does not fit with this consumer shape",
  };

  await mkdir("reports", { recursive: true });
  await writeFile("reports/atomiclite5-alt-profile-latest.json", `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
}

await main();
