import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { ORCA_WHIRLPOOLS_CONFIG_MAINNET, RING_OFFSETS } from "../src/constants.js";
import { buildTestSourceObservationRingHeader } from "../src/fixtures.js";
import { createRefreshClassicMixedBoundedSnapshotV1Instruction } from "../src/instructions.js";
import { MimirMixedBoundedNoProofSubsetError, mixedBoundedProvenanceV1, projectMimirMixedBoundedV1,
  selectMimirMixedBoundedProofSubsetV1 } from "../src/internal/mixedBoundedCore.js";
import { ACCEPTED_ORCA_DEPLOYMENT_UNIX, MimirNativeTwapUnavailableError, computeRaydiumCpmmNativeBoundedFingerprint,
  decodeMimirBrowserSourceRingV1, extractRaydiumCpmmNativeBoundedSample, mimirOrcaMarkerQuietInterval } from "../src/internal/nativeMonoRefreshCore.js";
import type { FeedConfigHeader, SourceConfigHeader } from "../src/types.js";

const Q64 = 1n << 64n, q = 1n << 32n;
const POOL = new Uint8Array(32).fill(5);
const GOLDEN_V3 = "304c59e639e9bb2af5f45bca528b94d853f53daf57a636ff54464a49b348cdc5";

// Raydium CPMM ObservationState: disc, initialized@8, index@9, pool@11, 100x40 entries@43, last_update@4043.
function observation(latest: number, entries: readonly (readonly [number, bigint, bigint])[], lastUpdate: bigint): Uint8Array {
  const data = new Uint8Array(4075), view = new DataView(data.buffer);
  data.set(Buffer.from("7aaec5358109a584", "hex")); data[8] = 1; view.setUint16(9, latest, true); data.set(POOL, 11);
  for (const [index, timestamp, cumulative] of entries) {
    const offset = 43 + index * 40;
    view.setBigUint64(offset, timestamp, true);
    view.setBigUint64(offset + 8, cumulative & (Q64 - 1n), true); view.setBigUint64(offset + 16, cumulative >> 64n, true);
    const token1 = (cumulative * 3n) & ((1n << 128n) - 1n);
    view.setBigUint64(offset + 24, token1 & (Q64 - 1n), true); view.setBigUint64(offset + 32, token1 >> 64n, true);
  }
  view.setBigUint64(4043, lastUpdate, true);
  return data;
}
const bounded = (data: Uint8Array, now: bigint, spot = Q64, useToken0Price = true) => extractRaydiumCpmmNativeBoundedSample({
  observationState: data, expectedPoolState: POOL, useToken0Price, numeratorScale: 1n, denominatorScale: 1n, spotPriceX64: spot, currentTimestamp: now });

// Exact rounding: newest eligible start 1001, T=120, D=120*2^32 -> L=Q64, U=floor(Q64*(D+T)/(T*2^32))+1.
{
  const sample = bounded(observation(2, [[0, 1000n, 0n], [1, 1001n, 15n * q], [2, 1121n, 135n * q]], 1121n), 1121n);
  assert.equal(sample.upperX64, Q64 + q + 1n);
  assert.equal(sample.lowerX64, Q64);
  assert.equal(sample.centerX64, Q64 + (q + 1n) / 2n);
  assert.deepEqual([sample.startTimestamp, sample.endTimestamp, sample.startCumulativeX32, sample.endCumulativeX32], [1001n, 1121n, 15n * q, 135n * q]);
}

