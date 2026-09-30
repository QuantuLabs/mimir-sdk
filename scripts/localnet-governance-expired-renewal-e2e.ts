import {
  spawn,
  type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir,
  mkdtemp,
  rm,
  writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  type TransactionInstruction,
  } from "@solana/web3.js";
import {
  MIMIR_PROGRAM_ID,
  approveGovernanceActionInstruction,
  createGovernanceActionInstruction,
  decodeGovernanceActionHeader,
  findGovernanceActionPda,
  findGovernancePolicyPda,
  GOVERNANCE_ACTION_OFFSETS,
  GOVERNANCE_POLICY_OFFSETS,
  GovernanceActionStatus,
  GovernancePolicyStatus,
  upsertGovernancePolicyInstruction
} from "../src/index.js";
import {
  buildTestGovernanceActionHeader,
  buildTestGovernancePolicyHeader
} from "../src/fixtures.js";

const REPORT_PATH =
  process.env.MIMIR_LOCALNET_GOVERNANCE_EXPIRED_RENEWAL_REPORT ??
  path.join("reports", "localnet-governance-expired-renewal-e2e-latest.json");
const PROGRAM_ID = process.env.MIMIR_PROGRAM_ID
  ? new PublicKey(process.env.MIMIR_PROGRAM_ID)
  : MIMIR_PROGRAM_ID;
const RPC_PORT = Number(
  process.env.MIMIR_LOCALNET_GOVERNANCE_EXPIRED_RENEWAL_RPC_PORT ?? "19299",
);
const MIN_DELAY_SLOTS = 2n;
const ACTION_TTL_SLOTS = 8n;
const ACTION_EFFECTIVE_LEAD_SLOTS = 4n;

interface TxReport {
  label: string;
  signature: string;
  serializedBytes: number;
  unitsConsumed: number | null;
}

function programSoPath(): string {
  return (
    process.env.MIMIR_PROGRAM_SO ??
    process.env.MIMIR_DEPLOY_ARTIFACT ??
    path.resolve("../mimir-program/target/deploy-localnet-fixture/mimir_oracle.so")
  );
}

function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function writeU64(data: Buffer, offset: number, value: bigint): void {
  data.writeBigUInt64LE(value, offset);
}

function deterministicLocalnetSigner(label: string): Keypair {
  const seed = createHash("sha256")
    .update(`mimir-localnet-governance-expired-renewal:${label}`, "utf8")
    .digest();
  return Keypair.fromSeed(seed.subarray(0, 32));
}

