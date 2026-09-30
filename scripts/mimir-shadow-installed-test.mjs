import { cp, mkdtemp, readFile, readdir, rm, symlink, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const npmCache = await mkdtemp(path.join(os.tmpdir(), "mimir-shadow-install-cache-"));
const offlineNodeModules = path.resolve(root, "node_modules");
const run = (command, args, cwd, extraEnv = {}) => {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", env: { ...process.env, NO_DNA: "1", npm_config_cache: npmCache, npm_config_offline: "true", npm_config_audit: "false", npm_config_fund: "false", ...extraEnv } });
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
};
run(process.execPath, [path.join(root, "scripts/mimir-shadow-build.mjs")], root);
const packed = JSON.parse(run("npm", ["pack", "--workspace", "packages/mimir-shadow", "--json", "--ignore-scripts"], root))[0];
const tarPath = path.resolve(root, packed.filename);
const cohort = await mkdtemp(path.join(os.tmpdir(), "mimir-shadow-installed-"));
const install = async (name, packageJson) => {
  const directory = path.join(cohort, name); await mkdir(directory);
  await writeFile(path.join(directory, "package.json"), JSON.stringify(packageJson));
  run("npm", ["install", tarPath, "--offline", "--ignore-scripts", "--no-audit", "--no-fund"], directory);
  return directory;
};
try {
  const fixtureStage = path.join(cohort, "fixture-stage"); await mkdir(fixtureStage);
  await cp(path.join(root, "packages/mimir-shadow"), path.join(fixtureStage, "packages/mimir-shadow"), { recursive: true });
  await symlink(offlineNodeModules, path.join(fixtureStage, "node_modules"));
  await writeFile(path.join(fixtureStage, "fixture.mjs"), `
import { buildRawFamilyFixture } from "./packages/mimir-shadow/tests/fixtures/raw-family-fixtures.ts";
const fixture = buildRawFamilyFixture("orca-whirlpool");
const { schema, sourceSetId, readPlan, sources, ...root } = fixture.sourceSet;
const sourceSetInput = { ...root, sources: sources.map(({ poolReadPlan, ...source }) => ({ ...source, poolReadPlan: { addresses: poolReadPlan.addresses, roles: poolReadPlan.roles.map(({ address, role }) => ({ address, role })) } })) };
console.log(JSON.stringify({
  sourceSetInput,
  snapshot: {
    ...fixture.snapshot,
    context: { ...fixture.snapshot.context, slot: fixture.snapshot.context.slot.toString() },
    accounts: fixture.snapshot.accounts.map((account) => ({ ...account, lamports: account.lamports.toString(), data: Array.from(account.data) })),
  },
  evaluatedAtUnixMs: fixture.expected.unixMs,
}));
`);
  const fixtureJson = run(process.execPath, ["--import", path.join(offlineNodeModules, "tsx/dist/loader.mjs"), "fixture.mjs"], fixtureStage).trim();
  const calculation = (api) => `const fixture = JSON.parse(${JSON.stringify(fixtureJson)}); fixture.snapshot.context.slot = BigInt(fixture.snapshot.context.slot); fixture.snapshot.accounts = fixture.snapshot.accounts.map((account) => ({ ...account, lamports: BigInt(account.lamports), data: Uint8Array.from(account.data) })); const sourceSet = ${api}.createMimirShadowSourceSet(fixture.sourceSetInput); const result = ${api}.calculateMimirShadowPrice({ sourceSet, snapshot: fixture.snapshot, evaluatedAtUnixMs: fixture.evaluatedAtUnixMs }); if (result.status !== "live" || result.priceX64 !== 18446744073709551616n) throw new Error("installed calculation failed:" + result.status); const marker = "mimir-shadow-live:" + result.priceX64.toString();`;

  const esm = await install("esm", { name: "shadow-esm-consumer", private: true, type: "module" });
  await writeFile(path.join(esm, "index.mjs"), `import * as api from "mimir-shadow"; ${calculation("api")} console.log(marker);\n`);
  const esmMarker = run(process.execPath, ["index.mjs"], esm).trim();
  if (esmMarker !== "mimir-shadow-live:18446744073709551616") throw new Error("ESM live marker missing");
  const cjs = await install("cjs", { name: "shadow-cjs-consumer", private: true });
  await writeFile(path.join(cjs, "index.cjs"), `const api = require("mimir-shadow"); ${calculation("api")} console.log(marker);\n`);
  const cjsMarker = run(process.execPath, ["index.cjs"], cjs).trim();
  if (cjsMarker !== esmMarker) throw new Error("ESM/CJS live marker mismatch");

  const browserInstall = await install("browser-install", { name: "shadow-browser-install", private: true, type: "module" });
  const browser = path.join(cohort, "browser"); await mkdir(browser);
  const browserModules = path.join(browser, "node_modules"); await mkdir(browserModules);
  for (const entry of await readdir(offlineNodeModules, { withFileTypes: true })) {
    if (entry.name === "mimir-shadow") continue;
    const source = path.join(offlineNodeModules, entry.name);
    const target = path.join(browserModules, entry.name);
    if (entry.name.startsWith("@") && entry.isDirectory()) {
      await mkdir(target);
      for (const child of await readdir(source)) await symlink(path.join(source, child), path.join(target, child));
    } else {
      await symlink(source, target);
    }
  }
  await cp(path.join(browserInstall, "node_modules/mimir-shadow"), path.join(browser, "node_modules/mimir-shadow"), { recursive: true });
  await writeFile(path.join(browser, "package.json"), JSON.stringify({ name: "shadow-browser-consumer", private: true, type: "module" }));
  await writeFile(path.join(browser, "svelte.config.js"), `import adapter from "@sveltejs/adapter-static"; export default { kit: { adapter: adapter() } };\n`);
  await writeFile(path.join(browser, "vite.config.js"), `import { sveltekit } from "@sveltejs/kit/vite"; import { defineConfig } from "vite"; export default defineConfig({ plugins: [sveltekit()] });\n`);
  await mkdir(path.join(browser, "src/routes"), { recursive: true });
  await writeFile(path.join(browser, "src/app.html"), `<!doctype html><html><head>%sveltekit.head%</head><body><div style="display:contents">%sveltekit.body%</div></body></html>\n`);
  await writeFile(path.join(browser, "src/routes/+layout.js"), `export const prerender = true;\n`);
  await writeFile(path.join(browser, "src/routes/+page.svelte"), `<script>import * as api from "mimir-shadow"; ${calculation("api")}</script><h1>{marker}</h1>\n`);
  run(path.join(browser, "node_modules/.bin/vite"), ["build"], browser);
  const buildRoot = path.join(browser, "build");
  const walk = async (directory) => (await Promise.all((await readdir(directory, { withFileTypes: true })).map(async (entry) => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  }))).flat();
  const browserReceipt = (await Promise.all((await walk(buildRoot)).map((file) => readFile(file, "utf8")))).some((text) => text.includes(esmMarker));
  if (!browserReceipt) throw new Error("Browser/SvelteKit live calculation receipt missing");
  console.log(JSON.stringify({ tarPath, engineId: (await import(path.join(esm, "node_modules/mimir-shadow/dist/esm/index.js"))).MIMIR_SHADOW_ENGINE_PROVENANCE.engineId, marker: esmMarker, nodeEsm: "pass", nodeCjs: "pass", browserSvelteKit: "pass" }, null, 2));
} finally {
  await rm(cohort, { recursive: true, force: true });
  await rm(npmCache, { recursive: true, force: true });
}
