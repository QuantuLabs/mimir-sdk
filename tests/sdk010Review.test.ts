// Mode-7 2-transaction send (per-group fee, checks before each send, approvals up front, no re-send within K), child order,
// skipSend « reduced security » label, window-refusal helper default program.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock } from "node:test";
import bs58 from "bs58";
import { Keypair } from "@solana/web3.js";
import { v1RegistryAccount } from "./helpers/staticConnection.js";

const HBYR = "hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR";
const kp = Keypair.fromSeed(new Uint8Array(32).fill(7)), payer = kp.publicKey.toBase58();
const { compileMimirBetaTransactionV1 } = await import("../src/beta/transactionV1.js");
const tx = (tag: number) => compileMimirBetaTransactionV1({ feePayer: payer as never, recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 9n,
  instructions: [{ programAddress: "11111111111111111111111111111112" as never, accounts: [], data: Uint8Array.of(0) },
    { programAddress: HBYR as never, accounts: [{ address: payer as never, isSigner: true, isWritable: true }], data: Uint8Array.of(tag) }] });

// --- mocks: facade (send path + split), refresh preparers (child order) ---
const events: string[] = [];
let debits: bigint[] = [], errs: unknown[] = [], slot = 100n;
const landedSlot = 100n;
const facadeUrl = new URL("../src/create/facade.ts", import.meta.url), facade = await import(facadeUrl.href);
mock.module(facadeUrl.href, { namedExports: { ...facade,
  freshPriceTransaction: async () => {
    events.push("build");
    const pre = Object.assign(await tx(89), { isPre: true, mimirFee: { refreshFeeLamports: 15_000n, classicRefreshFeeLamports: 5_000, writesPayer: false } });
    return Object.assign(await tx(87), { mimirFee: { refreshFeeLamports: 0n, classicRefreshFeeLamports: 5_000, writesPayer: false }, pre: [pre], childAgeSlots: 16 });
  },
  admitSigned: async (t: { isPre?: boolean; serializedMessage: Uint8Array }) => ({ admission: { serializedMessage: t.serializedMessage }, signature: `sig-${t.isPre ? "pre" : "last"}` }),
  submit: async (_r: unknown, _w: unknown, _s: unknown, signature: string) => { events.push(`submit:${signature}`); return { outcome: "confirmed", slot: landedSlot }; },
  landedBuy: async () => null,
  facadeRpc: () => ({
    simulateTransaction: () => ({ send: async () => { events.push("simulate"); return { value: { err: errs.shift() ?? null, accounts: [{ lamports: 1_000_000_000n - (debits.shift() ?? 0n) }] } }; } }),
    getBalance: () => ({ send: async () => ({ value: 1_000_000_000n }) }),
    getAccountInfo: () => ({ send: async () => { events.push("registry-read"); return { value: { data: [v1RegistryAccount(5_000).data, "base64"] } }; } }),
    getSlot: () => ({ send: async () => slot }),
  }),
} });
const fx = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/v1Refresh/${name}`, import.meta.url), "utf8"));
const f = fx("composite_n2.json"), clmm = fx("sol_usdc_clmm.json");
const refreshUrl = new URL("../src/v1/refresh.ts", import.meta.url), refresh = await import(refreshUrl.href);
const prep = (tag: number) => async (_c: unknown, feed: string) => ({
  instruction: { programAddress: HBYR, accounts: [{ address: feed, isSigner: false, isWritable: true }], data: Uint8Array.of(tag) },
  computeUnitLimit: 100_000, contextSlot: 1n, classicRefreshFeeLamports: 0, refreshFeeLamports: 0n });
mock.module(refreshUrl.href, { namedExports: { ...refresh, prepareMimirV1ClassicRefresh: prep(89), prepareMimirV1CompositeRefresh: prep(87) } });

const { Mimir } = await import("../src/root.js");
const reviews: { index: number; of: number; debitSol: string; networkFeeSol: string }[] = [];
const wallet = { address: payer, sign: async (step: { index: number; of: number; review: { debitSol: string; networkFeeSol: string }; transaction: { serializedTransaction: Uint8Array } }) => {
  reviews.push({ index: step.index, of: step.of, ...step.review }); events.push("sign");
  return step.transaction.serializedTransaction;
} };
const mimir = new Mimir({ wallet, rpc: "http://rpc" });
const fee = (r: { debitSol: string; networkFeeSol: string }) => Math.round((Number(r.debitSol) - Number(r.networkFeeSol)) * 1e9);

// M-1: each group shows and is bounded by its own Mimir fee; the pre group is checked before it is sent. M-3: approvals up front.
{
  debits = [20_000n, 5_000n];
  assert.deepEqual(await mimir.sendWithFreshPrice("IDX", []), { signature: "sig-last", slot: 100n });
  assert.deepEqual(reviews.map((r) => [r.index, r.of, fee(r)]), [[1, 2, 15_000], [2, 2, 0]], "pre review = its 3 child fees; last = its own");
  assert.deepEqual(events, ["build", "sign", "sign", "simulate", "registry-read", "submit:sig-pre", "simulate", "registry-read", "submit:sig-last"]);
}
// M-1: a pre group debiting above its own plan is refused before it is sent.
{
  events.length = 0; reviews.length = 0; debits = [1_000_000n, 1_000_000n];
  await assert.rejects(mimir.sendWithFreshPrice("IDX", []), /would pay 1000000 lamports, above the \d+ planned/);
  assert.ok(!events.some((e) => e.startsWith("submit")), "nothing sent");
}
// M-3: the last transaction fails its signed simulation after the group landed: the rebuild does not re-send the group within K.
{
  events.length = 0; reviews.length = 0; debits = [20_000n]; errs = [null, { InstructionError: [2, { Custom: 50 }] }]; slot = 105n;
  await mimir.sendWithFreshPrice("IDX", []);
  assert.equal(events.filter((e) => e === "submit:sig-pre").length, 1, "the landed group is not re-sent");
  assert.deepEqual(reviews.map((r) => [r.index, r.of]), [[1, 2], [2, 2], [1, 1]]);
  // Past K, the group is sent again.
  events.length = 0; reviews.length = 0; debits = [20_000n, 5_000n, 20_000n]; errs = [null, { InstructionError: [2, { Custom: 50 }] }]; slot = 200n;
  await mimir.sendWithFreshPrice("IDX", []);
  assert.equal(events.filter((e) => e === "submit:sig-pre").length, 2, "past K the group is sent again");
}
// L-2: the same window refusal on the rebuilt transaction is permanent.
{
  events.length = 0; errs = [{ InstructionError: [1, { Custom: 46 }] }, { InstructionError: [1, { Custom: 46 }] }];
  await assert.rejects(mimir.sendWithFreshPrice("IDX", []), (e: { retry: string }) => e.retry === "never");
  // Not when attempt 0 failed with another code, nor when the failing instruction is not Mimir's (0 = a foreign program).
  errs = [{ InstructionError: [1, { Custom: 50 }] }, { InstructionError: [1, { Custom: 46 }] }];
  await assert.rejects(mimir.sendWithFreshPrice("IDX", []), (e: { retry: string }) => e.retry === "now");
  errs = [{ InstructionError: [0, { Custom: 3 }] }, { InstructionError: [0, { Custom: 3 }] }];
  await assert.rejects(mimir.sendWithFreshPrice("IDX", []), (e: { retry: string }) => e.retry === "now");
}

// L-1: a child listed after its index is still refreshed first.
{
  const C = await import("../src/v1/layout/common.js"), K = await import("../src/v1/layout/classic.js"), X = await import("../src/v1/layout/composite.js");
  const INDEX = f.request.composite as string, CHILD = clmm.request.feed as string;
  const data = Uint8Array.from(Buffer.from(f.accounts[INDEX].data, "base64"));
  const row0 = X.ROWS_AT_FIXED + X.ROWS_AT_PER_COMPONENT * 2;
  data[row0 + C.ROW_DESCRIPTOR + C.D_MODE] = C.MODE_CHILD_SNAPSHOT; data[row0 + C.ROW_DESCRIPTOR + C.D_ADAPTER_TYPE] = C.SOURCE_ADAPTER_MIMIR_CHILD;
  data[row0 + C.ROW_DESCRIPTOR + C.D_EXTERNAL_WIDTH] = 1;
  data[row0 + C.ROW_SOURCE + K.SRC_OFFSET_ADAPTER_TYPE] = C.SOURCE_ADAPTER_MIMIR_CHILD;
  data.set(bs58.decode(CHILD), row0 + C.ROW_SOURCE + K.SRC_OFFSET_POOL_OR_MARKET);
  const accounts: Record<string, { owner: string; executable: boolean; data: string }> = {
    [INDEX]: { ...f.accounts[INDEX], data: Buffer.from(data).toString("base64") }, [CHILD]: clmm.accounts[CHILD] };
  globalThis.fetch = (async (_: unknown, init: { body: string }) => {
    const { params } = JSON.parse(init.body);
    return new Response(JSON.stringify({ result: { context: { slot: f.slot }, value: params[0].map((k: string) => ({ ...accounts[k], data: [accounts[k]!.data, "base64"] })) } }));
  }) as typeof fetch;
  const { refreshInstructions } = await import("../src/easy/index.js");
  const order = (r: { readonly instructions: readonly { readonly data: Uint8Array; readonly accounts: readonly { readonly address: string }[] }[] }) =>
    r.instructions.map((x) => `${x.data[0]}:${x.accounts[0]!.address === INDEX ? "INDEX" : "CHILD"}`);
  for (const feeds of [[INDEX], [INDEX, CHILD], [CHILD, INDEX]]) {
    assert.deepEqual(order(await refreshInstructions(feeds, { payer: f.request.payer, rpc: "http://rpc" })), ["89:CHILD", "87:INDEX"], feeds.join(","));
  }
}

// A requested child keeps its place in the last transaction, just before its index, while an unrequested one is refreshed first.
{
  const C = await import("../src/v1/layout/common.js"), K = await import("../src/v1/layout/classic.js"), { decodeV1CompositeFeed } = await import("../src/v1/decoders.js");
  const two = fx("usdc_2src_clmm_orca.json"), INDEX = f.request.composite as string, A = clmm.request.feed as string, B = two.request.feed as string;
  const data = Uint8Array.from(Buffer.from(f.accounts[INDEX].data, "base64"));
  const at = decodeV1CompositeFeed(data).rows.map((r) => Buffer.from(data).indexOf(Buffer.from(r.source)) - C.ROW_SOURCE);
  for (const [i, child] of [[0, A], [1, B]] as const) {
    data[at[i]! + C.ROW_DESCRIPTOR + C.D_MODE] = C.MODE_CHILD_SNAPSHOT; data[at[i]! + C.ROW_DESCRIPTOR + C.D_ADAPTER_TYPE] = C.SOURCE_ADAPTER_MIMIR_CHILD;
    data[at[i]! + C.ROW_DESCRIPTOR + C.D_EXTERNAL_WIDTH] = 1; data[at[i]! + C.ROW_SOURCE + K.SRC_OFFSET_ADAPTER_TYPE] = C.SOURCE_ADAPTER_MIMIR_CHILD;
    data.set(bs58.decode(child), at[i]! + C.ROW_SOURCE + K.SRC_OFFSET_POOL_OR_MARKET);
  }
  const accounts: Record<string, { owner: string; executable: boolean; data: string }> = {
    [INDEX]: { ...f.accounts[INDEX], data: Buffer.from(data).toString("base64") }, [A]: clmm.accounts[A], [B]: two.accounts[B] };
  globalThis.fetch = (async (_: unknown, init: { body: string }) => {
    const { params } = JSON.parse(init.body);
    return new Response(JSON.stringify({ result: { context: { slot: f.slot }, value: params[0].map((k: string) => ({ ...accounts[k], data: [accounts[k]!.data, "base64"] })) } }));
  }) as typeof fetch;
  const { refreshInstructions } = await import("../src/easy/index.js");
  const names = (ixs: readonly { readonly data: Uint8Array; readonly accounts: readonly { readonly address: string }[] }[]) =>
    ixs.map((x) => `${x.data[0]}:${({ [INDEX]: "INDEX", [A]: "A", [B]: "B" } as Record<string, string>)[x.accounts[0]!.address]}`);
  const alongside = [{ programAddress: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr" as never, data: Uint8Array.of(1),
    accounts: Array.from({ length: 59 }, (_, i) => ({ address: bs58.encode(Uint8Array.from({ length: 32 }, (_, j) => j === 0 ? i + 1 : 9)) as never, isSigner: false, isWritable: false })) }];
  for (const feeds of [[A, INDEX], [INDEX, A]]) {
    const r = await refreshInstructions(feeds, { payer: f.request.payer, rpc: "http://rpc", alongside });
    assert.deepEqual([names(r.instructions), r.pre?.map(names)], [["89:A", "87:INDEX"], [["89:B"]]], feeds.join(","));
  }
  const wide = [{ ...alongside[0]!, accounts: [...alongside[0]!.accounts, { address: bs58.encode(new Uint8Array(32).fill(8)) as never, isSigner: false, isWritable: false }] }];
  await assert.rejects(refreshInstructions([A, INDEX], { payer: f.request.payer, rpc: "http://rpc", alongside: wide }),
    (e: { code?: string; retry?: string; size?: { keys: number; maxKeys: number } }) => e.code === "TRANSACTION_TOO_LARGE" && e.retry === "never" && e.size?.keys === 65 && e.size.maxKeys === 64);
  // The caller's own compute-unit limit is merged once, never counted beside the planner's; a refresh without children is measured too.
  const { withFreshPrice } = await import("../src/easy/index.js");
  const { buildMimirBetaComputeUnitLimitInstruction: limit } = await import("../src/beta/liveAbi.js");
  const user = { ...alongside[0]!, accounts: [] };
  const merged = await withFreshPrice({ feeds: [INDEX], instructions: [limit(200_000), user], payer: f.request.payer, rpc: "http://rpc" });
  assert.deepEqual([merged.computeUnitLimit, names(merged.instructions.slice(1, -1)), merged.instructions.filter((x) => x.programAddress === "ComputeBudget111111111111111111111111111111").length],
    [500_000, ["89:A", "89:B", "87:INDEX"], 1]);
  const many = { ...user, accounts: [...wide[0]!.accounts, ...[1, 2, 3, 4].map((t) => ({ address: bs58.encode(new Uint8Array(32).fill(t)) as never, isSigner: false, isWritable: false }))] };
  await assert.rejects(withFreshPrice({ feeds: [A], instructions: [many], payer: f.request.payer, rpc: "http://rpc" }),
    (e: { code?: string; size?: { keys: number; maxKeys: number } }) => e.code === "TRANSACTION_TOO_LARGE" && e.size!.keys > 64 && e.size!.maxKeys === 64);
  // Over 64 instructions does not fit either: the children go first when the index fits with the caller's instructions, and a refresh
  // with too many instructions beside it is refused with its count.
  const { compileMimirBetaTransactionV1 } = await import("../src/beta/transactionV1.js");
  const split = await withFreshPrice({ feeds: [INDEX], instructions: [limit(200_000), ...Array<typeof user>(62).fill(user)], payer: f.request.payer, rpc: "http://rpc" });
  const sent = await Promise.all([...split.pre ?? [], split.instructions].map((instructions) => compileMimirBetaTransactionV1({ instructions, feePayer: f.request.payer,
    recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0n, keepComputeUnitLimitInstruction: true })));
  assert.deepEqual([split.pre?.map(names), names(split.instructions.slice(1, 2)), sent.map((t) => t.instructions.length)], [[["89:A", "89:B"]], ["87:INDEX"], [2, 64]]);
  await assert.rejects(withFreshPrice({ feeds: [A], instructions: [limit(200_000), ...Array<typeof user>(64).fill(user)], payer: f.request.payer, rpc: "http://rpc" }),
    (e: { code?: string; retry?: string; message: string; size?: { instructions?: number; maxInstructions?: number } }) => e.code === "TRANSACTION_TOO_LARGE" && e.retry === "never"
      && e.size?.instructions === 65 && e.size.maxInstructions === 64 && /65 instructions/.test(e.message));
}

// M-2: the skipSend step carries the « reduced security » label and the listed pools it does not use.
{
  const t = await tx(93);
  const { serverStep } = await import("../src/split.js");
  const warning = "reduced security: the native price of Meteora DLMM cannot publish a Fresh first price now (...); the feed is created as spot";
  const notUsed = "not used: CNTP…nMue (Orca Whirlpool): Mimir reads Token-2022 tokens only from Raydium CLMM, Meteora DLMM and PumpSwap pools";
  const plan = { kind: "feed", feed: "Feed111111111111111111111111111111111111111", steps: [{ kind: "create+price", costLamports: 1n }], warnings: ["other", notUsed, warning] };
  const out = await serverStep({ args: {}, payer, rpcUrl: "http://rpc", rebroadcastMs: 1, plan: async () => plan as never, bound: async () => false, toUsdc: async (p) => p as never,
    prepare: async () => ({ kind: "create+price", transaction: t, review: { debitLamports: 1n, networkFeeLamports: 1n, firstPrice: true, reviewHash: t.messageHash } }) as never });
  assert.equal(out.state, "sign");
  assert.deepEqual(out.warnings, [notUsed, warning]);
}

// L-3: the window-refusal helper reads hBYr by default.
{
  const { isMimirWindowRefusal } = await import("../src/errors.js");
  const err = { message: "Simulation failed", logs: [`Program ${HBYR} invoke [1]`, `Program ${HBYR} failed: custom program error: 0x2e`] };
  assert.equal(isMimirWindowRefusal(err), true);
  assert.equal(isMimirWindowRefusal(new Error("Transaction simulation failed: custom program error: 0x3")), false, "the logs must name the failing program");
}

console.log("sdk010Review ok");
