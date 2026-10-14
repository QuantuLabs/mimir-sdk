import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Connection } from "@solana/web3.js";
import type { Address } from "@solana/kit";
import { mimirCompositePublicationOutcome } from "../src/beta/refreshPlanner.js";
import { mimirCompositeBelowFloorPublication } from "../src/refreshGroup.js";
import { MimirBetaError } from "../src/beta/errors.js";

// Exact-ELF 0adaf281 tag-87 CSP pre/post states (N2187 cells 148/197), liquidity/4 at the same price.
type Step = { pre: string; post: string | null; result: string };
type Case = { programId: Address; payer: Address; snapshot: Address; belowFloor: Step; sustained: Step; recovered: Step; malformed: Step };
const fixture = JSON.parse(readFileSync(new URL("./fixtures/n2187CompositeDegraded0adaf281.json", import.meta.url), "utf8")) as { cases: Record<string, Case> };
const bytes = (b64: string) => Uint8Array.from(Buffer.from(b64, "base64"));
const rev = (b: Uint8Array) => Buffer.from(b).readBigUInt64LE(96);

const rows = { "148-orca-component": [0x02, [1]], "197-orca-component": [0x02, [1]], "197-clmm-converter": [0x80, [7]] } as const;
for (const [name, c] of Object.entries(fixture.cases)) {
  const [mask, below] = rows[name as keyof typeof rows];
  for (const step of [c.belowFloor, c.sustained]) {
    const pre = bytes(step.pre), post = bytes(step.post!);
    assert.deepEqual(mimirCompositePublicationOutcome(rev(pre), post, below), { status: "degraded", conditionFlags: 0x20, rowsMask: mask,
      powersMask: Buffer.from(post).readUInt16LE(316), priceState: "with-price", conditionedSources: mask, belowFloorSources: below }, name);
    assert.throws(() => mimirCompositePublicationOutcome(rev(post), post, below), /revision/, `${name} unadvanced`);
    for (const [at, value] of [[105, 4], [314, 0x21], [318, 0], [318, 0x40], [319, 1], [216, 1], [232, 1], [168, 0]] as const) {
      const bad = Uint8Array.from(post); bad[at] = value;
      if (at === 168) bad.fill(0, 168, 184);
      assert.throws(() => mimirCompositePublicationOutcome(rev(pre), bad, below), `${name} mutation @${at}`);
    }
  }
  const recovered = bytes(c.recovered.post!);
  assert.deepEqual(mimirCompositePublicationOutcome(rev(bytes(c.recovered.pre)), recovered, []), { status: "fresh" }, `${name} recovered`);
  const dirty = Uint8Array.from(recovered); dirty[314] = 0x20;
  assert.throws(() => mimirCompositePublicationOutcome(0n, dirty, []), `${name} fresh with conditions`);
  assert.equal(c.malformed.post, null); assert.match(c.malformed.result, /Custom\(54\)/);
}

// Simulated publish: Degraded post-state -> outcome; Custom(54) (malformed stamp, or an ELF without Degraded CSP) -> refused.
const c = fixture.cases["197-clmm-converter"]!;
const connection = (value: object) => ({ getLatestBlockhash: async () => ({ blockhash: "11111111111111111111111111111111", lastValidBlockHeight: 1 }),
  _rpcRequest: async () => ({ result: { context: { slot: 1 }, value } }) }) as unknown as Connection;
const account = (b64: string) => ({ data: [b64, "base64"], owner: c.programId, executable: false, lamports: 1, rentEpoch: 0 });
const call = (value: object) => mimirCompositeBelowFloorPublication(connection(value), { payer: c.payer, programId: c.programId, commitment: "confirmed",
  instruction: { programAddress: c.programId, accounts: [{ address: c.payer, isSigner: true, isWritable: true }, { address: c.snapshot, isSigner: false, isWritable: true }],
    data: Uint8Array.of(87) }, snapshot: c.snapshot, previousRevision: rev(bytes(c.belowFloor.pre)), belowFloorSources: [7] });
assert.equal((await call({ err: null, logs: [], accounts: [account(c.belowFloor.post!)], unitsConsumed: 205189 })).status, "degraded");
const code = async (value: object) => (await call(value).then(() => null, (e: unknown) => e) as MimirBetaError | null)?.code;
assert.equal(await code({ err: { InstructionError: [0, { Custom: 54 }] }, logs: [], accounts: null }), "SOURCE_BELOW_FLOOR_UNPUBLISHABLE");
const noRows = bytes(c.belowFloor.post!); noRows[318] = 0;
assert.equal(await code({ err: null, logs: [], accounts: [account(Buffer.from(noRows).toString("base64"))] }), "COMPOSITE_PUBLICATION_NOT_FRESH");
console.log("compositeBelowFloorPublication: ok");
