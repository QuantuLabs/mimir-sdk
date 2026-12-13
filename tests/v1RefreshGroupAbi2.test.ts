import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock } from "node:test";
import { PublicKey } from "@solana/web3.js";
import type { Address } from "@solana/kit";
import { findFeedSnapshotPda } from "../src/pda.js";
import { MIMIR_V1_MAINNET_PROGRAM_ID } from "../src/v1/build.js";
import { decodeV1CompositeFeed } from "../src/v1/decoders.js";
import * as X from "../src/v1/layout/composite.js";
import { verifyMimirPublicationForConsumer } from "../src/beta/refreshPlanner.js";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/v1Refresh/sol_usdc_clmm.json", import.meta.url), "utf8"));
const program = new PublicKey(MIMIR_V1_MAINNET_PROGRAM_ID), payer = new PublicKey(new Uint8Array(32).fill(91)).toBase58() as Address;
const combined = Uint8Array.from(Buffer.from(fixture.accounts[fixture.request.feed].data, "base64"));
const feedId = combined.subarray(16, 48), feed = findFeedSnapshotPda(feedId, program)[0];
combined.set(feed.toBytes(), 48);

const directInstruction = { programAddress: MIMIR_V1_MAINNET_PROGRAM_ID, accounts: [
  { address: feed.toBase58() as Address, isSigner: false, isWritable: true },
], data: Uint8Array.of(89, 7, 6, 5) };
const compositeFixture = JSON.parse(readFileSync(new URL("./fixtures/v1Refresh/composite_n2.json", import.meta.url), "utf8"));
const compositeCombined = Uint8Array.from(Buffer.from(compositeFixture.accounts[compositeFixture.request.composite].data, "base64"));
const compositeFeedId = compositeCombined.subarray(16, 48);
const [composite] = PublicKey.findProgramAddressSync([Buffer.from("composite_snapshot"), Buffer.from(compositeFeedId)], program);
compositeCombined.set(composite.toBytes(), 48);
const [registry] = PublicKey.findProgramAddressSync([Buffer.from("mimir_registry"), Buffer.from([0, 0])], program);
const [admin] = PublicKey.findProgramAddressSync([Buffer.from("admin_config"), Buffer.from([1, 0])], program);
const [treasury] = PublicKey.findProgramAddressSync([Buffer.from("protocol_treasury"), Buffer.from([1, 0])], program);
const directCompositeInstruction = { programAddress: MIMIR_V1_MAINNET_PROGRAM_ID, accounts: [
  { address: payer, isSigner: true, isWritable: true },
  { address: composite.toBase58() as Address, isSigner: false, isWritable: true },
  { address: registry.toBase58() as Address, isSigner: false, isWritable: false },
  { address: admin.toBase58() as Address, isSigner: false, isWritable: false },
  { address: treasury.toBase58() as Address, isSigner: false, isWritable: true },
  { address: "11111111111111111111111111111111" as Address, isSigner: false, isWritable: false },
], data: Uint8Array.of(87, 1, 2, 3) };
const drift = async () => { throw new Error("drift"); };
const calls: { feed: Address; opts: Record<string, unknown> }[] = [];
const compositeCalls: { composite: Address; payer: Address; opts: Record<string, unknown> }[] = [];
const refreshUrl = new URL("../src/v1/refresh.ts", import.meta.url), refresh = await import(refreshUrl.href);
mock.module(refreshUrl.href, { namedExports: { ...refresh, prepareMimirV1ClassicRefresh: async (_connection: unknown, target: Address, opts: Record<string, unknown>) => {
  calls.push({ feed: target, opts });
  return { instruction: directInstruction, computeUnitLimit: 345_678, contextSlot: 777n, mode: opts.mode,
    unavailableRows: [], preparationDrift: drift, classicRefreshFeeLamports: 0, refreshFeeLamports: 0n };
}, prepareMimirV1CompositeRefresh: async (_connection: unknown, target: Address, feePayer: Address, opts: Record<string, unknown>) => {
  compositeCalls.push({ composite: target, payer: feePayer, opts });
  return { instruction: directCompositeInstruction, computeUnitLimit: 456_789, contextSlot: 888n, mode: "publish",
    unavailableRows: [], preparationDrift: drift, classicRefreshFeeLamports: 0, refreshFeeLamports: 0n };
} } });

const reads: unknown[] = [];
const account = { owner: program, executable: false, lamports: 1, data: Buffer.from(combined) };
const compositeAccount = { owner: program, executable: false, lamports: 1, data: Buffer.from(compositeCombined) };
const connection = {
  getAccountInfoAndContext: async (key: PublicKey, config: unknown) => {
    reads.push({ key: key.toBase58(), config });
    const min = typeof config === "object" && config !== null && "minContextSlot" in config ? Number((config as { minContextSlot: number }).minContextSlot) : 1;
    return { context: { slot: Math.max(100, min) }, value: key.equals(feed) ? account : key.equals(composite) ? compositeAccount : null };
  },
};
const { createMimirRefreshGroupBuilder } = await import("../src/refreshGroup.js");
const builder = createMimirRefreshGroupBuilder({ connection: connection as never,
  profile: { cluster: "mainnet", name: "mainnet", programId: program }, payer });
