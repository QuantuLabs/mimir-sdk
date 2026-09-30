import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const REPORT_PATH =
  process.env.MIMIR_GOVERNANCE_LIFECYCLE_EXECUTION_PLAN_REPORT ??
  path.join("reports", "governance-lifecycle-execution-plan-latest.json");
const GOVERNANCE_ACTION_COVERAGE_REPORT =
  process.env.MIMIR_GOVERNANCE_ACTION_COVERAGE_REPORT ??
  path.join("reports", "governance-action-coverage-latest.json");
const HASH_DOMAIN = "MIMIR_GOVERNANCE_LIFECYCLE_EXECUTION_PLAN_V1";
const LIFECYCLE_HASH_DOMAIN = "MIMIR_GOVERNANCE_ACTION_LIFECYCLE_POLICY_V1";

interface LoadedJson {
  path: string;
  text: string;
  sha256: string;
  json: Record<string, unknown>;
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

function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function domainSeparatedHash(domain: string, value: unknown): string {
  const hasher = createHash("sha256");
  hasher.update(domain, "ascii");
  hasher.update(Buffer.from([0]));
  hasher.update(stableStringify(value), "utf8");
  return hasher.digest("hex");
}

function fail(message: string): never {
  throw new Error(message);
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (value == null || typeof value !== "object" || Array.isArray(value)) {
    fail(label);
  }
  return value as Record<string, unknown>;
}

function asArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) fail(label);
  return value;
}

function asString(value: unknown, label: string): string {
  if (typeof value !== "string") fail(label);
  return value;
}

function asInteger(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isInteger(value)) fail(label);
  return value;
}

function assertHex64(value: unknown, label: string): string {
  const text = asString(value, label);
  if (!/^[0-9a-f]{64}$/.test(text)) fail(label);
  return text;
}

function requireNoMutationSafety(
  report: Record<string, unknown>,
  label: string,
): void {
  const safety = asRecord(report.safety, `${label}: missing safety`);
  if (
    safety.usesRpc !== false ||
    safety.loadsKeypair !== false ||
    safety.signsTransactions !== false ||
    safety.sendsTransactions !== false ||
    safety.extendsProgramData === true ||
    safety.deploysProgram === true
  ) {
    fail(`${label}: unsafe safety flags`);
  }
}

async function loadJson(pathname: string): Promise<LoadedJson> {
  const text = await readFile(pathname, "utf8");
  return {
    path: pathname,
    text,
    sha256: sha256Hex(text),
    json: asRecord(JSON.parse(text) as unknown, `invalid JSON: ${pathname}`),
  };
}

