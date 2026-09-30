import assert from "node:assert/strict";
import test from "node:test";
import { calculateMimirShadowPrice, createMimirShadowSourceSet } from "../src/index.js";
import { readPlanHashFor } from "../src/internal/hash.js";
import { PublicKey } from "../src/internal/public-key.js";
import type { MimirShadowSourceSet, MimirShadowSourceSetInput } from "../src/types.js";
import { buildRawFamilyFixture, buildToken2022ClmmFixture, buildToken2022DlmmFixture } from "./fixtures/raw-family-fixtures.js";

function unhashed(sourceSet: MimirShadowSourceSet): MimirShadowSourceSetInput {
  const { schema: _schema, sourceSetId: _sourceSetId, readPlan: _readPlan, sources, ...root } = sourceSet;
  return {
    ...root,
    sources: sources.map(({ poolReadPlan, ...source }) => ({
      ...source,
      poolReadPlan: {
        addresses: [...poolReadPlan.addresses],
        roles: poolReadPlan.roles.map(({ address, role }) => ({ address, role })),
      },
    })),
  };
}

const copy = <T>(value: T): T => structuredClone(value);
const failure = (input: MimirShadowSourceSetInput, code: string) => assert.throws(() => createMimirShadowSourceSet(input), { message: code });
const PROGRAMS = {
  "orca-whirlpool": [0, "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc"],
  "raydium-clmm": [1, "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK"],
  "raydium-cpmm": [2, "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C"],
  "meteora-dlmm": [3, "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo"],
  "raydium-amm-v4": [4, "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8"],
  pumpswap: [6, "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA"],
  "meteora-damm-v2": [7, "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG"],
} as const;

function assertFrozen(value: unknown, seen = new Set<unknown>()): void {
  if (value == null || typeof value !== "object" || seen.has(value)) return;
  seen.add(value); assert.equal(Object.isFrozen(value), true);
  for (const child of Object.values(value)) assertFrozen(child, seen);
}

test("rebuilds authenticated N1 exactly and preserves the live calculation", () => {
  const fixture = buildRawFamilyFixture("orca-whirlpool");
  const built = createMimirShadowSourceSet(unhashed(fixture.sourceSet));
  assert.deepEqual(built, fixture.sourceSet);
  assert.equal(built.sourceSetId, fixture.sourceSet.sourceSetId);
  assert.equal(built.sources[0]!.poolReadPlan.planHash, fixture.sourceSet.sources[0]!.poolReadPlan.planHash);
  assert.equal(built.readPlan.planHash, fixture.sourceSet.readPlan.planHash);
  const result = calculateMimirShadowPrice({ sourceSet: built, snapshot: fixture.snapshot, evaluatedAtUnixMs: fixture.expected.unixMs });
  assert.deepEqual(result, calculateMimirShadowPrice({ sourceSet: fixture.sourceSet, snapshot: fixture.snapshot, evaluatedAtUnixMs: fixture.expected.unixMs }));
  assert.equal(result.status, "live");

  const feedId = Buffer.from(fixture.snapshot.accounts[0]!.data).subarray(16, 48);
  const v0 = Buffer.alloc(2);
  const foreignRing = PublicKey.findProgramAddressSync(
    [Buffer.from("source_ring"), feedId, Buffer.from([0]), v0],
    new PublicKey(fixture.sourceSet.mimirProgramId),
  )[0].toBase58();
  const foreign = createMimirShadowSourceSet({
    ...unhashed(fixture.sourceSet),
    sources: [{ ...unhashed(fixture.sourceSet).sources[0]!, sourceRing: foreignRing }],
  });
  const rejected = calculateMimirShadowPrice({ sourceSet: foreign, snapshot: fixture.snapshot, evaluatedAtUnixMs: fixture.expected.unixMs });
  assert.notEqual(rejected.status, "live");
  assert.equal("reasonCode" in rejected && rejected.reasonCode, "INVALID_SOURCE_PDA");
});

