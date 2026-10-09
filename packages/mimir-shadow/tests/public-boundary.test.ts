import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";
import { PublicKey } from "@solana/web3.js";
import * as api from "../dist/esm/index.js";
import { calculateMimirShadowCompositePrice, calculateMimirShadowPrice } from "../src/index.js";
import type { MimirShadowLiveResult, MimirShadowSourceSet, MimirShadowSourceSetInput } from "../src/types.js";
import { buildRawFamilyFixture } from "./fixtures/raw-family-fixtures.js";

test("runtime public surface adds only the Composite calculator", () => {
  assert.deepEqual(Object.keys(api).sort(), [
    "MIMIR_SHADOW_ENGINE_PROVENANCE", "MIMIR_SHADOW_MAX_WALL_AGE_MS", "MIMIR_SHADOW_Q64",
    "MIMIR_SHADOW_REFRESH_INTERVAL_MS", "calculateMimirShadowCompositePrice", "calculateMimirShadowPrice",
    "createMimirShadowSourceSet", "formatMimirShadowPrice", "readMimirShadowPriceOnce",
  ]);
});

const _sourceSetInputDeclarationCheck: MimirShadowSourceSetInput | null = null;
void _sourceSetInputDeclarationCheck;

test("formatter is integer/string-only and preserves exponent scale", () => {
  const base = { priceMantissa: 123n, priceExponent: -5 } as MimirShadowLiveResult;
  assert.equal(api.formatMimirShadowPrice(base), "0.00123");
  assert.equal(api.formatMimirShadowPrice({ ...base, priceMantissa: 123n, priceExponent: 2 }), "12300");
  assert.equal(api.formatMimirShadowPrice({ ...base, priceMantissa: -7n, priceExponent: -3 }), "-0.007");
});

const invalidSet = (): MimirShadowSourceSet => ({
  schema: "mimir-shadow-source-set-v1", sourceSetId: "0".repeat(64), mimirProgramId: "11111111111111111111111111111111",
  programDataSha256: "0".repeat(64), feedConfig: "11111111111111111111111111111111", registry: "11111111111111111111111111111111",
  sourcingPlan: "11111111111111111111111111111111", baseMint: "11111111111111111111111111111111",
  quoteMint: "SysvarC1ock11111111111111111111111111111111", direction: "quote-per-base", requiredSourceCount: 1,
  sources: [], readPlan: { schema: "mimir-shadow-read-plan-v1", addresses: ["SysvarC1ock11111111111111111111111111111111"], roles: [{ address: "SysvarC1ock11111111111111111111111111111111", role: "clock", sourceIndex: null }], planHash: "0".repeat(64) },
});

test("read-once calls one injected finalized coherent reader and snapshots caller metadata", async () => {
  const sourceSet = invalidSet();
  let calls = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const pending = api.readMimirShadowPriceOnce({
    sourceSet,
    evaluatedAtUnixMs: 1,
    reader: { async readCoherent(request) {
      calls += 1;
      assert.equal(request.commitment, "finalized");
      assert.deepEqual(request.addresses, sourceSet.readPlan.addresses);
      await gate;
      return { schema: "mimir-shadow-coherent-snapshot-v1", context: { slot: 1n, readAtUnixMs: 1, addresses: request.addresses }, accounts: [] };
    } },
  });
  (sourceSet as { sourceSetId: string }).sourceSetId = "f".repeat(64);
  release();
  const result = await pending;
  assert.equal(calls, 1);
  assert.notEqual(result.status, "live");
  assert.equal(result.sourceSetId, "0".repeat(64));
  assert.equal("priceX64" in result, false);
  assert.equal("priceMantissa" in result, false);
  assert.equal("priceExponent" in result, false);
});

test("reader exceptions fail closed without retry or price keys", async () => {
  let calls = 0;
  const result = await api.readMimirShadowPriceOnce({ sourceSet: invalidSet(), reader: { async readCoherent() { calls += 1; throw new Error("offline"); } } });
  assert.equal(calls, 1);
  assert.equal(result.status, "rpc-unavailable");
  assert.equal("priceX64" in result, false);
});

test("Composite rejection fails closed without aggregate price keys", () => {
  const result = api.calculateMimirShadowCompositePrice({
    composite: {
      schema: "mimir-shadow-verified-composite-v1", compositeFeedId: "not-canonical",
      compositeConfig: "not-canonical", configVersion: 1, identityAsset: "", displayName: "",
      verificationStatus: "verified", verifiedAtSlot: 1n, quoteMint: "not-canonical", priceExponent: -6,
      maxSnapshotAgeSlots: 1, maxComponentSnapshotAgeSlots: 1, maxComponentConfidenceBps: 1,
      maxComponentDispersionBps: 1, solConversionSourceConfig: null, components: [],
    },
    feeds: [], evaluatedAtUnixMs: 1,
  });
  assert.notEqual(result.status, "live");
  assert.equal("priceX64" in result, false);
  assert.equal("priceMantissa" in result, false);
  assert.equal("priceExponent" in result, false);
});

