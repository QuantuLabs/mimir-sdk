import {
  spawn,
  type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir,
  mkdtemp,
  readFile,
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
  decodeGovernancePolicyHeader,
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
  process.env.MIMIR_LOCALNET_GOVERNANCE_LIFECYCLE_REPORT ??
  path.join("reports", "localnet-governance-lifecycle-e2e-latest.json");
const PLAN_REPORT =
  process.env.MIMIR_GOVERNANCE_LIFECYCLE_EXECUTION_PLAN_REPORT ??
  path.join("reports", "governance-lifecycle-execution-plan-latest.json");
const PROGRAM_ID = process.env.MIMIR_PROGRAM_ID
  ? new PublicKey(process.env.MIMIR_PROGRAM_ID)
  : MIMIR_PROGRAM_ID;
const DEFAULT_RPC_PORT = 19199;
const POLICY_VERSION = 0;
const GOVERNANCE_MIN_DELAY_SLOTS = 2n;
const GOVERNANCE_ACTION_TTL_SLOTS = BigInt(
  process.env.MIMIR_LOCALNET_GOVERNANCE_ACTION_TTL_SLOTS ?? "2048",
);
const GOVERNANCE_PROPOSED_SLOT_LAG = BigInt(
  process.env.MIMIR_LOCALNET_GOVERNANCE_PROPOSED_SLOT_LAG ?? "512",
);
const GOVERNANCE_EFFECTIVE_SLOT_LEAD = BigInt(
  process.env.MIMIR_LOCALNET_GOVERNANCE_EFFECTIVE_SLOT_LEAD ?? "128",
);

interface PlanAction {
  targetName: string;
  targetKind: number;
  actionHash: string;
}

interface TxReport {
  label: string;
  signature: string;
  serializedBytes: number;
  simulateMs: number;
  sendAndConfirmMs: number;
  unitsConsumed: number | null;
}

function programSoPath(): string {
  return (
    process.env.MIMIR_PROGRAM_SO ??
    process.env.MIMIR_DEPLOY_ARTIFACT ??
    path.resolve("../mimir-program/target/deploy-localnet-fixture/mimir_oracle.so")
  );
}

function stableStringify(value: unknown): string {
  return JSON.stringify(
    value,
    (_key, inner) => {
      if (typeof inner === "bigint") return inner.toString();
      if (inner && typeof inner === "object" && !Array.isArray(inner)) {
        return Object.fromEntries(
          Object.entries(inner as Record<string, unknown>).sort(([a], [b]) =>
            a.localeCompare(b),
          ),
        );
      }
      return inner;
    },
    2,
  );
}

function sha256Hex(bytes: string | Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function hex32ToBytes(hex: string, label: string): Buffer {
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error(label);
  return Buffer.from(hex, "hex");
}

function writeU64(data: Buffer, offset: number, value: bigint): void {
  data.writeBigUInt64LE(value, offset);
}

function deterministicLocalnetSigner(label: string): Keypair {
  const seed = createHash("sha256")
    .update(`mimir-localnet-governance-lifecycle:${label}`, "utf8")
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
    if (value?.err) {
      throw new Error(`transaction failed: ${JSON.stringify(value.err)}`);
    }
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
  const serializedBytes = tx.serialize().length;

  const simulateStarted = performance.now();
  const simulation = await args.connection.simulateTransaction(tx);
  const simulateMs = performance.now() - simulateStarted;
  if (simulation.value.err) {
    throw new Error(
      `${args.label} simulation failed: ${JSON.stringify(simulation.value.err)} logs=${JSON.stringify(
        simulation.value.logs,
      )}`,
    );
  }

  const sendStarted = performance.now();
  const signature = await args.connection.sendRawTransaction(tx.serialize(), {
    preflightCommitment: "processed",
  });
  await waitForConfirmedSignature(args.connection, signature);
  return {
    label: args.label,
    signature,
    serializedBytes,
    simulateMs,
    sendAndConfirmMs: performance.now() - sendStarted,
    unitsConsumed: simulation.value.unitsConsumed ?? null,
  };
}

async function loadPlanActions(): Promise<{
  planHash: string;
  planReportSha256: string;
  actions: PlanAction[];
}> {
  const text = await readFile(PLAN_REPORT, "utf8");
  const json = JSON.parse(text) as {
    schema?: unknown;
    executionPlanHash?: unknown;
    payload?: { actions?: unknown };
  };
  if (
    json.schema !== "mimir-governance-lifecycle-execution-plan-v1" ||
    typeof json.executionPlanHash !== "string" ||
    !/^[0-9a-f]{64}$/.test(json.executionPlanHash) ||
    !Array.isArray(json.payload?.actions)
  ) {
    throw new Error("invalid governance lifecycle execution plan report");
  }
  const actions = json.payload.actions.map((entry, index): PlanAction => {
    if (entry == null || typeof entry !== "object") {
      throw new Error(`invalid action ${index}`);
    }
    const action = entry as Record<string, unknown>;
    if (
      typeof action.targetName !== "string" ||
      typeof action.targetKind !== "number" ||
      typeof action.actionHash !== "string"
    ) {
      throw new Error(`invalid action ${index}`);
    }
    return {
      targetName: action.targetName,
      targetKind: action.targetKind,
      actionHash: action.actionHash,
    };
  });
  if (actions.length !== 2) {
    throw new Error("expected registry/policy governance actions");
  }
  return {
    planHash: json.executionPlanHash,
    planReportSha256: sha256Hex(text),
    actions,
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
    writeU64(data, GOVERNANCE_POLICY_OFFSETS.minDelaySlots, GOVERNANCE_MIN_DELAY_SLOTS);
    writeU64(data, GOVERNANCE_POLICY_OFFSETS.actionTtlSlots, GOVERNANCE_ACTION_TTL_SLOTS);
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
        args.effectiveSlot + GOVERNANCE_ACTION_TTL_SLOTS,
      );
      writeU64(data, GOVERNANCE_ACTION_OFFSETS.revision, 1n);
      data[GOVERNANCE_ACTION_OFFSETS.bump] = args.actionBump;
    },
  );
}

