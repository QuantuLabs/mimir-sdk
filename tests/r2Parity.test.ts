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

const MASK = (1n << 128n) - 1n;
const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;
// Reference envelope (scales 1): L = floor(D*2^32/T), U = ceil((D+T-14)*2^32/(T-14)).
const envelope = (d: bigint, span: bigint) => {
  const lower = (d << 32n) / span, upper = ceilDiv((d + span - 14n) << 32n, span - 14n);
  return { lower, upper, center: lower + (upper - lower) / 2n };
};
// Raydium in-place simulator: per-second Q64 prices, swaps at the given seconds, new entry when t - created >= 15.
function simulate(start: bigint, prices: (t: bigint) => bigint, swaps: readonly bigint[]) {
  const all: [bigint, bigint][] = [[start, 0n]], lastWrite = new Map<bigint, bigint>([[start, start]]);
  let cumulative = 0n, last = start, created = start;
  for (const t of swaps) {
    for (let u = last + 1n; u <= t; u++) cumulative = (cumulative + (prices(u) >> 32n)) & MASK;
    if (t - created < 15n) all[all.length - 1] = [created, cumulative];
    else { created = t; all.push([t, cumulative]); }
    lastWrite.set(created, t); last = t;
  }
  const kept = all.slice(-100), first = all.length - kept.length;
  const entries = kept.map(([t, c], i) => [(first + i) % 100, t, c] as [number, bigint, bigint]);
  const index = entries[entries.length - 1]![0];
  return { data: observation(index, entries, last), entries, lastWrite, last, index };
}

// In-place endpoint matrix, constant price Q64: selected delta 0, 7, 14; T = 200.
for (const delta of [0n, 7n, 14n]) {
  const end = 10_000n, start = end - 200n, d = (200n - delta) * q;
  const sample = bounded(observation(1, [[0, start, 5n * q], [1, end, 5n * q + d]], end), end);
  const ref = envelope(d, 200n);
  assert.deepEqual([sample.lowerX64, sample.upperX64, sample.centerX64], [ref.lower, ref.upper, ref.center], `delta ${delta}`);
  assert.deepEqual([sample.startTimestamp, sample.effectiveStartTimestamp, sample.endTimestamp], [start, start + 14n, end]);
  assert.ok(sample.lowerX64 <= Q64 && Q64 <= sample.upperX64, `delta ${delta} encloses truth`);
  if (delta === 0n) assert.equal(sample.lowerX64, Q64, "delta 0 reaches the lower endpoint");
  if (delta === 14n) assert.equal(sample.upperX64, Q64 + q, "delta 14 reaches the upper endpoint; exact division, no +1");
  if (delta === 0n) assert.equal(sample.upperX64, ((d + 186n) << 32n) / 186n + 1n, "non-divisible upper rounds up once");
}

// Raw span boundaries: 133 rejects, 134 accepts (effective 120), 1800 accepts (effective 1786), 1801 rejects.
for (const [span, accepted] of [[133n, false], [134n, true], [1800n, true], [1801n, false]] as const) {
  const end = 10_000n, run = () => bounded(observation(1, [[0, end - span, 0n], [1, end, span * q]], end), end);
  if (accepted) {
    const sample = run();
    assert.equal(sample.endTimestamp - sample.effectiveStartTimestamp!, span - 14n, `span ${span}`);
  } else assert.throws(run, MimirNativeTwapUnavailableError, `span ${span}`);
}

// Bounded sparse history: hours-old entries only, nothing in [e-1800, e-134].
assert.throws(() => bounded(observation(2, [[0, 1000n, 0n], [1, 20_000n, q], [2, 20_100n, 101n * q]], 20_100n), 20_100n),
  MimirNativeTwapUnavailableError);