const group = await builder({ kind: "classic", feedConfig: feed.toBase58() as Address });

assert.equal(group.publish.instructions[0], directInstruction, "root group reuses the direct V1 instruction bytes and metas");
assert.equal(group.publish.computeUnitBound, 345_678);
assert.equal(group.preparationDrift, drift);
assert.equal(group.abi1Recipes, undefined, "current ABI2 Classic group carries no ABI1 capability metadata");
assert.deepEqual(calls.map((c) => [c.feed, c.opts.mode, c.opts.payer]), [[feed.toBase58(), "publish", payer]]);
assert.deepEqual([group.check.account, group.check.config], [feed.toBase58(), feed.toBase58()]);
assert.ok(reads.some((r) => typeof (r as { config: unknown }).config === "object" &&
  ((r as { config: { minContextSlot?: number } }).config.minContextSlot === 777)), "final check rereads at the preparer's coherent slot");
assert.deepEqual(verifyMimirPublicationForConsumer({ data: combined, config: combined, check: group.check,
  clockSlot: 0n, maxPublicationAgeSlots: 0 }), { ok: false, reason: "NOT_FRESH" },
  "combined V1 policy bytes are decoded before the unpublished status is reported");
const malformed = Uint8Array.from(combined); malformed[0] ^= 0xff;
assert.deepEqual(verifyMimirPublicationForConsumer({ data: malformed, config: malformed, check: group.check,
  clockSlot: 0n, maxPublicationAgeSlots: 0 }), { ok: false, reason: "MALFORMED" },
  "a malformed combined account does not use the non-Fresh shortcut");

const hbyr = JSON.parse(readFileSync(new URL("./fixtures/hbyr/accounts.json", import.meta.url), "utf8"));
const freshAddress = "8SxMpZ2zJmZnvN9m8rnLKkszKkJS6SCUNe5JgN3LFaaa" as Address;
const fresh = Uint8Array.from(Buffer.from(hbyr.accounts[freshAddress].data, "base64"));
const freshView = new DataView(fresh.buffer, fresh.byteOffset, fresh.byteLength);
const freshCheck = { account: freshAddress, config: freshAddress, kind: "classic-snapshot" as const, slotOffset: 116,
  revisionOffset: 96, statusOffset: 104, expectedStatus: 0, validUntilSlotOffset: 124, snapshotSourceOffset: 107,
  expectedSnapshotSource: fresh[107], capModelVersionOffset: 420, expectedCapModelVersion: freshView.getUint16(420, true) };
assert.equal(verifyMimirPublicationForConsumer({ data: fresh, config: fresh, check: freshCheck,
  clockSlot: freshView.getBigUint64(116, true), maxPublicationAgeSlots: 150 }).ok, true,
  "a captured Fresh combined V1 account still passes the strict standalone snapshot decoder and policy checks");

const freshCompositeAddress = "JCHDkXTgSiA2ukZugSb13rhxeWmZg7PhTx3ChGF12Hj7" as Address;
const freshComposite = Uint8Array.from(Buffer.from(hbyr.accounts[freshCompositeAddress].data, "base64"));
const freshCompositeDecoded = decodeV1CompositeFeed(freshComposite, freshCompositeAddress);
const freshCompositeCheck = { account: freshCompositeAddress, config: freshCompositeAddress, kind: "composite-csp" as const,
  slotOffset: 112, revisionOffset: 96, statusOffset: 104, expectedStatus: 0, validUntilSlotOffset: 120,
  snapshotSourceOffset: 107, expectedSnapshotSource: 4 };
const freshCompositeVerdict = verifyMimirPublicationForConsumer({ data: freshComposite, config: freshComposite,
  check: freshCompositeCheck, clockSlot: freshCompositeDecoded.snapshot.snapshotSlot, maxPublicationAgeSlots: 0,
  programId: MIMIR_V1_MAINNET_PROGRAM_ID, expected: { feedId: freshCompositeDecoded.config.feedId,
    configRevision: freshCompositeDecoded.config.configRevision, priceExponent: freshCompositeDecoded.config.priceExponent } });
assert.equal(freshCompositeVerdict.ok, true, "captured Fresh current combined CSP+embedded CFC passes the current composite verifier");
const verifyFreshComposite = (data: Uint8Array, config = freshComposite, check = freshCompositeCheck, programId: Address = MIMIR_V1_MAINNET_PROGRAM_ID) =>
  verifyMimirPublicationForConsumer({ data, config, check, clockSlot: freshCompositeDecoded.snapshot.snapshotSlot,
    maxPublicationAgeSlots: 0, programId });
assert.equal(verifyFreshComposite(freshComposite).ok, true, "captured Fresh current combined Composite passes without an optional expected binding");
const wrongCspFeedId = Uint8Array.from(freshComposite); wrongCspFeedId[16]! ^= 1;
assert.deepEqual(verifyFreshComposite(wrongCspFeedId, wrongCspFeedId),
  { ok: false, reason: "FEED_POLICY", error: "InvalidCompositeSnapshot" },
  "a CSP feed-id mismatch against its embedded CFC fails without an optional expected binding");
