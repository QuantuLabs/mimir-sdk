import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock } from "node:test";
import { PublicKey } from "@solana/web3.js";
import type { Address } from "@solana/kit";
import { verifyMimirPublicationForConsumer, type MimirConsumerReaderPolicy } from "../src/beta/refreshPlanner.js";
import { decodeFeedSnapshotHeader } from "../src/codec.js";
import { buildTestFeedConfigHeader, buildTestSourceConfigHeader, buildTestSourcingPlanHeader } from "../src/fixtures.js";
import { mimirBetaHashv } from "../src/beta/abi.js";
import { decodeMimirBetaLivePlan } from "../src/beta/liveAbi.js";
import { frontierBindTag } from "../src/frontier.js";

const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const u16 = (b: Uint8Array, o: number, v: number) => dv(b).setUint16(o, v, true);
const u64 = (b: Uint8Array, o: number, v: bigint) => dv(b).setBigUint64(o, v, true);
const program = new PublicKey(new Uint8Array(32).fill(21)), payer = new PublicKey(new Uint8Array(32).fill(22)).toBase58() as Address;
const pda = (seed: string, ...values: (Uint8Array | number[])[]) =>
  PublicKey.findProgramAddressSync([Buffer.from(seed), ...values.map((v) => Buffer.from(v))], program)[0];

const liveUrl = new URL("../src/liveRefresh.ts", import.meta.url), live = await import(liveUrl.href);
let plannedKinds = [10, 10], requested: unknown;
mock.module(liveUrl.href, { namedExports: { ...live, buildMimirExistingFeedLiveRefreshEnvelope: async (a: { feeds: { proofRequirement?: string }[] }) =>
  (requested = a.feeds[0]!.proofRequirement,
  ({ plans: [{ instructions: [{ programId: program, keys: [], data: Buffer.from([83]) }], mixedBounded: { sourceKinds: plannedKinds } }] })) } });
const { createMimirRefreshGroupBuilder } = await import("../src/refreshGroup.js");

const vectors = JSON.parse(readFileSync(new URL("./fixtures/frontier/VECTORS.json", import.meta.url), "utf8")) as { name: string; snapshot_hex: string }[];
const data = Uint8Array.from(Buffer.from(vectors.find((v) => v.name === "pos_src6_sampled_9_9_floor")!.snapshot_hex, "hex")), h = decodeFeedSnapshotHeader(data);
const feed = pda("feed_config", h.feedId), planKey = pda("sourcing_plan", h.feedId, [1, 0], [1, 0]), snapKey = pda("feed_snapshot", h.feedId);
const plan = Buffer.from(buildTestSourcingPlanHeader()); plan.set(h.feedId, 16); plan.writeUInt16LE(1, 48); plan[53] = 0; plan[301] = 1; plan.writeUInt16LE(1, 302); plan[304] = 1;
const offsets = [[301, 302], [302, 304], [304, 305], [16, 48], [48, 50], [50, 52], [52, 53], [54, 58], [58, 60], [60, 62], [64, 68], [68, 100], [100, 132],
  [132, 164], [164, 196], [228, 260], [260, 292], [292, 300]] as const;
plan.set(await mimirBetaHashv([Buffer.from("MIMIR_MINT_ORACLE_PLAN_V3"), ...offsets.map(([a, z]) => plan.subarray(a, z))]), 196);
const livePlan = await decodeMimirBetaLivePlan(plan);
const cfg = new Uint8Array(352); cfg.set(buildTestFeedConfigHeader()); u16(cfg, 8, 1); u16(cfg, 10, 352); cfg.fill(8, 320); cfg.set(h.feedId, 16);
u64(cfg, 80, h.registryEpoch); u64(cfg, 88, h.feedConfigRevision); dv(cfg).setInt32(112, h.priceExponent, true); cfg[116] = Math.max(1, h.riskTier);
cfg[120] = h.sourceCount; cfg[121] = h.venueCount; cfg[122] = h.correlationGroupCount; u16(cfg, 124, 0); u16(cfg, 126, 10000); u16(cfg, 128, 10000);
u16(cfg, 130, 150); u16(cfg, 132, 150); cfg.set(planKey.toBytes(), 168); cfg.fill(0, 200, 232); cfg.set(h.anchorPolicyHash, 232); cfg.set(h.nativeExceptionHash, 264);
data.set(feed.toBytes(), 48); data.set(livePlan.planHash, 262); u16(data, 258, 1); u16(data, 260, 1); data[109] = livePlan.profile; data.set(frontierBindTag(cfg, plan), 164);
const accounts = new Map([[feed.toBase58(), cfg], [planKey.toBase58(), plan], [snapKey.toBase58(), data]]);
const info = (key: PublicKey) => accounts.has(key.toBase58()) ? { owner: program, executable: false, lamports: 1, data: Buffer.from(accounts.get(key.toBase58())!) } : null;
const connection = { getAccountInfo: async (key: PublicKey) => info(key), getMultipleAccountsInfo: async (keys: PublicKey[]) => keys.map(info) };
const real = createMimirRefreshGroupBuilder({ connection: connection as never, profile: { cluster: "localnet", name: "custom", programId: program } as never, payer });
const target = { kind: "classic", feedConfig: feed.toBase58() as Address } as const;