// Program edge-case vectors (native_cpmm_bounded_edge_cases_fail_closed).
{
  const base = [[0, 1000n, 0n], [1, 1001n, q], [2, 1121n, 121n * q]] as const;
  const ok = (entries: readonly (readonly [number, bigint, bigint])[], latest: number, u: bigint, now: bigint) =>
    bounded(observation(latest, entries, u), now);
  const sample = ok(base, 2, 1121n, 1121n);
  assert.deepEqual([sample.startTimestamp, sample.endTimestamp, sample.startCumulativeX32], [1001n, 1121n, q]);
  assert.equal(ok([[0, 1000n, 0n], [1, 1001n, q], [2, 1120n, 120n * q]], 2, 1120n, 1120n).startTimestamp, 1000n);
  assert.throws(() => ok([[0, 1001n, 0n], [1, 1120n, 119n * q]], 1, 1120n, 1120n), MimirNativeTwapUnavailableError);
  for (const gap of [0n, 2n, 14n]) assert.doesNotThrow(() => ok(base, 2, 1121n + gap, 1121n + gap), `gap ${gap}`);
  assert.throws(() => ok(base, 2, 1136n, 1136n), /InvalidTwapState/);
  assert.doesNotThrow(() => ok(base, 2, 1121n, 1181n));
  assert.throws(() => ok(base, 2, 1121n, 1182n), (error: unknown) => error instanceof MimirNativeTwapUnavailableError &&
    error.adapter === "raydium-cpmm" && error.reason === "stale-oracle");
  assert.throws(() => ok(base, 2, 1121n, 1120n));
  assert.throws(() => ok(base, 2, 1121n, -1n));
  assert.throws(() => ok(base, 2, 0n, 1121n));
  assert.throws(() => ok([[0, 1000n, 0n]], 0, 1000n, 1000n));
  assert.equal(ok([[0, 1000n, 0n], [1, 1200n, 200n * q]], 1, 1200n, 1200n).startTimestamp, 1000n);
  assert.throws(() => ok([[0, 1000n, 0n], [2, 1001n, q], [3, 1121n, 121n * q]], 3, 1121n, 1121n), "internal hole");
  assert.throws(() => ok([[0, 1000n, 0n], [1, 1002n, q], [2, 1001n, q], [3, 1121n, 121n * q]], 3, 1121n, 1121n));
  assert.doesNotThrow(() => ok([[99, 1000n, 0n], [0, 1001n, q], [1, 1121n, 121n * q]], 1, 1121n, 1121n));
  assert.throws(() => ok([[0, 1000n, 0n], [1, 1001n, q], [2, 1121n, 121n * q], [3, 900n, 0n]], 2, 1121n, 1121n));
  assert.throws(() => ok([[0, 1000n, 0n], [1, 1001n, q], [2, 1121n, 121n * q], [3, 1122n, 0n]], 2, 1121n, 1121n), "future entry");
  const dirty = observation(2, base, 1121n); dirty[43 + 50 * 40 + 8] = 1;
  assert.throws(() => bounded(dirty, 1121n), /InvalidTwapState/, "zero-timestamp entry must be all zero");
  const wrapped = ok([[0, 1000n, (1n << 128n) - q], [1, 1001n, 0n], [2, 1121n, 120n * q]], 2, 1121n, 1121n);
  assert.deepEqual([wrapped.lowerX64, wrapped.upperX64], [sample.lowerX64, sample.upperX64]);
  const far = (1n << 32n) + 1n;
  assert.throws(() => ok([[0, 1n, 0n], [1, 2n, q], [2, far, q * 2n]], 2, far, far));
  assert.throws(() => ok([[0, 1n, 0n], [1, 3n, q], [2, 4n, 2n * q], [3, far, 3n * q]], 3, far, far), MimirNativeTwapUnavailableError);
  assert.throws(() => ok([[0, 1000n, 0n], [1, 1001n, q], [2, 1121n, q]], 2, 1121n, 1121n));
  const independent = ok([[0, 1000n, 5n * q], [1, 1001n, q], [2, 1121n, 121n * q]], 2, 1121n, 1121n);
  assert.deepEqual(independent, sample, "predecessor cumulative does not affect the sample");
  assert.deepEqual(computeRaydiumCpmmNativeBoundedFingerprint(POOL, independent), computeRaydiumCpmmNativeBoundedFingerprint(POOL, sample));
  const data = observation(2, base, 1121n);
  const low = bounded(data, 1121n, Q64 / 2n);
  assert.deepEqual([low.lowerX64, low.upperX64, low.centerX64], [Q64 / 2n, sample.upperX64, sample.centerX64]);
  const high = bounded(data, 1121n, 3n * Q64);
  assert.deepEqual([high.lowerX64, high.upperX64], [sample.lowerX64, 3n * Q64]);
  assert.throws(() => bounded(data, 1121n, 0n));
  assert.deepEqual(bounded(data, 1121n, Q64, false), bounded(observation(2, base.map(([i, t, c]) => [i, t, (c * 3n)] as const), 1121n), 1121n));
}

