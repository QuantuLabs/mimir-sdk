#!/usr/bin/env node

import { builtinModules } from "node:module";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const nodeBuiltins = new Set([...builtinModules, ...builtinModules.map((name) => `node:${name}`)]);
const result = await build({
  absWorkingDir: packageRoot,
  bundle: true,
  entryPoints: ["src/beta/index.ts"],
  format: "esm",
  legalComments: "none",
  metafile: true,
  outfile: "dist/browser/beta.js",
  platform: "browser",
  sourcemap: "external",
  sourcesContent: false,
  target: "es2022",
});
const inputs = Object.keys(result.metafile.inputs).map((path) =>
  nodeBuiltins.has(path) ? path : resolve(packageRoot, path)
);
const forbidden = inputs.filter((path) =>
  nodeBuiltins.has(path) || path.includes(`${sep}node_modules${sep}@solana${sep}web3.js${sep}`)
);
if (forbidden.length > 0) throw new Error(`Beta browser bundle reached forbidden inputs: ${JSON.stringify(forbidden)}`);