// Ring invariants and freshness.
{
  const base = [[0, 1000n, 0n], [1, 1001n, q], [2, 1150n, 150n * q]] as const;
  const ok = (entries: readonly (readonly [number, bigint, bigint])[], latest: number, u: bigint, now: bigint) =>
    bounded(observation(latest, entries, u), now);
  for (let gap = 0n; gap <= 14n; gap++) assert.doesNotThrow(() => ok(base, 2, 1150n + gap, 1150n + gap), `latest lag ${gap}`);
  assert.throws(() => ok(base, 2, 1165n, 1165n), /InvalidTwapState/);
  assert.doesNotThrow(() => ok(base, 2, 1150n, 1210n));
  assert.throws(() => ok(base, 2, 1150n, 1211n), (error: unknown) => error instanceof MimirNativeTwapUnavailableError &&
    error.adapter === "raydium-cpmm" && error.reason === "stale-oracle");
  assert.throws(() => ok(base, 2, 1150n, 1149n));
  assert.throws(() => ok(base, 2, 1150n, -1n));
  assert.throws(() => ok(base, 2, 0n, 1150n));
  assert.throws(() => ok([[0, 1000n, 0n]], 0, 1000n, 1000n));
  assert.throws(() => ok([[0, 1000n, 0n], [2, 1001n, q], [3, 1150n, 150n * q]], 3, 1150n, 1150n), "internal hole");
  assert.throws(() => ok([[0, 1000n, 0n], [1, 1002n, q], [2, 1001n, q], [3, 1150n, 150n * q]], 3, 1150n, 1150n));
  assert.doesNotThrow(() => ok([[99, 1000n, 0n], [0, 1001n, q], [1, 1150n, 150n * q]], 1, 1150n, 1150n));
  assert.throws(() => ok([[0, 1000n, 0n], [1, 1001n, q], [2, 1150n, 150n * q], [3, 1151n, 0n]], 2, 1150n, 1150n), "future entry");
  const dirty = observation(2, base, 1150n); dirty[43 + 50 * 40 + 8] = 1;
  assert.throws(() => bounded(dirty, 1150n), /InvalidTwapState/, "zero-timestamp entry must be all zero");
  const plain = ok([[0, 1001n, 0n], [1, 1150n, 149n * q]], 1, 1150n, 1150n);
  const wrapped = ok([[0, 1001n, MASK - q + 1n], [1, 1150n, 148n * q]], 1, 1150n, 1150n);
  assert.deepEqual([wrapped.lowerX64, wrapped.upperX64], [plain.lowerX64, plain.upperX64], "u128 cumulative wrap");
  assert.throws(() => ok([[0, 1000n, q], [1, 1001n, q], [2, 1150n, q]], 2, 1150n, 1150n), /InvalidTwapState/, "zero delta on any candidate fails");
  assert.throws(() => ok([[0, 1001n, 0n], [1, 1150n, MASK]], 1, 1150n, 1150n), /ArithmeticOverflow/);
  assert.throws(() => bounded(observation(2, base, 1150n), 1150n, 0n));
  assert.deepEqual(bounded(observation(2, base, 1150n), 1150n, Q64, false),
    bounded(observation(2, base.map(([i, t, c]) => [i, t, c * 3n] as const), 1150n), 1150n));
}

// Selection objective: minimum exact R/M over all candidates, matched against a brute-force reference.
{
  const end = 20_000n;
  const prices = (t: bigint) => (t > end - 300n ? 2n * Q64 : Q64);
  const swaps: bigint[] = []; for (let t = end - 1795n; t <= end; t += 15n) swaps.push(t);
  const { data, entries, last } = simulate(end - 1800n, prices, swaps);
  const pick = (spot: bigint) => {
    let best: { start: bigint; r: bigint; h: bigint; m: bigint } | null = null;
    const ce = entries[entries.length - 1]![2];
    for (const [, t, c] of entries.slice(0, -1)) {
      const span = last - t; if (span < 134n || span > 1800n) continue;
      const { lower, upper, center } = envelope((ce - c) & MASK, span);
      const h = upper - center > center - lower ? upper - center : center - lower;
      const gap = spot > center ? spot - center : center - spot, r = gap > h ? gap : h;
      if (!best || r * best.m < best.r * center || (r * best.m === best.r * center && h * best.m <= best.h * center)) best = { start: t, r, h, m: center };
    }
    return best!.start;
  };
  const starts = new Set<bigint>();
  for (const spot of [Q64, 3n * Q64 / 2n, 2n * Q64, 5n * Q64 / 4n]) {
    const sample = bounded(data, last, spot);
    assert.equal(sample.startTimestamp, pick(spot), `spot ${spot}`);
    starts.add(sample.startTimestamp);
  }
  assert.ok(starts.size >= 2, "different spots select different windows");
  assert.equal(bounded(data, last, 2n * Q64).endTimestamp - bounded(data, last, 2n * Q64).startTimestamp < 400n, true, "spot at new price selects a short window");
}

