import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { PublicKey } from "@solana/web3.js";
import { computeCompositeShadowJson, computeShadowSnapshotJson, readShadowSnapshotJson } from "../src/internal/core.js";

const fixtureRoot = path.resolve(import.meta.dirname, "fixtures");

type Vector = {
  vector_id: string;
  mode: "core" | "snapshot_readback" | "schema_only";
  program: { mimir_program_id: string };
  clock: { slot: number; unix_timestamp: number };
  instruction_shape: { core_config?: Record<string, unknown> };
  accounts: Array<{ name: string; pubkey: string; owner: string; lamports: number; executable: boolean; data_base64: string }>;
  expected: { status: string; error_code: string | null; snapshot?: Record<string, unknown> };
};

const role = (name: string) => name.startsWith("source_config") ? "source_config" : name.startsWith("source_ring") ? "source_ring" : name;
const keyBytes = (value: string) => Array.from(new PublicKey(value).toBytes());
const inputFor = (vector: Vector) => JSON.stringify({
  mimir_program_id: keyBytes(vector.program.mimir_program_id),
  clock: vector.clock,
  config: {
    twap_version: 0,
    max_twap_age_slots: 5,
    max_observation_age_slots: 5,
    expected_twap_revision: null,
    expected_prev_twap_revision: null,
    expected_new_twap_revision: null,
    expected_prev_snapshot_revision: null,
    expected_snapshot_revision: null,
    ...vector.instruction_shape.core_config,
  },
  accounts: vector.accounts.map((account) => ({
    role: role(account.name), pubkey: keyBytes(account.pubkey), owner: keyBytes(account.owner),
    lamports: account.lamports, executable: account.executable,
    data: Array.from(Buffer.from(account.data_base64, "base64")),
  })),
});

const outputFor = (vector: Vector) => vector.mode === "snapshot_readback"
  ? readShadowSnapshotJson(inputFor(vector))
  : computeShadowSnapshotJson(inputFor(vector));

test("embedded package WASM matches every authenticated direct and CAP-v2 fixture", async () => {
  const vectors: Vector[] = [];
  for (const name of ["devnet-readback.jsonl", "edge.jsonl", "capv2-selected-duplicate-phase1.jsonl"]) {
    const text = await readFile(path.join(fixtureRoot, name), "utf8");
    vectors.push(...text.trim().split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line) as Vector));
  }
  assert.ok(vectors.length >= 9);
  for (const vector of vectors) {
    const parsed = JSON.parse(outputFor(vector)) as { status: string; error_code: string | null; snapshot?: Record<string, unknown> };
    assert.equal(parsed.status, vector.expected.status, vector.vector_id);
    assert.equal(parsed.error_code, vector.expected.error_code, vector.vector_id);
    for (const [key, expected] of Object.entries(vector.expected.snapshot ?? {})) {
      assert.deepEqual(parsed.snapshot?.[key], expected, `${vector.vector_id}.${key}`);
    }
  }
});

test("Registry epoch, plan mask, and adapter-version mutations preserve liveness rules", async () => {
  const line = (await readFile(path.join(fixtureRoot, "edge.jsonl"), "utf8")).trim().split(/\r?\n/, 1)[0];
  const baseline = JSON.parse(line) as Vector;
  const baselineOutput = outputFor(baseline);

  const mutate = (accountName: string, offset: number, width: 2 | 8, value: number) => {
    const vector = structuredClone(baseline);
    const account = vector.accounts.find(({ name }) => name === accountName);
    assert.ok(account, accountName);
    const data = Buffer.from(account.data_base64, "base64");
    width === 8 ? data.writeBigUInt64LE(BigInt(value), offset) : data.writeUInt16LE(value, offset);
    account.data_base64 = data.toString("base64");
    return outputFor(vector);
  };

  assert.equal(mutate("registry", 96, 8, 2), baselineOutput);
  assert.equal(JSON.parse(mutate("feed_config", 304, 8, 2)).error_code, "REGISTRY_NOT_ACTIVE");
  assert.equal(JSON.parse(mutate("registry", 80, 8, 4)).error_code, "INVALID_PLAN");
  assert.equal(JSON.parse(mutate("registry", 110, 2, 2)).error_code, "INVALID_SOURCE_CONFIG");
});

