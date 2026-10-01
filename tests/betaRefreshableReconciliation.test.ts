import assert from "node:assert/strict";
import fs from "node:fs";
import { observeMimirBetaReceipt } from "../src/beta/reconciliation.js";
import type { MimirBetaStageReceipt } from "../src/beta/review.js";

const revive = (_key: string, value: any) => value?.$mimir === "bigint" ? BigInt(value.value)
  : value?.$mimir === "bytes" ? Uint8Array.from(value.value) : value;
const load = (name: string) => fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const composite = JSON.parse(load("compositeConcurrentReconciliation.json"));
const classic = JSON.parse(load("sharedCreationReconciliation.json"), revive).qa2;

type Tamper = {
  accounts?: (address: string, entry: any, data: Buffer) => Buffer | void;
  transaction?: (transaction: any) => void;
};

const treasury = "761WAwLBaWC5WSNmp8HrpBsMAhc8B3E2ke3zFAUKbYRZ";
const ownerRecipient = "G6RpVoQ3CCvQ67iCao86jo7z99BAeuGD6w4q1evAG96k";
const componentOwner = "5rr4NFaiHFXen8GQEfrH9yNSgCpCRS8bKa4dUD5HGKTx";
const compositeConfig = "B1bZPFUkmYwLtA5QNu4QmDNGJZcmg7nRkssRpPUgJhnz";
const compositeRoot = "8EJKP5kGstzmpwrKMhp6h4cKXYW3kvVyvBg26CEbtujJ";
const feeVault = "3MJpDS9gAeSw7EFeBBzFzpgHa8C8u5zv3aerKJVC23Pa";
const classicSnapshot = "3BB1By89TfuwvNbC85NfbAhsWD9iEKFUB3dUozsD1xvE";
const classicRing = "CXHFrA5Aox9ePWbfVxPiyQa9wYxNwTjzyywB5nYsdYsU";
const classicTwap = "4iybp11VmD4L75aJbZDgdVfc8gEMgaqLT5StukGYD1xZ";

function rpcFor(transactionSource: any, accountsFor: (addresses: readonly string[]) => any, tamper: Tamper) {
  const transaction = structuredClone(transactionSource);
  tamper.transaction?.(transaction);
  return {
    getTransaction: () => ({ send: async () => structuredClone(transaction) }),
    getMultipleAccounts: (addresses: readonly string[]) => ({ send: async () => {
      const response = accountsFor(addresses);
      response.value.forEach((entry: any, index: number) => {
        if (entry === null) return;
        const data = Buffer.from(entry.data[0], "base64");
        entry.data = [(tamper.accounts?.(addresses[index]!, entry, data) ?? data).toString("base64"), "base64"];
      });
      return response;
    } }),
  };
}

function observeComposite(tamper: Tamper = {}, receiptJson = composite.receipt) {
  const byAddress = new Map<string, any>(composite.addresses.map((address: string, index: number) => [address, composite.accounts.value[index]]));
  const rpc = rpcFor(composite.transaction, (addresses) => ({ context: composite.accounts.context,
    value: addresses.map((address) => structuredClone(byAddress.get(address) ?? null)) }), tamper);
  const receipt = JSON.parse(JSON.stringify(receiptJson), revive) as MimirBetaStageReceipt;
  return observeMimirBetaReceipt({ rpc: rpc as never, receipt });
}

function observeClassic(tamper: Tamper = {}) {
  const rpc = rpcFor(classic.transaction, () => structuredClone(classic.accounts), tamper);
  return observeMimirBetaReceipt({ rpc: rpc as never, receipt: classic.receipt });
}

const f01Only: Tamper = { accounts: (address, entry) => {
  if (address === treasury) entry.lamports -= 24_004_000;
  if (address === ownerRecipient) entry.lamports += 68_834_080;
  if (address === componentOwner) entry.lamports -= 8_000_000;
} };

assert.equal((await observeComposite()).state, "finalized", "F01 after concurrent F02 shared Treasury write");
assert.equal((await observeComposite(f01Only)).state, "finalized", "F01 before any later writer");

const refreshRoot: Tamper = { accounts: (address, entry, data) => {
  if (address === compositeRoot) {
    data.writeBigUInt64LE(2n, 96);
    data.writeBigUInt64LE(data.readBigUInt64LE(112) + 40n, 112);
    data.writeBigUInt64LE(data.readBigUInt64LE(120) + 40n, 120);
    entry.lamports += 5_000;
  }
  if (address === feeVault) entry.lamports += 1_000_000;
} };
assert.equal((await observeComposite(refreshRoot)).state, "finalized", "third-party Composite root refresh before reconciliation");

const reloaded = JSON.parse(JSON.stringify(composite.receipt));
assert.equal((await observeComposite({}, reloaded)).state, "finalized", "reloaded reconciliation");
assert.equal((await observeComposite({ ...refreshRoot, ...f01Only, accounts: (address, entry, data) => {
  f01Only.accounts!(address, entry, data); return refreshRoot.accounts!(address, entry, data);
} }, reloaded)).state, "finalized", "delayed reconciliation after refresh and later writers");

const refreshClassic: Tamper = { accounts: (address, entry, data) => {
  if (address === classicSnapshot) {
    data.writeBigUInt64LE(2n, 96);
    data.writeBigUInt64LE(data.readBigUInt64LE(116) + 40n, 116);
    data.writeBigUInt64LE(data.readBigUInt64LE(124) + 40n, 124);
  }
  if (address === classicRing) {
    for (const offset of [64, 72]) data.writeBigUInt64LE(data.readBigUInt64LE(offset) + 40n, offset);
    entry.lamports += 1;
  }
} };
assert.equal((await observeClassic(refreshClassic)).state, "finalized", "third-party Classic refresh before reconciliation");

