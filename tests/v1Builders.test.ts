import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PublicKey } from "@solana/web3.js";
import type { Address } from "@solana/kit";
import { bytesAddress } from "../src/beta/bytes.js";
import { compileMimirBetaTransactionV1 } from "../src/beta/transactionV1.js";
import {
  MIMIR_V1_MAINNET_PROGRAM_ID, MIMIR_V1_CREATE_MODE, encodeMimirV1CreateClassicData, encodeMimirV1CreateClassicBeginData, encodeMimirV1GrowData,
  findMimirV1AdminConfigPda, findMimirV1ClassicFeedPda, findMimirV1CompositePda, findMimirV1GenerationCounterPda, findMimirV1IdentityClaimPda,
  findMimirV1RegistryPda, findMimirV1TickerClaimPda, findMimirV1TreasuryPda, findMimirV1SourceConfigAddress, deriveMimirV1ClassicFeedId,
  mimirV1ClassicExactLen, buildMimirV1FusedClassicRefreshInstruction, buildMimirV1FusedCompositeRefreshInstruction,
  type MimirV1ClassicDefinition, type MimirV1CreateClassicAccounts,
} from "../src/v1/build.js";
import { MimirV1CreationTooLargeError, measureMimirV1Transaction, planMimirV1ClassicCreation } from "../src/v1/tx.js";