test("Composite WASM matches the core parity table", () => {
  const q64 = 1n << 64n;
  const direct = {
    price_x64: (2n * q64 + q64 / 3n).toString(), quantity_x64: (q64 + q64 / 2n).toString(),
    confidence_bps: 25, spread_bps: 40, capacity: "1000000", cost: "500000",
    snapshot_slot: "100", activity_slot: "100", uses_sol_conversion: false,
  };
  const sol = {
    price_x64: (q64 / 10n + 7n).toString(), quantity_x64: (q64 / 3n + 11n).toString(),
    confidence_bps: 25, spread_bps: 40, capacity: "1000000", cost: "500000",
    snapshot_slot: "100", activity_slot: "100", uses_sol_conversion: true,
  };
  const conversion = {
    price_x64: (150n * q64 + q64 / 2n).toString(), confidence_bps: 10, spread_bps: 15,
    snapshot_slot: "100", activity_slot: "100", valid_until_slot: "110",
    capacity: "900000", cost: "400000",
  };
  const policy = {
    price_exponent: -6, clock_slot: "100", max_snapshot_age_slots: 8,
    max_component_snapshot_age_slots: 10, max_component_confidence_bps: 100,
    max_component_dispersion_bps: 100,
  };
  const input = { components: [direct, sol], conversion, policy };
  const run = (value: unknown) => JSON.parse(computeCompositeShadowJson(JSON.stringify(value))) as {
    status: string; error_code: string | null; composite: Record<string, unknown> | null;
  };

  const directOutput = {
    price_x64: "43042402838655620437", price_lower_x64: "42934796831558981385",
    price_upper_x64: "43150008845752259489", contribution_x64: "64563604257983430655",
    lower_contribution_x64: "64402195247338472077", upper_contribution_x64: "64725013268628389234",
    confidence_bps: 25, spread_bps: 40, capacity: "666666", cost: "333333",
    snapshot_slot: "100", activity_slot: "100", uses_sol_conversion: false,
  };
  const solOutput = {
    price_x64: "277623498309328752784", price_lower_x64: "276651816065246102149",
    price_upper_x64: "278595180553411403419", contribution_x64: "92541166103109584421",
    lower_contribution_x64: "92217272021748700876", upper_contribution_x64: "92865060184470467968",
    confidence_bps: 35, spread_bps: 55, capacity: "1000000", cost: "500000",
    snapshot_slot: "100", activity_slot: "100", uses_sol_conversion: true,
  };
  const one = run({ ...input, components: [direct], conversion: null });
  assert.equal(one.status, "ok");
  assert.equal(one.composite?.component_count, 1);
  assert.equal(one.composite?.price_x64, directOutput.contribution_x64);
  const two = run(input);
  assert.deepEqual(two, {
    status: "ok", error_code: null, composite: {
      price_mantissa: "8516666", price_x64: "157104770361093015076",
      price_lower_x64: "156619467269087172953", price_upper_x64: "157590073453098857202",
      confidence_bps: 35, dispersion_bps: 55, max_recommended_notional: "666666",
      manipulation_cost_floor: "333333", oldest_snapshot_slot: "100", oldest_activity_slot: "100",
      valid_until_slot: "108", component_count: 2, components: [directOutput, solOutput],
    },
  });

  const activityZeroExpected = structuredClone(two);
  assert.ok(activityZeroExpected.composite);
  activityZeroExpected.composite.oldest_activity_slot = "0";
  assert.deepEqual(run({ ...input, conversion: { ...conversion, activity_slot: "0" } }), activityZeroExpected);

  assert.deepEqual(run({ ...input, components: [direct, sol, direct, direct, direct] }), {
    status: "ok", error_code: null, composite: {
      price_mantissa: "19016666", price_x64: "350795583135043307041",
      price_lower_x64: "349826053011102589184", price_upper_x64: "351765113258984024904",
      confidence_bps: 35, dispersion_bps: 55, max_recommended_notional: "666666",
      manipulation_cost_floor: "333333", oldest_snapshot_slot: "100", oldest_activity_slot: "100",
      valid_until_slot: "108", component_count: 5,
      components: [directOutput, solOutput, directOutput, directOutput, directOutput],
    },
  });

  const rejected: Array<[string, unknown, string]> = [
    ["N=0", { ...input, components: [], conversion: null }, "INVALID_PLAN"],
    ["N=6", { ...input, components: Array(6).fill(direct), conversion: null }, "INVALID_PLAN"],
    ["zero quantity", { ...input, components: [{ ...direct, quantity_x64: "0" }, direct], conversion: null }, "INVALID_PLAN"],
    ["maximum quantity overflow", { ...input, components: [{ ...direct, price_x64: ((1n << 128n) - 1n).toString(), quantity_x64: ((1n << 128n) - 1n).toString() }, direct], conversion: null }, "ARITHMETIC_OVERFLOW"],
    ["missing conversion", { ...input, conversion: null }, "INVALID_PLAN"],
    ["unexpected conversion", { ...input, components: [direct, direct] }, "INVALID_PLAN"],
    ["stale component", { ...input, components: [{ ...direct, snapshot_slot: "89" }, direct], conversion: null }, "STALE_SOURCE_ACTIVITY"],
    ["future component", { ...input, components: [{ ...direct, snapshot_slot: "101" }, direct], conversion: null }, "STALE_SOURCE_ACTIVITY"],
    ["expired conversion", { ...input, conversion: { ...conversion, valid_until_slot: "99" } }, "STALE_SOURCE_ACTIVITY"],
    ["threshold breach", { ...input, components: [{ ...direct, confidence_bps: 101 }, direct], conversion: null }, "INVALID_PLAN"],
  ];
  for (const [name, value, errorCode] of rejected) {
    const result = run(value);
    assert.equal(result.status, "error", name);
    assert.equal(result.error_code, errorCode, name);
    assert.equal(result.composite, null, name);
  }

  const edge = { ...direct, price_x64: (q64 + 1n).toString(), quantity_x64: "1", confidence_bps: 0 };
  const edgeResult = run({ ...input, components: [edge, edge], conversion: null, policy: { ...policy, price_exponent: -20 } });
  assert.equal((edgeResult.composite?.components as Array<Record<string, unknown>>)[0].contribution_x64, "1");
  assert.equal((edgeResult.composite?.components as Array<Record<string, unknown>>)[0].upper_contribution_x64, "2");
});
