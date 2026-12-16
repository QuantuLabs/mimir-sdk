// A dropped create or purchase, sent by the real runPlan and submit (Kit over fetch) while the finalized height lags confirmed by 2 blocks:
// the step expires at the commitment it waits for, EXPIRED answers now, the session rebuilds once (reusing a purchase that landed) and ends ready and empty.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import bs58 from "bs58";
const Real = await import("../src/create/facade.js");
const { compileMimirBetaTransactionV1: compileReal } = await import("../src/beta/transactionV1.js");
const H = await import("./support/sessionFlowHarness.js");
const { MimirError } = await import("../src/easy/error.js");
const { s, rpc, reset, resetDials, host, startSession, ata, realTx, apply, FAKE, WSOL, COLA, CREATE_DEBIT, TARIFF, rent, tokensOf } = H;

const LAG = 2n, MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", HBYR = "hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR";
// runPlan's last read is the priced feed through Kit: a real fresh mainnet account (the session's own checks read the harness's view of its feed).
const SOL_FEED = "F5fXuWuVFwBF3eBVtFkxXS5PMY651uVQ1bL4W4mse5Qj", FRESH_AT = 460_423_200;
const solFeed = (JSON.parse(readFileSync("tests/fixtures/hbyr/accounts.json", "utf8")) as { accounts: Record<string, { data: string }> }).accounts[SOL_FEED]!.data;
globalThis.WebSocket = class { onopen = null; onmessage = null; onerror = null; onclose = null; send() {} close() {} } as never;

type Step = { message: Uint8Array; tx: Exclude<Parameters<typeof apply>[1], number>; kind: string };
const mine: Step[] = [], landed = new Set<string>(), dropped: string[] = [];
let drop: string | undefined, nonce = 0;
const stepOf = (wire: Uint8Array) => mine.find((m) => m.message.every((b, i) => wire[i] === b))!;
/** A node's height at a commitment; none is finalized (Kit leaves the default out of its requests). */
const heightAt = (commitment = "finalized") => commitment === "finalized" ? s.height - LAG : s.height;
const finalizedFence = rpc.getLatestBlockhash;
rpc.getLatestBlockhash = ((cfg?: { commitment?: string }) => cfg?.commitment !== "finalized" ? finalizedFence() : ({ send: async () =>
  ({ context: { slot: heightAt("finalized") + 1n }, value: { blockhash: bs58.encode(new Uint8Array(32).fill(7)), lastValidBlockHeight: heightAt("finalized") + 150n } }) })) as never;
globalThis.fetch = (async (_url: unknown, init: { body: string }) => {
  const { id, method, params } = JSON.parse(init.body), context = { slot: s.height + 1n };
  let result: unknown;
  if (method === "getBlockHeight") { s.height += s.heightTick; result = heightAt(params?.[0]?.commitment); }
  else if (method === "getSlot") result = heightAt(params?.[0]?.commitment) + 1n;
  else if (method === "simulateTransaction") {
    const err = (() => { try { apply(s.chain, stepOf(Buffer.from(params[0], "base64")).tx); return null; } catch (e) { return String((e as Error).message); } })();
    result = { context, value: { err, logs: [] } };
  } else if (method === "sendTransaction") {
    const wire = Buffer.from(params[0], "base64"), m = stepOf(wire), sig = bs58.encode(wire.subarray(m.message.length, m.message.length + 64));
    if (drop === m.kind) { drop = undefined; dropped.push(sig); s.height = m.tx.lvbh; s.heightTick = 1n; }
    else if (!dropped.includes(sig) && !landed.has(sig)) { s.chain = apply(s.chain, m.tx); landed.add(sig); s.statuses.set(sig, "ok"); s.landed.push(m.kind); }
    result = sig;
  } else if (method === "getAccountInfo" && params[0] === SOL_FEED) {
    result = { context: { slot: FRESH_AT }, value: { lamports: 1, owner: HBYR, executable: false, rentEpoch: 0, space: Buffer.from(solFeed, "base64").length, data: [solFeed, "base64"] } };
  } else result = await (rpc as unknown as Record<string, (...a: unknown[]) => { send(): Promise<unknown> }>)[method]!(...params).send();
  return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }, (_k, v) => typeof v === "bigint" ? Number(v) : v), { headers: { "content-type": "application/json" } });
}) as never;