// Constant-price history with Raydium's in-place newest entry: newest eligible start 1030, end 1150.
{
  const entries: [number, bigint, bigint][] = [];
  let index = 0, created = 1000n, cumulative = 0n;
  entries.push([0, 1000n, 0n]);
  for (let now = 1001n; now <= 1150n; now++) {
    cumulative += q;
    if (now - created < 15n) entries[entries.length - 1] = [index, created, cumulative];
    else { index++; created = now; entries.push([index, now, cumulative]); }
  }
  const sample = bounded(observation(index, entries, 1150n), 1150n);
  assert.deepEqual([sample.startTimestamp, sample.endTimestamp], [1030n, 1150n]);
  assert.equal(sample.startCumulativeX32, 44n * q, "start entry carries its last in-place cumulative");
}

// V3 fingerprint preimage: domain || oracle || start || end || C_j || C_u || L || U.
{
  const oracle = new Uint8Array(32).fill(31);
  const sample = { startTimestamp: 1000n, endTimestamp: 1120n, startCumulativeX32: 10n, endCumulativeX32: 20n,
    lowerX64: 24n * Q64, upperX64: 26n * Q64, centerX64: 0n };
  const u64 = (v: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(v); return b; };
  const u128 = (v: bigint) => Buffer.concat([u64(v & (Q64 - 1n)), u64(v >> 64n)]);
  const expected = createHash("sha256").update(Buffer.concat([Buffer.from("MIMIR_RAYDIUM_CPMM_NATIVE_RING_V3"), oracle,
    u64(1000n), u64(1120n), u128(10n), u128(20n), u128(24n * Q64), u128(26n * Q64)])).digest();
  const v2 = createHash("sha256").update(Buffer.concat([Buffer.from("MIMIR_RAYDIUM_CPMM_NATIVE_RING_V2"), oracle,
    u64(1000n), u64(1120n), u128(10n), u128(20n), u128(24n * Q64), u128(26n * Q64)])).digest();
  assert.notDeepEqual(expected, v2);
  assert.equal(expected.toString("hex"), GOLDEN_V3);
  for (const mutated of [{ startTimestamp: 1001n }, { endTimestamp: 1121n }, { startCumulativeX32: 11n }, { endCumulativeX32: 21n },
    { lowerX64: 24n * Q64 + 1n }, { upperX64: 26n * Q64 - 1n }]) {
    assert.notDeepEqual(computeRaydiumCpmmNativeBoundedFingerprint(oracle, { ...sample, ...mutated }), new Uint8Array(expected));
  }
  assert.deepEqual(Buffer.from(computeRaydiumCpmmNativeBoundedFingerprint(oracle, sample)), expected);
  assert.deepEqual(computeRaydiumCpmmNativeBoundedFingerprint(oracle, { ...sample, centerX64: 99n }), new Uint8Array(expected));
}

// Window boundaries: start span 119 rejects, 120 and 600 accept, 601 rejects.
{
  for (const [span, accepted] of [[119n, false], [120n, true], [600n, true], [601n, false]] as const) {
    const end = 10_000n, run = () => bounded(observation(1, [[0, end - span, 0n], [1, end, span * q]], end), end);
    if (accepted) assert.equal(run().startTimestamp, end - span, `span ${span}`);
    else assert.throws(run, MimirNativeTwapUnavailableError, `span ${span}`);
  }
  // Sparse ring: an hours-old entry, nothing in [end-600, end-120].
  assert.throws(() => bounded(observation(2, [[0, 1000n, 0n], [1, 20_000n, q], [2, 20_100n, 101n * q]], 20_100n), 20_100n),
    MimirNativeTwapUnavailableError);
  // N1132 sample-2 newest eligible spans: four within 600 s, SD and NPC not ready.
  for (const [asset, span, accepted] of [["USELESS", 199n, true], ["SD", 1312n, false], ["CYBERLEEK", 388n, true],
    ["GO", 136n, true], ["IDLE", 449n, true], ["NPC", 886n, false]] as const) {
    const end = 50_000n, run = () => bounded(observation(2, [[0, end - span - 30n, 0n], [1, end - span, 30n * q],
      [2, end, (span + 30n) * q]], end), end);
    if (accepted) assert.equal(run().startTimestamp, end - span, asset);
    else assert.throws(run, MimirNativeTwapUnavailableError, asset);
  }
}