test("keeps every authenticated V0 golden byte-identical", () => {
  const goldens = [
    ["orca-whirlpool", "d252717b859cce63eab71e490e583b6ea921fa65020dae0ce479d6d46b9aa0c3", "83cc4ab78a28ef3eb67e92f5d81d5f2422f5b4743c4657ff6abbcffa2fc01d8b", "3a47e09f725222ad078b7c512f0b730d5a31e205a47152991afe54a160b17b60", "8254f81d4c4fbc9785989a861b693f72b742a0b212859d3b4772d3f5b9e33252", 18446744073709551616n],
    ["raydium-clmm", "4ecff6eb92aaf4bedf61c011bd993e7050bfa2a3dc3cc56f0b7fb4cf3b0d2b14", "1242a3aaba6134298e76bdcb2aec19c0dcecda0133e7be644f22e0752028e690", "42bca446eeaf4d50e58d7242d04cd21ddf4dbf80686e6d39e4220a0344a96f3f", "4c2190695356cc31061eab2de4520966ee5a2265140119424acf38d2182b44e4", 18446744073709551616n],
    ["raydium-cpmm", "bbf37985fe30a5ac66e6b6b992955143e0da4b8b58a43fe6fdc7da28b1996ff1", "0a45b3680db7aaa8fcd1baf02b3712c84e1297f8f82e2e35dd1c86689d4bbe80", "30770ff489c6415e3be891cefd01d21e759a475155f77b823487cf6a4c306071", "07697394b4600608d00e1e9e404fc621906d95e3ac72ca6d1cb5af09b80b7a87", 36893488147419103232n],
    ["meteora-dlmm", "61017d29793fe58a92708476ecbe9835a9236bcbb979bde078cb2cbefa89b6b1", "baca4004571daeac3555c1bcfabab7a540026cf86dd75bda84253bfc33bf6167", "3cdba5ab83bd15799b7c468791f0e90582893f8bd9c6c7b05987cec1238c05b1", "0594c4a5a491535a94760cf185a69ac2c6b3d9aba5db3d7c092f161f0b0b01ad", 18446744073709551616n],
    ["meteora-damm-v2", "4fd22c5bb9d2e057e69e85e596bec8a3ad786cea04174a3d1f8ee91b2292b98e", "96f73915822b4c58900e2acd519c4c742e6d72becc4a544e48ce65a2cf601b9d", "f5ad011ad71dca3c2177f5df4360e9dfaebc16390c9fe8e6a6b540ff0d649ebe", "6bb69d780fd6e9d386c062691c15f1a0447c2328f68466ab6442c2f0358569bf", 18446744073709551616n],
  ] as const;
  for (const [family, sourceSetId, poolPlanHash, aggregatePlanHash, rawSha256, priceX64] of goldens) {
    const fixture = buildRawFamilyFixture(family);
    const source = fixture.sourceSet.sources[0]!;
    assert.equal(source.adapterVersion, 0, family);
    assert.equal(source.token2022Mint, null, family);
    assert.equal(fixture.sourceSet.sourceSetId, sourceSetId, family);
    assert.equal(source.poolReadPlan.planHash, poolPlanHash, family);
    assert.equal(fixture.sourceSet.readPlan.planHash, aggregatePlanHash, family);
    assert.equal(fixture.rawSha256, rawSha256, family);
    assert.equal(fixture.expected.priceX64, priceX64, family);
  }
});

