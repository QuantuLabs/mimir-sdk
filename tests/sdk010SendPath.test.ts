// Mode-7 send path: per-transaction fee, checks before each send, partial failures, program-bound retry classes, regroup on rebuild.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock } from "node:test";
import bs58 from "bs58";
import { Keypair } from "@solana/web3.js";
import { getCompiledTransactionMessageDecoder } from "@solana/transaction-messages";
import { getTransactionDecoder } from "@solana/transactions";
import { normaliseWallet } from "../src/wallet.js";
import { v1RegistryAccount } from "./helpers/staticConnection.js";

const HBYR = "hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR", OTHER = "11111111111111111111111111111112";
const payer = Keypair.fromSeed(new Uint8Array(32).fill(9)).publicKey.toBase58();
const { compileMimirBetaTransactionV1 } = await import("../src/beta/transactionV1.js");
// A transaction whose instructions name the children it refreshes (by a label byte); `program` lets the last ix be a caller program.
const tx = async (label: string, kids: number[], tag: number, fee: bigint, extra?: string) => Object.assign(await compileMimirBetaTransactionV1({ feePayer: payer as never,
  recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 9n,
  instructions: [...kids.map((k) => ({ programAddress: HBYR as never, accounts: [{ address: Keypair.fromSeed(new Uint8Array(32).fill(k)).publicKey.toBase58() as never, isSigner: false, isWritable: true }], data: Uint8Array.of(89, k) })),
    { programAddress: (extra ?? HBYR) as never, accounts: [{ address: payer as never, isSigner: true, isWritable: true }], data: Uint8Array.of(tag) }] }),
  { label, kids, mimirFee: { refreshFeeLamports: fee, classicRefreshFeeLamports: 5_000, writesPayer: false } });

type Tx = Awaited<ReturnType<typeof tx>>;
let plans: (() => Promise<Tx & { pre: Tx[]; childAgeSlots: number }>)[] = [];
let sims: unknown[] = [], outcomes: string[] = [], regFee = 5_000, slot = 100n, debits: bigint[] = [], kit = false, admit = false;
const events: string[] = [], sent: string[] = [];
const facadeUrl = new URL("../src/create/facade.ts", import.meta.url), facade = await import(facadeUrl.href);
// With `kit`, the simulation goes through the real Kit RPC and its JSON decoder; with `admit`, the wallet answer goes through the real admission.
const real = facade.facadeRpc("http://rpc");
globalThis.fetch = (async (_url: unknown, init: { body: string }) => { events.push("sim"); return new Response(JSON.stringify({ jsonrpc: "2.0", id: JSON.parse(init.body).id,
  result: { context: { slot: 100 }, value: { err: sims.shift() ?? null, logs: [], accounts: null } } }), { headers: { "content-type": "application/json" } }); }) as never;
mock.module(facadeUrl.href, { namedExports: { ...facade,
  freshPriceTransaction: async () => { events.push("build"); return plans.shift()!(); },
  admitSigned: async (t: Tx, p: string, w: Uint8Array) => admit ? facade.admitSigned(t, p, w) : ({ admission: { serializedMessage: t.serializedMessage }, signature: t.label }),
  submit: async (_r: unknown, _w: unknown, _s: unknown, signature: string) => { events.push(`submit:${signature}`); sent.push(signature); return { outcome: outcomes.shift() ?? "confirmed", slot }; },
  facadeRpc: () => ({
    simulateTransaction: (...a: unknown[]) => kit ? real.simulateTransaction(...a) : ({ send: async () => { events.push("sim"); return { value: { err: sims.shift() ?? null, accounts: [{ lamports: 1_000_000_000n - (debits.shift() ?? 0n) }] } }; } }),
    getBalance: () => ({ send: async () => ({ value: 1_000_000_000n }) }),
    getAccountInfo: () => ({ send: async () => { events.push("reg"); return { value: { data: [v1RegistryAccount(regFee).data, "base64"] } }; } }),
    getSlot: () => ({ send: async () => slot }),
  }),
} });
const { Mimir } = await import("../src/root.js");
const reviews: string[] = [];
const wallet = { address: payer, sign: async (step: { index: number; of: number; review: { debitSol: string; networkFeeSol: string }; transaction: { serializedTransaction: Uint8Array } }) => {
  reviews.push(`${step.index}/${step.of}:${Math.round((Number(step.review.debitSol) - Number(step.review.networkFeeSol)) * 1e9)}`); events.push("sign");
  return step.transaction.serializedTransaction;
} };
const mimir = new Mimir({ wallet, rpc: "http://rpc" });
const reset = () => { events.length = 0; sent.length = 0; reviews.length = 0; sims = []; outcomes = []; regFee = 5_000; slot = 100n; debits = []; kit = false; admit = false; };
const plan = (pre: [string, number[], bigint][], last: [number[], bigint], extra?: string) => async () =>
  Object.assign(await tx("last", last[0], 87, last[1], extra), { pre: await Promise.all(pre.map(([l, k, f]) => tx(l, k, 89, f))), childAgeSlots: 16 });