// Busy and stable cadences: variable prices before/during/after in-place writes; truth over [tau_s, e] is enclosed.
for (const step of [1n, 15n, 16n]) {
  let seed = 7n + step;
  const table = new Map<bigint, bigint>();
  const prices = (t: bigint) => { if (!table.has(t)) { seed = (seed * 6364136223846793005n + 1442695040888963407n) & (Q64 - 1n); table.set(t, Q64 / 2n + seed); } return table.get(t)!; };
  const swaps: bigint[] = []; for (let t = 1001n; t <= 2500n; t += step) swaps.push(t);
  const { data, entries, lastWrite, last } = simulate(1000n, prices, swaps);
  const sample = bounded(data, last, prices(last));
  const tau = lastWrite.get(sample.startTimestamp)!;
  assert.ok(tau - sample.startTimestamp <= 14n && last - sample.startTimestamp <= 1800n && last - sample.startTimestamp >= 134n);
  let sum = 0n; for (let u = tau + 1n; u <= last; u++) sum += prices(u);
  const truth = sum / (last - tau);
  assert.ok(sample.lowerX64 <= truth && truth <= sample.upperX64, `step ${step}: L <= truth <= U`);
}

// Spot widening: below, inside, above; raw bounds and center unchanged, final bounds widen.
{
  const data = observation(1, [[0, 9_800n, 0n], [1, 10_000n, 200n * q]], 10_000n);
  const inside = bounded(data, 10_000n, Q64 + 1n), low = bounded(data, 10_000n, 1n), high = bounded(data, 10_000n, 1n << 127n);
  for (const s of [low, high]) assert.deepEqual([s.lowerX64, s.upperX64, s.centerX64], [inside.lowerX64, inside.upperX64, inside.centerX64]);
  assert.deepEqual([inside.finalLowerX64, inside.finalUpperX64], [inside.lowerX64, inside.upperX64]);
  assert.deepEqual([low.finalLowerX64, low.finalUpperX64, high.finalLowerX64, high.finalUpperX64],
    [1n, inside.upperX64, inside.lowerX64, 1n << 127n]);
}

