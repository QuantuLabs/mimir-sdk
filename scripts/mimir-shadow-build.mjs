import { createHash } from "node:crypto";
import { chmod, cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packageRoot = path.join(root, "packages/mimir-shadow");
const sourceRoot = path.join(packageRoot, "src");
const vendorRoot = path.join(packageRoot, "vendor/mimir-oracle-core");
const wasmPath = path.join(vendorRoot, "mimir_oracle_core_bg.wasm");
const expectedWasmSha = "b77536afabd412ba758abe7c44d87b813bdcaef7993c2f5434853484130b34ae";
const expectedWasmSize = 172398;
const expectedWasmProvenanceSha = "e8328227c0d8933c09cf4d85c74a5e1bfbfab60b7d8081143c549b7a286cf770";
const canonicalSbfSourceCommit = "fe5f99bceea835c32735ccf3dd28840a01ce1bd1";
const canonicalSbfSourceTree = "e66eedd68d95b5d81384b464c9fdfc714fbdd7f5";
const canonicalSbfSourceDirty = true;
const canonicalSbfTrackedDiffSha256 = "488189081ecc0e405463a1d4a5b33483e7f1a273294638541b8bf57776ee9a71";
const canonicalSbfManifestSha256 = "6fe7343b204f6d0e76a402b58e46d06a2796ad91668f200beefef33caf9e93fb";
const canonicalSbfSha256 = "078f56aa20b87b6b16eae316e1508a36b2cb44895bed9b05c79004759b842b95";
const canonicalSbfSize = 904952;
const coreSourceCommit = "fe5f99bceea835c32735ccf3dd28840a01ce1bd1";
const coreSourceTree = "e66eedd68d95b5d81384b464c9fdfc714fbdd7f5";
const coreSourceDirty = true;
const coreSourceTrackedDiffSha256 = "488189081ecc0e405463a1d4a5b33483e7f1a273294638541b8bf57776ee9a71";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const wasmBuild = await readFile(path.join(vendorRoot, "wasm-build.json"));
if (sha256(wasmBuild) !== expectedWasmProvenanceSha) throw new Error("Authenticated Mimir oracle core WASM provenance mismatch");
const canonical = (value) => {
  if (value === null || typeof value === "string" || typeof value === "boolean" || typeof value === "number") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
};
const walk = async (directory) => (await Promise.all((await readdir(directory, { withFileTypes: true })).map(async (entry) => {
  const full = path.join(directory, entry.name);
  return entry.isDirectory() ? walk(full) : [full];
}))).flat();

await mkdir(vendorRoot, { recursive: true });
const wasm = await readFile(wasmPath);
if (wasm.length !== expectedWasmSize || sha256(wasm) !== expectedWasmSha) throw new Error("Authenticated Mimir oracle core WASM mismatch");
const base64 = wasm.toString("base64");
const byteModule = `// Generated from vendor/mimir-oracle-core/mimir_oracle_core_bg.wasm.\nconst BASE64 = ${JSON.stringify(base64)};\nfunction decodeBase64(value: string): Uint8Array {\n  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";\n  const clean = value.replace(/=+$/, "");\n  const output = new Uint8Array(Math.floor(clean.length * 3 / 4));\n  let accumulator = 0; let bits = 0; let offset = 0;\n  for (const character of clean) {\n    const digit = alphabet.indexOf(character);\n    if (digit < 0) throw new Error("Invalid embedded WASM base64");\n    accumulator = (accumulator << 6) | digit; bits += 6;\n    if (bits >= 8) { bits -= 8; output[offset++] = (accumulator >>> bits) & 255; }\n  }\n  return offset === output.length ? output : output.slice(0, offset);\n}\nexport const MIMIR_ORACLE_CORE_WASM_BYTES = decodeBase64(BASE64);\n`;
await writeFile(path.join(sourceRoot, "internal/wasm-bytes.ts"), byteModule);

const calculationFiles = (await walk(sourceRoot))
  .filter((file) => file.endsWith(".ts"))
  .filter((file) => !file.endsWith("/types.ts") && !file.endsWith("/provenance.ts"))
  .sort((left, right) => path.relative(packageRoot, left).localeCompare(path.relative(packageRoot, right)));
const engineArtifactSha256 = await Promise.all(calculationFiles.map(async (file) => sha256(await readFile(file))));
const provenanceWithoutId = {
  schema: "mimir-shadow-engine-provenance-v1",
  packageName: "mimir-shadow",
  packageVersion: "0.1.0",
  runnerSourceCommit: "c567370c2404ca682572276969c85be6351ec716",
  observerBlobIds: [
    "cb7b40291c5c3b3cf47af6c919d676f9be2dc429",
    "a7202ef5080ed0eb889f40bbf4fa42e93edc4515",
    "171fc264c8fea227056580e17754d2a17f517865",
    "84bbd728394f0a3389f4d4f1602ab59002ce79be"
  ],
  coreSourceCommit,
  coreSourceTree,
  coreSourceDirty,
  coreSourceTrackedDiffSha256,
  canonicalSbfSourceCommit,
  canonicalSbfSourceTree,
  canonicalSbfSourceDirty,
  canonicalSbfTrackedDiffSha256,
  canonicalSbfManifestSha256,
  canonicalSbfSha256,
  canonicalSbfSize,
  wasmSize: expectedWasmSize,
  wasmProvenanceSha256: expectedWasmProvenanceSha,
  canonicalArtifactAudit: "PASS_CANONICAL_ARTIFACTS",
  engineArtifactSha256,
  wasmSha256: expectedWasmSha,
  vectorSha256: [
    "5b19392208ae5abe24d82a40bbc7c15552d3b8900f5ee5d5378d8353594ec53f",
    "1f9ceaf46fce8859624eee4cc61da173037d75426fac0c9f01af35409af19cb3",
    "e5084e1cfd98e10a39ab34920385b2572bc3b902f46b48126c7fdd407125bb87",
    "8cc1fd858b2a8562c91abdf7e311adfb136e20b0dcacd7d678d0e821c2f2a6c2"
  ]
};
const provenance = { ...provenanceWithoutId, engineId: `sha256:${sha256(Buffer.from(canonical(provenanceWithoutId)))}` };
const provenanceSource = `import type { MimirShadowEngineProvenance } from "./types.js";\nexport const MIMIR_SHADOW_ENGINE_PROVENANCE: MimirShadowEngineProvenance = Object.freeze(${JSON.stringify(provenance, null, 2)});\n`;
await writeFile(path.join(sourceRoot, "provenance.ts"), provenanceSource);
await writeFile(path.join(vendorRoot, "provenance.json"), `${canonical(provenance)}\n`);

await rm(path.join(packageRoot, "dist"), { recursive: true, force: true });
await Promise.all([
  build({ entryPoints: [path.join(sourceRoot, "index.ts")], outfile: path.join(packageRoot, "dist/esm/index.js"), bundle: true, format: "esm", platform: "browser", target: "es2022", legalComments: "none" }),
  build({ entryPoints: [path.join(sourceRoot, "index.ts")], outfile: path.join(packageRoot, "dist/browser/index.js"), bundle: true, format: "esm", platform: "browser", target: "es2022", legalComments: "none" }),
  build({ entryPoints: [path.join(sourceRoot, "index.ts")], outfile: path.join(packageRoot, "dist/cjs/index.cjs"), bundle: true, format: "cjs", platform: "node", target: "node18", legalComments: "none" }),
]);
const configPath = path.join(packageRoot, "tsconfig.json");
const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
if (configFile.error) throw new Error(ts.flattenDiagnosticMessageText(configFile.error.messageText, "\n"));
const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, packageRoot, undefined, configPath);
const program = ts.createProgram(parsed.fileNames, parsed.options);
const emit = program.emit();
const diagnostics = ts.getPreEmitDiagnostics(program).concat(emit.diagnostics);
if (diagnostics.length > 0) throw new Error(ts.formatDiagnosticsWithColorAndContext(diagnostics, { getCanonicalFileName: (file) => file, getCurrentDirectory: () => root, getNewLine: () => "\n" }));
for (const file of await walk(path.join(packageRoot, "dist"))) await chmod(file, 0o644);