// Variable-price exactness: Q32-floored per-second prices integrate to D; L <= true TWAP <= U.
{
  let seed = 7n;
  const next = () => (seed = (seed * 6364136223846793005n + 1442695040888963407n) & (Q64 - 1n));
  const entries: [number, bigint, bigint][] = [[0, 1000n, 0n]];
  let truthNum = 0n, cumulative = 0n, index = 0;
  for (let t = 1001n; t <= 1300n; t++) {
    const real = Q64 / 2n + (next() % Q64);
    cumulative += real >> 32n;
    if (t > 1180n) truthNum += real;
    if ((t - 1000n) % 30n === 0n) entries.push([++index, t, cumulative]);
  }
  const sample = bounded(observation(index, entries, 1300n), 1300n, 1n);
  assert.equal(sample.startTimestamp, 1180n);
  assert.ok(sample.lowerX64 === 1n, "spot below widens lower");
  const native = bounded(observation(index, entries, 1300n), 1300n, 1n << 127n);
  assert.ok(native.upperX64 === 1n << 127n, "spot above widens upper");
  const exact = bounded(observation(index, entries, 1300n), 1300n, Q64);
  const truth = truthNum / 120n;
  assert.ok(exact.lowerX64 <= truth && truth <= exact.upperX64, "L <= truth <= U");
  assert.equal(sample.centerX64, native.centerX64, "center independent of spot");
}

// NATIVE_BOUNDED ring flag: valid only with READY|AUTH on CPMM.
{
  const ring = (adapterType: number, flags: number) => {
    const data = new Uint8Array(544); data.set(buildTestSourceObservationRingHeader());
    const view = new DataView(data.buffer); view.setUint16(10, 544, true); view.setUint16(RING_OFFSETS.ringVersion, 1, true);
    data[RING_OFFSETS.adapterType] = adapterType; data[RING_OFFSETS.observationKind] = 0;
    view.setUint16(RING_OFFSETS.sampleCount, 1, true); view.setUint16(RING_OFFSETS.capacity, 300, true);
    view.setUint16(RING_OFFSETS.head, 0, true); view.setUint16(RING_OFFSETS.minSlotGap, 1, true);
    view.setBigUint64(RING_OFFSETS.oldestSlot, 100n, true); view.setBigUint64(RING_OFFSETS.newestSlot, 100n, true);
    view.setBigUint64(RING_OFFSETS.lastActivitySlot, 100n, true); view.setBigUint64(RING_OFFSETS.cumulativeSlotDelta, 0n, true);
    data.fill(0, RING_OFFSETS.cumulativePriceX64, RING_OFFSETS.cumulativePriceX64 + 16);
    data[369] = flags; view.setBigUint64(448, 100n, true);
    for (const offset of [464, 480, 496, 512, 528]) view.setBigUint64(offset, 1n, true);
    return data;
  };
  assert.equal(decodeMimirBrowserSourceRingV1(ring(2, 3)).windowFlags, 3);
  assert.equal(decodeMimirBrowserSourceRingV1(ring(2, 7)).windowFlags, 7);
  for (const [adapter, flags] of [[2, 5], [1, 7], [3, 7], [0, 7], [2, 15]]) {
    assert.throws(() => decodeMimirBrowserSourceRingV1(ring(adapter!, flags!)), /InvalidSourceRing/, `${adapter}/${flags}`);
  }
}

