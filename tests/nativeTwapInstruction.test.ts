import assert from "node:assert/strict";
import "./nativeMonoFirstRefresh.test.js";
import { address } from "@solana/kit";
import {
  ComputeBudgetProgram,
  PublicKey,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  SystemProgram,
} from "@solana/web3.js";
import {
  CLOSE_STALE_PROOF_OR_BUCKET_V1_LEN,
  CLOSE_STALE_PROOF_OR_BUCKET_V1_TAG,
  RAYDIUM_CPMM_NATIVE_TWAP_MAX_EXECUTABLE_VS_NATIVE_BPS,
  RAYDIUM_CPMM_NATIVE_TWAP_MAX_LAST_UPDATE_AGE_SECS,
  RAYDIUM_CPMM_MAINNET_PROGRAM_ID,
  RAYDIUM_CPMM_MAINNET_PROGRAM_DATA_ID,
  METEORA_DAMM_V2_PROGRAM_ID,
  REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_LEN,
  REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_TAG,
  createCloseStaleProofOrBucketV1Instruction,
  createRefreshCpmmNativeTwapSourceAndFeedTwapInstruction,
} from "../src/publicApi.js";
import { createRefreshSourceRingV1Instruction, encodeRefreshCpmmNativeTwapSourceAndFeedTwapData } from "../src/instructions.js";
import { findOracleRegistryPda, findSourceTemporalPda } from "../src/pda.js";
import { buildMimirBetaLiveRefreshInstruction } from "../src/beta/liveAbi.js";

function pk(seed: number): PublicKey {
  return new PublicKey(Buffer.alloc(32, seed));
}

const baseArgs = {
  programId: pk(30),
  payer: pk(90),
  sourceRing: pk(31),
  feedTwap: pk(32),
  nativeTwapProof: pk(33),
  sourceConfig: pk(34),
  feedConfig: pk(35),
  sourcingPlan: pk(36),
  baseVault: pk(37),
  quoteVault: pk(38),
  poolOrMarket: pk(39),
  ammConfig: pk(41),
  refresh: {
    feedId: Buffer.alloc(32, 40),
    sourceIndex: 0,
    ringVersion: 0,
    minSlotGap: 0,
    expectedSourceConfigRevision: 1n,
    expectedSourceSetRevision: 2n,
    expectedPrevNewestSlot: 3n,
    expectedPlanHash: Buffer.alloc(32, 41),
  },
  policy: {
    expectedFeedId: Buffer.alloc(32, 40),
    twapVersion: 0,
    maxObservationAgeSlots: 20,
    minSourceCount: 1,
    expectedPrevRevision: 4n,
    expectedNewRevision: 5n,
  },
  windowSecs: 120n,
  maxNativeLastUpdateAgeSecs: 60n,
  maxExecutableVsNativeBps: 50,
};

const ix = createRefreshCpmmNativeTwapSourceAndFeedTwapInstruction({
  ...baseArgs,
  observationState: pk(42),
});
const hotGoldenHex =
  "49" +
  "28".repeat(32) +
  "0000000000" +
  "0100000000000000" +
  "0200000000000000" +
  "0300000000000000" +
  "29".repeat(32) +
  "28".repeat(32) +
  "0000140001" +
  "0400000000000000" +
  "0500000000000000" +
  "7800000000000000" +
  "3c00000000000000" +
  "3200";
assert.equal(ix.data[0], REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_TAG);
assert.equal(ix.data.length, REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_LEN + 1);
assert.equal(ix.data.length, 165);
assert.equal(ix.data.toString("hex"), hotGoldenHex);
assert.equal(ix.keys.length, 13);
assert.equal(ix.keys[10].pubkey.toBase58(), pk(41).toBase58());
assert.equal(ix.keys[10].isSigner, false);
assert.equal(ix.keys[10].isWritable, false);
assert.equal(ix.keys[11].pubkey.toBase58(), pk(42).toBase58());
assert.equal(ix.keys[11].isSigner, false);
assert.equal(ix.keys[11].isWritable, false);
assert.equal(ix.keys[12].pubkey.toBase58(), SystemProgram.programId.toBase58());