test("Composite cache orchestration is cohort-bound and uses configured sources", () => {
  const fixture = buildRawFamilyFixture("orca-whirlpool");
  const makeFeed = (fill: number, rawFixture = fixture) => {
    const feedId = Buffer.alloc(32, fill);
    const program = new PublicKey(rawFixture.sourceSet.mimirProgramId);
    const [feedConfig] = PublicKey.findProgramAddressSync([Buffer.from("feed_config"), feedId], program);
    const planId = Buffer.alloc(2); planId.writeUInt16LE(1); const version = Buffer.alloc(2); version.writeUInt16LE(1);
    const [sourcingPlan] = PublicKey.findProgramAddressSync([Buffer.from("sourcing_plan"), feedId, planId, version], program);
    const [sourceConfig] = PublicKey.findProgramAddressSync([Buffer.from("source_config"), feedId, Buffer.from([0])], program);
    const ringVersion = Buffer.alloc(2); ringVersion.writeUInt16LE(1);
    const [sourceRing] = PublicKey.findProgramAddressSync([Buffer.from("source_ring"), feedId, Buffer.from([0]), ringVersion], program);
    const original = rawFixture.sourceSet.sources[0]!;
    const sourceSet = api.createMimirShadowSourceSet({
      mimirProgramId: rawFixture.sourceSet.mimirProgramId, programDataSha256: rawFixture.sourceSet.programDataSha256,
      feedConfig: feedConfig.toBase58(), registry: rawFixture.sourceSet.registry, sourcingPlan: sourcingPlan.toBase58(),
      baseMint: rawFixture.sourceSet.baseMint, quoteMint: rawFixture.sourceSet.quoteMint, direction: "quote-per-base", requiredSourceCount: 1,
      sources: [{ ...original, sourceConfig: sourceConfig.toBase58(), sourceRing: sourceRing.toBase58(), poolReadPlan: { addresses: original.poolReadPlan.addresses, roles: original.poolReadPlan.roles.map(({ address, role }) => ({ address, role })) } }],
    });
    const remapped = new Map(rawFixture.snapshot.accounts.map((account) => [account.address, structuredClone(account)]));
    const replace = (oldAddress: string, address: string, mutate: (data: Buffer) => void) => {
      const account = remapped.get(oldAddress)!; remapped.delete(oldAddress); account.address = address;
      const data = Buffer.from(account.data); mutate(data); account.data = data; remapped.set(address, account);
    };
    replace(fixture.sourceSet.feedConfig, sourceSet.feedConfig, (data) => { feedId.copy(data, 16); new PublicKey(sourceSet.sourcingPlan).toBuffer().copy(data, 168); new PublicKey(sourceSet.sourcingPlan).toBuffer().copy(data, 200); });
    replace(fixture.sourceSet.sourcingPlan, sourceSet.sourcingPlan, (data) => { feedId.copy(data, 16); });
    replace(original.sourceConfig, sourceConfig.toBase58(), (data) => { feedId.copy(data, 16); });
    return { feedId: new PublicKey(feedId).toBase58(), sourceSet, snapshot: { ...fixture.snapshot, context: { ...fixture.snapshot.context, addresses: sourceSet.readPlan.addresses }, accounts: sourceSet.readPlan.addresses.map((address) => remapped.get(address)!) } };
  };
  const left = makeFeed(31); const right = makeFeed(32);
  const compositeFeedId = new PublicKey(Buffer.alloc(32, 90)).toBase58();
  const compositeConfig = PublicKey.findProgramAddressSync([Buffer.from("composite_feed_config"), new PublicKey(compositeFeedId).toBuffer()], new PublicKey(left.sourceSet.mimirProgramId))[0].toBase58();
  const composite = {
    schema: "mimir-shadow-verified-composite-v1" as const, compositeFeedId, compositeConfig, configVersion: 1 as const,
    identityAsset: new PublicKey(Buffer.alloc(32, 91)).toBase58(), displayName: "Verified basket", verificationStatus: "verified" as const,
    verifiedAtSlot: fixture.expected.slot, quoteMint: fixture.sourceSet.quoteMint, priceExponent: -6,
    maxSnapshotAgeSlots: 8, maxComponentSnapshotAgeSlots: 10, maxComponentConfidenceBps: 100, maxComponentDispersionBps: 100,
    solConversionSourceConfig: null,
    components: [left, right].map((entry) => ({ feedId: entry.feedId, sourceConfig: entry.sourceSet.sources[0]!.sourceConfig, quantityX64: api.MIMIR_SHADOW_Q64 })),
  };
  const feeds = [left, right].map(({ sourceSet, snapshot }) => ({ sourceSet, snapshot }));
  const live = calculateMimirShadowCompositePrice({ composite, feeds, evaluatedAtUnixMs: fixture.expected.unixMs });
  const one = calculateMimirShadowCompositePrice({ composite: { ...composite, components: composite.components.slice(0, 1) }, feeds: feeds.slice(0, 1), evaluatedAtUnixMs: fixture.expected.unixMs });
  assert.equal(one.status, "live");
  if (one.status === "live") assert.equal(one.componentCount, 1);
  assert.equal(live.status, "live");
  if (live.status === "live") {
    assert.equal(live.displayName, "Verified basket"); assert.equal(live.projectionMode, "current-source");
    assert.deepEqual(live.components.map((value) => value.sourceConfig), composite.components.map((value) => value.sourceConfig));
  }
  const differentSlot = structuredClone(right.snapshot); differentSlot.context.slot += 1n;
  const clock = differentSlot.accounts.at(-1)!; const clockData = Buffer.from(clock.data); clockData.writeBigUInt64LE(differentSlot.context.slot, 0); clock.data = clockData;
  const mismatch = calculateMimirShadowCompositePrice({ composite, feeds: [{ sourceSet: left.sourceSet, snapshot: left.snapshot }, { sourceSet: right.sourceSet, snapshot: differentSlot }], evaluatedAtUnixMs: fixture.expected.unixMs });
  assert.equal(mismatch.reasonCode, "COMPOSITE_COHORT_MISMATCH");
  const differentClock = structuredClone(right.snapshot); differentClock.accounts.at(-1)!.data[8] ^= 1;
  assert.equal(calculateMimirShadowCompositePrice({ composite, feeds: [{ sourceSet: left.sourceSet, snapshot: left.snapshot }, { sourceSet: right.sourceSet, snapshot: differentClock }], evaluatedAtUnixMs: fixture.expected.unixMs }).reasonCode, "COMPOSITE_COHORT_MISMATCH");

  const later = fixture.expected.unixMs + api.MIMIR_SHADOW_MAX_WALL_AGE_MS + 1_000;
  const reread = (snapshot: typeof left.snapshot) => ({ ...snapshot, context: { ...snapshot.context, readAtUnixMs: later } });
  const historical = calculateMimirShadowCompositePrice({ composite, feeds: feeds.map((entry) => ({ sourceSet: entry.sourceSet, snapshot: reread(entry.snapshot) })), evaluatedAtUnixMs: later });
  assert.equal(historical.status, "stale");
  assert.match(historical.reasonCode, /CLOCK_AGE_EXCEEDED/);
  const historicalClassic = calculateMimirShadowPrice({ sourceSet: fixture.sourceSet, snapshot: reread(fixture.snapshot), evaluatedAtUnixMs: later });
  assert.equal(historicalClassic.status, "stale");
  assert.equal(historicalClassic.reasonCode, "CLOCK_AGE_EXCEEDED");
  const futureClock = calculateMimirShadowPrice({ sourceSet: fixture.sourceSet, snapshot: { ...fixture.snapshot, context: { ...fixture.snapshot.context, readAtUnixMs: fixture.expected.unixMs - 60_000 } }, evaluatedAtUnixMs: fixture.expected.unixMs - 60_000 });
  assert.equal(futureClock.reasonCode, "CLOCK_SKEW_EXCEEDED");
  assert.equal(calculateMimirShadowPrice({ sourceSet: fixture.sourceSet, snapshot: fixture.snapshot, evaluatedAtUnixMs: fixture.expected.unixMs }).status, "live");

  const nativeSolMint = "So11111111111111111111111111111111111111112";
  const nativeFixture = buildRawFamilyFixture("orca-whirlpool", 0, false, nativeSolMint);
  const nativeLeft = makeFeed(33, nativeFixture); const nativeRight = makeFeed(34, nativeFixture);
  const nativeFeeds = [nativeLeft, nativeRight].map(({ sourceSet, snapshot }) => ({ sourceSet, snapshot }));
  const nativeComposite = {
    ...composite, quoteMint: nativeSolMint,
    components: [nativeLeft, nativeRight].map((entry) => ({ feedId: entry.feedId, sourceConfig: entry.sourceSet.sources[0]!.sourceConfig, quantityX64: api.MIMIR_SHADOW_Q64 })),
  };
  const nativeLive = calculateMimirShadowCompositePrice({ composite: nativeComposite, feeds: nativeFeeds, evaluatedAtUnixMs: nativeFixture.expected.unixMs });
  assert.equal("reasonCode" in nativeLive ? nativeLive.reasonCode : null, null);
  assert.equal(nativeLive.status, "live");
  if (nativeLive.status === "live") {
    assert.equal(nativeLive.priceX64, nativeFixture.expected.priceX64 * 2n);
    assert.deepEqual(nativeLive.components.map((component) => component.usedSolConversion), [false, false]);
  }
  const missingConversion = calculateMimirShadowCompositePrice({ composite: { ...nativeComposite, quoteMint: fixture.sourceSet.quoteMint }, feeds: nativeFeeds, evaluatedAtUnixMs: nativeFixture.expected.unixMs });
  assert.notEqual(missingConversion.status, "live");
  assert.equal(missingConversion.reasonCode, "COMPOSITE_SOL_CONVERSION_MISMATCH");
});