// O2 clamp: start = max(M+1, D+1); ready at start+120.
{
  const pool = (marker: bigint) => {
    const data = new Uint8Array(653); data.set(Buffer.from("3f95d10ce1806309", "hex")); data.set(ORCA_WHIRLPOOLS_CONFIG_MAINNET.toBytes(), 8);
    new DataView(data.buffer).setBigUint64(261, marker, true); return data;
  };
  const config = ORCA_WHIRLPOOLS_CONFIG_MAINNET.toBytes();
  const at = (marker: bigint, now: bigint, d: bigint) => mimirOrcaMarkerQuietInterval(pool(marker), config, now, d);
  assert.equal(at(1000n, 1120n, 0n).ready, false);
  assert.deepEqual([at(999n, 1120n, 0n).startUnixTs, at(999n, 1120n, 0n).ready], [1000n, true]);
  assert.throws(() => at(0n, 1120n, 0n));
  assert.equal(at(1120n, 1120n, 0n).ready, false); assert.equal(at(1121n, 1120n, 0n).ready, false);
  const D = ACCEPTED_ORCA_DEPLOYMENT_UNIX;
  assert.equal(at(D - 500n, D + 120n, D).ready, false, "M<D, now=D+120 rejects");
  assert.deepEqual([at(D - 500n, D + 121n, D).startUnixTs, at(D - 500n, D + 121n, D).ready, at(D - 500n, D + 121n, D).readyAtUnixTs],
    [D + 1n, true, D + 121n]);
  assert.equal(mimirOrcaMarkerQuietInterval(pool(D - 500n), config, D + 120n).ready, false);
  assert.equal(mimirOrcaMarkerQuietInterval(pool(D - 500n), config, D + 121n).ready, true);
  const badConfig = pool(999n); badConfig[8] ^= 1;
  assert.throws(() => mimirOrcaMarkerQuietInterval(badConfig, config, 2000n, 0n));
  assert.throws(() => mimirOrcaMarkerQuietInterval(pool(999n).subarray(0, 652), config, 2000n, 0n));
}