const coldIx = createRefreshCpmmNativeTwapSourceAndFeedTwapInstruction({
  ...baseArgs,
  observationState: pk(42),
  policy: {
    ...baseArgs.policy,
    expectedPrevRevision: 0n,
    expectedNewRevision: 1n,
  },
});
const coldGoldenHex =
  "49" +
  "28".repeat(32) +
  "0000000000" +
  "0100000000000000" +
  "0200000000000000" +
  "0300000000000000" +
  "29".repeat(32) +
  "28".repeat(32) +
  "0000140001" +
  "0000000000000000" +
  "0100000000000000" +
  "7800000000000000" +
  "3c00000000000000" +
  "3200";
assert.equal(coldIx.data[0], REFRESH_CPMM_NATIVE_TWAP_SOURCE_AND_FEED_TWAP_TAG);
assert.equal(coldIx.data.length, 165);
assert.equal(coldIx.data.toString("hex"), coldGoldenHex);
assert.equal(coldIx.keys.length, 13);
assert.deepEqual(coldIx.keys, ix.keys);

assert.throws(
  () =>
    encodeRefreshCpmmNativeTwapSourceAndFeedTwapData({
      ...baseArgs,
      policy: {
        ...baseArgs.policy,
        expectedPrevRevision: 0n,
        expectedNewRevision: 2n,
      },
    }),
  /InvalidRefreshCpmmNativeTwapSourceAndFeedTwapArgs|InvalidRefreshTwapPolicy/,
);
assert.throws(
  () =>
    encodeRefreshCpmmNativeTwapSourceAndFeedTwapData({
      ...baseArgs,
      maxNativeLastUpdateAgeSecs: 61n,
    }),
  /InvalidRefreshCpmmNativeTwapSourceAndFeedTwapArgs/,
);
assert.throws(
  () =>
    encodeRefreshCpmmNativeTwapSourceAndFeedTwapData({
      ...baseArgs,
      maxExecutableVsNativeBps: 51,
    }),
  /InvalidRefreshCpmmNativeTwapSourceAndFeedTwapArgs/,
);
assert.equal(
  encodeRefreshCpmmNativeTwapSourceAndFeedTwapData({
    ...baseArgs,
    maxNativeLastUpdateAgeSecs: BigInt(
      RAYDIUM_CPMM_NATIVE_TWAP_MAX_LAST_UPDATE_AGE_SECS,
    ),
    maxExecutableVsNativeBps:
      RAYDIUM_CPMM_NATIVE_TWAP_MAX_EXECUTABLE_VS_NATIVE_BPS,
  }).length,
  165,
);

const clmmRegistry = findOracleRegistryPda(0, pk(30))[0];
const clmmMembershipProof = { sourceSetSiblings: [1, 2, 3].map((seed) => Buffer.alloc(32, seed)),
  accountsSiblings: [4, 5, 6].map((seed) => Buffer.alloc(32, seed)) };
const clmmAdapterAccounts = (length: number) => Array.from({ length }, (_, index) => pk(100 + index));
for (const [adapterVersion, length] of [[0, 7], [0, 8], [1, 8], [1, 9]] as const) {
  const clmmRing = createRefreshSourceRingV1Instruction({
    payer: pk(90), sourceRing: pk(31), sourceConfig: pk(34), feedConfig: pk(35), sourcingPlan: pk(36),
    registry: clmmRegistry, adapterType: 1, adapterVersion, adapterAccounts: clmmAdapterAccounts(length),
    refresh: baseArgs.refresh, membershipProof: clmmMembershipProof, programId: pk(30),
  });
  assert.equal(clmmRing.keys.length, 7 + length);
  assert.deepEqual(clmmRing.keys.slice(6, 6 + length).map(({ pubkey }) => pubkey.toBase58()),
    clmmAdapterAccounts(length).map((key) => key.toBase58()));
  assert.ok(clmmRing.keys.slice(6).every((meta) => !meta.isSigner && !meta.isWritable));
}
for (const [adapterVersion, length] of [[0, 9], [1, 7]] as const) {
  assert.throws(() => createRefreshSourceRingV1Instruction({
    payer: pk(90), sourceRing: pk(31), sourceConfig: pk(34), feedConfig: pk(35), sourcingPlan: pk(36),
    registry: clmmRegistry, adapterType: 1, adapterVersion, adapterAccounts: clmmAdapterAccounts(length),
    refresh: baseArgs.refresh, membershipProof: clmmMembershipProof, programId: pk(30),
  }), /InvalidRefreshSourceRingV1AccountVector/);
}

