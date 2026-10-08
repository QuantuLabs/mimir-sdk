import assert from "node:assert/strict";
import { mimirBoundedComponentUnit } from "../src/beta/refreshPlanner.js";
import { classicFrontierWireKinds } from "../src/refreshGroup.js";
import { encodeF1Block } from "../src/frontier.js";

const ix = (tag: number) => ({ programAddress: "11111111111111111111111111111111" as never, accounts: [], data: Uint8Array.of(tag) });
const unit = (snapshotSource: number, lastTag: number, frontierWireKinds?: readonly number[]) =>
  ({ instructions: [ix(77), ix(lastTag)], snapshotSource, ...(frontierWireKinds ? { frontierWireKinds } : {}) });

// Quiet kind-5 tag-83 publication is not a FeedSnapshot (red on 15fd783).
assert.equal(mimirBoundedComponentUnit(unit(5, 83, [5])), false);
// Exact execution-native CPMM: snapshot, F1 byte 181 = 0x0c.
assert.equal(mimirBoundedComponentUnit(unit(5, 83, [0x82])), true);
const f1 = encodeF1Block({ support: [0, 0], bindTag: new Uint8Array(8), wireAge: 0, slotLag: 0, quietBps: 0, timeLag: 0, band: 0, close: 0,
  kinds: [0x82], eligible: true });
assert.equal(f1[181 - 156], 0x0c);
for (const [label, u] of [["prepared kind 2", unit(5, 83, [2])], ["two sources", unit(5, 83, [0x82, 0x82])], ["unknown", unit(5, 83)],
  ["source 6", unit(6, 83, [0x82])], ["tag 82", unit(5, 82, [0x82])], ["mixed", unit(5, 83, [0x82, 5])]] as const)
  assert.equal(mimirBoundedComponentUnit(u), false, label);
assert.equal(mimirBoundedComponentUnit(undefined), false);

// Derivation follows the per-source execution tail, not the requested global mode.
assert.deepEqual(classicFrontierWireKinds({ sourceKinds: [2], executionNativeTail: [{ sourceIndex: 0 }] }), [0x82], "explicit/auto execution");
assert.deepEqual(classicFrontierWireKinds({ sourceKinds: [2], executionNativeTail: [] }), [2], "prepared");
assert.deepEqual(classicFrontierWireKinds({ sourceKinds: [5] }), [5], "quiet");
assert.deepEqual(classicFrontierWireKinds({ sourceKinds: [1, 2], executionNativeTail: [{ sourceIndex: 1 }] }), [1, 0x82]);
console.log("tag65Classifier ok");