test("admits the generic CLMM and PumpSwap Token-2022 V1 source shapes", () => {
  const valid = unhashed(buildToken2022ClmmFixture("base").sourceSet);
  const foreignMint = new PublicKey(Buffer.alloc(32, 99)).toBase58();
  const cases: Array<[string, (input: MimirShadowSourceSetInput) => void, string]> = [
    ["null selected mint", (input) => { input.sources[0]!.token2022Mint = null; }, "INVALID_TOKEN_2022_MINT"],
    ["foreign selected mint", (input) => { input.sources[0]!.token2022Mint = foreignMint; }, "INVALID_TOKEN_2022_MINT"],
    ["missing selected-mint role", (input) => { input.sources[0]!.poolReadPlan.roles = input.sources[0]!.poolReadPlan.roles.filter((role) => role.role !== "token2022_mint"); }, "INVALID_READ_PLAN_ROLE"],
    ["wrong selected-mint role", (input) => { input.sources[0]!.poolReadPlan.roles.find((role) => role.address === input.sources[0]!.token2022Mint)!.role = "aux"; }, "INVALID_TOKEN_2022_MINT"],
    ["duplicate selected-mint role", (input) => { const role = input.sources[0]!.poolReadPlan.roles.find((entry) => entry.role === "token2022_mint")!; input.sources[0]!.poolReadPlan.roles.push({ ...role }); }, "DUPLICATE_READ_ROLE"],
    ["duplicate selected-mint address", (input) => { input.sources[0]!.poolReadPlan.addresses.push(input.sources[0]!.token2022Mint!); }, "DUPLICATE_READ_ADDRESS"],
  ];
  for (const [label, mutate, reason] of cases) {
    const input = copy(valid);
    mutate(input);
    failure(input, reason);
    assert.ok(label.length > 0);
  }

  const nonClmm = unhashed(buildRawFamilyFixture("raydium-cpmm").sourceSet);
  nonClmm.sources[0]!.adapterVersion = 1;
  nonClmm.sources[0]!.token2022Mint = nonClmm.baseMint;
  failure(nonClmm, "UNSUPPORTED_ADAPTER_VERSION");

  const pumpVersionOne = () => {
    const input = copy(unhashed(buildRawFamilyFixture("raydium-cpmm").sourceSet));
    const source = input.sources[0]!;
    source.family = "pumpswap";
    source.adapterType = 6;
    source.programId = PROGRAMS.pumpswap[1];
    source.adapterVersion = 1;
    source.token2022Mint = source.baseMint;
    source.poolReadPlan.addresses.push(source.baseMint);
    source.poolReadPlan.roles.push({ address: source.baseMint, role: "base_mint" });
    return input;
  };
  const pump = pumpVersionOne();
  const builtPump = createMimirShadowSourceSet(pump);
  assert.equal(builtPump.sources[0]!.adapterVersion, 1);
  assert.equal(builtPump.sources[0]!.token2022Mint, builtPump.sources[0]!.baseMint);
  assert.equal(builtPump.sources[0]!.poolReadPlan.addresses.filter((address) => address === builtPump.sources[0]!.baseMint).length, 1);
  assert.equal(builtPump.sources[0]!.poolReadPlan.roles.some((role) => role.role === "token2022_mint"), false);

  const wrongSide = pumpVersionOne();
  wrongSide.sources[0]!.token2022Mint = wrongSide.quoteMint;
  failure(wrongSide, "INVALID_TOKEN_2022_MINT");

  const wrongVersion = pumpVersionOne();
  Object.assign(wrongVersion.sources[0]!, { adapterVersion: 2 });
  failure(wrongVersion, "UNSUPPORTED_ADAPTER_VERSION");

  const extraClmmRole = pumpVersionOne();
  extraClmmRole.sources[0]!.poolReadPlan.roles.push({ address: extraClmmRole.baseMint, role: "token2022_mint" });
  failure(extraClmmRole, "INVALID_TOKEN_2022_MINT");

  const missingBaseAddress = pumpVersionOne();
  missingBaseAddress.sources[0]!.poolReadPlan.addresses = missingBaseAddress.sources[0]!.poolReadPlan.addresses.filter((address) => address !== missingBaseAddress.baseMint);
  missingBaseAddress.sources[0]!.poolReadPlan.roles = missingBaseAddress.sources[0]!.poolReadPlan.roles.filter((role) => role.address !== missingBaseAddress.baseMint);
  failure(missingBaseAddress, "INVALID_TOKEN_2022_MINT");

  const v0 = unhashed(buildRawFamilyFixture("raydium-clmm").sourceSet);
  v0.sources[0]!.token2022Mint = v0.baseMint;
  failure(v0, "UNEXPECTED_TOKEN_2022_MINT");
});

