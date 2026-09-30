import assert from "node:assert/strict";
import { address } from "@solana/kit";
import { Keypair, PublicKey } from "@solana/web3.js";
import {
  createRefreshClassicAtomicLiteSnapshotV1Instruction,
  encodeRefreshClassicAtomicLiteSnapshotV1Data,
} from "../src/instructions.js";
import { buildMimirBetaClassicAtomicLiteSnapshotInstruction, buildMimirBetaLiveRefreshInstruction } from "../src/beta/liveAbi.js";
import { deriveMimirBetaPda } from "../src/beta/abi.js";
import { compileMimirBetaTransactionV1 } from "../src/beta/transactionV1.js";

const keys = Array.from({ length: 7 }, () => Keypair.generate().publicKey);
const [programId, snapshot, feedConfig, registry, sourcingPlan, sourceConfig, sourceRing] = keys as PublicKey[];
const feedId = Uint8Array.from({ length: 32 }, (_, index) => index + 1);
const expectedPlanHash = Uint8Array.from({ length: 32 }, (_, index) => 255 - index);
const refresh = {
  feedId, maxObservationAgeSlots: 5, expectedPrevSnapshotRevision: 0n,
  expectedNewSnapshotRevision: 1n, sourceCount: 1, expectedSourceSetRevision: 7n, expectedPlanHash,
};
const web3 = createRefreshClassicAtomicLiteSnapshotV1Instruction({
  programId, snapshot, feedConfig, registry, sourcingPlan,
  sources: [{ sourceConfig, sourceRing }], refresh,
});
const kit = buildMimirBetaClassicAtomicLiteSnapshotInstruction({
  programId: address(programId.toBase58()), snapshot: address(snapshot.toBase58()), feedConfig: address(feedConfig.toBase58()),
  registry: address(registry.toBase58()), sourcingPlan: address(sourcingPlan.toBase58()),
  sources: [{ sourceConfig: address(sourceConfig.toBase58()), sourceRing: address(sourceRing.toBase58()) }],
  feedId, maxObservationAgeSlots: 5, previousSnapshotRevision: 0n, nextSnapshotRevision: 1n,
  expectedSourceSetRevision: 7n, expectedPlanHash,
});
assert.equal(web3.data.length, 92);
assert.deepEqual([...web3.data], [...kit.data]);
assert.deepEqual([...web3.data], [...encodeRefreshClassicAtomicLiteSnapshotV1Data(refresh)]);
assert.equal(web3.data[0], 82);
assert.equal(web3.keys.length, 6);
assert.equal(web3.keys.filter((key) => key.isWritable).length, 1);
assert.equal(web3.keys.filter((key) => key.isSigner).length, 0);
assert.throws(() => encodeRefreshClassicAtomicLiteSnapshotV1Data({ ...refresh, sourceCount: 0 }));
assert.throws(() => createRefreshClassicAtomicLiteSnapshotV1Instruction({
  programId, snapshot, feedConfig, registry, sourcingPlan, sources: [], refresh,
}));
const measurements = [];
const [canonicalRegistry] = await deriveMimirBetaPda({ programId: address(programId.toBase58()), seed: "mimir_registry",
  values: [Uint8Array.of(0, 0)] });
