import assert from "node:assert/strict";
import { Keypair, PublicKey } from "@solana/web3.js";
import {
  MIMIR_NATIVE_TWAP_PROOF_KIND_RAYDIUM_CPMM_OBSERVATION_STATE,
  MIMIR_ORACLE_FLAG_SINGLE_SOURCE_NATIVE_TWAP,
  MIMIR_PROGRAM_ID,
  NATIVE_TWAP_PROOF_HEADER_LEN,
  NATIVE_TWAP_PROOF_MAGIC,
  NATIVE_TWAP_PROOF_OFFSETS,
  RING_OFFSETS,
  SourceAdapterType,
  TwapStatus,
} from "../src/constants.js";
import { findNativeTwapProofPda } from "../src/pda.js";
import {
  buildTestFeedTwapStateHeader,
  buildTestSnapshotHeader,
  buildTestSourceObservationRingHeader,
  TEST_FEED_ID,
  toTestSourceRingV1,
} from "../src/fixtures.js";
import {
  assertDammRingMaterialized,
  assertExpectedInstructionError,
  assertNativeProofFixture,
  parseDammRefreshBounds,
  parseKeypairJson,
  assertRevisionAdvance,
  assertStaleProofReclaimed,
  parseFeedId,
  parseLocalnetCliArgs,
  readRevisionState,
} from "../scripts/localnetRetainedControls.js";

const dammRing = toTestSourceRingV1(buildTestSourceObservationRingHeader(0, (data) => {
  data[RING_OFFSETS.adapterType] = SourceAdapterType.MeteoraDammV2;
}));
assert.equal(assertDammRingMaterialized(dammRing, TEST_FEED_ID, 0).adapterType, SourceAdapterType.MeteoraDammV2);
assert.throws(() => assertDammRingMaterialized(dammRing, TEST_FEED_ID, 1), /DammRingBinding/);
assert.throws(() => assertDammRingMaterialized(buildTestSourceObservationRingHeader(), TEST_FEED_ID, 0), /DammRingLength/);
const cpmmRing = toTestSourceRingV1(buildTestSourceObservationRingHeader(0, (data) => {
  data[RING_OFFSETS.adapterType] = SourceAdapterType.RaydiumCpmm;
}));
assert.throws(() => assertDammRingMaterialized(cpmmRing, TEST_FEED_ID, 0), /DammRingAdapter/);

const state = readRevisionState(buildTestFeedTwapStateHeader(), buildTestSnapshotHeader());
const advanced = { ...state, twapRevision: state.twapRevision + 1n, snapshotRevision: state.snapshotRevision + 1n,
  sourceMask: 0b111n, sourceCount: 3 };
const expected = { expectedNewTwapRevision: advanced.twapRevision, expectedNewSnapshotRevision: advanced.snapshotRevision };
assert.doesNotThrow(() => assertRevisionAdvance(state, advanced, expected, 3));
assert.throws(() => assertRevisionAdvance(state, { ...advanced, twapRevision: state.twapRevision }, expected, 3), /TwapRevisionDidNotAdvance/);
assert.throws(() => assertRevisionAdvance(state, { ...advanced, snapshotRevision: state.snapshotRevision + 2n }, expected, 3),
  /SnapshotRevisionDidNotAdvance/);
assert.throws(() => assertRevisionAdvance(state, advanced, expected, 4), /MultiSourceSnapshotMismatch/);
assert.throws(() => assertRevisionAdvance(state, { ...advanced, sourceMask: 0b11n }, expected, 3), /MultiSourceSnapshotMismatch/);

const reclaim = { staleLamportsBefore: 2_000_000, recipientBefore: 10_000_000, recipientAfter: 11_995_000, fee: 5_000 };
assert.equal(assertStaleProofReclaimed({ ...reclaim, staleAfter: null }), 2_000_000);
assert.equal(assertStaleProofReclaimed({ ...reclaim, staleAfter: { lamports: 0, data: new Uint8Array() } }), 2_000_000);
assert.throws(() => assertStaleProofReclaimed({ ...reclaim, recipientAfter: 10_000_000, staleAfter: null }), /StaleCloseReclaimed/);
assert.throws(() => assertStaleProofReclaimed({ ...reclaim, staleAfter: { lamports: 0, data: new Uint8Array(1) } }), /StaleProofNotClosed/);

const cli = parseLocalnetCliArgs(["--rpc", "http://127.0.0.1:8899", "--keypair", "/tmp/k.json", "--feed-id", "ab"], ["feed-id"]);
assert.equal(cli.values.get("feed-id"), "ab");
assert.throws(() => parseLocalnetCliArgs(["--rpc", "x"], []), /MissingCliArgument:--keypair/);
assert.throws(() => parseLocalnetCliArgs(["--rpc"], []), /InvalidCliArgument/);
assert.equal(parseFeedId(Buffer.from(TEST_FEED_ID).toString("hex")).length, 32);
assert.throws(() => parseFeedId("zz"), /InvalidFeedIdHex/);

assert.throws(() => assertRevisionAdvance(state, advanced, expected, Number.NaN), /InvalidMinSources/);
assert.throws(() => assertRevisionAdvance(state, { ...advanced, sourceMask: 1n, sourceCount: 1 }, expected, 1), /InvalidMinSources/);
assert.throws(() => assertRevisionAdvance(state, advanced, expected, Number.POSITIVE_INFINITY), /InvalidMinSources/);

