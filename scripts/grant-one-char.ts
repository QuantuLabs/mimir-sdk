import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { address, createSolanaRpc } from "@solana/kit";
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import {
  buildMimirSetOneCharAllowanceInstruction,
  deriveMimirBetaCanonicalPdas,
  getMimirOneCharAllowance,
} from "../src/beta/index.js";
import { redactRpcUrl } from "./mainnet-rpc-guard.js";

const { values } = parseArgs({ options: {
  wallet: { type: "string" },
  count: { type: "string" },
  keypair: { type: "string" },
  program: { type: "string" },
  rpc: { type: "string" },
  send: { type: "boolean", default: false },
} });

function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`missing --${name}`);
  return value;
}

const wallet = address(required("wallet", values.wallet));
const countText = required("count", values.count);
if (!/^[0-9]+$/.test(countText)) throw new Error("--count must be an unsigned integer");
const remaining = BigInt(countText);
const programId = address(required("program", values.program ?? process.env.MIMIR_PROGRAM_ID));
const rpcUrl = required("rpc", values.rpc ?? process.env.SOLANA_RPC_URL);
const keypairPath = required("keypair", values.keypair);
let governance: Keypair;
try {
  governance = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(keypairPath, "utf8"))));
} catch {
  console.error("governance keypair file could not be loaded");
  process.exit(1);
}

const current = await getMimirOneCharAllowance(createSolanaRpc(rpcUrl), wallet, { programId });
const { admin } = await deriveMimirBetaCanonicalPdas(programId);
const ix = await buildMimirSetOneCharAllowanceInstruction({ programId, governance: address(governance.publicKey.toBase58()),
  adminConfig: admin[0], wallet, expectedRevision: current.revision, remaining });
const instruction = new TransactionInstruction({ programId: new PublicKey(ix.programAddress), data: Buffer.from(ix.data),
  keys: ix.accounts.map((account) => ({ pubkey: new PublicKey(account.address), isSigner: account.isSigner, isWritable: account.isWritable })) });

const connection = new Connection(rpcUrl, "confirmed");
const blockhash = await connection.getLatestBlockhash("confirmed");
const tx = new Transaction({ feePayer: governance.publicKey, ...blockhash }).add(instruction);
tx.sign(governance);
const simulation = await connection.simulateTransaction(tx);
const report = { rpc: redactRpcUrl(rpcUrl), programId, wallet, allowance: current.address, governance: governance.publicKey.toBase58(),
  current: { exists: current.exists, remaining: current.remaining.toString(), revision: current.revision.toString() },
  next: { remaining: remaining.toString(), revision: (current.revision + 1n).toString() },
  simulation: { err: simulation.value.err, unitsConsumed: simulation.value.unitsConsumed ?? null }, mode: values.send ? "send" : "dry-run" };
console.log(JSON.stringify(report, null, 2));
if (simulation.value.err) {
  console.error(JSON.stringify(simulation.value.logs ?? []));
  process.exit(1);
}
if (values.send) {
  const signature = await connection.sendRawTransaction(tx.serialize());
  const confirmation = await connection.confirmTransaction({ signature, ...blockhash }, "confirmed");
  if (confirmation.value.err) throw new Error(`grant failed: ${JSON.stringify(confirmation.value.err)}`);
  console.log(JSON.stringify({ signature }));
}