async function main(): Promise<void> {
  const coverage = await loadJson(GOVERNANCE_ACTION_COVERAGE_REPORT);
  const report = coverage.json;
  if (
    report.schema !== "mimir-governance-action-coverage-report-v1" ||
    report.mode !== "offline-deterministic-fixture"
  ) {
    fail("governance coverage: invalid report");
  }
  requireNoMutationSafety(report, "governance coverage");
  const actionSetHash = assertHex64(
    report.actionSetHash,
    "governance coverage: invalid action set hash",
  );
  const actions = asArray(report.actions, "governance coverage: missing actions")
    .map((entry, index) => {
      const action = asRecord(entry, `governance coverage: invalid action ${index}`);
      const decodedHeader = asRecord(
        action.decodedHeader,
        `governance coverage: missing decoded header ${index}`,
      );
      const instructionShape = asRecord(
        action.instructionShape,
        `governance coverage: missing instruction shape ${index}`,
      );
      const approvalEvaluation = asRecord(
        action.approvalEvaluation,
        `governance coverage: missing approval evaluation ${index}`,
      );
      const targetKind = asInteger(
        action.targetKind,
        `governance coverage: invalid target kind ${index}`,
      );
      const actionHash = assertHex64(
        action.actionHash,
        `governance coverage: invalid action hash ${index}`,
      );
      if (
        decodedHeader.actionHash !== actionHash ||
        decodedHeader.targetKind !== targetKind ||
        decodedHeader.status !== 0 ||
        decodedHeader.approvalMask !== 1 ||
        decodedHeader.threshold !== 2 ||
        approvalEvaluation.eligible !== true ||
        approvalEvaluation.nextApprovalMask !== 3 ||
        approvalEvaluation.nextStatus !== 1 ||
        approvalEvaluation.nextRevision !== "2" ||
        instructionShape.createTag !== 33 ||
        instructionShape.createDataBytes !== 193 ||
        instructionShape.createAccountCount !== 5 ||
        instructionShape.approveTag !== 34 ||
        instructionShape.approveDataBytes !== 41 ||
        instructionShape.approveAccountCount !== 3
      ) {
        fail(`governance coverage: invalid executable shape ${index}`);
      }
      return {
        targetName: asString(
          action.targetName,
          `governance coverage: invalid target name ${index}`,
        ),
        targetKind,
        hashDomain: asString(
          action.hashDomain,
          `governance coverage: invalid hash domain ${index}`,
        ),
        actionHash,
        actionPda: asString(
          action.actionPda,
          `governance coverage: invalid action PDA ${index}`,
        ),
        actionBump: asInteger(
          action.actionBump,
          `governance coverage: invalid action bump ${index}`,
        ),
        create: {
          tag: 33,
          dataBytes: 193,
          accountCount: 5,
          requiredSignerRoles: ["payer", "proposer"],
          expectedStatusAfterCreate: "pending",
          expectedApprovalMaskAfterCreate: 1,
          expectedRevisionAfterCreate: "1",
        },
        approve: {
          tag: 34,
          dataBytes: 41,
          accountCount: 3,
          requiredSignerRoles: ["governance-signer-1"],
          expectedActionRevision: "1",
          expectedStatusAfterApprove: "approved",
          expectedApprovalMaskAfterApprove: 3,
          expectedRevisionAfterApprove: "2",
        },
      };
    });

  if (actions.length !== 2) fail("governance coverage: expected registry/policy actions");
  const targetKinds = actions.map((action) => action.targetKind);
  if (stableStringify(targetKinds) !== stableStringify([1, 2])) {
    fail("governance coverage: unexpected target order");
  }
  const lifecycle = asRecord(report.lifecycle, "governance coverage: missing lifecycle");
  const lifecycleHash = domainSeparatedHash(LIFECYCLE_HASH_DOMAIN, lifecycle);
  const payload = {
    inputs: {
      governanceActionCoverageReportPath: coverage.path,
      governanceActionCoverageReportSha256: coverage.sha256,
      actionSetHash,
      lifecycleHashDomain: LIFECYCLE_HASH_DOMAIN,
      lifecycleHash,
    },
    clusterExecutionPlan: {
      targetCluster:
        process.env.MIMIR_GOVERNANCE_LIFECYCLE_TARGET_CLUSTER ??
        "mainnet-pending-approval",
      approvalRequired: true,
      requiredApprovalScope:
        "create and approve governance actions for registry and policy target kinds",
      sendGates: [
        "mainnet only: fresh explicit user approval for the exact cluster and fee payer",
        "mainnet only: MIMIR_GOVERNANCE_LIFECYCLE_EXECUTION_APPROVED=1",
        "localnet parity: mainnet program identity and cluster guard only; no public-cluster send",
      ],
      noMutationInThisReport: true,
    },
    actions,
    executionSteps: actions.flatMap((action, actionIndex) => [
      {
        stepIndex: actionIndex * 2 + 1,
        targetName: action.targetName,
        targetKind: action.targetKind,
        actionHash: action.actionHash,
        actionPda: action.actionPda,
        instruction: "CreateGovernanceAction",
        tag: action.create.tag,
        dataBytes: action.create.dataBytes,
        accountCount: action.create.accountCount,
        requiredSignerRoles: action.create.requiredSignerRoles,
        expectedStatusAfterStep: action.create.expectedStatusAfterCreate,
        expectedRevisionAfterStep: action.create.expectedRevisionAfterCreate,
      },
      {
        stepIndex: actionIndex * 2 + 2,
        targetName: action.targetName,
        targetKind: action.targetKind,
        actionHash: action.actionHash,
        actionPda: action.actionPda,
        instruction: "ApproveGovernanceAction",
        tag: action.approve.tag,
        dataBytes: action.approve.dataBytes,
        accountCount: action.approve.accountCount,
        requiredSignerRoles: action.approve.requiredSignerRoles,
        expectedStatusAfterStep: action.approve.expectedStatusAfterApprove,
        expectedRevisionAfterStep: action.approve.expectedRevisionAfterApprove,
      },
    ]),
    summary: {
      actionCount: actions.length,
      targetKinds,
      operationCount: actions.length * 2,
      createInstructionCount: actions.length,
      approveInstructionCount: actions.length,
      executionPlanComplete: true,
      approvedClusterExecutionComplete: false,
      productionReady: false,
      blockingReasons: [
        "approved-cluster-governance-lifecycle-execution-missing",
      ],
    },
    remainingGates: [
      "execute the create/approve plan on the approved mainnet or localnet-parity target",
      "capture signatures, slots, and decoded final GovernanceAction states for registry and policy target kinds",
    ],
  };
  const out = {
    schema: "mimir-governance-lifecycle-execution-plan-v1",
    mode: "offline-governance-lifecycle-execution-plan",
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      extendsProgramData: false,
      deploysProgram: false,
      note:
        "Builds an offline governance lifecycle execution plan only. It does not fetch accounts, load keypairs, sign, send, extend ProgramData, deploy, or add provider dependencies on-chain.",
    },
    hashDomain: HASH_DOMAIN,
    executionPlanHash: domainSeparatedHash(HASH_DOMAIN, payload),
    payload,
  };
  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, prettyStable(out));
  console.log(`governance lifecycle execution plan: ${REPORT_PATH}`);
  console.log(`execution plan hash: ${out.executionPlanHash}`);
  console.log("approved cluster execution complete: false");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