const out: Record<string, unknown> = {};

// 1. M-1 + M-3: per-transaction fee in each review, every approval before any send, each tx checked (sim + registry) right before it is sent.
reset(); debits = [29_000n, 24_000n, 22_000n];  // each = its own fee + 5,000 + 14,000 priority
plans = [plan([["g0", [1, 2], 10_000n], ["g1", [3], 5_000n]], [[4], 3_000n])];
await mimir.sendWithFreshPrice("IDX", []);
out.order = events.join(" "); out.reviews = [...reviews];
assert.deepEqual(reviews, ["1/3:10000", "2/3:5000", "3/3:3000"]);
assert.equal(events.join(" "), "build sign sign sign sim reg submit:g0 sim reg submit:g1 sim reg submit:last");

// 2. M-1: a registry raise between build and the first send: refused before anything is sent, on the retry too.
reset(); regFee = 6_000;
plans = [plan([["g0", [1, 2], 10_000n]], [[3], 0n]), plan([["g0", [1, 2], 10_000n]], [[3], 0n])];
const raise = await mimir.sendWithFreshPrice("IDX", []).then(() => null, (e: { code: string; message: string; retry: string }) => `${e.code}/${e.retry}: ${e.message}`);
out.raise = raise; out.raiseSent = [...sent];
assert.match(raise!, /changed from 5000 to 6000/); assert.deepEqual(sent, []);

// 3. M-1: the last tx is bounded by its own fee only: a debit of pre-fee + last-fee on the last tx is refused.
reset(); debits = [29_000n, 32_000n, 32_000n];  // last: its own 22,000 + the pre group's 10,000
plans = [plan([["g0", [1, 2], 10_000n]], [[3], 3_000n]), plan([["g0", [1, 2], 10_000n]], [[3], 3_000n])];
const bound = await mimir.sendWithFreshPrice("IDX", []).then(() => null, (e: { message: string }) => e.message);
out.lastBound = bound; out.lastBoundSent = [...sent];
assert.match(bound!, /above the/);

// 4. Partial failure: the group lands, the last tx lands and fails: no re-send, a terminal error.
reset(); outcomes = ["confirmed", "failed"];
plans = [plan([["g0", [1, 2], 10_000n]], [[3], 0n])];
const failed = await mimir.sendWithFreshPrice("IDX", []).then(() => null, (e: { code: string; retry: string; message: string }) => `${e.code}/${e.retry}: ${e.message}`);
out.lastFailed = failed; out.lastFailedSent = [...sent];
assert.deepEqual(sent, ["g0", "last"]);

// 5. Partial failure: a pre group lands and fails on chain.
reset(); outcomes = ["failed"];
plans = [plan([["g0", [1, 2], 10_000n]], [[3], 0n])];
out.preFailed = await mimir.sendWithFreshPrice("IDX", []).then(() => null, (e: { code: string; retry: string; message: string }) => `${e.code}/${e.retry}: ${e.message}`);

// 6. The last tx refused on the retry after the group landed within K: the error says the children landed; the group is sent once.
reset(); sims = [null, { InstructionError: [2, { Custom: 50 }] }, { InstructionError: [2, { Custom: 50 }] }];
plans = [plan([["g0", [1, 2], 10_000n]], [[3], 0n]), plan([["g0", [1, 2], 10_000n]], [[3], 0n])];
out.retryStale = await mimir.sendWithFreshPrice("IDX", []).then(() => null, (e: { code: string; retry: string; message: string }) => `${e.code}/${e.retry}: ${e.message}`);
out.retryStaleSent = [...sent];
assert.deepEqual(sent, ["g0"]);