test("admits DLMM Token-2022 V1 with one selected-side mint role", () => {
  for (const selectedSide of ["base", "quote"] as const) {
    const fixture = buildToken2022DlmmFixture(selectedSide);
    const input = unhashed(fixture.sourceSet);
    const source = input.sources[0]!;
    const selectedMint = selectedSide === "base" ? input.baseMint : input.quoteMint;
    const built = createMimirShadowSourceSet(input);
    assert.equal(built.sources[0]!.family, "meteora-dlmm");
    assert.equal(built.sources[0]!.adapterType, 3);
    assert.equal(built.sources[0]!.adapterVersion, 1);
    assert.equal(built.sources[0]!.token2022Mint, selectedMint);
    assert.equal(source.poolReadPlan.addresses.filter((address) => address === selectedMint).length, 1);
    assert.deepEqual(source.poolReadPlan.roles.filter((role) => role.role === "token2022_mint"), [
      { address: selectedMint, role: "token2022_mint" },
    ]);
  }

  const missingMint = unhashed(buildToken2022DlmmFixture("base").sourceSet);
  missingMint.sources[0]!.token2022Mint = null;
  failure(missingMint, "INVALID_TOKEN_2022_MINT");

  const missingRole = unhashed(buildToken2022DlmmFixture("base").sourceSet);
  missingRole.sources[0]!.poolReadPlan.roles = missingRole.sources[0]!.poolReadPlan.roles
    .filter((role) => role.role !== "token2022_mint");
  failure(missingRole, "INVALID_READ_PLAN_ROLE");

  const foreignMint = unhashed(buildToken2022DlmmFixture("base").sourceSet);
  foreignMint.sources[0]!.token2022Mint = new PublicKey(Buffer.alloc(32, 99)).toBase58();
  failure(foreignMint, "INVALID_TOKEN_2022_MINT");
});

test("admits native adapter IDs and rejects a family-ID mismatch", () => {
  for (const [family, adapterType] of [["raydium-amm-v4", 4], ["pumpswap", 6]] as const) {
    const input = copy(unhashed(buildRawFamilyFixture("raydium-cpmm").sourceSet));
    input.sources[0]!.family = family;
    input.sources[0]!.adapterType = adapterType;
    input.sources[0]!.programId = PROGRAMS[family][1];
    const built = createMimirShadowSourceSet(input);
    assert.equal(built.sources[0]!.family, family);
    assert.equal(built.sources[0]!.adapterType, adapterType);

    input.sources[0]!.adapterType = 2;
    failure(input, "INVALID_ADAPTER_FAMILY");
  }
});

test("pins canonical Mimir and every family program before hashing", () => {
  const canonical = unhashed(buildRawFamilyFixture("raydium-cpmm").sourceSet);
  const alternateMimir = copy(canonical);
  alternateMimir.mimirProgramId = "11111111111111111111111111111111";
  failure(alternateMimir, "UNSUPPORTED_MIMIR_PROGRAM_ID");

  for (const [family, [adapterType, programId]] of Object.entries(PROGRAMS)) {
    const input = copy(canonical);
    Object.assign(input.sources[0]!, { family, adapterType, programId });
    assert.doesNotThrow(() => createMimirShadowSourceSet(input), family);
    input.sources[0]!.programId = "11111111111111111111111111111111";
    failure(input, "UNSUPPORTED_SOURCE_PROGRAM_ID");
  }
});

test("builds canonical N5 independent of caller source order", () => {
  const first = buildRawFamilyFixture("orca-whirlpool");
  const input = unhashed(first.sourceSet);
  input.sources = Array.from({ length: 5 }, (_, sourceIndex) => {
    const source = unhashed(buildRawFamilyFixture("orca-whirlpool", sourceIndex).sourceSet).sources[0]!;
    return { ...source, sourceIndex, baseMint: input.baseMint, quoteMint: input.quoteMint };
  });
  input.requiredSourceCount = 5;
  const forward = createMimirShadowSourceSet(input);
  const reverse = createMimirShadowSourceSet({ ...input, sources: [...input.sources].reverse() });
  assert.deepEqual(reverse, forward);
  assert.equal(JSON.stringify(reverse), JSON.stringify(forward));
  assert.equal(forward.sources.length, 5);
  assert.equal(new Set([...forward.sources.map((source) => source.poolReadPlan.planHash), forward.readPlan.planHash]).size, 6);
  assert.ok(forward.readPlan.addresses.length <= 46);
});