await assert.rejects(() => observeComposite({ accounts: (address, _entry, data) => {
  if (address === compositeConfig) data[data.length - 1] ^= 1;
} }), /postcondition|SDK codec rejected/);
await assert.rejects(() => observeComposite({ accounts: (address, entry) => {
  if (address === compositeRoot) entry.owner = "11111111111111111111111111111111";
} }), /owner|postcondition/);
await assert.rejects(() => observeComposite({ accounts: (address, _entry, data) => {
  if (address === compositeRoot) data[0] ^= 1;
} }), /postcondition|SDK codec rejected|layout/);
await assert.rejects(() => observeComposite({ accounts: (address, _entry, data) => {
  if (address === compositeRoot) data.fill(0, 48, 80);
} }), /PDA|layout|postcondition|SDK codec rejected/);
await assert.rejects(() => observeComposite({ accounts: (address, _entry, data) => {
  if (address === feeVault) data.fill(0, 16, 48);
} }), /layout|postcondition/);
await assert.rejects(() => observeClassic({ accounts: (address, entry) => {
  if (address === classicSnapshot) entry.owner = "11111111111111111111111111111111";
} }), /owner|postcondition/);
await assert.rejects(() => observeClassic({ accounts: (address, _entry, data) => {
  if (address === classicRing) data.fill(0, 16, 48);
} }), /postcondition|SDK codec rejected|native|layout/);
await assert.rejects(() => observeComposite({ transaction: (transaction) => {
    const index = transaction.meta.postBalances.findIndex((_: unknown, i: number) =>
      transaction.meta.postBalances[i] - transaction.meta.preBalances[i] === 24_004_000);
    assert.ok(index > 0);
    transaction.meta.postBalances[index] = transaction.meta.preBalances[index];
  } }), /lamport|conservation/);
await assert.rejects(() => observeComposite({ transaction: (transaction) => {
  const deltas = transaction.meta.postBalances.map((post: number, i: number) => post - transaction.meta.preBalances[i]);
  const treasuryIndex = deltas.indexOf(24_004_000);
  const recipientIndex = deltas.lastIndexOf(8_000_000);
  assert.ok(treasuryIndex > 0 && recipientIndex > 0);
  transaction.meta.postBalances[treasuryIndex] += 1_000; transaction.meta.postBalances[recipientIndex] -= 1_000;
} }), /lamport delta/);

const byMagic = (magic: string, mutate: (data: Buffer) => void): Tamper => ({ accounts: (_address, _entry, data) => {
  if (data.subarray(0, 8).toString() === magic) mutate(data);
} });
const adversarial: readonly [string, "classic" | "composite", string, (data: Buffer) => void][] = [
  ["snapshot-unsupported-version", "classic", "MIMIRSNP", (data) => data.writeUInt16LE(65535, 8)],
  ["snapshot-bad-header-length", "classic", "MIMIRSNP", (data) => data.writeUInt16LE(1, 10)],
  ["twap-unsupported-version", "classic", "MIMIRTWP", (data) => data.writeUInt16LE(65535, 8)],
  ["twap-bad-header-length", "classic", "MIMIRTWP", (data) => data.writeUInt16LE(1, 10)],
  ["ring-unsupported-version", "classic", "MIMIRRNG", (data) => data.writeUInt16LE(65535, 8)],
  ["ring-bad-header-length", "classic", "MIMIRRNG", (data) => data.writeUInt16LE(1, 10)],
  ["snapshot-foreign-config", "classic", "MIMIRSNP", (data) => data.fill(7, 48, 80)],
  ["snapshot-foreign-plan", "classic", "MIMIRSNP", (data) => { data[262] ^= 1; }],
  ["twap-foreign-plan", "classic", "MIMIRTWP", (data) => { data[192] ^= 1; }],
  ["ring-foreign-source-config", "classic", "MIMIRRNG", (data) => data.fill(7, 216, 248)],
  ["ring-foreign-pool", "classic", "MIMIRRNG", (data) => data.fill(7, 248, 280)],
  ["ring-foreign-plan", "classic", "MIMIRRNG", (data) => { data[280] ^= 1; }],
  ["ring-unusable-payload", "classic", "MIMIRRNG", (data) => data.fill(0, 50)],
  ["fee-vault-foreign-config", "composite", "MIMIRFEE", (data) => data.fill(7, 48, 80)],
  ["fee-vault-foreign-asset", "composite", "MIMIRFEE", (data) => data.fill(7, 80, 112)],
  ["fee-vault-wrong-bump", "composite", "MIMIRFEE", (data) => { data[153] ^= 1; }],
  ["composite-root-foreign-component-set", "composite", "MIMIRCSP", (data) => { data[248] ^= 1; }],
  ["composite-root-foreign-component", "composite", "MIMIRCSP", (data) => data.fill(7, 320, 352)],
  ["composite-ring-foreign-plan", "composite", "MIMIRRNG", (data) => { data[280] ^= 1; }],
  ["composite-ring-unsupported-version", "composite", "MIMIRRNG", (data) => data.writeUInt16LE(65535, 8)],
];
for (const [label, fixture, magic, mutate] of adversarial) {
  await assert.rejects(() => fixture === "classic" ? observeClassic(byMagic(magic, mutate)) : observeComposite(byMagic(magic, mutate)),
    /RECONCILIATION_CONFLICT|PDA_MISMATCH|ACCOUNT_MALFORMED/, label);
}

console.log("beta refreshable reconciliation tests passed");