// 7. Retry class: Custom 3 from the caller's own (non-Mimir) instruction on the rebuilt tx is classed "never" (program id not checked).
reset(); sims = [{ InstructionError: [0, { Custom: 3 }] }, { InstructionError: [0, { Custom: 3 }] }];
plans = [plan([], [[], 0n], OTHER), plan([], [[], 0n], OTHER)].map((p) => async () => Object.assign(await p(), { pre: [] }));
out.foreignCustom3 = await mimir.sendWithFreshPrice("IDX", []).then(() => null, (e: { code: string; retry: string; message: string }) => `${e.code}/${e.retry}: ${e.message}`);
assert.match(out.foreignCustom3 as string, /\/now:/);

// 8. Regroup on rebuild: attempt 0 lands g0 {1,2}, g1 {3,4} is refused; the rebuilt plan packs {1,2,3} first. skip counts groups (1),
//    so child 3, which never landed, is skipped and never refreshed before the index.
reset(); sims = [null, { InstructionError: [0, { Custom: 46 }] }];
plans = [plan([["g0", [1, 2], 10_000n], ["g1", [3, 4], 10_000n]], [[], 0n]), plan([["h0", [1, 2, 3], 15_000n], ["h1", [4], 5_000n]], [[], 0n])];
await mimir.sendWithFreshPrice("IDX", []);
out.regroupSent = [...sent];
const refreshed = new Set([1, 2, 3, 4]);  // g0 + h0 + h1
out.regroupChildNeverRefreshed = [1, 2, 3, 4].filter((k) => !refreshed.has(k));
assert.deepEqual(sent, ["g0", "h0", "h1", "last"], "fixed: h0 holds child 3, which never landed, so it is sent");

// 9. Mimir's own refresh refused with the same window code after the rebuild: a permanent program error (never), named in words; PLAN_STALE stays "now".
reset(); sims = [{ InstructionError: [0, { Custom: 46 }] }, { InstructionError: [0, { Custom: 46 }] }];
plans = [plan([], [[1], 0n]), plan([], [[1], 0n])];
const again = await mimir.sendWithFreshPrice("IDX", []).then(() => null, (e: { code: unknown; retry: string; message: string; cause?: unknown }) => e);
assert.deepEqual([again?.code, again?.retry, again?.message, again?.cause, sent], [46, "never", "the signed transaction is refused again after a rebuild (InvalidSourceConfig); it was not sent",
  { InstructionError: [0, { Custom: 46 }] }, []]);

// 10. The same refusal read through the Kit decoder (each JSON number a bigint): still Mimir's own window code, refused again.
reset(); kit = true; sims = [{ InstructionError: [0, { Custom: 46 }] }, { InstructionError: [0, { Custom: 46 }] }];
plans = [plan([], [[1], 0n]), plan([], [[1], 0n])];
const decoded = await mimir.sendWithFreshPrice("IDX", []).then(() => null, (e: { code: unknown; retry: string; message: string }) => e);
assert.deepEqual([decoded?.code, decoded?.retry, decoded?.message, sent], [46, "never", "the signed transaction is refused again after a rebuild (InvalidSourceConfig); it was not sent", []]);

// 11. A wallet that raises the TxV1 priority fee 14,000 -> 140,000 and appends its payer assertion (Solflare on mainnet, its real guard bytes):
//     admitted, bounded by the fee it signed, sent; one lamport above that fee is still refused and nothing is sent.
const solflareWire = Buffer.from(JSON.parse(readFileSync(new URL("./fixtures/solflareGuardOneSignerV1.json", import.meta.url), "utf8")).enrichedTxBase64, "base64");
const payerGuard = Uint8Array.from((getCompiledTransactionMessageDecoder().decode(getTransactionDecoder().decode(solflareWire).messageBytes) as unknown as
  { instructionPayloads: { instructionData: Uint8Array }[] }).instructionPayloads.at(-1)!.instructionData);