// Stored source 6 refreshed into source 7.
{
  assert.equal((await real.publication!(target)).check.expectedCapModelVersion, 0);
  const group = await real(target);
  assert.equal(group.check.expectedSnapshotSource, 7);
  assert.equal(group.check.expectedCapModelVersion, 2);
  const post = new Uint8Array(readFileSync(new URL("./fixtures/n618/point-snapshot.bin", import.meta.url)));
  post.set(h.feedId, 16); post.set(feed.toBytes(), 48); u64(post, 80, h.registryEpoch); u64(post, 88, h.feedConfigRevision); u64(post, 116, h.snapshotSlot);
  u64(post, 124, h.snapshotSlot + 150n); u64(post, 140, h.snapshotSlot); u64(post, 148, h.snapshotSlot); dv(post).setInt32(196, h.priceExponent, true);
  post.set(livePlan.planHash, 262); u16(post, 258, 1); u16(post, 260, 1); post[109] = livePlan.profile; post[252] = 2; post[253] = 2; post[254] = 2; post[429] = 2; u64(post, 294, 3n);
  assert.equal(decodeFeedSnapshotHeader(post).snapshotSource, 7);
  const readerPolicy: MimirConsumerReaderPolicy = { reader: "mixed", expectedRouteabilityStatus: 4, maxConfidenceBps: 10000, maxDispersionBps: 10000, notional: 1n };
  const r = verifyMimirPublicationForConsumer({ data: post, config: cfg, check: group.check, clockSlot: h.snapshotSlot, maxPublicationAgeSlots: 0, readerPolicy });
  assert.equal(r.ok, true, JSON.stringify(r, (_, v) => typeof v === "bigint" ? v.toString() : v));
}

// Initial source 0 / revision 0 with multiple sources published as source 6.
{
  const initial = new Uint8Array(512); initial.set(Buffer.from("MIMIRSNP")); u16(initial, 10, 512); initial.set(h.feedId, 16); initial.set(feed.toBytes(), 48);
  u64(initial, 80, h.registryEpoch); u64(initial, 88, h.feedConfigRevision); initial[104] = 3; initial[105] = 5; initial[106] = 3; initial[107] = 0;
  initial[109] = livePlan.profile; dv(initial).setInt32(196, h.priceExponent, true); initial.set(livePlan.planHash, 262);
  accounts.set(snapKey.toBase58(), initial);
  for (let i = 0; i < 2; i++) { const sc = new Uint8Array(buildTestSourceConfigHeader(i)); sc.set(h.feedId, 16); accounts.set(pda("source_config", h.feedId, [i]).toBase58(), sc); }
  plannedKinds = [9, 9];
  const group = await real(target);
  assert.equal(group.check.expectedSnapshotSource, 6);
  assert.equal(group.check.expectedCapModelVersion, 0);
  const readerPolicy: MimirConsumerReaderPolicy = { reader: "mixed", expectedRouteabilityStatus: h.routeabilityStatus, maxConfidenceBps: 10000,
    maxDispersionBps: 10000, notional: 1n, frontierMaxAge: 150, frontierMaxSourceAgeSlots: 150n };
  const r = verifyMimirPublicationForConsumer({ data, config: cfg, check: group.check, clockSlot: h.snapshotSlot, maxPublicationAgeSlots: 0,
    readerPolicy, clockUnixTimestamp: dv(data).getBigInt64(132, true) });
  assert.equal(r.ok, true, JSON.stringify(r, (_, v) => typeof v === "bigint" ? v.toString() : v));
}

// Single Orca source right after creation (revision 1, source 1) plans a mixed-bounded publish.
{
  const created = new Uint8Array(accounts.get(snapKey.toBase58())!); u64(created, 96, 1n); created[104] = 0; created[107] = 1;
  accounts.set(snapKey.toBase58(), created); accounts.delete(pda("source_config", h.feedId, [1]).toBase58());
  plannedKinds = [9];
  const group = await real(target);
  assert.equal(requested, "mixed-bounded-v1");
  assert.equal(group.check.expectedSnapshotSource, 6);
}

mock.restoreAll();
console.log("refresh model transition tests passed");