for (let count = 1; count <= 5; count += 1) {
  const sources = Array.from({ length: count }, () => ({
    sourceConfig: address(Keypair.generate().publicKey.toBase58()),
    sourceRing: address(Keypair.generate().publicKey.toBase58()),
  }));
  const instruction = buildMimirBetaClassicAtomicLiteSnapshotInstruction({
    ...kit, programId: kit.programAddress, snapshot: kit.accounts[0]!.address, feedConfig: kit.accounts[1]!.address,
    registry: kit.accounts[2]!.address, sourcingPlan: kit.accounts[3]!.address, sources,
    feedId, maxObservationAgeSlots: 5, previousSnapshotRevision: 0n, nextSnapshotRevision: 1n,
    expectedSourceSetRevision: 7n, expectedPlanHash,
  });
  const payer = address(Keypair.generate().publicKey.toBase58());
  const refreshes = await Promise.all(sources.map((source, sourceIndex) => buildMimirBetaLiveRefreshInstruction({
    programId: address(programId.toBase58()), payer, sourceRing: source.sourceRing, sourceConfig: source.sourceConfig,
    feedConfig: address(feedConfig.toBase58()), sourcingPlan: address(sourcingPlan.toBase58()), registry: canonicalRegistry,
    adapterType: 7, adapterVersion: 0, adapterAccounts: Array.from({ length: 3 }, () => address(Keypair.generate().publicKey.toBase58())),
    refresh: { feedId, sourceIndex, ringVersion: 1, minSlotGap: 1, expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 7n, expectedPrevNewestSlot: 9n, expectedPlanHash },
    sourceSetSiblings: Array.from({ length: 3 }, () => new Uint8Array(32).fill(1)),
    accountsSiblings: Array.from({ length: 3 }, () => new Uint8Array(32).fill(2)),
  })));
  const compiled = await compileMimirBetaTransactionV1({ feePayer: payer,
    recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0n, instructions: [instruction] });
  const finalReady = await compileMimirBetaTransactionV1({ feePayer: payer,
    recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0n, instructions: [...refreshes, instruction] });
  measurements.push({ count, bytes: compiled.packet.serializedTransactionBytes, accounts: compiled.packet.accountCount,
    instructions: compiled.packet.instructionCount, signatures: compiled.packet.signatureCount,
    finalReadyBytes: finalReady.packet.serializedTransactionBytes, finalReadyInstructions: finalReady.packet.instructionCount });
  assert.ok(finalReady.packet.serializedTransactionBytes <= 4096);
}
for (const [adapterType, accountCount] of [[0, 4], [1, 4], [2, 4], [2, 5], [3, 4], [4, 6], [6, 7], [7, 3]] as const) {
  const vector = await buildMimirBetaLiveRefreshInstruction({ programId: address(programId.toBase58()),
    payer: address(snapshot.toBase58()), sourceRing: address(sourceRing.toBase58()), sourceConfig: address(sourceConfig.toBase58()),
    feedConfig: address(feedConfig.toBase58()), sourcingPlan: address(sourcingPlan.toBase58()), registry: canonicalRegistry,
    adapterType, adapterVersion: 0, adapterAccounts: Array.from({ length: accountCount }, () => address(Keypair.generate().publicKey.toBase58())),
    refresh: { feedId, sourceIndex: 0, ringVersion: 1, minSlotGap: 1, expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 7n, expectedPrevNewestSlot: 9n, expectedPlanHash },
    sourceSetSiblings: Array.from({ length: 3 }, () => new Uint8Array(32).fill(1)),
    accountsSiblings: Array.from({ length: 3 }, () => new Uint8Array(32).fill(2)) });
  assert.equal(vector.data[0], 77); assert.equal(vector.accounts.length, accountCount + 7);
}
for (const accountCount of [3, 6]) {
  await assert.rejects(buildMimirBetaLiveRefreshInstruction({ programId: address(programId.toBase58()),
    payer: address(snapshot.toBase58()), sourceRing: address(sourceRing.toBase58()), sourceConfig: address(sourceConfig.toBase58()),
    feedConfig: address(feedConfig.toBase58()), sourcingPlan: address(sourcingPlan.toBase58()), registry: canonicalRegistry,
    adapterType: 2, adapterVersion: 0, adapterAccounts: Array.from({ length: accountCount }, () => address(Keypair.generate().publicKey.toBase58())),
    refresh: { feedId, sourceIndex: 0, ringVersion: 1, minSlotGap: 1, expectedSourceConfigRevision: 1n,
      expectedSourceSetRevision: 7n, expectedPrevNewestSlot: 9n, expectedPlanHash },
    sourceSetSiblings: Array.from({ length: 3 }, () => new Uint8Array(32).fill(1)),
    accountsSiblings: Array.from({ length: 3 }, () => new Uint8Array(32).fill(2)) }));
}
console.log(JSON.stringify(measurements));
console.log("beta ready-at-creation tag-82 ABI tests passed");