const cfcAt = X.CFC_AT_FIXED + X.CFC_AT_PER_COMPONENT * freshCompositeDecoded.header.count;
const cfcDrift = Uint8Array.from(freshComposite);
new DataView(cfcDrift.buffer).setUint16(cfcAt + X.CFC_MAX_SNAPSHOT_AGE_SLOTS,
  freshCompositeDecoded.config.maxSnapshotAgeSlots + 1, true);
assert.deepEqual(verifyFreshComposite(freshComposite, cfcDrift), { ok: false, reason: "FEED_POLICY", error: "InvalidCompositeSnapshot" },
  "data/config embedded CFC drift fails closed");
const wrongBump = Uint8Array.from(freshComposite), hdrAt = X.HDR_AT_FIXED + X.HDR_AT_PER_COMPONENT * freshCompositeDecoded.header.count;
wrongBump[cfcAt + X.CFC_BUMP]! ^= 1; wrongBump[hdrAt + X.HDR_BUMP] = wrongBump[cfcAt + X.CFC_BUMP]!;
assert.deepEqual(verifyFreshComposite(wrongBump, wrongBump), { ok: false, reason: "FEED_POLICY", error: "InvalidCompositeFeed" },
  "wrong combined Composite bump fails the PDA binding");
const wrongPda = Uint8Array.from(freshComposite); wrongPda.set(new PublicKey(payer).toBytes(), 48);
assert.deepEqual(verifyFreshComposite(wrongPda, wrongPda, { ...freshCompositeCheck, account: payer, config: payer }),
  { ok: false, reason: "FEED_POLICY", error: "InvalidCompositeFeed" }, "a self-consistent but noncanonical Composite PDA fails closed");
assert.deepEqual(verifyFreshComposite(freshComposite, freshComposite, freshCompositeCheck, "11111111111111111111111111111111" as Address),
  { ok: false, reason: "FEED_POLICY", error: "InvalidCompositeFeed" }, "wrong program id fails the current composite PDA binding");
assert.deepEqual(verifyFreshComposite(freshComposite, freshComposite, { ...freshCompositeCheck, account: payer, config: payer }),
  { ok: false, reason: "MALFORMED" }, "wrong combined self address fails structural decoding");
const futureComponent = Uint8Array.from(freshComposite);
new DataView(futureComponent.buffer).setBigUint64(X.CSP_COMPONENTS + X.CSP_COMPONENT_SNAPSHOT_SLOT,
  freshCompositeDecoded.snapshot.snapshotSlot + 1n, true);
assert.deepEqual(verifyFreshComposite(futureComponent), { ok: false, reason: "FEED_POLICY", error: "InvalidCompositeSnapshot" },
  "a component slot ahead of authenticated Clock fails closed");

const compositeGroup = await builder({ kind: "composite", compositeConfig: composite.toBase58() as Address });
const compositeDecoded = decodeV1CompositeFeed(compositeCombined, composite.toBase58() as Address);
assert.equal(compositeGroup.publish.instructions[0], directCompositeInstruction, "root group reuses the direct current tag87 bytes and metas");
assert.equal(compositeGroup.publish.computeUnitBound, 456_789);
assert.equal(compositeGroup.preparationDrift, drift);
assert.equal(compositeGroup.abi1Recipes, undefined, "current ABI2 Composite group carries no ABI1 capability metadata");
assert.deepEqual(compositeCalls.map((c) => [c.composite, c.payer]), [[composite.toBase58(), payer]]);
assert.deepEqual(compositeGroup.check, { account: composite.toBase58(), kind: "composite-csp", slotOffset: 112, revisionOffset: 96,
  statusOffset: 104, expectedStatus: 0, validUntilSlotOffset: 120, snapshotSourceOffset: 107, expectedSnapshotSource: 4,
  config: composite.toBase58() });
assert.deepEqual(compositeGroup.ageLimits, { maxSnapshotAgeSlots: compositeDecoded.config.maxSnapshotAgeSlots,
  maxComponentSnapshotAgeSlots: compositeDecoded.config.maxComponentSnapshotAgeSlots });
assert.ok(reads.some((r) => (r as { key: string }).key === composite.toBase58() &&
  (r as { config: { minContextSlot?: number } }).config.minContextSlot === 888), "current Composite check rereads at the preparer's coherent slot");
assert.deepEqual(verifyMimirPublicationForConsumer({ data: compositeCombined, config: compositeCombined, check: compositeGroup.check,
  clockSlot: 0n, maxPublicationAgeSlots: 0, programId: MIMIR_V1_MAINNET_PROGRAM_ID }), { ok: false, reason: "NOT_FRESH" },
  "a structurally valid never-published combined Composite is non-Fresh, not malformed");

await assert.rejects(builder.compositeInitializer!(composite.toBase58() as Address), /InitializerNotRequired.*combined Composite/,
  "current V1 Composite explicitly refuses the retired tag88 initializer");

console.log("V1 refresh-group ABI2 route ok");
