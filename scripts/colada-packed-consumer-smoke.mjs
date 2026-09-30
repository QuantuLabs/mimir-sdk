import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  lstatSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const coladaSource = process.env.MIMIR_COLADA_SDK_SOURCE;
const coladaCommit = process.env.MIMIR_COLADA_SDK_COMMIT?.trim();
if (!coladaSource || !/^[0-9a-f]{40}$/.test(coladaCommit ?? "")) {
  throw new Error("MIMIR_COLADA_SDK_SOURCE and MIMIR_COLADA_SDK_COMMIT must name an exact Colada Git cohort");
}

const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const smokeRoot = mkdtempSync(join(tmpdir(), "mimir-colada-packed-consumer-"));
const run = (command, args, options = {}) =>
  execFileSync(command, args, { stdio: "inherit", ...options });
const sha256 = (path) =>
  createHash("sha256").update(readFileSync(path)).digest("hex");

try {
  const packageCommit = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: packageRoot,
    encoding: "utf8",
  }).trim();
  const packResult = JSON.parse(
    execFileSync(
      "npm",
      ["pack", "--ignore-scripts", "--json", "--pack-destination", smokeRoot],
      {
        cwd: packageRoot,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "inherit"],
      },
    ),
  );
  const filename = packResult?.[0]?.filename;
  if (typeof filename !== "string" || filename.length === 0) {
    throw new Error("Colada consumer smoke could not resolve the Mimir tarball");
  }
  const tarballPath = join(smokeRoot, filename);
  const tarballSha256 = sha256(tarballPath);

  const extractedPackageRoot = join(smokeRoot, "extracted-mimir-sdk");
  run("mkdir", [extractedPackageRoot]);
  run("tar", ["-xzf", tarballPath, "-C", extractedPackageRoot, "--strip-components=1"]);

  const coladaRoot = join(smokeRoot, "colada-sdk");
  run("git", ["clone", "--no-local", coladaSource, coladaRoot]);
  run("git", ["checkout", "--detach", coladaCommit], { cwd: coladaRoot });
  const resolvedColadaCommit = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: coladaRoot,
    encoding: "utf8",
  }).trim();
  if (resolvedColadaCommit !== coladaCommit) {
    throw new Error(`Unexpected Colada commit: ${resolvedColadaCommit}`);
  }

  run("npm", ["ci"], { cwd: coladaRoot });

  const installedPackageRoot = join(
    coladaRoot,
    "node_modules",
    "@quantulabs",
    "mimir-sdk",
  );
  const installedPackage = lstatSync(installedPackageRoot);
  if (installedPackage.isSymbolicLink() || !installedPackage.isDirectory()) {
    throw new Error("Colada consumer must resolve the vendored Mimir tar as a local directory");
  }
  const installedRealpath = realpathSync(installedPackageRoot);
  const expectedRealpath = realpathSync(
    join(coladaRoot, "node_modules", "@quantulabs", "mimir-sdk"),
  );
  if (installedRealpath !== expectedRealpath) {
    throw new Error("Colada resolved an unexpected Mimir dependency path");
  }

  const declarationPaths = [
    "dist/src/codec.d.ts",
    "dist/src/instructions.d.ts",
    "dist/src/publicApi.d.ts",
  ];
  const declarationHashes = {};
  for (const declarationPath of declarationPaths) {
    const extractedHash = sha256(join(extractedPackageRoot, declarationPath));
    const installedHash = sha256(join(installedPackageRoot, declarationPath));
    if (installedHash !== extractedHash) {
      throw new Error(`Installed declaration hash mismatch: ${declarationPath}`);
    }
    declarationHashes[declarationPath] = installedHash;
  }

  run("npm", ["run", "build"], { cwd: coladaRoot });
  console.log(
    JSON.stringify({
      packageCommit,
      coladaCommit: resolvedColadaCommit,
      tarballSha256,
      installedRealpath,
      declarationHashes,
    }),
  );
} finally {
  rmSync(smokeRoot, { recursive: true, force: true });
}
