import {
  createHash } from "node:crypto";
import { mkdir,
  writeFile } from "node:fs/promises";
import path from "node:path";
import { PublicKey } from "@solana/web3.js";
import {
  APPROVE_GOVERNANCE_ACTION_TAG,
  CREATE_GOVERNANCE_ACTION_TAG,
  GOVERNANCE_ACTION_LIFECYCLE_POLICY_HASH_DOMAIN,
  GOVERNANCE_ACTION_OFFSETS,
  GOVERNANCE_POLICY_OFFSETS,
  GovernanceActionStatus,
  GovernanceActionTargetKind,
  GovernancePolicyStatus,
  REGISTRY_OFFSETS,
  computeGovernancePolicyActionHash,
  computeRegistryGovernanceActionHash,
  createGovernanceActionInstruction,
  approveGovernanceActionInstruction,
  decodeGovernanceActionHeader,
  decodeGovernancePolicyHeader,
  evaluateGovernanceActionApproval,
  evaluateNewGovernanceActionHeader,
  findGovernanceActionPda,
  findGovernancePolicyPda
} from "../src/index.js";
import {
  buildTestGovernanceActionHeader,
  buildTestGovernancePolicyHeader,
  buildTestOracleRegistryHeader,
  TEST_GOVERNANCE_AUTHORITY,
  TEST_GOVERNANCE_SIGNER_1,
  TEST_GOVERNANCE_SIGNER_2
} from "../src/fixtures.js";

const REPORT_PATH =
  process.env.MIMIR_GOVERNANCE_ACTION_COVERAGE_REPORT ??
  path.join("reports", "governance-action-coverage-latest.json");

const PROPOSED_SLOT = 100n;

interface GovernanceActionFixture {
  actionHash: Buffer;
  hashDomain: string;
  targetKind: number;
  targetName: string;
}

function sha256Hex(data: string): string {
  return createHash("sha256").update(data, "utf8").digest("hex");
}

function bytesHex(data: Uint8Array): string {
  return Buffer.from(data).toString("hex");
}

function normalize(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (value instanceof PublicKey) return value.toBase58();
  if (value instanceof Uint8Array) return bytesHex(value);
  if (Array.isArray(value)) return value.map((entry) => normalize(entry));
  if (value != null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      out[key] = normalize(source[key]);
    }
    return out;
  }
  return value;
}

function stableStringify(value: unknown): string {
  return JSON.stringify(normalize(value));
}

function prettyStable(value: unknown): string {
  return `${JSON.stringify(normalize(value), null, 2)}\n`;
}

function governanceActionSetHash(actions: readonly unknown[]): string {
  const payload = stableStringify(actions);
  return sha256Hex(`MIMIR_GOVERNANCE_ACTION_COVERAGE_SET_V1:${payload}`);
}

function buildGovernanceActionFixtures(): GovernanceActionFixture[] {
  const currentRegistry = buildTestOracleRegistryHeader();
  const proposedRegistry = buildTestOracleRegistryHeader((data) => {
    data.writeBigUInt64LE(2n, REGISTRY_OFFSETS.registryEpoch);
  });

  const currentPolicy = buildTestGovernancePolicyHeader();
  const proposedPolicy = buildTestGovernancePolicyHeader((data) => {
    data[GOVERNANCE_POLICY_OFFSETS.status] = GovernancePolicyStatus.Paused;
    data.writeBigUInt64LE(2n, GOVERNANCE_POLICY_OFFSETS.revision);
  });

  return [
    {
      targetName: "registry",
      targetKind: GovernanceActionTargetKind.Registry,
      hashDomain: "MIMIR_GOV_REGISTRY_V1",
      actionHash: computeRegistryGovernanceActionHash(
        currentRegistry,
        proposedRegistry,
      ),
    },
    {
      targetName: "policy",
      targetKind: GovernanceActionTargetKind.Policy,
      hashDomain: "MIMIR_GOV_POLICY_V1",
      actionHash: computeGovernancePolicyActionHash(
        currentPolicy,
        proposedPolicy,
      ),
    },
  ];
}

