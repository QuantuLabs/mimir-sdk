import assert from "node:assert/strict";
import { RING_OFFSETS, SourceAdapterType } from "../src/constants.js";
import {
  buildTestFeedTwapStateHeader,
  buildTestSnapshotHeader,
  buildTestSourceObservationRingHeader,
  TEST_FEED_ID,
  toTestSourceRingV1,
} from "../src/fixtures.js";
import {
  assertDammRingMaterialized,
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

console.log("localnetRetainedControls tests passed");
