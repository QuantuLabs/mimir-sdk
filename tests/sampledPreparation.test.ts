import assert from "node:assert/strict";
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