function buildGovernanceLifecycleEvidence(actionHash: Buffer) {
  const policy = findGovernancePolicyPda()[0];
  const policyHeader = decodeGovernancePolicyHeader(
    buildTestGovernancePolicyHeader(),
  );
  const defaultAction = decodeGovernanceActionHeader(
    buildTestGovernanceActionHeader(actionHash, PROPOSED_SLOT),
  );
  const thresholdOnePolicy = decodeGovernancePolicyHeader(
    buildTestGovernancePolicyHeader((data) => {
      data[GOVERNANCE_POLICY_OFFSETS.threshold] = 1;
    }),
  );
  const thresholdOneAction = decodeGovernanceActionHeader(
    buildTestGovernanceActionHeader(actionHash, PROPOSED_SLOT, (data) => {
      data[GOVERNANCE_ACTION_OFFSETS.status] =
        GovernanceActionStatus.Approved;
      data[GOVERNANCE_ACTION_OFFSETS.threshold] = 1;
    }),
  );
  const thresholdThreePolicy = decodeGovernancePolicyHeader(
    buildTestGovernancePolicyHeader((data) => {
      data[GOVERNANCE_POLICY_OFFSETS.threshold] = 3;
    }),
  );
  const thresholdThreeAction = decodeGovernanceActionHeader(
    buildTestGovernanceActionHeader(actionHash, PROPOSED_SLOT, (data) => {
      data[GOVERNANCE_ACTION_OFFSETS.threshold] = 3;
    }),
  );

  const thresholdOneCreate = evaluateNewGovernanceActionHeader({
    policy: thresholdOnePolicy,
    action: thresholdOneAction,
    policyAddress: policy.toBuffer(),
    proposer: TEST_GOVERNANCE_AUTHORITY.toBuffer(),
    clockSlot: PROPOSED_SLOT,
  });
  const thresholdTwoCreate = evaluateNewGovernanceActionHeader({
    policy: policyHeader,
    action: defaultAction,
    policyAddress: policy.toBuffer(),
    proposer: TEST_GOVERNANCE_AUTHORITY.toBuffer(),
    clockSlot: PROPOSED_SLOT,
  });
  const thresholdTwoApproval = evaluateGovernanceActionApproval({
    policy: policyHeader,
    action: defaultAction,
    policyAddress: policy.toBuffer(),
    actionHash,
    signer: TEST_GOVERNANCE_SIGNER_1.toBuffer(),
    clockSlot: PROPOSED_SLOT + 1n,
    expectedActionRevision: 1n,
  });
  const thresholdThreeCreate = evaluateNewGovernanceActionHeader({
    policy: thresholdThreePolicy,
    action: thresholdThreeAction,
    policyAddress: policy.toBuffer(),
    proposer: TEST_GOVERNANCE_AUTHORITY.toBuffer(),
    clockSlot: PROPOSED_SLOT,
  });
  const thresholdThreeSecondApproval = evaluateGovernanceActionApproval({
    policy: thresholdThreePolicy,
    action: thresholdThreeAction,
    policyAddress: policy.toBuffer(),
    actionHash,
    signer: TEST_GOVERNANCE_SIGNER_1.toBuffer(),
    clockSlot: PROPOSED_SLOT + 1n,
    expectedActionRevision: 1n,
  });
  const thresholdThreeThirdApproval = evaluateGovernanceActionApproval({
    policy: thresholdThreePolicy,
    action: {
      ...thresholdThreeAction,
      approvalMask: thresholdThreeSecondApproval.nextApprovalMask ?? 0,
      revision: thresholdThreeSecondApproval.nextRevision ?? 0n,
      status: GovernanceActionStatus.Pending,
    },
    policyAddress: policy.toBuffer(),
    actionHash,
    signer: TEST_GOVERNANCE_SIGNER_2.toBuffer(),
    clockSlot: PROPOSED_SLOT + 1n,
    expectedActionRevision: 2n,
  });

  const thresholdCases = [
    {
      caseName: "threshold-1-create-approved",
      threshold: 1,
      createEvaluation: thresholdOneCreate,
    },
    {
      caseName: "threshold-2-second-signer-approves",
      threshold: 2,
      createEvaluation: thresholdTwoCreate,
      approvalEvaluation: thresholdTwoApproval,
    },
    {
      caseName: "threshold-3-second-pending-third-approves",
      threshold: 3,
      createEvaluation: thresholdThreeCreate,
      secondApprovalEvaluation: thresholdThreeSecondApproval,
      thirdApprovalEvaluation: thresholdThreeThirdApproval,
    },
  ];

  const negativeCases = [
    {
      caseName: "duplicate-approval",
      expectedFailure: "DuplicateApproval",
      evaluation: evaluateGovernanceActionApproval({
        policy: policyHeader,
        action: defaultAction,
        policyAddress: policy.toBuffer(),
        actionHash,
        signer: TEST_GOVERNANCE_AUTHORITY.toBuffer(),
        clockSlot: PROPOSED_SLOT + 1n,
        expectedActionRevision: 1n,
      }),
    },
    {
      caseName: "expired-action",
      expectedFailure: "ActionExpired",
      evaluation: evaluateGovernanceActionApproval({
        policy: policyHeader,
        action: defaultAction,
        policyAddress: policy.toBuffer(),
        actionHash,
        signer: TEST_GOVERNANCE_SIGNER_1.toBuffer(),
        clockSlot: PROPOSED_SLOT + 23n,
        expectedActionRevision: 1n,
      }),
    },
    {
      caseName: "revision-mismatch",
      expectedFailure: "RevisionMismatch",
      evaluation: evaluateGovernanceActionApproval({
        policy: policyHeader,
        action: defaultAction,
        policyAddress: policy.toBuffer(),
        actionHash,
        signer: TEST_GOVERNANCE_SIGNER_1.toBuffer(),
        clockSlot: PROPOSED_SLOT + 1n,
        expectedActionRevision: 2n,
      }),
    },
    {
      caseName: "unsupported-target-kind",
      expectedFailure: "UnsupportedTargetKind",
      evaluation: evaluateNewGovernanceActionHeader({
        policy: policyHeader,
        action: {
          ...defaultAction,
          targetKind: 99,
        },
        policyAddress: policy.toBuffer(),
        proposer: TEST_GOVERNANCE_AUTHORITY.toBuffer(),
        clockSlot: PROPOSED_SLOT,
      }),
    },
    {
      caseName: "effective-slot-too-early",
      expectedFailure: "EffectiveSlotTooEarly",
      evaluation: evaluateNewGovernanceActionHeader({
        policy: policyHeader,
        action: {
          ...defaultAction,
          effectiveSlot: PROPOSED_SLOT + 1n,
          expiresSlot: PROPOSED_SLOT + 21n,
        },
        policyAddress: policy.toBuffer(),
        proposer: TEST_GOVERNANCE_AUTHORITY.toBuffer(),
        clockSlot: PROPOSED_SLOT,
      }),
    },
    {
      caseName: "expiry-too-late",
      expectedFailure: "ExpiryTooLate",
      evaluation: evaluateNewGovernanceActionHeader({
        policy: policyHeader,
        action: {
          ...defaultAction,
          expiresSlot: PROPOSED_SLOT + 23n,
        },
        policyAddress: policy.toBuffer(),
        proposer: TEST_GOVERNANCE_AUTHORITY.toBuffer(),
        clockSlot: PROPOSED_SLOT,
      }),
    },
  ];

  return {
    hashDomain: GOVERNANCE_ACTION_LIFECYCLE_POLICY_HASH_DOMAIN,
    policy: {
      thresholdRange: [1, 3],
      minDelaySlots: policyHeader.minDelaySlots,
      actionTtlSlots: policyHeader.actionTtlSlots,
      supportedTargetKinds: [
        GovernanceActionTargetKind.Registry,
        GovernanceActionTargetKind.Policy,
      ],
    },
    thresholdCases,
    negativeCases,
  };
}