const program = MIMIR_V1_MAINNET_PROGRAM_ID;
const programKey = new PublicKey(program);
const golden = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/layout_v1/${name}.bin`, import.meta.url)));
const key = (i: number) => bytesAddress(Uint8Array.from({ length: 32 }, (_, j) => j < 2 ? (i >> (8 * j)) & 0xff : (j * 7 + 1) & 0xff));
const web3Pda = (...seeds: Uint8Array[]) => PublicKey.findProgramAddressSync(seeds.map((s) => Buffer.from(s)), programKey);
const enc = (s: string) => new TextEncoder().encode(s);

// PDAs: seeds from docs/LAYOUT_V1_CLASSIC.md §2.1.
{
  const feedId = key(1); const asset = key(2); const fid = new PublicKey(feedId).toBytes();
  const cases: [Promise<readonly [Address, number]>, Uint8Array[]][] = [
    [findMimirV1ClassicFeedPda(program, feedId), [enc("feed_snapshot"), fid]],
    [findMimirV1CompositePda(program, feedId), [enc("composite_snapshot"), fid]],
    [findMimirV1TickerClaimPda(program, "SOL"), [enc("ticker"), enc("SOL")]],
    [findMimirV1GenerationCounterPda(program), [enc("generation")]],
    [findMimirV1IdentityClaimPda(program, asset), [enc("identity_claim"), new PublicKey(asset).toBytes()]],
    [findMimirV1AdminConfigPda(program), [enc("admin_config"), Uint8Array.of(1, 0)]],
    [findMimirV1RegistryPda(program), [enc("mimir_registry"), Uint8Array.of(0, 0)]],
    [findMimirV1TreasuryPda(program), [enc("protocol_treasury"), Uint8Array.of(1, 0)]],
    [findMimirV1SourceConfigAddress(program, feedId, 2), [enc("source_config"), fid, Uint8Array.of(2)]],
  ];
  for (const [got, seeds] of cases) {
    const [addr, bump] = await got; const [want, wantBump] = web3Pda(...seeds);
    assert.equal(addr, want.toBase58()); assert.equal(bump, wantBump);
  }
  assert.throws(() => findMimirV1TickerClaimPda(program, "sol"));
  assert.throws(() => findMimirV1TickerClaimPda(program, "ABCDEFGHIJKLM"));
}

// feed_id (S-6): v1 mint-pair rule, variant 0 = `0x00`, variant v = `0x01 ‖ v u16`.
{
  const { createHash } = await import("node:crypto");
  const base = key(3); const quote = key(4);
  const want = createHash("sha256").update("MIMIR_MINT_PAIR_FEED_ID_V1").update(Buffer.of(0))
    .update(new PublicKey(base).toBytes()).update(new PublicKey(quote).toBytes()).digest();
  assert.equal(await deriveMimirV1ClassicFeedId(base, quote), new PublicKey(want).toBase58());
}

// Exact length = the frozen goldens (reference 2,506 B, SOL-quoted 5,251 B) and the MTP4 example (4,046 B).
const ref = golden("reference_usdc_cpmm_m0"); const solq = golden("sol_quoted_cpmm_m0");
const refDescriptor = ref.subarray(1558, 1574);
assert.equal(mimirV1ClassicExactLen([refDescriptor]), ref.length);
assert.equal(mimirV1ClassicExactLen([solq.subarray(1558, 1574)], [solq.subarray(4299, 4315)]), solq.length);
const mtp4 = Uint8Array.from(refDescriptor); mtp4[15] = 1; mtp4[14] = 4; mtp4[8] = 1280 & 0xff; mtp4[9] = 1280 >> 8;
assert.equal(mimirV1ClassicExactLen([mtp4]), 4046);

// CREATE_CLASSIC data, byte-exact: head [tag 93, v1, mode, n, s, bumps, COLA u64] ‖ definition 645 ‖ n × (descriptor 16 ‖ source 384).
const refDefinition: MimirV1ClassicDefinition = {
  feedImage: ref.slice(913, 1238), planImage: ref.slice(1238, 1558), rows: [{ descriptor: ref.slice(1558, 1574), sourceImage: ref.slice(1574, 1958) }],
};
const head = { n: 1, s: 0, feedBump: 254, tickerBump: 253, counterBump: 252, colaAmountRaw: 1_000_000n };
{
  const data = encodeMimirV1CreateClassicData(MIMIR_V1_CREATE_MODE.SINGLE, head, refDefinition);
  assert.deepEqual([...data.subarray(0, 16)], [93, 1, 0, 1, 0, 254, 253, 252, 0x40, 0x42, 0x0f, 0, 0, 0, 0, 0]);
  assert.equal(data.length, 16 + 645 + 400);
  assert.deepEqual(data.subarray(16), ref.subarray(913, 1958));
  assert.equal(encodeMimirV1CreateClassicData(MIMIR_V1_CREATE_MODE.SEAL, head, refDefinition)[2], 2);
  const begin = encodeMimirV1CreateClassicBeginData(head, 16_567, key(9));
  assert.equal(begin.length, 16 + 4 + 32); assert.equal(begin[2], 1);
  assert.deepEqual([...begin.subarray(16, 20)], [0xb7, 0x40, 0, 0]);
  assert.deepEqual([...encodeMimirV1GrowData(20_480)], [94, 1, 0x00, 0x50, 0, 0]);
  assert.throws(() => encodeMimirV1CreateClassicData(MIMIR_V1_CREATE_MODE.SINGLE, { ...head, n: 2 }, refDefinition));
}

// Budgets of SPEC §4.3 with the exact serializer. ComputeBudget is message config in TxV1, so it is not a key here.
let next = 100;
function shape(n: number, width: number, s: number): MimirV1CreateClassicAccounts & { definition: MimirV1ClassicDefinition; head: typeof head } {
  return {
    programId: program, payer: key(10), feed: key(11), tickerClaim: key(12), generationCounter: key(13), adminConfig: key(14), registry: key(15),
    colaMint: key(16), payerColaAta: key(17), sourceAccounts: Array.from({ length: n }, () => Array.from({ length: width }, () => key(next++))),
    ...(s > 0 ? { solFeed: key(18) } : {}),
    definition: { ...refDefinition, rows: Array.from({ length: n }, () => refDefinition.rows[0]!) }, head: { ...head, n, s },
  };
}
const cuIx = { programAddress: "ComputeBudget111111111111111111111111111111" as Address, accounts: [], data: Uint8Array.of(2, 0x40, 0x5d, 0x15, 0) };
const table: [number, number, number, number, number, number][] = [
  // n, w, s, final len, expected keys (SPEC − ComputeBudget), expected grows
  [1, 4, 0, 2_506, 15, 0], [3, 8, 1, 9_227, 36, 0], [4, 8, 1, 10_695, 45, 1], [4, 8, 5, 16_567, 45, 1],
  [5, 4, 0, 7_598, 31, 0], [5, 4, 1, 10_603, 33, 1], [5, 4, 5, 15_435, 33, 1],
];
const report: string[] = [];
for (const [n, width, s, finalLen, keys, grows] of table) {
  const a = shape(n, width, s);
  const plan = planMimirV1ClassicCreation({ ...a, finalLen, feedId: key(19), prefix: [cuIx] });
  assert.equal(plan.grows, grows, `grows N=${n} w=${width} S=${s}`);
  assert.equal(plan.size.keys, keys, `keys N=${n} w=${width} S=${s}`);
  assert.ok(plan.size.bytes <= 4_096);
  report.push(`N=${n} w=${width} S=${s}: ${plan.size.keys} keys ${plan.size.bytes} B grows ${plan.grows}`);
}
for (const width of [7, 8]) {
  assert.throws(() => planMimirV1ClassicCreation({ ...shape(5, width, 0), finalLen: 8_573, feedId: key(19), prefix: [cuIx] }),
    (e: unknown) => e instanceof MimirV1CreationTooLargeError && e.code === "CREATION_TOO_LARGE" && e.bytes > 4_096);
}
console.log(report.join("\n"));

// The measure is the bytes compileMimirBetaTransactionV1 produces.
{
  const plan = planMimirV1ClassicCreation({ ...shape(1, 4, 0), finalLen: 2_506, feedId: key(19), prefix: [cuIx] });
  const compiled = await compileMimirBetaTransactionV1({ feePayer: key(10), recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0n, instructions: plan.instructions });
  assert.equal(compiled.serializedTransaction.length, plan.size.bytes);
  assert.equal(compiled.packet.accountCount, plan.size.keys);
  assert.equal(measureMimirV1Transaction(key(10), plan.instructions).bytes, plan.size.bytes);
}

// Sequence: ≤ 10,240 one ix; 16,567 → BEGIN, GROW 20,480→capped 16,567, SEAL; BEGIN/GROW carry the instructions sysvar.
{
  const single = planMimirV1ClassicCreation({ ...shape(1, 4, 0), finalLen: 10_240, feedId: key(19) });
  assert.equal(single.instructions.length, 1); assert.equal(single.instructions[0]!.data[2], 0);
  const big = planMimirV1ClassicCreation({ ...shape(4, 8, 5), finalLen: 16_567, feedId: key(19) });
  assert.deepEqual(big.instructions.map((i) => [i.data[0], i.data[0] === 94 ? new DataView(i.data.buffer).getUint32(2, true) : i.data[2]]), [[93, 1], [94, 16_567], [93, 2]]);
  assert.equal(big.instructions[2]!.accounts.at(-1)!.address, "Sysvar1nstructions1111111111111111111111111");
}

// Refresh metas (SPEC §4.4): tag89 1 src = 6, SOL-quoted = 10; tag87 N=2 = 14, N=5 = 26.
{
  const req89 = (c: number, s: number) => ({ feedId: new Uint8Array(32).fill(7), declaredMaxSnapshotAge: 150, previousSnapshotRevision: 0n, nextSnapshotRevision: 1n,
    componentCount: c, sourceSetRevision: 1n, planHash: new Uint8Array(32).fill(9), converterSourceCount: s, feedConfigRevision: 1n, ringNewestSlots: Array(c + s).fill(0n) });
  const vec = (k: number) => Array.from({ length: k }, () => Array.from({ length: 4 }, () => key(next++)));
  const t89 = buildMimirV1FusedClassicRefreshInstruction({ programId: program, feed: key(11), registry: key(15), sourceAccounts: vec(1), requiresInstructionsSysvar: false, request: req89(1, 0) });
  assert.equal(t89.accounts.length, 6); assert.deepEqual(t89.accounts[0], { address: key(11), isSigner: false, isWritable: true }); assert.equal(t89.data[0], 89);
  assert.equal(buildMimirV1FusedClassicRefreshInstruction({ programId: program, feed: key(11), registry: key(15), sourceAccounts: vec(2), requiresInstructionsSysvar: false, request: req89(1, 1) }).accounts.length, 10);
  const req87 = (n: number) => ({ compositeFeedId: new Uint8Array(32).fill(8), expectedConfigRevision: 1n, previousSnapshotRevision: 0n, nextSnapshotRevision: 1n,
    componentSourceConfigRevisions: Array(n).fill(1n), maxRefreshFeeLamports: 0n, componentRingNewestSlots: Array(n).fill(0n), converterRingNewestSlots: [] });
  for (const [n, metas] of [[2, 14], [5, 26]] as const) {
    const t87 = buildMimirV1FusedCompositeRefreshInstruction({ programId: program, payer: key(10), composite: key(20), registry: key(15), adminConfig: key(14), treasury: key(21),
      componentAccounts: vec(n), converterAccounts: [], requiresInstructionsSysvar: false, request: { ...req87(n), maxRefreshFeeLamports: 1n } });
    assert.equal(t87.accounts.length, metas); assert.deepEqual(t87.accounts[1], { address: key(20), isSigner: false, isWritable: true }); assert.equal(t87.data[0], 87);
  }
}
console.log("v1Builders ok");