const temporalModule = findSourceTemporalPda(baseArgs.refresh.feedId, 0, 2, pk(30))[0];
const cpmmAdapterAccounts = [100, 101, 102, 103, 104].map(pk);
const cpmmTemporalArgs = {
  payer: pk(90), sourceRing: pk(31), sourceConfig: pk(34), feedConfig: pk(35), sourcingPlan: pk(36),
  registry: clmmRegistry, adapterType: 2, adapterVersion: 0, adapterAccounts: cpmmAdapterAccounts,
  sourceTemporalRoles: { module: temporalModule, sourceProgram: RAYDIUM_CPMM_MAINNET_PROGRAM_ID,
    sourceProgramData: RAYDIUM_CPMM_MAINNET_PROGRAM_DATA_ID },
  refresh: baseArgs.refresh, membershipProof: clmmMembershipProof, programId: pk(30),
};
const cpmmTemporalIx = createRefreshSourceRingV1Instruction(cpmmTemporalArgs);
assert.equal(cpmmTemporalIx.keys.length, 15);
assert.deepEqual(cpmmTemporalIx.keys.map(({ pubkey }) => pubkey.toBase58()), [
  pk(90), pk(31), pk(34), pk(35), pk(36), clmmRegistry, ...cpmmAdapterAccounts,
  SystemProgram.programId, temporalModule, RAYDIUM_CPMM_MAINNET_PROGRAM_ID, RAYDIUM_CPMM_MAINNET_PROGRAM_DATA_ID,
].map((key) => key.toBase58()));
assert.deepEqual(cpmmTemporalIx.keys.map(({ isSigner, isWritable }) => [isSigner, isWritable]), [
  [true, true], [false, true], ...Array.from({ length: 10 }, () => [false, false] as const),
  [false, true], [false, false], [false, false],
]);
assert.equal(createRefreshSourceRingV1Instruction({
  ...cpmmTemporalArgs, sourceTemporalRoles: undefined,
}).keys.length, 12);
for (const sourceTemporalRoles of [
  { ...cpmmTemporalArgs.sourceTemporalRoles, module: pk(200) },
  { ...cpmmTemporalArgs.sourceTemporalRoles, sourceProgram: pk(201) },
  { ...cpmmTemporalArgs.sourceTemporalRoles, sourceProgramData: pk(202) },
]) {
  assert.throws(() => createRefreshSourceRingV1Instruction({ ...cpmmTemporalArgs, sourceTemporalRoles }),
    /InvalidSourceTemporalAccountVector/);
}
assert.throws(() => createRefreshSourceRingV1Instruction({
  ...cpmmTemporalArgs, adapterAccounts: [temporalModule, ...cpmmAdapterAccounts.slice(1)],
}), /InvalidSourceTemporalAccountVector/);
assert.throws(() => createRefreshSourceRingV1Instruction({
  ...cpmmTemporalArgs, adapterAccounts: cpmmAdapterAccounts.slice(1),
}), /InvalidSourceTemporalAccountVector/);

