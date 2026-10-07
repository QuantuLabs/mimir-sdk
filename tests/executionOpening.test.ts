import assert from "node:assert/strict";
import { PublicKey } from "@solana/web3.js";
import { encodeRefreshClassicMixedBoundedSnapshotV1Data as encode, decodeRefreshClassicMixedBoundedSnapshotV1Data as decode,
  createRefreshClassicMixedBoundedSnapshotV1Instruction as build, mixedExecutionNativeTag77Positions as positions,
  mixedExecutionNativeTailWidth as width, uniformMixedNativeOpening as uniform, MimirPreparedCpmmProofUnsupportedError } from "../src/instructions.js";
import { projectMimirMixedBoundedV1, mixedBoundedProvenanceV1 } from "../src/internal/mixedBoundedCore.js";
import { computeRaydiumCpmmNativeBoundedFingerprint } from "../src/internal/nativeMonoRefreshCore.js";
import { verifyMixedSnapshotBytes } from "../src/liveRefresh.js";
import { isRetryableMimirHotStateDrift, MimirExecutionOpeningUnsupportedError } from "../src/errors.js";
import * as publicApi from "../src/publicApi.js";

const key = (value: number) => new PublicKey(new Uint8Array(32).fill(value));
const base = { feedId: key(1).toBytes(), maxObservationAgeSlots: 150, expectedPrevSnapshotRevision: 7n, expectedNewSnapshotRevision: 8n,
  sourceCount: 3, expectedSourceSetRevision: 1n, expectedPlanHash: key(2).toBytes() };
const exec = (kind: 1 | 2 | 3) => ({ kind, openingMode: "execution" as const });
const legacyClmm = { kind: 1 as const, oraclePubkey: key(7).toBytes(), latestIndex: 2, oldTimestamp: 1n, oldCumulative: -1n,
  latestTimestamp: 121n, latestCumulative: 2n, currentTick: 3 };

// Wire: flagged native kinds carry an empty payload; legacy bytes are unchanged; modes never mix.
{
  const data = encode({ ...base, proofs: [exec(3), exec(1), { kind: 7 }] });
  assert.deepEqual([...data.subarray(92)], [0x83, 0, 0, 0x81, 0, 0, 7, 0, 0]);
  assert.deepEqual(decode(data).proofs, [exec(3), exec(1), { kind: 7 }]);
  assert.deepEqual(encode(decode(data)), data);
  assert.deepEqual([...encode({ ...base, sourceCount: 1, proofs: [exec(2)] }).subarray(92)], [0x82, 0, 0]);
  const legacy = encode({ ...base, sourceCount: 1, proofs: [legacyClmm] });
  assert.equal(legacy[92], 1); assert.equal(legacy.readUInt16LE(93), 70);
  assert.deepEqual(encode({ ...base, sourceCount: 1, proofs: [{ ...legacyClmm, openingMode: "prepared" }] }), legacy);
  assert.throws(() => encode({ ...base, sourceCount: 2, proofs: [exec(1), legacyClmm] }), /InvalidMixedBoundedNativeOpeningMode/);
  const mixedModes = Buffer.concat([encode({ ...base, sourceCount: 2, proofs: [exec(1), { kind: 0 }] }).subarray(0, 95), legacy.subarray(92)]);
  assert.throws(() => decode(mixedModes), /InvalidMixedBoundedInstructionData/);
  for (const kind of [0x80, 0x84, 0x85, 0x87, 0xff]) assert.throws(() => decode(Buffer.from(data).fill(kind, 92, 93)), /InvalidMixedBoundedInstructionData/);
  const payload = Buffer.from(data); payload.writeUInt16LE(1, 93);
  assert.throws(() => decode(Buffer.concat([payload, Buffer.from([0])])), /InvalidMixedBoundedInstructionData/);
  assert.throws(() => decode(Buffer.concat([data, Buffer.from([0])])));
  assert.throws(() => encode({ ...base, sourceCount: 1, proofs: [{ ...exec(1), oraclePubkey: key(7).toBytes() } as never] }));
  assert.throws(() => encode({ ...base, sourceCount: 1, proofs: [{ kind: 4, openingMode: "execution" } as never] }));
}