async function main(): Promise<void> {
  const rpcPort = Number(
    process.env.MIMIR_LOCALNET_GOVERNANCE_RPC_PORT ?? DEFAULT_RPC_PORT,
  );
  const rpcUrl = `http://127.0.0.1:${rpcPort}`;
  const tempDir = await mkdtemp(path.join(tmpdir(), "mimir-localnet-governance-"));
  const ledgerDir = path.join(tempDir, "ledger");
  const programSo = programSoPath();
  const validator = startValidator({ ledgerDir, rpcPort, programSo });
  const connection = new Connection(rpcUrl, "processed");
  const startedAt = performance.now();

  try {
    await waitForRpc(connection, validator);
    const plan = await loadPlanActions();
    const payer = Keypair.generate();
    const signer1 = deterministicLocalnetSigner("signer-1");
    const signer2 = deterministicLocalnetSigner("signer-2");
    const airdropSig = await connection.requestAirdrop(
      payer.publicKey,
      1_000_000_000,
    );
    await waitForConfirmedSignature(connection, airdropSig);

    const [policy, policyBump] = findGovernancePolicyPda(POLICY_VERSION, PROGRAM_ID);
    const policyHeader = buildPolicyHeader({
      payer: payer.publicKey,
      signer1: signer1.publicKey,
      signer2: signer2.publicKey,
      policyBump,
    });
    const txReports: TxReport[] = [];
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
            policyHeader,
            programId: PROGRAM_ID,
          }),
        ],
      }),
    );

    const policyAccount = await connection.getAccountInfo(policy, "processed");
    if (policyAccount == null) throw new Error("policy account missing");
    const decodedPolicy = decodeGovernancePolicyHeader(policyAccount.data);
    if (
      decodedPolicy.threshold !== 2 ||
      decodedPolicy.minDelaySlots !== GOVERNANCE_MIN_DELAY_SLOTS ||
      decodedPolicy.actionTtlSlots !== GOVERNANCE_ACTION_TTL_SLOTS
    ) {
      throw new Error("unexpected policy header after bootstrap");
    }

    const actionReports = [];
    for (const action of plan.actions) {
      const actionHashBytes = hex32ToBytes(
        action.actionHash,
        `invalid action hash ${action.targetName}`,
      );
      const [actionPda, actionBump] = findGovernanceActionPda(
        actionHashBytes,
        PROGRAM_ID,
      );
      const observedSlot = BigInt(await connection.getSlot("processed"));
      const proposedSlot =
        observedSlot > GOVERNANCE_PROPOSED_SLOT_LAG
          ? observedSlot - GOVERNANCE_PROPOSED_SLOT_LAG
          : 0n;
      const effectiveSlot = observedSlot + GOVERNANCE_EFFECTIVE_SLOT_LEAD;
      const actionHeader = buildActionHeader({
        actionHash: actionHashBytes,
        targetKind: action.targetKind,
        proposedSlot,
        effectiveSlot,
        policy,
        actionBump,
      });
      const createTx = await sendLocalTx({
        connection,
        payer,
        label: `create-governance-action:${action.targetName}`,
        instructions: [
          createGovernanceActionInstruction({
            payer: payer.publicKey,
            proposer: payer.publicKey,
            policy,
            action: actionPda,
            actionHeader,
            programId: PROGRAM_ID,
          }),
        ],
      });
      txReports.push(createTx);

      const createdAccount = await connection.getAccountInfo(actionPda, "processed");
      if (createdAccount == null) throw new Error(`missing action ${action.targetName}`);
      const createdHeader = decodeGovernanceActionHeader(createdAccount.data);
      if (
        createdHeader.status !== GovernanceActionStatus.Pending ||
        createdHeader.approvalMask !== 1 ||
        createdHeader.revision !== 1n
      ) {
        throw new Error(`unexpected created action header ${action.targetName}`);
      }

      const approveTx = await sendLocalTx({
        connection,
        payer,
        signers: [signer1],
        label: `approve-governance-action:${action.targetName}`,
        instructions: [
          approveGovernanceActionInstruction({
            signer: signer1.publicKey,
            policy,
            action: actionPda,
            actionHash: actionHashBytes,
            expectedActionRevision: 1n,
            programId: PROGRAM_ID,
          }),
        ],
      });
      txReports.push(approveTx);

      const approvedAccount = await connection.getAccountInfo(actionPda, "processed");
      if (approvedAccount == null) throw new Error(`missing approved action ${action.targetName}`);
      const approvedHeader = decodeGovernanceActionHeader(approvedAccount.data);
      if (
        approvedHeader.status !== GovernanceActionStatus.Approved ||
        (approvedHeader.approvalMask & 3) !== 3 ||
        approvedHeader.revision !== 2n
      ) {
        throw new Error(`unexpected approved action header ${action.targetName}`);
      }
      actionReports.push({
        targetName: action.targetName,
        targetKind: action.targetKind,
        actionHash: action.actionHash,
        actionPda: actionPda.toBase58(),
        proposedSlot: proposedSlot.toString(),
        effectiveSlot: effectiveSlot.toString(),
        createSignature: createTx.signature,
        approveSignature: approveTx.signature,
        finalStatus: approvedHeader.status,
        finalApprovalMask: approvedHeader.approvalMask,
        finalRevision: approvedHeader.revision.toString(),
      });
    }

    const report = {
      schema: "mimir-localnet-governance-lifecycle-e2e-v1",
      mode: "localnet-governance-lifecycle-e2e",
      cluster: "localnet",
      rpcUrl,
      programId: PROGRAM_ID.toBase58(),
      programSo,
      planReportPath: PLAN_REPORT,
      planReportSha256: plan.planReportSha256,
      governanceLifecycleExecutionPlanHash: plan.planHash,
      policy: {
        pda: policy.toBase58(),
        signer0: payer.publicKey.toBase58(),
        signer1: signer1.publicKey.toBase58(),
        signer2: signer2.publicKey.toBase58(),
        threshold: decodedPolicy.threshold,
        minDelaySlots: decodedPolicy.minDelaySlots.toString(),
        actionTtlSlots: decodedPolicy.actionTtlSlots.toString(),
        bump: decodedPolicy.bump,
      },
      slotPolicy: {
        proposedSlotSafetyLag: GOVERNANCE_PROPOSED_SLOT_LAG.toString(),
        effectiveSlotLead: GOVERNANCE_EFFECTIVE_SLOT_LEAD.toString(),
      },
      summary: {
        actionCount: actionReports.length,
        approvedActions: actionReports.filter(
          (entry) => entry.finalStatus === GovernanceActionStatus.Approved,
        ).length,
        transactionCount: txReports.length,
        signatureCount: txReports.length,
        maxSerializedBytes: Math.max(...txReports.map((tx) => tx.serializedBytes)),
        totalUnitsConsumed: txReports.reduce(
          (sum, tx) => sum + (tx.unitsConsumed ?? 0),
          0,
        ),
        elapsedMs: performance.now() - startedAt,
      },
      actions: actionReports,
      transactions: txReports,
      reportHash: "",
    };
    report.reportHash = sha256Hex(stableStringify({ ...report, reportHash: "" }));
    await mkdir(path.dirname(REPORT_PATH), { recursive: true });
    await writeFile(REPORT_PATH, `${stableStringify(report)}\n`);
    console.log(`${REPORT_PATH}`);
    console.log(`approved actions: ${report.summary.approvedActions}/${report.summary.actionCount}`);
    console.log(`transactions: ${report.summary.transactionCount}`);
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