// Kind 7 + kind 2 V2 in the mixed projection and provenance.
{
  const key = (value: number) => new PublicKey(new Uint8Array(32).fill(value));
  const orca = new PublicKey("whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc");
  const orcaData = new PublicKey("CtXfPzz36dH5Ws4UYKZvrQ1Xqzn42ecDW6y8NKuiN8nD");
  const loader = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
  const now = ACCEPTED_ORCA_DEPLOYMENT_UNIX + 100_000n, slot = 500n;
  const whirlpoolKey = key(70);
  const whirlpool = (marker: bigint) => {
    const data = new Uint8Array(653); data.set(Buffer.from("3f95d10ce1806309", "hex")); data.set(ORCA_WHIRLPOOLS_CONFIG_MAINNET.toBytes(), 8);
    new DataView(data.buffer).setBigUint64(261, marker, true); return data;
  };
  const programShell = { address: orca, owner: loader, executable: true,
    data: Uint8Array.from([2, 0, 0, 0, ...orcaData.toBytes()]) };
  const programDataShell = (deploymentSlot: bigint) => {
    const data = new Uint8Array(45); data[0] = 3; new DataView(data.buffer).setBigUint64(4, deploymentSlot, true);
    return { address: orcaData, owner: loader, executable: false, data };
  };
  const feed = { maxConfidenceBps: 10000, maxDispersionBps: 10000, maxSourceActivityAgeSlots: 150,
    maxSnapshotAgeSlots: 150, minSourceCount: 3, minVenueCount: 3, minCorrelationGroupCount: 3 } as FeedConfigHeader;
  const plan = { planHash: key(1).toBytes(), maxSourceActivityAgeSlots: 150, maxDispersionBps: 10000,
    minSources: 3, minVenues: 3, minCorrelationGroups: 3 } as any;
  const oracle = key(21).toBytes();
  const cpmmProof = { kind: 2 as const, oraclePubkey: oracle, oldTimestamp: now - 200n, newTimestamp: now - 10n,
    selectedOldCumulative: 5n, selectedNewCumulative: 9n, lowerX64: 99n, upperX64: 103n };
  const cpmmHash = computeRaydiumCpmmNativeBoundedFingerprint(oracle, { startTimestamp: cpmmProof.oldTimestamp,
    endTimestamp: cpmmProof.newTimestamp, startCumulativeX32: 5n, endCumulativeX32: 9n, lowerX64: 99n, upperX64: 103n, centerX64: 0n });
  const row = (sourceIndex: number, adapterType: number, flags: number, proof: any, extra: Partial<SourceConfigHeader> = {}, hash = key(40).toBytes()) => ({
    sourceConfig: key(10 + sourceIndex), proof,
    config: { sourceIndex, adapterType, adapterVersion: 0, maxSourceWeightBps: 10000, routeCorrelationGroup: sourceIndex,
      venueGroup: sourceIndex, sourceConfigRevision: 1n, sourceSetRevision: 1n, ...extra } as SourceConfigHeader,
    ring: { sourceIndex, newestSlot: slot, completedEndSlot: slot, completedActivitySlot: 0n, windowFlags: flags,
      lastPriceX64: 101n, completedPriceX64: 101n, sourceWeightBps: 10000, routeCorrelationGroup: sourceIndex,
      sourceConfigRevision: 1n, sourceSetRevision: 1n, selectedPlanHash: plan.planHash, lastObservationHash: hash,
      completedMaxConfidenceBps: 0, completedMinEconLossFloorNative: 1n, completedMinCapitalRequiredFloorNative: 2n } as any });
  const quiet = (marker = now - 1000n, pd = programDataShell(440170207n), owner = orca) => ({
    module: { address: whirlpoolKey, owner, executable: false, data: whirlpool(marker) }, sourceProgram: programShell, sourceProgramData: pd });
  const sources = (q7 = quiet(), proof7: any = { kind: 7 }) => [
    { ...row(0, 0, 1, proof7, { programId: orca.toBytes(), poolOrMarket: whirlpoolKey.toBytes() }), quiet: q7 },
    row(1, 2, 7, cpmmProof, {}, cpmmHash), row(2, 1, 1, { kind: 0 })];
  const input = { feed, plan, programId: key(99), clock: { slot, unixTs: now }, maxObservationAgeSlots: 150, sources: sources() };
  const result = projectMimirMixedBoundedV1(input);
  assert.equal(result.qualifiedMask, 3n);
  assert.deepEqual(result.supports.map(row => [row.kind, row.startUnixTs, row.endUnixTs]),
    [[7, now - 999n, now], [2, now - 200n, now - 10n]]);
  assert.deepEqual([result.lowerX64, result.upperX64], [99n, 103n], "kind-2 V2 committed bounds are used");
  assert.throws(() => projectMimirMixedBoundedV1({ ...input, sources: sources(quiet(now - 100n)) }), /MixedBoundedWarming/);
  assert.throws(() => projectMimirMixedBoundedV1({ ...input, sources: sources(quiet(undefined, programDataShell(440170208n))) }));
  assert.throws(() => projectMimirMixedBoundedV1({ ...input, sources: sources(quiet(undefined, undefined, key(5))) }));
  assert.throws(() => projectMimirMixedBoundedV1({ ...input, sources: sources(quiet(), { kind: 8 }) }));
  const scalarRing = sources(); scalarRing[1] = { ...scalarRing[1]!, ring: { ...scalarRing[1]!.ring, windowFlags: 3 } };
  assert.throws(() => projectMimirMixedBoundedV1({ ...input, sources: scalarRing }), "V1 flags refused for kind 2");
  const tampered = sources(); tampered[1] = { ...tampered[1]!, proof: { ...cpmmProof, upperX64: 104n } };
  assert.throws(() => projectMimirMixedBoundedV1({ ...input, sources: tampered }), /InvalidMixedNativeOpening/);

  const ix = createRefreshClassicMixedBoundedSnapshotV1Instruction({ snapshot: key(3), feedConfig: key(4), registry: key(5), sourcingPlan: key(6),
    sources: [{ sourceConfig: key(10), sourceRing: key(20), quiet: { temporalModule: whirlpoolKey, sourceProgram: orca, sourceProgramData: orcaData } },
      { sourceConfig: key(11), sourceRing: key(21) }, { sourceConfig: key(12), sourceRing: key(22) }],
    refresh: { feedId: key(1).toBytes(), maxObservationAgeSlots: 150, expectedPrevSnapshotRevision: 1n, expectedNewSnapshotRevision: 2n,
      sourceCount: 3, expectedSourceSetRevision: 1n, expectedPlanHash: key(2).toBytes(), proofs: [{ kind: 7 }, cpmmProof, { kind: 0 }] } });
  assert.equal(ix.keys.length, 5 + 6 + 3);
  assert.ok(ix.keys.slice(11).every(meta => !meta.isWritable && !meta.isSigner));
  assert.ok(ix.keys[11]!.pubkey.equals(whirlpoolKey));
  const snapshot = new Uint8Array(512).fill(1), rows = [0, 1, 2].map(i => ({ config: new Uint8Array(384).fill(i), ring: new Uint8Array(544).fill(i + 3) }));
  const pool = whirlpool(now - 1000n), length = Buffer.alloc(4); length.writeUInt32LE(ix.data.length);
  const expected = createHash("sha256").update(Buffer.concat([Buffer.from("MIMIR_MIXED_BOUNDED_PROOF_V1"), length, ix.data,
    Buffer.from([ix.keys.length]), ...ix.keys.map(meta => meta.pubkey.toBuffer()), snapshot,
    ...rows.flatMap(r => [Buffer.from(r.config), Buffer.from(r.ring)]), Buffer.from([0x8d, 0x02, 0, 0]), pool])).digest();
  assert.deepEqual(Buffer.from(mixedBoundedProvenanceV1(ix, snapshot, rows, [pool])), expected);
  assert.throws(() => mixedBoundedProvenanceV1(ix, snapshot, rows, [pool.subarray(0, 652)]));
  assert.throws(() => mixedBoundedProvenanceV1(ix, snapshot, rows, []));

  const cpmm = (sourceIndex: number, start: bigint, end: bigint) => {
    const proof = { ...cpmmProof, oraclePubkey: key(30 + sourceIndex).toBytes(), oldTimestamp: start, newTimestamp: end };
    return row(sourceIndex, 2, 7, proof, {}, computeRaydiumCpmmNativeBoundedFingerprint(proof.oraclePubkey, { startTimestamp: start,
      endTimestamp: end, startCumulativeX32: 5n, endCumulativeX32: 9n, lowerX64: 99n, upperX64: 103n, centerX64: 0n }));
  };
  const mixed = (a: [bigint, bigint], b: [bigint, bigint], q7 = quiet()) => ({ ...input,
    sources: [cpmm(0, ...a), cpmm(1, ...b), { ...row(2, 0, 1, { kind: 7 }, { programId: orca.toBytes(), poolOrMarket: whirlpoolKey.toBytes() }), quiet: q7 }] });
  for (const [span, accepted] of [[119n, false], [120n, true], [600n, true], [601n, false]] as const) {
    const run = () => projectMimirMixedBoundedV1(mixed([now - 5n - span, now - 5n], [now - 5n - span, now - 5n]));
    if (accepted) assert.doesNotThrow(run, `opening span ${span}`); else assert.throws(run, /InvalidMixedFullSupport/, `opening span ${span}`);
  }
  const c03 = mixed([now - 280n, now - 9n], [now - 125n, now - 5n]);
  assert.throws(() => projectMimirMixedBoundedV1(c03), /MixedBoundedCommonSupportTooShort/);
  const chosen = selectMimirMixedBoundedProofSubsetV1(c03);
  assert.deepEqual(chosen.proofs.map(proof => proof.kind), [2, 0, 7], "C03 demotes only the short-support source to spot");
  assert.deepEqual([chosen.projection.qualifiedWeightBps, chosen.projection.commonSupport.endUnixTs - chosen.projection.commonSupport.startUnixTs,
    chosen.projection.selectedSourceIndices], [6667, 271n, [0, 1, 2]]);
  const overlap = selectMimirMixedBoundedProofSubsetV1(mixed([now - 200n, now - 10n], [now - 200n, now - 10n]));
  assert.deepEqual([overlap.proofs.map(proof => proof.kind), overlap.projection.qualifiedWeightBps], [[2, 2, 7], 10000]);
  assert.throws(() => selectMimirMixedBoundedProofSubsetV1(mixed([now - 280n, now - 9n], [now - 125n, now - 5n], quiet(now - 100n))),
    (error: unknown) => error instanceof MimirMixedBoundedNoProofSubsetError && error.code === "MimirMixedBoundedNoProofSubset" &&
      error.causes.includes("MixedBoundedCommonSupportTooShort"));
}

console.log("r2 parity tests passed");