// A CPMM native cohort opens every native proof in execution; without CPMM the prepared mode is kept; kind 2 never serializes.
{
  const legacyDlmm = { kind: 3 as const, oraclePubkey: key(8).toBytes(), oldTimestamp: 1n, newTimestamp: 121n, oldCumulativeBin: -1n, newCumulativeBin: 1n };
  for (const proofs of [[exec(2), legacyClmm, { kind: 7 as const }], [legacyDlmm, exec(2), { kind: 0 as const }], [legacyClmm, legacyDlmm, exec(2)]]) {
    const wire = encode({ ...base, proofs: uniform(proofs) });
    assert.deepEqual(decode(wire).proofs.map(proof => "openingMode" in proof || proof.kind < 1 || proof.kind > 3), [true, true, true]);
    assert.ok(decode(wire).proofs.some(proof => proof.kind === 2));
  }
  const prepared = [legacyClmm, legacyDlmm, { kind: 5 as const }];
  assert.deepEqual(uniform(prepared), prepared);
  assert.deepEqual([...encode({ ...base, proofs: uniform(prepared) }).subarray(92, 95)], [1, 70, 0]);
  assert.throws(() => encode({ ...base, proofs: [exec(2), legacyClmm, { kind: 0 }] }), /InvalidMixedBoundedNativeOpeningMode/);
  assert.throws(() => encode({ ...base, sourceCount: 1, proofs: [{ kind: 2, oraclePubkey: key(7).toBytes(), oldTimestamp: 1n, newTimestamp: 2n,
    selectedOldCumulative: 1n, selectedNewCumulative: 2n, lowerX64: 1n, upperX64: 2n }] }), MimirPreparedCpmmProofUnsupportedError);
}

// Producer accounts: execution tails follow the quiet block in source order with the exact §3.2 tag77 positions.
{
  assert.deepEqual([positions(1, 0, 15), positions(1, 1, 16), positions(2, 0, 12), positions(3, 0, 14), positions(3, 0, 16),
    positions(3, 1, 15), positions(3, 1, 17)], [[8, 13], [8, 14, 10], [8, 10, 6, 7], [8, 10, 11, 12], [8, 12, 13, 14],
    [8, 11, 12, 13, 9], [8, 13, 14, 15, 9]]);
  for (const [kind, version, count] of [[1, 0, 16], [1, 1, 15], [2, 0, 15], [2, 1, 12], [3, 0, 15], [3, 1, 16], [4, 0, 15]] as const)
    assert.equal(positions(kind, version, count), null);
  assert.deepEqual([width(1, 0), width(1, 1), width(2, 0), width(2, 1), width(3, 0), width(3, 1), width(5, 0)], [2, 3, 4, null, 4, 5, null]);
  const refresh = { ...base, proofs: [exec(3), { kind: 5 as const }, exec(1)] };
  const quiet = { temporalModule: key(30), sourceProgram: key(31), sourceProgramData: key(32) };
  const dlmmTail = [key(60), key(61), key(62), key(63)], clmmTail = [key(70), key(71), key(72)];
  const sources = [{ sourceConfig: key(10), sourceRing: key(20), executionNative: { adapterVersion: 0, accounts: dlmmTail } },
    { sourceConfig: key(11), sourceRing: key(21), quiet }, { sourceConfig: key(12), sourceRing: key(22), executionNative: { adapterVersion: 1, accounts: clmmTail } }];
  const ix = build({ snapshot: key(3), feedConfig: key(4), registry: key(5), sourcingPlan: key(6), sources, refresh });
  assert.equal(ix.keys.length, 5 + 6 + 3 + 4 + 3);
  assert.deepEqual(ix.keys.slice(11, 14).map(meta => meta.pubkey), [key(30), key(31), key(32)]);
  assert.deepEqual(ix.keys.slice(14).map(meta => meta.pubkey), [...dlmmTail, ...clmmTail]);
  assert.ok(ix.keys.every((meta, index) => !meta.isSigner && meta.isWritable === (index === 0)));
  const bad = (patch: (rows: any[]) => void) => { const rows: any[] = sources.map(row => ({ ...row })); patch(rows);
    assert.throws(() => build({ snapshot: key(3), feedConfig: key(4), registry: key(5), sourcingPlan: key(6), sources: rows, refresh }),
      /InvalidMixedBoundedAccountVector/); };
  bad(rows => { delete rows[0].executionNative; });
  bad(rows => { rows[0].executionNative = { adapterVersion: 1, accounts: dlmmTail }; });
  bad(rows => { rows[2].executionNative = { adapterVersion: 0, accounts: clmmTail }; });
  bad(rows => { rows[1].executionNative = { adapterVersion: 0, accounts: [key(1), key(2)] }; });
  assert.throws(() => build({ snapshot: key(3), feedConfig: key(4), registry: key(5), sourcingPlan: key(6),
    sources: [{ sourceConfig: key(10), sourceRing: key(20), executionNative: { adapterVersion: 1, accounts: dlmmTail } }],
    refresh: { ...base, sourceCount: 1, proofs: [exec(2)] } }), /InvalidMixedBoundedAccountVector/, "CPMM V1 has no execution form");

  const snapshot = new Uint8Array(512).fill(1), rows = [0, 1, 2].map(i => ({ config: new Uint8Array(384).fill(i), ring: new Uint8Array(544).fill(i) }));
  const module = new Uint8Array(192);
  const digest = mixedBoundedProvenanceV1(ix, snapshot, rows, [module], [0, 1]);
  assert.equal(digest.length, 32);
  assert.throws(() => mixedBoundedProvenanceV1(ix, snapshot, rows, [module]), "execution versions are required");
  assert.throws(() => mixedBoundedProvenanceV1(ix, snapshot, rows, [module], [0, 0]), "wrong width rejects");
  const swapped = { ...ix, keys: [...ix.keys.slice(0, 14), ...ix.keys.slice(15), ix.keys[14]!] } as typeof ix;
  assert.notDeepEqual(mixedBoundedProvenanceV1(swapped, snapshot, rows, [module], [0, 1]), digest, "native keys enter the digest");
}

