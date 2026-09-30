import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const REPORT_PATH =
  process.env.MIMIR_ONCHAIN_ORACLE_BOUNDARY_REPORT ??
  path.join("reports", "onchain-oracle-boundary-latest.json");

const PROGRAM_REPO =
  process.env.MIMIR_PROGRAM_REPO ?? path.join("..", "mimir-program");

const HASH_DOMAIN = "MIMIR_ONCHAIN_ORACLE_BOUNDARY_V1";

const DENIED_MARKERS = [
  { name: "pyth", asciiHex: "70797468" },
  { name: "switchboard", asciiHex: "737769746368626f617264" },
  { name: "lazer", asciiHex: "6c617a6572" },
] as const;

interface ScanHit {
  file: string;
  marker: string;
}

interface ScannedFileEvidence {
  path: string;
  sha256: string;
  bytes: number;
}

function toPosixPath(value: string): string {
  return value.split(path.sep).join("/");
}

function relativePath(value: string): string {
  return toPosixPath(path.relative(process.cwd(), value));
}

function sha256Hex(data: string): string {
  return createHash("sha256").update(data, "utf8").digest("hex");
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((entry) => stableValue(entry));
  if (value != null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      out[key] = stableValue(source[key]);
    }
    return out;
  }
  return value;
}

function stableStringify(value: unknown): string {
  return JSON.stringify(stableValue(value));
}

function prettyStable(value: unknown): string {
  return `${JSON.stringify(stableValue(value), null, 2)}\n`;
}

async function rustFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".rs"))
    .map((entry) => path.join(directory, entry.name))
    .sort();
}

async function collectOnchainFiles(): Promise<string[]> {
  const repoRoot = path.resolve(PROGRAM_REPO);
  const oracleRoot = path.join(repoRoot, "programs", "mimir-oracle");
  const files = [
    path.join(repoRoot, "Cargo.toml"),
    path.join(repoRoot, "Cargo.lock"),
    path.join(oracleRoot, "Cargo.toml"),
    ...(await rustFiles(path.join(oracleRoot, "src"))),
    ...(await rustFiles(path.join(oracleRoot, "tests"))),
  ];
  return files.sort();
}

async function scanFiles(
  files: readonly string[],
): Promise<{ hits: ScanHit[]; evidence: ScannedFileEvidence[] }> {
  const hits: ScanHit[] = [];
  const evidence: ScannedFileEvidence[] = [];
  for (const file of files) {
    const contents = await readFile(file, "utf8");
    const relative = relativePath(file);
    evidence.push({
      path: relative,
      sha256: sha256Hex(contents),
      bytes: Buffer.byteLength(contents, "utf8"),
    });
    const lowered = contents.toLowerCase();
    for (const marker of DENIED_MARKERS) {
      const markerText = Buffer.from(marker.asciiHex, "hex").toString("utf8");
      if (lowered.includes(markerText)) {
        hits.push({
          file: relative,
          marker: marker.name,
        });
      }
    }
  }
  return { hits, evidence };
}

async function main(): Promise<void> {
  const scannedFiles = await collectOnchainFiles();
  const { hits, evidence } = await scanFiles(scannedFiles);
  const programRoot = path.resolve(PROGRAM_REPO);
  const oracleRoot = path.join(programRoot, "programs", "mimir-oracle");

  const reportWithoutHash = {
    schema: "mimir-onchain-oracle-boundary-report-v1",
    hashDomain: HASH_DOMAIN,
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      extendsProgramData: false,
      deploysProgram: false,
    },
    program: {
      repository: relativePath(programRoot),
      oracleRoot: relativePath(oracleRoot),
      scannedFileCount: scannedFiles.length,
      scannedFiles: scannedFiles.map((file) => relativePath(file)),
      scannedFileEvidence: evidence,
    },
    deniedMarkers: DENIED_MARKERS,
    scan: {
      caseInsensitiveAscii: true,
      matchCount: hits.length,
      hits,
    },
    onchainExternalOracleDependency: hits.length !== 0,
  };
  const report = {
    ...reportWithoutHash,
    reportHash: sha256Hex(
      `${HASH_DOMAIN}:${stableStringify(reportWithoutHash)}`,
    ),
  };

  if (hits.length !== 0) {
    throw new Error(
      `on-chain external oracle markers found:\n${prettyStable(hits)}`,
    );
  }

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, prettyStable(report), "utf8");
  console.log(`on-chain oracle boundary report: ${REPORT_PATH}`);
  console.log(`scanned files: ${scannedFiles.length}`);
  console.log("external oracle markers: 0");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
