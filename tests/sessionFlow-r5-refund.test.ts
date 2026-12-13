// Current cleanup persisted a proven refund, then a subsequent completion read fails: must return explicit refund, not pending.
import assert from "node:assert/strict";
import { host, isolate, logged, reset, resumeSession, rpc, s, sessionOf, startSession, store } from "./support/sessionFlowHarness.js";

let failures = 0;
for (const failAfterPersist of [false, true]) {
  await isolate();
  reset(); s.height = 1_000n; s.heightTick = 0n; s.fundCalls = 0;
  s.dropKind = { kind: "return", mode: "expire" }; s.evil = "create";
  await startSession(host(), "feed", { mint: "G6-r5" }).catch((e) => e);
  s.evil = undefined; s.dropKind = undefined;
  const old = await sessionOf();
  s.dropKind = { kind: "create+price", mode: "nonfinal" };
  await startSession(host(), "feed", { mint: "G6-r5" }).catch((e) => e);
  s.dropKind = undefined; s.height += 400n;
  const original = rpc.getLatestBlockhash; let down = false;
  rpc.getLatestBlockhash = (() => down ? { send: async () => { throw new Error("completion offline AFTER proven-false persistence"); } } : original()) as typeof original;
  const h = host({ store: { ...logged, put: async (rec: any) => { await logged.put(rec); if (rec.address === old && rec.done && failAfterPersist) down = true; } } });
  let r; try { r = await resumeSession(h, old); } finally { rpc.getLatestBlockhash = original; }
  const o = (await store.get(old))!.outcome!;
  assert.equal(o.action, "refund"); assert.equal(o.finished, false); assert.equal(s.chain.has(old), false);
  assert.ok(BigInt(o.returnedLamports) > 0n); assert.equal(BigInt(o.returnedLamports), r.returnedLamports);
  const history = await resumeSession(host(), old);
  assert.equal(history.history?.action, "refund"); assert.equal(history.history?.finished, false);
  console.log(JSON.stringify({ failAfterPersist, action: r.action, finished: r.finished ?? "ABSENT", error: r.error?.code ?? "ABSENT", returnedLamports: String(r.returnedLamports), persistedAction: o.action, persistedFinished: o.finished, subsequentAction: history.action, historyRefund: history.history?.action === "refund" }));
  try { assert.equal(r.finished, false, "CURRENT proven refund must carry finished:false"); assert.equal(r.error?.code, "SESSION_REFUNDED"); }
  catch (e) { failures++; console.log("EXPECTED RED", (e as Error).message); }
}
assert.equal(failures, 0, `${failures} current-refund result contract failures`);
console.log("sessionFlow-r5-refund ok");
