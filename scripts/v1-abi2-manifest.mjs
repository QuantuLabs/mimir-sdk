// Builds the V1 (ABI-2) capability manifest from the live deployment (read-only RPC; URL read from the file named by
// MIMIR_RPC_FILE, never printed), the cutover outputs, the bank report + fixtures, the frame-gate build log and the review report,
// then verifies it with verifyMimirAbi2Capability against the live observation. Requires `npm run build`.
// node scripts/v1-abi2-manifest.mjs --cutover <cutover-outputs.json> --bank <bank-report.json> --bank-runner <bank-run.sh>
//   --frame-gate-log <build.log> --review <REVIEW.md> [--ponytail <report>] --source-commit <sha> --app-commit <sha> --indexer-commit <sha>
//   --sdk-tarball <tgz> [--consumer-budget <sha>]... --out <dir>
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import {
  MIMIR_V1_CAPABILITY_MANIFEST_SCHEMA, MIMIR_V1_ABI, MIMIR_V1_CAPABILITY_TAGS, MIMIR_V1_REMOVED_TAGS, MIMIR_V1_LIMITS, MIMIR_V1_STATE,
  assertMimirV1BankGates, decodeV1ClassicFeed, decodeV1CompositeFeed, measureMimirV1Transaction, observeMimirV1Deployment, verifyMimirAbi2Capability,
} from "../dist/src/v1/index.js";
import {
  MIMIR_FUSED_CLASSIC_TAG, decodeMimirFusedClassicData, decodeMimirFusedRefreshData, mimirFusedRecipeBindingVariant, mimirInstructionsSha256,
  mimirRecipeTupleKey, mimirSortedJson,
} from "../dist/src/beta/index.js";

const { values: a } = parseArgs({ options: Object.fromEntries(["cutover", "bank", "bank-runner", "frame-gate-log", "review", "ponytail",
  "source-commit", "app-commit", "indexer-commit", "sdk-tarball", "out"].map((k) => [k, { type: "string" }]).concat([["consumer-budget", { type: "string", multiple: true }]])) });
for (const k of ["cutover", "bank", "bank-runner", "frame-gate-log", "review", "source-commit", "app-commit", "indexer-commit", "sdk-tarball", "out"]) {
  if (!a[k]) throw new Error(`missing --${k}`);
}
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const file = (path) => readFileSync(path);
const json = (path) => JSON.parse(file(path).toString("utf8"));
const HEX32 = /^[0-9a-f]{64}$/;