const key = normaliseWallet(Keypair.fromSeed(new Uint8Array(32).fill(9))), wires: Uint8Array[] = [];
const solflare = new Mimir({ rpc: "http://rpc", wallet: { address: payer, sign: async (step: { transaction: { instructions: readonly unknown[] } }) => {
  wires.push(await key.sign(await compileMimirBetaTransactionV1({ feePayer: payer as never, recentBlockhash: "11111111111111111111111111111111", lastValidBlockHeight: 9n,
    priorityFeeLamports: 140_000n, instructions: [...step.transaction.instructions as never[],
      { programAddress: "L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95" as never, accounts: [{ address: payer as never, isSigner: true, isWritable: true }], data: payerGuard }] })));
  return wires.at(-1)!;
} } });
reset(); admit = true; debits = [148_000n, 148_000n];  // 3,000 Mimir fee + 5,000 + the 140,000 the wallet signed
plans = [plan([], [[1], 3_000n]), plan([], [[1], 3_000n])];
const raised = await solflare.sendWithFreshPrice("IDX", []).catch((e: Error) => e.message);
assert.deepEqual([raised, sent], [{ signature: bs58.encode(wires[0]!.subarray(-64)), slot: 100n }, [bs58.encode(wires[0]!.subarray(-64))]]);
reset(); admit = true; debits = [148_001n, 148_001n];
plans = [plan([], [[1], 3_000n]), plan([], [[1], 3_000n])];
await assert.rejects(solflare.sendWithFreshPrice("IDX", []), (e: { code: string; message: string }) =>
  e.code === "PLAN_STALE" && e.message === "the payer would pay 148001 lamports, above the 148000 planned; it was not sent");
assert.deepEqual(sent, []);

// 12. The first build answers busy (Mimir 15, now) once: built again silently, then signed and sent. Once a child landed, a busy rebuild
//     reaches the caller at once.
const { MimirError } = await import("../src/easy/error.js");
const busyOnce = async () => { throw new MimirError(15, "Mimir program error 15 (StaleSourceActivity)", "now"); };
reset();
plans = [busyOnce as never, plan([], [[1], 0n])];
const rebuilt = await mimir.sendWithFreshPrice("IDX", []).then((r) => r.signature, (e: { code: unknown; retry: string }) => `${e.code}/${e.retry}`);
assert.deepEqual([rebuilt, events.join(" ")], ["last", "build build sign sim reg submit:last"]);
reset(); sims = [null, { InstructionError: [2, { Custom: 50 }] }];
plans = [plan([["g0", [1, 2], 10_000n]], [[3], 0n]), busyOnce as never, plan([["g0", [1, 2], 10_000n]], [[3], 0n])];
const afterSend = await mimir.sendWithFreshPrice("IDX", []).then(() => null, (e: { code: unknown; retry: string; message: string }) => `${e.code}/${e.retry}/${/landed and were paid/.test(e.message)}`);
assert.deepEqual([afterSend, sent, events.filter((e) => e === "build").length], ["15/now/true", ["g0"], 2]);
// A rebuild refused with its own fields after a landed child keeps them and names the paid child.
reset(); sims = [null, { InstructionError: [2, { Custom: 50 }] }];
const inner = new Error("65 keys"), size = { keys: 65, bytes: null, maxKeys: 64, maxBytes: 1232 };
plans = [plan([["g0", [1, 2], 10_000n]], [[3], 0n]), (async () => { throw new MimirError("TRANSACTION_TOO_LARGE", "the last transaction needs 65 accounts", "never", { cause: inner, components: ["F1"], size }); }) as never];
const large = await mimir.sendWithFreshPrice("IDX", []).then(() => null, (e: InstanceType<typeof MimirError>) => e);
assert.deepEqual([large?.code, large?.retry, large?.hint, large?.cause, large?.components, large?.size, large?.message, sent], ["TRANSACTION_TOO_LARGE", "never",
  "Remove the component or pool the error names (components, pools), or pick pools on fewer accounts.", inner, ["F1"], size, "the last transaction needs 65 accounts; child refreshes g0 landed and were paid", ["g0"]]);

console.log(JSON.stringify(out, null, 1));
console.log("sendPath PoC: done");
