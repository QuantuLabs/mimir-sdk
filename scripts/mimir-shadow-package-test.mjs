import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packageRoot = path.join(root, "packages/mimir-shadow");
const npmCache = await mkdtemp(path.join(os.tmpdir(), "mimir-shadow-pack-cache-"));
const run = (command, args, cwd = root) => {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", env: { ...process.env, NO_DNA: "1", npm_config_cache: npmCache, npm_config_offline: "true", npm_config_audit: "false", npm_config_fund: "false" } });
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
};
run(process.execPath, [path.join(root, "scripts/mimir-shadow-build.mjs")]);
const packed = JSON.parse(run("npm", ["pack", "--workspace", "packages/mimir-shadow", "--json", "--ignore-scripts"]))[0];
const tarPath = path.resolve(root, packed.filename);
const tar = await readFile(tarPath);
const tarSha256 = createHash("sha256").update(tar).digest("hex");
const inventory = run("tar", ["-tzf", tarPath]).trim().split(/\r?\n/).sort();
for (const required of [
  "package/LICENSE", "package/NOTICE", "package/README.md", "package/package.json",
  "package/dist/esm/index.js", "package/dist/cjs/index.cjs", "package/dist/browser/index.js",
  "package/dist/index.d.ts", "package/dist/build-receipt.json",
  "package/vendor/mimir-oracle-core/mimir_oracle_core_bg.wasm",
  "package/vendor/mimir-oracle-core/wasm-build.json",
  "package/vendor/mimir-oracle-core/provenance.json",
]) if (!inventory.includes(required)) throw new Error(`Missing packed file ${required}`);
if (inventory.some((name) => name.includes("tests/") || name.includes("src/") || name.includes("fixtures/") || name.includes("node_modules/"))) throw new Error("Private source/test/dependency file leaked into tar");
const listing = run("tar", ["-tvzf", tarPath]).trim().split(/\r?\n/);
if (listing.some((line) => !line.startsWith("-"))) throw new Error("Tar contains a symlink, hardlink, or non-regular entry");
const temp = await mkdtemp(path.join(os.tmpdir(), "mimir-shadow-pack-"));
try {
  run("tar", ["-xzf", tarPath, "-C", temp]);
  const wasm = await readFile(path.join(temp, "package/vendor/mimir-oracle-core/mimir_oracle_core_bg.wasm"));
  if (wasm.length !== 173083 || createHash("sha256").update(wasm).digest("hex") !== "b3cac69d1d0f238be9ec25c24a2ea96900c65be0c55a67195b15169e416f5123") throw new Error("Packed WASM mismatch");
  const wasmBuild = await readFile(path.join(temp, "package/vendor/mimir-oracle-core/wasm-build.json"));
  if (createHash("sha256").update(wasmBuild).digest("hex") !== "003288fb9020cbda021714e49d55f42b668ade7e64a97353396e910aede422ea") throw new Error("Packed WASM provenance mismatch");
  const walk = async (dir) => (await Promise.all((await readdir(dir, { withFileTypes: true })).map(async (entry) => entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]))).flat();
  for (const file of await walk(path.join(temp, "package"))) {
    if (/\.wasm$/.test(file)) continue;
    const text = await readFile(file, "utf8");
    if (/\/Users\/|BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY|(?:api[_-]?key|secret[_-]?key)\s*[:=]\s*["'][^"']{8,}["']/i.test(text)) throw new Error(`Packed hygiene failure in ${path.relative(temp, file)}`);
  }
} finally {
  await rm(temp, { recursive: true, force: true });
}
console.log(JSON.stringify({ package: "mimir-shadow@0.1.0", tarPath, tarSha256, size: tar.length, fileCount: inventory.length, inventory }, null, 2));
await rm(npmCache, { recursive: true, force: true });
