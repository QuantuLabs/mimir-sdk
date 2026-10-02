import assert from "node:assert/strict";
import { PublicKey } from "@solana/web3.js";
import { readFileSync } from "node:fs";
import { decodeMimirSampledTemporalModule, mimirSampledClosureFromRing, projectMimirSampledReadiness } from "../src/internal/sampledTemporalCore.js";
import { MimirMixedBoundedWarmingError, getMimirWarmingRecovery } from "../src/liveRefresh.js";

for (const fixture of JSON.parse(readFileSync(new URL("./fixtures/n536/captured_abi.json", import.meta.url), "utf8"))) {
  const module = Uint8Array.from(Buffer.from(fixture.module_hex, "hex")), ring = Uint8Array.from(Buffer.from(fixture.ring_point_only_hex, "hex"));
  const state = decodeMimirSampledTemporalModule(module, mimirSampledClosureFromRing(module, ring));
  const close = BigInt(fixture.closing_record.unix);
  assert.equal(projectMimirSampledReadiness(state, close).status, "ready", fixture.id);
  const lapsed = projectMimirSampledReadiness(state, close + 16n);
  assert.equal(lapsed.status, "history-reset-required", fixture.id);
  const error = new MimirMixedBoundedWarmingError(Uint8Array.of(1), [{ sourceIndex: 0, committedAnchorUnixTs: null, readyAtUnixTs: null, sampled: lapsed }], [], close + 16n);
  assert.equal(getMimirWarmingRecovery(error)?.remainingWarmupSeconds, null);
  assert.equal(error.sources[0]!.sampled!.observationsRemaining, 13);
}
console.log("sampled preparation readiness from captured MTP4/ring ok");

{
  const { prepareMimirSampledPublish } = await import("../src/liveRefresh.js");
  const { resolveMimirProgramProfile } = await import("../src/index.js");
  const { Connection, Keypair } = await import("@solana/web3.js");
  assert.equal("buildMimirBetaSampledSnapshotInstruction" in await import("../src/beta/index.js"), false);
  const connection = new Connection("http://127.0.0.1:1") as InstanceType<typeof Connection> & { _rpcRequest: unknown };
  const seen: unknown[] = [];
  connection._rpcRequest = async (_method: string, params: unknown[]) => { seen.push(params.at(-1)); throw new Error("MimirTestStop"); };
  await assert.rejects(prepareMimirSampledPublish({ connection, profile: resolveMimirProgramProfile(), payer: Keypair.generate().publicKey,
    feedId: new Uint8Array(32).fill(7) }), /MimirTestStop/);
  assert.ok(seen.length > 0 && seen.every(config => (config as { commitment?: string }).commitment === "confirmed"));
}
console.log("sampled publish bundle preparation binds confirmed head ok");

{
  const { discoverExactExistingPool } = await import("../src/liveRefresh.js");
  const { resolveMimirProgramProfile, SourceAdapterType } = await import("../src/index.js");
  const { makeBetaCaptureFixture } = await import("./fixtures/betaCaptureFixtures.js");
  for (const [family, adapterType, seed] of [["raydium-amm-v4", SourceAdapterType.RaydiumAmmV4, 34], ["pumpswap", SourceAdapterType.PumpSwap, 94]] as const) {
    const fixture = await makeBetaCaptureFixture(family, { seed });
    const rows = new Map(fixture.input.accounts.map(row => [row.address as string, { owner: new PublicKey(row.owner), executable: row.executable,
      data: Buffer.from(row.data), lamports: 1, rentEpoch: 0 }]));
    const clock = Buffer.alloc(40); clock.writeBigUInt64LE(100n, 0); clock.writeBigInt64LE(1_700_000_000n, 32);
    rows.set("SysvarC1ock11111111111111111111111111111111", { owner: new PublicKey("Sysvar1111111111111111111111111111111111111"), executable: false, data: clock, lamports: 1, rentEpoch: 0 });
    rows.set(fixture.input.expectedPlan.program, rows.get(fixture.input.expectedPlan.program) ??
      { owner: new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111"), executable: true, data: Buffer.alloc(36), lamports: 1, rentEpoch: 0 });
    const get = (key: PublicKey) => rows.get(key.toBase58()) ?? null;
    const connection = { getAccountInfo: async (key: PublicKey) => get(key),
      getAccountInfoAndContext: async (key: PublicKey) => ({ context: { slot: 100 }, value: get(key) }),
      getMultipleAccountsInfoAndContext: async (keys: PublicKey[]) => ({ context: { slot: 100 }, value: keys.map(get) }) } as never;
    const bytes = (value: string) => new PublicKey(value).toBytes();
    const source = { adapterType, programId: bytes(fixture.input.expectedPlan.program), poolOrMarket: bytes(fixture.input.expectedPlan.pool),
      baseMint: bytes(fixture.input.pair.baseMint), quoteMint: bytes(fixture.input.pair.quoteMint) } as never;
    const { pool } = await discoverExactExistingPool(connection, resolveMimirProgramProfile(), source, "confirmed");
    assert.equal(pool.pool, fixture.input.expectedPlan.pool, family);
    assert.equal(pool.creation.adapterType, adapterType, family);
    assert.deepEqual(pool.creation.staticAccounts, fixture.creation.staticAccounts, family);
  }
  await assert.rejects(discoverExactExistingPool({} as never, resolveMimirProgramProfile(), { adapterType: 99 } as never, "confirmed"),
    /MimirExistingNativeFeedRequiresOneAuthenticatedSource/);
}
console.log("existing-feed exact discovery admits AMMv4 and PumpSwap ok");