test("snapshots all caller-owned data and recursively freezes only the result", () => {
  const input = copy(unhashed(buildRawFamilyFixture("orca-whirlpool").sourceSet));
  const expected = createMimirShadowSourceSet(copy(input));
  const built = createMimirShadowSourceSet(input);
  const source = input.sources[0]!;
  const plan = source.poolReadPlan;
  const addresses = plan.addresses;
  const roles = plan.roles;
  const role = roles[0]!;
  input.mimirProgramId = "11111111111111111111111111111111";
  input.sources.push(copy(source));
  source.descriptorId = "mutated";
  addresses[0] = "11111111111111111111111111111111";
  roles.push(copy(role));
  role.address = "11111111111111111111111111111111";
  plan.addresses = [];
  plan.roles = [];
  assert.deepEqual(built, expected);
  assertFrozen(built);
  assert.equal(Object.isFrozen(input), false);
  assert.equal(Object.isFrozen(source), false);
  assert.equal(Object.isFrozen(plan), false);
  assert.equal(Object.isFrozen(addresses), false);
  assert.equal(Object.isFrozen(roles), false);
  assert.equal(Object.isFrozen(role), false);
});

test("rejects malformed indices, duplicates, plans, orientation, counts, keys, hashes, and caller hashes", () => {
  const valid = unhashed(buildRawFamilyFixture("orca-whirlpool").sourceSet);
  const withTwo = () => {
    const input = copy(valid);
    const source = unhashed(buildRawFamilyFixture("orca-whirlpool", 1).sourceSet).sources[0]!;
    input.sources.push({ ...source, sourceIndex: 1, baseMint: input.baseMint, quoteMint: input.quoteMint });
    return input;
  };
  let input = withTwo(); input.sources[1]!.sourceIndex = 0; failure(input, "INVALID_SOURCE_INDEX");
  input = withTwo(); input.sources[1]!.sourceIndex = 2; failure(input, "INVALID_SOURCE_INDEX");
  for (const field of ["pool", "sourceConfig", "sourceRing"] as const) { input = withTwo(); input.sources[1]![field] = input.sources[0]![field]; failure(input, "DUPLICATE_SOURCE"); }
  input = copy(valid); input.sources[0]!.poolReadPlan.addresses.push(input.sources[0]!.poolReadPlan.addresses[0]!); failure(input, "DUPLICATE_READ_ADDRESS");
  input = copy(valid); input.sources[0]!.poolReadPlan.roles.push(copy(input.sources[0]!.poolReadPlan.roles[0]!)); failure(input, "DUPLICATE_READ_ROLE");
  input = copy(valid); input.sources[0]!.poolReadPlan.roles[0]!.address = input.feedConfig; failure(input, "INVALID_READ_PLAN_ROLE");
  input = copy(valid); input.sources[0]!.baseMint = input.quoteMint; failure(input, "ORIENTATION_MISMATCH");
  input = copy(valid); input.sources[0]!.direction = "reverse" as "quote-per-base"; failure(input, "ORIENTATION_MISMATCH");
  input = copy(valid); input.requiredSourceCount = 2; failure(input, "INVALID_SOURCE_COUNT");
  input = copy(valid); input.requiredSourceCount = 1.5; assert.throws(() => createMimirShadowSourceSet(input));
  input = copy(valid); input.feedConfig = "not-a-key"; assert.throws(() => createMimirShadowSourceSet(input));
  input = copy(valid); input.programDataSha256 = "A".repeat(64); failure(input, "NONCANONICAL_HASH");
  failure(Object.assign(copy(valid), { sourceSetId: "0".repeat(64) }), "CALLER_SUPPLIED_HASH");
  failure(Object.assign(copy(valid), { readPlan: {} }), "CALLER_SUPPLIED_HASH");
  input = copy(valid); Object.assign(input.sources[0]!.poolReadPlan, { planHash: "0".repeat(64) }); failure(input, "CALLER_SUPPLIED_HASH");
  input = copy(valid); Object.assign(input.sources[0]!.poolReadPlan.roles[0]!, { sourceIndex: 63 }); assert.equal(createMimirShadowSourceSet(input).sources[0]!.poolReadPlan.roles[0]!.sourceIndex, 0);
});

