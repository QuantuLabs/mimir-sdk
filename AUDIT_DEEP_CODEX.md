# Deep Security + Correctness Audit

## 2026-06-19 Codex Deep Audit

### Progress Log

- 2026-06-19 17:42:37 CEST: Started static-only audit of `mimir-sdk`; confirmed target repo and noted pre-existing unrelated report changes in the worktree.
- 2026-06-19 17:45 CEST: Reviewed package surface and README to identify target areas: price/decimal math, source graph parsing, routeable depth, deep refresh, bucket keeper, and RPC/data integrity.
- 2026-06-19 17:50 CEST: Inspected core math helpers and compact sourcing-plan encoding/decoding; identified a likely decoded-field mismatch around `maxSnapshotAgeSlots` that needs caller-impact validation.
- 2026-06-19 17:58 CEST: Inspected mint-oracle pool verification and creation-plan construction; identified that verified pools can retain caller-supplied liquidity/depth floors, pending severity assignment after refresh path review.
- 2026-06-19 18:09 CEST: Confirmed public export reachability for mint-oracle verification/build helpers; also found Meteora verification derives `activeBinArray` but computes visible-depth evidence before using the derived account.

### Findings

1. Severity: High — `src/mintOracle.ts:2387`

   Concrete impact/exploit: `verifyMintOraclePoolsWithRpc` verifies pool graph/vault data over RPC, but then preserves caller-supplied `pool.minLiquidityNative` and `pool.minDepthTo50BpsNative` instead of replacing them with the measured RPC evidence. `buildMintOracleSourceConfigArgs` later prefers those same pool fields over the WeakMap evidence at `src/mintOracle.ts:801` and serializes them into source configs at `src/mintOracle.ts:3041`. An attacker-controlled discovery list can point at a real pool with real vaults, set both floor fields to `1n`, pass verification, and create source configs with effectively disabled liquidity/depth admission floors. That weakens manipulation-cost and routeability assumptions for feeds created from untrusted pool discovery data.

   One-line fix: After RPC verification, overwrite floors with measured evidence, or only accept explicit caller floors when they are more conservative than the measured values.

2. Severity: Med — `src/mintOracle.ts:2364`

   Concrete impact/exploit: Meteora DLMM verification derives the correct `activeBinArray` at `src/mintOracle.ts:2343`, but computes liquidity/depth evidence by passing the original `pool` object into `preciseMintOraclePoolLiquidityEvidence`. If the caller omitted `activeBinArray`, the evidence function takes the non-Meteora/unknown-bin fallback at `src/mintOracle.ts:1800` and uses vault-reserve depth instead of visible active-bin depth. The returned pool is tagged as verified with the derived active bin array, but its floor evidence may be inflated relative to executable DLMM liquidity, so thin or inactive-bin pools can be selected and configured under false depth assumptions.

   One-line fix: Compute Meteora evidence using a normalized pool object that already includes the derived `activeBinArray`, or require the active bin array before evidence calculation.

3. Severity: Low — `src/instructions.ts:3554`

   Concrete impact/exploit: `compactSourcingPlanArgsFromHeader` reconstructs compact create args from a decoded sourcing-plan header, but the header type does not contain all compact-policy fields (`src/types.ts:295`). The helper hardcodes `minCoverageRatioBps`, `maxConfidenceBps`, and a zero `nativeExceptionHash`, and incorrectly copies `maxSnapshotAgeSlots` from `maxSourceActivityAgeSlots`. Tooling that clones or refreshes a plan from an existing header can silently emit a different policy than the original plan, causing unexpected instruction failures or accidentally stricter/looser snapshot-age and native-exception behavior.

   One-line fix: Do not synthesize absent compact-policy fields from `SourcingPlanHeader`; require explicit policy/native-exception inputs or decode them from an account format that actually stores them.

### Ranked Top-Issues Summary

1. High: Verified mint-oracle pools can retain attacker-supplied liquidity/depth floors, allowing source configs with near-zero admission floors despite RPC verification.
2. Med: Meteora DLMM verification can compute evidence before applying the derived active-bin account, inflating usable-depth assumptions when `activeBinArray` is omitted.
3. Low: Compact sourcing-plan reconstruction is not a safe round-trip from `SourcingPlanHeader` and can silently change policy fields.

No Critical finding was confirmed in this static pass. No builds, deployments, commits, kani, or CBMC proofs were run.
