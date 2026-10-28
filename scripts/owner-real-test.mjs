// Owner real test: plan, confirm, create one feed on mainnet, read it back.
// MIMIR_RPC=<rpc> MIMIR_KEYPAIR=<keypair.json> node scripts/owner-real-test.mjs <mint> [ticker] [--dry-run-only]
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Mimir } from "@quantulabs/mimir-sdk";

const argv = process.argv.slice(2);
const dryOnly = argv.includes("--dry-run-only");
const [mint, ticker] = argv.filter((a) => a !== "--dry-run-only");
const rpc = process.env.MIMIR_RPC;
if (!rpc) { console.error("MIMIR_RPC is required (your mainnet RPC)."); process.exit(1); }
if (!mint) { console.error("usage: node scripts/owner-real-test.mjs <mint> [ticker] [--dry-run-only]"); process.exit(1); }
if (!dryOnly && !process.env.MIMIR_KEYPAIR) { console.error("MIMIR_KEYPAIR is required (path to your keypair json)."); process.exit(1); }

const wallet = process.env.MIMIR_KEYPAIR ? JSON.parse(readFileSync(process.env.MIMIR_KEYPAIR, "utf8")) : undefined;
const mimir = new Mimir({ rpc, ...(wallet ? { wallet } : {}) });
const sol = (l) => `${(Number(l) / 1e9).toFixed(6)} SOL`;
const args = { mint, ...(ticker ? { ticker } : {}) };

const plan = await mimir.createFeed({ ...args, dryRun: true });
console.log(`payer:  ${mimir.address ?? "(fresh, dry run)"}`);
console.log(`ticker: ${plan.ticker}`);
console.log(`feed:   ${plan.feed}`);
console.log(`pools:  ${plan.pools.map((p) => `${p.venue} ${p.pool}`).join("\n        ")}`);
console.log(`tariff: ${plan.tariffCola} COLA (bought with SOL in buy-cola)`);
console.log(`total:  ${sol(plan.totalLamports)} (excludes the tariff)`);
console.log(`steps:  ${plan.steps.map((s) => `${s.kind} ${sol(s.costLamports)}`).join(", ")}`);
for (const w of plan.warnings) console.log(`warn:   ${w}`);
if (dryOnly) process.exit(0);

const rl = createInterface({ input: process.stdin, output: process.stdout });
const answer = await rl.question("type YES to create on mainnet: ");
rl.close();
if (answer.trim() !== "YES") { console.log("aborted"); process.exit(0); }

const created = await mimir.createFeed({ ...args, onStep: (e) => console.log(`step ${e.kind} ${e.state}${e.index != null ? ` ${e.index}/${e.of}` : ""}${e.signature ? ` ${e.signature}` : ""}`) });
for (const s of created.signatures) console.log(`sig ${s.kind}: ${s.signature} (slot ${s.slot})`);
console.log(`feed:  ${created.feed} (${created.ticker})`);
console.log(`first: ${created.price.price} ${created.price.quote}`);
console.log(`cost:  ${created.cost.sol} SOL`);
const back = await mimir.price(created.feed);
console.log(`read:  ${back.price} ${back.quote} ${back.status}`);
