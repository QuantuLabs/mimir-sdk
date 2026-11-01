import assert from "node:assert/strict";
import { decodeOracleRegistryHeader, verifyRegistryAdapterVersionPolicy } from "../src/codec.js";
import { REGISTRY_ADAPTER_VERSION_MASK_BYTES, REGISTRY_OFFSETS, SourceAdapterType, setMimirOrcaV1Creation, sourceAdapterSupportsVersion } from "../src/constants.js";
import { buildTestOracleRegistryHeader } from "../src/fixtures.js";
import { mimirAdmittedRecipe } from "../src/beta/compositeExecution.js";
import { mimirOrcaV1Creation } from "../src/sourceAdapterVersion.js";

// Reads: a registry whose Orca mask enables V1 stays valid, and the Orca V1 recipe arm is admitted (routeable spot, E = 8, K 8/5, 8 roles).
assert.equal(sourceAdapterSupportsVersion(0, 1), true);
verifyRegistryAdapterVersionPolicy(decodeOracleRegistryHeader(buildTestOracleRegistryHeader((data) => {
  data.writeUInt16LE(3, REGISTRY_OFFSETS.adapterVersionMasks + SourceAdapterType.OrcaWhirlpool * REGISTRY_ADAPTER_VERSION_MASK_BYTES);
})));
const arm = (accountsBindingVersion: number) => mimirAdmittedRecipe({ adapterType: 0, adapterVersion: 1, accountsBindingVersion, mode: 0, externalWidth: 8, temporalKind: 0, converterRow: false });
assert.deepEqual([arm(0).bindingWidth, arm(1).bindingWidth, arm(1).tag77Roles, arm(1).bindingVariant], [8, 5, 8, 1]);
assert.throws(() => mimirAdmittedRecipe({ adapterType: 0, adapterVersion: 1, accountsBindingVersion: 1, mode: 2, externalWidth: 9, temporalKind: 0, converterRow: false }),
  /UnsupportedCompositeExecutionRecipe/, "Orca V1 is routeable spot only");

// Creation: off by default, the owner's flag turns it on.
assert.equal(mimirOrcaV1Creation(), false);
setMimirOrcaV1Creation(true);
assert.equal(mimirOrcaV1Creation(), true);
setMimirOrcaV1Creation(false);
console.log("orca v1 ok");