// Stable 15-second single-swap cadence: first ready at raw 135; confidence floor 547 bps; cap thresholds 255/360/720.
{
  const bps = (s: ReturnType<typeof bounded>) => ceilDiv(10_000n * (s.upperX64 - s.centerX64 > s.centerX64 - s.lowerX64 ?
    s.upperX64 - s.centerX64 : s.centerX64 - s.lowerX64), s.centerX64);
  const at = (span: bigint) => {
    const swaps: bigint[] = []; for (let t = 1015n; t <= 1000n + span; t += 15n) swaps.push(t);
    const { data, last } = simulate(1000n, () => Q64, swaps);
    return bounded(data, last, Q64);
  };
  assert.throws(() => at(120n), MimirNativeTwapUnavailableError);
  const first = at(135n);
  assert.equal(first.endTimestamp - first.startTimestamp, 135n);
  assert.equal(bps(first), 547n);
  for (const [cap, span] of [[300n, 255n], [200n, 360n], [100n, 720n]] as const) {
    assert.ok(bps(at(span)) <= cap, `cap ${cap} at ${span}`);
    assert.ok(bps(at(span - 15n)) > cap, `cap ${cap} fails at ${span - 15n}`);
  }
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
    [[7, now - 999n, now], [2, now - 186n, now - 10n]]);
  assert.deepEqual([result.lowerX64, result.upperX64], [99n, 103n], "kind-2 V2 committed bounds are used");
  assert.throws(() => projectMimirMixedBoundedV1({ ...input, sources: sources(quiet(now - 100n)) }), /MixedBoundedWarming/);
  assert.throws(() => projectMimirMixedBoundedV1({ ...input, sources: sources(quiet(undefined, programDataShell(440170208n))) }));
  assert.throws(() => projectMimirMixedBoundedV1({ ...input, sources: sources(quiet(undefined, undefined, key(5))) }));
  assert.throws(() => projectMimirMixedBoundedV1({ ...input, sources: sources(quiet(), { kind: 8 }) }));
  const scalarRing = sources(); scalarRing[1] = { ...scalarRing[1]!, ring: { ...scalarRing[1]!.ring, windowFlags: 3 } };
  assert.throws(() => projectMimirMixedBoundedV1({ ...input, sources: scalarRing }), "V1 flags refused for kind 2");
  const tampered = sources(); tampered[1] = { ...tampered[1]!, proof: { ...cpmmProof, upperX64: 104n } };
  assert.throws(() => projectMimirMixedBoundedV1({ ...input, sources: tampered }), /InvalidMixedNativeOpening/);
  const offCenter = sources(); offCenter[1] = { ...offCenter[1]!, ring: { ...offCenter[1]!.ring, completedPriceX64: 102n, lastPriceX64: 102n } };
  assert.throws(() => projectMimirMixedBoundedV1({ ...input, sources: offCenter }), "point must equal the exact midpoint");
  for (const mutated of [{ oldTimestamp: now - 201n }, { newTimestamp: now - 9n }, { selectedOldCumulative: 6n }, { selectedNewCumulative: 10n },
    { lowerX64: 98n }, { oraclePubkey: key(22).toBytes() }]) {
    const bad = sources(); bad[1] = { ...bad[1]!, proof: { ...cpmmProof, ...mutated } };
    assert.throws(() => projectMimirMixedBoundedV1({ ...input, sources: bad }), JSON.stringify(Object.keys(mutated)));
  }

  const ix = createRefreshClassicMixedBoundedSnapshotV1Instruction({ snapshot: key(3), feedConfig: key(4), registry: key(5), sourcingPlan: key(6),
    sources: [{ sourceConfig: key(10), sourceRing: key(20), quiet: { temporalModule: whirlpoolKey, sourceProgram: orca, sourceProgramData: orcaData } },
      { sourceConfig: key(11), sourceRing: key(21) }, { sourceConfig: key(12), sourceRing: key(22) }],
    refresh: { feedId: key(1).toBytes(), maxObservationAgeSlots: 150, expectedPrevSnapshotRevision: 1n, expectedNewSnapshotRevision: 2n,
      sourceCount: 3, expectedSourceSetRevision: 1n, expectedPlanHash: key(2).toBytes(), proofs: [{ kind: 7 }, { kind: 0 }, { kind: 0 }] } });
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
  for (const [span, accepted] of [[133n, false], [134n, true], [1800n, true], [1801n, false]] as const) {
    const run = () => projectMimirMixedBoundedV1(mixed([now - 5n - span, now - 5n], [now - 5n - span, now - 5n]));
    if (accepted) assert.doesNotThrow(run, `opening span ${span}`); else assert.throws(run, /InvalidMixedFullSupport/, `opening span ${span}`);
  }
  const c03 = mixed([now - 280n, now - 9n], [now - 139n, now - 5n]);
  assert.throws(() => projectMimirMixedBoundedV1(c03), /MixedBoundedCommonSupportTooShort/);
  const chosen = selectMimirMixedBoundedProofSubsetV1(c03);
  assert.deepEqual(chosen.proofs.map(proof => proof.kind), [2, 0, 7], "C03 demotes only the short-support source to spot");
  assert.deepEqual([chosen.projection.qualifiedWeightBps, chosen.projection.commonSupport.endUnixTs - chosen.projection.commonSupport.startUnixTs,
    chosen.projection.selectedSourceIndices], [6667, 257n, [0, 1, 2]]);
  const overlap = selectMimirMixedBoundedProofSubsetV1(mixed([now - 200n, now - 10n], [now - 200n, now - 10n]));
  assert.deepEqual([overlap.proofs.map(proof => proof.kind), overlap.projection.qualifiedWeightBps], [[2, 2, 7], 10000]);
  assert.throws(() => selectMimirMixedBoundedProofSubsetV1(mixed([now - 280n, now - 9n], [now - 139n, now - 5n], quiet(now - 100n))),
    (error: unknown) => error instanceof MimirMixedBoundedNoProofSubsetError && error.code === "MimirMixedBoundedNoProofSubset" &&
      error.causes.includes("MixedBoundedCommonSupportTooShort"));
}

console.log("r2 parity tests passed");