const bounds = (entries: Record<string, string>) => parseDammRefreshBounds(new Map(Object.entries(entries)));
assert.deepEqual(bounds({ "damm-source-index": "3" }), { dammSourceIndex: 3, minSources: 2 });
for (const bad of <Record<string, string>[]>[{ "damm-source-index": "NaN" }, { "damm-source-index": "64" }, { "damm-source-index": "-1" },
  { "damm-source-index": "1.5" }, { "damm-source-index": "0", "min-sources": "NaN" },
  { "damm-source-index": "0", "min-sources": "1" }, { "damm-source-index": "0", "min-sources": "6" },
  { "damm-source-index": "0", "min-sources": "1e3" }]) {
  assert.throws(() => bounds(bad), /InvalidCliArgument/);
}

const secret = Keypair.generate();
assert.ok(parseKeypairJson(() => JSON.stringify(Array.from(secret.secretKey))).publicKey.equals(secret.publicKey));
for (const read of [() => "[12,34,SECRET_CANARY", () => "[1,2,3]", () => { throw new Error("ENOENT /secret/path"); }]) {
  assert.throws(() => parseKeypairJson(read), (error: Error) => error.message === "InvalidKeypairFile" && !("cause" in error));
}

assert.doesNotThrow(() => assertExpectedInstructionError({ InstructionError: [0, { Custom: 59 }] }, 0, 59));
for (const err of ["BlockhashNotFound", "InsufficientFundsForFee", { InstructionError: [0, { Custom: 3 }] },
  { InstructionError: [1, { Custom: 59 }] }, { InstructionError: [0, "InvalidAccountData"] }, null]) {
  assert.throws(() => assertExpectedInstructionError(err, 0, 59), /UnexpectedSimulationFailure/);
}

const observationState = Keypair.generate().publicKey;
const [proofAddress, proofBump] = findNativeTwapProofPda(TEST_FEED_ID, 0, 2, observationState, MIMIR_PROGRAM_ID);
const buildProof = (twapRevision: bigint, mutate?: (data: Buffer) => void) => {
  const o = NATIVE_TWAP_PROOF_OFFSETS;
  const data = Buffer.alloc(NATIVE_TWAP_PROOF_HEADER_LEN);
  Buffer.from(NATIVE_TWAP_PROOF_MAGIC).copy(data, o.magic);
  data.writeUInt16LE(NATIVE_TWAP_PROOF_HEADER_LEN, o.headerLen);
  data.writeUInt16LE(MIMIR_ORACLE_FLAG_SINGLE_SOURCE_NATIVE_TWAP, o.flags);
  data[o.proofKind] = MIMIR_NATIVE_TWAP_PROOF_KIND_RAYDIUM_CPMM_OBSERVATION_STATE;
  data[o.status] = TwapStatus.Active;
  Buffer.from(TEST_FEED_ID).copy(data, o.feedId);
  data[o.sourceIndex] = 2;
  data[o.proofBump] = proofBump;
  data.writeBigUInt64LE(twapRevision, o.proofRevision);
  data.writeBigUInt64LE(twapRevision, o.twapRevision);
  observationState.toBuffer().copy(data, o.observationState);
  mutate?.(data);
  return data;
};
const twap = { feedId: TEST_FEED_ID, twapVersion: 0, revision: 9n };
const proofArgs = (data: Buffer, current: boolean, overrides: Partial<{ address: PublicKey; owner: PublicKey }> = {}) =>
  ({ address: proofAddress, owner: MIMIR_PROGRAM_ID, data, programId: MIMIR_PROGRAM_ID, feedId: TEST_FEED_ID, twap, current, ...overrides });
assert.doesNotThrow(() => assertNativeProofFixture(proofArgs(buildProof(9n), true)));
assert.doesNotThrow(() => assertNativeProofFixture(proofArgs(buildProof(8n), false)));
assert.throws(() => assertNativeProofFixture(proofArgs(buildProof(8n), true)), /NativeProofRevision/);
assert.throws(() => assertNativeProofFixture(proofArgs(buildProof(9n), false)), /NativeProofRevision/);
assert.throws(() => assertNativeProofFixture(proofArgs(buildProof(10n), true)), /NativeProofRevision/);
assert.throws(() => assertNativeProofFixture(proofArgs(buildProof(8n, (d) => d.writeBigUInt64LE(7n, NATIVE_TWAP_PROOF_OFFSETS.proofRevision)), false)),
  /NativeProofRevision/);
assert.throws(() => assertNativeProofFixture(proofArgs(buildProof(8n), false, { owner: Keypair.generate().publicKey })), /NativeProofOwner/);
assert.throws(() => assertNativeProofFixture(proofArgs(buildProof(8n), false, { address: Keypair.generate().publicKey })), /NativeProofAddress/);
assert.throws(() => assertNativeProofFixture(proofArgs(buildProof(8n, (d) => d.fill(0, 0, 8)), false)), /NativeProofLayout/);
assert.throws(() => assertNativeProofFixture(proofArgs(buildProof(8n).subarray(0, 320), false)), /NativeProofLayout/);
assert.throws(() => assertNativeProofFixture(proofArgs(buildProof(8n, (d) => d.fill(7, NATIVE_TWAP_PROOF_OFFSETS.feedId, NATIVE_TWAP_PROOF_OFFSETS.feedId + 32)), false)),
  /NativeProofBinding/);
assert.throws(() => assertNativeProofFixture({ ...proofArgs(buildProof(8n), false), twap: { ...twap, feedId: new Uint8Array(32) } }), /NativeProofTwapBinding/);

console.log("localnetRetainedControls tests passed");