test("rejects pool plans without exact address role coverage", () => {
  const valid = unhashed(buildRawFamilyFixture("orca-whirlpool").sourceSet);
  let input = copy(valid);
  input.sources[0]!.poolReadPlan.roles = [];
  failure(input, "INVALID_READ_PLAN_ROLE");
  for (const address of valid.sources[0]!.poolReadPlan.addresses) {
    input = copy(valid);
    input.sources[0]!.poolReadPlan.roles = input.sources[0]!.poolReadPlan.roles.filter((role) => role.address !== address);
    failure(input, "INVALID_READ_PLAN_ROLE");
  }
});

test("rejects forged imported source and aggregate plan structure before calculation", () => {
  const fixture = buildRawFamilyFixture("orca-whirlpool");
  const calculate = (sourceSet: MimirShadowSourceSet) => calculateMimirShadowPrice({ sourceSet, snapshot: fixture.snapshot, evaluatedAtUnixMs: fixture.expected.unixMs });
  const rejection = (sourceSet: MimirShadowSourceSet, reasonCode: string) => {
    const result = calculate(sourceSet);
    assert.notEqual(result.status, "live");
    assert.equal("reasonCode" in result && result.reasonCode, reasonCode);
  };
  const wrongIndex = copy(fixture.sourceSet);
  wrongIndex.sources[0]!.poolReadPlan.roles[0] = { ...wrongIndex.sources[0]!.poolReadPlan.roles[0]!, sourceIndex: 1 };
  wrongIndex.sources[0]!.poolReadPlan.planHash = readPlanHashFor(wrongIndex.sourceSetId, wrongIndex.sources[0]!.poolReadPlan);
  rejection(wrongIndex, "INVALID_SOURCE_INDEX");

  const mutations: Array<[(sourceSet: MimirShadowSourceSet) => void, string]> = [
    [(sourceSet) => { sourceSet.readPlan.addresses.pop(); }, "INVALID_READ_PLAN_ROLE"],
    [(sourceSet) => { sourceSet.readPlan.roles.pop(); }, "INVALID_READ_PLAN_ROLE"],
    [(sourceSet) => { [sourceSet.readPlan.addresses[0], sourceSet.readPlan.addresses[1]] = [sourceSet.readPlan.addresses[1]!, sourceSet.readPlan.addresses[0]!]; }, "INVALID_READ_PLAN"],
    [(sourceSet) => { [sourceSet.readPlan.roles[0], sourceSet.readPlan.roles[1]] = [sourceSet.readPlan.roles[1]!, sourceSet.readPlan.roles[0]!]; }, "INVALID_READ_PLAN_ROLE"],
    [(sourceSet) => { sourceSet.readPlan.addresses.push("11111111111111111111111111111111"); sourceSet.readPlan.roles.push({ address: "11111111111111111111111111111111", role: "extra", sourceIndex: null }); }, "INVALID_READ_PLAN"],
    [(sourceSet) => { sourceSet.readPlan.roles.push({ address: sourceSet.feedConfig, role: "extra", sourceIndex: null }); }, "INVALID_READ_PLAN_ROLE"],
  ];
  for (const [mutate, reasonCode] of mutations) {
    const sourceSet = copy(fixture.sourceSet);
    mutate(sourceSet);
    sourceSet.readPlan.planHash = readPlanHashFor(sourceSet.sourceSetId, sourceSet.readPlan);
    rejection(sourceSet, reasonCode);
  }
});

test("allows syntactic foreign identity to build but coherent calculation remains fail-closed", () => {
  const fixture = buildRawFamilyFixture("orca-whirlpool");
  const input = unhashed(fixture.sourceSet);
  const foreign = buildRawFamilyFixture("orca-whirlpool", 1).sourceSet;
  input.feedConfig = foreign.feedConfig;
  input.sources[0]!.sourceConfig = foreign.sources[0]!.sourceConfig;
  input.sources[0]!.sourceRing = foreign.sources[0]!.sourceRing;
  const built = createMimirShadowSourceSet(input);
  const result = calculateMimirShadowPrice({ sourceSet: built, snapshot: fixture.snapshot, evaluatedAtUnixMs: fixture.expected.unixMs });
  assert.notEqual(result.status, "live");
  assert.equal("priceX64" in result, false);
  assert.equal("priceMantissa" in result, false);
  assert.equal("priceExponent" in result, false);
});
