import assert from "node:assert/strict";
import { PublicKey, SYSVAR_INSTRUCTIONS_PUBKEY, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import { createMimirRefreshReadConsumerInstructions } from "../src/consumer.js";
import { encodeMimirFusedClassicData } from "../src/beta/classicExecution.js";
import { defaultTestSnapshotPolicy, TEST_FEED_ID } from "../src/fixtures.js";
import { findFeedSnapshotPda, findOracleRegistryPda } from "../src/pda.js";

const pk = (n: number) => new PublicKey(new Uint8Array(32).fill(n));
const program = pk(201), consumerProgram = pk(202), vector = pk(203), payer = pk(204);
const [feed] = findFeedSnapshotPda(TEST_FEED_ID, program), [registry] = findOracleRegistryPda(0, program);
const request = { feedId: TEST_FEED_ID, declaredMaxSnapshotAge: 5, previousSnapshotRevision: 1n, nextSnapshotRevision: 2n,
  componentCount: 1, sourceSetRevision: 1n, planHash: new Uint8Array(32), converterSourceCount: 0,
  feedConfigRevision: 1n, ringNewestSlots: [0n], maxRefreshFeeLamports: 5_000n };
const capped = Buffer.from(encodeMimirFusedClassicData(request));
const keys = [
  { pubkey: feed, isSigner: false, isWritable: true },
  { pubkey: registry, isSigner: false, isWritable: false },
  { pubkey: vector, isSigner: false, isWritable: false },
  { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false },
  { pubkey: payer, isSigner: true, isWritable: true },
  { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
];
const producer = (data = capped, metas = keys) => new TransactionInstruction({ programId: program, data, keys: metas });
const consumer = new TransactionInstruction({ programId: consumerProgram, data: Buffer.from([1]), keys: [
  { pubkey: feed, isSigner: false, isWritable: false },
] });
const admit = (ix: TransactionInstruction) => createMimirRefreshReadConsumerInstructions({ programId: program, snapshot: feed,
  policy: { ...defaultTestSnapshotPolicy(), expectedSnapshotRevision: 2n }, consumerInstruction: consumer, preReadInstructions: [ix] });

const cappedProducer = producer();
assert.equal(admit(cappedProducer)[0], cappedProducer, "capped tag89 with Instructions and payer/System tail is admitted");
const legacy = Buffer.from(capped.subarray(0, capped.length - 8));
assert.equal(admit(producer(legacy))[0]!.data.length, legacy.length, "exact legacy wire remains read-only compatible");
assert.throws(() => admit(producer(Buffer.concat([capped, Buffer.from([0])]))), /InvalidMimirAtomicRefreshInstruction/, "trailing byte");

const retiredExecution = PublicKey.findProgramAddressSync([Buffer.from("classic_execution"), TEST_FEED_ID], program)[0];
assert.throws(() => admit(producer(capped, [...keys.slice(0, 2), { pubkey: retiredExecution, isSigner: false, isWritable: false }, ...keys.slice(2)])),
  /InvalidMimirAtomicRefreshInstruction/, "retired ClassicExecution meta");
assert.throws(() => admit(producer(capped, keys.map((m, i) => i === 4 ? { ...m, pubkey: feed } : m))),
  /InvalidMimirAtomicRefreshInstruction/, "payer aliases feed");
assert.throws(() => admit(producer(capped, [...keys.slice(0, 2), keys[3]!, keys[2]!, ...keys.slice(4)])),
  /InvalidMimirAtomicRefreshInstruction/, "Instructions sysvar is not the final readonly body meta");
assert.throws(() => admit(producer(capped, keys.slice(0, -1))), /InvalidMimirAtomicRefreshInstruction/, "payer without System tail");

console.log("classic consumer V1 grammar ok");
