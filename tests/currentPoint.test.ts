import assert from "node:assert/strict";
import * as api from "../src/internal/currentPointCore.js";
import { runCurrentPointVectorParity } from "./currentPointVectors.mjs";

const checks = runCurrentPointVectorParity(api, new URL("./fixtures/currentPointAbiVectors.json", import.meta.url).pathname);
assert.equal(checks, 27);
const ctx = new Uint8Array(32).fill(1), cfg = new Uint8Array(32).fill(2), plan = new Uint8Array(32).fill(3);
const rec = (slot: bigint, price: bigint) => ({ slot, unixTs: 1000n + slot, priceX64: price, fingerprint: new Uint8Array(32).fill(4) });
const opts = { sourceConfig: cfg, planHash: plan, sourceDepthFloor: 5n, sourceMinLiquidity: 1n };
const a = api.applyMimirCurrentPointObservation(null, { record: rec(10n, 7n), observedDepthNative: 10n, observedLiquidityNative: 1n }, ctx, opts);
assert.equal(a.action, "INITIALIZE"); assert.equal(a.state.sequence, 1n);
assert.equal(api.applyMimirCurrentPointObservation(a.state, { record: rec(10n, 7n), observedDepthNative: 10n, observedLiquidityNative: 1n }, ctx, opts).action, "NOOP");
const b = api.applyMimirCurrentPointObservation(a.state, { record: rec(10n, 8n), observedDepthNative: 10n, observedLiquidityNative: 1n }, ctx, opts);
assert.equal(b.action, "ADVANCE"); assert.equal(b.state.sequence, 2n);
const c = api.applyMimirCurrentPointObservation(b.state, { record: rec(11n, 8n), observedDepthNative: 10n, observedLiquidityNative: 1n }, new Uint8Array(32).fill(9), opts);
assert.equal(c.action, "CONTEXT_RESET"); assert.equal(c.state.sequence, 1n);
assert.throws(() => api.applyMimirCurrentPointObservation(null, { record: rec(10n, 7n), observedDepthNative: 4n, observedLiquidityNative: 1n }, ctx, opts));
assert.throws(() => api.mimirTemporalModeFromSourceFlags(1, 2, 0));
assert.throws(() => api.mimirTemporalModeFromSourceFlags(2, 4, 0));
assert.equal(api.mimirTemporalModeFromSourceFlags(1, 6, 1), "current-point");
for (const [f, pos, shared, min] of [[0n, 0n, 0n, null], [9n, 0n, 2n, null], [10n, 1n, 2n, 1n], [10_000_000n, 1_000_000n, 2_500_000n, 1_000_000n],
  [4_000_000_000n, 250_000_000n, 1_000_000_000n, 1_000_000n]] as const) {
  const caps = api.mimirCurrentPointCaps({ floorNative: f, quoteDecimals: 6 });
  assert.deepEqual([caps.positionUsdc6, caps.sharedUsdc6, caps.newMarketMinimumUsdc6], [pos, shared, min]);
}
assert.equal(api.mimirCurrentPointCaps({ floorNative: 1_000_000_000n, quoteDecimals: 9, quoteToUsdcLowerX64: 150n << 64n }).floorUsdc6, 150_000_000n);
assert.throws(() => api.mimirCurrentPointCaps({ floorNative: 1n, quoteDecimals: 9 }));
assert.equal(api.mimirCurrentPointFloorBudget([9n, 3n, 7n]), 3n);
console.log(`current point: ${checks} vector checks`);
