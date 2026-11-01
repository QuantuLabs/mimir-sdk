import assert from "node:assert/strict";
import { MIMIR_DLMM_EDGE_NEIGHBOUR_BINS, mimirV1DlmmEdgeNeighbourSide } from "../src/v1/refresh.js";
import { isMimirWindowRefusal, mimirProgramErrorUserMessage, parseMimirProgramError } from "../src/errors.js";
import { retryOfProgramCode } from "../src/easy/error.js";

// A direct DLMM row adds the canonical neighbour on the edge side when its active bin is within 7 bins of the array edge (70 bins).
assert.equal(MIMIR_DLMM_EDGE_NEIGHBOUR_BINS, 7);
assert.deepEqual([70, 76, 77, 106, 132, 133, 139, 0, -1, -7, -8, -70, -64].map(mimirV1DlmmEdgeNeighbourSide), [-1, -1, 0, 0, 0, 1, 1, -1, 1, 1, 0, -1, -1]);

// Error map: 3, 24 and 46 are window refusals, rebuilt and retried now.
const program = "hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR";
for (const code of [3, 24, 46]) {
  const e = { message: `Program ${program} failed: custom program error: 0x${code.toString(16)}` };
  assert.equal(isMimirWindowRefusal(e, { programId: program }), true);
  assert.equal(retryOfProgramCode(code), "now");
  assert.match(mimirProgramErrorUserMessage(parseMimirProgramError(e, { programId: program })!)!, /Rebuild the refresh/);
}
assert.equal(isMimirWindowRefusal({ message: `Program ${program} failed: custom program error: 0x2` }, { programId: program }), false);
console.log("dlmmEdgeNeighbour ok");
