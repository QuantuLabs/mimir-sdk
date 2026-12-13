// Route detection at call time: Backpack's getter, a sign-and-send-only wallet, a wallet-adapter `.wallet`; legacy `fund` signing.
import assert from "node:assert/strict";
import bs58 from "bs58";
import { LegacyFailure, normaliseWallet } from "../src/wallet.js";
import { Mimir } from "../src/mimir.js";
import { MimirError } from "../src/easy/error.js";

const address = bs58.encode(new Uint8Array(32).fill(3)), accounts = [{ address }];
const signed = Uint8Array.of(9, 9), sig = new Uint8Array(64).fill(5);
let connected = false;
const backpack = { name: "Backpack", accounts, features: { "solana:signTransaction": { version: "1.0.0", get supportedTransactionVersions() { return connected ? ["legacy", 0, 1] : ["legacy", 0]; },
  signTransaction: async () => [{ signedTransaction: signed }] } } };
const b = normaliseWallet(backpack), mb = new Mimir({ wallet: backpack });
assert.equal(b.signsV1!(), false, "before connect: legacy and v0 only");
assert.equal(mb.route, "session");
connected = true;
assert.equal(b.signsV1!(), true, "after connect: the getter now declares v1");
assert.equal(mb.route, "wallet", "read at call time, not at construction");

const sends: unknown[] = [];
const sendOnly = { name: "SendOnly", accounts, features: { "solana:signAndSendTransaction": { version: "1.0.0", supportedTransactionVersions: ["legacy", 0],
  signAndSendTransaction: async (x: unknown) => { sends.push(x); return [{ signature: sig }]; } } } };
const s = normaliseWallet(sendOnly);
assert.equal(s.signsV1!(), false);
assert.equal(new Mimir({ wallet: sendOnly }).route, "session");
assert.deepEqual(await s.legacy!(Uint8Array.of(1, 2)), { signature: bs58.encode(sig) }, "sign-and-send returns the sent signature");
assert.equal((sends[0] as { chain: string }).chain, "solana:mainnet");
await assert.rejects(s.sign({ serializedTransaction: new Uint8Array(1) } as never), (e: MimirError) => e.code === "WALLET_UNSUPPORTED" && /via: 'session'/.test(e.message));

const signOnly = { name: "Phantom", accounts, features: { "solana:signTransaction": { version: "1.0.0", supportedTransactionVersions: ["legacy", 0], signTransaction: async () => [{ signedTransaction: signed }] } } };
assert.deepEqual(await normaliseWallet({ publicKey: null, wallet: { adapter: { wallet: signOnly } } }).legacy!(Uint8Array.of(1)), { signed }, "wallet-adapter .wallet, sign only");
const both = { ...sendOnly, features: { ...sendOnly.features, ...signOnly.features } };
assert.ok((await normaliseWallet(both).legacy!(Uint8Array.of(1))).signature, "prefers signAndSendTransaction");
const rejecting = { ...signOnly, features: { "solana:signTransaction": { ...signOnly.features["solana:signTransaction"], signTransaction: async () => { throw new Error("User rejected the request."); } } } };
await assert.rejects(normaliseWallet(rejecting).legacy!(Uint8Array.of(1)), (e: LegacyFailure) => e instanceof LegacyFailure && e.route === "sign" && e.unsent);
await assert.rejects(normaliseWallet({ ...signOnly, accounts: [] }).legacy!(Uint8Array.of(1)), (e: MimirError) => e.code === "NO_WALLET");

assert.throws(() => normaliseWallet({ name: "None", accounts, features: {} }), (e: MimirError) => e.code === "WALLET_UNSUPPORTED");
assert.throws(() => normaliseWallet({ publicKey: {}, signTransaction: async () => null }), (e: MimirError) => e.code === "WALLET_UNSUPPORTED" && /legacy adapter/.test(e.message), "non-Standard adapters stay out of scope");
assert.equal(new Mimir({ wallet: new Uint8Array(64).fill(1) }).route, "wallet", "a key pair signs v1");
assert.equal(new Mimir().route, null);

// No store and no browser: the session route is refused before anything is signed.
const m = new Mimir({ wallet: signOnly, rpc: "http://127.0.0.1:1" });
await assert.rejects(m.createFeed({ mint: address }), (e: MimirError) => e.code === "SESSION_UNAVAILABLE");
await assert.rejects(m.resumeSessions(), (e: MimirError) => e.code === "SESSION_UNAVAILABLE");
console.log("sessionWallet ok");