const dammTemporalIx = createRefreshSourceRingV1Instruction({
  ...cpmmTemporalArgs, adapterType: 7, adapterAccounts: [pk(110), pk(111), pk(112)],
  sourceTemporalRoles: { module: findSourceTemporalPda(cpmmTemporalArgs.refresh.feedId, cpmmTemporalArgs.refresh.sourceIndex, 1, cpmmTemporalArgs.programId)[0], sourceProgram: METEORA_DAMM_V2_PROGRAM_ID,
    sourceProgramData: new PublicKey("AUh8bm2XsMfex3KjYGcM3G4uBqUNSDw6HEhWaWMYnyPH") },
});
assert.equal(dammTemporalIx.keys.length, 13);
assert.deepEqual(dammTemporalIx.keys.slice(-4).map(({ pubkey }) => pubkey.toBase58()), [
  findSourceTemporalPda(cpmmTemporalArgs.refresh.feedId, cpmmTemporalArgs.refresh.sourceIndex, 1, cpmmTemporalArgs.programId)[0], METEORA_DAMM_V2_PROGRAM_ID, new PublicKey("AUh8bm2XsMfex3KjYGcM3G4uBqUNSDw6HEhWaWMYnyPH"), SystemProgram.programId,
].map((key) => key.toBase58()));

const betaCpmmTemporalIx = await buildMimirBetaLiveRefreshInstruction({
  programId: address(pk(30).toBase58()), payer: address(pk(90).toBase58()),
  sourceRing: address(pk(31).toBase58()), sourceConfig: address(pk(34).toBase58()),
  feedConfig: address(pk(35).toBase58()), sourcingPlan: address(pk(36).toBase58()),
  registry: address(clmmRegistry.toBase58()), adapterType: 2, adapterVersion: 0,
  adapterAccounts: cpmmAdapterAccounts.map((key) => address(key.toBase58())),
  sourceTemporalRoles: { module: address(temporalModule.toBase58()),
    sourceProgram: address("CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C"),
    sourceProgramData: address("DMawCQzbgNTmbzaESc7o6pvL1KAeetY8zA7jNpzntHhU") },
  refresh: { ...baseArgs.refresh, ringVersion: 1, minSlotGap: 1 },
  sourceSetSiblings: clmmMembershipProof.sourceSetSiblings,
  accountsSiblings: clmmMembershipProof.accountsSiblings,
});
assert.equal(betaCpmmTemporalIx.accounts.length, 15);
assert.deepEqual(betaCpmmTemporalIx.accounts.map(({ address: key }) => key), [
  pk(90), pk(31), pk(34), pk(35), pk(36), clmmRegistry, ...cpmmAdapterAccounts,
  SystemProgram.programId, temporalModule, RAYDIUM_CPMM_MAINNET_PROGRAM_ID, RAYDIUM_CPMM_MAINNET_PROGRAM_DATA_ID,
].map((key) => address(key.toBase58())));
assert.deepEqual(betaCpmmTemporalIx.accounts.map(({ isSigner, isWritable }) => [isSigner, isWritable]), [
  [true, true], [false, true], ...Array.from({ length: 10 }, () => [false, false] as const),
  [false, true], [false, false], [false, false],
]);
await assert.rejects(buildMimirBetaLiveRefreshInstruction({
  programId: address(pk(30).toBase58()), payer: address(pk(90).toBase58()),
  sourceRing: address(pk(31).toBase58()), sourceConfig: address(pk(34).toBase58()),
  feedConfig: address(pk(35).toBase58()), sourcingPlan: address(pk(36).toBase58()),
  registry: address(clmmRegistry.toBase58()), adapterType: 2, adapterVersion: 0,
  adapterAccounts: cpmmAdapterAccounts.map((key) => address(key.toBase58())),
  sourceTemporalRoles: { module: address(SystemProgram.programId.toBase58()),
    sourceProgram: address("CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C"),
    sourceProgramData: address("DMawCQzbgNTmbzaESc7o6pvL1KAeetY8zA7jNpzntHhU") },
  refresh: { ...baseArgs.refresh, ringVersion: 1, minSlotGap: 1 },
  sourceSetSiblings: clmmMembershipProof.sourceSetSiblings,
  accountsSiblings: clmmMembershipProof.accountsSiblings,
}));

const ixWithInstructionsSysvar =
  createRefreshCpmmNativeTwapSourceAndFeedTwapInstruction({
    ...baseArgs,
    observationState: pk(42),
    instructionsSysvar: SYSVAR_INSTRUCTIONS_PUBKEY,
  });