// Projection: execution entries open only internal same-simulation evidence bound to the current-slot ring.
{
  const now = 2_000_000n, slot = 900n;
  const feed = { maxConfidenceBps: 10000, maxDispersionBps: 10000, maxSourceActivityAgeSlots: 150, maxSnapshotAgeSlots: 150,
    minSourceCount: 1, minVenueCount: 1, minCorrelationGroupCount: 1 } as any;
  const plan = { planHash: key(9).toBytes(), maxSourceActivityAgeSlots: 150, maxDispersionBps: 10000, minSources: 1, minVenues: 1, minCorrelationGroups: 1 } as any;
  const opening = { kind: 2 as const, oraclePubkey: key(21).toBytes(), oldTimestamp: now - 300n, newTimestamp: now - 5n,
    selectedOldCumulative: 5n, selectedNewCumulative: 9n, lowerX64: 99n, upperX64: 103n, finalLowerX64: 99n, finalUpperX64: 103n };
  const hash = computeRaydiumCpmmNativeBoundedFingerprint(opening.oraclePubkey, { startTimestamp: opening.oldTimestamp, endTimestamp: opening.newTimestamp,
    startCumulativeX32: 5n, endCumulativeX32: 9n, lowerX64: 99n, upperX64: 103n, centerX64: 0n });
  const source = (ring: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({ sourceConfig: key(10), proof: exec(2),
    config: { sourceIndex: 0, adapterType: 2, adapterVersion: 0, maxSourceWeightBps: 10000, routeCorrelationGroup: 0, venueGroup: 0,
      sourceConfigRevision: 1n, sourceSetRevision: 1n } as any,
    ring: { sourceIndex: 0, newestSlot: slot, completedEndSlot: slot, completedActivitySlot: 0n, windowFlags: 7, lastPriceX64: 101n,
      completedPriceX64: 101n, sourceWeightBps: 10000, routeCorrelationGroup: 0, sourceConfigRevision: 1n, sourceSetRevision: 1n,
      selectedPlanHash: plan.planHash, lastObservationHash: hash, completedMaxConfidenceBps: 0, completedMinEconLossFloorNative: 1n,
      completedMinCapitalRequiredFloorNative: 2n, ...ring } as any, executionOpening: opening, ...extra });
  const input = (row: any) => ({ feed, plan, programId: key(99), clock: { slot, unixTs: now }, maxObservationAgeSlots: 150, sources: [row] });
  const projected = projectMimirMixedBoundedV1(input(source()));
  assert.deepEqual([projected.lowerX64, projected.upperX64, projected.supports[0]!.startUnixTs], [99n, 103n, now - 286n]);
  assert.throws(() => projectMimirMixedBoundedV1(input(source({}, { executionOpening: undefined }))), /MimirExecutionNativeEvidenceMissing/);
  assert.throws(() => projectMimirMixedBoundedV1(input(source({ newestSlot: slot - 1n, completedEndSlot: slot - 1n }))), /InvalidMixedNativeOpening/);
  assert.throws(() => projectMimirMixedBoundedV1(input(source({}, { executionOpening: { ...opening, upperX64: 104n } }))), /InvalidMixedNativeOpening/);
  assert.throws(() => projectMimirMixedBoundedV1(input(source({}, { executionOpening: { ...legacyClmm } }))), /InvalidMixedNativeOpening/);
  assert.throws(() => projectMimirMixedBoundedV1(input(source({}, { executionOpening: exec(2) }))));
}

// CPMM execution parity: snapshot bounds and confidence use the live-spot-widened final bounds (program min/max with spot).
{
  const now = 1_791_403_842n, slot = 453_657_793n;
  const rawLower = 2164565539966124798005n, rawUpper = 2204650091297501812487n, price = 2184607815631813305246n;
  const feed = { maxConfidenceBps: 10000, maxDispersionBps: 10000, maxSourceActivityAgeSlots: 150, maxSnapshotAgeSlots: 150,
    minSourceCount: 1, minVenueCount: 1, minCorrelationGroupCount: 1, riskTier: 1, priceExponent: -8, registryEpoch: 1n, feedConfigRevision: 1n,
    nativeExceptionHash: new Uint8Array(32), anchorPolicyHash: new Uint8Array(32) } as any;
  const plan = { planHash: key(9).toBytes(), maxSourceActivityAgeSlots: 150, maxDispersionBps: 10000, minSources: 1, minVenues: 1,
    minCorrelationGroups: 1, riskTier: 1, profile: 1, planId: 1, planVersion: 1 } as any;
  const raw = { kind: 2 as const, oraclePubkey: key(21).toBytes(), oldTimestamp: now - 300n, newTimestamp: now - 5n,
    selectedOldCumulative: 5n, selectedNewCumulative: 9n, lowerX64: rawLower, upperX64: rawUpper };
  const hash = computeRaydiumCpmmNativeBoundedFingerprint(raw.oraclePubkey, { startTimestamp: raw.oldTimestamp, endTimestamp: raw.newTimestamp,
    startCumulativeX32: 5n, endCumulativeX32: 9n, lowerX64: rawLower, upperX64: rawUpper, centerX64: 0n });
  const config = { sourceIndex: 0, adapterType: 2, adapterVersion: 0, maxSourceWeightBps: 10000, routeCorrelationGroup: 0, venueGroup: 0,
    sourceConfigRevision: 1n, sourceSetRevision: 1n } as any;
  const ring = { sourceIndex: 0, newestSlot: slot, completedEndSlot: slot, completedActivitySlot: 0n, windowFlags: 7, lastPriceX64: price,
    completedPriceX64: price, sourceWeightBps: 10000, routeCorrelationGroup: 0, sourceConfigRevision: 1n, sourceSetRevision: 1n,
    selectedPlanHash: plan.planHash, lastObservationHash: hash, completedMaxConfidenceBps: 0, completedMinEconLossFloorNative: 1n,
    completedMinCapitalRequiredFloorNative: 2n, completedCapModelFlags: 0 } as any;
  const project = (executionOpening: any) => projectMimirMixedBoundedV1({ feed, plan, programId: key(99), clock: { slot, unixTs: now },
    maxObservationAgeSlots: 150, sources: [{ sourceConfig: key(10), proof: exec(2), config, ring, executionOpening }] } as any);
  const verify = (data: Uint8Array, projection: any) => verifyMixedSnapshotBytes(data, projection, { feedId: key(1).toBytes(), feedConfig: feed,
    sourcingPlan: plan, feedConfigPda: key(4), sourceConfigs: [config], postRings: [ring], clock: { slot, unixTs: now }, revision: 3n,
    maxObservationAgeSlots: 150 });
  const predicted = (projection: any) => { try { verify(new Uint8Array(512), projection); } catch (error: any) { return Buffer.from(error.expected); }
    throw new Error("unreachable"); };
  const u128 = (data: Buffer, offset: number) => data.readBigUInt64LE(offset) | data.readBigUInt64LE(offset + 8) << 64n;
  // Independent program rule: final = [min(raw lower, spot), max(raw upper, spot)], confidence = ceil(max deviation / price).
  const program = (spot: bigint) => {
    const lower = spot < rawLower ? spot : rawLower, upper = spot > rawUpper ? spot : rawUpper;
    const deviation = price - lower > upper - price ? price - lower : upper - price;
    const base = predicted(project({ ...raw, finalLowerX64: rawLower, finalUpperX64: rawUpper }));
    base.writeBigUInt64LE(lower & ((1n << 64n) - 1n), 216); base.writeBigUInt64LE(lower >> 64n, 224);
    base.writeBigUInt64LE(upper & ((1n << 64n) - 1n), 232); base.writeBigUInt64LE(upper >> 64n, 240);
    base.writeUInt16LE(Number((deviation * 10000n + price - 1n) / price), 248);
    return { bytes: base, lower, upper };
  };
  // N1198 evidence: live spot below raw lower gives program lower 2145410249461487787504 and confidence 180.
  for (const spot of [2145410249461487787504n, 2230000000000000000000n, price]) {
    const expected = program(spot), projection = project({ ...raw, finalLowerX64: expected.lower, finalUpperX64: expected.upper });
    assert.equal(predicted(projection).length, 512);
    assert.deepEqual(predicted(projection), expected.bytes);
    assert.doesNotThrow(() => verify(expected.bytes, projection));
    assert.deepEqual([u128(expected.bytes, 216), u128(expected.bytes, 232)], [expected.lower, expected.upper]);
    if (spot === 2145410249461487787504n) assert.equal(expected.bytes.readUInt16LE(248), 180);
    if (spot !== price) assert.throws(() => verify(expected.bytes, project({ ...raw, finalLowerX64: rawLower, finalUpperX64: rawUpper })),
      /InvalidMimirMixedSnapshot/, "raw-bound prediction stays fail-closed against the program snapshot");
  }
  assert.throws(() => project(raw), /MimirExecutionNativeEvidenceMissing/);
  assert.throws(() => project({ ...raw, finalLowerX64: rawLower + 1n, finalUpperX64: rawUpper }), /InvalidMixedNativeOpening/);
}

// Typed errors: execution-mode Custom54 is never an automatic retry; legacy classification is unchanged.
{
  const id = publicApi.MIMIR_PROGRAM_ID.toBase58();
  const custom54 = Object.assign(new Error(`Transaction simulation failed: {"InstructionError":[0,{"Custom":54}]}`),
    { logs: [`Program ${id} invoke [1]`, `Program ${id} failed: custom program error: 0x36`] });
  assert.equal(isRetryableMimirHotStateDrift(custom54), true);
  assert.equal(isRetryableMimirHotStateDrift(custom54, { nativeOpeningMode: "execution" }), false);
  const unsupported = new MimirExecutionOpeningUnsupportedError({ stage: "construction", reason: "non-native-tag77-closure", sourceIndex: 1 });
  assert.equal(unsupported.code, "MimirExecutionOpeningUnsupported");
  assert.equal(publicApi.MimirExecutionOpeningUnsupportedError, MimirExecutionOpeningUnsupportedError);
  assert.equal(typeof publicApi.mixedExecutionNativeTag77Positions, "function");
}

console.log("executionOpening tests passed");
