import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeMimirSampledTemporalModule, mimirSampledClosureFromRing, projectMimirSampledReadiness } from "../src/internal/sampledTemporalCore.js";
import { MimirMixedBoundedWarmingError, getMimirWarmingRecovery } from "../src/liveRefresh.js";

for (const fixture of JSON.parse(readFileSync(new URL("./fixtures/n536/captured_abi.json", import.meta.url), "utf8"))) {
  const module = Uint8Array.from(Buffer.from(fixture.module_hex, "hex")), ring = Uint8Array.from(Buffer.from(fixture.ring_point_only_hex, "hex"));
  const state = decodeMimirSampledTemporalModule(module, mimirSampledClosureFromRing(module, ring));
  const close = BigInt(fixture.closing_record.unix);
  assert.equal(projectMimirSampledReadiness(state, close).status, "ready", fixture.id);
  const lapsed = projectMimirSampledReadiness(state, close + 16n);
  assert.equal(lapsed.status, "history-reset-required", fixture.id);
  const error = new MimirMixedBoundedWarmingError(Uint8Array.of(1), [{ sourceIndex: 0, committedAnchorUnixTs: null, readyAtUnixTs: null, sampled: lapsed }], [], close + 16n);
  assert.equal(getMimirWarmingRecovery(error)?.remainingWarmupSeconds, null);
  assert.equal(error.sources[0]!.sampled!.observationsRemaining, 13);
}
console.log("sampled preparation readiness from captured MTP4/ring ok");