function startValidator(args: {
  ledgerDir: string;
  rpcPort: number;
  programSo: string;
}): ChildProcess {
  return spawn(
    "solana-test-validator",
    [
      "--reset",
      "--quiet",
      "--ledger",
      args.ledgerDir,
      "--rpc-port",
      String(args.rpcPort),
      "--faucet-port",
      String(args.rpcPort + 1_000),
      "--bpf-program",
      PROGRAM_ID.toBase58(),
      args.programSo,
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForRpc(
  connection: Connection,
  validator: ChildProcess,
): Promise<void> {
  const started = performance.now();
  let stderr = "";
  validator.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString("utf8");
  });
  while (performance.now() - started < 20_000) {
    if (validator.exitCode !== null) {
      throw new Error(`validator exited early with code ${validator.exitCode}: ${stderr}`);
    }
    try {
      await connection.getVersion();
      return;
    } catch {
      await sleep(100);
    }
  }
  throw new Error(`validator did not become ready within 20s: ${stderr}`);
}

async function waitForConfirmedSignature(
  connection: Connection,
  signature: string,
): Promise<void> {
  const started = performance.now();
  while (performance.now() - started < 20_000) {
    const status = await connection.getSignatureStatuses([signature], {
      searchTransactionHistory: true,
    });
    const value = status.value[0];
    if (value?.err) throw new Error(`transaction failed: ${JSON.stringify(value.err)}`);
    if (
      value?.confirmationStatus === "confirmed" ||
      value?.confirmationStatus === "finalized"
    ) {
      return;
    }
    await sleep(100);
  }
  throw new Error(`signature was not confirmed within 20s: ${signature}`);
}

async function waitForSlot(connection: Connection, targetSlot: bigint): Promise<string> {
  const started = performance.now();
  let slot = BigInt(await connection.getSlot("processed"));
  while (slot < targetSlot) {
    if (performance.now() - started > 20_000) {
      throw new Error(`slot did not reach ${targetSlot.toString()}`);
    }
    await sleep(100);
    slot = BigInt(await connection.getSlot("processed"));
  }
  return slot.toString();
}

async function sendLocalTx(args: {
  connection: Connection;
  payer: Keypair;
  signers?: Keypair[];
  label: string;
  instructions: TransactionInstruction[];
}): Promise<TxReport> {
  const blockhash = await args.connection.getLatestBlockhash("processed");
  const tx = new Transaction({
    feePayer: args.payer.publicKey,
    blockhash: blockhash.blockhash,
    lastValidBlockHeight: blockhash.lastValidBlockHeight,
  }).add(...args.instructions);
  tx.sign(args.payer, ...(args.signers ?? []));
  const simulation = await args.connection.simulateTransaction(tx);
  if (simulation.value.err) {
    throw new Error(
      `${args.label} simulation failed: ${JSON.stringify(simulation.value.err)} logs=${JSON.stringify(
        simulation.value.logs,
      )}`,
    );
  }
  const signature = await args.connection.sendRawTransaction(tx.serialize(), {
    preflightCommitment: "processed",
  });
  await waitForConfirmedSignature(args.connection, signature);
  return {
    label: args.label,
    signature,
    serializedBytes: tx.serialize().length,
    unitsConsumed: simulation.value.unitsConsumed ?? null,
  };
}

function buildPolicyHeader(args: {
  payer: PublicKey;
  signer1: PublicKey;
  signer2: PublicKey;
  policyBump: number;
}): Buffer {
  return buildTestGovernancePolicyHeader((data) => {
    args.payer.toBuffer().copy(data, GOVERNANCE_POLICY_OFFSETS.authority);
    args.payer.toBuffer().copy(data, GOVERNANCE_POLICY_OFFSETS.signer0);
    args.signer1.toBuffer().copy(data, GOVERNANCE_POLICY_OFFSETS.signer1);
    args.signer2.toBuffer().copy(data, GOVERNANCE_POLICY_OFFSETS.signer2);
    data[GOVERNANCE_POLICY_OFFSETS.threshold] = 2;
    data[GOVERNANCE_POLICY_OFFSETS.status] = GovernancePolicyStatus.Active;
    data[GOVERNANCE_POLICY_OFFSETS.bump] = args.policyBump;
    writeU64(data, GOVERNANCE_POLICY_OFFSETS.minDelaySlots, MIN_DELAY_SLOTS);
    writeU64(data, GOVERNANCE_POLICY_OFFSETS.actionTtlSlots, ACTION_TTL_SLOTS);
    writeU64(data, GOVERNANCE_POLICY_OFFSETS.revision, 1n);
  });
}

function buildActionHeader(args: {
  actionHash: Buffer;
  targetKind: number;
  proposedSlot: bigint;
  effectiveSlot: bigint;
  policy: PublicKey;
  actionBump: number;
}): Buffer {
  return buildTestGovernanceActionHeader(
    args.actionHash,
    args.proposedSlot,
    args.targetKind,
    (data) => {
      args.policy.toBuffer().copy(data, GOVERNANCE_ACTION_OFFSETS.policy);
      data[GOVERNANCE_ACTION_OFFSETS.status] = GovernanceActionStatus.Pending;
      data[GOVERNANCE_ACTION_OFFSETS.approvalMask] = 1;
      data[GOVERNANCE_ACTION_OFFSETS.threshold] = 2;
      writeU64(data, GOVERNANCE_ACTION_OFFSETS.proposedSlot, args.proposedSlot);
      writeU64(data, GOVERNANCE_ACTION_OFFSETS.effectiveSlot, args.effectiveSlot);
      writeU64(
        data,
        GOVERNANCE_ACTION_OFFSETS.expiresSlot,
        args.effectiveSlot + ACTION_TTL_SLOTS,
      );
      writeU64(data, GOVERNANCE_ACTION_OFFSETS.revision, 1n);
      data[GOVERNANCE_ACTION_OFFSETS.bump] = args.actionBump;
    },
  );
}

async function main(): Promise<void> {
  const rpcUrl = `http://127.0.0.1:${RPC_PORT}`;
  const tempDir = await mkdtemp(path.join(tmpdir(), "mimir-localnet-governance-renew-"));
  const ledgerDir = path.join(tempDir, "ledger");
  const programSo = programSoPath();
  const validator = startValidator({ ledgerDir, rpcPort: RPC_PORT, programSo });
  const connection = new Connection(rpcUrl, "processed");
  const txReports: TxReport[] = [];

  try {
    await waitForRpc(connection, validator);
    const payer = Keypair.generate();
    const signer1 = deterministicLocalnetSigner("signer-1");
    const signer2 = deterministicLocalnetSigner("signer-2");
    const airdropSig = await connection.requestAirdrop(
      payer.publicKey,
      1_000_000_000,
    );
    await waitForConfirmedSignature(connection, airdropSig);

    const [policy, policyBump] = findGovernancePolicyPda(0, PROGRAM_ID);
    txReports.push(
      await sendLocalTx({
        connection,
        payer,
        label: "bootstrap-governance-policy",
        instructions: [
          upsertGovernancePolicyInstruction({
            payer: payer.publicKey,
            authority: payer.publicKey,
            policy,
            policyHeader: buildPolicyHeader({
              payer: payer.publicKey,
              signer1: signer1.publicKey,
              signer2: signer2.publicKey,
              policyBump,
            }),
            programId: PROGRAM_ID,
          }),
        ],
      }),
    );

    const actionHash = createHash("sha256")
      .update("MIMIR_LOCALNET_EXPIRED_RENEWAL_ACTION", "ascii")
      .digest();
    const [action, actionBump] = findGovernanceActionPda(actionHash, PROGRAM_ID);
    const targetKind = 1;

    const firstSlot = BigInt(await connection.getSlot("processed"));
    const firstHeader = buildActionHeader({
      actionHash,
      targetKind,
      proposedSlot: firstSlot,
      effectiveSlot: firstSlot + ACTION_EFFECTIVE_LEAD_SLOTS,
      policy,
      actionBump,
    });
    txReports.push(
      await sendLocalTx({
        connection,
        payer,
        label: "create-governance-action:first",
        instructions: [
          createGovernanceActionInstruction({
            payer: payer.publicKey,
            proposer: payer.publicKey,
            policy,
            action,
            actionHeader: firstHeader,
            programId: PROGRAM_ID,
          }),
        ],
      }),
    );
    txReports.push(
      await sendLocalTx({
        connection,
        payer,
        signers: [signer1],
        label: "approve-governance-action:first",
        instructions: [
          approveGovernanceActionInstruction({
            signer: signer1.publicKey,
            policy,
            action,
            actionHash,
            expectedActionRevision: 1n,
            programId: PROGRAM_ID,
          }),
        ],
      }),
    );
    const firstApproved = decodeGovernanceActionHeader(
      (await connection.getAccountInfo(action, "processed"))!.data,
    );
    const reachedSlot = await waitForSlot(connection, firstApproved.expiresSlot + 1n);

    const renewalSlot = BigInt(await connection.getSlot("processed"));
    const renewalHeader = buildActionHeader({
      actionHash,
      targetKind,
      proposedSlot: renewalSlot,
      effectiveSlot: renewalSlot + ACTION_EFFECTIVE_LEAD_SLOTS,
      policy,
      actionBump,
    });
    txReports.push(
      await sendLocalTx({
        connection,
        payer,
        label: "create-governance-action:renew-expired",
        instructions: [
          createGovernanceActionInstruction({
            payer: payer.publicKey,
            proposer: payer.publicKey,
            policy,
            action,
            actionHeader: renewalHeader,
            programId: PROGRAM_ID,
          }),
        ],
      }),
    );
    const renewedPending = decodeGovernanceActionHeader(
      (await connection.getAccountInfo(action, "processed"))!.data,
    );
    if (
      renewedPending.status !== GovernanceActionStatus.Pending ||
      renewedPending.approvalMask !== 1 ||
      renewedPending.revision !== 1n ||
      renewedPending.expiresSlot <= firstApproved.expiresSlot
    ) {
      throw new Error("expired governance action was not renewed to a fresh pending header");
    }

    txReports.push(
      await sendLocalTx({
        connection,
        payer,
        signers: [signer1],
        label: "approve-governance-action:renewed",
        instructions: [
          approveGovernanceActionInstruction({
            signer: signer1.publicKey,
            policy,
            action,
            actionHash,
            expectedActionRevision: 1n,
            programId: PROGRAM_ID,
          }),
        ],
      }),
    );
    const renewedApproved = decodeGovernanceActionHeader(
      (await connection.getAccountInfo(action, "processed"))!.data,
    );
    if (
      renewedApproved.status !== GovernanceActionStatus.Approved ||
      (renewedApproved.approvalMask & 3) !== 3 ||
      renewedApproved.revision !== 2n
    ) {
      throw new Error("renewed governance action did not approve");
    }

    const report = {
      schema: "mimir-localnet-governance-expired-renewal-e2e-v1",
      cluster: "localnet",
      rpcUrl,
      programId: PROGRAM_ID.toBase58(),
      programSo,
      action: action.toBase58(),
      actionHash: actionHash.toString("hex"),
      firstExpiresSlot: firstApproved.expiresSlot.toString(),
      reachedSlot,
      renewedExpiresSlot: renewedApproved.expiresSlot.toString(),
      renewedStatus: renewedApproved.status,
      renewedApprovalMask: renewedApproved.approvalMask,
      renewedRevision: renewedApproved.revision.toString(),
      transactions: txReports,
    };
    const reportHash = sha256Hex(JSON.stringify(report));
    await mkdir(path.dirname(REPORT_PATH), { recursive: true });
    await writeFile(REPORT_PATH, `${JSON.stringify({ ...report, reportHash }, null, 2)}\n`);
    console.log(REPORT_PATH);
    console.log(`renewed action approved: ${renewedApproved.revision.toString()}`);
  } finally {
    validator.kill("SIGTERM");
    await new Promise((resolve) => validator.once("exit", resolve));
    await rm(tempDir, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
