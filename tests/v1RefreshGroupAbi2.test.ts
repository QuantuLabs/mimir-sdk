import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock } from "node:test";
import { PublicKey } from "@solana/web3.js";
import type { Address } from "@solana/kit";
import { findFeedSnapshotPda } from "../src/pda.js";
import { MIMIR_V1_MAINNET_PROGRAM_ID } from "../src/v1/build.js";
import { verifyMimirPublicationForConsumer } from "../src/beta/refreshPlanner.js";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/v1Refresh/sol_usdc_clmm.json", import.meta.url), "utf8"));
const program = new PublicKey(MIMIR_V1_MAINNET_PROGRAM_ID), payer = new PublicKey(new Uint8Array(32).fill(91)).toBase58() as Address;
const combined = Uint8Array.from(Buffer.from(fixture.accounts[fixture.request.feed].data, "base64"));
const feedId = combined.subarray(16, 48), feed = findFeedSnapshotPda(feedId, program)[0];
combined.set(feed.toBytes(), 48);

const directInstruction = { programAddress: MIMIR_V1_MAINNET_PROGRAM_ID, accounts: [
  { address: feed.toBase58() as Address, isSigner: false, isWritable: true },
], data: Uint8Array.of(89, 7, 6, 5) };
const drift = async () => { throw new Error("drift"); };
const calls: { feed: Address; opts: Record<string, unknown> }[] = [];
const refreshUrl = new URL("../src/v1/refresh.ts", import.meta.url), refresh = await import(refreshUrl.href);
mock.module(refreshUrl.href, { namedExports: { ...refresh, prepareMimirV1ClassicRefresh: async (_connection: unknown, target: Address, opts: Record<string, unknown>) => {
  calls.push({ feed: target, opts });
  return { instruction: directInstruction, computeUnitLimit: 345_678, contextSlot: 777n, mode: opts.mode,
    unavailableRows: [], preparationDrift: drift, classicRefreshFeeLamports: 0, refreshFeeLamports: 0n };
} } });

const reads: unknown[] = [];
const account = { owner: program, executable: false, lamports: 1, data: Buffer.from(combined) };
const connection = {
  getAccountInfoAndContext: async (key: PublicKey, config: unknown) => {
    reads.push({ key: key.toBase58(), config });
    const min = typeof config === "object" && config !== null && "minContextSlot" in config ? Number((config as { minContextSlot: number }).minContextSlot) : 1;
    return { context: { slot: Math.max(100, min) }, value: key.equals(feed) ? account : null };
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

await assert.rejects(builder({ kind: "composite", compositeConfig: feed.toBase58() as Address }), /ABI1 writer is not available/,
  "current hBYr composite root path fails before stale ABI1 reads or construction");
await assert.rejects(builder.compositeInitializer!(feed.toBase58() as Address), /ABI1 writer is not available/,
  "current hBYr composite initializer fails before stale ABI1 reads or construction");

console.log("V1 refresh-group ABI2 route ok");