async function main(): Promise<void> {
  const policy = findGovernancePolicyPda()[0];
  const policyHeader = decodeGovernancePolicyHeader(
    buildTestGovernancePolicyHeader(),
  );
  const actions = buildGovernanceActionFixtures().map((fixture) => {
    const action = findGovernanceActionPda(fixture.actionHash)[0];
    const actionHeader = buildTestGovernanceActionHeader(
      fixture.actionHash,
      PROPOSED_SLOT,
      fixture.targetKind,
    );
    const decoded = decodeGovernanceActionHeader(actionHeader);
    const newActionEvaluation = evaluateNewGovernanceActionHeader({
      policy: policyHeader,
      action: decoded,
      policyAddress: policy.toBuffer(),
      proposer: TEST_GOVERNANCE_AUTHORITY.toBuffer(),
      clockSlot: PROPOSED_SLOT,
    });
    const approvalEvaluation = evaluateGovernanceActionApproval({
      policy: policyHeader,
      action: decoded,
      policyAddress: policy.toBuffer(),
      actionHash: fixture.actionHash,
      signer: TEST_GOVERNANCE_SIGNER_1.toBuffer(),
      clockSlot: PROPOSED_SLOT + 1n,
      expectedActionRevision: 1n,
    });
    const createInstruction = createGovernanceActionInstruction({
      payer: TEST_GOVERNANCE_AUTHORITY,
      proposer: TEST_GOVERNANCE_AUTHORITY,
      policy,
      action,
      actionHeader,
    });
    const approveInstruction = approveGovernanceActionInstruction({
      signer: TEST_GOVERNANCE_SIGNER_1,
      policy,
      action,
      actionHash: fixture.actionHash,
      expectedActionRevision: 1n,
    });

    return {
      targetName: fixture.targetName,
      targetKind: fixture.targetKind,
      hashDomain: fixture.hashDomain,
      actionHash: fixture.actionHash,
      actionPda: action,
      actionBump: findGovernanceActionPda(fixture.actionHash)[1],
      decodedHeader: {
        policy,
        actionHash: decoded.actionHash,
        targetKind: decoded.targetKind,
        status: decoded.status,
        approvalMask: decoded.approvalMask,
        threshold: decoded.threshold,
        proposedSlot: decoded.proposedSlot,
        effectiveSlot: decoded.effectiveSlot,
        expiresSlot: decoded.expiresSlot,
        revision: decoded.revision,
        bump: decoded.bump,
      },
      newActionEvaluation,
      approvalEvaluation,
      instructionShape: {
        createTag: createInstruction.data[0],
        createDataBytes: createInstruction.data.length,
        createAccountCount: createInstruction.keys.length,
        approveTag: approveInstruction.data[0],
        approveDataBytes: approveInstruction.data.length,
        approveAccountCount: approveInstruction.keys.length,
      },
    };
  });

  const failures: string[] = [];
  const seenTargets = new Set<number>();
  const seenHashes = new Set<string>();
  for (const action of actions) {
    const actionHash = bytesHex(action.actionHash);
    if (seenTargets.has(action.targetKind)) failures.push("DuplicateTargetKind");
    if (seenHashes.has(actionHash)) failures.push("DuplicateActionHash");
    seenTargets.add(action.targetKind);
    seenHashes.add(actionHash);
    if (
      action.decodedHeader.targetKind !== action.targetKind ||
      action.decodedHeader.status !== GovernanceActionStatus.Pending ||
      action.decodedHeader.approvalMask !== 1 ||
      action.decodedHeader.threshold !== 2 ||
      action.decodedHeader.proposedSlot !== PROPOSED_SLOT ||
      action.decodedHeader.effectiveSlot !== PROPOSED_SLOT + 2n ||
      action.decodedHeader.expiresSlot !== PROPOSED_SLOT + 22n ||
      action.decodedHeader.revision !== 1n ||
      !action.newActionEvaluation.eligible ||
      !action.approvalEvaluation.eligible ||
      action.approvalEvaluation.nextApprovalMask !== 3 ||
      action.approvalEvaluation.nextStatus !== GovernanceActionStatus.Approved ||
      action.approvalEvaluation.nextRevision !== 2n ||
      !Buffer.from(action.decodedHeader.actionHash).equals(action.actionHash) ||
      action.instructionShape.createTag !== CREATE_GOVERNANCE_ACTION_TAG ||
      action.instructionShape.createDataBytes !== 193 ||
      action.instructionShape.createAccountCount !== 5 ||
      action.instructionShape.approveTag !== APPROVE_GOVERNANCE_ACTION_TAG ||
      action.instructionShape.approveDataBytes !== 41 ||
      action.instructionShape.approveAccountCount !== 3
    ) {
      failures.push(`InvalidActionFixture:${action.targetName}`);
    }
  }

  const reportActions = actions.map((action) => ({
    ...action,
    actionHash: bytesHex(action.actionHash),
    decodedHeader: {
      ...action.decodedHeader,
      actionHash: bytesHex(action.decodedHeader.actionHash),
    },
  }));
  const lifecycle = buildGovernanceLifecycleEvidence(actions[0].actionHash);
  if (
    lifecycle.thresholdCases.length !== 3 ||
    lifecycle.thresholdCases[0].createEvaluation.eligible !== true ||
    lifecycle.thresholdCases[0].createEvaluation.expectedStatus !==
      GovernanceActionStatus.Approved ||
    lifecycle.thresholdCases[1].approvalEvaluation?.nextStatus !==
      GovernanceActionStatus.Approved ||
    lifecycle.thresholdCases[2].secondApprovalEvaluation?.nextStatus !==
      GovernanceActionStatus.Pending ||
    lifecycle.thresholdCases[2].thirdApprovalEvaluation?.nextStatus !==
      GovernanceActionStatus.Approved
  ) {
    failures.push("InvalidGovernanceLifecycleThresholdCases");
  }
  for (const negativeCase of lifecycle.negativeCases) {
    if (
      negativeCase.evaluation.eligible ||
      !negativeCase.evaluation.failureCodes.includes(
        negativeCase.expectedFailure as never,
      )
    ) {
      failures.push(`InvalidGovernanceLifecycleNegative:${negativeCase.caseName}`);
    }
  }
  const actionSetHash = governanceActionSetHash(reportActions);
  const report = {
    schema: "mimir-governance-action-coverage-report-v1",
    mode: "offline-deterministic-fixture",
    safety: {
      usesRpc: false,
      loadsKeypair: false,
      signsTransactions: false,
      sendsTransactions: false,
      note:
        "SDK-only governance action coverage; builds instruction shapes and action hashes without signing, sending, or network access.",
    },
    hashDomains: {
      actionSet: "MIMIR_GOVERNANCE_ACTION_COVERAGE_SET_V1",
      registry: "MIMIR_GOV_REGISTRY_V1",
      policy: "MIMIR_GOV_POLICY_V1",
      lifecyclePolicy: GOVERNANCE_ACTION_LIFECYCLE_POLICY_HASH_DOMAIN,
    },
    actionSetHash,
    evaluation: {
      eligible: failures.length === 0,
      failures,
      targetKindCount: actions.length,
      targetKinds: actions.map((action) => action.targetKind),
      targetNames: actions.map((action) => action.targetName),
      lifecycleThresholdCaseCount: lifecycle.thresholdCases.length,
      lifecycleNegativeCaseCount: lifecycle.negativeCases.length,
    },
    actions: reportActions,
    lifecycle,
    remainingGates: [
      "approved cluster execution for governance action lifecycle",
    ],
  };

  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, prettyStable(report));
  console.log(`governance action coverage report: ${REPORT_PATH}`);
  console.log(`governance action set hash: ${actionSetHash}`);
  console.log(`governance action coverage eligible: ${failures.length === 0}`);
  if (failures.length > 0) process.exitCode = 2;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