assert.deepEqual(ixWithInstructionsSysvar.data, ix.data);
assert.deepEqual(ixWithInstructionsSysvar.keys.slice(0, 13), ix.keys);
assert.deepEqual(ixWithInstructionsSysvar.keys[13], {
  pubkey: SYSVAR_INSTRUCTIONS_PUBKEY,
  isSigner: false,
  isWritable: false,
});
assert.throws(
  () =>
    createRefreshCpmmNativeTwapSourceAndFeedTwapInstruction({
      ...baseArgs,
      observationState: pk(42),
      instructionsSysvar: pk(43),
    }),
  /InvalidInstructionsSysvar/,
);

const closeIx = createCloseStaleProofOrBucketV1Instruction({
  programId: pk(30),
  caller: pk(50),
  target: pk(51),
  feedTwap: pk(52),
  adminConfig: pk(53),
  recipient: pk(54),
});
assert.equal(closeIx.data[0], CLOSE_STALE_PROOF_OR_BUCKET_V1_TAG);
assert.equal(closeIx.data.length, 1 + CLOSE_STALE_PROOF_OR_BUCKET_V1_LEN);
assert.deepEqual(
  closeIx.keys.map((meta) => ({
    pubkey: meta.pubkey.toBase58(),
    isSigner: meta.isSigner,
    isWritable: meta.isWritable,
  })),
  [
    { pubkey: pk(50).toBase58(), isSigner: true, isWritable: false },
    { pubkey: pk(51).toBase58(), isSigner: false, isWritable: true },
    { pubkey: pk(52).toBase58(), isSigner: false, isWritable: false },
    { pubkey: pk(53).toBase58(), isSigner: false, isWritable: false },
    { pubkey: pk(54).toBase58(), isSigner: false, isWritable: true },
  ],
);
// N98 tag83 is length-delimited and uses a distinct instruction/sysvar account boundary.
{
  const { encodeRefreshClassicMixedBoundedSnapshotV1Data: encode, decodeRefreshClassicMixedBoundedSnapshotV1Data: decode,
    createRefreshClassicMixedBoundedSnapshotV1Instruction: build, encodeRefreshClassicAtomicLiteSnapshotV1Data: oldEncode } =
    await import("../src/instructions.js");
  const base = { feedId: new Uint8Array(32).fill(1), maxObservationAgeSlots: 150,
    expectedPrevSnapshotRevision: 7n, expectedNewSnapshotRevision: 8n, sourceCount: 3,
    expectedSourceSetRevision: 1n, expectedPlanHash: new Uint8Array(32).fill(2) };
  const data = encode({ ...base, proofs: [{ kind: 0 }, { kind: 4 }, { kind: 5 }] });
  assert.equal(data.length, 101); assert.equal(data[0], 83);
  assert.deepEqual(data.subarray(1, 92), oldEncode(base).subarray(1));
  assert.deepEqual([...data.subarray(92)], [0, 0, 0, 4, 0, 0, 5, 0, 0]);
  assert.deepEqual(decode(data).proofs, [{ kind: 0 }, { kind: 4 }, { kind: 5 }]);
  for (const invalid of [data.subarray(0, 100), Buffer.concat([data, Buffer.from([0])]),
    Buffer.from(data).fill(7, 92, 93), Buffer.from(data).fill(1, 93, 94)]) assert.throws(() => decode(invalid));
  const v3 = encode({ ...base, proofs: [{ kind: 0 }, { kind: 6 }, { kind: 5 }] });
  assert.deepEqual([...v3.subarray(92)], [0, 0, 0, 6, 0, 0, 5, 0, 0]);
  assert.deepEqual(decode(v3).proofs, [{ kind: 0 }, { kind: 6 }, { kind: 5 }]);
  assert.throws(() => encode({ ...base, proofs: [{ kind: 0 }] }));
  const key = (value: number) => new PublicKey(new Uint8Array(32).fill(value));
  const sources = [0, 1, 2].map(index => ({ sourceConfig: key(10 + index), sourceRing: key(20 + index),
    ...(index ? { quiet: { temporalModule: key(30 + index), sourceProgram: key(40 + index), sourceProgramData: key(50 + index) } } : {}) }));
  const ix = build({ snapshot: key(3), feedConfig: key(4), registry: key(5), sourcingPlan: key(6), sources,
    refresh: { ...base, proofs: [{ kind: 0 }, { kind: 4 }, { kind: 5 }] } });
  assert.equal(ix.keys.length, 17);
  assert.equal(ix.keys[4]!.pubkey.toBase58(), "Sysvar1nstructions1111111111111111111111111");
  assert.deepEqual(ix.keys.slice(5, 11).map(meta => meta.pubkey), sources.flatMap(source => [source.sourceConfig, source.sourceRing]));
  assert.ok(ix.keys.every((meta, index) => !meta.isSigner && meta.isWritable === (index === 0)));
  assert.throws(() => build({ snapshot: key(3), feedConfig: key(4), registry: key(5), sourcingPlan: key(6), sources,
    refresh: { ...base, proofs: [{ kind: 4 }, { kind: 0 }, { kind: 5 }] } }));
  const clmm = { kind: 1 as const, oraclePubkey: key(7).toBytes(), latestIndex: 2,
    oldTimestamp: 1n, oldCumulative: -1n, latestTimestamp: 121n, latestCumulative: 2n,
    currentTick: 3 };
  const cpmm = { kind: 2 as const, oraclePubkey: key(7).toBytes(), oldTimestamp: 1n, newTimestamp: 121n,
    selectedOldCumulative: (1n << 127n) + 1n, selectedNewCumulative: (1n << 127n) + 2n };
  const dlmm = { kind: 3 as const, oraclePubkey: key(7).toBytes(), oldTimestamp: 1n, newTimestamp: 121n,
    oldCumulativeBin: -(1n << 100n), newCumulativeBin: 1n << 100n };
  for (const proof of [clmm, cpmm, dlmm, { ...clmm, token2022: { selectedMint: key(8).toBytes(), selectedBase: true, selectedMultiplierQ64: 1n << 64n } },
    { ...dlmm, token2022: { selectedMint: key(8).toBytes(), selectedBase: false, selectedMultiplierQ64: 1n << 64n } }]) {
    const vector = encode({ ...base, sourceCount: 1, proofs: [proof] });
    assert.deepEqual(encode(decode(vector)), vector);
    assert.equal(vector.readUInt16LE(93), proof.kind === 1 ? ("token2022" in proof ? 119 : 70) : "token2022" in proof ? 129 : 80);
    if (proof.kind === 1) for (const oldLength of [111, 160]) {
      const old = Buffer.concat([vector.subarray(0, 95), Buffer.alloc(oldLength)]); old.writeUInt16LE(oldLength, 93);
      assert.throws(() => decode(old), /InvalidMixedBoundedInstructionData/);
    }
  }
}

// V3 keeps tag77 data and the normal 13-role vector; only the authenticated module PDA differs.
{
  const module = findSourceTemporalPda(cpmmTemporalArgs.refresh.feedId, cpmmTemporalArgs.refresh.sourceIndex, 3, cpmmTemporalArgs.programId)[0];
  const args = { ...cpmmTemporalArgs, adapterType: 7, adapterAccounts: [pk(110), pk(111), pk(112)],
    sourceTemporalRoles: { module, sourceProgram: METEORA_DAMM_V2_PROGRAM_ID,
      sourceProgramData: new PublicKey("AUh8bm2XsMfex3KjYGcM3G4uBqUNSDw6HEhWaWMYnyPH") } };
  const v3 = createRefreshSourceRingV1Instruction(args);
  assert.equal(v3.keys.length, 13); assert.deepEqual(v3.data, dammTemporalIx.data);
  assert.ok(v3.keys[9]!.pubkey.equals(module));
  assert.throws(() => createRefreshSourceRingV1Instruction({ ...args, sourceTemporalRoles: { ...args.sourceTemporalRoles, module: pk(113) } }), /InvalidSourceTemporalAccountVector/);
}