/** The step's real Transaction V1 (a memo carrying the session and its two token accounts) and what it does on the harness chain. */
const prepare = (session: string) => async (p: { steps: { kind: string }[] }, index: number) => {
  s.heightTick = 0n;
  const kind = p.steps[index]!.kind, [w, c] = [await ata(session, WSOL), await ata(session, COLA)];
  const data = kind === "buy-cola" ? { debit: 6_000_000 + 2 * Number(rent(165)), wsol: 1, cola: Number(TARIFF + 50_000n) } : { debit: Number(CREATE_DEBIT) - 10_000, burn: Number(TARIFF), feed: "priced" };
  const accounts = [{ address: session, isSigner: true, isWritable: true }, { address: w, isSigner: false, isWritable: true }, { address: c, isSigner: false, isWritable: true }];
  const lvbh = s.height + 150n;
  const transaction = await compileReal({ feePayer: session as never, recentBlockhash: bs58.encode(new Uint8Array(32).fill(Number(s.height % 250n))), lastValidBlockHeight: lvbh,
    instructions: [{ programAddress: MEMO as never, accounts: accounts as never, data: Uint8Array.of(++nonce) }] });
  const tx = { payer: session, signers: [session], instructions: [{ programAddress: FAKE, accounts, data: new TextEncoder().encode(JSON.stringify(data)) }], lvbh, kind };
  realTx(transaction.serializedMessage, tx); mine.push({ message: transaction.serializedMessage, tx, kind });
  return { kind, index, transaction, review: { debitLamports: BigInt(data.debit), networkFeeLamports: 5_000n,
    ...(kind === "buy-cola" ? { cola: { inputLamports: 6_000_000n, minimumOutRaw: TARIFF } } : { firstPrice: true, maxRefreshFeeLamports: 0n }) } } as never;
};
let creates = 0, last = 0n;
/** The session's create as `Mimir` runs it: the real runPlan, its receipt's error thrown with its own code and retry. */
const create = async (rec: { address: string }, plan: () => Promise<{ feed: string; ticker: string; steps: { kind: string }[] }>, sign: never, onStep: never, after: { kind: string }[]) => {
  creates++;
  const p = await plan();
  const r = await Real.runPlan({ ...p, feed: SOL_FEED, args: { payer: rec.address, rpc: "http://x" } } as never, prepare(rec.address), { sign, onStep, rebroadcastMs: 1, ...(after.length ? { after } : {}) } as never, ["createFeed", "planFeed"]);
  last = r.signatures.at(-1)?.slot ?? 0n;
  if (r.state === "ready" && r.price) return { state: "ready", ticker: p.ticker, feed: p.feed, signatures: r.signatures, cost: { sol: "0", lamports: 0n } };
  const e = r.error!;
  if (r.state === "pending") throw new MimirError("PENDING", e.message, "later", { cause: e });
  throw new MimirError(e.code, e.message, e.retry, { cause: e });
};

for (const kind of ["create+price", "buy-cola"]) {
  reset(); await resetDials(); creates = 0; dropped.length = 0; drop = kind;
  let session = "";
  const run = await startSession(host({ create, onStep: async (e: { kind: string; state: string; to?: string }) => { if (e.kind === "fund" && e.to) session = e.to; } } as never), "feed", { mint: `expired-${kind}` })
    .then((x) => x, (e) => e);
  assert.deepEqual([run.state ?? `${run.code}/${run.retry}: ${run.message}`, dropped.length, creates, s.landed, s.chain.has(session), tokensOf(session)],
    ["ready", 1, 2, ["buy-cola", "create+price", "transfer", "return"], false, 0], kind);
}
console.log("sessionFlow-expired-runplan ok");

// runPlan saw the priced step finalized; the session reads through its own RPC, where a node 2 slots behind that step answers any read not
// fenced past it, the feed missing or not priced yet: the transfer reads at the step's slot and the session ends ready and empty.
for (const old of ["missing", "unpriced"] as const) {
  reset(); await resetDials(); creates = 0; dropped.length = 0; drop = undefined; last = 0n;
  const [behind, restore] = H.patchSend("getAccountInfo", (r, [k, cfg]) => k !== H.FEED || !last || BigInt(cfg?.minContextSlot ?? 0) > last - 2n ? r
    : { context: { slot: last - 2n }, value: old === "missing" ? null : H.accountJson({ ...s.chain.get(H.FEED)!, data: H.feedData({ ...H.feedOf(s.chain.get(H.FEED)!.data), priced: false }) }) });
  behind();
  let session = "";
  const run = await startSession(host({ create, onStep: async (e: { kind: string; to?: string }) => { if (e.kind === "fund" && e.to) session = e.to; } } as never), "feed", { mint: `behind-${old}` })
    .then((x) => x, (e) => e);
  restore();
  assert.deepEqual([run.state ?? `${run.code}/${run.retry}: ${run.message}`, creates, s.landed, s.chain.has(session), tokensOf(session)],
    ["ready", 1, ["buy-cola", "create+price", "transfer", "return"], false, 0], old);
}
console.log("sessionFlow transfer read at the slot of the priced step: ok");
