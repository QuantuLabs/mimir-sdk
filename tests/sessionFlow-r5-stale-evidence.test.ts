// ROUND5 independent owner-fund stale-evidence check. Actual run.startSession; fake RPC only.
import assert from "node:assert/strict";
import bs58 from "bs58";
import { host, isolate, OWNER, OWNER_KEY, reset, rpc, s, startSession, store, SYSTEM, wallet } from "./support/sessionFlowHarness.js";

const probe = async (staleBalance: boolean, staleStatus: boolean, mode?: "malformed" | "unreadable" | "fresh-null" | "balance-below-fence" | "expired") => {
  await isolate();
  reset(); s.height = 1000n; s.heightTick = 0n;
  const original = { multi: rpc.getMultipleAccounts, status: rpc.getSignatureStatuses, send: rpc.sendTransaction };
  let prompts = 0, accepted = 0, sends = 0, session = "", staleRead = false, staleSig = false;
  const wires = new Set<string>();
  const balanceBefore = s.chain.get(OWNER)!.lamports;
  let staleFence = false;
  rpc.getMultipleAccounts = (keys, cfg) => {
    if (mode === "balance-below-fence" && !staleFence && (cfg as { minContextSlot?: unknown } | undefined)?.minContextSlot && keys[0] === session) {
      staleFence = true;
      return { send: async () => ({ context: { slot: 1149n }, value: [null] }) };
    }
    if (staleBalance && accepted === 1 && !staleRead && keys.length === 1 && keys[0] === session && cfg?.commitment === "finalized") {
      staleRead = true;
      return { send: async () => ({ context: { slot: 1149n }, value: [null] }) };
    }
    return original.multi(keys, cfg);
  };
  rpc.getSignatureStatuses = (sigs) => {
    if (mode && mode !== "expired" && !staleSig && accepted === 1) {
      staleSig = true;
      if (mode === "unreadable") return { send: async () => { throw new Error("status read failed"); } };
      return { send: async () => ({ context: { slot: s.height + 1n }, value: mode === "malformed" ? [{ owner: 1 }] : sigs.map(() => null) }) };
    }
    if (staleStatus && !staleSig && accepted === 1) {
      staleSig = true;
      return { send: async () => ({ context: { slot: 1149n }, value: sigs.map(() => null) }) };
    }
    return original.status(sigs);
  };
  rpc.sendTransaction = (wire, cfg) => ({ send: async () => {
    sends++;
    assert.notEqual(cfg.skipPreflight, true);
    const { Transaction } = await import("@solana/web3.js");
    const t = Transaction.from(Buffer.from(wire, "base64"));
    const sig = bs58.encode(t.signature!);
    assert.equal((await store.get(session))?.fund.signature, sig, "signature persisted before every send");
    if (wires.has(sig)) throw new Error("preflight: already processed");
    wires.add(sig); accepted++;
    if (mode === "expired" && accepted === 1) { s.height = 1151n; return sig; }
    const n = t.instructions[0]!.data.readBigUInt64LE(4);
    s.chain.get(OWNER)!.lamports -= n + 5000n;
    const a = s.chain.get(session) ?? { lamports: 0n, owner: SYSTEM, data: new Uint8Array() };
    a.lamports += n; s.chain.set(session, a); s.statuses.set(sig, "ok");
    // First wire landed in its last valid block 1150. Balance/status responses may be from a lagging replica at slot1149.
    // Height comes from a current replica at1151. Both contexts truthfully identify their observations.
    if (accepted === 1) s.height = 1151n;
    return sig;
  } });
  try {
    const signer = { ...wallet, legacy: async (wire: Uint8Array) => {
      prompts++;
      const { Transaction } = await import("@solana/web3.js");
      const t = Transaction.from(wire); session = t.instructions[0]!.keys[1]!.pubkey.toBase58();
      t.sign(OWNER_KEY); return { signed: t.serialize() };
    } };
    const result = await startSession(host({ wallet: signer as never }), "feed", { mint: "stale-rpc" });
    return { staleBalance, staleStatus, prompts, accepted, sends, state: result.state, ownerDebit: String(balanceBefore - s.chain.get(OWNER)!.lamports), retained: !!await store.get(session), sessionLamports: String(s.chain.get(session)?.lamports ?? 0n) };
  } finally { rpc.getMultipleAccounts = original.multi; rpc.getSignatureStatuses = original.status; rpc.sendTransaction = original.send; }
};
const controls = [await probe(false, false), await probe(true, false)];
const counterexample = await probe(true, true);
console.log(JSON.stringify({ controls, counterexample }));
assert.ok(controls.every((r) => r.prompts === 1 && r.accepted === 1 && r.state === "ready"));
assert.equal(counterexample.prompts, 1, "a stale status null must not prove an already-finalized payment absent and trigger a second approval");

for (const mode of ["malformed", "unreadable", "fresh-null", "balance-below-fence"] as const) {
  const r = await probe(true, false, mode);
  console.log(JSON.stringify({ mode, ...r }));
  assert.equal(r.prompts, 1, `${mode}: evidence short of a fenced exclusion opens no second prompt`);
  assert.equal(r.accepted, 1, mode);
  assert.equal(r.state, "ready", mode);
}
const expired = await probe(false, false, "expired");
console.log(JSON.stringify({ mode: "expired", ...expired }));
assert.equal(expired.prompts, 2, "a wire past its fence, null at the fence and short at the fence allows one controlled retry");
assert.equal(expired.accepted, 2);
assert.equal(expired.state, "ready");
console.log("sessionFlow-r5-stale-evidence ok");