const esm = await readFile(path.join(packageRoot, "dist/esm/index.js"));
const browser = await readFile(path.join(packageRoot, "dist/browser/index.js"));
const cjs = await readFile(path.join(packageRoot, "dist/cjs/index.cjs"));
const buildReceiptPath = path.join(packageRoot, "dist/build-receipt.json");
await writeFile(buildReceiptPath, `${canonical({
  schema: "mimir-shadow-build-receipt-v1",
  packageVersion: "0.1.0",
  engineId: provenance.engineId,
  wasmSha256: expectedWasmSha,
  wasmSize: expectedWasmSize,
  coreSourceCommit,
  coreSourceTree,
  coreSourceDirty,
  coreSourceTrackedDiffSha256,
  canonicalSbfSourceCommit,
  canonicalSbfSourceTree,
  canonicalSbfSourceDirty,
  canonicalSbfTrackedDiffSha256,
  canonicalSbfManifestSha256,
  canonicalSbfSha256,
  canonicalSbfSize,
  canonicalArtifactAudit: provenance.canonicalArtifactAudit,
  outputs: {
    "browser/index.js": sha256(browser),
    "cjs/index.cjs": sha256(cjs),
    "esm/index.js": sha256(esm)
  }
})}\n`);
await chmod(buildReceiptPath, 0o644);
console.log(JSON.stringify({ package: "mimir-shadow@0.1.0", engineId: provenance.engineId, wasmSha256: expectedWasmSha, engineArtifactSha256 }, null, 2));
