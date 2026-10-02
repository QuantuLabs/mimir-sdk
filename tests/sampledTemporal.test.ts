import assert from "node:assert/strict";
import * as api from "../src/internal/sampledTemporalCore.js";
import { runSampledTemporalVectorParity } from "./sampledTemporalVectors.mjs";

const checks = runSampledTemporalVectorParity(api, new URL("./fixtures/n536", import.meta.url).pathname);
assert.equal(checks, 184);
console.log(`sampled temporal vectors: ${checks} checks`);

import { PublicKey } from "@solana/web3.js";
import { address } from "@solana/kit";
import { createRefreshSourceRingV1Instruction, decodeRefreshClassicMixedBoundedSnapshotV1Data,
  encodeRefreshClassicMixedBoundedSnapshotV1Data } from "../src/instructions.js";
import { findOracleRegistryPda, findSourceTemporalPda } from "../src/pda.js";
import { buildMimirBetaLiveRefreshInstruction } from "../src/beta/liveAbi.js";

const pk = (byte: number) => new PublicKey(new Uint8Array(32).fill(byte));
const programId = pk(171), [registry] = findOracleRegistryPda(0, programId), system = new PublicKey(new Uint8Array(32));
const refresh = { feedId: new Uint8Array(32).fill(1), sourceIndex: 2, ringVersion: 1, minSlotGap: 1, expectedSourceConfigRevision: 1n,
  expectedSourceSetRevision: 1n, expectedPrevNewestSlot: 0n, expectedPlanHash: new Uint8Array(32).fill(2) };
const membershipProof = { sourceSetSiblings: [3, 4, 5].map(b => new Uint8Array(32).fill(b)), accountsSiblings: [6, 7, 8].map(b => new Uint8Array(32).fill(b)) };
const [module] = findSourceTemporalPda(refresh.feedId, 2, 4, programId);
for (const adapterType of [4, 6] as const) {
  const adapter = api.MIMIR_SAMPLED_SOURCE_ADAPTERS[adapterType];
  const adapterAccounts = Array.from({ length: adapter.adapterAccounts }, (_, i) => adapterType === 4 && i === 3 ? system : pk(20 + i));
  const roles = { module, sourceProgram: new PublicKey(adapter.program), sourceProgramData: new PublicKey(adapter.programData) };
  const args = { payer: pk(90), sourceRing: pk(91), sourceConfig: pk(92), feedConfig: pk(93), sourcingPlan: pk(94), registry,
    adapterType, adapterVersion: 0, adapterAccounts, sourceTemporalRoles: roles, refresh, membershipProof, programId };
  const ix = createRefreshSourceRingV1Instruction(args);
  assert.equal(ix.keys.length, adapter.tag77Accounts);
  const tail = ix.keys.slice(6 + adapter.adapterAccounts);
  assert.deepEqual(tail.map(k => [k.pubkey.toBase58(), k.isSigner, k.isWritable]), [[system.toBase58(), false, false],
    [module.toBase58(), false, true], [adapter.program, false, false], [adapter.programData, false, false]]);
  assert.deepEqual(ix.keys.map(k => k.isSigner), [true, ...Array(adapter.tag77Accounts - 1).fill(false)]);
  assert.deepEqual(ix.keys.filter(k => k.isWritable).map(k => k.pubkey.toBase58()), [pk(90), pk(91), module].map(k => k.toBase58()));
  const kit = (key: PublicKey) => address(key.toBase58());
  const beta = await buildMimirBetaLiveRefreshInstruction({ programId: kit(programId), payer: kit(pk(90)), sourceRing: kit(pk(91)),
    sourceConfig: kit(pk(92)), feedConfig: kit(pk(93)), sourcingPlan: kit(pk(94)), registry: kit(registry), adapterType, adapterVersion: 0,
    adapterAccounts: adapterAccounts.map(kit), refresh, sourceSetSiblings: membershipProof.sourceSetSiblings, accountsSiblings: membershipProof.accountsSiblings,
    sourceTemporalRoles: { module: kit(module), sourceProgram: kit(roles.sourceProgram), sourceProgramData: kit(roles.sourceProgramData) } });
  assert.deepEqual(beta.accounts.map(a => [a.address, a.isSigner, a.isWritable]), ix.keys.map(k => [k.pubkey.toBase58(), k.isSigner, k.isWritable]));
  assert.deepEqual(Buffer.from(beta.data), Buffer.from(ix.data));
  const [legacyModule] = findSourceTemporalPda(refresh.feedId, 2, 2, programId);
  assert.throws(() => createRefreshSourceRingV1Instruction({ ...args, sourceTemporalRoles: { ...roles, module: legacyModule } }), /InvalidSourceTemporalAccountVector/);
  assert.throws(() => createRefreshSourceRingV1Instruction({ ...args, sourceTemporalRoles: { ...roles, sourceProgramData: pk(5) } }), /InvalidSourceTemporalAccountVector/);
}

const header = { feedId: new Uint8Array(32).fill(1), maxObservationAgeSlots: 30, expectedPrevSnapshotRevision: 1n, expectedNewSnapshotRevision: 2n,
  sourceCount: 1, expectedSourceSetRevision: 1n, expectedPlanHash: new Uint8Array(32).fill(2) };
const wire = encodeRefreshClassicMixedBoundedSnapshotV1Data({ ...header, proofs: [{ kind: 9 }] });
assert.equal(wire.length, 95); assert.deepEqual([...wire.subarray(92)], [9, 0, 0]);
assert.deepEqual(decodeRefreshClassicMixedBoundedSnapshotV1Data(wire).proofs, [{ kind: 9 }]);
const wire8 = Buffer.from(wire); wire8[92] = 8;
assert.throws(() => decodeRefreshClassicMixedBoundedSnapshotV1Data(wire8), /InvalidMixedBoundedInstructionData/);

const hash = new Uint8Array(32).fill(7), base = { sourceConfig: new Uint8Array(32).fill(2), planHash: new Uint8Array(32).fill(3) };
let state: api.MimirSampledState | null = null;
for (let i = 0; i < 5; i++) state = api.applyMimirSampledObservation(state, { record: { slot: 100n + BigInt(i), unixTs: 1000n + 10n * BigInt(i),
  priceX64: 1n << 64n, observationHash: hash }, observedDepthNative: 10n }, hash, base).state;
assert.deepEqual(api.projectMimirSampledReadiness(state!, 1042n), { status: "warming", acceptedCount: 5, requiredCount: 13, spanSeconds: 40n,
  requiredSpanSeconds: 120n, nextEligibleUnixTs: 1050n, secondsUntilNextEligible: 8n, observationsRemaining: 8, spanSecondsRemaining: 80n,
  depthFloorQuoteNative: 1n });
assert.equal(api.projectMimirSampledReadiness(state!, 1056n).status, "history-reset-required");
const record = api.decodeMimirSampledRecord(api.encodeMimirSampledRecord(state!.close));
assert.deepEqual(record, state!.close);
console.log("sampled temporal builders/readiness ok");