const rpcUrl = readFileSync(process.env.MIMIR_RPC_FILE ?? (() => { throw new Error("MIMIR_RPC_FILE is not set"); })(), "utf8").trim();
const rpc = async (method, params = []) => {
  const res = await fetch(rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const body = await res.json();
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return body.result;
};
const readAccount = async (address) => {
  const v = (await rpc("getAccountInfo", [address, { encoding: "base64", commitment: "finalized" }])).value;
  return v && { owner: v.owner, executable: v.executable, data: Uint8Array.from(Buffer.from(v.data[0], "base64")) };
};

const cutover = json(a.cutover);
const observed = await observeMimirV1Deployment({ programId: cutover.programId, elfLength: cutover.elfLen, clusterGenesisHash: await rpc("getGenesisHash"), readAccount });
if (observed.programDataAddress !== cutover.programData || String(observed.deploymentSlot) !== cutover.deploySlot || observed.elfSha256 !== cutover.elfSha256) {
  throw new Error("live deployment differs from the cutover outputs");
}

const report = json(a.bank);
assertMimirV1BankGates(report);
const fixtures = join(dirname(a.bank), "recipes");
const recipeOf = (d) => ({ adapterType: d.adapterType, adapterVersion: d.adapterVersion, mode: d.mode, temporalKind: d.temporalKind,
  externalWidth: d.externalWidth, bindingWidth: d.bindingWidth, accountsBindingVersion: d.bindingVersion });
const recipes = new Map();
const cells = await Promise.all(Object.entries(report.candidate.cells).sort(([x], [y]) => x < y ? -1 : 1).map(async ([id, cell]) => {
  const fixturePath = join(fixtures, `${id}.json`); const fixture = json(fixturePath);
  const ix = { programAddress: fixture.refresh.instruction.program_id, data: Uint8Array.from(Buffer.from(fixture.refresh.instruction.data_hex, "hex")),
    accounts: fixture.refresh.instruction.accounts.map(([address, isSigner, isWritable]) => ({ address, isSigner, isWritable })) };
  const classic = ix.data[0] === MIMIR_FUSED_CLASSIC_TAG;
  const wire = classic ? decodeMimirFusedClassicData(ix.data) : decodeMimirFusedRefreshData(ix.data);
  const account = Uint8Array.from(Buffer.from(cell.account_hex, "hex"));
  const feed = classic ? decodeV1ClassicFeed(account) : decodeV1CompositeFeed(account);
  const primary = feed.rows.map((r) => recipeOf(r.descriptor)); const converter = (feed.converter?.rows ?? []).map((r) => recipeOf(r.descriptor));
  const action = wire.nextSnapshotRevision === wire.previousSnapshotRevision ? "sample" : "publish";
  const payer = fixture.transactions[0].payer;
  const recipeTupleKeys = [...primary, ...converter].map((r) => {
    const key = mimirRecipeTupleKey(r);
    const entry = recipes.get(key) ?? { recipe: r, cells: {} }; recipes.set(key, entry);
    (entry.cells[action] ??= new Set()).add(id);
    return key;
  });
  const signers = new Set([payer, ...ix.accounts.filter((m) => m.isSigner).map((m) => m.address)]);
  return { id, fixtureSha256: sha(file(fixturePath)), action, recipe: recipeTupleKeys[0], sourceCount: recipeTupleKeys.length, converter: converter.length > 0,
    keys: cell.keys, bytes: measureMimirV1Transaction(payer, [ix]).bytes, instructions: 1, signers: signers.size, freeKeys: MIMIR_V1_LIMITS.staticKeys - cell.keys,
    cuBefore: report.gates.cu.cells[id]?.max?.[0] ?? null, cuAfter: cell.cu.max, outputSha256: sha(account),
    status: cell.error == null && cell.cu.n > 0 ? "measured" : "open", executionKind: classic ? "classic" : "composite",
    primarySourceCount: primary.length, converterSourceCount: converter.length, recipeTupleKeys, instructionsSha256: await mimirInstructionsSha256([ix]) };
}));

const build = file(a["frame-gate-log"]).toString("utf8");
const buildJson = JSON.parse(build.trim().split("\n").at(-1));
const frameGate = { toolchain: buildJson.toolchain, logSha256: sha(build),
  passed: !/Stack offset|exceeded|overflows the maximum allowed frame space/.test(build) && buildJson.sha256 === cutover.elfSha256 && buildJson.size === cutover.elfLen };
const budgets = (a["consumer-budget"] ?? []).map((s) => { if (!HEX32.test(s)) throw new Error(`bad --consumer-budget ${s}`); return { schema: "mimir-consumer-budget-a2-v1", sha256: s }; });
const tarball = file(a["sdk-tarball"]);
const pkg = json(new URL("../package.json", import.meta.url));

const manifest = {
  schema: MIMIR_V1_CAPABILITY_MANIFEST_SCHEMA, abi: MIMIR_V1_ABI, clusterGenesisHash: observed.clusterGenesisHash, programId: observed.programId,
  programDataAddress: observed.programDataAddress, deploymentSlot: observed.deploymentSlot, sourceCommit: a["source-commit"],
  elfSha256: observed.elfSha256, elfLength: cutover.elfLen, sdkVersion: pkg.version, sdkTarballSha256: sha(tarball),
  appCommit: a["app-commit"], indexerCommit: a["indexer-commit"], tags: MIMIR_V1_CAPABILITY_TAGS, removedTags: MIMIR_V1_REMOVED_TAGS,
  state: MIMIR_V1_STATE, limits: MIMIR_V1_LIMITS,
  recipes: [...recipes.entries()].sort(([x], [y]) => x < y ? -1 : 1).map(([, { recipe: r, cells: byAction }]) => ({ ...r,
    bindingVariant: mimirFusedRecipeBindingVariant(r), clusterEnabled: true,
    exactElfCells: Object.fromEntries(Object.entries(byAction).map(([act, ids]) => [act, [...ids].sort()])) })),
  consumerBudgets: budgets,
  bank: { runnerSha256: sha(file(a["bank-runner"])), candidateElfSha256: report.candidate_elf_sha256, cells },
  frameGate,
  review: { codexReviewReportSha256: sha(file(a.review)), ponytailReportSha256: sha(file(a.ponytail ?? a.review)) },
};
const manifestSha256 = sha(Buffer.from(mimirSortedJson(manifest), "utf8"));
const capability = await verifyMimirAbi2Capability({ manifest: JSON.parse(mimirSortedJson(manifest)), expectedManifestSha256: manifestSha256, observed });
mkdirSync(a.out, { recursive: true });
writeFileSync(join(a.out, "mimir-v1-capability-manifest.json"), mimirSortedJson(manifest));
writeFileSync(join(a.out, "mimir-v1-capability-manifest.sha256"), `${manifestSha256}\n`);
writeFileSync(join(a.out, "mimir-v1-deployment-observation.json"), mimirSortedJson(observed));
console.log(JSON.stringify({ manifestSha256, verified: capability.manifestSha256 === manifestSha256, programId: observed.programId,
  deploymentSlot: observed.deploymentSlot, elfSha256: observed.elfSha256, cells: cells.length, recipes: manifest.recipes.length,
  frameGate: frameGate.passed, consumerBudgets: budgets.length }));
